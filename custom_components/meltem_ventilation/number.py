"""Writable number entities for Meltem units.

Each write is read back from the gateway before the call returns, so the
entity shows the value the unit actually stored after step normalization.
"""

from __future__ import annotations

from collections.abc import Mapping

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
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import ServiceValidationError, Unauthorized
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coercion import is_finite_number
from .const import CONTROL_SETTING_LIMITS, EXTERNAL_INPUT_LIMITS
from .coordinator import MeltemDataUpdateCoordinator
from .entity import MeltemEntity, async_add_room_entities, room_has_entity
from .models import MeltemIntegrationConfigEntry, RoomConfig

__all__ = [
    "CONTROL_SETTING_DESCRIPTIONS",
    "EXTERNAL_INPUT_NUMBER_DESCRIPTIONS",
    "PARALLEL_UPDATES",
    "MeltemControlSettingNumber",
    "MeltemExternalInputNumber",
    "async_setup_entry",
]


def _number_mode(unit: str, step: int) -> NumberMode:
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


def _control_setting(key: str, unit: str = PERCENTAGE) -> NumberEntityDescription:
    """Describe one control setting within the manufacturer's limits."""

    return _setting_description(key, CONTROL_SETTING_LIMITS, unit=unit)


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

    async def _async_require_admin_if_user(self) -> None:
        """Require an admin user for interactive writes while allowing automations/system calls."""

        context = self._context
        if context is None or context.user_id is None:
            return
        auth = getattr(self.hass, "auth", None)
        user = await auth.async_get_user(context.user_id) if auth is not None else None
        if user is None or getattr(user, "is_admin", False) is not True:
            raise Unauthorized(context=context, entity_id=self.entity_id)

    def _coerce_native_int(self, value: float) -> int:
        """Validate that a number value is finite and within limits before rounding."""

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
        return round(value)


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
    def _async_write_ha_state(self) -> None:
        self._last_reported_value = self._reported_value()
        super()._async_write_ha_state()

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
