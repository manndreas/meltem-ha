"""Fan entities for Meltem ventilation units.

Each unit exposes one fan per air direction. Equal levels run the unit
balanced from a single register; different levels switch it to unbalanced
mode with separate supply and extract targets.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

from homeassistant.components.fan import FanEntity
from homeassistant.components.fan.const import FanEntityFeature
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.restore_state import ExtraStoredData, RestoreEntity
from homeassistant.util.percentage import (
    percentage_to_ranged_value,
    ranged_value_to_percentage,
)
from homeassistant.util.scaling import int_states_in_range

from .coercion import is_strict_int
from .const import (
    DIRECTION_EXTRACT,
    DIRECTION_SUPPLY,
    LEVEL_SOURCE_PENDING,
    LEVEL_WRITE_FALLBACK_BALANCED,
    PRESET_MODE_INTENSIVE,
    Direction,
    profile_max_airflow,
)
from .coordinator import MeltemDataUpdateCoordinator
from .entity import MeltemEntity, async_add_room_entities, room_has_entity
from .models import MeltemIntegrationConfigEntry, RoomConfig

__all__ = [
    "DEFAULT_TURN_ON_PERCENTAGE",
    "PARALLEL_UPDATES",
    "MeltemDirectionalFanEntity",
    "async_setup_entry",
]

DEFAULT_TURN_ON_PERCENTAGE = 50

# The coordinator serializes all gateway access itself.
PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up Meltem fan entities."""

    coordinator = entry.runtime_data.coordinator
    async_add_room_entities(
        coordinator,
        async_add_entities,
        lambda room: (
            MeltemDirectionalFanEntity(coordinator, room, direction)
            for direction in (DIRECTION_SUPPLY, DIRECTION_EXTRACT)
            if room_has_entity(room, f"{direction}_level")
        ),
    )


@dataclass(frozen=True, slots=True)
class _FanExtraStoredData(ExtraStoredData):
    """Persisted last non-zero fan speed across restarts and reloads."""

    last_on_percentage: int

    def as_dict(self) -> dict[str, Any]:
        return {"last_on_percentage": self.last_on_percentage}


class MeltemDirectionalFanEntity(MeltemEntity, RestoreEntity, FanEntity):
    """Airflow target for one direction of a Meltem unit."""

    _requires_fresh_read_group = False
    _attr_supported_features = (
        FanEntityFeature.SET_SPEED | FanEntityFeature.TURN_OFF | FanEntityFeature.TURN_ON
    )
    # Live UI/diagnostic attributes mirror the opposite fan or write state and
    # would bloat the recorder state_attributes table without adding history value.
    _unrecorded_attributes = frozenset(
        {
            "opposite_airflow",
            "opposite_airflow_known",
            "level_source",
            "last_write_fallback",
            "next_write_fallback",
            "operating_mode_known",
            "fan_write_may_override_mode",
        }
    )

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
        direction: Direction,
    ) -> None:
        super().__init__(coordinator, room, f"{direction}_level")
        self._direction: Direction = direction
        self._last_on_percentage: int | None = None
        self._level_range = (1, profile_max_airflow(room.profile))
        # One step per m3/h, so the slider cannot land between device values.
        self._attr_speed_count = int_states_in_range(self._level_range)

    @property
    def extra_restore_state_data(self) -> ExtraStoredData | None:
        if self._last_on_percentage is None:
            return None
        return _FanExtraStoredData(self._last_on_percentage)

    def _remember_current_speed(self) -> None:
        state = self.room_state
        if (
            state.intensive_active
            or state.external_override_active
            or self.coordinator.optimistic_intensive(self.room.key)
            or self.coordinator.optimistic_preset_mode(self.room.key) == PRESET_MODE_INTENSIVE
        ) and self.coordinator.level_source(self.room.key) != LEVEL_SOURCE_PENDING:
            return
        if (percentage := self.percentage) is not None and percentage > 0:
            self._last_on_percentage = percentage

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self._remember_current_speed()
        if self._last_on_percentage is not None:
            return
        if (extra := await self.async_get_last_extra_data()) is not None:
            restored = extra.as_dict().get("last_on_percentage")
            if (
                self._last_on_percentage is None
                and is_strict_int(restored)
                and 1 <= restored <= 100
            ):
                self._last_on_percentage = restored

    @property
    def is_on(self) -> bool | None:
        percentage = self.percentage
        return None if percentage is None else percentage > 0

    @property
    def percentage(self) -> int | None:
        level, _ = self._directional_levels()
        if level is None:
            return None
        if level <= 0:
            return 0
        # Measured airflow can exceed the rated maximum, e.g. during intensive
        # ventilation or when the configured profile understates the unit.
        return min(100, ranged_value_to_percentage(self._level_range, level))

    @property
    def extra_state_attributes(self) -> dict[str, str | bool | int | None]:
        """Expose where the level comes from and when a write needs a fallback."""

        own_level, other_level = self._directional_levels()
        level_source = self.coordinator.level_source(self.room.key)
        attributes: dict[str, str | bool | int | None] = {
            "opposite_airflow": other_level,
            "opposite_airflow_known": other_level is not None,
            "level_source": str(level_source) if level_source is not None else None,
        }
        if (fallback := self.coordinator.level_write_fallback(self.room.key)) is not None:
            attributes["last_write_fallback"] = str(fallback)
        elif (
            other_level is None
            and not self.coordinator.airflow_linked(self.room.key)
            and not self.coordinator.flow_write_uncertain(self.room.key)
        ):
            attributes["next_write_fallback"] = str(LEVEL_WRITE_FALLBACK_BALANCED)
        mode_known = (
            level_source == LEVEL_SOURCE_PENDING
            and own_level is not None
            and other_level is not None
        ) or (
            self.room_state.operation_mode is not None
            and self.coordinator.read_group_fresh(self.room.key, "flow_control")
        )
        if not mode_known:
            attributes["operating_mode_known"] = False
            attributes["fan_write_may_override_mode"] = True
        return attributes

    async def async_turn_on(
        self,
        percentage: int | None = None,
        preset_mode: str | None = None,
        **kwargs: Any,
    ) -> None:
        if percentage is None:
            if self.is_on:
                # Re-sending the current level would end a running sensor mode.
                return
            percentage = self._last_on_percentage
        target_percentage = (
            percentage if percentage is not None and percentage > 0 else DEFAULT_TURN_ON_PERCENTAGE
        )
        await self.async_set_percentage(target_percentage)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.async_set_percentage(0)

    async def async_set_percentage(self, percentage: int) -> None:
        percentage = max(0, min(100, int(percentage)))
        # Home Assistant works in percent, the coordinator in m3/h.
        level = (
            math.ceil(percentage_to_ranged_value(self._level_range, percentage))
            if percentage > 0
            else 0
        )
        await self.coordinator.async_set_direction_level(self.room.key, self._direction, level)

    @callback
    def _handle_coordinator_update(self) -> None:
        if not self.coordinator.room_updated(self.room.key):
            return
        self._remember_current_speed()
        super()._handle_coordinator_update()

    def _directional_levels(self) -> tuple[int | None, int | None]:
        """Return this fan's level and the one of the opposite direction."""

        supply, extract = self.coordinator.effective_levels(self.room.key)
        if self._direction == DIRECTION_SUPPLY:
            return supply, extract
        return extract, supply
