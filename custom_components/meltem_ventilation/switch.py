"""Switch entities for Meltem units."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import STATE_OFF, STATE_ON, EntityCategory
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.restore_state import RestoreEntity

from .coordinator import MeltemDataUpdateCoordinator
from .device_settings import DeviceSettingSpec, device_settings_for_profile
from .entity import MeltemEntity, async_add_room_entities, room_has_entity
from .models import MeltemIntegrationConfigEntry, RoomConfig

__all__ = [
    "PARALLEL_UPDATES",
    "MeltemDeviceSettingSwitch",
    "MeltemIntensiveSwitch",
    "MeltemLinkAirflowSwitch",
    "MeltemTimeProgramSwitch",
    "async_setup_entry",
]

# The coordinator serializes all gateway access itself.
PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up Meltem switch entities."""

    coordinator = entry.runtime_data.coordinator

    def entities_of(room: RoomConfig) -> list[SwitchEntity]:
        entities: list[SwitchEntity] = []
        if room_has_entity(room, "intensive"):
            entities.append(MeltemIntensiveSwitch(coordinator, room))
        if room_has_entity(room, "link_airflow"):
            entities.append(MeltemLinkAirflowSwitch(coordinator, room))
        if room_has_entity(room, "time_program"):
            entities.append(MeltemTimeProgramSwitch(coordinator, room))
        entities.extend(
            MeltemDeviceSettingSwitch(coordinator, room, spec)
            for spec in device_settings_for_profile(room.profile)
            if spec.domain == "switch" and room_has_entity(room, spec.key)
        )
        return entities

    async_add_room_entities(coordinator, async_add_entities, entities_of)


class MeltemIntensiveSwitch(MeltemEntity, SwitchEntity):
    """Temporary intensive ventilation override.

    The unit ends the override on its own after a runtime configured in the
    Meltem app, so the switch can also flip back without user interaction.
    """

    _requires_fresh_read_group = False

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, "intensive")

    @property
    def is_on(self) -> bool | None:
        optimistic = self.coordinator.optimistic_intensive(self.room.key)
        if optimistic is not None:
            return optimistic
        if not self.coordinator.read_group_fresh(self.room.key, "intensive"):
            return None
        return self.room_state.intensive_active

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.coordinator.async_activate_intensive(self.room.key)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.coordinator.async_deactivate_intensive(self.room.key)


class MeltemLinkAirflowSwitch(MeltemEntity, RestoreEntity, SwitchEntity):
    """Couple supply and extract fan controls so either slider writes balanced airflow."""

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, "link_airflow")

    @property
    def available(self) -> bool:
        return True

    @property
    def is_on(self) -> bool:
        return self.coordinator.airflow_linked(self.room.key)

    async def async_added_to_hass(self) -> None:
        if (last_state := await self.async_get_last_state()) is not None and last_state.state in (
            STATE_ON,
            STATE_OFF,
        ):
            self.coordinator.set_airflow_linked(self.room.key, last_state.state == STATE_ON)
        await super().async_added_to_hass()

    @callback
    def async_entity_id_changed(self, old_entity_id: str) -> None:
        """Keep airflow coupling intact when the entity ID is renamed in place."""

        super().async_entity_id_changed(old_entity_id)

    def _should_uncouple_on_remove(self) -> bool:
        """Return whether removing this switch should uncouple directional fans.

        Disabling or deleting the entity while the config entry stays loaded
        releases the coupling so a hidden switch does not silently keep linking
        the fans. Unloading, reloading, or stopping leaves it untouched.
        """

        if self.coordinator.polling_stopped or (self.hass is not None and self.hass.is_stopping):
            return False
        config_entry = self.coordinator.config_entry
        return config_entry is None or config_entry.state is ConfigEntryState.LOADED

    async def async_will_remove_from_hass(self) -> None:
        if self._should_uncouple_on_remove():
            self.coordinator.set_airflow_linked(self.room.key, False)
        await super().async_will_remove_from_hass()

    async def async_turn_on(self, **kwargs: Any) -> None:
        self.coordinator.set_airflow_linked(self.room.key, True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        self.coordinator.set_airflow_linked(self.room.key, False)


class MeltemTimeProgramSwitch(MeltemEntity, SwitchEntity):
    """Primary household switch to enable or disable the unit's weekly schedule."""

    _requires_fresh_read_group = False

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, "time_program")

    @property
    def is_on(self) -> bool | None:
        optimistic = self.coordinator.optimistic_time_program(self.room.key)
        if optimistic is not None:
            return optimistic
        if not self.coordinator.read_group_fresh(self.room.key, "flow_control"):
            return None
        return self.room_state.time_program_active

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.coordinator.async_set_time_program(self.room.key, True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.coordinator.async_set_time_program(self.room.key, False)


class MeltemDeviceSettingSwitch(MeltemEntity, SwitchEntity):
    """Writable config switch for one persistent boolean Meltem device setting."""

    _requires_fresh_read_group = False
    _attr_entity_category = EntityCategory.CONFIG
    _attr_entity_registry_enabled_default = False

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
        spec: DeviceSettingSpec,
    ) -> None:
        self._spec = spec
        super().__init__(coordinator, room, spec.key)

    @property
    def available(self) -> bool:
        return super().available and not self.coordinator.device_setting_unsupported(
            self.room.key, self._spec.key
        )

    @property
    def is_on(self) -> bool | None:
        value = self.coordinator.device_setting_value(self.room.key, self._spec.key)
        return value if isinstance(value, bool) else None

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._async_require_admin_if_user()
        await self.coordinator.async_set_device_setting(self.room.key, self._spec.key, True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._async_require_admin_if_user()
        await self.coordinator.async_set_device_setting(self.room.key, self._spec.key, False)
