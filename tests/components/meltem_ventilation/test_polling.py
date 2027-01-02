"""Unit tests for poll job planning, intervals, and ``PollScheduler``."""

from __future__ import annotations

import logging
import math
from dataclasses import replace
from datetime import UTC, datetime
from types import MappingProxyType
from typing import cast

import pytest

from custom_components.meltem_ventilation.const import (
    FLOW_REFRESH_SECONDS,
    OPERATING_HOURS_REFRESH_SECONDS,
    READ_GROUP_ENTITY_KEYS,
    STATUS_REFRESH_SECONDS,
    TRANSPORT_READ_RECOVERY_SECONDS,
)
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    RefreshPlan,
    RoomConfig,
    RoomState,
)
from custom_components.meltem_ventilation.polling import (
    AIRFLOW_REFRESH_PLAN,
    CONTROL_SETTINGS_REFRESH_PLAN,
    IDLE_TICK_SECONDS,
    JOB_GROUPS,
    READ_GROUP_INTERVAL_SECONDS,
    SILENT_ROOM_POLL_SECONDS,
    STARTUP_UNREAD_RETRY_SECONDS,
    STARTUP_UNREAD_RETRY_WINDOW_SECONDS,
    TRANSPORT_BACKOFF_AFTER_FAILURES,
    TRANSPORT_BACKOFF_MAX_SECONDS,
    TRANSPORT_BACKOFF_START_SECONDS,
    UNREAD_GROUP_RETRY_SECONDS,
    JobGroup,
    PollJob,
    PollScheduler,
    backoff_seconds,
    build_jobs,
    effective_flow_cycle_seconds,
    effective_flow_overdue_floor_seconds,
    effective_read_group_stale_after_seconds,
    effective_room_silent_after_seconds,
    effective_warmup_window_seconds,
    next_tick_seconds,
    room_needs_job,
    select_due_job,
)

_NOW = datetime(2026, 11, 2, 12, 0, tzinfo=UTC)
_ROOM_1 = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
_ROOM_2 = RoomConfig(key="unit_2", name="Unit 2", profile="ii_fc", slave=3)


class _Clock:
    def __init__(self, now: float = 100.0) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now


class TestJobGroupsAndIntervals:
    def test_job_groups_cover_all_read_groups_without_duplicates(self) -> None:
        job_keys = [group.key for group in JOB_GROUPS]
        assert len(job_keys) == len(set(job_keys))

        read_groups = [
            group_key
            for job_group in JOB_GROUPS
            for group_key in job_group.refresh_plan.read_groups()
        ]
        assert len(read_groups) == len(set(read_groups))
        assert set(read_groups) == set(READ_GROUP_ENTITY_KEYS)
        assert set(READ_GROUP_INTERVAL_SECONDS) == set(READ_GROUP_ENTITY_KEYS)
        assert isinstance(READ_GROUP_INTERVAL_SECONDS, MappingProxyType)
        with pytest.raises(TypeError):
            cast(dict[str, int], READ_GROUP_INTERVAL_SECONDS)["flow"] = 999

    def test_job_group_entity_keys_and_room_needs_job(self) -> None:
        empty_group = JobGroup("empty", 60, RefreshPlan.only())
        assert empty_group.entity_keys == frozenset()
        assert not room_needs_job(_ROOM_1, empty_group)

        flow_group = next(group for group in JOB_GROUPS if group.key == "flow")
        expected_flow_entities = (
            READ_GROUP_ENTITY_KEYS["flow"]
            | READ_GROUP_ENTITY_KEYS["flow_control"]
            | READ_GROUP_ENTITY_KEYS["intensive"]
        )
        assert flow_group.entity_keys == expected_flow_entities
        assert room_needs_job(_ROOM_1, flow_group)
        assert not room_needs_job(
            replace(_ROOM_1, supported_entity_keys=frozenset({"error_status"})),
            flow_group,
        )


class TestPollJob:
    def test_never_read_checks_primary_groups_ignoring_optional_diagnostics(self) -> None:
        hours_job = PollJob(
            key="hours",
            room_key=_ROOM_1.key,
            refresh_plan=RefreshPlan.only(refresh_operating_hours=True),
            interval_seconds=OPERATING_HOURS_REFRESH_SECONDS,
            next_due=0.0,
        )
        ok_health = ReadHealth(last_attempt=_NOW, last_successful_read=_NOW)
        refused_health = ReadHealth(
            last_attempt=_NOW,
            consecutive_failures=1,
            last_error="illegal address",
            last_error_timed_out=False,
        )

        # Missing room state or unread primary group counts as never read.
        assert hours_job.never_read(_ROOM_1, {}) is True
        assert hours_job.never_read(_ROOM_1, {_ROOM_1.key: RoomState()}) is True
        assert (
            hours_job.never_read(
                _ROOM_1,
                {_ROOM_1.key: RoomState().with_read_health("hours", refused_health)},
            )
            is True
        )

        # Once the primary group succeeded, an unread/refused optional diagnostic does not trigger retries.
        state = (
            RoomState()
            .with_read_health("hours", ok_health)
            .with_read_health("fan_hours", refused_health)
        )
        assert hours_job.never_read(_ROOM_1, {_ROOM_1.key: state}) is False

        # A room with no supported groups in this job is never considered unread.
        unsupported_room = replace(_ROOM_1, supported_entity_keys=frozenset({"error_status"}))
        assert hours_job.never_read(unsupported_room, {}) is False

    def test_never_read_handles_optional_diagnostic_only_jobs(self) -> None:
        rf_job = PollJob(
            key="rf",
            room_key=_ROOM_1.key,
            refresh_plan=RefreshPlan.only(refresh_rf_diagnostics=True),
            interval_seconds=STATUS_REFRESH_SECONDS,
            next_due=0.0,
        )
        rf_groups = rf_job.refresh_plan.read_groups()
        refused = ReadHealth(
            last_attempt=_NOW,
            consecutive_failures=1,
            last_error="illegal address",
            last_error_timed_out=False,
        )
        timed_out = ReadHealth(
            last_attempt=_NOW,
            consecutive_failures=1,
            last_error="timeout",
            last_error_timed_out=True,
        )
        ok = ReadHealth(last_attempt=_NOW, last_successful_read=_NOW)

        # Unattempted optional groups count as never read.
        assert rf_job.never_read(_ROOM_1, {}) is True

        # Refused optional groups (non-timeout exception) do not trigger unread retries.
        all_refused = RoomState().with_read_health_updates(dict.fromkeys(rf_groups, refused))
        assert rf_job.never_read(_ROOM_1, {_ROOM_1.key: all_refused}) is False

        # A timed-out optional group still counts as never read.
        one_timed_out = all_refused.with_read_health("rf_signal", timed_out)
        assert rf_job.never_read(_ROOM_1, {_ROOM_1.key: one_timed_out}) is True

        # Once all succeeded, never_read is False.
        all_ok = RoomState().with_read_health_updates(dict.fromkeys(rf_groups, ok))
        assert rf_job.never_read(_ROOM_1, {_ROOM_1.key: all_ok}) is False

    def test_interval_adjusts_for_unread_and_silent_states(self) -> None:
        flow_job = PollJob("flow", "unit_1", AIRFLOW_REFRESH_PLAN, FLOW_REFRESH_SECONDS, 0.0)
        hours_job = PollJob(
            "hours",
            "unit_1",
            RefreshPlan.only(refresh_operating_hours=True),
            OPERATING_HOURS_REFRESH_SECONDS,
            0.0,
        )

        # Normal cadence.
        assert flow_job.interval(elapsed_since_start=0.0) == FLOW_REFRESH_SECONDS
        assert hours_job.interval(elapsed_since_start=0.0) == OPERATING_HOURS_REFRESH_SECONDS

        # Unread hourly jobs retry quickly during the initial startup window, then grow with uptime.
        assert (
            hours_job.interval(elapsed_since_start=-5.0, never_read=True)
            == STARTUP_UNREAD_RETRY_SECONDS
        )
        assert (
            hours_job.interval(elapsed_since_start=10.0, never_read=True)
            == STARTUP_UNREAD_RETRY_SECONDS
        )
        assert (
            hours_job.interval(
                elapsed_since_start=STARTUP_UNREAD_RETRY_WINDOW_SECONDS - 0.1, never_read=True
            )
            == STARTUP_UNREAD_RETRY_SECONDS
        )
        assert hours_job.interval(
            elapsed_since_start=STARTUP_UNREAD_RETRY_WINDOW_SECONDS, never_read=True
        ) == max(UNREAD_GROUP_RETRY_SECONDS, STARTUP_UNREAD_RETRY_WINDOW_SECONDS)
        assert hours_job.interval(elapsed_since_start=240.0, never_read=True) == 240.0
        assert hours_job.interval(elapsed_since_start=5000.0, never_read=True) == (
            OPERATING_HOURS_REFRESH_SECONDS
        )

        # Silent rooms bypass fast startup retries and stay stretched to SILENT_ROOM_POLL_SECONDS.
        assert (
            hours_job.interval(elapsed_since_start=10.0, never_read=True, room_silent=True)
            == SILENT_ROOM_POLL_SECONDS
        )

        # Fast jobs stay at their own interval when unread, and stretch when silent.
        assert flow_job.interval(elapsed_since_start=10.0, never_read=True) == FLOW_REFRESH_SECONDS
        assert flow_job.interval(elapsed_since_start=150.0, never_read=True) == FLOW_REFRESH_SECONDS
        assert flow_job.interval(elapsed_since_start=10.0, room_silent=True) == (
            SILENT_ROOM_POLL_SECONDS
        )
        assert (
            flow_job.interval(elapsed_since_start=10.0, never_read=True, room_silent=True)
            == SILENT_ROOM_POLL_SECONDS
        )
        assert (
            hours_job.interval(elapsed_since_start=150.0, never_read=True, room_silent=True)
            == 150.0
        )
        assert (
            hours_job.interval(elapsed_since_start=150.0, never_read=False, room_silent=True)
            == OPERATING_HOURS_REFRESH_SECONDS
        )


class TestJobHelpers:
    def test_build_jobs_staggers_rooms_and_skips_unused_groups(self) -> None:
        assert build_jobs([], now=10.0) == []

        flow_only_1 = replace(_ROOM_1, supported_entity_keys=frozenset({"supply_air_flow"}))
        flow_only_2 = replace(_ROOM_2, supported_entity_keys=frozenset({"supply_air_flow"}))
        status_only = RoomConfig(
            key="unit_3",
            name="Unit 3",
            profile="ii_plain",
            slave=4,
            supported_entity_keys=frozenset({"error_status"}),
        )

        jobs = build_jobs([flow_only_1, flow_only_2, status_only], now=100.0)

        assert [(job.key, job.room_key, job.next_due) for job in jobs] == [
            ("flow", "unit_1", 100.0),
            ("flow", "unit_2", 100.0 + FLOW_REFRESH_SECONDS / 2),
            ("status", "unit_3", 100.0),
        ]

    def test_select_due_job_picks_earliest_and_breaks_ties_in_order(self) -> None:
        first = PollJob("flow", "unit_1", AIRFLOW_REFRESH_PLAN, 10, 50.0)
        second = PollJob("status", "unit_1", RefreshPlan.only(refresh_status=True), 60, 50.0)
        future = PollJob(
            "hours", "unit_1", RefreshPlan.only(refresh_operating_hours=True), 3600, 60.0
        )

        assert select_due_job([first, second, future], now=49.9) is None
        assert select_due_job([first, second, future], now=50.0) is first
        second.next_due = 40.0
        assert select_due_job([first, second, future], now=50.0) is second

    def test_next_tick_seconds_covers_empty_startup_overdue_and_future(self) -> None:
        assert next_tick_seconds([], startup_pending=False, tick_seconds=0.5, now=100.0) == (
            IDLE_TICK_SECONDS
        )
        assert next_tick_seconds([], startup_pending=True, tick_seconds=0.5, now=100.0) == (
            IDLE_TICK_SECONDS
        )

        jobs = [PollJob("flow", "unit_1", AIRFLOW_REFRESH_PLAN, 10, 125.0)]
        assert next_tick_seconds(jobs, startup_pending=True, tick_seconds=0.5, now=100.0) == 0.5
        assert next_tick_seconds(jobs, startup_pending=False, tick_seconds=0.5, now=100.0) == 25.0
        assert next_tick_seconds(jobs, startup_pending=False, tick_seconds=0.5, now=130.0) == 0.5

    @pytest.mark.parametrize(
        ("failures", "expected"),
        [
            (-1, None),
            (0, None),
            (TRANSPORT_BACKOFF_AFTER_FAILURES - 1, None),
            (TRANSPORT_BACKOFF_AFTER_FAILURES, TRANSPORT_BACKOFF_START_SECONDS),
            (TRANSPORT_BACKOFF_AFTER_FAILURES + 1, 10.0),
            (TRANSPORT_BACKOFF_AFTER_FAILURES + 2, 20.0),
            (TRANSPORT_BACKOFF_AFTER_FAILURES + 3, 40.0),
            (TRANSPORT_BACKOFF_AFTER_FAILURES + 4, TRANSPORT_BACKOFF_MAX_SECONDS),
            (10_000, TRANSPORT_BACKOFF_MAX_SECONDS),
        ],
    )
    def test_backoff_seconds_doubles_and_caps_without_overflow(
        self, failures: int, expected: float | None
    ) -> None:
        assert backoff_seconds(failures) == expected


class TestPollScheduler:
    @pytest.mark.parametrize(
        ("rate", "expected_tick"),
        [
            (4.0, 0.25),
            (0.2, 5.0),
            (0.0, 10.0),
            (-2.0, 10.0),
            (math.nan, 10.0),
            (math.inf, 10.0),
            (-math.inf, 10.0),
        ],
    )
    def test_rate_clamping_and_update_request_rate(self, rate: float, expected_tick: float) -> None:
        scheduler = PollScheduler([_ROOM_1], max_requests_per_second=rate, now_fn=_Clock())
        assert scheduler.tick_seconds == pytest.approx(expected_tick)

        assert scheduler.update_request_rate(2.0) is True
        assert scheduler.tick_seconds == 0.5

        scheduler.backoff_seconds = TRANSPORT_BACKOFF_START_SECONDS
        assert scheduler.update_request_rate(rate) is False
        assert scheduler.tick_seconds == pytest.approx(expected_tick)

    def test_read_spacing_remaining_is_never_negative(self) -> None:
        clock = _Clock(100.0)
        scheduler = PollScheduler([_ROOM_1], max_requests_per_second=2.0, now_fn=clock)

        assert scheduler.read_spacing_remaining() == 0.0

        scheduler.mark_read_started()
        assert scheduler.last_read_started == 100.0
        assert scheduler.read_spacing_remaining() == 0.5
        assert scheduler.read_spacing_remaining(100.2) == pytest.approx(0.3)
        assert scheduler.read_spacing_remaining(100.5) == 0.0
        assert scheduler.read_spacing_remaining(125.0) == 0.0

        scheduler.mark_read_started(110.0)
        assert scheduler.last_read_started == 110.0

    def test_select_job_interleaves_startup_and_overdue_jobs_strictly(self) -> None:
        clock = _Clock(100.0)
        room_1 = replace(
            _ROOM_1, supported_entity_keys=frozenset({"supply_air_flow", "error_status"})
        )
        room_2 = replace(
            _ROOM_2, supported_entity_keys=frozenset({"supply_air_flow", "error_status"})
        )
        scheduler = PollScheduler([room_1, room_2], max_requests_per_second=2.0, now_fn=clock)

        # First startup job runs immediately.
        job_1, startup_1 = scheduler.select_job(clock.now, has_data=False)
        assert job_1 is not None and startup_1 is True
        assert (job_1.key, job_1.room_key) == ("flow", "unit_1")
        scheduler.start_job(job_1, clock.now)

        # Inside request-rate spacing, no job is selected.
        assert scheduler.select_job(clock.now + 0.1, has_data=True) == (None, False)

        # Advance past flow_1's due time: overdue already-read job gets the next turn.
        clock.now += 11.0
        job_2, startup_2 = scheduler.select_job(clock.now, has_data=True)
        assert job_2 is job_1 and startup_2 is False
        scheduler.start_job(job_2, clock.now)

        # Next turn returns to startup even while another already-read job is due.
        job_1.next_due = clock.now
        clock.now += 1.0
        job_3, startup_3 = scheduler.select_job(clock.now, has_data=True)
        assert job_3 is not None and startup_3 is True
        assert (job_3.key, job_3.room_key) == ("flow", "unit_2")
        scheduler.start_job(job_3, clock.now)

        # When no already-read job is due, remaining startup jobs drain consecutively.
        job_1.next_due = clock.now + 100.0
        clock.now += 1.0
        job_4, startup_4 = scheduler.select_job(clock.now, has_data=True)
        assert job_4 is not None and startup_4 is True
        assert (job_4.key, job_4.room_key) == ("status", "unit_1")
        scheduler.start_job(job_4, clock.now)

        clock.now += 1.0
        job_5, startup_5 = scheduler.select_job(clock.now, has_data=True)
        assert job_5 is not None and startup_5 is True
        assert (job_5.key, job_5.room_key) == ("status", "unit_2")
        assert scheduler.startup_jobs == []

    def test_select_job_skips_startup_when_data_already_exists(self) -> None:
        clock = _Clock(100.0)
        scheduler = PollScheduler([_ROOM_1], max_requests_per_second=2.0, now_fn=clock)
        for job in scheduler.jobs:
            job.next_due = clock.now + 50.0

        assert scheduler.select_job(clock.now, has_data=True) == (None, False)
        assert scheduler.startup_jobs is None

    def test_start_and_finish_job_handle_quarantine_unread_and_recovery(self) -> None:
        clock = _Clock(100.0)
        scheduler = PollScheduler([_ROOM_1, _ROOM_2], max_requests_per_second=2.0, now_fn=clock)
        flow_1 = next(j for j in scheduler.jobs if j.room_key == "unit_1" and j.key == "flow")
        hours_1 = next(j for j in scheduler.jobs if j.room_key == "unit_1" and j.key == "hours")
        flow_2 = next(j for j in scheduler.jobs if j.room_key == "unit_2" and j.key == "flow")

        # start_job advances next_due and returns the previous read-start stamp.
        prev = scheduler.start_job(hours_1, clock.now)
        assert prev is None
        assert scheduler.last_read_started == 100.0
        assert hours_1.next_due == 100.0 + OPERATING_HOURS_REFRESH_SECONDS

        # Quarantined unattempted slow job retries after recovery_delay (clamping negative delays).
        clock.now = 101.0
        scheduler.finish_job(
            hours_1,
            attempted=False,
            quarantined=True,
            startup=False,
            never_read=True,
            was_silent=False,
            room_silent=False,
        )
        assert hours_1.next_due == 101.0 + TRANSPORT_READ_RECOVERY_SECONDS

        scheduler.finish_job(
            hours_1,
            attempted=False,
            quarantined=True,
            startup=False,
            never_read=True,
            was_silent=False,
            room_silent=False,
            completed_at=102.0,
            recovery_delay=-3.0,
        )
        assert hours_1.next_due == 102.0

        # Unread job reschedules from completed_at using elapsed_since_start.
        clock.now = 250.0
        scheduler.finish_job(
            hours_1,
            attempted=True,
            quarantined=False,
            startup=False,
            never_read=True,
            was_silent=False,
            room_silent=False,
        )
        assert hours_1.next_due == 250.0 + 150.0

        # Silent recovery clamps stretched jobs of the recovered room only.
        flow_1.next_due = 310.0
        flow_2.next_due = 310.0
        hours_1.next_due = 260.0  # Already sooner than 250 + 3600; stays untouched.
        scheduler.finish_job(
            flow_1,
            attempted=True,
            quarantined=False,
            startup=False,
            never_read=False,
            was_silent=True,
            room_silent=False,
            completed_at=250.0,
        )
        assert flow_1.next_due == 250.0 + FLOW_REFRESH_SECONDS
        assert hours_1.next_due == 260.0
        assert flow_2.next_due == 310.0

        # Calling restore_room_cadence again when nothing is stretched returns False.
        assert scheduler.restore_room_cadence("unit_1") is False
        assert scheduler.restore_room_cadence("unit_2") is True
        assert flow_2.next_due == 250.0 + FLOW_REFRESH_SECONDS

    def test_reschedule_readback_job_moves_only_later_matching_jobs(self) -> None:
        clock = _Clock(100.0)
        scheduler = PollScheduler([_ROOM_1, _ROOM_2], max_requests_per_second=2.0, now_fn=clock)
        settings_1 = next(
            j for j in scheduler.jobs if j.room_key == "unit_1" and j.key == "control_settings"
        )
        settings_2 = next(
            j for j in scheduler.jobs if j.room_key == "unit_2" and j.key == "control_settings"
        )
        settings_1.next_due = 500.0
        settings_2.next_due = 500.0

        assert scheduler.reschedule_readback_job("unit_1", CONTROL_SETTINGS_REFRESH_PLAN) is True
        assert settings_1.next_due == 100.0 + TRANSPORT_READ_RECOVERY_SECONDS
        assert settings_2.next_due == 500.0

        # Already due sooner: no-op.
        assert (
            scheduler.reschedule_readback_job("unit_1", CONTROL_SETTINGS_REFRESH_PLAN, 10.0)
            is False
        )
        assert settings_1.next_due == 100.0 + TRANSPORT_READ_RECOVERY_SECONDS

        # Negative delay is clamped to 0.0 (due immediately).
        assert (
            scheduler.reschedule_readback_job("unit_1", CONTROL_SETTINGS_REFRESH_PLAN, -5.0) is True
        )
        assert settings_1.next_due == 100.0

    def test_next_tick_delay_handles_backoff_and_optional_reads(self) -> None:
        clock = _Clock(100.0)
        scheduler = PollScheduler([_ROOM_1], max_requests_per_second=2.0, now_fn=clock)
        for job in scheduler.jobs:
            job.next_due = 130.0

        assert scheduler.next_tick_delay() == 30.0
        assert scheduler.next_tick_delay(lambda seconds, tick: min(seconds, max(tick, 4.0))) == 4.0

        scheduler.backoff_seconds = TRANSPORT_BACKOFF_START_SECONDS
        assert scheduler.next_tick_delay() is None
        assert scheduler.next_tick_delay(lambda seconds, tick: 1.0) is None

    def test_transport_failure_and_success_state_machine(
        self, caplog: pytest.LogCaptureFixture
    ) -> None:
        scheduler = PollScheduler([_ROOM_1], max_requests_per_second=2.0, now_fn=_Clock())
        logger = "custom_components.meltem_ventilation.polling"

        with caplog.at_level(logging.DEBUG, logger=logger):
            assert scheduler.on_transport_success() is False
            for _ in range(TRANSPORT_BACKOFF_AFTER_FAILURES - 1):
                assert scheduler.on_transport_failure() is None
            assert scheduler.backoff_seconds is None

            assert scheduler.on_transport_failure() == TRANSPORT_BACKOFF_START_SECONDS
            assert scheduler.on_transport_failure() == 10.0
            assert scheduler.on_transport_failure() == 20.0
            assert scheduler.on_transport_failure() == 40.0
            assert scheduler.on_transport_failure() == TRANSPORT_BACKOFF_MAX_SECONDS
            # Staying at the cap does not signal a new delay or log again.
            assert scheduler.on_transport_failure() is None
            assert scheduler.backoff_seconds == TRANSPORT_BACKOFF_MAX_SECONDS

            assert scheduler.on_transport_success() is True
            assert scheduler.consecutive_transport_failures == 0
            assert scheduler.backoff_seconds is None
            assert scheduler.on_transport_success() is False

        messages = [record.message for record in caplog.records]
        assert len(messages) == 6
        assert "Backing off" in messages[0]
        assert all("Increasing" in msg for msg in messages[1:5])
        assert "reachable again" in messages[5]

    def test_enable_job_returns_false_when_room_does_not_need_group(self) -> None:
        restricted = replace(_ROOM_1, supported_entity_keys=frozenset({"supply_air_flow"}))
        scheduler = PollScheduler([restricted], max_requests_per_second=2.0, now_fn=_Clock())
        control_group = next(group for group in JOB_GROUPS if group.key == "control_settings")

        assert scheduler.enable_job(restricted, control_group, due_now=True) is False
        assert all(job.key != "control_settings" for job in scheduler.jobs)


class TestDynamicScalingThresholds:
    def test_small_gateways_preserve_single_unit_floors(self) -> None:
        for units in (0, 1, 4, 6):
            assert effective_flow_cycle_seconds(units, 4.0) == FLOW_REFRESH_SECONDS
            assert (
                effective_read_group_stale_after_seconds(
                    "flow", unit_count=units, max_requests_per_second=4.0
                )
                == 30.0
            )
            assert (
                effective_read_group_stale_after_seconds(
                    "temperature", unit_count=units, max_requests_per_second=4.0
                )
                == 180.0
            )
            assert (
                effective_read_group_stale_after_seconds(
                    "hours", unit_count=units, max_requests_per_second=4.0
                )
                == 10_800.0
            )
            assert (
                effective_warmup_window_seconds(units, 4.0) == STARTUP_UNREAD_RETRY_WINDOW_SECONDS
            )
            assert effective_room_silent_after_seconds(units, 4.0) == 120.0
            assert effective_flow_overdue_floor_seconds(units, 4.0) == 2.0

    def test_large_gateways_at_low_rates_scale_smoothly(self) -> None:
        # 16 units at 2.0 req/s: 24 s cycle -> 72 s flow stale, 160 s warmup, 16 s overdue floor.
        assert effective_flow_cycle_seconds(16, 2.0) == pytest.approx(24.0)
        assert effective_read_group_stale_after_seconds(
            "flow", unit_count=16, max_requests_per_second=2.0
        ) == pytest.approx(72.0)
        assert effective_read_group_stale_after_seconds(
            "temperature", unit_count=16, max_requests_per_second=2.0
        ) == pytest.approx(192.0)
        assert effective_warmup_window_seconds(16, 2.0) == pytest.approx(160.0)
        assert effective_room_silent_after_seconds(16, 2.0) == pytest.approx(144.0)
        assert effective_flow_overdue_floor_seconds(16, 2.0) == pytest.approx(16.0)

        # 16 units at 1.0 req/s: 48 s cycle -> 144 s flow stale, 320 s warmup, 288 s silence.
        assert effective_flow_cycle_seconds(16, 1.0) == pytest.approx(48.0)
        assert effective_read_group_stale_after_seconds(
            "flow", unit_count=16, max_requests_per_second=1.0
        ) == pytest.approx(144.0)
        assert effective_warmup_window_seconds(16, 1.0) == pytest.approx(320.0)
        assert effective_room_silent_after_seconds(16, 1.0) == pytest.approx(288.0)
        assert effective_flow_overdue_floor_seconds(16, 1.0) == pytest.approx(40.0)

    def test_scheduler_recomputes_dynamic_bounds_on_rate_or_room_changes(self) -> None:
        clock = _Clock(100.0)
        rooms = [
            RoomConfig(key=f"unit_{idx}", name=f"Unit {idx}", profile="ii_fc", slave=idx + 1)
            for idx in range(1, 16)
        ]
        scheduler = PollScheduler(rooms, max_requests_per_second=1.0, now_fn=clock)
        assert scheduler.unit_count == 15
        assert scheduler.max_requests_per_second == 1.0
        assert scheduler.stale_after_seconds("flow") == pytest.approx(135.0)
        assert scheduler.stale_after_overrides()["flow"] == pytest.approx(135.0)
        assert scheduler.warmup_window_seconds == pytest.approx(300.0)
        assert scheduler.room_silent_after_seconds() == pytest.approx(270.0)
        assert scheduler.flow_overdue_floor_seconds() == pytest.approx(37.0)

        # Rate increase tightens dynamic thresholds immediately.
        assert scheduler.update_request_rate(4.0) is True
        assert scheduler.max_requests_per_second == 4.0
        assert scheduler.stale_after_seconds("flow") == pytest.approx(33.75)
        assert scheduler.warmup_window_seconds == pytest.approx(120.0)

        # Removing rooms shrinks the unit count and recomputes cached overrides.
        for idx in range(10, 16):
            assert scheduler.remove_room_jobs(f"unit_{idx}") is True
        assert scheduler.remove_room_jobs("unit_99") is False
        assert scheduler.unit_count == 9
        assert scheduler.stale_after_seconds("flow") == pytest.approx(30.0)

        # has_due_flow_job checks both startup_jobs and scheduled due jobs.
        for job in scheduler.jobs:
            job.next_due = clock.now + 100.0
        assert scheduler.has_due_flow_job(clock.now) is False
        scheduler.startup_jobs = [job for job in scheduler.jobs if job.key == "flow"][:1]
        assert scheduler.has_due_flow_job(clock.now) is True
        scheduler.startup_jobs = []
        next(job for job in scheduler.jobs if job.key == "flow").next_due = clock.now
        assert scheduler.has_due_flow_job(clock.now) is True
