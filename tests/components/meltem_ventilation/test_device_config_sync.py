"""Tests for 2-tier background device-config sync, schedule CRUD, and bulk copy."""

from __future__ import annotations

import asyncio
from collections.abc import Mapping
from datetime import timedelta
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import DOMAIN, SCHEDULE_MAX_SLOTS
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.coordinator.device_config import (
    _DIAG_BUILD_DATE_KEY,
    _DIAG_TAG33_KEY,
    BULK_COPY_STEP_YIELD_SECONDS,
    DEVICE_CONFIG_TIER1_GAP_SECONDS,
    DEVICE_CONFIG_TRICKLE_GAP_SECONDS,
    DEVICE_SETTING_BUSY_BACKOFF_INITIAL_SECONDS,
    DEVICE_SETTING_BUSY_BACKOFF_MAX_SECONDS,
    FLOW_OVERDUE_FLOOR_SECONDS,
    MANUAL_SYNC_MULTI_ROOM_GAP_SECONDS,
    _initial_due_monotonic,
    _SyncTarget,
)
from custom_components.meltem_ventilation.device_config_store import DeviceConfigStore
from custom_components.meltem_ventilation.device_settings import (
    device_settings_for_profile,
)
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    MeltemReadQuarantinedError,
    MeltemSettingBusyError,
    MeltemUnsupportedSettingError,
)
from custom_components.meltem_ventilation.models import (
    RoomConfig,
    RoomState,
    ScheduleSwitchPoint,
)

from ._coordinator_test_helpers import set_jobs_due
from .common import (
    FakeCoordinatorClient,
    allow_next_read,
    run_tick,
    skip_startup,
    with_fresh_read_groups,
)

_ROOM_1 = RoomConfig(key="unit_1", name="Living", profile="ii_plain", slave=2)
_ROOM_2 = RoomConfig(key="unit_2", name="Bath", profile="ii_fc", slave=3)
_ROOM_S = RoomConfig(key="unit_s", name="Hall", profile="s_plain", slave=4)


def _mock_store() -> MagicMock:
    store = MagicMock(spec=Store)
    store.async_load = AsyncMock(return_value=None)
    store.async_save = AsyncMock()
    store.async_delay_save = MagicMock()
    store.async_remove = AsyncMock()
    return store


def _make_sync_coordinator(
    hass: HomeAssistant,
    *rooms: RoomConfig,
    stored: Mapping[str, Any] | None = None,
    max_requests_per_second: float = 4.0,
) -> tuple[MeltemDataUpdateCoordinator, FakeCoordinatorClient, DeviceConfigStore]:
    entry = MockConfigEntry(domain=DOMAIN, title="Meltem", version=2, source="user")
    entry.add_to_hass(hass)
    client = FakeCoordinatorClient(allow_writes=True, allow_optional_reads=True)
    room_list = list(rooms) or [_ROOM_1]
    for room in room_list:
        for spec in device_settings_for_profile(room.profile):
            client.device_setting_values[(room.key, spec.tag_id)] = spec.default
    dev_store = DeviceConfigStore(_mock_store(), stored)
    coordinator = MeltemDataUpdateCoordinator(
        hass,
        config_entry=entry,
        client=client,
        rooms=room_list,
        max_requests_per_second=max_requests_per_second,
        device_config_store=dev_store,
    )
    coordinator.data = {
        room.key: with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        for room in room_list
    }
    coordinator.last_update_success = True
    # Disable unit_list optional read so ticks focus on device-config trickle.
    coordinator.set_optional_gateway_read_enabled("unit_list", "new_unit_issue", False)
    return coordinator, client, dev_store


def _point(
    slot: int = 0,
    day: int = 0,
    hour: int = 8,
    minute: int = 0,
    mode: str = "medium",
    supply: int | None = None,
    extract: int | None = None,
) -> ScheduleSwitchPoint:
    return ScheduleSwitchPoint(
        slot=slot,
        day_of_week=day,
        hour=hour,
        minute=minute,
        mode=mode,
        supply_airflow=supply,
        extract_airflow=extract,
    )


class TestBackgroundTwoTierTrickle:
    async def test_cached_store_never_marks_offline_unit_available(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        now_iso = dt_util.utcnow().isoformat()
        stored = {
            "rooms": {
                "unit_1": {
                    "tags": {"intensive_airflow": 90},
                    "tags_synced_at": {"intensive_airflow": now_iso},
                }
            }
        }
        coordinator, _client, _store = _make_sync_coordinator(hass, _ROOM_1, stored=stored)
        coordinator.data = {}
        assert coordinator.device_setting_value("unit_1", "intensive_airflow") == 90
        assert coordinator.room_available("unit_1") is False
        await coordinator.async_shutdown()

    async def test_startup_jobs_block_trickle_and_tier1_runs_before_tier2(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client, _store = _make_sync_coordinator(hass, _ROOM_1)
        # While startup_jobs remain, next_due_seconds does not shorten ticks and trickle is gated.
        coordinator._scheduler.startup_jobs = list(coordinator.poll_jobs)
        assert coordinator._device_config.can_run_background_step(clock.now) is False
        assert coordinator._device_config.next_due_seconds(10.0, tick_seconds=0.25) == 10.0

        skip_startup(coordinator)
        set_jobs_due(coordinator, clock.now + 99_999.0)
        coordinator._schedule_next_tick()
        assert coordinator.next_poll_delay == pytest.approx(DEVICE_CONFIG_TIER1_GAP_SECONDS)

        # Drain all 5 Tier-1 tags first.
        seen_tags: list[int] = []
        for _ in range(5):
            clock.now += DEVICE_CONFIG_TIER1_GAP_SECONDS
            allow_next_read(coordinator)
            await run_tick(coordinator)
            seen_tags.append(client.device_setting_read_calls[-1][1])
        tier1_tag_ids = frozenset({11, 12, 13, 14, 15})
        assert set(seen_tags) == tier1_tag_ids

        # Tier-2 respects DEVICE_CONFIG_TRICKLE_GAP_SECONDS (2.0 s).
        clock.now += 1.0
        allow_next_read(coordinator)
        reads_before = len(client.device_setting_read_calls)
        await run_tick(coordinator)
        assert len(client.device_setting_read_calls) == reads_before

        clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
        allow_next_read(coordinator)
        await run_tick(coordinator)
        assert len(client.device_setting_read_calls) == reads_before + 1
        assert client.device_setting_read_calls[-1][1] not in tier1_tag_ids
        await coordinator.async_shutdown()

    async def test_partial_schedule_buffers_across_ticks_until_empty_or_slot_41(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        now_iso = dt_util.utcnow().isoformat()
        # Pre-seed all tags as fresh so only the schedule is due.
        stored = {
            "rooms": {
                "unit_1": {
                    "tags": {
                        spec.key: spec.default for spec in device_settings_for_profile("ii_plain")
                    },
                    "tags_synced_at": {
                        spec.key: now_iso for spec in device_settings_for_profile("ii_plain")
                    },
                }
            }
        }
        coordinator, client, _store = _make_sync_coordinator(hass, _ROOM_1, stored=stored)
        client.schedule_slots["unit_1"] = [
            _point(0, 0, 7, 0, "medium"),
            _point(1, 0, 22, 0, "low"),
        ]
        skip_startup(coordinator)
        set_jobs_due(coordinator, clock.now + 99_999.0)

        # Tick 1 reads slot 0 -> buffered, not committed yet.
        clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
        await run_tick(coordinator)
        assert coordinator.room_schedule_synced_at("unit_1") is None
        assert client.schedule_slot_read_calls == [("unit_1", 0)]

        # Tick 2 reads slot 1 -> buffered, still not committed.
        clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
        await run_tick(coordinator)
        assert coordinator.room_schedule_synced_at("unit_1") is None
        assert client.schedule_slot_read_calls == [("unit_1", 0), ("unit_1", 1)]

        # Tick 3 reads slot 2 -> None -> commits both switchpoints!
        clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
        await run_tick(coordinator)
        assert coordinator.room_schedule_synced_at("unit_1") is not None
        assert len(coordinator.room_schedule("unit_1")) == 2
        await coordinator.async_shutdown()

    async def test_partial_schedule_commits_at_slot_41(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        now_iso = dt_util.utcnow().isoformat()
        stored = {
            "rooms": {
                "unit_1": {
                    "tags": {
                        spec.key: spec.default for spec in device_settings_for_profile("ii_plain")
                    },
                    "tags_synced_at": {
                        spec.key: now_iso for spec in device_settings_for_profile("ii_plain")
                    },
                }
            }
        }
        coordinator, client, _store = _make_sync_coordinator(hass, _ROOM_1, stored=stored)
        full_42 = [
            _point(idx, idx // 6, 6 + (idx % 6) * 2, 0, "medium")
            for idx in range(SCHEDULE_MAX_SLOTS)
        ]
        client.schedule_slots["unit_1"] = full_42
        coordinator._device_config._partial_schedule["unit_1"] = list(full_42[:41])
        skip_startup(coordinator)
        set_jobs_due(coordinator, clock.now + 99_999.0)

        clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
        await run_tick(coordinator)
        assert len(coordinator.room_schedule("unit_1")) == SCHEDULE_MAX_SLOTS
        assert coordinator.room_schedule_synced_at("unit_1") is not None
        await coordinator.async_shutdown()

    async def test_restart_preserves_fresh_cache_and_schedules_6h_refresh(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        fresh_ts = (dt_util.utcnow() - timedelta(hours=1)).isoformat()
        stale_ts = (dt_util.utcnow() - timedelta(hours=7)).isoformat()
        stored = {
            "rooms": {
                "unit_1": {
                    "tags": {
                        "intensive_airflow": 80,
                        "intensive_duration": 20,
                    },
                    "tags_synced_at": {
                        "intensive_airflow": fresh_ts,
                        "intensive_duration": stale_ts,
                    },
                    "schedule": [],
                    "schedule_synced_at": fresh_ts,
                }
            }
        }
        coordinator, client, _store = _make_sync_coordinator(hass, _ROOM_1, stored=stored)
        skip_startup(coordinator)
        set_jobs_due(coordinator, clock.now + 99_999.0)

        # Fresh tag (1h old) has ~5h remaining, while stale tag (7h old) is due immediately.
        clock.now += DEVICE_CONFIG_TIER1_GAP_SECONDS
        await run_tick(coordinator)
        assert client.device_setting_read_calls == [("unit_1", 12)]
        assert coordinator.device_setting_value("unit_1", "intensive_airflow") == 80
        assert coordinator.device_setting_synced_at("unit_1", "intensive_airflow") == fresh_ts
        await coordinator.async_shutdown()

    async def test_fairness_floor_preempts_on_busy_gateway_unless_flow_overdue(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client, _store = _make_sync_coordinator(
            hass, _ROOM_1, max_requests_per_second=4.0
        )
        skip_startup(coordinator)

        # Keep status job continuously due across 4 ticks so starvation counter reaches floor.
        for _ in range(4):
            set_jobs_due(coordinator, clock.now + 100.0)
            for job in coordinator.poll_jobs:
                if job.key == "status":
                    job.next_due = clock.now
            allow_next_read(coordinator)
            await run_tick(coordinator)
            clock.now += 0.25

        # Advance past 2.0 s starvation floor with flow NOT overdue -> fairness preempts!
        clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
        set_jobs_due(coordinator, clock.now + 100.0)
        for job in coordinator.poll_jobs:
            if job.key == "status":
                job.next_due = clock.now
        allow_next_read(coordinator)
        await run_tick(coordinator)
        assert len(client.device_setting_read_calls) == 1

        # Rebuild starvation, then make a flow job overdue by > 2.0 s -> must NOT preempt!
        for _ in range(4):
            set_jobs_due(coordinator, clock.now + 100.0)
            for job in coordinator.poll_jobs:
                if job.key == "status":
                    job.next_due = clock.now
            allow_next_read(coordinator)
            await run_tick(coordinator)
            clock.now += 0.25
        clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS + 1.0
        for job in coordinator.poll_jobs:
            if job.key == "flow":
                job.next_due = clock.now - FLOW_OVERDUE_FLOOR_SECONDS - 0.5
        allow_next_read(coordinator)
        before_tag_reads = len(client.device_setting_read_calls)
        await run_tick(coordinator)
        assert len(client.device_setting_read_calls) == before_tag_reads
        assert client.read_calls[-1][0] == "unit_1"
        await coordinator.async_shutdown()

    async def test_failure_isolation_unsupported_busy_and_transient(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client, _store = _make_sync_coordinator(hass, _ROOM_1)
        skip_startup(coordinator)
        set_jobs_due(coordinator, clock.now + 99_999.0)

        # Seed tag 11 in cache first, then make device return 0x02 unsupported -> purges cache!
        coordinator._device_config.store.set_tag("unit_1", "intensive_airflow", 80, debounce=False)
        coordinator._device_config._next_due[
            next(k for k in coordinator._device_config._next_due if k.key == "intensive_airflow")
        ] = clock.now

        async def _fail_unsupported(room: RoomConfig, tag_id: int) -> int:
            if tag_id == 11:
                raise MeltemUnsupportedSettingError("0x02 illegal address")
            if tag_id == 12:
                raise MeltemSettingBusyError("0x05 busy")
            if tag_id == 13:
                raise MeltemReadQuarantinedError("quarantined")
            return int(client.device_setting_values[(room.key, tag_id)])

        with patch.object(client, "read_device_setting", side_effect=_fail_unsupported):
            # Step 1: tag 11 unsupported
            clock.now += DEVICE_CONFIG_TIER1_GAP_SECONDS
            await run_tick(coordinator)
            assert coordinator.device_setting_unsupported("unit_1", "intensive_airflow") is True
            assert coordinator.device_setting_value("unit_1", "intensive_airflow") is None
            assert coordinator.device_setting_synced_at("unit_1", "intensive_airflow") is None
            assert coordinator.room_available("unit_1") is True

            # Step 2: tag 12 busy -> 30 s exponential backoff, capped at 300 s.
            clock.now += DEVICE_CONFIG_TIER1_GAP_SECONDS
            await run_tick(coordinator)
            assert coordinator.room_runtime("unit_1").read_failures == 0
            assert coordinator._device_config._busy_until[
                (2, "intensive_duration")
            ] == pytest.approx(clock.now + DEVICE_SETTING_BUSY_BACKOFF_INITIAL_SECONDS)
            # Trigger multiple busy failures to test 300 s cap.
            delay = 0.0
            for _ in range(5):
                delay = coordinator._device_config._record_busy(2, "intensive_duration")
            assert delay == DEVICE_SETTING_BUSY_BACKOFF_MAX_SECONDS

            # Step 3: tag 13 transient quarantined error -> does not penalize availability.
            clock.now += DEVICE_CONFIG_TIER1_GAP_SECONDS
            await run_tick(coordinator)
            assert coordinator.room_available("unit_1") is True
            assert coordinator.room_runtime("unit_1").read_failures == 0

        # Schedule error paths (unsupported, busy, transient) drop partial buffer cleanly.
        for err in (
            MeltemUnsupportedSettingError("0x02"),
            MeltemSettingBusyError("0x05"),
            MeltemConnectionError("lost link"),
        ):
            coordinator._device_config._partial_schedule["unit_1"] = [_point()]
            with patch.object(client, "read_schedule_slot", side_effect=err):
                res = await coordinator._device_config._async_trickle_schedule_slot(
                    _ROOM_1, clock.now
                )
            assert res is None
            assert "unit_1" not in coordinator._device_config._partial_schedule
        await coordinator.async_shutdown()

    async def test_room_eligibility_staged_tag_and_priority_dedup(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client, _store = _make_sync_coordinator(hass, _ROOM_1)
        skip_startup(coordinator)
        set_jobs_due(coordinator, clock.now + 99_999.0)

        # Quarantined room or room with read_failures > 0 is skipped.
        coordinator.room_runtime("unit_1").read_failures = 1
        assert coordinator._device_config.can_run_background_step(clock.now + 10.0) is False
        coordinator.room_runtime("unit_1").read_failures = 0

        with patch.object(client, "read_quarantined", return_value=True):
            assert coordinator._device_config.can_run_background_step(clock.now + 10.0) is False

        # Staged tag ID from interrupted write auto-enqueues into Tier-1 priority
        # and is cleared by ONE read so subsequent ticks do not re-poll it!
        client.staged_tag_ids[2] = 66  # interval_operating_airflow (Tier 2 normally)
        clock.now += DEVICE_CONFIG_TIER1_GAP_SECONDS
        await run_tick(coordinator)
        assert client.device_setting_read_calls[-1] == ("unit_1", 66)
        assert client.staged_tag_id(2) is None

        # Next tick moves on to another due tag instead of re-polling tag 66.
        clock.now += DEVICE_CONFIG_TIER1_GAP_SECONDS
        allow_next_read(coordinator)
        await run_tick(coordinator)
        assert client.device_setting_read_calls[-1] != ("unit_1", 66)
        assert client.device_setting_read_calls.count(("unit_1", 66)) == 1

        # Priority queue deduplicates queued items.
        target = _SyncTarget("unit_1", "intensive_airflow")
        assert coordinator._device_config._enqueue_target(target) is True
        assert coordinator._device_config._enqueue_target(target) is False
        await coordinator.async_shutdown()

    async def test_earliest_due_monotonic_not_masked_by_busy_priority_item(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, _client, _store = _make_sync_coordinator(hass, _ROOM_1, _ROOM_2)
        skip_startup(coordinator)
        set_jobs_due(coordinator, clock.now + 99_999.0)

        # Enqueue a priority item on unit_1 and put it under 30 s busy backoff.
        for spec in device_settings_for_profile(_ROOM_1.profile):
            coordinator._device_config._enqueue_target(_SyncTarget("unit_1", spec.key))
            coordinator._device_config._record_busy(_ROOM_1.slave, spec.key)

        # unit_2 has unblocked Tier-1 items due at clock.now + DEVICE_CONFIG_TIER1_GAP_SECONDS.
        earliest = coordinator._device_config._earliest_due_monotonic(clock.now)
        assert earliest is not None
        assert earliest == pytest.approx(clock.now + DEVICE_CONFIG_TIER1_GAP_SECONDS)
        await coordinator.async_shutdown()


class TestManualSyncAndProbes:
    async def test_manual_sync_paces_multi_room_and_handles_errors(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client, _store = _make_sync_coordinator(hass, _ROOM_1, _ROOM_2)
        sleeps: list[float] = []

        async def _fake_sleep(seconds: float) -> None:
            sleeps.append(seconds)

        with patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=_fake_sleep):
            summary = await coordinator.async_sync_device_settings(unit=None, include_schedule=True)

        assert summary["synced_rooms"] == ["unit_1", "unit_2"]
        assert summary["synced_schedules"] == 2
        assert summary["errors"] == {}
        assert MANUAL_SYNC_MULTI_ROOM_GAP_SECONDS in sleeps

        # Unknown room raises ServiceValidationError.
        with pytest.raises(ServiceValidationError):
            await coordinator.async_sync_device_settings(unit="unknown")

        # Single-room sync with mixed unsupported / busy / modbus / schedule errors.
        async def _mixed_read(room: RoomConfig, tag_id: int) -> int:
            if tag_id == 11:
                raise MeltemUnsupportedSettingError("0x02")
            if tag_id == 12:
                raise MeltemSettingBusyError("0x05")
            if tag_id == 13:
                raise MeltemModbusError("timeout")
            return int(client.device_setting_values[(room.key, tag_id)])

        with (
            patch.object(client, "read_device_setting", side_effect=_mixed_read),
            patch.object(client, "read_schedule_slot", side_effect=MeltemModbusError("sched err")),
            patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=_fake_sleep),
        ):
            err_summary = await coordinator.async_sync_device_settings(
                unit="unit_1", include_schedule=True
            )
        assert coordinator.device_setting_unsupported("unit_1", "intensive_airflow") is True
        err_map = err_summary["errors"]
        assert isinstance(err_map, Mapping)
        assert "unit_1:intensive_duration" in err_map
        assert "unit_1:keypad_low_airflow" in err_map
        assert "unit_1" in err_map
        await coordinator.async_shutdown()

    async def test_manual_sync_ignores_background_tick_race_and_persists_on_cancel(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client, store = _make_sync_coordinator(hass, _ROOM_1, _ROOM_2)
        skip_startup(coordinator)
        set_jobs_due(coordinator, clock.now + 99_999.0)
        client.schedule_slots["unit_1"] = [_point(0, 0, 8, 0, "medium")]
        client.schedule_slots["unit_2"] = [_point(0, 1, 9, 0, "high")]

        # 1) Even if background trickle runs during multi-room sync yield, sync still refreshes
        #    schedules without skipping them.
        ticked = False

        async def _trickle_during_sleep(_seconds: float) -> None:
            nonlocal ticked
            if not ticked:
                ticked = True
                clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS
                await coordinator._device_config.async_run_background_step(clock.now)

        with patch(
            "custom_components.meltem_ventilation.coordinator.async_sleep",
            new=_trickle_during_sleep,
        ):
            summary = await coordinator.async_sync_device_settings(unit=None, include_schedule=True)
        assert summary["synced_schedules"] == 2
        assert len(coordinator.room_schedule("unit_1")) == 1
        assert len(coordinator.room_schedule("unit_2")) == 1

        # 2) Cancelling mid-sync still schedules a debounced save and notifies already-updated rooms.
        raw_store = store._store
        assert isinstance(raw_store, MagicMock)
        raw_store.async_delay_save.reset_mock()
        notified: list[str] = []
        orig_notify = coordinator._notify_room_listeners

        def _track_notify(room_key: str) -> None:
            notified.append(room_key)
            orig_notify(room_key)

        async def _cancel_on_gap_sleep(seconds: float) -> None:
            if seconds == MANUAL_SYNC_MULTI_ROOM_GAP_SECONDS:
                raise asyncio.CancelledError

        with (
            patch.object(coordinator, "_notify_room_listeners", side_effect=_track_notify),
            patch(
                "custom_components.meltem_ventilation.coordinator.async_sleep",
                new=_cancel_on_gap_sleep,
            ),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_sync_device_settings(unit=None, include_schedule=False)

        assert "unit_1" in notified
        raw_store.async_delay_save.assert_called()
        # Store helper edge branches: clean store is a no-op; invalidate on empty/closed is safe.
        raw_store.async_delay_save.reset_mock()
        store._dirty = False
        store.schedule_save_if_dirty()
        raw_store.async_delay_save.assert_not_called()
        store.invalidate_schedule_sync("missing_room")
        store._rooms.pop("unit_1", None)
        store.set_schedule("unit_1", [], debounce=False)
        store.invalidate_schedule_sync("unit_1")
        assert "unit_1" not in store._rooms
        store.close()
        store.invalidate_schedule_sync("unit_2")
        await coordinator.async_shutdown()

    async def test_read_device_setting_now_and_probe_schedule_non_empty(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client, _store = _make_sync_coordinator(hass, _ROOM_1)
        client.device_setting_values[("unit_1", 11)] = 77

        val = await coordinator.async_read_device_setting_now("unit_1", "intensive_airflow")
        assert val == 77
        assert coordinator.device_setting_value("unit_1", "intensive_airflow") == 77

        with pytest.raises(ServiceValidationError):
            await coordinator.async_read_device_setting_now("unit_1", "two_sensor_voc_enabled")

        with (
            patch.object(
                client,
                "read_device_setting",
                side_effect=MeltemUnsupportedSettingError("0x02"),
            ),
            pytest.raises(MeltemUnsupportedSettingError),
        ):
            await coordinator.async_read_device_setting_now("unit_1", "intensive_duration")
        assert coordinator.device_setting_unsupported("unit_1", "intensive_duration") is True

        # Probe empty schedule -> caches [] and returns False.
        client.schedule_slots["unit_1"] = []
        assert await coordinator.async_probe_schedule_non_empty("unit_1") is False
        assert coordinator.room_schedule_synced_at("unit_1") is not None
        # Second call uses cached value without Modbus read.
        reads_before = len(client.schedule_slot_read_calls)
        assert await coordinator.async_probe_schedule_non_empty("unit_1") is False
        assert len(client.schedule_slot_read_calls) == reads_before

        # Fresh coordinator with non-empty schedule -> probes slot 0 and returns True.
        coordinator2, client2, _ = _make_sync_coordinator(hass, _ROOM_1)
        client2.schedule_slots["unit_1"] = [_point(0, 0, 8, 0, "medium")]
        assert await coordinator2.async_probe_schedule_non_empty("unit_1") is True
        assert client2.schedule_slot_read_calls == [("unit_1", 0)]
        await coordinator.async_shutdown()
        await coordinator2.async_shutdown()


class TestScheduleCrudAndBulkCopy:
    async def test_schedule_add_edit_delete_and_clear_with_auto_disarm(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client, _store = _make_sync_coordinator(hass, _ROOM_1)
        client.next_read_state = RoomState(
            supply_air_flow=30,
            extract_air_flow=30,
            operation_mode="manual",
            time_program_active=False,
        )
        with patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=AsyncMock()):
            # Add two points (unsynced cache reads device first, validates atomically, re-reads).
            added = await coordinator.async_add_schedule_points(
                "unit_1",
                [_point(0, 2, 14, 0, "high"), _point(0, 0, 8, 0, "medium")],
            )
            assert len(added) == 2
            assert added[0].day_of_week == 0 and added[0].slot == 0
            assert added[1].day_of_week == 2 and added[1].slot == 1

            # Atomic validation rejects duplicate before sending ANY ADD.
            adds_before = len(client.schedule_add_calls)
            with pytest.raises(ServiceValidationError):
                await coordinator.async_add_schedule_points(
                    "unit_1",
                    [_point(0, 3, 9, 0, "low"), _point(0, 0, 8, 0, "low")],
                )
            assert len(client.schedule_add_calls) == adds_before

            # Profile-incompatible mode rejected before sending ADD.
            with pytest.raises(ServiceValidationError):
                await coordinator.async_add_schedule_points(
                    "unit_1", [_point(0, 4, 9, 0, "automatic")]
                )

            # Edit slot 0 mode & timestamp.
            edited = await coordinator.async_edit_schedule_point(
                "unit_1",
                0,
                _point(0, 0, 9, 30, "low"),
                expected_timestamp=(0, 8, 0),
            )
            assert edited[0].hour == 9 and edited[0].minute == 30 and edited[0].mode == "low"

            # Edit invalid slot raises ServiceValidationError.
            with pytest.raises(ServiceValidationError):
                await coordinator.async_edit_schedule_point("unit_1", 9, _point(9, 1, 10, 0, "low"))

            # Delete non-last slot does NOT disarm time program.
            coordinator.data["unit_1"] = with_fresh_read_groups(
                RoomState(
                    supply_air_flow=30,
                    extract_air_flow=30,
                    operation_mode="manual",
                    time_program_active=True,
                ),
                "flow",
                "flow_control",
            )
            after_del1 = await coordinator.async_delete_schedule_point(
                "unit_1", 1, expected_timestamp=(2, 14, 0)
            )
            assert len(after_del1) == 1
            assert client.write_time_program_calls == []

            # Deleting final remaining switchpoint while active auto-disarms (41126 = 3)!
            after_del_last = await coordinator.async_delete_schedule_point("unit_1", 0)
            assert after_del_last == []
            assert client.write_time_program_calls == [("unit_1", False, False)]

            # Deleting non-existent slot raises ServiceValidationError.
            with pytest.raises(ServiceValidationError):
                await coordinator.async_delete_schedule_point("unit_1", 0)

            # Clear schedule auto-disarms when active and sends DELETEALL.
            await coordinator.async_add_schedule_points("unit_1", [_point(0, 1, 7, 0, "medium")])
            client.write_time_program_calls.clear()
            coordinator.data["unit_1"] = with_fresh_read_groups(
                RoomState(
                    supply_air_flow=30,
                    extract_air_flow=30,
                    operation_mode="manual",
                    time_program_active=True,
                ),
                "flow",
                "flow_control",
            )
            cleared = await coordinator.async_clear_schedule("unit_1")
            assert cleared == []
            assert client.write_time_program_calls == [("unit_1", False, False)]
            assert client.schedule_clear_calls == ["unit_1"]

            # Modbus write failure during CRUD translates to HomeAssistantError.
            await coordinator.async_add_schedule_points("unit_1", [_point(0, 1, 7, 0, "medium")])
            with (
                patch.object(
                    client, "delete_schedule_point", side_effect=MeltemModbusError("bus fail")
                ),
                pytest.raises(HomeAssistantError),
            ):
                await coordinator.async_delete_schedule_point("unit_1", 0)

            with (
                patch.object(client, "clear_schedule", side_effect=MeltemModbusError("bus fail")),
                pytest.raises(HomeAssistantError),
            ):
                await coordinator.async_clear_schedule("unit_1")

            with (
                patch.object(
                    client, "edit_schedule_point", side_effect=MeltemModbusError("bus fail")
                ),
                pytest.raises(HomeAssistantError),
            ):
                await coordinator.async_edit_schedule_point("unit_1", 0, _point(0, 1, 7, 0, "high"))

            with (
                patch.object(
                    client, "add_schedule_point", side_effect=MeltemModbusError("bus fail")
                ),
                pytest.raises(HomeAssistantError),
            ):
                await coordinator.async_add_schedule_points("unit_1", [_point(0, 2, 8, 0, "high")])

        await coordinator.async_shutdown()

    async def test_copy_device_settings_diff_skip_clamp_unsupported_and_abort(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client, store = _make_sync_coordinator(hass, _ROOM_2, _ROOM_S)
        # Source (ii_fc) has standby_sample_time=2 (below write_min=5!), intensive_airflow=75,
        # keypad_low_airflow=20 (already equal on target!), and temperature_program_airflow=30
        # (unsupported on s_plain).
        store.set_tag("unit_2", "standby_sample_time", 2, debounce=False)
        store.set_tag("unit_2", "intensive_airflow", 75, debounce=False)
        store.set_tag("unit_2", "keypad_low_airflow", 20, debounce=False)
        store.set_tag("unit_2", "temperature_program_airflow", 30, debounce=False)
        store.set_tag("unit_s", "keypad_low_airflow", 20, debounce=False)

        sleeps: list[float] = []

        async def _fake_sleep(seconds: float) -> None:
            sleeps.append(seconds)

        with patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=_fake_sleep):
            results = await coordinator.async_copy_device_settings(
                "unit_2",
                ["unit_s"],
                setting_keys=[
                    "standby_sample_time",
                    "intensive_airflow",
                    "keypad_low_airflow",
                    "temperature_program_airflow",
                ],
            )

        assert len(results) == 1
        res = results[0]
        assert res.room_key == "unit_s"
        assert res.copied == ("standby_sample_time", "intensive_airflow")
        assert res.skipped == ("keypad_low_airflow",)
        assert res.unsupported == ("temperature_program_airflow",)
        assert any("standby_sample_time: 2 -> 5" in item for item in res.clamped)
        # S_PROFILES step 10 rounds 75 -> 80 on write.
        assert any("intensive_airflow: 75 -> 80" in item for item in res.clamped)
        assert sleeps == [BULK_COPY_STEP_YIELD_SECONDS, BULK_COPY_STEP_YIELD_SECONDS]

        # Reject invalid target list (only self) and unknown setting key.
        with pytest.raises(ServiceValidationError):
            await coordinator.async_copy_device_settings("unit_2", ["unit_2"])
        with pytest.raises(ServiceValidationError):
            await coordinator.async_copy_device_settings(
                "unit_2", ["unit_s"], setting_keys=["unknown_tag"]
            )

        # Clean abort when coordinator is unloading.
        coordinator._unloading = True
        aborted = await coordinator.async_copy_device_settings(
            "unit_2", ["unit_s"], setting_keys=["intensive_airflow"]
        )
        assert aborted[0].aborted is True
        await coordinator.async_shutdown()

    async def test_copy_schedule_diff_skip_disarm_rearm_and_abort(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client, store = _make_sync_coordinator(hass, _ROOM_2, _ROOM_1)
        # Source (ii_fc) has 1 universal point + 1 automatic point (unsupported on ii_plain).
        client.schedule_slots["unit_2"] = [
            _point(0, 0, 8, 0, "medium"),
            _point(1, 0, 12, 0, "automatic"),
        ]
        client.schedule_slots["unit_1"] = [_point(0, 5, 10, 0, "high")]
        coordinator.data["unit_1"] = with_fresh_read_groups(
            RoomState(
                supply_air_flow=30,
                extract_air_flow=30,
                operation_mode="manual",
                time_program_active=True,
            ),
            "flow",
            "flow_control",
        )

        sleeps: list[float] = []

        async def _fake_sleep(seconds: float) -> None:
            sleeps.append(seconds)

        with patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=_fake_sleep):
            results = await coordinator.async_copy_schedule("unit_2", ["unit_1"])

        assert len(results) == 1
        res = results[0]
        assert res.room_key == "unit_1"
        assert res.copied_count == 1
        assert res.skipped is False
        assert res.rearmed is True
        assert len(res.warnings) == 1
        # Target was disarmed before DELETEALL and re-armed after all ADDs succeeded!
        assert client.write_time_program_calls == [
            ("unit_1", False, False),
            ("unit_1", True, False),
        ]
        assert client.schedule_clear_calls == ["unit_1"]
        assert BULK_COPY_STEP_YIELD_SECONDS in sleeps

        # Second copy sees equal normalized schedule -> skips with ZERO writes!
        client.write_time_program_calls.clear()
        client.schedule_clear_calls.clear()
        with patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=_fake_sleep):
            results2 = await coordinator.async_copy_schedule("unit_2", ["unit_1"])
        assert results2[0].skipped is True
        assert client.schedule_clear_calls == []
        assert client.write_time_program_calls == []

        # Clean abort mid-copy does NOT re-arm.
        client.schedule_slots["unit_1"] = []
        store.set_schedule("unit_1", [], debounce=False)
        coordinator._unloading = True
        aborted = await coordinator.async_copy_schedule("unit_2", ["unit_1"])
        assert aborted[0].aborted is True
        assert aborted[0].rearmed is False
        await coordinator.async_shutdown()

    async def test_diagnostics_and_clean_shutdown(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, _client, _store = _make_sync_coordinator(hass, _ROOM_1)
        coordinator._device_config.mark_tag_unsupported("unit_1", "keypad_low_airflow")
        all_diag = coordinator.device_config_diagnostics()
        single_diag = coordinator.device_config_diagnostics("unit_1")
        assert "unit_1" in all_diag
        assert single_diag["unsupported_tags"] == ["keypad_low_airflow"]
        assert not hasattr(coordinator._device_config, "_active_tasks")
        await coordinator.async_shutdown()

    async def test_copy_device_settings_orders_temp_window_voc_and_raises_on_source_error(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        room_voc_src = RoomConfig(key="voc_src", name="Src", profile="ii_fc_voc", slave=2)
        room_voc_dst = RoomConfig(key="voc_dst", name="Dst", profile="ii_fc_voc", slave=3)
        coordinator, client, store = _make_sync_coordinator(hass, room_voc_src, room_voc_dst)

        # Source has warmer temperature window 22..28 C and VOC threshold + enabled=True.
        store.set_tag("voc_src", "temperature_program_min_supply_temp", 22.0, debounce=False)
        store.set_tag("voc_src", "temperature_program_max_supply_temp", 28.0, debounce=False)
        store.set_tag("voc_src", "two_sensor_voc_threshold", 1200, debounce=False)
        store.set_tag("voc_src", "two_sensor_voc_enabled", True, debounce=False)

        # Target has uncached Tag 81=15.0 / Tag 82=20.0 on the device!
        client.device_setting_values[("voc_dst", 81)] = 15.0
        client.device_setting_values[("voc_dst", 82)] = 20.0

        with patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=AsyncMock()):
            results = await coordinator.async_copy_device_settings(
                "voc_src",
                ["voc_dst"],
                setting_keys=[
                    "temperature_program_min_supply_temp",
                    "temperature_program_max_supply_temp",
                    "two_sensor_voc_threshold",
                    "two_sensor_voc_enabled",
                ],
            )
        assert results[0].aborted is False
        assert set(results[0].copied) == {
            "temperature_program_min_supply_temp",
            "temperature_program_max_supply_temp",
            "two_sensor_voc_threshold",
            "two_sensor_voc_enabled",
        }
        written_tags = [tag_id for _r, tag_id, _v in client.device_setting_write_calls]
        # Tag 82 (max) MUST precede Tag 81 (min), and Tag 151 (voc_enabled) MUST precede Tag 152!
        assert written_tags.index(82) < written_tags.index(81)
        assert written_tags.index(151) < written_tags.index(152)

        # Offline / error source unit during _async_load_source_tag_values raises HomeAssistantError!
        store._rooms.pop("voc_src", None)
        with (
            patch.object(
                client, "read_device_setting", side_effect=MeltemModbusError("source offline")
            ),
            pytest.raises(HomeAssistantError),
        ):
            await coordinator.async_copy_device_settings(
                "voc_src", ["voc_dst"], setting_keys=["intensive_airflow"]
            )
        await coordinator.async_shutdown()

    async def test_schedule_mutation_safety_defaults_pre_disarm_rollback_and_cancel_resync(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client, store = _make_sync_coordinator(hass, _ROOM_1, _ROOM_2)
        skip_startup(coordinator)
        set_jobs_due(coordinator, clock.now + 99_999.0)

        with patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=AsyncMock()):
            # 1) Default expected_timestamp populated from cached slot when omitted.
            pt0 = _point(0, 1, 7, 30, "medium")
            client.schedule_slots["unit_1"] = [pt0]
            store.set_schedule("unit_1", [pt0], debounce=False)
            await coordinator.async_edit_schedule_point("unit_1", 0, _point(0, 1, 7, 30, "high"))
            assert client.schedule_edit_calls[-1][3] == (1, 7, 30)

            # 2) Pre-disarm validation rejects mismatched expected_timestamp BEFORE disarming!
            coordinator.data["unit_1"] = with_fresh_read_groups(
                RoomState(
                    supply_air_flow=30,
                    extract_air_flow=30,
                    operation_mode="manual",
                    time_program_active=True,
                ),
                "flow",
                "flow_control",
            )
            client.write_time_program_calls.clear()
            with pytest.raises(ServiceValidationError, match="timestamp mismatch"):
                await coordinator.async_delete_schedule_point(
                    "unit_1", 0, expected_timestamp=(5, 23, 0)
                )
            assert client.write_time_program_calls == []

            # 3) Preemptive disarm rollback: if last-slot delete fails and resync finds non-empty
            #    schedule, re-arm time_program without deadlocking on _schedule_locks!
            client.next_read_state = RoomState(
                supply_air_flow=30,
                extract_air_flow=30,
                operation_mode="manual",
                time_program_active=False,
            )
            with (
                patch.object(
                    client, "delete_schedule_point", side_effect=MeltemModbusError("delete err")
                ),
                pytest.raises(HomeAssistantError),
            ):
                await coordinator.async_delete_schedule_point("unit_1", 0)
            assert client.write_time_program_calls == [
                ("unit_1", False, False),
                ("unit_1", True, False),
            ]

            # 4) Default expected_timestamp on delete when omitted.
            client.schedule_delete_calls.clear()
            await coordinator.async_delete_schedule_point("unit_1", 0)
            assert client.schedule_delete_calls[-1][2] == (1, 7, 30)

            # 5) Edit failure resync yielding [] while time_program is active disarms time_program!
            pt1 = _point(0, 2, 10, 0, "low")
            store.set_schedule("unit_1", [pt1], debounce=False)
            client.schedule_slots["unit_1"] = []  # simulate DELETE succeeded, ADD failed
            coordinator.data["unit_1"] = with_fresh_read_groups(
                RoomState(
                    supply_air_flow=30,
                    extract_air_flow=30,
                    operation_mode="manual",
                    time_program_active=True,
                ),
                "flow",
                "flow_control",
            )
            client.write_time_program_calls.clear()
            with (
                patch.object(
                    client, "edit_schedule_point", side_effect=MeltemModbusError("add failed")
                ),
                pytest.raises(HomeAssistantError),
            ):
                await coordinator.async_edit_schedule_point(
                    "unit_1", 0, _point(0, 3, 11, 0, "high")
                )
            assert client.write_time_program_calls == [("unit_1", False, False)]
            assert coordinator.room_schedule("unit_1") == []

            # 6) CancelledError mid-mutation invalidates schedule_synced_at & enqueues resync across
            #    add, edit, delete, clear, and copy_schedule (plus clear_schedule failure in copy).
            client.schedule_slots["unit_1"] = [pt1]
            store.set_schedule("unit_1", [pt1], debounce=False)
            with (
                patch.object(client, "add_schedule_point", side_effect=asyncio.CancelledError),
                pytest.raises(asyncio.CancelledError),
            ):
                await coordinator.async_add_schedule_points("unit_1", [_point(0, 4, 8, 0, "high")])
            assert coordinator.room_schedule_synced_at("unit_1") is None

            store.set_schedule("unit_1", [pt1], debounce=False)
            with (
                patch.object(client, "edit_schedule_point", side_effect=asyncio.CancelledError),
                pytest.raises(asyncio.CancelledError),
            ):
                await coordinator.async_edit_schedule_point(
                    "unit_1", 0, _point(0, 2, 10, 0, "high")
                )
            assert coordinator.room_schedule_synced_at("unit_1") is None

            store.set_schedule("unit_1", [pt1], debounce=False)
            with (
                patch.object(client, "delete_schedule_point", side_effect=asyncio.CancelledError),
                pytest.raises(asyncio.CancelledError),
            ):
                await coordinator.async_delete_schedule_point("unit_1", 0)
            assert coordinator.room_schedule_synced_at("unit_1") is None

            store.set_schedule("unit_1", [pt1], debounce=False)
            with (
                patch.object(client, "clear_schedule", side_effect=asyncio.CancelledError),
                pytest.raises(asyncio.CancelledError),
            ):
                await coordinator.async_clear_schedule("unit_1")
            assert coordinator.room_schedule_synced_at("unit_1") is None

            # Copy schedule: CancelledError and clear_schedule failure both invalidate target cache.
            store.set_schedule("unit_2", [_point(0, 0, 8, 0, "medium")], debounce=False)
            store.set_schedule("unit_1", [pt1], debounce=False)
            with (
                patch.object(client, "clear_schedule", side_effect=asyncio.CancelledError),
                pytest.raises(asyncio.CancelledError),
            ):
                await coordinator.async_copy_schedule("unit_2", ["unit_1"])
            assert coordinator.room_schedule_synced_at("unit_1") is None

            store.set_schedule("unit_1", [pt1], debounce=False)
            with (
                patch.object(client, "clear_schedule", side_effect=MeltemModbusError("clear fail")),
                pytest.raises(HomeAssistantError),
            ):
                await coordinator.async_copy_schedule("unit_2", ["unit_1"])
            assert coordinator.room_schedule_synced_at("unit_1") is None

            # Copy schedule post-loop aborted guard: unloading on final sleep skips post-read/rearm.
            client.schedule_slots["unit_1"] = [pt1]
            store.set_schedule("unit_1", [pt1], debounce=False)
            coordinator.data["unit_1"] = with_fresh_read_groups(
                RoomState(
                    supply_air_flow=30,
                    extract_air_flow=30,
                    operation_mode="manual",
                    time_program_active=True,
                ),
                "flow",
                "flow_control",
            )
            sleep_idx = 0

            async def _abort_on_final_add_sleep(_seconds: float) -> None:
                nonlocal sleep_idx
                sleep_idx += 1
                # 1=after disarm, 2=after clear_schedule, 3=after sole add_schedule_point!
                if sleep_idx == 3:
                    coordinator._unloading = True

            client.schedule_slot_read_calls.clear()
            client.write_time_program_calls.clear()
            with patch(
                "custom_components.meltem_ventilation.coordinator.async_sleep",
                new=_abort_on_final_add_sleep,
            ):
                res = await coordinator.async_copy_schedule("unit_2", ["unit_1"])
            assert res[0].aborted is True
            assert res[0].rearmed is False
            assert client.schedule_slot_read_calls == []
            assert client.write_time_program_calls == [("unit_1", False, False)]
            coordinator._unloading = False

            # Copy schedule re-arm calls async_set_time_program(..., verify_non_empty=False) so
            # it never re-enters _schedule_locks even if schedule_synced_at were cleared!
            client.schedule_slots["unit_1"] = [pt1]
            store.set_schedule("unit_1", [pt1], debounce=False)
            coordinator._writes.time_program_overlay.clear("unit_1", notify=False)
            coordinator.data["unit_1"] = with_fresh_read_groups(
                RoomState(
                    supply_air_flow=30,
                    extract_air_flow=30,
                    operation_mode="manual",
                    time_program_active=True,
                ),
                "flow",
                "flow_control",
            )
            probe_spy = AsyncMock(return_value=True)
            with patch.object(coordinator._writes, "_probe_schedule_non_empty", new=probe_spy):
                res_rearm = await coordinator.async_copy_schedule("unit_2", ["unit_1"])
            assert res_rearm[0].rearmed is True
            probe_spy.assert_not_awaited()

        await coordinator.async_shutdown()

    async def test_edge_branches_across_sync_crud_fairness_and_bulk_copy(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client, store = _make_sync_coordinator(hass, _ROOM_1, _ROOM_2, _ROOM_S)
        skip_startup(coordinator)
        set_jobs_due(coordinator, clock.now + 99_999.0)

        # 1) Direct async_refresh_schedule delegation on coordinator.
        client.schedule_slots["unit_1"] = [_point(0, 0, 8, 0, "medium")]
        refreshed = await coordinator.async_refresh_schedule("unit_1")
        assert len(refreshed) == 1

        # 2) async_read_device_setting_now propagates generic Modbus error & records last_error.
        with (
            patch.object(client, "read_device_setting", side_effect=MeltemModbusError("io err")),
            pytest.raises(MeltemModbusError),
        ):
            await coordinator.async_read_device_setting_now("unit_1", "intensive_airflow")
        assert coordinator.device_config_diagnostics("unit_1")["last_error"] == "io err"

        # 3) async_probe_schedule_non_empty error path and double-checked lock path.
        with (
            patch.object(client, "read_schedule_slot", side_effect=MeltemModbusError("probe err")),
            pytest.raises(HomeAssistantError),
        ):
            await coordinator.async_probe_schedule_non_empty("unit_2")

        # 4) Schedule lock held blocks schedule target eligibility and earliest_due calculation.
        coordinator._device_config._enqueue_target(_SyncTarget("unit_2", None))
        async with coordinator._device_config._schedule_locks["unit_2"]:
            assert coordinator._device_config._earliest_due_monotonic(clock.now) is not None
            # When all rooms unavailable, earliest_due returns None and next_due_seconds unchanged.
            coordinator.data.clear()
            assert coordinator._device_config._earliest_due_monotonic(clock.now) is None
            assert coordinator._device_config.next_due_seconds(12.0, tick_seconds=0.25) == 12.0
            assert await coordinator._device_config.async_run_background_step(clock.now) is None

        # Restore healthy data.
        for room in (_ROOM_1, _ROOM_2, _ROOM_S):
            coordinator.data[room.key] = with_fresh_read_groups(
                RoomState(supply_air_flow=30, extract_air_flow=30, operation_mode="manual"),
                "flow",
                "flow_control",
            )

        # 5) Fairness preemption when optional gateway read fires simultaneously -> returns optional.
        coordinator.set_optional_gateway_read_enabled("uptime", "test_consumer", True)
        for _ in range(4):
            set_jobs_due(coordinator, clock.now + 100.0)
            for job in coordinator.poll_jobs:
                if job.key == "status":
                    job.next_due = clock.now
            allow_next_read(coordinator)
            await run_tick(coordinator)
            clock.now += 0.25
        clock.now += 65.0  # makes both fairness floor and optional uptime due!
        set_jobs_due(coordinator, clock.now + 100.0)
        for job in coordinator.poll_jobs:
            if job.key == "status":
                job.next_due = clock.now
        allow_next_read(coordinator)
        await run_tick(coordinator)
        assert client.uptime_calls >= 1
        coordinator.set_optional_gateway_read_enabled("uptime", "test_consumer", False)

        # 6) Manual sync skips target already drained concurrently and aborts when unloading.
        sync_target_called = 0

        async def _abort_on_second_sleep(seconds: float) -> None:
            nonlocal sync_target_called
            sync_target_called += 1
            if sync_target_called == 1:
                coordinator._unloading = True

        with patch(
            "custom_components.meltem_ventilation.coordinator.async_sleep",
            new=_abort_on_second_sleep,
        ):
            aborted_sync = await coordinator.async_sync_device_settings(
                unit=None, include_schedule=False
            )
        synced_tags = aborted_sync["synced_tags"]
        assert isinstance(synced_tags, int) and synced_tags >= 1
        coordinator._unloading = False

        # 7) Bulk copy settings: default setting_keys=None loads unsynced source tags on-demand,
        # handles unsupported source/target tags, bool equality, mid-loop abort, and write errors.
        store.set_tag("unit_2", "standby_close_flaps", True, debounce=False)
        store.set_tag("unit_s", "standby_close_flaps", True, debounce=False)
        coordinator._device_config.mark_tag_unsupported("unit_2", "intensive_duration")
        with (
            patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=AsyncMock()),
            patch.object(
                client,
                "write_device_setting",
                side_effect=MeltemUnsupportedSettingError("0x02 on target"),
            ),
        ):
            res_unsup = await coordinator.async_copy_device_settings(
                "unit_2",
                ["unit_s"],
                setting_keys=["standby_close_flaps", "intensive_airflow", "intensive_duration"],
            )
        assert "standby_close_flaps" in res_unsup[0].skipped
        assert "intensive_airflow" in res_unsup[0].unsupported

        # Generic write error during copy propagates HomeAssistantError.
        store.set_tag("unit_2", "intensive_airflow", 85, debounce=False)
        with (
            patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=AsyncMock()),
            patch.object(
                client, "write_device_setting", side_effect=MeltemModbusError("bus error")
            ),
            pytest.raises(HomeAssistantError),
        ):
            await coordinator.async_copy_device_settings(
                "unit_2", ["unit_1"], setting_keys=["intensive_airflow"]
            )

        # Mid-loop abort inside _async_copy_tags_to_target and _async_load_source_tag_values.
        async def _abort_during_copy_sleep(seconds: float) -> None:
            coordinator._unloading = True

        with patch(
            "custom_components.meltem_ventilation.coordinator.async_sleep",
            new=_abort_during_copy_sleep,
        ):
            res_mid_abort = await coordinator.async_copy_device_settings(
                "unit_2", ["unit_1", "unit_s"], setting_keys=None
            )
        assert res_mid_abort[0].aborted is True
        coordinator._unloading = False

        # 8) Bulk copy schedule error paths: clear_schedule error, add_schedule_point error,
        # abort after disarm, and abort mid-ADD.
        client.schedule_slots["unit_2"] = [
            _point(0, 0, 8, 0, "medium"),
            _point(1, 1, 9, 0, "high"),
        ]
        store.set_schedule("unit_2", client.schedule_slots["unit_2"], debounce=False)
        client.schedule_slots["unit_1"] = []
        store.set_schedule("unit_1", [], debounce=False)
        with (
            patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=AsyncMock()),
            patch.object(client, "clear_schedule", side_effect=MeltemModbusError("clear fail")),
            pytest.raises(HomeAssistantError),
        ):
            await coordinator.async_copy_schedule("unit_2", ["unit_1"])

        with (
            patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=AsyncMock()),
            patch.object(client, "add_schedule_point", side_effect=MeltemModbusError("add fail")),
            pytest.raises(HomeAssistantError),
        ):
            await coordinator.async_copy_schedule("unit_2", ["unit_1"])

        # Abort mid-ADD during copy_schedule.
        add_count = 0
        orig_add = client.add_schedule_point

        async def _abort_after_first_add(room: RoomConfig, point: ScheduleSwitchPoint) -> None:
            nonlocal add_count
            await orig_add(room, point)
            add_count += 1
            if add_count == 1:
                coordinator._unloading = True

        with (
            patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=AsyncMock()),
            patch.object(client, "add_schedule_point", side_effect=_abort_after_first_add),
        ):
            mid_sched = await coordinator.async_copy_schedule("unit_2", ["unit_1", "unit_s"])
        assert mid_sched[0].aborted is True
        coordinator._unloading = False

        # 9) Partial add_schedule_points failure triggers best-effort resync (even if resync fails).
        add_fail_count = 0

        async def _fail_second_add(room: RoomConfig, point: ScheduleSwitchPoint) -> None:
            nonlocal add_fail_count
            add_fail_count += 1
            if add_fail_count == 2:
                raise MeltemModbusError("second add fail")
            await orig_add(room, point)

        client.schedule_slots["unit_1"] = []
        store.set_schedule("unit_1", [], debounce=False)
        with (
            patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=AsyncMock()),
            patch.object(client, "add_schedule_point", side_effect=_fail_second_add),
            patch.object(client, "read_schedule_slot", side_effect=MeltemModbusError("read fail")),
            pytest.raises(HomeAssistantError),
        ):
            await coordinator.async_add_schedule_points(
                "unit_1",
                [_point(0, 0, 8, 0, "low"), _point(0, 1, 8, 0, "high")],
            )

        # 10) Post-delete fallback disarm when device became empty unexpectedly.
        client.schedule_slots["unit_1"] = [_point(0, 0, 8, 0, "low")]
        store.set_schedule(
            "unit_1",
            [_point(0, 0, 8, 0, "low"), _point(1, 1, 9, 0, "high")],
            debounce=False,
        )
        coordinator.data["unit_1"] = with_fresh_read_groups(
            RoomState(
                supply_air_flow=30,
                extract_air_flow=30,
                operation_mode="manual",
                time_program_active=True,
            ),
            "flow",
            "flow_control",
        )
        client.next_read_state = RoomState(
            supply_air_flow=30,
            extract_air_flow=30,
            operation_mode="manual",
            time_program_active=False,
        )
        client.write_time_program_calls.clear()
        with patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=AsyncMock()):
            after = await coordinator.async_delete_schedule_point("unit_1", 0)
        assert after == []
        assert client.write_time_program_calls == [("unit_1", False, False)]
        await coordinator.async_shutdown()

    async def test_device_config_edge_branches_locking_diagnostics_and_aborts(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client, store = _make_sync_coordinator(hass, _ROOM_1, _ROOM_2)
        skip_startup(coordinator)
        dc = coordinator._device_config

        # 1) async_record_written_tag tolerates unknown room keys without failing.
        await dc.async_record_written_tag("missing_room", "intensive_airflow", 70)
        assert store.tag_value("missing_room", "intensive_airflow") == 70

        # 2) async_probe_schedule_non_empty re-checks synced store after acquiring _schedule_locks.
        store.invalidate_schedule_sync("unit_1")
        async with dc._schedule_locks["unit_1"]:
            probe_task = asyncio.create_task(dc.async_probe_schedule_non_empty("unit_1"))
            await asyncio.sleep(0)
            store.set_schedule("unit_1", [_point(0, 0, 8, 0, "low")], debounce=False)
        assert await probe_task is True

        # 3) _enqueue_staged_tags ignores unknown/incompatible tag IDs, and _enqueue_target rejects unsupported.
        client.staged_tag_ids[_ROOM_1.slave] = 9999  # unknown tag ID
        dc._enqueue_staged_tags()
        client.staged_tag_ids[_ROOM_1.slave] = 151  # VOC tag unsupported on ii_plain
        dc._enqueue_staged_tags()
        dc.mark_tag_unsupported("unit_1", "keypad_low_airflow")
        assert dc._enqueue_target(_SyncTarget("unit_1", "keypad_low_airflow")) is False

        # 4) _room_eligible_for_trickle & _target_eligible edge guards.
        assert dc._room_eligible_for_trickle("missing_room") is False
        assert dc._target_eligible(_SyncTarget("unit_1", "keypad_low_airflow"), clock.now) is False
        async with dc._schedule_locks["unit_1"]:
            assert dc._target_eligible(_SyncTarget("unit_1", None), clock.now) is False

        # 5) should_preempt_for_fairness returns False before starvation floor elapses.
        dc._starvation_since = clock.now
        dc._consecutive_regular_jobs = 10
        assert dc.should_preempt_for_fairness(clock.now + 1.0, tick_seconds=2.0) is False

        # 6) _select_due_diagnostic_target skips future-due and busy-backed-off targets.
        dc._unit_software_build_date_due[(_ROOM_1.slave, None)] = clock.now + 60.0
        dc._diagnostic_available_sensors_due["unit_1"] = clock.now + 60.0
        dc._record_busy(_ROOM_2.slave, _DIAG_BUILD_DATE_KEY)
        dc._record_busy(_ROOM_2.slave, _DIAG_TAG33_KEY)
        assert dc._select_due_diagnostic_target(clock.now) is None

        # 7) _collect_sync_targets skips unsupported tags and multi-room sync aborts right after sleep.
        targets = dc._collect_sync_targets([_ROOM_1], include_schedule=False)
        assert all(t.key != "keypad_low_airflow" for t in targets)

        async def _abort_on_multi_sleep(_seconds: float) -> None:
            coordinator._unloading = True

        with patch(
            "custom_components.meltem_ventilation.coordinator.async_sleep",
            new=_abort_on_multi_sleep,
        ):
            sync_res = await coordinator.async_sync_device_settings(None, include_schedule=False)
        assert sync_res["synced_tags"] == 1
        coordinator._unloading = False

        # 8) Reading a completely full 28-slot schedule completes without breaking early.
        full_schedule = [_point(i, i % 7, i % 24, 0, "low") for i in range(SCHEDULE_MAX_SLOTS)]
        client.schedule_slots["unit_1"] = full_schedule
        with patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=AsyncMock()):
            read_full = await coordinator.async_refresh_schedule("unit_1")
        assert len(read_full) == SCHEDULE_MAX_SLOTS

        # 9) Copy device settings: abort at outer target loop, skip unsupported source tag, abort mid-target loop.
        dc.mark_tag_unsupported("unit_2", "keypad_low_airflow")
        store.set_tag("unit_2", "intensive_airflow", 70, debounce=False)
        store.set_tag("unit_2", "keypad_medium_airflow", 50, debounce=False)
        coordinator._unloading = True
        outer_abort = await coordinator.async_copy_device_settings(
            "unit_2", ["unit_1"], setting_keys=["keypad_low_airflow", "intensive_airflow"]
        )
        assert outer_abort[0].aborted is True
        coordinator._unloading = False

        orig_set_device = coordinator.async_set_device_setting
        writes_seen = 0

        async def _abort_after_first_write(room_key: str, key: str, value: Any) -> Any:
            nonlocal writes_seen
            res = await orig_set_device(room_key, key, value)
            writes_seen += 1
            if writes_seen == 1:
                coordinator._unloading = True
            return res

        with (
            patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=AsyncMock()),
            patch.object(
                coordinator, "async_set_device_setting", side_effect=_abort_after_first_write
            ),
        ):
            mid_key_abort = await coordinator.async_copy_device_settings(
                "unit_2",
                ["unit_1"],
                setting_keys=["keypad_low_airflow", "intensive_airflow", "keypad_medium_airflow"],
            )
        assert mid_key_abort[0].aborted is True
        coordinator._unloading = False

        # 10) Copy schedule: when all source points are incompatible with target, disarms without rearming.
        client.schedule_slots["unit_2"] = [_point(0, 0, 12, 0, "automatic")]
        store.set_schedule("unit_2", client.schedule_slots["unit_2"], debounce=False)
        client.schedule_slots["unit_1"] = [_point(0, 1, 8, 0, "low")]
        store.set_schedule("unit_1", client.schedule_slots["unit_1"], debounce=False)
        coordinator.data["unit_1"] = with_fresh_read_groups(
            RoomState(
                supply_air_flow=30,
                extract_air_flow=30,
                operation_mode="manual",
                time_program_active=True,
            ),
            "flow",
            "flow_control",
        )
        client.write_time_program_calls.clear()
        with patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=AsyncMock()):
            empty_copy = await coordinator.async_copy_schedule("unit_2", ["unit_1"])
        assert empty_copy[0].copied_count == 0
        assert empty_copy[0].rearmed is False
        assert client.write_time_program_calls == [("unit_1", False, False)]

        # 11) _initial_due_monotonic falls back to now_mono when stored timestamp is invalid.
        assert (
            _initial_due_monotonic(
                "not-a-timestamp",
                now_mono=500.0,
                now_utc=dt_util.utcnow(),
                stagger=5.0,
            )
            == 500.0
        )
        await coordinator.async_shutdown()
