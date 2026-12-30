"""Tests for coordinator resilience, availability, scheduling, and discovery."""

from __future__ import annotations

import logging
from types import SimpleNamespace
from typing import Final
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from custom_components.meltem_ventilation.const import (
    DEFAULT_SCAN_SLAVE_END,
    DEFAULT_SCAN_SLAVE_START,
    EMPTY_GATEWAY_LIVENESS_SECONDS,
)
from custom_components.meltem_ventilation.coordinator import (
    ROOM_SILENT_AFTER_SECONDS,
    ROOM_UNAVAILABLE_AFTER_FAILURES,
)
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    RefreshPlan,
    RoomConfig,
    RoomState,
    UnitProbeResult,
)
from custom_components.meltem_ventilation.polling import (
    AIRFLOW_REFRESH_PLAN,
    SILENT_ROOM_POLL_SECONDS,
    TRANSPORT_BACKOFF_AFTER_FAILURES,
    TRANSPORT_BACKOFF_MAX_SECONDS,
    TRANSPORT_BACKOFF_START_SECONDS,
    PollJob,
    select_due_job,
)

from ._coordinator_test_helpers import (
    ROOM_1,
    ROOM_2,
    build_coordinator,
    due_job,
    read_ok,
    set_jobs_due,
    start_backoff,
)
from .common import (
    allow_next_read,
    make_read_result,
    record_transport_failure,
    record_transport_success,
    run_job,
    run_tick,
    skip_startup,
    transport_failure_count,
    with_fresh_read_groups,
)

pytestmark = pytest.mark.usefixtures("skip_settle_delays")

_COORDINATOR_LOGGER: Final = "custom_components.meltem_ventilation.coordinator"
_POLLING_LOGGER: Final = "custom_components.meltem_ventilation.polling"
_BROKEN_ROOM: Final = RoomConfig(key="broken", name="Broken", profile="ii_plain", slave=2)


class TestCoordinatorResilience:
    def test_gateway_backoff_messages_are_debug_only(
        self,
        hass: HomeAssistant,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        coordinator, _ = build_coordinator(hass, ROOM_1)

        with caplog.at_level(logging.DEBUG, logger=_POLLING_LOGGER):
            for _ in range(TRANSPORT_BACKOFF_AFTER_FAILURES - 1):
                record_transport_failure(coordinator)
            assert not caplog.records

            record_transport_failure(coordinator)
            assert len(caplog.records) == 1
            assert caplog.records[0].levelno == logging.DEBUG
            assert "Backing off" in caplog.records[0].message
            assert f"{TRANSPORT_BACKOFF_START_SECONDS:.0f} s" in caplog.records[0].message

            record_transport_failure(coordinator)
            assert all(record.levelno == logging.DEBUG for record in caplog.records)
            assert len(caplog.records) == 2
            assert "Increasing" in caplog.records[1].message
            assert f"{TRANSPORT_BACKOFF_START_SECONDS * 2:.0f} s" in caplog.records[1].message

            record_transport_success(coordinator)
            record_transport_success(coordinator)
            assert all(record.levelno == logging.DEBUG for record in caplog.records)
            assert len(caplog.records) == 3
            assert "reachable again" in caplog.records[2].message

    async def test_room_unavailability_and_recovery_are_logged_once(
        self,
        hass: HomeAssistant,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)
        client.fail_rooms.add(ROOM_1.key)
        states = {ROOM_1.key: RoomState(target_level=30)}
        job = due_job("flow", ROOM_1.key)

        with caplog.at_level(logging.DEBUG, logger=_COORDINATOR_LOGGER):
            for _ in range(ROOM_UNAVAILABLE_AFTER_FAILURES - 1):
                states = await run_job(coordinator, states, job)
            assert not [r for r in caplog.records if r.levelno >= logging.INFO]

            states = await run_job(coordinator, states, job)
            info_records = [r for r in caplog.records if r.levelno == logging.INFO]
            warn_records = [r for r in caplog.records if r.levelno >= logging.WARNING]
            debug_records = [r for r in caplog.records if r.levelno == logging.DEBUG]
            assert len(info_records) == 1
            assert ROOM_1.key in info_records[0].message
            assert "unavailable" in info_records[0].message
            assert str(ROOM_UNAVAILABLE_AFTER_FAILURES) in info_records[0].message
            assert not warn_records
            assert any(job.key in r.message and ROOM_1.key in r.message for r in debug_records)

            states = await run_job(coordinator, states, job)
            assert len([r for r in caplog.records if r.levelno == logging.INFO]) == 1
            assert not [r for r in caplog.records if r.levelno >= logging.WARNING]

            client.fail_rooms.clear()
            states = await run_job(coordinator, states, job)
            states = await run_job(coordinator, states, job)

            info_records = [r for r in caplog.records if r.levelno == logging.INFO]
            assert len(info_records) == 2
            assert ROOM_1.key in info_records[1].message
            assert "reachable" in info_records[1].message
            assert not [r for r in caplog.records if r.levelno >= logging.WARNING]
            assert coordinator.room_runtime(ROOM_1.key).read_failures == 0

    async def test_silent_room_unavailability_and_recovery_are_logged_once(
        self,
        hass: HomeAssistant,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)
        states = {ROOM_1.key: RoomState(target_level=30)}
        coordinator.data = states
        client.silent_seconds_by_slave[ROOM_1.slave] = ROOM_SILENT_AFTER_SECONDS + 1
        job = due_job("flow", ROOM_1.key)

        with caplog.at_level(logging.INFO, logger=_COORDINATOR_LOGGER):
            # Optional reads swallow their errors, so a silent unit's job still
            # succeeds; that must not count as a recovery.
            states = await run_job(coordinator, states, job)
            states = await run_job(coordinator, states, job)
            assert len(caplog.records) == 1
            assert caplog.records[0].levelno == logging.INFO
            assert ROOM_1.key in caplog.records[0].message
            assert "unavailable" in caplog.records[0].message
            assert f"{ROOM_SILENT_AFTER_SECONDS:.0f} seconds" in caplog.records[0].message
            assert not coordinator.room_available(ROOM_1.key)

            client.silent_seconds_by_slave[ROOM_1.slave] = 0
            states = await run_job(coordinator, states, job)
            states = await run_job(coordinator, states, job)
            assert len(caplog.records) == 2
            assert caplog.records[1].levelno == logging.INFO
            assert ROOM_1.key in caplog.records[1].message
            assert "reachable" in caplog.records[1].message
            assert coordinator.room_available(ROOM_1.key)

    async def test_rf_comm_loss_marks_room_unavailable_logs_once_throttles_and_recovers(
        self,
        hass: HomeAssistant,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)
        now = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=now, last_successful_read=now)
        base = RoomState(
            target_level=30,
            rf_last_seen_age_seconds=12,
            rf_comm_status=False,
        ).with_read_health("rf_last_seen", fresh)
        coordinator.data = {ROOM_1.key: base}
        client.next_read_state = base
        job = due_job("status", ROOM_1.key)

        assert coordinator.room_available(ROOM_1.key)
        assert coordinator.data_health_stale(ROOM_1.key) is False
        assert coordinator._room_silent(ROOM_1.key) is False

        with caplog.at_level(logging.INFO, logger=_COORDINATOR_LOGGER):
            # 10+ minutes without RF frames flags Data health early while room stays available.
            stale_rf = RoomState(
                target_level=30,
                rf_last_seen_age_seconds=630,
                rf_comm_status=False,
            ).with_read_health("rf_last_seen", fresh)
            client.next_read_state = stale_rf
            states = await run_job(coordinator, {ROOM_1.key: base}, job)
            coordinator.data = states
            assert coordinator.room_available(ROOM_1.key) is True
            assert coordinator.data_health_stale(ROOM_1.key) is True
            assert coordinator._room_silent(ROOM_1.key) is False
            assert not caplog.records

            # 30 minutes (40101 = 1) marks the unit unavailable, logs once, and throttles polling.
            lost_rf = RoomState(
                target_level=30,
                rf_last_seen_age_seconds=1809,
                rf_comm_status=True,
            ).with_read_health("rf_last_seen", fresh)
            client.next_read_state = lost_rf
            states = await run_job(coordinator, states, job)
            coordinator.data = states
            states = await run_job(coordinator, states, job)
            coordinator.data = states
            assert coordinator.room_available(ROOM_1.key) is False
            assert coordinator.room_connectivity(ROOM_1.key) is False
            assert coordinator._room_silent(ROOM_1.key) is True
            assert len(caplog.records) == 1
            assert ROOM_1.key in caplog.records[0].message
            assert "unavailable" in caplog.records[0].message
            assert "RF communication lost" in caplog.records[0].message

            # First frame after power-on clears 40101 and restores availability and cadence.
            recovered_rf = RoomState(
                target_level=30,
                rf_last_seen_age_seconds=5,
                rf_comm_status=False,
            ).with_read_health("rf_last_seen", fresh)
            client.next_read_state = recovered_rf
            states = await run_job(coordinator, states, job)
            coordinator.data = states
            states = await run_job(coordinator, states, job)
            coordinator.data = states
            assert coordinator.room_available(ROOM_1.key) is True
            assert coordinator.room_connectivity(ROOM_1.key) is True
            assert coordinator.data_health_stale(ROOM_1.key) is False
            assert coordinator._room_silent(ROOM_1.key) is False
            assert len(caplog.records) == 2
            assert ROOM_1.key in caplog.records[1].message
            assert "reachable" in caplog.records[1].message

    def test_availability_queries_do_not_log(
        self,
        hass: HomeAssistant,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)
        coordinator.data = {ROOM_1.key: RoomState(target_level=30)}
        client.silent_seconds_by_slave[ROOM_1.slave] = ROOM_SILENT_AFTER_SECONDS + 1

        with caplog.at_level(logging.DEBUG, logger=_COORDINATOR_LOGGER):
            assert not coordinator.room_available(ROOM_1.key)
            client.silent_seconds_by_slave[ROOM_1.slave] = 0
            assert coordinator.room_available(ROOM_1.key)
            coordinator.room_runtime(ROOM_1.key).read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
            assert not coordinator.room_available(ROOM_1.key)

        assert not caplog.records

    def test_polling_backs_off_after_repeated_transport_failures(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_coordinator(hass, ROOM_1)

        start_backoff(coordinator)
        assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS
        assert coordinator.next_poll_delay == TRANSPORT_BACKOFF_START_SECONDS

        record_transport_failure(coordinator)
        assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS * 2
        assert coordinator.next_poll_delay == TRANSPORT_BACKOFF_START_SECONDS * 2

        # Large failure streak also guards against 2**exponent float overflow.
        for _ in range(1100):
            record_transport_failure(coordinator)

        assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_MAX_SECONDS
        assert coordinator.next_poll_delay == TRANSPORT_BACKOFF_MAX_SECONDS

        record_transport_success(coordinator)
        assert coordinator.backoff_seconds is None
        assert coordinator.next_poll_delay < TRANSPORT_BACKOFF_START_SECONDS

    def test_request_rate_change_does_not_cancel_active_backoff(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)
        start_backoff(coordinator)

        coordinator.update_request_rate(1.0)

        assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS
        assert coordinator.next_poll_delay == TRANSPORT_BACKOFF_START_SECONDS
        assert client.max_requests_per_second == 1.0

    def test_request_rate_change_retunes_the_next_wake_up_when_not_backed_off(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)
        skip_startup(coordinator)
        set_jobs_due(coordinator, 0.0)
        assert coordinator.next_poll_delay == 0.5

        coordinator.update_request_rate(4.0)

        assert client.max_requests_per_second == 4.0
        assert coordinator.next_poll_delay == 0.25

    async def test_idle_tick_when_no_jobs_are_configured(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_coordinator(hass, rooms_list=[], allow_optional_reads=True)

        assert await run_tick(coordinator) == {}
        assert client.node_count_calls == 1
        assert coordinator.next_poll_delay == pytest.approx(EMPTY_GATEWAY_LIVENESS_SECONDS, abs=0.1)

    def test_room_becomes_unavailable_after_repeated_read_failures(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_coordinator(hass, ROOM_1)
        coordinator.data = {ROOM_1.key: RoomState(target_level=30)}
        assert coordinator.room_available(ROOM_1.key)

        coordinator.room_runtime(ROOM_1.key).read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES - 1
        assert coordinator.room_available(ROOM_1.key)

        coordinator.room_runtime(ROOM_1.key).read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
        assert not coordinator.room_available(ROOM_1.key)

    def test_room_without_any_data_is_unavailable(self, hass: HomeAssistant) -> None:
        coordinator, _ = build_coordinator(hass, ROOM_1)
        coordinator.data = {ROOM_1.key: RoomState()}

        assert not coordinator.room_available(ROOM_1.key)

    def test_room_is_unavailable_before_the_first_poll(self, hass: HomeAssistant) -> None:
        coordinator, _ = build_coordinator(hass, ROOM_1)

        assert coordinator.data is None
        assert not coordinator.room_available(ROOM_1.key)

    def test_state_room_count_ignores_empty_room_states(self, hass: HomeAssistant) -> None:
        coordinator, _ = build_coordinator(
            hass,
            RoomConfig(key="empty", name="Empty", profile="ii_plain", slave=2),
            RoomConfig(key="live", name="Live", profile="ii_plain", slave=3),
        )
        coordinator.data = {
            "empty": RoomState(),
            "live": RoomState(target_level=30),
        }

        assert coordinator.state_room_count == 1

    def test_silent_unit_becomes_unavailable_despite_cached_values(
        self,
        hass: HomeAssistant,
    ) -> None:
        """Optional reads swallow errors, so cached values alone prove nothing."""
        coordinator, client = build_coordinator(hass, ROOM_1)
        coordinator.data = {ROOM_1.key: RoomState(target_level=30)}

        client.silent_seconds_by_slave[ROOM_1.slave] = ROOM_SILENT_AFTER_SECONDS
        assert coordinator.room_available(ROOM_1.key)

        client.silent_seconds_by_slave[ROOM_1.slave] = ROOM_SILENT_AFTER_SECONDS + 1
        assert not coordinator.room_available(ROOM_1.key)

    async def test_failed_job_marks_only_the_affected_room(self, hass: HomeAssistant) -> None:
        coordinator, _ = build_coordinator(hass, _BROKEN_ROOM, ROOM_2)
        previous = {
            _BROKEN_ROOM.key: RoomState(target_level=10),
            ROOM_2.key: RoomState(target_level=20),
        }
        job = due_job("flow", _BROKEN_ROOM.key)

        for _ in range(ROOM_UNAVAILABLE_AFTER_FAILURES):
            previous = await run_job(coordinator, previous, job)

        coordinator.data = previous
        assert previous[_BROKEN_ROOM.key].target_level == 10
        assert previous[ROOM_2.key] == RoomState(target_level=20)
        assert coordinator.room_runtime(_BROKEN_ROOM.key).read_failures == (
            ROOM_UNAVAILABLE_AFTER_FAILURES
        )
        assert coordinator.room_runtime(ROOM_2.key).read_failures == 0
        assert not coordinator.room_available(_BROKEN_ROOM.key)
        assert coordinator.room_available(ROOM_2.key)

    async def test_each_unit_keeps_its_last_error_while_others_succeed(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, _ = build_coordinator(hass, _BROKEN_ROOM, ROOM_2)
        states: dict[str, RoomState] = {}
        before = dt_util.utcnow()

        states = await run_job(coordinator, states, due_job("flow", _BROKEN_ROOM.key))
        assert coordinator.last_job_error is not None
        after_failure = dt_util.utcnow()

        states = await run_job(coordinator, states, due_job("flow", ROOM_2.key))

        # The job error only reflects the latest job, the per-unit error stays.
        assert coordinator.last_job_error is None
        assert set(coordinator.last_room_errors) == {_BROKEN_ROOM.key}
        error = coordinator.last_room_errors[_BROKEN_ROOM.key]
        assert error.message == "boom"
        assert before <= error.at <= after_failure

    async def test_failing_jobs_trigger_the_polling_backoff(
        self,
        hass: HomeAssistant,
    ) -> None:
        """_async_execute_job swallows the error, so success must not be assumed."""
        coordinator, _ = build_coordinator(hass, _BROKEN_ROOM)
        coordinator.data = {_BROKEN_ROOM.key: RoomState(target_level=30)}
        normal_interval = coordinator.next_poll_delay

        for _ in range(TRANSPORT_BACKOFF_AFTER_FAILURES):
            set_jobs_due(coordinator, 0.0)
            # Lift the request-rate cap so every call runs a job.
            allow_next_read(coordinator)
            await run_tick(coordinator)

        assert transport_failure_count(coordinator) == TRANSPORT_BACKOFF_AFTER_FAILURES
        assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS
        assert coordinator.next_poll_delay != normal_interval
        assert coordinator.next_poll_delay == TRANSPORT_BACKOFF_START_SECONDS

    async def test_successful_job_restores_the_normal_rate(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_coordinator(hass, ROOM_1)
        coordinator.data = {ROOM_1.key: RoomState(target_level=30)}
        start_backoff(coordinator)

        set_jobs_due(coordinator, 0.0)
        await run_tick(coordinator)

        assert transport_failure_count(coordinator) == 0
        assert coordinator.backoff_seconds is None
        assert coordinator.next_poll_delay < TRANSPORT_BACKOFF_START_SECONDS


class TestSilentUnitScheduling:
    async def test_silent_units_are_polled_less_often(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)
        now: float = clock.now
        flow_job = next(job for job in coordinator.poll_jobs if job.key == "flow")
        hours_job = next(job for job in coordinator.poll_jobs if job.key == "hours")
        coordinator.data = {
            ROOM_1.key: with_fresh_read_groups(
                RoomState(target_level=30), "flow", "flow_control", "hours", "fan_hours"
            )
        }
        skip_startup(coordinator)

        set_jobs_due(coordinator, now + 9999.0)
        flow_job.next_due = now
        await run_tick(coordinator)
        assert flow_job.next_due == pytest.approx(now + flow_job.interval_seconds)

        client.silent_seconds_by_slave[ROOM_1.slave] = ROOM_SILENT_AFTER_SECONDS + 1
        flow_job.next_due = now
        allow_next_read(coordinator)
        await run_tick(coordinator)
        assert flow_job.next_due == pytest.approx(now + SILENT_ROOM_POLL_SECONDS)

        # Already slower than the silent cadence, so silence must not shorten it.
        hours_job.next_due = now
        allow_next_read(coordinator)
        await run_tick(coordinator)
        assert hours_job.next_due == pytest.approx(now + hours_job.interval_seconds)

    async def test_units_that_never_answered_count_as_silent(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)
        client.fail_rooms.add(ROOM_1.key)
        flow_job = next(job for job in coordinator.poll_jobs if job.key == "flow")
        coordinator.data = {ROOM_1.key: RoomState(target_level=30)}
        skip_startup(coordinator)

        clock.now += ROOM_SILENT_AFTER_SECONDS
        set_jobs_due(coordinator, clock.now + 9999.0)
        flow_job.next_due = clock.now
        await run_tick(coordinator)
        assert flow_job.next_due == pytest.approx(clock.now + flow_job.interval_seconds)

        clock.now += 1.0
        set_jobs_due(coordinator, clock.now + 9999.0)
        flow_job.next_due = clock.now
        allow_next_read(coordinator)
        await run_tick(coordinator)
        assert flow_job.next_due == pytest.approx(clock.now + SILENT_ROOM_POLL_SECONDS)


class TestCoordinatorDiscoveryAndJobs:
    async def test_async_discover_gateway_units_uses_client(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)

        discovered = await coordinator.async_discover_gateway_units()

        assert discovered == [2, 3, 4]
        assert client.discover_calls == [(DEFAULT_SCAN_SLAVE_START, DEFAULT_SCAN_SLAVE_END)]

    async def test_async_probe_slave_details_uses_client(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)

        details = await coordinator.async_probe_slave_details(4)

        assert details == UnitProbeResult("plain", "ID 4", product_id=4)
        assert client.probe_calls == [4]

    def test_build_jobs_only_includes_relevant_groups(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_coordinator(
            hass,
            RoomConfig(
                key="temps_only",
                name="Temps Only",
                profile="ii_plain",
                slave=2,
                supported_entity_keys=frozenset({"supply_air_temperature"}),
            ),
            RoomConfig(
                key="flow_only",
                name="Flow Only",
                profile="ii_plain",
                slave=3,
                supported_entity_keys=frozenset({"extract_air_flow", "supply_air_flow"}),
            ),
        )

        jobs = {(job.room_key, job.key) for job in coordinator.poll_jobs}

        assert jobs == {("temps_only", "temperature"), ("flow_only", "flow")}

    def test_select_due_job_returns_earliest_due(self) -> None:
        jobs = [
            PollJob("status", "unit_1", RefreshPlan.only(refresh_status=True), 60, 15.0),
            PollJob("temperature", "unit_1", RefreshPlan.only(refresh_temperatures=True), 60, 8.0),
            PollJob("flow", "unit_1", AIRFLOW_REFRESH_PLAN, 10, 5.0),
        ]

        assert select_due_job(jobs, 4.0) is None

        selected = select_due_job(jobs, 10.0)
        assert selected is not None
        assert selected.key == "flow"

    async def test_read_one_job_keeps_previous_state_on_failure(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_coordinator(hass, _BROKEN_ROOM)
        previous = {_BROKEN_ROOM.key: RoomState(target_level=30)}
        job = due_job("flow", _BROKEN_ROOM.key)

        state_map = await run_job(coordinator, previous, job)

        assert state_map[_BROKEN_ROOM.key].target_level == 30
        flow_health = state_map[_BROKEN_ROOM.key].read_health_for("flow")
        assert flow_health.consecutive_failures == 1
        assert flow_health.last_error == "boom"

    async def test_partial_read_group_failure_is_counted_per_group(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_2)
        diagnostics = await CumulativeDiagnostics.async_create(hass, "read-issue")
        coordinator.cumulative_diagnostics = diagnostics
        plan = RefreshPlan.only(refresh_status=True, refresh_temperatures=True)
        groups = plan.read_groups()
        assert len(groups) > 1
        attempted_at = dt_util.utcnow()
        state = RoomState(
            group_read_health=tuple(
                (
                    group,
                    ReadHealth(last_attempt=attempted_at, last_error="register refused")
                    if index == 0
                    else read_ok(attempted_at),
                )
                for index, group in enumerate(groups)
            )
        )
        read_result = make_read_result(state, groups[1:], failed={groups[0]: "register refused"})
        job = PollJob("mixed", ROOM_2.key, plan, 60, 0.0)

        try:
            with patch.object(client, "read_room", new=AsyncMock(return_value=read_result)):
                await run_job(coordinator, {}, job)

            assert coordinator.last_job_error is None
            assert coordinator.room_runtime(ROOM_2.key).read_failures == 0
            assert diagnostics.diagnostics()["read_failures"] == {ROOM_2.key: {groups[0]: 1}}
        finally:
            await coordinator.async_shutdown()
