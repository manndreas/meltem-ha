"""Select entities for Meltem operating modes."""

from __future__ import annotations

from typing import Final

from homeassistant.components.select import SelectEntity
from homeassistant.components.select.const import DOMAIN as SELECT_DOMAIN
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import (
    DIRECT_OPERATION_MODES,
    OPERATION_MODE_INACTIVE,
    PRESET_MODE_EXTRACT_ONLY,
    PRESET_MODE_INACTIVE,
    PRESET_MODE_OPTIONS,
    PRESET_MODE_SUPPLY_ONLY,
)
from .coordinator import MeltemDataUpdateCoordinator
from .entity import MeltemEntity, async_add_room_entities, room_has_entity
from .mode_codec import operation_mode_options
from .models import MeltemIntegrationConfigEntry, RoomConfig

__all__ = [
    "PARALLEL_UPDATES",
    "MeltemOperationModeSelect",
    "MeltemPresetModeSelect",
    "async_setup_entry",
]

# The coordinator serializes all gateway access itself.
PARALLEL_UPDATES = 0

_DIRECTIONAL_PRESET_MODES: Final[tuple[str, ...]] = (
    PRESET_MODE_EXTRACT_ONLY,
    PRESET_MODE_SUPPLY_ONLY,
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up Meltem select entities."""

    coordinator = entry.runtime_data.coordinator

    def entities_of(room: RoomConfig) -> list[SelectEntity]:
        entities: list[SelectEntity] = []
        if room_has_entity(room, "operation_mode"):
            entities.append(MeltemOperationModeSelect(coordinator, room))
        if room_has_entity(room, "preset_mode"):
            entities.append(MeltemPresetModeSelect(coordinator, room))
        return entities

    async_add_room_entities(coordinator, async_add_entities, entities_of)


class _MeltemSelectEntity(MeltemEntity, SelectEntity):
    """Shared base for Meltem operating-mode and quick-mode selects."""

    _requires_fresh_read_group = False

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
        object_key: str,
        options: list[str],
    ) -> None:
        super().__init__(coordinator, room, object_key)
        self._attr_options = [str(opt) for opt in options]

    def _validate_option(self, option: str) -> None:
        """Reject options outside the entity's offered choices before writing."""

        options = self.options
        if option not in options:
            raise ServiceValidationError(
                translation_domain=SELECT_DOMAIN,
                translation_key="not_valid_option",
                translation_placeholders={
                    "entity_id": self.entity_id or self._entity_key,
                    "option": option,
                    "options": ", ".join(options),
                },
            )


class MeltemOperationModeSelect(_MeltemSelectEntity):
    """Select entity for sensor-driven control modes and local app programs.

    Off, manual and unbalanced are reachable through the two fan entities and
    are therefore not offered here.
    """

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(
            coordinator,
            room,
            "operation_mode",
            operation_mode_options(room),
        )

    @property
    def current_option(self) -> str | None:
        if not self.coordinator.read_group_fresh(self.room.key, "flow_control"):
            return None
        operation_mode = self.room_state.operation_mode
        if operation_mode is None or operation_mode in self.options:
            return operation_mode
        # Any manual airflow state means no sensor control is running.
        if operation_mode in DIRECT_OPERATION_MODES:
            return OPERATION_MODE_INACTIVE
        return None

    async def async_select_option(self, option: str) -> None:
        self._validate_option(option)
        await self.coordinator.async_set_operation_mode(self.room.key, option)


class MeltemPresetModeSelect(_MeltemSelectEntity):
    """Select entity for the confirmed app-style keypad quick modes."""

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, "preset_mode", list(PRESET_MODE_OPTIONS))

    @property
    def current_option(self) -> str | None:
        optimistic = self.coordinator.optimistic_preset_mode(self.room.key)
        if optimistic is not None and optimistic in self.options:
            return optimistic
        if not self.coordinator.read_group_fresh(self.room.key, "flow_control"):
            return None
        state = self.room_state
        if state.preset_mode in self.options:
            return state.preset_mode
        # The decoder reports "no quick mode" as None once the mode is known, and
        # extract_only/supply_only are expressed by the two fan entities instead.
        if (
            state.preset_mode is None and state.operation_mode is not None
        ) or state.preset_mode in _DIRECTIONAL_PRESET_MODES:
            return PRESET_MODE_INACTIVE
        return None

    async def async_select_option(self, option: str) -> None:
        self._validate_option(option)
        if option == PRESET_MODE_INACTIVE:
            await self.coordinator.async_clear_preset_mode(self.room.key)
        else:
            await self.coordinator.async_set_preset_mode(self.room.key, option)
