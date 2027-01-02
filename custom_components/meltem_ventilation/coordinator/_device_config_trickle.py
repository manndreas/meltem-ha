"""Two-tier background device-config trickle, fairness scheduling, and manual sync."""

from __future__ import annotations

import contextlib
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import TYPE_CHECKING, Final

from homeassistant.exceptions import HomeAssistantError
from homeassistant.util import dt as dt_util

from ..coercion import parse_iso_utc
from ..const import SCHEDULE_MAX_SLOTS, TAG_ID_AVAILABLE_SENSORS
from ..device_settings import (
    DEVICE_SETTINGS_BY_KEY,
    DEVICE_SETTINGS_BY_TAG_ID,
    DeviceSettingSpec,
    device_settings_for_profile,
)
from ..frontend.subscriptions import FRONTEND_TOPIC_SCHEDULE, FRONTEND_TOPIC_SETTINGS
from ..modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    MeltemReadQuarantinedError,
    MeltemSettingBusyError,
    MeltemUnsupportedSettingError,
)
from ..models import RoomConfig

if TYPE_CHECKING:
    from .device_config import DeviceConfigManager

DEVICE_CONFIG_TIER1_GAP_SECONDS: Final = 1.0
DEVICE_CONFIG_TRICKLE_GAP_SECONDS: Final = 2.0
DEVICE_SETTINGS_REFRESH_SECONDS: Final = 21_600.0
DEVICE_SETTING_BUSY_BACKOFF_INITIAL_SECONDS: Final = 30.0
DEVICE_SETTING_BUSY_BACKOFF_MAX_SECONDS: Final = 300.0
MANUAL_SYNC_MULTI_ROOM_GAP_SECONDS: Final = 0.5
FLOW_OVERDUE_FLOOR_SECONDS: Final = 2.0

_SCHEDULE_BACKOFF_KEY: Final = "__schedule__"
_DIAG_TAG33_KEY: Final = "__diag_available_sensors__"
_DIAG_BUILD_DATE_KEY: Final = "__diag_software_build_date__"
_TRANSIENT_RETRY_DELAY_SECONDS: Final = 30.0
_ROOM_STAGGER_SECONDS: Final = 5.0
_FAIRNESS_MIN_CONSECUTIVE_JOBS: Final = 4


@dataclass(frozen=True, slots=True)
class _SyncTarget:
    """One background sync item: ``key is None`` addresses the room's weekly schedule."""

    room_key: str
    key: str | None


def _initial_due_monotonic(
    synced_at_str: str | None,
    *,
    now_mono: float,
    now_utc: datetime,
    stagger: float,
) -> float:
    if synced_at_str is None:
        return now_mono
    parsed = parse_iso_utc(synced_at_str, require_tz=True)
    if parsed is None:
        return now_mono
    age = (now_utc - parsed).total_seconds()
    if 0.0 <= age < DEVICE_SETTINGS_REFRESH_SECONDS:
        return now_mono + (DEVICE_SETTINGS_REFRESH_SECONDS - age) + stagger
    return now_mono


def init_due_times(manager: DeviceConfigManager) -> None:
    """Seed initial staggered monotonic deadlines for every supported tag and schedule."""

    from . import time

    now_mono = time.monotonic()
    now_utc = dt_util.utcnow()
    for room_idx, room in enumerate(manager._coordinator.rooms):
        stagger = room_idx * _ROOM_STAGGER_SECONDS
        for spec in device_settings_for_profile(room.profile):
            target = _SyncTarget(room.key, spec.key)
            has_val = manager._store.tag_value(room.key, spec.key) is not None
            synced_str = manager._store.tag_synced_at(room.key, spec.key) if has_val else None
            manager._next_due[target] = _initial_due_monotonic(
                synced_str, now_mono=now_mono, now_utc=now_utc, stagger=stagger
            )
        sched_target = _SyncTarget(room.key, None)
        sched_synced = manager._store.room_schedule_synced_at(room.key)
        manager._next_due[sched_target] = _initial_due_monotonic(
            sched_synced, now_mono=now_mono, now_utc=now_utc, stagger=stagger
        )


def enqueue_staged_tags(manager: DeviceConfigManager) -> None:
    """Promote any client-staged tag IDs from interrupted writes into the priority queue."""

    for room in manager._coordinator.rooms:
        staged_id = manager._coordinator.client.staged_tag_id(room.slave)
        if staged_id is None:
            continue
        spec = DEVICE_SETTINGS_BY_TAG_ID.get(staged_id)
        if spec is not None and room.profile in spec.profiles:
            enqueue_target(manager, _SyncTarget(room.key, spec.key))


def enqueue_target(manager: DeviceConfigManager, target: _SyncTarget) -> bool:
    """Add ``target`` to the Tier-1 priority queue when supported and not already queued."""

    if target.key is not None and manager.device_setting_unsupported(target.room_key, target.key):
        return False
    if target in manager._priority_set:
        return False
    manager._priority_set.add(target)
    manager._priority_queue.append(target)
    return True


def discard_priority(manager: DeviceConfigManager, target: _SyncTarget) -> None:
    """Remove ``target`` from the priority queue if queued."""

    if target not in manager._priority_set:
        return
    manager._priority_set.discard(target)
    with contextlib.suppress(ValueError):
        manager._priority_queue.remove(target)


def room_eligible_for_trickle(manager: DeviceConfigManager, room_key: str) -> bool:
    """Return whether ``room_key`` is online, healthy, and unquarantined for trickle reads."""

    room = manager._coordinator.room_config(room_key)
    if room is None:
        return False
    runtime = manager._coordinator.room_runtime(room_key)
    if runtime.read_failures > 0:
        return False
    if manager._coordinator.client.read_quarantined(room.slave):
        return False
    return manager._coordinator.room_available(room_key)


def target_busy_until(manager: DeviceConfigManager, room: RoomConfig, key: str | None) -> float:
    backoff_key = key if key is not None else _SCHEDULE_BACKOFF_KEY
    return manager._busy_until.get((room.slave, backoff_key), 0.0)


def target_eligible(manager: DeviceConfigManager, target: _SyncTarget, now: float) -> bool:
    if not room_eligible_for_trickle(manager, target.room_key):
        return False
    if target.key is not None and manager.device_setting_unsupported(target.room_key, target.key):
        return False
    if target.key is None and manager._schedule_locks[target.room_key].locked():
        return False
    room = manager._coordinator._rooms_by_key[target.room_key]
    return target_busy_until(manager, room, target.key) <= now


def _maintenance_idle(manager: DeviceConfigManager) -> bool:
    coord = manager._coordinator
    return (
        not coord.self_test.is_running
        and not coord.pairing.is_running
        and (coord.maintenance_state.value == "idle")
    )


def base_gates_open(manager: DeviceConfigManager, now: float) -> bool:
    coord = manager._coordinator
    return (
        manager._background_enabled
        and coord.last_update_success
        and not coord._scheduler.startup_jobs
        and coord._scheduler.backoff_seconds is None
        and coord._scheduler.read_spacing_remaining(now) == 0.0
        and _maintenance_idle(manager)
    )


def trickle_anchor(manager: DeviceConfigManager, now: float) -> float:
    if manager._last_trickle_at is not None:
        return manager._last_trickle_at
    if manager._startup_finished_at is None:
        manager._startup_finished_at = now
    return manager._startup_finished_at


def note_startup_active(manager: DeviceConfigManager) -> None:
    """Reset post-startup anchor and starvation timer while startup jobs remain."""

    manager._startup_finished_at = None
    manager._starvation_since = None
    manager._consecutive_regular_jobs = 0


def note_regular_job_run(manager: DeviceConfigManager, now: float) -> None:
    """Track consecutive regular polls crowding out due device-config trickle."""

    if not manager._background_enabled or manager._coordinator._scheduler.startup_jobs:
        manager._starvation_since = None
        manager._consecutive_regular_jobs = 0
        return
    if select_next_target(manager, now, ignore_gap=True) is not None:
        if manager._starvation_since is None:
            manager._starvation_since = now
        manager._consecutive_regular_jobs += 1
    else:
        manager._starvation_since = None
        manager._consecutive_regular_jobs = 0


def can_run_background_step(manager: DeviceConfigManager, now: float) -> bool:
    """Return whether an idle tick may run one background device-config read."""

    if not base_gates_open(manager, now):
        return False
    enqueue_staged_tags(manager)
    return select_next_target(manager, now, ignore_gap=False) is not None


def should_preempt_for_fairness(
    manager: DeviceConfigManager, now: float, *, tick_seconds: float
) -> bool:
    """Allow 1 trickle step on busy 16-unit gateways without starving airflow polls."""

    if not base_gates_open(manager, now):
        return False
    if (
        manager._starvation_since is None
        or manager._consecutive_regular_jobs < _FAIRNESS_MIN_CONSECUTIVE_JOBS
    ):
        return False
    coord = manager._coordinator
    floor = max(DEVICE_CONFIG_TRICKLE_GAP_SECONDS, tick_seconds * 4.0)
    elapsed_ref = (
        max(manager._last_trickle_at, manager._starvation_since)
        if manager._last_trickle_at is not None
        else manager._starvation_since
    )
    if now - elapsed_ref < floor:
        return False
    overdue_floor = coord._scheduler.flow_overdue_floor_seconds(
        floor_seconds=FLOW_OVERDUE_FLOOR_SECONDS
    )
    if any(
        job.key == "flow" and (now - job.next_due) > overdue_floor for job in coord._scheduler.jobs
    ):
        return False
    enqueue_staged_tags(manager)
    return select_next_target(manager, now, ignore_gap=True) is not None


def next_due_seconds(manager: DeviceConfigManager, seconds: float, *, tick_seconds: float) -> float:
    """Chain earliest background device-config wake-up into ``schedule_next_tick``."""

    from . import time

    coord = manager._coordinator
    if (
        not manager._background_enabled
        or not coord.last_update_success
        or coord._scheduler.startup_jobs
        or not _maintenance_idle(manager)
    ):
        if coord._scheduler.startup_jobs:
            note_startup_active(manager)
        return seconds

    now = time.monotonic()
    enqueue_staged_tags(manager)
    earliest = earliest_due_monotonic(manager, now)
    if earliest is None:
        return seconds
    return min(seconds, max(tick_seconds, earliest - now))


def earliest_due_monotonic(manager: DeviceConfigManager, now: float) -> float | None:
    anchor = trickle_anchor(manager, now)
    tier1_ready = anchor + DEVICE_CONFIG_TIER1_GAP_SECONDS
    earliest: float | None = None
    for target in manager._priority_queue:
        if not room_eligible_for_trickle(manager, target.room_key):
            continue
        if target.key is None and manager._schedule_locks[target.room_key].locked():
            continue
        room = manager._coordinator._rooms_by_key[target.room_key]
        ready_at = max(tier1_ready, target_busy_until(manager, room, target.key))
        earliest = ready_at if earliest is None else min(earliest, ready_at)

    tier2_ready = anchor + DEVICE_CONFIG_TRICKLE_GAP_SECONDS
    for target, due_at in manager._next_due.items():
        if not room_eligible_for_trickle(manager, target.room_key):
            continue
        if target.key is None and manager._schedule_locks[target.room_key].locked():
            continue
        room = manager._coordinator._rooms_by_key[target.room_key]
        busy_at = target_busy_until(manager, room, target.key)
        is_tier1 = target.key is not None and DEVICE_SETTINGS_BY_KEY[target.key].tier == 1
        gap_at = tier1_ready if is_tier1 else tier2_ready
        ready_at = max(due_at, busy_at, gap_at)
        earliest = ready_at if earliest is None else min(earliest, ready_at)

    for target, due_at in diagnostic_targets_due(manager, now):
        room = manager._coordinator._rooms_by_key[target.room_key]
        busy_at = target_busy_until(manager, room, target.key)
        ready_at = max(due_at, busy_at, tier2_ready)
        earliest = ready_at if earliest is None else min(earliest, ready_at)
    return earliest


def diagnostic_targets_due(
    manager: DeviceConfigManager, now: float
) -> list[tuple[_SyncTarget, float]]:
    """Return lazy read-only diagnostic targets (build date & Tag 33) for available rooms."""

    del now
    targets: list[tuple[_SyncTarget, float]] = []
    for room in manager._coordinator.rooms:
        if not room_eligible_for_trickle(manager, room.key):
            continue
        state = manager._coordinator.safe_data.get(room.key)
        sw_version = state.software_version if state is not None else None
        build_key = (room.slave, sw_version)
        if build_key not in manager._unit_software_build_dates:
            due_at = manager._unit_software_build_date_due.get(build_key, 0.0)
            targets.append((_SyncTarget(room.key, _DIAG_BUILD_DATE_KEY), due_at))
        if room.key not in manager._diagnostic_available_sensors_done:
            due_at = manager._diagnostic_available_sensors_due.get(room.key, 0.0)
            targets.append((_SyncTarget(room.key, _DIAG_TAG33_KEY), due_at))
    return targets


def _select_due_diagnostic_target(manager: DeviceConfigManager, now: float) -> _SyncTarget | None:
    for target, due_at in diagnostic_targets_due(manager, now):
        if due_at > now:
            continue
        room = manager._coordinator._rooms_by_key[target.room_key]
        if target_busy_until(manager, room, target.key) <= now:
            return target
    return None


def _select_priority_target(manager: DeviceConfigManager, now: float) -> _SyncTarget | None:
    for target in manager._priority_queue:
        if target_eligible(manager, target, now):
            return target
    return None


def _select_due_trickle_target(
    manager: DeviceConfigManager, now: float, *, tier1_ok: bool, tier2_ok: bool
) -> _SyncTarget | None:
    best_tier1: tuple[float, _SyncTarget] | None = None
    best_tier2: tuple[float, _SyncTarget] | None = None
    for target, due_at in manager._next_due.items():
        if due_at > now or not target_eligible(manager, target, now):
            continue
        is_tier1 = target.key is not None and DEVICE_SETTINGS_BY_KEY[target.key].tier == 1
        if is_tier1 and tier1_ok:
            if best_tier1 is None or due_at < best_tier1[0]:
                best_tier1 = (due_at, target)
        elif not is_tier1 and tier2_ok:
            # Continue an in-progress partial schedule read ahead of other Tier-2 items.
            priority_due = (
                due_at - 1.0
                if target.key is None and target.room_key in manager._partial_schedule
                else due_at
            )
            if best_tier2 is None or priority_due < best_tier2[0]:
                best_tier2 = (priority_due, target)

    if best_tier1 is not None:
        return best_tier1[1]
    return best_tier2[1] if best_tier2 is not None else None


def select_next_target(
    manager: DeviceConfigManager, now: float, *, ignore_gap: bool
) -> _SyncTarget | None:
    anchor = trickle_anchor(manager, now)
    tier1_ok = ignore_gap or (now - anchor >= DEVICE_CONFIG_TIER1_GAP_SECONDS)
    if tier1_ok and (priority := _select_priority_target(manager, now)) is not None:
        return priority

    tier2_ok = ignore_gap or (now - anchor >= DEVICE_CONFIG_TRICKLE_GAP_SECONDS)
    if (
        due := _select_due_trickle_target(manager, now, tier1_ok=tier1_ok, tier2_ok=tier2_ok)
    ) is not None:
        return due
    return _select_due_diagnostic_target(manager, now) if tier2_ok else None


async def async_run_background_step(manager: DeviceConfigManager, now: float) -> str | None:
    """Execute at most 1 tag read or 1 schedule slot read while caller holds gateway lock."""

    enqueue_staged_tags(manager)
    target = select_next_target(manager, now, ignore_gap=True)
    if target is None:
        return None
    manager._starvation_since = None
    manager._consecutive_regular_jobs = 0
    discard_priority(manager, target)
    room = manager._coordinator._rooms_by_key[target.room_key]
    if target.key is None:
        manager._last_background_topic = FRONTEND_TOPIC_SCHEDULE
        return await async_trickle_schedule_slot(manager, room, now)
    manager._last_background_topic = FRONTEND_TOPIC_SETTINGS
    if target.key == _DIAG_BUILD_DATE_KEY:
        return await async_trickle_software_build_date(manager, room, now)
    if target.key == _DIAG_TAG33_KEY:
        return await async_trickle_diagnostic_tag33(manager, room, now)
    spec = DEVICE_SETTINGS_BY_KEY[target.key]
    return await async_trickle_tag(manager, room, spec, now)


async def async_trickle_software_build_date(
    manager: DeviceConfigManager, room: RoomConfig, now: float
) -> str | None:
    from . import time

    state = manager._coordinator.safe_data.get(room.key)
    sw_version = state.software_version if state is not None else None
    cache_key = (room.slave, sw_version)
    manager._coordinator._scheduler.mark_read_started(now)
    try:
        build_date = await manager._coordinator.client.async_read_unit_software_build_date(
            room.slave
        )
    except MeltemUnsupportedSettingError:
        manager._unit_software_build_dates[cache_key] = None
        manager._unit_software_build_date_due.pop(cache_key, None)
        manager._last_trickle_at = time.monotonic()
        return None
    except MeltemSettingBusyError:
        record_busy(manager, room.slave, _DIAG_BUILD_DATE_KEY)
        manager._last_trickle_at = time.monotonic()
        return None
    except MeltemReadQuarantinedError, MeltemConnectionError, MeltemModbusError:
        manager._unit_software_build_date_due[cache_key] = (
            time.monotonic() + _TRANSIENT_RETRY_DELAY_SECONDS
        )
        manager._last_trickle_at = time.monotonic()
        return None

    finished = time.monotonic()
    clear_busy(manager, room.slave, _DIAG_BUILD_DATE_KEY)
    manager._unit_software_build_dates[cache_key] = build_date
    manager._unit_software_build_date_due.pop(cache_key, None)
    manager._last_trickle_at = finished
    return None


async def async_trickle_diagnostic_tag33(
    manager: DeviceConfigManager, room: RoomConfig, now: float
) -> str | None:
    from . import time

    manager._coordinator._scheduler.mark_read_started(now)
    try:
        raw_value = await manager._coordinator.client.async_read_diagnostic_tag(
            room, TAG_ID_AVAILABLE_SENSORS
        )
    except MeltemUnsupportedSettingError:
        manager._diagnostic_available_sensors_done.add(room.key)
        manager._diagnostic_available_sensors_due.pop(room.key, None)
        manager._last_trickle_at = time.monotonic()
        return None
    except MeltemSettingBusyError:
        record_busy(manager, room.slave, _DIAG_TAG33_KEY)
        manager._last_trickle_at = time.monotonic()
        return None
    except MeltemReadQuarantinedError, MeltemConnectionError, MeltemModbusError:
        manager._diagnostic_available_sensors_due[room.key] = (
            time.monotonic() + _TRANSIENT_RETRY_DELAY_SECONDS
        )
        manager._last_trickle_at = time.monotonic()
        return None

    finished = time.monotonic()
    clear_busy(manager, room.slave, _DIAG_TAG33_KEY)
    manager._diagnostic_available_sensors[room.key] = raw_value
    manager._diagnostic_available_sensors_done.add(room.key)
    manager._diagnostic_available_sensors_due.pop(room.key, None)
    manager._last_trickle_at = finished
    return None


async def async_trickle_tag(
    manager: DeviceConfigManager, room: RoomConfig, spec: DeviceSettingSpec, now: float
) -> str | None:
    from . import _LOGGER, time

    target = _SyncTarget(room.key, spec.key)
    manager._coordinator._scheduler.mark_read_started(now)
    try:
        value = await manager._coordinator.client.read_device_setting(room, spec.tag_id)
    except MeltemUnsupportedSettingError as err:
        _LOGGER.debug(
            "Room %s does not support device setting %s (tag %s): %s",
            room.key,
            spec.key,
            spec.tag_id,
            err,
        )
        manager.mark_tag_unsupported(room.key, spec.key)
        manager._last_trickle_at = time.monotonic()
        return room.key
    except MeltemSettingBusyError as err:
        record_busy(manager, room.slave, spec.key)
        manager._last_errors[room.key] = str(err)
        manager._last_trickle_at = time.monotonic()
        return None
    except (MeltemReadQuarantinedError, MeltemConnectionError, MeltemModbusError) as err:
        manager._last_errors[room.key] = str(err)
        manager._next_due[target] = time.monotonic() + _TRANSIENT_RETRY_DELAY_SECONDS
        manager._last_trickle_at = time.monotonic()
        return None

    finished = time.monotonic()
    clear_busy(manager, room.slave, spec.key)
    manager._last_errors.pop(room.key, None)
    manager._store.set_tag(room.key, spec.key, value, debounce=True)
    manager._next_due[target] = finished + DEVICE_SETTINGS_REFRESH_SECONDS
    manager._last_trickle_at = finished
    return room.key


async def async_trickle_schedule_slot(
    manager: DeviceConfigManager, room: RoomConfig, now: float
) -> str | None:
    from . import time

    target = _SyncTarget(room.key, None)
    buf = manager._partial_schedule.setdefault(room.key, [])
    slot = len(buf)
    manager._coordinator._scheduler.mark_read_started(now)
    try:
        point = await manager._coordinator.client.read_schedule_slot(room, slot)
    except MeltemUnsupportedSettingError as err:
        manager._partial_schedule.pop(room.key, None)
        manager._last_errors[room.key] = str(err)
        manager._next_due[target] = time.monotonic() + DEVICE_SETTINGS_REFRESH_SECONDS
        manager._last_trickle_at = time.monotonic()
        return None
    except MeltemSettingBusyError as err:
        manager._partial_schedule.pop(room.key, None)
        record_busy(manager, room.slave, _SCHEDULE_BACKOFF_KEY)
        manager._last_errors[room.key] = str(err)
        manager._last_trickle_at = time.monotonic()
        return None
    except (MeltemReadQuarantinedError, MeltemConnectionError, MeltemModbusError) as err:
        manager._partial_schedule.pop(room.key, None)
        manager._last_errors[room.key] = str(err)
        manager._next_due[target] = time.monotonic() + _TRANSIENT_RETRY_DELAY_SECONDS
        manager._last_trickle_at = time.monotonic()
        return None

    finished = time.monotonic()
    clear_busy(manager, room.slave, _SCHEDULE_BACKOFF_KEY)
    manager._last_errors.pop(room.key, None)
    manager._last_trickle_at = finished
    if point is not None:
        buf.append(point)
    if point is None or slot >= SCHEDULE_MAX_SLOTS - 1:
        committed = manager._partial_schedule.pop(room.key, [])
        manager._store.set_schedule(room.key, committed, debounce=True)
        manager._next_due[target] = finished + DEVICE_SETTINGS_REFRESH_SECONDS
        return room.key
    manager._next_due[target] = now
    return None


def record_busy(manager: DeviceConfigManager, slave: int, key: str) -> float:
    from . import time

    pair = (slave, key)
    failures = manager._busy_failures.get(pair, 0) + 1
    manager._busy_failures[pair] = failures
    delay = min(
        DEVICE_SETTING_BUSY_BACKOFF_MAX_SECONDS,
        DEVICE_SETTING_BUSY_BACKOFF_INITIAL_SECONDS * (2 ** (failures - 1)),
    )
    manager._busy_until[pair] = time.monotonic() + delay
    return delay


def clear_busy(manager: DeviceConfigManager, slave: int, key: str) -> None:
    pair = (slave, key)
    manager._busy_failures.pop(pair, None)
    manager._busy_until.pop(pair, None)


def _collect_sync_targets(
    manager: DeviceConfigManager, rooms: Sequence[RoomConfig], *, include_schedule: bool
) -> list[_SyncTarget]:
    targets: list[_SyncTarget] = []
    for room in rooms:
        for spec in device_settings_for_profile(room.profile):
            if not manager.device_setting_unsupported(room.key, spec.key):
                targets.append(_SyncTarget(room.key, spec.key))
        if include_schedule:
            targets.append(_SyncTarget(room.key, None))
    return targets


async def _async_sync_one_tag(
    manager: DeviceConfigManager,
    room: RoomConfig,
    spec: DeviceSettingSpec,
    target: _SyncTarget,
    errors: dict[str, str],
    updated_rooms: set[str],
) -> bool:
    from . import time

    async with manager._coordinator._gateway_lock:
        await manager._coordinator._async_wait_for_read_slot()
        try:
            value = await manager._coordinator.client.read_device_setting(room, spec.tag_id)
        except MeltemUnsupportedSettingError:
            manager.mark_tag_unsupported(room.key, spec.key)
            updated_rooms.add(room.key)
            return False
        except MeltemSettingBusyError as err:
            record_busy(manager, room.slave, spec.key)
            manager._last_errors[room.key] = str(err)
            errors[f"{room.key}:{spec.key}"] = str(err)
            return False
        except MeltemModbusError as err:
            manager._last_errors[room.key] = str(err)
            errors[f"{room.key}:{spec.key}"] = str(err)
            return False

    clear_busy(manager, room.slave, spec.key)
    manager._last_errors.pop(room.key, None)
    manager._store.set_tag(room.key, spec.key, value, debounce=False)
    manager._next_due[target] = time.monotonic() + DEVICE_SETTINGS_REFRESH_SECONDS
    updated_rooms.add(room.key)
    return True


async def async_sync_device_settings(
    manager: DeviceConfigManager,
    unit: str | None = None,
    *,
    include_schedule: bool = True,
) -> dict[str, object]:
    """Queue and execute a paced sync of device settings and optional schedules."""

    from . import async_sleep

    rooms = [manager._require_room(unit)] if unit is not None else list(manager._coordinator.rooms)
    multi_room = unit is None and len(rooms) > 1
    targets = _collect_sync_targets(manager, rooms, include_schedule=include_schedule)

    synced_tags = 0
    synced_schedules = 0
    errors: dict[str, str] = {}
    updated_rooms: set[str] = set()
    first_step = True

    try:
        for target in targets:
            if manager._should_abort():
                break
            discard_priority(manager, target)
            if not first_step and multi_room:
                await async_sleep(MANUAL_SYNC_MULTI_ROOM_GAP_SECONDS)
            first_step = False
            if manager._should_abort():
                break

            room = manager._coordinator._rooms_by_key[target.room_key]
            if target.key is None:
                try:
                    await manager.async_refresh_schedule(room.key)
                except (HomeAssistantError, MeltemModbusError) as err:
                    errors[room.key] = str(err)
                else:
                    synced_schedules += 1
                    updated_rooms.add(room.key)
                continue

            spec = DEVICE_SETTINGS_BY_KEY[target.key]
            if await _async_sync_one_tag(manager, room, spec, target, errors, updated_rooms):
                synced_tags += 1

        await manager._store.async_save_now()
    finally:
        manager._store.schedule_save_if_dirty()
        for room_key in sorted(updated_rooms):
            manager._coordinator._notify_room_listeners(room_key)

    return {
        "synced_rooms": sorted(updated_rooms),
        "synced_tags": synced_tags,
        "synced_schedules": synced_schedules,
        "errors": errors,
    }
