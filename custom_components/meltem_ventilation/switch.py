"""Switch entities for Meltem units."""

# Home Assistant types entity state as cached_property; like Home Assistant Core,
# these entities override it with plain properties computed from coordinator data.
# pyright: reportIncompatibleVariableOverride=false
from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.const import STATE_ON
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.restore_state import RestoreEntity

from .coordinator import MeltemDataUpdateCoordinator
from .entity import MeltemEntity, async_add_room_entities, room_has_entity
from .models import MeltemIntegrationConfigEntry, MeltemRuntimeData, RoomConfig

# The coordinator serializes all gateway access itself.
PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up Meltem switch entities."""

    runtime_data: MeltemRuntimeData = entry.runtime_data
    coordinator = runtime_data.coordinator

    def entities_of(room: RoomConfig) -> list[SwitchEntity]:
        entities: list[SwitchEntity] = []
        if room_has_entity(room, "intensive"):
            entities.append(MeltemIntensiveSwitch(coordinator, room))
        if room_has_entity(room, "link_airflow"):
            entities.append(MeltemLinkAirflowSwitch(coordinator, room))
        return entities

    async_add_room_entities(coordinator, async_add_entities, entities_of)


class MeltemIntensiveSwitch(MeltemEntity, SwitchEntity):
    """Temporary intensive ventilation override.

    The unit ends the override on its own after a runtime configured in the
    Meltem app, so the switch can also flip back without user interaction.
    """

    _requires_fresh_read_group = False

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, "intensive", "intensive")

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

    _requires_fresh_read_group = False
    _requires_room_available = False

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, "link_airflow", "link_airflow")

    @property
    def available(self) -> bool:
        return True

    @property
    def is_on(self) -> bool:
        return self.coordinator.airflow_linked(self.room.key)

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        if (last_state := await self.async_get_last_state()) is not None:
            self.coordinator.set_airflow_linked(self.room.key, last_state.state == STATE_ON)

    async def async_will_remove_from_hass(self) -> None:
        if not self.coordinator.polling_stopped:
            self.coordinator.set_airflow_linked(self.room.key, False)
        await super().async_will_remove_from_hass()

    async def async_turn_on(self, **kwargs: Any) -> None:
        self.coordinator.set_airflow_linked(self.room.key, True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        self.coordinator.set_airflow_linked(self.room.key, False)
