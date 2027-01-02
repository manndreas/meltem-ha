"""Writable number entities for Meltem units.

Each write is read back from the gateway before the call returns, so the
entity shows the value the unit actually stored after step normalization.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from types import MappingProxyType
from typing import Final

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
    UnitOfTemperature,
    UnitOfTime,
    UnitOfVolumeFlowRate,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coercion import is_finite_number
from .const import CONTROL_SETTING_LIMITS, EXTERNAL_INPUT_LIMITS
from .coordinator import MeltemDataUpdateCoordinator
from .device_settings import (
    DEVICE_SETTING_SPECS,
    DeviceSettingSpec,
    device_setting_step,
    device_settings_for_profile,
)
from .entity import MeltemEntity, async_add_room_entities, room_has_entity
from .models import MeltemIntegrationConfigEntry, RoomConfig

__all__ = [
    "CONTROL_SETTING_DESCRIPTIONS",
    "DEVICE_SETTING_NUMBER_DESCRIPTIONS",
    "EXTERNAL_INPUT_NUMBER_DESCRIPTIONS",
    "PARALLEL_UPDATES",
    "MeltemControlSettingNumber",
    "MeltemDeviceSettingNumber",
    "MeltemExternalInputNumber",
    "async_setup_entry",
]


def _number_mode(unit: str | None, step: int | float) -> NumberMode:
    """Use a slider for coarse 10 % airflow-step settings and a box for exact inputs."""

    if unit == PERCENTAGE and step == 10:
        return NumberMode.SLIDER
    return NumberMode.BOX


def _setting_description(
    key: str,
    limits: Mapping[str, tuple[int, int, int]],
    *,
    unit: str,
    device_class: NumberDeviceClass | None = None,
    enabled_default: bool = True,
) -> NumberEntityDescription:
    """Describe one writable Meltem setting within the manufacturer's limits."""

    minimum, maximum, step = limits[key]
    return NumberEntityDescription(
        key=key,
        device_class=device_class,
        mode=_number_mode(unit, step),
        native_min_value=minimum,
        native_max_value=maximum,
        native_step=step,
        native_unit_of_measurement=unit,
        entity_category=EntityCategory.CONFIG,
        entity_registry_enabled_default=enabled_default,
    )


def _control_setting(
    key: str,
    unit: str = PERCENTAGE,
    *,
    device_class: NumberDeviceClass | None = None,
) -> NumberEntityDescription:
    """Describe one control setting within the manufacturer's limits."""

    return _setting_description(
        key,
        CONTROL_SETTING_LIMITS,
        unit=unit,
        device_class=device_class,
        enabled_default=False,
    )


def _external_input_setting(
    key: str,
    *,
    unit: str,
    device_class: NumberDeviceClass | None = None,
) -> NumberEntityDescription:
    """Describe one external-input setting within the manufacturer's limits."""

    return _setting_description(
        key,
        EXTERNAL_INPUT_LIMITS,
        unit=unit,
        device_class=device_class,
        enabled_default=False,
    )


CONTROL_SETTING_DESCRIPTIONS: tuple[NumberEntityDescription, ...] = (
    _control_setting("humidity_starting_point", device_class=NumberDeviceClass.HUMIDITY),
    _control_setting("humidity_min_level"),
    _control_setting("humidity_max_level"),
    _control_setting(
        "co2_starting_point",
        UnitOfRatio.PARTS_PER_MILLION,
        device_class=NumberDeviceClass.CO2,
    ),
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


_DEVICE_SETTING_UNIT_CLASS: Final[
    Mapping[str | None, tuple[str | None, NumberDeviceClass | None]]
] = MappingProxyType(
    {
        # Raw firmware °C and m³/h tags keep device_class = None so Home
        # Assistant never converts hardware step grids under imperial (°F / CFM).
        "m³/h": (UnitOfVolumeFlowRate.CUBIC_METERS_PER_HOUR, None),
        "°C": (UnitOfTemperature.CELSIUS, None),
        "min": (UnitOfTime.MINUTES, NumberDeviceClass.DURATION),
        "s": (UnitOfTime.SECONDS, NumberDeviceClass.DURATION),
        "ppm": (
            UnitOfRatio.PARTS_PER_MILLION,
            NumberDeviceClass.VOLATILE_ORGANIC_COMPOUNDS_PARTS,
        ),
    }
)


def _device_setting_description(
    spec: DeviceSettingSpec,
    *,
    profile: str | None = None,
) -> NumberEntityDescription:
    """Describe one persistent device-setting number entity."""

    unit, device_class = _DEVICE_SETTING_UNIT_CLASS.get(spec.unit, (spec.unit, None))
    step_raw = device_setting_step(spec, profile) if profile is not None else spec.step_ii
    if spec.scale > 1:
        # Preserve float literals (0.0, 50.0, 0.5) so HA renders 1-decimal precision.
        min_value: float = float(spec.write_min)
        max_value: float = float(spec.write_max)
        step: float = float(step_raw)
    else:
        min_value = int(spec.write_min)
        max_value = int(spec.write_max)
        step = int(step_raw)
    return NumberEntityDescription(
        key=spec.key,
        device_class=device_class,
        mode=_number_mode(unit, step),
        native_min_value=min_value,
        native_max_value=max_value,
        native_step=step,
        native_unit_of_measurement=unit,
        entity_category=EntityCategory.CONFIG,
        entity_registry_enabled_default=False,
    )


DEVICE_SETTING_NUMBER_DESCRIPTIONS: tuple[NumberEntityDescription, ...] = tuple(
    _device_setting_description(spec) for spec in DEVICE_SETTING_SPECS if spec.domain == "number"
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
        entities.extend(
            MeltemDeviceSettingNumber(coordinator, room, spec)
            for spec in device_settings_for_profile(room.profile)
            if spec.domain == "number" and room_has_entity(room, spec.key)
        )
        return entities

    async_add_room_entities(coordinator, async_add_entities, entities_of)


class _MeltemNumberEntity(MeltemEntity, NumberEntity):
    """Shared base for writable Meltem configuration number entities."""

    entity_description: NumberEntityDescription

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
        description: NumberEntityDescription,
    ) -> None:
        super().__init__(coordinator, room, description.key)
        self.entity_description = description

    def _validate_native_value(self, value: float) -> float:
        """Validate that a number value is finite and within limits."""

        if (
            not is_finite_number(value)
            or value < self.native_min_value
            or value > self.native_max_value
        ):
            raise ServiceValidationError(
                translation_domain=NUMBER_DOMAIN,
                translation_key="out_of_range",
                translation_placeholders={
                    "value": str(value),
                    "entity_id": self.entity_id or self.entity_description.key,
                    "min_value": str(self.native_min_value),
                    "max_value": str(self.native_max_value),
                },
            )
        return float(value)

    def _coerce_native_int(self, value: float) -> int:
        """Validate that a number value is finite and within limits before rounding."""

        return math.floor(self._validate_native_value(value) + 0.5)

    def _coerce_native_half_step(self, value: float) -> float:
        """Validate and round a number value to the nearest 0.5 step (half-up)."""

        validated = self._validate_native_value(value)
        return math.floor(validated * 2.0 + 0.5) / 2.0


class MeltemControlSettingNumber(_MeltemNumberEntity):
    """Writable config number for humidity/CO2 automation thresholds."""

    @property
    def native_value(self) -> float | None:
        value: int | None = getattr(self.room_state, self.entity_description.key)
        return float(value) if value is not None else None

    async def async_set_native_value(self, value: float) -> None:
        await self._async_require_admin_if_user()
        await self.coordinator.async_set_control_setting(
            self.room.key, self.entity_description.key, self._coerce_native_int(value)
        )


class MeltemExternalInputNumber(_MeltemNumberEntity):
    """Writable config number for one on-demand external-input setting."""

    _requires_fresh_read_group = False

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
        description: NumberEntityDescription,
    ) -> None:
        super().__init__(coordinator, room, description)
        self._last_reported_value: float | None = None

    def _reported_value(self) -> float | None:
        """Return the reported state value when available, else ``None``."""

        if not super().available:
            return None
        return self.native_value

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        key = self.entity_description.key
        self.coordinator.set_external_input_enabled(self.room.key, key, True)
        self.async_on_remove(
            lambda: self.coordinator.set_external_input_enabled(self.room.key, key, False)
        )
        self._last_reported_value = self._reported_value()
        self.async_on_remove(
            self.coordinator.async_add_diagnostic_listener(self._async_refresh_if_changed)
        )

    @callback
    def _handle_coordinator_update(self) -> None:
        if not self.coordinator.room_updated(self.room.key):
            return
        self._last_reported_value = self._reported_value()
        super()._handle_coordinator_update()

    @callback
    def _async_refresh_if_changed(self) -> None:
        reported = self._reported_value()
        if reported == self._last_reported_value:
            return
        self._last_reported_value = reported
        self.async_write_ha_state()

    @property
    def available(self) -> bool:
        return self._reported_value() is not None

    @property
    def native_value(self) -> float | None:
        value = self.coordinator.external_input_value(self.room.key, self.entity_description.key)
        return float(value) if value is not None else None

    async def async_set_native_value(self, value: float) -> None:
        await self._async_require_admin_if_user()
        await self.coordinator.async_set_external_input_setting(
            self.room.key, self.entity_description.key, self._coerce_native_int(value)
        )


class MeltemDeviceSettingNumber(_MeltemNumberEntity):
    """Writable config number for one persistent Meltem device setting."""

    _requires_fresh_read_group = False

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
        spec: DeviceSettingSpec,
    ) -> None:
        self._spec = spec
        super().__init__(
            coordinator,
            room,
            _device_setting_description(spec, profile=room.profile),
        )

    @property
    def available(self) -> bool:
        return super().available and not self.coordinator.device_setting_unsupported(
            self.room.key, self._spec.key
        )

    @property
    def native_value(self) -> int | float | None:
        value = self.coordinator.device_setting_value(self.room.key, self._spec.key)
        if isinstance(value, bool) or not is_finite_number(value):
            return None
        if self._spec.scale > 1:
            return float(value)
        return int(value)

    async def async_set_native_value(self, value: float) -> None:
        await self._async_require_admin_if_user()
        coerced: int | float = (
            self._coerce_native_half_step(value)
            if self._spec.scale > 1
            else self._coerce_native_int(value)
        )
        await self.coordinator.async_set_device_setting(self.room.key, self._spec.key, coerced)
