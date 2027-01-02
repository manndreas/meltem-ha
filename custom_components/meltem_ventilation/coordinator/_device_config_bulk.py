"""Bus-protected bulk copy for persistent device settings and weekly schedules."""

from __future__ import annotations

import asyncio
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING, Final

from homeassistant.exceptions import HomeAssistantError, ServiceValidationError

from ..device_settings import (
    DEVICE_SETTINGS_BY_KEY,
    device_settings_for_profile,
    encode_device_setting_value,
    get_device_setting_by_key,
)
from ..modbus_helpers import MeltemModbusError, MeltemUnsupportedSettingError
from ..models import DeviceSettingValue, RoomConfig, ScheduleSwitchPoint
from ..schedule import SCHEDULE_MODE_PROFILES, schedules_equal
from ._device_config_schedule import (
    async_best_effort_resync_schedule,
    async_commit_schedule,
    async_current_schedule_for_locked_room,
    async_read_schedule_for_locked_room,
    invalidate_schedule_sync,
)

if TYPE_CHECKING:
    from .device_config import DeviceConfigManager

BULK_COPY_STEP_YIELD_SECONDS: Final = 0.25


@dataclass(frozen=True, slots=True)
class CopyDeviceSettingsUnitResult:
    """Per-target outcome of a bus-paced device-settings bulk copy."""

    room_key: str
    copied: tuple[str, ...] = ()
    skipped: tuple[str, ...] = ()
    clamped: tuple[str, ...] = ()
    unsupported: tuple[str, ...] = ()
    aborted: bool = False


@dataclass(frozen=True, slots=True)
class CopyScheduleUnitResult:
    """Per-target outcome of a bus-paced weekly-schedule bulk copy."""

    room_key: str
    copied_count: int = 0
    skipped: bool = False
    warnings: tuple[str, ...] = ()
    rearmed: bool = False
    aborted: bool = False


def _filter_compatible_schedule_points(
    target_room: RoomConfig,
    source_points: Sequence[ScheduleSwitchPoint],
) -> tuple[list[ScheduleSwitchPoint], tuple[str, ...]]:
    """Split ``source_points`` into profile-compatible points and skipped-point warnings."""

    compatible: list[ScheduleSwitchPoint] = []
    warnings: list[str] = []
    for point in source_points:
        if target_room.profile in SCHEDULE_MODE_PROFILES.get(point.mode, ()):
            compatible.append(point)
        else:
            warnings.append(
                f"Skipped {point.mode} at day {point.day_of_week} "
                f"{point.hour:02d}:{point.minute:02d} (unsupported on {target_room.profile})"
            )
    return compatible, tuple(warnings)


def _values_equal(left: DeviceSettingValue, right: DeviceSettingValue) -> bool:
    if isinstance(left, bool) or isinstance(right, bool):
        return left is right
    return left == right


def _resolve_copy_setting_keys(
    source_room: RoomConfig, setting_keys: Sequence[str] | None
) -> list[str]:
    if setting_keys is None:
        return [spec.key for spec in device_settings_for_profile(source_room.profile)]
    resolved: list[str] = []
    for key in dict.fromkeys(setting_keys):
        try:
            get_device_setting_by_key(key, profile=source_room.profile)
        except MeltemModbusError as err:
            raise ServiceValidationError(str(err)) from err
        resolved.append(key)
    return resolved


async def _async_load_source_tag_values(
    manager: DeviceConfigManager, source_room: RoomConfig, keys: Sequence[str]
) -> dict[str, DeviceSettingValue]:
    from . import async_sleep

    values: dict[str, DeviceSettingValue] = {}
    for key in keys:
        if manager._should_abort():
            break
        if manager.device_setting_unsupported(source_room.key, key):
            continue
        cached = manager._store.tag_value(source_room.key, key)
        if cached is not None:
            values[key] = cached
            continue
        try:
            values[key] = await manager.async_read_device_setting_now(source_room.key, key)
        except MeltemUnsupportedSettingError:
            continue
        except MeltemModbusError as err:
            manager._raise_write_failed(source_room, err)
        await async_sleep(BULK_COPY_STEP_YIELD_SECONDS)
    return values


async def _async_copy_tags_to_target(
    manager: DeviceConfigManager,
    target_room: RoomConfig,
    source_values: Mapping[str, DeviceSettingValue],
) -> CopyDeviceSettingsUnitResult:
    from . import async_sleep

    copied: list[str] = []
    skipped: list[str] = []
    clamped: list[str] = []
    unsupported: list[str] = []
    aborted = False

    normalized_supported: dict[str, DeviceSettingValue] = {}
    for key, source_val in source_values.items():
        spec = DEVICE_SETTINGS_BY_KEY[key]
        if target_room.profile not in spec.profiles or manager.device_setting_unsupported(
            target_room.key, key
        ):
            continue
        _raw, normalized = encode_device_setting_value(
            spec, source_val, profile=target_room.profile
        )
        normalized_supported[key] = normalized

    ordered_supported = (
        await manager._coordinator._writes.async_order_unit_settings_keys(
            target_room, normalized_supported
        )
        if normalized_supported and not manager._should_abort()
        else list(normalized_supported)
    )
    supported_iter = iter(ordered_supported)
    ordered_keys = [
        next(supported_iter) if key in normalized_supported else key for key in source_values
    ]

    for key in ordered_keys:
        source_val = source_values[key]
        if manager._should_abort():
            aborted = True
            break
        if key not in normalized_supported:
            unsupported.append(key)
            continue
        normalized = normalized_supported[key]
        if normalized != source_val:
            clamped.append(f"{key}: {source_val} -> {normalized}")
        current_val = manager._store.tag_value(target_room.key, key)
        if current_val is not None and _values_equal(current_val, normalized):
            skipped.append(key)
            continue
        try:
            await manager._coordinator.async_set_device_setting(target_room.key, key, normalized)
        except HomeAssistantError as err:
            if isinstance(err.__cause__, MeltemUnsupportedSettingError):
                unsupported.append(key)
                continue
            raise
        copied.append(key)
        await async_sleep(BULK_COPY_STEP_YIELD_SECONDS)

    return CopyDeviceSettingsUnitResult(
        room_key=target_room.key,
        copied=tuple(copied),
        skipped=tuple(skipped),
        clamped=tuple(clamped),
        unsupported=tuple(unsupported),
        aborted=aborted,
    )


async def async_copy_device_settings(
    manager: DeviceConfigManager,
    source_room_key: str,
    target_room_keys: Sequence[str],
    *,
    setting_keys: Sequence[str] | None = None,
) -> list[CopyDeviceSettingsUnitResult]:
    """Copy device settings from one room to target rooms with diff/skip and lock yields."""

    source_room = manager._require_room(source_room_key)
    target_rooms = manager._resolve_target_rooms(source_room.key, target_room_keys)
    candidate_keys = _resolve_copy_setting_keys(source_room, setting_keys)

    source_values = await _async_load_source_tag_values(manager, source_room, candidate_keys)
    results: list[CopyDeviceSettingsUnitResult] = []
    for target_room in target_rooms:
        if manager._should_abort():
            results.append(CopyDeviceSettingsUnitResult(room_key=target_room.key, aborted=True))
            break
        result = await _async_copy_tags_to_target(manager, target_room, source_values)
        results.append(result)
        if result.aborted:
            break
    await manager._store.async_save_now()
    return results


async def _async_replace_locked_schedule_points(
    manager: DeviceConfigManager,
    target_room: RoomConfig,
    compatible: Sequence[ScheduleSwitchPoint],
) -> bool:
    """Clear and rewrite compatible schedule switchpoints while holding the room lock.

    Returns ``True`` if aborted mid-copy, ``False`` if all points were written.
    """

    from . import async_sleep

    try:
        async with manager._coordinator._gateway_lock:
            await manager._coordinator.client.clear_schedule(target_room)
    except MeltemModbusError as err:
        invalidate_schedule_sync(manager, target_room.key)
        manager._raise_write_failed(target_room, err)
    await async_sleep(BULK_COPY_STEP_YIELD_SECONDS)

    for point in compatible:
        if manager._should_abort():
            return True
        try:
            async with manager._coordinator._gateway_lock:
                await manager._coordinator.client.add_schedule_point(target_room, point)
        except MeltemModbusError as err:
            await async_best_effort_resync_schedule(manager, target_room)
            manager._raise_write_failed(target_room, err)
        await async_sleep(BULK_COPY_STEP_YIELD_SECONDS)
    return manager._should_abort()


async def _async_copy_schedule_to_target(
    manager: DeviceConfigManager,
    target_room: RoomConfig,
    source_points: Sequence[ScheduleSwitchPoint],
) -> CopyScheduleUnitResult:
    from . import async_sleep

    compatible, warnings = _filter_compatible_schedule_points(target_room, source_points)

    async with manager._schedule_locks[target_room.key]:
        manager._partial_schedule.pop(target_room.key, None)
        target_current = await async_current_schedule_for_locked_room(manager, target_room)
        if schedules_equal(target_current, compatible):
            return CopyScheduleUnitResult(
                room_key=target_room.key,
                copied_count=0,
                skipped=True,
                warnings=warnings,
            )

        was_active = manager._is_time_program_active(target_room.key)
        if was_active:
            await manager._coordinator._writes.async_set_time_program(target_room.key, False)
            await async_sleep(BULK_COPY_STEP_YIELD_SECONDS)

        if manager._should_abort():
            return CopyScheduleUnitResult(
                room_key=target_room.key,
                warnings=warnings,
                aborted=True,
            )

        try:
            if await _async_replace_locked_schedule_points(manager, target_room, compatible):
                invalidate_schedule_sync(manager, target_room.key)
                return CopyScheduleUnitResult(
                    room_key=target_room.key,
                    warnings=warnings,
                    aborted=True,
                )

            refreshed = await async_read_schedule_for_locked_room(manager, target_room)
            await async_commit_schedule(manager, target_room.key, refreshed)

            rearmed = False
            if was_active and refreshed:
                await manager._coordinator._writes.async_set_time_program(
                    target_room.key, True, verify_non_empty=False
                )
                rearmed = True
        except asyncio.CancelledError:
            invalidate_schedule_sync(manager, target_room.key)
            raise

        return CopyScheduleUnitResult(
            room_key=target_room.key,
            copied_count=len(refreshed),
            skipped=False,
            warnings=warnings,
            rearmed=rearmed,
            aborted=False,
        )


async def async_copy_schedule(
    manager: DeviceConfigManager,
    source_room_key: str,
    target_room_keys: Sequence[str],
) -> list[CopyScheduleUnitResult]:
    """Copy weekly schedule from one room to target rooms safely with lock yields."""

    source_room = manager._require_room(source_room_key)
    target_rooms = manager._resolve_target_rooms(source_room.key, target_room_keys)
    if manager._store.room_schedule_synced_at(source_room.key) is None:
        source_points = await manager.async_refresh_schedule(source_room.key)
    else:
        source_points = manager._store.room_schedule(source_room.key)

    results: list[CopyScheduleUnitResult] = []
    for target_room in target_rooms:
        if manager._should_abort():
            results.append(CopyScheduleUnitResult(room_key=target_room.key, aborted=True))
            break
        result = await _async_copy_schedule_to_target(manager, target_room, source_points)
        results.append(result)
        if result.aborted:
            break
    return results
