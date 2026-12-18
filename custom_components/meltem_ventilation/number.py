"""Writable number entities for Meltem units.

Each write is read back from the gateway before the call returns, so the
entity shows the value the unit actually stored after step normalization.
"""

# Home Assistant types entity state as cached_property; like Home Assistant Core,
# these entities override it with plain properties computed from coordinator data.
# pyright: reportIncompatibleVariableOverride=false
from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass
from operator import attrgetter

from homeassistant.components.number import (
    NumberDeviceClass,
    NumberEntity,
    NumberEntityDescription,
    NumberMode,
)
from homeassistant.components.number.const import DOMAIN as NUMBER_DOMAIN
from homeassistant.const import (
    PERCENTAGE,
    EntityCategory,
    UnitOfRatio,
    UnitOfTime,
)
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import CONTROL_SETTING_LIMITS, EXTERNAL_INPUT_LIMITS
from .coordinator import MeltemDataUpdateCoordinator
from .entity import MeltemEntity, async_add_room_entities, room_has_entity
from .models import (
    MeltemIntegrationConfigEntry,
    RoomConfig,
    RoomState,
)


@dataclass(frozen=True, kw_only=True)
class MeltemControlSettingNumberDescription(NumberEntityDescription):
    """Describe one writable humidity/CO2 control setting."""

    value_fn: Callable[[RoomState], int | None]


def _control_setting(key: str, unit: str = PERCENTAGE) -> MeltemControlSettingNumberDescription:
    """Describe one control setting within the manufacturer's limits."""

    minimum, maximum, step = CONTROL_SETTING_LIMITS[key]
    return MeltemControlSettingNumberDescription(
        key=key,
        native_min_value=minimum,
        native_max_value=maximum,
        native_step=step,
        native_unit_of_measurement=unit,
        entity_category=EntityCategory.CONFIG,
        # Setting keys double as RoomState field names.
        value_fn=attrgetter(key),
    )


def _external_input_setting(
    key: str,
    *,
    unit: str,
    device_class: NumberDeviceClass | None = None,
) -> NumberEntityDescription:
    """Describe one external-input setting within the manufacturer's limits."""

    minimum, maximum, step = EXTERNAL_INPUT_LIMITS[key]
    return NumberEntityDescription(
        key=key,
        device_class=device_class,
        native_min_value=minimum,
        native_max_value=maximum,
        native_step=step,
        native_unit_of_measurement=unit,
        entity_category=EntityCategory.CONFIG,
        entity_registry_enabled_default=False,
    )


CONTROL_SETTING_DESCRIPTIONS: tuple[MeltemControlSettingNumberDescription, ...] = (
    _control_setting("humidity_starting_point"),
    _control_setting("humidity_min_level"),
    _control_setting("humidity_max_level"),
    _control_setting("co2_starting_point", UnitOfRatio.PARTS_PER_MILLION),
    _control_setting("co2_min_level"),
    _control_setting("co2_max_level"),
)

EXTERNAL_INPUT_NUMBER_DESCRIPTIONS: tuple[NumberEntityDescription, ...] = (
    _external_input_setting("external_input_level", unit=PERCENTAGE),
    _external_input_setting(
        "external_input_on_delay",
        unit=UnitOfTime.MINUTES,
        device_class=NumberDeviceClass.DURATION,
    ),
    _external_input_setting(
        "external_input_run_on",
        unit=UnitOfTime.MINUTES,
        device_class=NumberDeviceClass.DURATION,
    ),
)


# The coordinator serializes all gateway access itself.
PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up Meltem number entities."""

    coordinator = entry.runtime_data.coordinator

    def entities_of(room: RoomConfig) -> list[NumberEntity]:
        entities: list[NumberEntity] = [
            MeltemControlSettingNumber(coordinator, room, description)
            for description in CONTROL_SETTING_DESCRIPTIONS
            if room_has_entity(room, description.key)
        ]
        entities.extend(
            MeltemExternalInputNumber(coordinator, room, description)
            for description in EXTERNAL_INPUT_NUMBER_DESCRIPTIONS
            if room_has_entity(room, description.key)
        )
        return entities

    async_add_room_entities(coordinator, async_add_entities, entities_of)


def _coerce_native_int(entity: NumberEntity, value: float) -> int:
    """Validate that a number service value is finite before rounding it to an integer."""

    if not math.isfinite(value):
        raise ServiceValidationError(
            translation_domain=NUMBER_DOMAIN,
            translation_key="out_of_range",
            translation_placeholders={
                "value": str(value),
                "entity_id": entity.entity_id or entity.entity_description.key,
                "min_value": str(entity.native_min_value),
                "max_value": str(entity.native_max_value),
            },
        )
    return round(value)


def _number_mode(description: NumberEntityDescription) -> NumberMode:
    """Use a slider for coarse 10 % airflow-step settings and a box for exact inputs."""

    if description.native_unit_of_measurement == PERCENTAGE and description.native_step == 10:
        return NumberMode.SLIDER
    return NumberMode.BOX


class MeltemControlSettingNumber(MeltemEntity, NumberEntity):
    """Writable config number for humidity/CO2 automation thresholds."""

    entity_description: MeltemControlSettingNumberDescription

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
        description: MeltemControlSettingNumberDescription,
    ) -> None:
        super().__init__(coordinator, room, description.key)
        self.entity_description = description
        self._attr_mode = _number_mode(description)

    @property
    def native_value(self) -> float | None:
        value = self.entity_description.value_fn(self.room_state)
        return float(value) if value is not None else None

    async def async_set_native_value(self, value: float) -> None:
        await self.coordinator.async_set_control_setting(
            self.room.key, self.entity_description.key, _coerce_native_int(self, value)
        )


class MeltemExternalInputNumber(MeltemEntity, NumberEntity):
    """Writable config number for one on-demand external-input setting."""

    entity_description: NumberEntityDescription
    _requires_fresh_read_group = False

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
        description: NumberEntityDescription,
    ) -> None:
        super().__init__(coordinator, room, description.key)
        self.entity_description = description
        self._attr_mode = _number_mode(description)

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        key = self.entity_description.key
        self.coordinator.set_external_input_enabled(self.room.key, key, True)
        self.async_on_remove(
            lambda: self.coordinator.set_external_input_enabled(self.room.key, key, False)
        )
        self.async_on_remove(
            self.coordinator.async_add_diagnostic_listener(self.async_write_ha_state)
        )

    @property
    def available(self) -> bool:
        return super().available and self.native_value is not None

    @property
    def native_value(self) -> float | None:
        value = self.coordinator.external_input_value(self.room.key, self.entity_description.key)
        return float(value) if value is not None else None

    async def async_set_native_value(self, value: float) -> None:
        await self.coordinator.async_set_external_input_setting(
            self.room.key, self.entity_description.key, _coerce_native_int(self, value)
        )
