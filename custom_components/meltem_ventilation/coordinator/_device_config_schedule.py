"""Weekly schedule probe and CRUD state machine for Meltem units."""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import Sequence
from dataclasses import replace
from typing import TYPE_CHECKING

from homeassistant.exceptions import HomeAssistantError, ServiceValidationError

from ..const import SCHEDULE_MAX_SLOTS
from ..frontend.subscriptions import FRONTEND_TOPIC_SCHEDULE
from ..modbus_helpers import MeltemModbusError
from ..models import RoomConfig, ScheduleSwitchPoint
from ..schedule import validate_schedule_batch_addition, validate_schedule_edit
from ._device_config_trickle import (
    _SCHEDULE_BACKOFF_KEY,
    DEVICE_SETTINGS_REFRESH_SECONDS,
    _SyncTarget,
    clear_busy,
    enqueue_target,
)

if TYPE_CHECKING:
    from .device_config import DeviceConfigManager


async def async_probe_schedule_non_empty(manager: DeviceConfigManager, room_key: str) -> bool:
    """Return whether ``room_key`` has at least one schedule switchpoint.

    Probes slot ``0`` on demand under ``schedule_lock`` -> ``_gateway_lock``
    when the room's schedule has not been synced yet.
    """

    from . import time

    room = manager._require_room(room_key)
    if manager._store.room_schedule_synced_at(room.key) is not None:
        return bool(manager._store.room_schedule(room.key))

    async with manager._schedule_locks[room.key]:
        if manager._store.room_schedule_synced_at(room.key) is not None:
            return bool(manager._store.room_schedule(room.key))
        async with manager._coordinator._gateway_lock:
            await manager._coordinator._async_wait_for_read_slot()
            try:
                slot0 = await manager._coordinator.client.read_schedule_slot(room, 0)
            except MeltemModbusError as err:
                manager._last_errors[room.key] = str(err)
                manager._raise_write_failed(room, err)

        if slot0 is None:
            manager._partial_schedule.pop(room.key, None)
            manager._store.set_schedule(room.key, (), debounce=False)
            manager._next_due[_SyncTarget(room.key, None)] = (
                time.monotonic() + DEVICE_SETTINGS_REFRESH_SECONDS
            )
            await manager._store.async_save_now()
            manager._coordinator._notify_room_listeners(room.key, topic=FRONTEND_TOPIC_SCHEDULE)
            return False

        enqueue_target(manager, _SyncTarget(room.key, None))
        return True


async def async_refresh_schedule(
    manager: DeviceConfigManager, room_key: str
) -> list[ScheduleSwitchPoint]:
    """Read the room's full weekly schedule yielding the gateway lock between slots."""

    room = manager._require_room(room_key)
    async with manager._schedule_locks[room.key]:
        points = await async_read_schedule_for_locked_room(manager, room)
        await async_commit_schedule(manager, room.key, points)
        return points


async def async_add_schedule_points(
    manager: DeviceConfigManager, room_key: str, points: Sequence[ScheduleSwitchPoint]
) -> list[ScheduleSwitchPoint]:
    """Atomically validate and add one or more weekly schedule switchpoints."""

    room = manager._require_room(room_key)
    async with manager._schedule_locks[room.key]:
        manager._partial_schedule.pop(room.key, None)
        current = await async_current_schedule_for_locked_room(manager, room)
        try:
            validate_schedule_batch_addition(current, points, profile=room.profile)
        except MeltemModbusError as err:
            raise ServiceValidationError(str(err)) from err

        wrote_any = False
        try:
            for point in points:
                async with manager._coordinator._gateway_lock:
                    await manager._coordinator.client.add_schedule_point(room, point)
                wrote_any = True
            refreshed = await async_read_schedule_for_locked_room(manager, room)
            await async_commit_schedule(manager, room.key, refreshed)
        except asyncio.CancelledError:
            invalidate_schedule_sync(manager, room.key)
            raise
        except MeltemModbusError as err:
            if wrote_any:
                await async_best_effort_resync_schedule(manager, room)
            manager._raise_write_failed(room, err)

        return refreshed


async def async_edit_schedule_point(
    manager: DeviceConfigManager,
    room_key: str,
    slot: int,
    point: ScheduleSwitchPoint,
    *,
    expected_timestamp: tuple[int, int, int] | None = None,
) -> list[ScheduleSwitchPoint]:
    """Validate and edit one weekly schedule switchpoint, then re-read compacted slots."""

    room = manager._require_room(room_key)
    async with manager._schedule_locks[room.key]:
        manager._partial_schedule.pop(room.key, None)
        current = await async_current_schedule_for_locked_room(manager, room)
        normalized = replace(point, slot=slot)
        try:
            validate_schedule_edit(current, slot, normalized, profile=room.profile)
        except MeltemModbusError as err:
            raise ServiceValidationError(str(err)) from err

        matched = next(existing for existing in current if existing.slot == slot)
        effective_expected = (
            (matched.day_of_week, matched.hour, matched.minute)
            if expected_timestamp is None
            else expected_timestamp
        )

        try:
            async with manager._coordinator._gateway_lock:
                await manager._coordinator.client.edit_schedule_point(
                    room, slot, normalized, expected_timestamp=effective_expected
                )
            refreshed = await async_read_schedule_for_locked_room(manager, room)
            await async_commit_schedule(manager, room.key, refreshed)
        except asyncio.CancelledError:
            invalidate_schedule_sync(manager, room.key)
            raise
        except MeltemModbusError as err:
            resynced = await async_best_effort_resync_schedule(manager, room)
            if (
                resynced
                and not manager._store.room_schedule(room.key)
                and manager._is_time_program_active(room.key)
            ):
                with contextlib.suppress(HomeAssistantError, MeltemModbusError):
                    await manager._coordinator._writes.async_set_time_program(room.key, False)
            manager._raise_write_failed(room, err)

        return refreshed


async def async_delete_schedule_point(
    manager: DeviceConfigManager,
    room_key: str,
    slot: int,
    *,
    expected_timestamp: tuple[int, int, int] | None = None,
) -> list[ScheduleSwitchPoint]:
    """Delete one weekly schedule switchpoint, auto-disarming if it was the last point."""

    room = manager._require_room(room_key)
    async with manager._schedule_locks[room.key]:
        manager._partial_schedule.pop(room.key, None)
        current = await async_current_schedule_for_locked_room(manager, room)
        matched = next((existing for existing in current if existing.slot == slot), None)
        if matched is None:
            raise ServiceValidationError(f"Schedule slot {slot} does not exist")

        matched_timestamp = (matched.day_of_week, matched.hour, matched.minute)
        if expected_timestamp is not None and expected_timestamp != matched_timestamp:
            raise ServiceValidationError(
                f"Schedule slot {slot} timestamp mismatch for room {room.key}: "
                f"expected {expected_timestamp}, found {matched_timestamp}"
            )

        preemptively_disarmed = False
        if len(current) == 1 and manager._is_time_program_active(room.key):
            await manager._coordinator._writes.async_set_time_program(room.key, False)
            preemptively_disarmed = True

        try:
            async with manager._coordinator._gateway_lock:
                await manager._coordinator.client.delete_schedule_point(
                    room, slot, expected_timestamp=matched_timestamp
                )
            refreshed = await async_read_schedule_for_locked_room(manager, room)
            if not refreshed and manager._is_time_program_active(room.key):
                await manager._coordinator._writes.async_set_time_program(room.key, False)
            await async_commit_schedule(manager, room.key, refreshed)
        except asyncio.CancelledError:
            invalidate_schedule_sync(manager, room.key)
            raise
        except MeltemModbusError as err:
            resynced = await async_best_effort_resync_schedule(manager, room)
            if preemptively_disarmed and resynced and manager._store.room_schedule(room.key):
                with contextlib.suppress(HomeAssistantError, MeltemModbusError):
                    await manager._coordinator._writes.async_set_time_program(
                        room.key, True, verify_non_empty=False
                    )
            manager._raise_write_failed(room, err)

        return refreshed


async def async_clear_schedule(
    manager: DeviceConfigManager, room_key: str
) -> list[ScheduleSwitchPoint]:
    """Auto-disarm if active and clear all weekly schedule switchpoints atomically."""

    room = manager._require_room(room_key)
    async with manager._schedule_locks[room.key]:
        manager._partial_schedule.pop(room.key, None)
        if manager._is_time_program_active(room.key):
            await manager._coordinator._writes.async_set_time_program(room.key, False)

        try:
            async with manager._coordinator._gateway_lock:
                await manager._coordinator.client.clear_schedule(room)
            await async_commit_schedule(manager, room.key, [])
        except asyncio.CancelledError:
            invalidate_schedule_sync(manager, room.key)
            raise
        except MeltemModbusError as err:
            await async_best_effort_resync_schedule(manager, room)
            manager._raise_write_failed(room, err)

        return []


async def async_current_schedule_for_locked_room(
    manager: DeviceConfigManager, room: RoomConfig
) -> list[ScheduleSwitchPoint]:
    if manager._store.room_schedule_synced_at(room.key) is not None:
        return manager._store.room_schedule(room.key)
    points = await async_read_schedule_for_locked_room(manager, room)
    await async_commit_schedule(manager, room.key, points)
    return points


async def async_read_schedule_for_locked_room(
    manager: DeviceConfigManager, room: RoomConfig
) -> list[ScheduleSwitchPoint]:
    manager._partial_schedule.pop(room.key, None)
    points: list[ScheduleSwitchPoint] = []
    for slot in range(SCHEDULE_MAX_SLOTS):
        async with manager._coordinator._gateway_lock:
            await manager._coordinator._async_wait_for_read_slot()
            try:
                point = await manager._coordinator.client.read_schedule_slot(room, slot)
            except MeltemModbusError as err:
                manager._last_errors[room.key] = str(err)
                manager._raise_write_failed(room, err)
        if point is None:
            break
        points.append(point)
    clear_busy(manager, room.slave, _SCHEDULE_BACKOFF_KEY)
    manager._last_errors.pop(room.key, None)
    return points


async def async_best_effort_resync_schedule(manager: DeviceConfigManager, room: RoomConfig) -> bool:
    try:
        points = await async_read_schedule_for_locked_room(manager, room)
    except HomeAssistantError, MeltemModbusError:
        invalidate_schedule_sync(manager, room.key)
        return False
    await async_commit_schedule(manager, room.key, points)
    return True


def invalidate_schedule_sync(manager: DeviceConfigManager, room_key: str) -> None:
    from . import time

    manager._partial_schedule.pop(room_key, None)
    manager._store.invalidate_schedule_sync(room_key)
    target = _SyncTarget(room_key, None)
    manager._next_due[target] = time.monotonic()
    if enqueue_target(manager, target) and not manager._should_abort():
        manager._coordinator._schedule_next_tick()


async def async_commit_schedule(
    manager: DeviceConfigManager, room_key: str, points: Sequence[ScheduleSwitchPoint]
) -> None:
    from . import time

    manager._store.set_schedule(room_key, points, debounce=False)
    manager._next_due[_SyncTarget(room_key, None)] = (
        time.monotonic() + DEVICE_SETTINGS_REFRESH_SECONDS
    )
    await manager._store.async_save_now()
    manager._coordinator._notify_room_listeners(room_key, topic=FRONTEND_TOPIC_SCHEDULE)
