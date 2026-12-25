"""Tests for coordinator resilience, availability, scheduling, and discovery."""

from __future__ import annotations

import logging
from datetime import timedelta
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from custom_components.meltem_ventilation.coordinator import (
    ROOM_SILENT_AFTER_SECONDS,
    ROOM_UNAVAILABLE_AFTER_FAILURES,
)
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    RefreshPlan,
    RoomConfig,
    RoomRead,
    RoomState,
    UnitProbeResult,
)
from custom_components.meltem_ventilation.polling import (
    SILENT_ROOM_POLL_SECONDS,
    TRANSPORT_BACKOFF_AFTER_FAILURES,
    TRANSPORT_BACKOFF_MAX_SECONDS,
    TRANSPORT_BACKOFF_START_SECONDS,
    PollJob,
    select_due_job,
)

from ._coordinator_test_helpers import (
    ROOM_1,
    build_coordinator,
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
    with_fresh_read_groups,
)

pytestmark = pytest.mark.usefixtures("skip_settle_delays")


class TestCoordinatorResilience:
    def test_gateway_backoff_messages_are_debug_only(
        self,
        hass: HomeAssistant,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        coordinator, _ = build_coordinator(hass, ROOM_1)
        polling_logger = "custom_components.meltem_ventilation.polling"

        with caplog.at_level(logging.DEBUG, logger=polling_logger):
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

            record_transport_success(coordinator)
            record_transport_success(coordinator)
            assert all(record.levelno == logging.DEBUG for record in caplog.records)
            assert len(caplog.records) == 3

    async def test_room_unavailability_and_recovery_are_logged_once(
        self,
        hass: HomeAssistant,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        room = RoomConfig(key="broken", name="Broken", profile="ii_plain", slave=2)
        coordinator, client = build_coordinator(hass, room)
        states = {"broken": RoomState(target_level=30)}
        job = PollJob(
            key="flow_broken",
            room_key="broken",
            refresh_plan=RefreshPlan.only(refresh_airflow=True),
            interval_seconds=10,
            next_due=0.0,
        )
        coord_logger = "custom_components.meltem_ventilation.coordinator"

        with caplog.at_level(logging.DEBUG, logger=coord_logger):
            for _ in range(ROOM_UNAVAILABLE_AFTER_FAILURES):
                states = await run_job(coordinator, states, job)
            info_records = [r for r in caplog.records if r.levelno == logging.INFO]
            warn_records = [r for r in caplog.records if r.levelno >= logging.WARNING]
            debug_records = [r for r in caplog.records if r.levelno == logging.DEBUG]
            assert len(info_records) == 1
            assert "broken" in info_records[0].message
            assert "unavailable" in info_records[0].message
            assert str(ROOM_UNAVAILABLE_AFTER_FAILURES) in info_records[0].message
            assert not warn_records
            assert any("flow_broken" in r.message and "broken" in r.message for r in debug_records)

            states = await run_job(coordinator, states, job)
            assert len([r for r in caplog.records if r.levelno == logging.INFO]) == 1
            assert not [r for r in caplog.records if r.levelno >= logging.WARNING]

            async def _recover(*_args: object) -> RoomRead:
                return make_read_result(
                    with_fresh_read_groups(RoomState(target_level=30), "flow"), ("flow",)
                )

            with patch.object(client, "read_room", side_effect=_recover):
                states = await run_job(coordinator, states, job)
                states = await run_job(coordinator, states, job)

            info_records = [r for r in caplog.records if r.levelno == logging.INFO]
            assert len(info_records) == 2
            assert "broken" in info_records[1].message
            assert "reachable" in info_records[1].message
            assert not [r for r in caplog.records if r.levelno >= logging.WARNING]

    async def test_silent_room_unavailability_and_recovery_are_logged_once(
        self,
        hass: HomeAssistant,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)
        states = {"unit_1": RoomState(target_level=30)}
        coordinator.data = states
        client.silent_seconds_by_slave[ROOM_1.slave] = ROOM_SILENT_AFTER_SECONDS + 1
        job = PollJob(
            key="flow",
            room_key="unit_1",
            refresh_plan=RefreshPlan.only(refresh_airflow=True),
            interval_seconds=10,
            next_due=0.0,
        )
        coord_logger = "custom_components.meltem_ventilation.coordinator"

        with caplog.at_level(logging.INFO, logger=coord_logger):
            # Optional reads swallow their errors, so a silent unit's job still
            # succeeds; that must not count as a recovery.
            states = await run_job(coordinator, states, job)
            states = await run_job(coordinator, states, job)
            info_records = [r for r in caplog.records if r.levelno == logging.INFO]
            assert len(info_records) == 1
            assert "unit_1" in info_records[0].message
            assert "unavailable" in info_records[0].message
            assert f"{ROOM_SILENT_AFTER_SECONDS:.0f} seconds" in info_records[0].message

            client.silent_seconds_by_slave[ROOM_1.slave] = 0
            states = await run_job(coordinator, states, job)
            states = await run_job(coordinator, states, job)
            info_records = [r for r in caplog.records if r.levelno == logging.INFO]
            assert len(info_records) == 2
            assert "unit_1" in info_records[1].message
            assert "reachable" in info_records[1].message

    def test_availability_queries_do_not_log(
        self,
        hass: HomeAssistant,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        client.silent_seconds_by_slave[ROOM_1.slave] = ROOM_SILENT_AFTER_SECONDS + 1
        coord_logger = "custom_components.meltem_ventilation.coordinator"

        with caplog.at_level(logging.INFO, logger=coord_logger):
            assert not coordinator.room_available("unit_1")
            client.silent_seconds_by_slave[ROOM_1.slave] = 0
            assert coordinator.room_available("unit_1")
            coordinator.room_runtime("unit_1").read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
            assert not coordinator.room_available("unit_1")

        assert not [r for r in caplog.records if r.levelno == logging.INFO]

    def test_polling_backs_off_after_repeated_transport_failures(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_coordinator(hass, ROOM_1)

        start_backoff(coordinator)

        assert coordinator.next_poll_delay == TRANSPORT_BACKOFF_START_SECONDS

        for _ in range(1100):
            record_transport_failure(coordinator)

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

        assert coordinator.next_poll_delay == TRANSPORT_BACKOFF_START_SECONDS
        assert client.max_requests_per_second == 1.0

    def test_request_rate_change_retunes_the_next_wake_up_when_not_backed_off(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)
        skip_startup(coordinator)
        for job in coordinator.poll_jobs:
            job.next_due = 0.0

        coordinator.update_request_rate(4.0)

        assert client.max_requests_per_second == 4.0
        assert coordinator._scheduler.tick_seconds == 0.25
        assert 0.25 <= coordinator.next_poll_delay < 1.25

    def test_idle_tick_when_no_jobs_are_configured(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_coordinator(hass, rooms_list=[])

        coordinator._schedule_next_tick()

        assert coordinator.next_poll_delay == 60.0

    def test_room_becomes_unavailable_after_repeated_read_failures(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_coordinator(hass, ROOM_1)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        assert coordinator.room_available("unit_1")

        coordinator.room_runtime("unit_1").read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
        assert not coordinator.room_available("unit_1")

    def test_room_without_any_data_is_unavailable(self, hass: HomeAssistant) -> None:
        coordinator, _ = build_coordinator(hass, ROOM_1)
        coordinator.data = {"unit_1": RoomState()}

        assert not coordinator.room_available("unit_1")

    def test_room_is_unavailable_before_the_first_poll(self, hass: HomeAssistant) -> None:
        coordinator, _ = build_coordinator(hass, ROOM_1)

        assert coordinator.data is None
        assert not coordinator.room_available("unit_1")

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
        coordinator.data = {"unit_1": RoomState(target_level=30)}

        client.silent_seconds_by_slave[2] = ROOM_SILENT_AFTER_SECONDS - 1
        assert coordinator.room_available("unit_1")

        client.silent_seconds_by_slave[2] = ROOM_SILENT_AFTER_SECONDS + 1
        assert not coordinator.room_available("unit_1")

    async def test_failed_job_marks_only_the_affected_room(self, hass: HomeAssistant) -> None:
        rooms = [
            RoomConfig(key="broken", name="Broken", profile="ii_plain", slave=2),
            RoomConfig(key="unit_2", name="Unit 2", profile="ii_plain", slave=3),
        ]
        coordinator, _ = build_coordinator(hass, *rooms)
        previous = {"broken": RoomState(target_level=10), "unit_2": RoomState(target_level=20)}

        for _ in range(ROOM_UNAVAILABLE_AFTER_FAILURES):
            previous = await run_job(
                coordinator,
                previous,
                PollJob(
                    key="flow_broken",
                    room_key="broken",
                    refresh_plan=RefreshPlan.only(refresh_airflow=True),
                    interval_seconds=10,
                    next_due=0.0,
                ),
            )

        coordinator.data = previous
        assert previous["unit_2"] == RoomState(target_level=20)
        assert not coordinator.room_available("broken")
        assert coordinator.room_available("unit_2")

    async def test_each_unit_keeps_its_last_error_while_others_succeed(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            RoomConfig(key="broken", name="Broken", profile="ii_plain", slave=2),
            RoomConfig(key="unit_2", name="Unit 2", profile="ii_plain", slave=3),
        ]
        coordinator, _ = build_coordinator(hass, *rooms)
        plan = RefreshPlan.only(refresh_airflow=True)
        states: dict[str, RoomState] = {}
        before = dt_util.utcnow()

        states = await run_job(coordinator, states, PollJob("flow", "broken", plan, 10, 0.0))
        states = await run_job(coordinator, states, PollJob("flow", "unit_2", plan, 10, 0.0))

        # The job error only reflects the latest job, the per-unit error stays.
        assert coordinator.last_job_error is None
        assert set(coordinator.last_room_errors) == {"broken"}
        error = coordinator.last_room_errors["broken"]
        assert error.message == "boom"
        assert error.at >= before

    async def test_failing_jobs_trigger_the_polling_backoff(
        self,
        hass: HomeAssistant,
    ) -> None:
        """_async_execute_job swallows the error, so success must not be assumed."""
        coordinator, _ = build_coordinator(
            hass,
            RoomConfig(key="broken", name="Broken", profile="ii_plain", slave=2),
        )
        coordinator.data = {"broken": RoomState(target_level=30)}
        normal_interval = coordinator.next_poll_delay

        for _ in range(TRANSPORT_BACKOFF_AFTER_FAILURES):
            for job in coordinator.poll_jobs:
                job.next_due = 0.0
            # Lift the request-rate cap so every call runs a job.
            allow_next_read(coordinator)
            await run_tick(coordinator)

        assert coordinator.next_poll_delay != normal_interval
        assert coordinator.next_poll_delay >= TRANSPORT_BACKOFF_START_SECONDS

    async def test_successful_job_restores_the_normal_rate(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_coordinator(hass, ROOM_1)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        start_backoff(coordinator)

        for job in coordinator.poll_jobs:
            job.next_due = 0.0
        await run_tick(coordinator)

        assert coordinator.backoff_seconds is None
        assert coordinator.next_poll_delay < TRANSPORT_BACKOFF_START_SECONDS


class TestSilentUnitScheduling:
    async def test_silent_units_are_polled_less_often(
        self, hass: HomeAssistant, clock: object
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)
        now = getattr(clock, "now")
        flow_job = next(job for job in coordinator.poll_jobs if job.key == "flow")
        hours_job = next(job for job in coordinator.poll_jobs if job.key == "hours")
        coordinator.data = {
            "unit_1": with_fresh_read_groups(
                RoomState(target_level=30), "flow", "flow_control", "hours", "fan_hours"
            )
        }
        skip_startup(coordinator)

        for job in coordinator.poll_jobs:
            job.next_due = now + 9999.0
        flow_job.next_due = now
        await run_tick(coordinator)
        assert flow_job.next_due == pytest.approx(now + flow_job.interval_seconds)

        client.silent_seconds_by_slave[ROOM_1.slave] = ROOM_SILENT_AFTER_SECONDS + 1
        flow_job.next_due = now
        allow_next_read(coordinator)
        await run_tick(coordinator)
        assert flow_job.next_due == pytest.approx(now + SILENT_ROOM_POLL_SECONDS)

        hours_job.next_due = now
        allow_next_read(coordinator)
        await run_tick(coordinator)
        assert hours_job.next_due == pytest.approx(now + hours_job.interval_seconds)

    def test_units_that_never_answered_count_as_silent(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_coordinator(hass, ROOM_1)
        assert not coordinator._room_silent("unit_1")

        coordinator._scheduler._started_at -= ROOM_SILENT_AFTER_SECONDS + 1

        assert coordinator._room_silent("unit_1")


class TestCoordinatorDiscoveryAndJobs:
    async def test_async_discover_gateway_units_uses_client(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_coordinator(hass, ROOM_1)

        discovered = await coordinator.async_discover_gateway_units()

        assert discovered == [2, 3, 4]
        assert client.discover_calls == [(2, 16)]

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

        assert ("temps_only", "temperature") in jobs
        assert ("temps_only", "flow") not in jobs
        assert ("flow_only", "flow") in jobs
        assert ("flow_only", "hours") not in jobs

    def test_select_due_job_returns_earliest_due(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_coordinator(hass, ROOM_1)
        coordinator.poll_jobs = [
            PollJob("status", "unit_1", RefreshPlan.only(refresh_status=True), 60, 15.0),
            PollJob("flow", "unit_1", RefreshPlan.only(refresh_airflow=True), 10, 5.0),
        ]

        selected = select_due_job(coordinator.poll_jobs, 10.0)

        assert selected is not None
        assert selected.key == "flow"

    async def test_read_one_job_keeps_previous_state_on_failure(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_coordinator(
            hass,
            RoomConfig(key="broken", name="Broken", profile="ii_plain", slave=2),
        )
        previous = {"broken": RoomState(target_level=30)}
        job = PollJob("flow", "broken", RefreshPlan.only(refresh_airflow=True), 10, 0.0)

        state_map = await run_job(coordinator, previous, job)

        assert state_map["broken"].target_level == 30

    async def test_partial_read_group_failure_is_counted_per_group(
        self,
        hass: HomeAssistant,
    ) -> None:
        room = RoomConfig(key="unit_1", name="Unit 1", profile="ii_fc", slave=2)
        coordinator, client = build_coordinator(hass, room)
        diagnostics = await CumulativeDiagnostics.async_create(hass, "read-issue")
        coordinator.cumulative_diagnostics = diagnostics
        plan = RefreshPlan.only(refresh_status=True, refresh_temperatures=True)
        groups = plan.read_groups()
        assert len(groups) > 1
        attempted_at = dt_util.utcnow() + timedelta(seconds=1)
        state = RoomState(
            group_read_health=tuple(
                (
                    group,
                    ReadHealth(last_attempt=attempted_at, last_error="register refused")
                    if index == 0
                    else ReadHealth(
                        last_attempt=attempted_at,
                        last_successful_read=attempted_at,
                    ),
                )
                for index, group in enumerate(groups)
            )
        )
        client.read_room = AsyncMock(  # type: ignore[method-assign]
            return_value=make_read_result(state, groups[1:], failed={groups[0]: "register refused"})
        )
        job = PollJob("mixed", "unit_1", plan, 60, 0.0)

        await run_job(coordinator, {}, job)

        assert diagnostics.diagnostics()["read_failures"] == {"unit_1": {groups[0]: 1}}
