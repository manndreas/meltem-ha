"""Per-room availability, silence detection, read-group freshness, and health reporting."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from .. import read_health
from ..const import READ_FAILURE_THRESHOLD, READ_GROUP_ENTITY_KEYS
from ..diagnostics import connection_secrets, redact_error
from ..modbus_helpers import MeltemModbusError
from ..models import EMPTY_ROOM_STATE, ReadHealth, RoomState, gateway_connected
from ._types import (
    _BRIDGE_LOCAL_READ_GROUPS,
    ROOM_SILENT_AFTER_SECONDS,
    ROOM_UNAVAILABLE_AFTER_FAILURES,
)

if TYPE_CHECKING:
    from . import MeltemDataUpdateCoordinator

__all__ = [
    "data_health_attributes",
    "data_health_stale",
    "group_health",
    "last_successful_room_update",
    "log_room_availability",
    "read_group_available",
    "read_group_for_entity",
    "read_group_fresh",
    "room_available",
    "room_connectivity",
    "room_group_initializing",
    "room_initializing",
    "room_silent",
    "room_unavailable_reason",
]


def room_available(coordinator: MeltemDataUpdateCoordinator, room_key: str) -> bool:
    """Return whether one room still delivers usable data.

    A single unreachable unit must not make the other units look healthy
    while showing frozen values, so availability is tracked per room.
    """
    if coordinator._room_unavailable_reason(room_key) is not None:
        return False
    state = coordinator.safe_data.get(room_key)
    return state is not None and state.has_data


def room_unavailable_reason(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    *,
    state: RoomState | None = None,
) -> str | None:
    """Return why a room is unavailable despite cached data, or ``None``.

    A single unanswered request only pauses reads of the unit; its cached
    values stay valid, so availability waits for a run of failed jobs, a
    long silence, or the gateway's 30-minute RF communication-loss flag
    (register ``40101 = 1``) instead of flapping on one lost telegram.
    """
    runtime = coordinator._runtimes[room_key]
    if coordinator.is_slave_unbound(runtime.room.slave):
        return "unit unbound from gateway"
    if runtime.read_failures >= ROOM_UNAVAILABLE_AFTER_FAILURES:
        return f"after {runtime.read_failures} consecutive read failures"
    silent_for = coordinator.client.seconds_since_successful_read(runtime.room.slave)
    silent_limit = coordinator._scheduler.room_silent_after_seconds(
        floor_seconds=ROOM_SILENT_AFTER_SECONDS
    )
    if silent_for is not None and silent_for > silent_limit:
        return f"no successful read for more than {silent_limit:.0f} seconds"
    room_state = coordinator.safe_data.get(room_key) if state is None else state
    if room_state is not None and room_state.rf_comm_status is True:
        return "RF communication lost (no radio frame received for 30 minutes)"
    return None


def room_initializing(coordinator: MeltemDataUpdateCoordinator, room_key: str) -> bool:
    """Return whether a unit is still waiting for its initial data after startup."""
    if coordinator.room_available(room_key):
        return False
    state = coordinator.safe_data.get(room_key)
    if state is not None and state.has_data:
        return False
    if coordinator._room_unavailable_reason(room_key) is not None:
        return False
    if gateway_connected(coordinator.client.transport_diagnostics()) is False:
        return False
    if coordinator._scheduler.backoff_seconds is not None:
        return False
    return (
        coordinator._scheduler.elapsed_since_start() <= coordinator._scheduler.warmup_window_seconds
    )


def room_group_initializing(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    group_key: str,
) -> bool:
    """Return whether one read group is still waiting for its initial startup read."""
    if not coordinator.startup_in_progress:
        return False
    if coordinator._room_unavailable_reason(room_key) is not None:
        return False
    state = coordinator.safe_data.get(room_key) or coordinator._startup_states.get(room_key)
    health = (state or EMPTY_ROOM_STATE).read_health_for(group_key)
    return (
        health.last_successful_read is None and health.consecutive_failures < READ_FAILURE_THRESHOLD
    )


def room_connectivity(coordinator: MeltemDataUpdateCoordinator, room_key: str) -> bool | None:
    """Return unknown while unattempted or initializing during startup."""
    if coordinator.room_available(room_key):
        return True
    if coordinator._room_unavailable_reason(room_key) is not None:
        return False
    if coordinator.room_initializing(room_key):
        return None
    state = coordinator.safe_data.get(room_key) or coordinator._startup_states.get(room_key)
    if state is None or not any(health.last_attempt for _, health in state.group_read_health):
        return None
    return False


def last_successful_room_update(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
) -> datetime | None:
    """Return this room's latest successful supported read group."""
    room = coordinator._rooms_by_key[room_key]
    state = coordinator.safe_data.get(room_key, EMPTY_ROOM_STATE)
    return max(
        (
            health.last_successful_read
            for group, health in state.group_read_health
            if health.last_successful_read is not None
            and group not in _BRIDGE_LOCAL_READ_GROUPS
            and room.supports_any(READ_GROUP_ENTITY_KEYS[group])
        ),
        default=None,
    )


def log_room_availability(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    state: RoomState,
    error: MeltemModbusError | None,
) -> None:
    """Log once when a room becomes unavailable and once when it recovers.

    Runs after every read job of the room, so availability queries from
    entities, diagnostics, or system health stay free of side effects.
    """
    from . import _LOGGER

    runtime = coordinator._runtimes[room_key]
    reason = coordinator._room_unavailable_reason(room_key, state=state)
    if reason is not None:
        if not runtime.unavailable_logged:
            runtime.unavailable_logged = True
            if error is not None:
                reason = f"{reason}: {error}"
            _LOGGER.info("Meltem room %s unavailable: %s", room_key, reason)
    elif state.has_data and runtime.unavailable_logged:
        runtime.unavailable_logged = False
        _LOGGER.info("Meltem room %s reachable again", room_key)


def room_silent(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    *,
    state: RoomState | None = None,
) -> bool:
    """Return whether a unit has not answered or lost RF contact for a long time."""
    room_state = coordinator.safe_data.get(room_key) if state is None else state
    if room_state is not None and room_state.rf_comm_status is True:
        return True
    room = coordinator._rooms_by_key[room_key]
    silent_for = coordinator.client.seconds_since_successful_read(room.slave)
    if silent_for is None:
        # Never answered since startup.
        silent_for = coordinator._scheduler.elapsed_since_start()
    silent_limit = coordinator._scheduler.room_silent_after_seconds(
        floor_seconds=ROOM_SILENT_AFTER_SECONDS
    )
    return silent_for > silent_limit


def group_health(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    group_key: str,
) -> ReadHealth:
    """Return a group's current health, the baseline for ordering a write."""
    state = coordinator.safe_data.get(room_key) or coordinator._startup_states.get(room_key)
    return (state or EMPTY_ROOM_STATE).read_health_for(group_key)


def read_group_for_entity(entity_key: str) -> str | None:
    """Return the read-health group that owns one entity's value."""
    return read_health.read_group_for_entity(entity_key)


def read_group_fresh(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    group_key: str,
) -> bool:
    """Return whether the group's most recent attempt succeeded recently."""
    state = coordinator.safe_data.get(room_key)
    return state is not None and read_health.group_fresh(
        state,
        group_key,
        stale_after_overrides=coordinator._scheduler.stale_after_overrides(),
    )


def read_group_available(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    group_key: str,
) -> bool:
    """Return whether a group's values are recent and have recovered."""
    state = coordinator.safe_data.get(room_key)
    return state is not None and read_health.group_available(
        state,
        group_key,
        stale_after_overrides=coordinator._scheduler.stale_after_overrides(),
    )


def data_health_stale(coordinator: MeltemDataUpdateCoordinator, room_key: str) -> bool | None:
    """Return whether any read group or write confirmation is unhealthy."""
    return read_health.data_health_stale(
        coordinator.safe_data.get(room_key),
        writes_unhealthy=coordinator.write_confirmations.unhealthy(room_key),
        has_writes=coordinator.write_confirmations.has_any(room_key),
        stale_after_overrides=coordinator._scheduler.stale_after_overrides(),
    )


def data_health_attributes(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
) -> dict[str, dict[str, object]]:
    """Return per-group read health and write outcomes for one room."""
    secrets = connection_secrets(coordinator._entry.data)

    def _redact(message: str | None) -> str | None:
        return redact_error(message, secrets)

    return read_health.data_health_attributes(
        coordinator._rooms_by_key[room_key],
        coordinator.safe_data.get(room_key, EMPTY_ROOM_STATE),
        coordinator.write_confirmations.attributes(room_key, redact_error=_redact),
        redact_error=_redact,
        stale_after_overrides=coordinator._scheduler.stale_after_overrides(),
    )
