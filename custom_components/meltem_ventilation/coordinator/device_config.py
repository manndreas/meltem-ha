"""Two-tier background sync, schedule CRUD, and bus-safe bulk copy for Meltem units."""

from __future__ import annotations

import asyncio
from collections.abc import Iterable, Mapping, Sequence
from typing import TYPE_CHECKING, NoReturn

from homeassistant.exceptions import HomeAssistantError, ServiceValidationError

from ..const import DOMAIN
from ..device_config_store import DeviceConfigStore
from ..device_settings import get_device_setting_by_key
from ..diagnostics import connection_secrets
from ..frontend.subscriptions import FRONTEND_TOPIC_SETTINGS, FrontendUpdateTopic
from ..modbus_helpers import MeltemModbusError, MeltemUnsupportedSettingError
from ..models import DeviceSettingValue, RoomConfig, ScheduleSwitchPoint
from . import _device_config_bulk as _bulk
from . import _device_config_schedule as _schedule
from . import _device_config_trickle as _trickle
from ._device_config_bulk import (
    BULK_COPY_STEP_YIELD_SECONDS,
    CopyDeviceSettingsUnitResult,
    CopyScheduleUnitResult,
)
from ._device_config_trickle import (
    _DIAG_BUILD_DATE_KEY as _DIAG_BUILD_DATE_KEY,
)
from ._device_config_trickle import (
    _DIAG_TAG33_KEY as _DIAG_TAG33_KEY,
)
from ._device_config_trickle import (
    DEVICE_CONFIG_TIER1_GAP_SECONDS,
    DEVICE_CONFIG_TRICKLE_GAP_SECONDS,
    DEVICE_SETTING_BUSY_BACKOFF_INITIAL_SECONDS,
    DEVICE_SETTING_BUSY_BACKOFF_MAX_SECONDS,
    DEVICE_SETTINGS_REFRESH_SECONDS,
    FLOW_OVERDUE_FLOOR_SECONDS,
    MANUAL_SYNC_MULTI_ROOM_GAP_SECONDS,
)
from ._device_config_trickle import (
    _initial_due_monotonic as _initial_due_monotonic,
)
from ._device_config_trickle import (
    _SyncTarget as _SyncTarget,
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
        _trickle.init_due_times(self)

    @property
    def last_background_topic(self) -> FrontendUpdateTopic:
        """Return the frontend topic for the most recent background trickle step."""

        return self._last_background_topic

    @property
    def store(self) -> DeviceConfigStore:
        """Return the backing device-configuration cache store."""

        return self._store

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
            _trickle.clear_busy(self, room.slave, key)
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
        _trickle.discard_priority(self, target)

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

        _trickle.clear_busy(self, room.slave, spec.key)
        self._last_errors.pop(room.key, None)
        self._store.set_tag(room.key, spec.key, value, debounce=True)
        self._next_due[_SyncTarget(room.key, spec.key)] = (
            time.monotonic() + DEVICE_SETTINGS_REFRESH_SECONDS
        )
        self._coordinator._notify_room_listeners(room.key, topic=FRONTEND_TOPIC_SETTINGS)
        return value

    # --- Two-tier background trickle & manual sync delegation ---

    def _init_due_times(self) -> None:
        _trickle.init_due_times(self)

    def _enqueue_staged_tags(self) -> None:
        _trickle.enqueue_staged_tags(self)

    def _enqueue_target(self, target: _SyncTarget) -> bool:
        return _trickle.enqueue_target(self, target)

    def _room_eligible_for_trickle(self, room_key: str) -> bool:
        return _trickle.room_eligible_for_trickle(self, room_key)

    def _target_eligible(self, target: _SyncTarget, now: float) -> bool:
        return _trickle.target_eligible(self, target, now)

    def _base_gates_open(self, now: float) -> bool:
        return _trickle.base_gates_open(self, now)

    def _select_due_diagnostic_target(self, now: float) -> _SyncTarget | None:
        return _trickle._select_due_diagnostic_target(self, now)

    def _collect_sync_targets(
        self, rooms: Sequence[RoomConfig], *, include_schedule: bool
    ) -> list[_SyncTarget]:
        return _trickle._collect_sync_targets(self, rooms, include_schedule=include_schedule)

    def _record_busy(self, slave: int, key: str) -> float:
        return _trickle.record_busy(self, slave, key)

    def _earliest_due_monotonic(self, now: float) -> float | None:
        return _trickle.earliest_due_monotonic(self, now)

    async def _async_trickle_schedule_slot(self, room: RoomConfig, now: float) -> str | None:
        return await _trickle.async_trickle_schedule_slot(self, room, now)

    def note_startup_active(self) -> None:
        """Reset post-startup anchor and starvation timer while startup jobs remain."""

        _trickle.note_startup_active(self)

    def note_regular_job_run(self, now: float) -> None:
        """Track consecutive regular polls crowding out due device-config trickle."""

        _trickle.note_regular_job_run(self, now)

    def can_run_background_step(self, now: float) -> bool:
        """Return whether an idle tick may run one background device-config read."""

        return _trickle.can_run_background_step(self, now)

    def should_preempt_for_fairness(self, now: float, *, tick_seconds: float) -> bool:
        """Allow 1 trickle step on busy 16-unit gateways without starving airflow polls."""

        return _trickle.should_preempt_for_fairness(self, now, tick_seconds=tick_seconds)

    def next_due_seconds(self, seconds: float, *, tick_seconds: float) -> float:
        """Chain earliest background device-config wake-up into ``schedule_next_tick``."""

        return _trickle.next_due_seconds(self, seconds, tick_seconds=tick_seconds)

    async def async_run_background_step(self, now: float) -> str | None:
        """Execute at most 1 tag read or 1 schedule slot read while caller holds gateway lock."""

        return await _trickle.async_run_background_step(self, now)

    async def async_sync_device_settings(
        self,
        unit: str | None = None,
        *,
        include_schedule: bool = True,
    ) -> dict[str, object]:
        """Queue and execute a paced sync of device settings and optional schedules."""

        return await _trickle.async_sync_device_settings(
            self, unit=unit, include_schedule=include_schedule
        )

    # --- Schedule probe & CRUD delegation ---

    async def async_probe_schedule_non_empty(self, room_key: str) -> bool:
        """Return whether ``room_key`` has at least one schedule switchpoint."""

        return await _schedule.async_probe_schedule_non_empty(self, room_key)

    async def async_refresh_schedule(self, room_key: str) -> list[ScheduleSwitchPoint]:
        """Read the room's full weekly schedule yielding the gateway lock between slots."""

        return await _schedule.async_refresh_schedule(self, room_key)

    async def async_add_schedule_points(
        self, room_key: str, points: Sequence[ScheduleSwitchPoint]
    ) -> list[ScheduleSwitchPoint]:
        """Atomically validate and add one or more weekly schedule switchpoints."""

        return await _schedule.async_add_schedule_points(self, room_key, points)

    async def async_edit_schedule_point(
        self,
        room_key: str,
        slot: int,
        point: ScheduleSwitchPoint,
        *,
        expected_timestamp: tuple[int, int, int] | None = None,
    ) -> list[ScheduleSwitchPoint]:
        """Validate and edit one weekly schedule switchpoint, then re-read compacted slots."""

        return await _schedule.async_edit_schedule_point(
            self, room_key, slot, point, expected_timestamp=expected_timestamp
        )

    async def async_delete_schedule_point(
        self,
        room_key: str,
        slot: int,
        *,
        expected_timestamp: tuple[int, int, int] | None = None,
    ) -> list[ScheduleSwitchPoint]:
        """Delete one weekly schedule switchpoint, auto-disarming if it was the last point."""

        return await _schedule.async_delete_schedule_point(
            self, room_key, slot, expected_timestamp=expected_timestamp
        )

    async def async_clear_schedule(self, room_key: str) -> list[ScheduleSwitchPoint]:
        """Auto-disarm if active and clear all weekly schedule switchpoints atomically."""

        return await _schedule.async_clear_schedule(self, room_key)

    # --- Bus-protected bulk copy delegation ---

    async def async_copy_device_settings(
        self,
        source_room_key: str,
        target_room_keys: Sequence[str],
        *,
        setting_keys: Sequence[str] | None = None,
    ) -> list[CopyDeviceSettingsUnitResult]:
        """Copy device settings from one room to target rooms with diff/skip and lock yields."""

        return await _bulk.async_copy_device_settings(
            self, source_room_key, target_room_keys, setting_keys=setting_keys
        )

    async def async_copy_schedule(
        self,
        source_room_key: str,
        target_room_keys: Sequence[str],
    ) -> list[CopyScheduleUnitResult]:
        """Copy weekly schedule from one room to target rooms safely with lock yields."""

        return await _bulk.async_copy_schedule(self, source_room_key, target_room_keys)

    # --- Shared internal helpers ---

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
