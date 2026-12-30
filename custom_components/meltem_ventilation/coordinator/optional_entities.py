"""Optional room entity registry tracking and dynamic poll-job gating."""

from __future__ import annotations

from dataclasses import replace
from typing import TYPE_CHECKING

from homeassistant.core import Event, callback
from homeassistant.helpers import entity_registry as er

from .. import read_health
from ..const import (
    OPTIONAL_DIAGNOSTIC_READ_GROUPS,
    OPTIONAL_ROOM_ENTITY_KEYS,
    READ_GROUP_ENTITY_KEYS,
)
from ..identifiers import room_entity_unique_id
from ..models import RefreshPlan, RoomConfig, RoomState
from ..polling import JOB_GROUPS_BY_KEY, READ_GROUP_JOB_KEY, room_needs_job

if TYPE_CHECKING:
    from . import MeltemDataUpdateCoordinator

__all__ = [
    "_clear_optional_entity_field",
    "async_handle_entity_registry_updated",
    "disabled_optional_entities",
    "disabled_optional_entities_for_plan",
    "init_optional_room_entities",
    "on_optional_room_entity_disabled",
    "on_optional_room_entity_enabled",
    "optional_room_entity_enabled",
    "set_optional_room_entity_enabled",
]


def _clear_optional_entity_field(state: RoomState, entity_key: str) -> RoomState:
    """Clear one optional room entity's cached value on ``state`` if populated."""
    match entity_key:
        case "device_fault":
            return replace(state, device_fault=None) if state.device_fault is not None else state
        case "value_error_status":
            return (
                replace(state, value_error_status=None)
                if state.value_error_status is not None
                else state
            )
        case "rf_signal_strength":
            return (
                replace(state, rf_signal_strength=None)
                if state.rf_signal_strength is not None
                else state
            )
        case "operating_hours":
            return (
                replace(state, operating_hours=None) if state.operating_hours is not None else state
            )
        case "fan_motor_hours":
            return (
                replace(state, fan_motor_hours=None) if state.fan_motor_hours is not None else state
            )
        case _:
            return state


def init_optional_room_entities(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Seed optional room entity registry tracking from Home Assistant's entity registry."""
    # Optional disabled-by-default room diagnostic and operating-hours
    # entities stay unpolled until enabled in the entity registry or
    # mounted via MeltemEntity.async_added_to_hass.
    coordinator._optional_room_entity_uid_map = {
        room_entity_unique_id(coordinator._entry_id, room.key, entity_key): (room.key, entity_key)
        for room in coordinator.rooms
        for entity_key in OPTIONAL_ROOM_ENTITY_KEYS
        if room.supports(entity_key)
    }
    coordinator._optional_room_entity_id_map = {}
    coordinator._enabled_optional_entities = {room.key: set() for room in coordinator.rooms}
    registry = er.async_get(coordinator.hass)
    for reg_entry in er.async_entries_for_config_entry(registry, coordinator._entry_id):
        if (target := coordinator._optional_room_entity_uid_map.get(reg_entry.unique_id)) is None:
            continue
        room_key, entity_key = target
        coordinator._optional_room_entity_id_map[reg_entry.entity_id] = target
        if reg_entry.disabled_by is None:
            coordinator._enabled_optional_entities[room_key].add(entity_key)


def optional_room_entity_enabled(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    entity_key: str,
) -> bool:
    """Return whether one optional room entity is enabled for polling."""
    return entity_key in coordinator._enabled_optional_entities.get(room_key, ())


def disabled_optional_entities(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
) -> frozenset[str]:
    """Return the optional room entities currently disabled for ``room_key``."""
    enabled = coordinator._enabled_optional_entities.get(room_key)
    if not enabled:
        return OPTIONAL_ROOM_ENTITY_KEYS
    return OPTIONAL_ROOM_ENTITY_KEYS - enabled


def disabled_optional_entities_for_plan(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    refresh_plan: RefreshPlan,
) -> frozenset[str]:
    """Return disabled optional entities relevant to ``refresh_plan``."""
    disabled = coordinator._disabled_optional_entities(room_key)
    if not disabled:
        return frozenset()
    plan_entities = frozenset().union(
        *(READ_GROUP_ENTITY_KEYS[group] for group in refresh_plan.read_groups())
    )
    return disabled & plan_entities


@callback
def async_handle_entity_registry_updated(
    coordinator: MeltemDataUpdateCoordinator,
    event: Event[er.EventEntityRegistryUpdatedData],
) -> None:
    """Sync optional room entity polling immediately when registry disablement changes."""
    if coordinator._unloading or coordinator._polling_stopped:
        return
    data = event.data
    entity_id = data.get("entity_id")
    if not isinstance(entity_id, str):
        return
    old_entity_id = data.get("old_entity_id")
    if isinstance(old_entity_id, str) and old_entity_id != entity_id:
        if (moved := coordinator._optional_room_entity_id_map.pop(old_entity_id, None)) is not None:
            coordinator._optional_room_entity_id_map[entity_id] = moved

    if data.get("action") == "remove":
        if (removed := coordinator._optional_room_entity_id_map.pop(entity_id, None)) is not None:
            room_key, entity_key = removed
            coordinator.set_optional_room_entity_enabled(room_key, entity_key, False)
        return

    reg_entry = er.async_get(coordinator.hass).async_get(entity_id)
    if reg_entry is None or reg_entry.config_entry_id != coordinator._entry_id:
        return
    target = coordinator._optional_room_entity_uid_map.get(reg_entry.unique_id)
    if target is None:
        return
    room_key, entity_key = target
    coordinator._optional_room_entity_id_map[entity_id] = target
    coordinator.set_optional_room_entity_enabled(
        room_key, entity_key, reg_entry.disabled_by is None
    )


def set_optional_room_entity_enabled(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    entity_key: str,
    enabled: bool,
) -> None:
    """Poll an optional room diagnostic or operating-hours entity only while enabled."""
    if entity_key not in OPTIONAL_ROOM_ENTITY_KEYS:
        raise ValueError(f"Unsupported optional room entity {entity_key!r}")
    room = coordinator._rooms_by_key.get(room_key)
    if room is None or not room.supports(entity_key):
        return
    enabled_set = coordinator._enabled_optional_entities[room_key]
    if (entity_key in enabled_set) == enabled:
        return
    if enabled:
        enabled_set.add(entity_key)
        coordinator._on_optional_room_entity_enabled(room, entity_key)
    else:
        enabled_set.discard(entity_key)
        coordinator._on_optional_room_entity_disabled(room, entity_key)


def on_optional_room_entity_enabled(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    entity_key: str,
) -> None:
    """Enable the poll job for ``entity_key`` and clear stale hours health when needed."""
    if coordinator.is_slave_unbound(room.slave):
        return
    read_group = read_health.read_group_for_entity(entity_key)
    if read_group is None:
        return
    # If operating_hours is enabled after hours already succeeded for software_version
    # alone, clear the prior hours health while operating_hours is still unread so a
    # failed targeted refresh retries promptly instead of waiting an hour.
    if entity_key == "operating_hours":
        for store in (coordinator.data, coordinator._startup_states):
            if isinstance(store, dict) and (state := store.get(room.key)) is not None:
                if (
                    state.operating_hours is None
                    and state.read_health_for("hours").last_successful_read is not None
                ):
                    store[room.key] = state.without_read_health("hours")
    job_group = JOB_GROUPS_BY_KEY[READ_GROUP_JOB_KEY[read_group]]
    disabled = coordinator._disabled_optional_entities(room.key)
    if coordinator._scheduler.enable_job(room, job_group, due_now=True, disabled_entities=disabled):
        coordinator._schedule_next_tick()


def on_optional_room_entity_disabled(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    entity_key: str,
) -> None:
    """Stop polling ``entity_key`` if no sibling needs its job and purge cached values."""
    read_group = read_health.read_group_for_entity(entity_key)
    if read_group is None:
        return
    job_key = READ_GROUP_JOB_KEY[read_group]
    job_group = JOB_GROUPS_BY_KEY[job_key]
    disabled = coordinator._disabled_optional_entities(room.key)
    scheduler_changed = False
    if not room_needs_job(room, job_group, disabled_entities=disabled):
        scheduler_changed = coordinator._scheduler.remove_job(room.key, job_key)

    data_changed = False
    needs_shared_refresh = False
    for store in (coordinator.data, coordinator._startup_states):
        if not isinstance(store, dict) or (state := store.get(room.key)) is None:
            continue
        cleaned = _clear_optional_entity_field(state, entity_key)
        if read_group in OPTIONAL_DIAGNOSTIC_READ_GROUPS:
            cleaned = cleaned.without_read_health(read_group)
        elif cleaned.read_health_for(read_group).last_error is not None:
            cleaned = cleaned.without_read_health(read_group)
            needs_shared_refresh = True
        if cleaned != state:
            store[room.key] = cleaned
            if store is coordinator.data:
                data_changed = True

    if (
        needs_shared_refresh
        and not coordinator.is_slave_unbound(room.slave)
        and coordinator._scheduler.enable_job(
            room, job_group, due_now=True, disabled_entities=disabled
        )
    ):
        scheduler_changed = True
    if scheduler_changed:
        coordinator._schedule_next_tick()
    if data_changed and not coordinator._unloading and not coordinator._polling_stopped:
        coordinator._notify_room_listeners(room.key)
