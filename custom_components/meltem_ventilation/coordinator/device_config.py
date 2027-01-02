"""Two-tier background sync, schedule CRUD, and bus-safe bulk copy for Meltem units."""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import datetime
from typing import TYPE_CHECKING, Final, NoReturn

from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.util import dt as dt_util

from ..coercion import parse_iso_utc
from ..const import (
    DOMAIN,
    SCHEDULE_MAX_SLOTS,
    TAG_ID_AVAILABLE_SENSORS,
)
from ..device_config_store import DeviceConfigStore
from ..device_settings import (
    DEVICE_SETTINGS_BY_KEY,
    DEVICE_SETTINGS_BY_TAG_ID,
    DeviceSettingSpec,
    device_settings_for_profile,
    encode_device_setting_value,
    get_device_setting_by_key,
)
from ..diagnostics import connection_secrets
from ..frontend.subscriptions import (
    FRONTEND_TOPIC_SCHEDULE,
    FRONTEND_TOPIC_SETTINGS,
    FrontendUpdateTopic,
)
from ..modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    MeltemReadQuarantinedError,
    MeltemSettingBusyError,
    MeltemUnsupportedSettingError,
)
from ..models import DeviceSettingValue, RoomConfig, ScheduleSwitchPoint
from ..schedule import (
    SCHEDULE_MODE_PROFILES,
    schedules_equal,
    validate_schedule_batch_addition,
    validate_schedule_edit,
)

if TYPE_CHECKING:
    from . import MeltemDataUpdateCoordinator

__all__ = [
    "BULK_COPY_STEP_YIELD_SECONDS",
    "DEVICE_CONFIG_TIER1_GAP_SECONDS",
    "DEVICE_CONFIG_TRICKLE_GAP_SECONDS",
    "DEVICE_SETTINGS_REFRESH_SECONDS",
    "DEVICE_SETTING_BUSY_BACKOFF_INITIAL_SECONDS",
    "DEVICE_SETTING_BUSY_BACKOFF_MAX_SECONDS",
    "FLOW_OVERDUE_FLOOR_SECONDS",
    "MANUAL_SYNC_MULTI_ROOM_GAP_SECONDS",
    "CopyDeviceSettingsUnitResult",
    "CopyScheduleUnitResult",
    "DeviceConfigManager",
]

DEVICE_CONFIG_TIER1_GAP_SECONDS: Final = 1.0
DEVICE_CONFIG_TRICKLE_GAP_SECONDS: Final = 2.0
DEVICE_SETTINGS_REFRESH_SECONDS: Final = 21_600.0
DEVICE_SETTING_BUSY_BACKOFF_INITIAL_SECONDS: Final = 30.0
DEVICE_SETTING_BUSY_BACKOFF_MAX_SECONDS: Final = 300.0
BULK_COPY_STEP_YIELD_SECONDS: Final = 0.25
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


class DeviceConfigManager:
    """Own cached device-setting tags, weekly schedules, 2-tier trickle, and CRUD."""

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        store: DeviceConfigStore | None,
    ) -> None:
        self._coordinator = coordinator
        self._store = store if store is not None else DeviceConfigStore.in_memory()
        self._background_enabled = store is not None
        self._schedule_locks: dict[str, asyncio.Lock] = {
            room.key: asyncio.Lock() for room in coordinator.rooms
        }
        self._unsupported_tags: dict[str, set[str]] = {}
        self._last_errors: dict[str, str] = {}
        self._busy_failures: dict[tuple[int, str], int] = {}
        self._busy_until: dict[tuple[int, str], float] = {}
        self._partial_schedule: dict[str, list[ScheduleSwitchPoint]] = {}
        self._diagnostic_available_sensors: dict[str, int] = {}
        self._diagnostic_available_sensors_done: set[str] = set()
        self._diagnostic_available_sensors_due: dict[str, float] = {}
        self._unit_software_build_dates: dict[tuple[int, int | None], str | None] = {}
        self._unit_software_build_date_due: dict[tuple[int, int | None], float] = {}
        self._priority_queue: list[_SyncTarget] = []
        self._priority_set: set[_SyncTarget] = set()
        self._next_due: dict[_SyncTarget, float] = {}
        self._last_trickle_at: float | None = None
        self._startup_finished_at: float | None = None
        self._starvation_since: float | None = None
        self._consecutive_regular_jobs = 0
        self._last_background_topic: FrontendUpdateTopic = FRONTEND_TOPIC_SETTINGS
        self._init_due_times()

    @property
    def last_background_topic(self) -> FrontendUpdateTopic:
        """Return the frontend topic for the most recent background trickle step."""

        return self._last_background_topic

    @property
    def store(self) -> DeviceConfigStore:
        """Return the backing device-configuration cache store."""

        return self._store

    def _init_due_times(self) -> None:
        from . import time

        now_mono = time.monotonic()
        now_utc = dt_util.utcnow()
        for room_idx, room in enumerate(self._coordinator.rooms):
            stagger = room_idx * _ROOM_STAGGER_SECONDS
            for spec in device_settings_for_profile(room.profile):
                target = _SyncTarget(room.key, spec.key)
                has_val = self._store.tag_value(room.key, spec.key) is not None
                synced_str = self._store.tag_synced_at(room.key, spec.key) if has_val else None
                self._next_due[target] = _initial_due_monotonic(
                    synced_str, now_mono=now_mono, now_utc=now_utc, stagger=stagger
                )
            sched_target = _SyncTarget(room.key, None)
            sched_synced = self._store.room_schedule_synced_at(room.key)
            self._next_due[sched_target] = _initial_due_monotonic(
                sched_synced, now_mono=now_mono, now_utc=now_utc, stagger=stagger
            )

    # --- Public read & diagnostics accessors ---

    def device_setting_value(self, room_key: str, key: str) -> DeviceSettingValue | None:
        """Return the cached value for one device setting, or ``None`` if unsynced/unsupported."""

        if self.device_setting_unsupported(room_key, key):
            return None
        return self._store.tag_value(room_key, key)

    def device_setting_synced_at(self, room_key: str, key: str) -> str | None:
        """Return the UTC ISO-8601 sync timestamp for one cached device setting."""

        if self.device_setting_unsupported(room_key, key):
            return None
        return self._store.tag_synced_at(room_key, key)

    def device_setting_unsupported(self, room_key: str, key: str) -> bool:
        """Return whether the unit permanently rejected ``key`` (``0x02``/``0x03``)."""

        return key in self._unsupported_tags.get(room_key, ())

    def room_schedule(self, room_key: str) -> list[ScheduleSwitchPoint]:
        """Return a detached copy of the room's cached weekly schedule."""

        return self._store.room_schedule(room_key)

    def room_schedule_synced_at(self, room_key: str) -> str | None:
        """Return the UTC ISO-8601 sync timestamp of the room's cached weekly schedule."""

        return self._store.room_schedule_synced_at(room_key)

    def diagnostic_available_sensors(self, room_key: str) -> int | None:
        """Return the cached read-only Tag 33 sensor bitmask for ``room_key``, if read."""

        return self._diagnostic_available_sensors.get(room_key)

    def unit_software_build_date(self, room_key: str) -> str | None:
        """Return the cached unit firmware build date for ``room_key``, if read."""

        room = self._coordinator.room_config(room_key)
        if room is None:
            return None
        state = self._coordinator.safe_data.get(room_key)
        sw_version = state.software_version if state is not None else None
        key = (room.slave, sw_version)
        if key in self._unit_software_build_dates:
            return self._unit_software_build_dates[key]
        return self._unit_software_build_dates.get((room.slave, None))

    def diagnostics(self, room_key: str | None = None) -> dict[str, object]:
        """Return a JSON-safe, redacted diagnostics snapshot for one or all rooms."""

        secrets = connection_secrets(self._coordinator._entry.data)
        valid_keys: Iterable[str] = (
            (room_key,)
            if room_key is not None
            else tuple(room.key for room in self._coordinator.rooms)
        )
        all_diag = self._store.diagnostics(
            valid_room_keys=valid_keys,
            unsupported_tags=self._unsupported_tags,
            last_errors=self._last_errors,
            secrets=secrets,
        )
        if room_key is not None:
            entry = all_diag.get(room_key)
            return dict(entry) if isinstance(entry, Mapping) else {}
        return all_diag

    # --- Write-controller hooks ---

    async def async_record_written_tag(
        self, room_key: str, key: str, value: DeviceSettingValue
    ) -> None:
        """Immediately persist a confirmed device-setting write and refresh its deadline."""

        from . import time

        room = self._coordinator.room_config(room_key)
        self._unsupported_tags.get(room_key, set()).discard(key)
        if room is not None:
            self._clear_busy(room.slave, key)
        self._last_errors.pop(room_key, None)
        self._store.set_tag(room_key, key, value, debounce=False)
        self._next_due[_SyncTarget(room_key, key)] = (
            time.monotonic() + DEVICE_SETTINGS_REFRESH_SECONDS
        )
        await self._store.async_save_now()

    def mark_tag_unsupported(self, room_key: str, key: str) -> None:
        """Mark one tag unsupported for ``room_key`` and purge any stale cached value."""

        self._unsupported_tags.setdefault(room_key, set()).add(key)
        self._store.remove_tag(room_key, key)
        target = _SyncTarget(room_key, key)
        self._next_due.pop(target, None)
        self._discard_priority(target)

    async def async_read_device_setting_now(self, room_key: str, key: str) -> DeviceSettingValue:
        """Read one device setting on demand under the shared gateway lock."""

        from . import time

        room = self._require_room(room_key)
        try:
            spec = get_device_setting_by_key(key, profile=room.profile)
        except MeltemModbusError as err:
            raise ServiceValidationError(str(err)) from err

        async with self._coordinator._gateway_lock:
            await self._coordinator._async_wait_for_read_slot()
            try:
                value = await self._coordinator.client.read_device_setting(room, spec.tag_id)
            except MeltemUnsupportedSettingError:
                self.mark_tag_unsupported(room.key, spec.key)
                self._coordinator._notify_room_listeners(room.key, topic=FRONTEND_TOPIC_SETTINGS)
                raise
            except MeltemModbusError as err:
                self._last_errors[room.key] = str(err)
                raise

        self._clear_busy(room.slave, spec.key)
        self._last_errors.pop(room.key, None)
        self._store.set_tag(room.key, spec.key, value, debounce=True)
        self._next_due[_SyncTarget(room.key, spec.key)] = (
            time.monotonic() + DEVICE_SETTINGS_REFRESH_SECONDS
        )
        self._coordinator._notify_room_listeners(room.key, topic=FRONTEND_TOPIC_SETTINGS)
        return value

    async def async_probe_schedule_non_empty(self, room_key: str) -> bool:
        """Return whether ``room_key`` has at least one schedule switchpoint.

        Probes slot ``0`` on demand under ``schedule_lock`` -> ``_gateway_lock``
        when the room's schedule has not been synced yet.
        """

        from . import time

        room = self._require_room(room_key)
        if self._store.room_schedule_synced_at(room.key) is not None:
            return bool(self._store.room_schedule(room.key))

        async with self._schedule_locks[room.key]:
            if self._store.room_schedule_synced_at(room.key) is not None:
                return bool(self._store.room_schedule(room.key))
            async with self._coordinator._gateway_lock:
                await self._coordinator._async_wait_for_read_slot()
                try:
                    slot0 = await self._coordinator.client.read_schedule_slot(room, 0)
                except MeltemModbusError as err:
                    self._last_errors[room.key] = str(err)
                    self._raise_write_failed(room, err)

            if slot0 is None:
                self._partial_schedule.pop(room.key, None)
                self._store.set_schedule(room.key, (), debounce=False)
                self._next_due[_SyncTarget(room.key, None)] = (
                    time.monotonic() + DEVICE_SETTINGS_REFRESH_SECONDS
                )
                await self._store.async_save_now()
                self._coordinator._notify_room_listeners(room.key, topic=FRONTEND_TOPIC_SCHEDULE)
                return False

            self._enqueue_target(_SyncTarget(room.key, None))
            return True

    # --- Two-tier background trickle & scheduler integration ---

    def _enqueue_staged_tags(self) -> None:
        for room in self._coordinator.rooms:
            staged_id = self._coordinator.client.staged_tag_id(room.slave)
            if staged_id is None:
                continue
            spec = DEVICE_SETTINGS_BY_TAG_ID.get(staged_id)
            if spec is not None and room.profile in spec.profiles:
                self._enqueue_target(_SyncTarget(room.key, spec.key))

    def _enqueue_target(self, target: _SyncTarget) -> bool:
        if target.key is not None and self.device_setting_unsupported(target.room_key, target.key):
            return False
        if target in self._priority_set:
            return False
        self._priority_set.add(target)
        self._priority_queue.append(target)
        return True

    def _discard_priority(self, target: _SyncTarget) -> None:
        if target not in self._priority_set:
            return
        self._priority_set.discard(target)
        with contextlib.suppress(ValueError):
            self._priority_queue.remove(target)

    def _room_eligible_for_trickle(self, room_key: str) -> bool:
        room = self._coordinator.room_config(room_key)
        if room is None:
            return False
        runtime = self._coordinator.room_runtime(room_key)
        if runtime.read_failures > 0:
            return False
        if self._coordinator.client.read_quarantined(room.slave):
            return False
        return self._coordinator.room_available(room_key)

    def _target_busy_until(self, room: RoomConfig, key: str | None) -> float:
        backoff_key = key if key is not None else _SCHEDULE_BACKOFF_KEY
        return self._busy_until.get((room.slave, backoff_key), 0.0)

    def _target_eligible(self, target: _SyncTarget, now: float) -> bool:
        if not self._room_eligible_for_trickle(target.room_key):
            return False
        if target.key is not None and self.device_setting_unsupported(target.room_key, target.key):
            return False
        if target.key is None and self._schedule_locks[target.room_key].locked():
            return False
        room = self._coordinator._rooms_by_key[target.room_key]
        return self._target_busy_until(room, target.key) <= now

    def _base_gates_open(self, now: float) -> bool:
        coord = self._coordinator
        return (
            self._background_enabled
            and coord.last_update_success
            and not coord._scheduler.startup_jobs
            and coord._scheduler.backoff_seconds is None
            and coord._scheduler.read_spacing_remaining(now) == 0.0
            and not coord.self_test.is_running
            and not coord.pairing.is_running
        )

    def _trickle_anchor(self, now: float) -> float:
        if self._last_trickle_at is not None:
            return self._last_trickle_at
        if self._startup_finished_at is None:
            self._startup_finished_at = now
        return self._startup_finished_at

    def note_startup_active(self) -> None:
        """Reset post-startup anchor and starvation timer while startup jobs remain."""

        self._startup_finished_at = None
        self._starvation_since = None
        self._consecutive_regular_jobs = 0

    def note_regular_job_run(self, now: float) -> None:
        """Track consecutive regular polls crowding out due device-config trickle."""

        if not self._background_enabled or self._coordinator._scheduler.startup_jobs:
            self._starvation_since = None
            self._consecutive_regular_jobs = 0
            return
        if self._select_next_target(now, ignore_gap=True) is not None:
            if self._starvation_since is None:
                self._starvation_since = now
            self._consecutive_regular_jobs += 1
        else:
            self._starvation_since = None
            self._consecutive_regular_jobs = 0

    def can_run_background_step(self, now: float) -> bool:
        """Return whether an idle tick may run one background device-config read."""

        if not self._base_gates_open(now):
            return False
        self._enqueue_staged_tags()
        return self._select_next_target(now, ignore_gap=False) is not None

    def should_preempt_for_fairness(self, now: float, *, tick_seconds: float) -> bool:
        """Allow 1 trickle step on busy 16-unit gateways without starving airflow polls."""

        if not self._base_gates_open(now):
            return False
        if (
            self._starvation_since is None
            or self._consecutive_regular_jobs < _FAIRNESS_MIN_CONSECUTIVE_JOBS
        ):
            return False
        coord = self._coordinator
        floor = max(DEVICE_CONFIG_TRICKLE_GAP_SECONDS, tick_seconds * 4.0)
        elapsed_ref = (
            max(self._last_trickle_at, self._starvation_since)
            if self._last_trickle_at is not None
            else self._starvation_since
        )
        if now - elapsed_ref < floor:
            return False
        overdue_floor = coord._scheduler.flow_overdue_floor_seconds(
            floor_seconds=FLOW_OVERDUE_FLOOR_SECONDS
        )
        if any(
            job.key == "flow" and (now - job.next_due) > overdue_floor
            for job in coord._scheduler.jobs
        ):
            return False
        self._enqueue_staged_tags()
        return self._select_next_target(now, ignore_gap=True) is not None

    def next_due_seconds(self, seconds: float, *, tick_seconds: float) -> float:
        """Chain earliest background device-config wake-up into ``schedule_next_tick``."""

        from . import time

        coord = self._coordinator
        if (
            not self._background_enabled
            or not coord.last_update_success
            or coord._scheduler.startup_jobs
            or coord.self_test.is_running
            or coord.pairing.is_running
        ):
            if coord._scheduler.startup_jobs:
                self.note_startup_active()
            return seconds

        now = time.monotonic()
        self._enqueue_staged_tags()
        earliest = self._earliest_due_monotonic(now)
        if earliest is None:
            return seconds
        return min(seconds, max(tick_seconds, earliest - now))

    def _earliest_due_monotonic(self, now: float) -> float | None:
        anchor = self._trickle_anchor(now)
        tier1_ready = anchor + DEVICE_CONFIG_TIER1_GAP_SECONDS
        earliest: float | None = None
        for target in self._priority_queue:
            if not self._room_eligible_for_trickle(target.room_key):
                continue
            if target.key is None and self._schedule_locks[target.room_key].locked():
                continue
            room = self._coordinator._rooms_by_key[target.room_key]
            ready_at = max(tier1_ready, self._target_busy_until(room, target.key))
            earliest = ready_at if earliest is None else min(earliest, ready_at)

        tier2_ready = anchor + DEVICE_CONFIG_TRICKLE_GAP_SECONDS
        for target, due_at in self._next_due.items():
            if not self._room_eligible_for_trickle(target.room_key):
                continue
            if target.key is None and self._schedule_locks[target.room_key].locked():
                continue
            room = self._coordinator._rooms_by_key[target.room_key]
            busy_at = self._target_busy_until(room, target.key)
            is_tier1 = target.key is not None and DEVICE_SETTINGS_BY_KEY[target.key].tier == 1
            gap_at = tier1_ready if is_tier1 else tier2_ready
            ready_at = max(due_at, busy_at, gap_at)
            earliest = ready_at if earliest is None else min(earliest, ready_at)

        for target, due_at in self._diagnostic_targets_due(now):
            room = self._coordinator._rooms_by_key[target.room_key]
            busy_at = self._target_busy_until(room, target.key)
            ready_at = max(due_at, busy_at, tier2_ready)
            earliest = ready_at if earliest is None else min(earliest, ready_at)
        return earliest

    def _diagnostic_targets_due(self, now: float) -> list[tuple[_SyncTarget, float]]:
        """Return lazy read-only diagnostic targets (build date & Tag 33) for available rooms."""

        targets: list[tuple[_SyncTarget, float]] = []
        for room in self._coordinator.rooms:
            if not self._room_eligible_for_trickle(room.key):
                continue
            state = self._coordinator.safe_data.get(room.key)
            sw_version = state.software_version if state is not None else None
            build_key = (room.slave, sw_version)
            if build_key not in self._unit_software_build_dates:
                due_at = self._unit_software_build_date_due.get(build_key, 0.0)
                targets.append((_SyncTarget(room.key, _DIAG_BUILD_DATE_KEY), due_at))
            if room.key not in self._diagnostic_available_sensors_done:
                due_at = self._diagnostic_available_sensors_due.get(room.key, 0.0)
                targets.append((_SyncTarget(room.key, _DIAG_TAG33_KEY), due_at))
        return targets

    def _select_due_diagnostic_target(self, now: float) -> _SyncTarget | None:
        for target, due_at in self._diagnostic_targets_due(now):
            if due_at > now:
                continue
            room = self._coordinator._rooms_by_key[target.room_key]
            if self._target_busy_until(room, target.key) <= now:
                return target
        return None

    def _select_priority_target(self, now: float) -> _SyncTarget | None:
        for target in self._priority_queue:
            if self._target_eligible(target, now):
                return target
        return None

    def _select_due_trickle_target(
        self, now: float, *, tier1_ok: bool, tier2_ok: bool
    ) -> _SyncTarget | None:
        best_tier1: tuple[float, _SyncTarget] | None = None
        best_tier2: tuple[float, _SyncTarget] | None = None
        for target, due_at in self._next_due.items():
            if due_at > now or not self._target_eligible(target, now):
                continue
            is_tier1 = target.key is not None and DEVICE_SETTINGS_BY_KEY[target.key].tier == 1
            if is_tier1 and tier1_ok:
                if best_tier1 is None or due_at < best_tier1[0]:
                    best_tier1 = (due_at, target)
            elif not is_tier1 and tier2_ok:
                # Continue an in-progress partial schedule read ahead of other Tier-2 items.
                priority_due = (
                    due_at - 1.0
                    if target.key is None and target.room_key in self._partial_schedule
                    else due_at
                )
                if best_tier2 is None or priority_due < best_tier2[0]:
                    best_tier2 = (priority_due, target)

        if best_tier1 is not None:
            return best_tier1[1]
        return best_tier2[1] if best_tier2 is not None else None

    def _select_next_target(self, now: float, *, ignore_gap: bool) -> _SyncTarget | None:
        anchor = self._trickle_anchor(now)
        tier1_ok = ignore_gap or (now - anchor >= DEVICE_CONFIG_TIER1_GAP_SECONDS)
        if tier1_ok and (priority := self._select_priority_target(now)) is not None:
            return priority

        tier2_ok = ignore_gap or (now - anchor >= DEVICE_CONFIG_TRICKLE_GAP_SECONDS)
        if (
            due := self._select_due_trickle_target(now, tier1_ok=tier1_ok, tier2_ok=tier2_ok)
        ) is not None:
            return due
        return self._select_due_diagnostic_target(now) if tier2_ok else None

    async def async_run_background_step(self, now: float) -> str | None:
        """Execute at most 1 tag read or 1 schedule slot read while caller holds gateway lock."""

        self._enqueue_staged_tags()
        target = self._select_next_target(now, ignore_gap=True)
        if target is None:
            return None
        self._starvation_since = None
        self._consecutive_regular_jobs = 0
        self._discard_priority(target)
        room = self._coordinator._rooms_by_key[target.room_key]
        if target.key is None:
            self._last_background_topic = FRONTEND_TOPIC_SCHEDULE
            return await self._async_trickle_schedule_slot(room, now)
        self._last_background_topic = FRONTEND_TOPIC_SETTINGS
        if target.key == _DIAG_BUILD_DATE_KEY:
            return await self._async_trickle_software_build_date(room, now)
        if target.key == _DIAG_TAG33_KEY:
            return await self._async_trickle_diagnostic_tag33(room, now)
        spec = DEVICE_SETTINGS_BY_KEY[target.key]
        return await self._async_trickle_tag(room, spec, now)

    async def _async_trickle_software_build_date(self, room: RoomConfig, now: float) -> str | None:
        from . import time

        state = self._coordinator.safe_data.get(room.key)
        sw_version = state.software_version if state is not None else None
        cache_key = (room.slave, sw_version)
        self._coordinator._scheduler.mark_read_started(now)
        try:
            build_date = await self._coordinator.client.async_read_unit_software_build_date(
                room.slave
            )
        except MeltemUnsupportedSettingError:
            self._unit_software_build_dates[cache_key] = None
            self._unit_software_build_date_due.pop(cache_key, None)
            self._last_trickle_at = time.monotonic()
            return None
        except MeltemSettingBusyError:
            self._record_busy(room.slave, _DIAG_BUILD_DATE_KEY)
            self._last_trickle_at = time.monotonic()
            return None
        except MeltemReadQuarantinedError, MeltemConnectionError, MeltemModbusError:
            self._unit_software_build_date_due[cache_key] = (
                time.monotonic() + _TRANSIENT_RETRY_DELAY_SECONDS
            )
            self._last_trickle_at = time.monotonic()
            return None

        finished = time.monotonic()
        self._clear_busy(room.slave, _DIAG_BUILD_DATE_KEY)
        self._unit_software_build_dates[cache_key] = build_date
        self._unit_software_build_date_due.pop(cache_key, None)
        self._last_trickle_at = finished
        return None

    async def _async_trickle_diagnostic_tag33(self, room: RoomConfig, now: float) -> str | None:
        from . import time

        self._coordinator._scheduler.mark_read_started(now)
        try:
            raw_value = await self._coordinator.client.async_read_diagnostic_tag(
                room, TAG_ID_AVAILABLE_SENSORS
            )
        except MeltemUnsupportedSettingError:
            self._diagnostic_available_sensors_done.add(room.key)
            self._diagnostic_available_sensors_due.pop(room.key, None)
            self._last_trickle_at = time.monotonic()
            return None
        except MeltemSettingBusyError:
            self._record_busy(room.slave, _DIAG_TAG33_KEY)
            self._last_trickle_at = time.monotonic()
            return None
        except MeltemReadQuarantinedError, MeltemConnectionError, MeltemModbusError:
            self._diagnostic_available_sensors_due[room.key] = (
                time.monotonic() + _TRANSIENT_RETRY_DELAY_SECONDS
            )
            self._last_trickle_at = time.monotonic()
            return None

        finished = time.monotonic()
        self._clear_busy(room.slave, _DIAG_TAG33_KEY)
        self._diagnostic_available_sensors[room.key] = raw_value
        self._diagnostic_available_sensors_done.add(room.key)
        self._diagnostic_available_sensors_due.pop(room.key, None)
        self._last_trickle_at = finished
        return None

    async def _async_trickle_tag(
        self, room: RoomConfig, spec: DeviceSettingSpec, now: float
    ) -> str | None:
        from . import _LOGGER, time

        target = _SyncTarget(room.key, spec.key)
        self._coordinator._scheduler.mark_read_started(now)
        try:
            value = await self._coordinator.client.read_device_setting(room, spec.tag_id)
        except MeltemUnsupportedSettingError as err:
            _LOGGER.debug(
                "Room %s does not support device setting %s (tag %s): %s",
                room.key,
                spec.key,
                spec.tag_id,
                err,
            )
            self.mark_tag_unsupported(room.key, spec.key)
            self._last_trickle_at = time.monotonic()
            return room.key
        except MeltemSettingBusyError as err:
            self._record_busy(room.slave, spec.key)
            self._last_errors[room.key] = str(err)
            self._last_trickle_at = time.monotonic()
            return None
        except (MeltemReadQuarantinedError, MeltemConnectionError, MeltemModbusError) as err:
            self._last_errors[room.key] = str(err)
            self._next_due[target] = time.monotonic() + _TRANSIENT_RETRY_DELAY_SECONDS
            self._last_trickle_at = time.monotonic()
            return None

        finished = time.monotonic()
        self._clear_busy(room.slave, spec.key)
        self._last_errors.pop(room.key, None)
        self._store.set_tag(room.key, spec.key, value, debounce=True)
        self._next_due[target] = finished + DEVICE_SETTINGS_REFRESH_SECONDS
        self._last_trickle_at = finished
        return room.key

    async def _async_trickle_schedule_slot(self, room: RoomConfig, now: float) -> str | None:
        from . import time

        target = _SyncTarget(room.key, None)
        buf = self._partial_schedule.setdefault(room.key, [])
        slot = len(buf)
        self._coordinator._scheduler.mark_read_started(now)
        try:
            point = await self._coordinator.client.read_schedule_slot(room, slot)
        except MeltemUnsupportedSettingError as err:
            self._partial_schedule.pop(room.key, None)
            self._last_errors[room.key] = str(err)
            self._next_due[target] = time.monotonic() + DEVICE_SETTINGS_REFRESH_SECONDS
            self._last_trickle_at = time.monotonic()
            return None
        except MeltemSettingBusyError as err:
            self._partial_schedule.pop(room.key, None)
            self._record_busy(room.slave, _SCHEDULE_BACKOFF_KEY)
            self._last_errors[room.key] = str(err)
            self._last_trickle_at = time.monotonic()
            return None
        except (MeltemReadQuarantinedError, MeltemConnectionError, MeltemModbusError) as err:
            self._partial_schedule.pop(room.key, None)
            self._last_errors[room.key] = str(err)
            self._next_due[target] = time.monotonic() + _TRANSIENT_RETRY_DELAY_SECONDS
            self._last_trickle_at = time.monotonic()
            return None

        finished = time.monotonic()
        self._clear_busy(room.slave, _SCHEDULE_BACKOFF_KEY)
        self._last_errors.pop(room.key, None)
        self._last_trickle_at = finished
        if point is not None:
            buf.append(point)
        if point is None or slot >= SCHEDULE_MAX_SLOTS - 1:
            committed = self._partial_schedule.pop(room.key, [])
            self._store.set_schedule(room.key, committed, debounce=True)
            self._next_due[target] = finished + DEVICE_SETTINGS_REFRESH_SECONDS
            return room.key
        self._next_due[target] = now
        return None

    def _record_busy(self, slave: int, key: str) -> float:
        from . import time

        pair = (slave, key)
        failures = self._busy_failures.get(pair, 0) + 1
        self._busy_failures[pair] = failures
        delay = min(
            DEVICE_SETTING_BUSY_BACKOFF_MAX_SECONDS,
            DEVICE_SETTING_BUSY_BACKOFF_INITIAL_SECONDS * (2 ** (failures - 1)),
        )
        self._busy_until[pair] = time.monotonic() + delay
        return delay

    def _clear_busy(self, slave: int, key: str) -> None:
        pair = (slave, key)
        self._busy_failures.pop(pair, None)
        self._busy_until.pop(pair, None)

    # --- Manual sync ---

    def _collect_sync_targets(
        self, rooms: Sequence[RoomConfig], *, include_schedule: bool
    ) -> list[_SyncTarget]:
        targets: list[_SyncTarget] = []
        for room in rooms:
            for spec in device_settings_for_profile(room.profile):
                if not self.device_setting_unsupported(room.key, spec.key):
                    targets.append(_SyncTarget(room.key, spec.key))
            if include_schedule:
                targets.append(_SyncTarget(room.key, None))
        return targets

    async def _async_sync_one_tag(
        self,
        room: RoomConfig,
        spec: DeviceSettingSpec,
        target: _SyncTarget,
        errors: dict[str, str],
        updated_rooms: set[str],
    ) -> bool:
        from . import time

        async with self._coordinator._gateway_lock:
            await self._coordinator._async_wait_for_read_slot()
            try:
                value = await self._coordinator.client.read_device_setting(room, spec.tag_id)
            except MeltemUnsupportedSettingError:
                self.mark_tag_unsupported(room.key, spec.key)
                updated_rooms.add(room.key)
                return False
            except MeltemSettingBusyError as err:
                self._record_busy(room.slave, spec.key)
                self._last_errors[room.key] = str(err)
                errors[f"{room.key}:{spec.key}"] = str(err)
                return False
            except MeltemModbusError as err:
                self._last_errors[room.key] = str(err)
                errors[f"{room.key}:{spec.key}"] = str(err)
                return False

        self._clear_busy(room.slave, spec.key)
        self._last_errors.pop(room.key, None)
        self._store.set_tag(room.key, spec.key, value, debounce=False)
        self._next_due[target] = time.monotonic() + DEVICE_SETTINGS_REFRESH_SECONDS
        updated_rooms.add(room.key)
        return True

    async def async_sync_device_settings(
        self,
        unit: str | None = None,
        *,
        include_schedule: bool = True,
    ) -> dict[str, object]:
        """Queue and execute a paced sync of device settings and optional schedules."""

        from . import async_sleep

        rooms = [self._require_room(unit)] if unit is not None else list(self._coordinator.rooms)
        multi_room = unit is None and len(rooms) > 1
        targets = self._collect_sync_targets(rooms, include_schedule=include_schedule)

        synced_tags = 0
        synced_schedules = 0
        errors: dict[str, str] = {}
        updated_rooms: set[str] = set()
        first_step = True

        try:
            for target in targets:
                if self._should_abort():
                    break
                self._discard_priority(target)
                if not first_step and multi_room:
                    await async_sleep(MANUAL_SYNC_MULTI_ROOM_GAP_SECONDS)
                first_step = False
                if self._should_abort():
                    break

                room = self._coordinator._rooms_by_key[target.room_key]
                if target.key is None:
                    try:
                        await self.async_refresh_schedule(room.key)
                    except (HomeAssistantError, MeltemModbusError) as err:
                        errors[room.key] = str(err)
                    else:
                        synced_schedules += 1
                        updated_rooms.add(room.key)
                    continue

                spec = DEVICE_SETTINGS_BY_KEY[target.key]
                if await self._async_sync_one_tag(room, spec, target, errors, updated_rooms):
                    synced_tags += 1

            await self._store.async_save_now()
        finally:
            self._store.schedule_save_if_dirty()
            for room_key in sorted(updated_rooms):
                self._coordinator._notify_room_listeners(room_key)

        return {
            "synced_rooms": sorted(updated_rooms),
            "synced_tags": synced_tags,
            "synced_schedules": synced_schedules,
            "errors": errors,
        }

    # --- Schedule CRUD ---

    async def async_refresh_schedule(self, room_key: str) -> list[ScheduleSwitchPoint]:
        """Read the room's full weekly schedule yielding the gateway lock between slots."""

        room = self._require_room(room_key)
        async with self._schedule_locks[room.key]:
            points = await self._async_read_schedule_for_locked_room(room)
            await self._async_commit_schedule(room.key, points)
            return points

    async def async_add_schedule_points(
        self, room_key: str, points: Sequence[ScheduleSwitchPoint]
    ) -> list[ScheduleSwitchPoint]:
        """Atomically validate and add one or more weekly schedule switchpoints."""

        room = self._require_room(room_key)
        async with self._schedule_locks[room.key]:
            self._partial_schedule.pop(room.key, None)
            current = await self._async_current_schedule_for_locked_room(room)
            try:
                validate_schedule_batch_addition(current, points, profile=room.profile)
            except MeltemModbusError as err:
                raise ServiceValidationError(str(err)) from err

            wrote_any = False
            try:
                for point in points:
                    async with self._coordinator._gateway_lock:
                        await self._coordinator.client.add_schedule_point(room, point)
                    wrote_any = True
                refreshed = await self._async_read_schedule_for_locked_room(room)
                await self._async_commit_schedule(room.key, refreshed)
            except asyncio.CancelledError:
                self._invalidate_schedule_sync(room.key)
                raise
            except MeltemModbusError as err:
                if wrote_any:
                    await self._async_best_effort_resync_schedule(room)
                self._raise_write_failed(room, err)

            return refreshed

    async def async_edit_schedule_point(
        self,
        room_key: str,
        slot: int,
        point: ScheduleSwitchPoint,
        *,
        expected_timestamp: tuple[int, int, int] | None = None,
    ) -> list[ScheduleSwitchPoint]:
        """Validate and edit one weekly schedule switchpoint, then re-read compacted slots."""

        room = self._require_room(room_key)
        async with self._schedule_locks[room.key]:
            self._partial_schedule.pop(room.key, None)
            current = await self._async_current_schedule_for_locked_room(room)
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
                async with self._coordinator._gateway_lock:
                    await self._coordinator.client.edit_schedule_point(
                        room, slot, normalized, expected_timestamp=effective_expected
                    )
                refreshed = await self._async_read_schedule_for_locked_room(room)
                await self._async_commit_schedule(room.key, refreshed)
            except asyncio.CancelledError:
                self._invalidate_schedule_sync(room.key)
                raise
            except MeltemModbusError as err:
                resynced = await self._async_best_effort_resync_schedule(room)
                if (
                    resynced
                    and not self._store.room_schedule(room.key)
                    and self._is_time_program_active(room.key)
                ):
                    with contextlib.suppress(HomeAssistantError, MeltemModbusError):
                        await self._coordinator._writes.async_set_time_program(room.key, False)
                self._raise_write_failed(room, err)

            return refreshed

    async def async_delete_schedule_point(
        self,
        room_key: str,
        slot: int,
        *,
        expected_timestamp: tuple[int, int, int] | None = None,
    ) -> list[ScheduleSwitchPoint]:
        """Delete one weekly schedule switchpoint, auto-disarming if it was the last point."""

        room = self._require_room(room_key)
        async with self._schedule_locks[room.key]:
            self._partial_schedule.pop(room.key, None)
            current = await self._async_current_schedule_for_locked_room(room)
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
            if len(current) == 1 and self._is_time_program_active(room.key):
                await self._coordinator._writes.async_set_time_program(room.key, False)
                preemptively_disarmed = True

            try:
                async with self._coordinator._gateway_lock:
                    await self._coordinator.client.delete_schedule_point(
                        room, slot, expected_timestamp=matched_timestamp
                    )
                refreshed = await self._async_read_schedule_for_locked_room(room)
                if not refreshed and self._is_time_program_active(room.key):
                    await self._coordinator._writes.async_set_time_program(room.key, False)
                await self._async_commit_schedule(room.key, refreshed)
            except asyncio.CancelledError:
                self._invalidate_schedule_sync(room.key)
                raise
            except MeltemModbusError as err:
                resynced = await self._async_best_effort_resync_schedule(room)
                if preemptively_disarmed and resynced and self._store.room_schedule(room.key):
                    with contextlib.suppress(HomeAssistantError, MeltemModbusError):
                        await self._coordinator._writes.async_set_time_program(
                            room.key, True, verify_non_empty=False
                        )
                self._raise_write_failed(room, err)

            return refreshed

    async def async_clear_schedule(self, room_key: str) -> list[ScheduleSwitchPoint]:
        """Auto-disarm if active and clear all weekly schedule switchpoints atomically."""

        room = self._require_room(room_key)
        async with self._schedule_locks[room.key]:
            self._partial_schedule.pop(room.key, None)
            if self._is_time_program_active(room.key):
                await self._coordinator._writes.async_set_time_program(room.key, False)

            try:
                async with self._coordinator._gateway_lock:
                    await self._coordinator.client.clear_schedule(room)
                await self._async_commit_schedule(room.key, [])
            except asyncio.CancelledError:
                self._invalidate_schedule_sync(room.key)
                raise
            except MeltemModbusError as err:
                await self._async_best_effort_resync_schedule(room)
                self._raise_write_failed(room, err)

            return []

    async def _async_current_schedule_for_locked_room(
        self, room: RoomConfig
    ) -> list[ScheduleSwitchPoint]:
        if self._store.room_schedule_synced_at(room.key) is not None:
            return self._store.room_schedule(room.key)
        points = await self._async_read_schedule_for_locked_room(room)
        await self._async_commit_schedule(room.key, points)
        return points

    async def _async_read_schedule_for_locked_room(
        self, room: RoomConfig
    ) -> list[ScheduleSwitchPoint]:
        self._partial_schedule.pop(room.key, None)
        points: list[ScheduleSwitchPoint] = []
        for slot in range(SCHEDULE_MAX_SLOTS):
            async with self._coordinator._gateway_lock:
                await self._coordinator._async_wait_for_read_slot()
                try:
                    point = await self._coordinator.client.read_schedule_slot(room, slot)
                except MeltemModbusError as err:
                    self._last_errors[room.key] = str(err)
                    self._raise_write_failed(room, err)
            if point is None:
                break
            points.append(point)
        self._clear_busy(room.slave, _SCHEDULE_BACKOFF_KEY)
        self._last_errors.pop(room.key, None)
        return points

    async def _async_best_effort_resync_schedule(self, room: RoomConfig) -> bool:
        try:
            points = await self._async_read_schedule_for_locked_room(room)
        except HomeAssistantError, MeltemModbusError:
            self._invalidate_schedule_sync(room.key)
            return False
        await self._async_commit_schedule(room.key, points)
        return True

    def _invalidate_schedule_sync(self, room_key: str) -> None:
        from . import time

        self._partial_schedule.pop(room_key, None)
        self._store.invalidate_schedule_sync(room_key)
        target = _SyncTarget(room_key, None)
        self._next_due[target] = time.monotonic()
        if self._enqueue_target(target) and not self._should_abort():
            self._coordinator._schedule_next_tick()

    async def _async_commit_schedule(
        self, room_key: str, points: Sequence[ScheduleSwitchPoint]
    ) -> None:
        from . import time

        self._store.set_schedule(room_key, points, debounce=False)
        self._next_due[_SyncTarget(room_key, None)] = (
            time.monotonic() + DEVICE_SETTINGS_REFRESH_SECONDS
        )
        await self._store.async_save_now()
        self._coordinator._notify_room_listeners(room_key, topic=FRONTEND_TOPIC_SCHEDULE)

    # --- Bus-protected bulk copy ---

    async def async_copy_device_settings(
        self,
        source_room_key: str,
        target_room_keys: Sequence[str],
        *,
        setting_keys: Sequence[str] | None = None,
    ) -> list[CopyDeviceSettingsUnitResult]:
        """Copy device settings from one room to target rooms with diff/skip and lock yields."""

        source_room = self._require_room(source_room_key)
        target_rooms = self._resolve_target_rooms(source_room.key, target_room_keys)
        candidate_keys = self._resolve_copy_setting_keys(source_room, setting_keys)

        source_values = await self._async_load_source_tag_values(source_room, candidate_keys)
        results: list[CopyDeviceSettingsUnitResult] = []
        for target_room in target_rooms:
            if self._should_abort():
                results.append(CopyDeviceSettingsUnitResult(room_key=target_room.key, aborted=True))
                break
            result = await self._async_copy_tags_to_target(target_room, source_values)
            results.append(result)
            if result.aborted:
                break
        await self._store.async_save_now()
        return results

    def _resolve_copy_setting_keys(
        self, source_room: RoomConfig, setting_keys: Sequence[str] | None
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
        self, source_room: RoomConfig, keys: Sequence[str]
    ) -> dict[str, DeviceSettingValue]:
        from . import async_sleep

        values: dict[str, DeviceSettingValue] = {}
        for key in keys:
            if self._should_abort():
                break
            if self.device_setting_unsupported(source_room.key, key):
                continue
            cached = self._store.tag_value(source_room.key, key)
            if cached is not None:
                values[key] = cached
                continue
            try:
                values[key] = await self.async_read_device_setting_now(source_room.key, key)
            except MeltemUnsupportedSettingError:
                continue
            except MeltemModbusError as err:
                self._raise_write_failed(source_room, err)
            await async_sleep(BULK_COPY_STEP_YIELD_SECONDS)
        return values

    async def _async_copy_tags_to_target(
        self,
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
            if target_room.profile not in spec.profiles or self.device_setting_unsupported(
                target_room.key, key
            ):
                continue
            _raw, normalized = encode_device_setting_value(
                spec, source_val, profile=target_room.profile
            )
            normalized_supported[key] = normalized

        ordered_supported = (
            await self._coordinator._writes.async_order_unit_settings_keys(
                target_room, normalized_supported
            )
            if normalized_supported and not self._should_abort()
            else list(normalized_supported)
        )
        supported_iter = iter(ordered_supported)
        ordered_keys = [
            next(supported_iter) if key in normalized_supported else key for key in source_values
        ]

        for key in ordered_keys:
            source_val = source_values[key]
            if self._should_abort():
                aborted = True
                break
            if key not in normalized_supported:
                unsupported.append(key)
                continue
            normalized = normalized_supported[key]
            if normalized != source_val:
                clamped.append(f"{key}: {source_val} -> {normalized}")
            current_val = self._store.tag_value(target_room.key, key)
            if current_val is not None and _values_equal(current_val, normalized):
                skipped.append(key)
                continue
            try:
                await self._coordinator.async_set_device_setting(target_room.key, key, normalized)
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

    async def async_copy_schedule(
        self,
        source_room_key: str,
        target_room_keys: Sequence[str],
    ) -> list[CopyScheduleUnitResult]:
        """Copy weekly schedule from one room to target rooms safely with lock yields."""

        source_room = self._require_room(source_room_key)
        target_rooms = self._resolve_target_rooms(source_room.key, target_room_keys)
        if self._store.room_schedule_synced_at(source_room.key) is None:
            source_points = await self.async_refresh_schedule(source_room.key)
        else:
            source_points = self._store.room_schedule(source_room.key)

        results: list[CopyScheduleUnitResult] = []
        for target_room in target_rooms:
            if self._should_abort():
                results.append(CopyScheduleUnitResult(room_key=target_room.key, aborted=True))
                break
            result = await self._async_copy_schedule_to_target(target_room, source_points)
            results.append(result)
            if result.aborted:
                break
        return results

    async def _async_replace_locked_schedule_points(
        self,
        target_room: RoomConfig,
        compatible: Sequence[ScheduleSwitchPoint],
    ) -> bool:
        """Clear and rewrite compatible schedule switchpoints while holding the room lock.

        Returns ``True`` if aborted mid-copy, ``False`` if all points were written.
        """
        from . import async_sleep

        try:
            async with self._coordinator._gateway_lock:
                await self._coordinator.client.clear_schedule(target_room)
        except MeltemModbusError as err:
            self._invalidate_schedule_sync(target_room.key)
            self._raise_write_failed(target_room, err)
        await async_sleep(BULK_COPY_STEP_YIELD_SECONDS)

        for point in compatible:
            if self._should_abort():
                return True
            try:
                async with self._coordinator._gateway_lock:
                    await self._coordinator.client.add_schedule_point(target_room, point)
            except MeltemModbusError as err:
                await self._async_best_effort_resync_schedule(target_room)
                self._raise_write_failed(target_room, err)
            await async_sleep(BULK_COPY_STEP_YIELD_SECONDS)
        return self._should_abort()

    async def _async_copy_schedule_to_target(
        self,
        target_room: RoomConfig,
        source_points: Sequence[ScheduleSwitchPoint],
    ) -> CopyScheduleUnitResult:
        from . import async_sleep

        compatible, warnings = _filter_compatible_schedule_points(target_room, source_points)

        async with self._schedule_locks[target_room.key]:
            self._partial_schedule.pop(target_room.key, None)
            target_current = await self._async_current_schedule_for_locked_room(target_room)
            if schedules_equal(target_current, compatible):
                return CopyScheduleUnitResult(
                    room_key=target_room.key,
                    copied_count=0,
                    skipped=True,
                    warnings=warnings,
                )

            was_active = self._is_time_program_active(target_room.key)
            if was_active:
                await self._coordinator._writes.async_set_time_program(target_room.key, False)
                await async_sleep(BULK_COPY_STEP_YIELD_SECONDS)

            if self._should_abort():
                return CopyScheduleUnitResult(
                    room_key=target_room.key,
                    warnings=warnings,
                    aborted=True,
                )

            try:
                if await self._async_replace_locked_schedule_points(target_room, compatible):
                    self._invalidate_schedule_sync(target_room.key)
                    return CopyScheduleUnitResult(
                        room_key=target_room.key,
                        warnings=warnings,
                        aborted=True,
                    )

                refreshed = await self._async_read_schedule_for_locked_room(target_room)
                await self._async_commit_schedule(target_room.key, refreshed)

                rearmed = False
                if was_active and refreshed:
                    await self._coordinator._writes.async_set_time_program(
                        target_room.key, True, verify_non_empty=False
                    )
                    rearmed = True
            except asyncio.CancelledError:
                self._invalidate_schedule_sync(target_room.key)
                raise

            return CopyScheduleUnitResult(
                room_key=target_room.key,
                copied_count=len(refreshed),
                skipped=False,
                warnings=warnings,
                rearmed=rearmed,
                aborted=False,
            )

    # --- Internal helpers ---

    def _require_room(self, room_key: str) -> RoomConfig:
        room = self._coordinator.room_config(room_key)
        if room is None:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="invalid_unit_device",
                translation_placeholders={"device": room_key},
            )
        return room

    def _resolve_target_rooms(
        self, source_room_key: str, target_room_keys: Sequence[str]
    ) -> list[RoomConfig]:
        targets = [
            self._require_room(key)
            for key in dict.fromkeys(target_room_keys)
            if key != source_room_key
        ]
        if not targets:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="no_valid_units",
            )
        return targets

    def _is_time_program_active(self, room_key: str) -> bool:
        optimistic = self._coordinator.optimistic_time_program(room_key)
        if optimistic is not None:
            return optimistic
        state = self._coordinator.safe_data.get(room_key)
        return state is not None and state.time_program_active is True

    def _should_abort(self) -> bool:
        coord = self._coordinator
        return coord.is_unloading or coord.polling_stopped or coord.hass.is_stopping

    def _raise_write_failed(self, room: RoomConfig, err: MeltemModbusError) -> NoReturn:
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="write_failed",
            translation_placeholders={"unit": self._coordinator.unit_display_name(room)},
        ) from err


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
