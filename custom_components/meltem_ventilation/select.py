"""Select entities for Meltem operating modes."""

# Home Assistant types entity state as cached_property; like Home Assistant Core,
# these entities override it with plain properties computed from coordinator data.
# pyright: reportIncompatibleVariableOverride=false
from __future__ import annotations

from homeassistant.components.select import SelectEntity
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import (
    CO2_PROFILES,
    DIRECT_OPERATION_MODES,
    HUMIDITY_PROFILES,
    OPERATION_MODE_AUTOMATIC,
    OPERATION_MODE_CO2_CONTROL,
    OPERATION_MODE_HUMIDITY_CONTROL,
    OPERATION_MODE_INACTIVE,
    PRESET_MODE_INACTIVE,
    PRESET_MODE_OPTIONS,
)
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
    """Set up Meltem select entities."""

    runtime_data: MeltemRuntimeData = entry.runtime_data
    coordinator = runtime_data.coordinator

    def entities_of(room: RoomConfig) -> list[SelectEntity]:
        entities: list[SelectEntity] = []
        if room_has_entity(room, "operation_mode"):
            entities.append(MeltemOperationModeSelect(coordinator, room))
        if room_has_entity(room, "preset_mode"):
            entities.append(MeltemPresetModeSelect(coordinator, room))
        return entities

    async_add_room_entities(coordinator, async_add_entities, entities_of)


class MeltemOperationModeSelect(MeltemEntity, SelectEntity):
    """Select entity for the sensor-driven control modes.

    Off, manual and unbalanced are reachable through the two fan entities and
    are therefore not offered here.
    """

    _requires_fresh_read_group = False
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, "operation_mode", "operation_mode")
        options = [OPERATION_MODE_INACTIVE]
        if room.profile in HUMIDITY_PROFILES:
            options.append(OPERATION_MODE_HUMIDITY_CONTROL)
        if room.profile in CO2_PROFILES:
            options.extend([OPERATION_MODE_CO2_CONTROL, OPERATION_MODE_AUTOMATIC])
        self._attr_options = options

    @property
    def current_option(self) -> str | None:
        if not self.coordinator.read_group_fresh(self.room.key, "flow_control"):
            return None
        operation_mode = self.room_state.operation_mode
        if operation_mode is None or operation_mode in self._attr_options:
            return operation_mode
        # Any manual airflow state means no sensor control is running.
        if operation_mode in DIRECT_OPERATION_MODES:
            return OPERATION_MODE_INACTIVE
        return None

    async def async_select_option(self, option: str) -> None:
        await self.coordinator.async_set_operation_mode(self.room.key, option)


class MeltemPresetModeSelect(MeltemEntity, SelectEntity):
    """Select entity for the confirmed app-style keypad quick modes."""

    _requires_fresh_read_group = False
    _attr_options = list(PRESET_MODE_OPTIONS)

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, "preset_mode", "preset_mode")

    @property
    def current_option(self) -> str | None:
        optimistic = self.coordinator.optimistic_preset_mode(self.room.key)
        if optimistic is not None and optimistic in self._attr_options:
            return optimistic
        if not self.coordinator.read_group_fresh(self.room.key, "flow_control"):
            return None
        state = self.room_state
        if state.preset_mode in self._attr_options:
            return state.preset_mode
        if state.preset_mode is None and state.operation_mode is None:
            return None
        # The decoder reports "no quick mode" as None once the mode is known, and
        # extract_only/supply_only are expressed by the two fan entities instead.
        return PRESET_MODE_INACTIVE

    async def async_select_option(self, option: str) -> None:
        if option == PRESET_MODE_INACTIVE:
            await self.coordinator.async_clear_preset_mode(self.room.key)
        else:
            await self.coordinator.async_set_preset_mode(self.room.key, option)
