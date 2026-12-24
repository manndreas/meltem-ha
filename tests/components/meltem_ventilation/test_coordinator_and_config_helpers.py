"""Tests for coordinator resilience, availability, and room runtime handling."""

from __future__ import annotations

import asyncio
from dataclasses import replace
from datetime import timedelta
from unittest.mock import ANY, AsyncMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.util import dt as dt_util

from custom_components.meltem_ventilation.const import (
    CONTROL_SETTING_SETTLE_SECONDS,
    WRITE_CONFIRMATION_TIMEOUT_SECONDS,
    WRITE_SETTLE_SECONDS,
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
    RoomRead,
    RoomState,
    UnitProbeResult,
    WriteConfirmation,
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
    _HUMIDITY_START_WRITE,
    _SLEEP,
    _UNIT_1,
    _UNIT_F,
    _build_coordinator,
    _control_level_range,
    _control_level_state,
    _control_settings_read_at,
    _failing,
    _read_result,
    _set_control_level,
    _skip_settle_delays,
    _start_backoff,
    _update_interval_seconds,
    _with_fresh_read_groups,
    _write_status,
)
from .common import allow_next_read, run_job, run_tick, skip_startup


class TestCoordinatorResilience:
    def test_gateway_backoff_messages_are_debug_only(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])

        with (
            patch("custom_components.meltem_ventilation.polling._LOGGER.info") as info,
            patch("custom_components.meltem_ventilation.polling._LOGGER.debug") as debug,
        ):
            for _ in range(TRANSPORT_BACKOFF_AFTER_FAILURES - 1):
                coordinator._on_transport_failure()
            debug.assert_not_called()

            coordinator._on_transport_failure()
            debug.assert_called_once_with(
                "Backing off Meltem gateway polling to %.0f s after %s consecutive "
                "transport failures",
                TRANSPORT_BACKOFF_START_SECONDS,
                TRANSPORT_BACKOFF_AFTER_FAILURES,
            )

            coordinator._on_transport_failure()
            info.assert_not_called()
            assert debug.call_count == 2

            coordinator._on_transport_success()
            coordinator._on_transport_success()
            info.assert_not_called()
            assert debug.call_count == 3

    async def test_room_unavailability_and_recovery_are_logged_once(
        self,
        hass: HomeAssistant,
    ) -> None:
        room = RoomConfig(key="broken", name="Broken", profile="ii_plain", slave=2)
        coordinator, client = _build_coordinator(hass, [room])
        states = {"broken": RoomState(target_level=30)}
        job = PollJob(
            key="flow_broken",
            room_key="broken",
            refresh_plan=RefreshPlan.only(refresh_airflow=True),
            interval_seconds=10,
            next_due=0.0,
        )

        with (
            patch("custom_components.meltem_ventilation.coordinator._LOGGER.info") as info,
            patch("custom_components.meltem_ventilation.coordinator._LOGGER.warning") as warning,
            patch("custom_components.meltem_ventilation.coordinator._LOGGER.debug") as debug,
        ):
            for _ in range(ROOM_UNAVAILABLE_AFTER_FAILURES):
                states = await run_job(coordinator, states, job)
            info.assert_called_once_with(
                "Meltem room %s unavailable: %s",
                "broken",
                f"after {ROOM_UNAVAILABLE_AFTER_FAILURES} consecutive read failures: boom",
            )
            warning.assert_not_called()
            debug.assert_any_call(
                "Failed to read room %s for job %s: %s", "broken", "flow_broken", ANY
            )

            states = await run_job(coordinator, states, job)
            info.assert_called_once()
            warning.assert_not_called()

            async def _recover(*_args: object) -> RoomRead:
                return _read_result(
                    _with_fresh_read_groups(RoomState(target_level=30), "flow"), ("flow",)
                )

            with patch.object(client, "read_room", side_effect=_recover):
                states = await run_job(coordinator, states, job)
                states = await run_job(coordinator, states, job)

            assert info.call_count == 2
            assert info.call_args.args == ("Meltem room %s reachable again", "broken")
            warning.assert_not_called()

    async def test_silent_room_unavailability_and_recovery_are_logged_once(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        states = {"unit_1": RoomState(target_level=30)}
        coordinator.data = states
        client.silent_seconds_by_slave[_UNIT_1.slave] = ROOM_SILENT_AFTER_SECONDS + 1
        job = PollJob(
            key="flow",
            room_key="unit_1",
            refresh_plan=RefreshPlan.only(refresh_airflow=True),
            interval_seconds=10,
            next_due=0.0,
        )

        with patch("custom_components.meltem_ventilation.coordinator._LOGGER.info") as info:
            # Optional reads swallow their errors, so a silent unit's job still
            # succeeds; that must not count as a recovery.
            states = await run_job(coordinator, states, job)
            states = await run_job(coordinator, states, job)
            info.assert_called_once_with(
                "Meltem room %s unavailable: %s",
                "unit_1",
                f"no successful read for more than {ROOM_SILENT_AFTER_SECONDS:.0f} seconds",
            )

            client.silent_seconds_by_slave[_UNIT_1.slave] = 0
            states = await run_job(coordinator, states, job)
            states = await run_job(coordinator, states, job)
            assert info.call_count == 2
            assert info.call_args.args == ("Meltem room %s reachable again", "unit_1")

    def test_availability_queries_do_not_log(self, hass: HomeAssistant) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        client.silent_seconds_by_slave[_UNIT_1.slave] = ROOM_SILENT_AFTER_SECONDS + 1

        with patch("custom_components.meltem_ventilation.coordinator._LOGGER.info") as info:
            assert not coordinator.room_available("unit_1")
            client.silent_seconds_by_slave[_UNIT_1.slave] = 0
            assert coordinator.room_available("unit_1")
            coordinator.room_runtime("unit_1").read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
            assert not coordinator.room_available("unit_1")

        info.assert_not_called()

    def test_polling_backs_off_after_repeated_transport_failures(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])

        _start_backoff(coordinator)

        assert _update_interval_seconds(coordinator) == TRANSPORT_BACKOFF_START_SECONDS

        for _ in range(1100):
            coordinator._on_transport_failure()

        assert _update_interval_seconds(coordinator) == TRANSPORT_BACKOFF_MAX_SECONDS

        coordinator._on_transport_success()
        assert coordinator.backoff_seconds is None
        assert _update_interval_seconds(coordinator) < TRANSPORT_BACKOFF_START_SECONDS

    def test_request_rate_change_does_not_cancel_active_backoff(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        _start_backoff(coordinator)

        coordinator.update_request_rate(1.0)

        assert _update_interval_seconds(coordinator) == TRANSPORT_BACKOFF_START_SECONDS
        assert client.max_requests_per_second == 1.0

    def test_request_rate_change_retunes_the_next_wake_up_when_not_backed_off(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        skip_startup(coordinator)
        for job in coordinator.poll_jobs:
            job.next_due = 0.0

        coordinator.update_request_rate(4.0)

        assert client.max_requests_per_second == 4.0
        assert coordinator._scheduler.tick_seconds == 0.25
        assert 0.25 <= _update_interval_seconds(coordinator) < 1.25

    def test_idle_tick_when_no_jobs_are_configured(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [])

        coordinator._schedule_next_tick()

        assert _update_interval_seconds(coordinator) == 60.0

    def test_room_becomes_unavailable_after_repeated_read_failures(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        assert coordinator.room_available("unit_1")

        coordinator.room_runtime("unit_1").read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
        assert not coordinator.room_available("unit_1")

    def test_room_without_any_data_is_unavailable(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState()}

        assert not coordinator.room_available("unit_1")

    def test_room_is_unavailable_before_the_first_poll(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])

        assert coordinator.data is None
        assert not coordinator.room_available("unit_1")

    def test_state_room_count_ignores_empty_room_states(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build_coordinator(
            hass,
            [
                RoomConfig(key="empty", name="Empty", profile="ii_plain", slave=2),
                RoomConfig(key="live", name="Live", profile="ii_plain", slave=3),
            ],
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
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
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
        coordinator, _ = _build_coordinator(hass, rooms)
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
        coordinator, _ = _build_coordinator(hass, rooms)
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
        """_read_one_job swallows the error, so success must not be assumed."""
        coordinator, _ = _build_coordinator(
            hass,
            [RoomConfig(key="broken", name="Broken", profile="ii_plain", slave=2)],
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
        assert _update_interval_seconds(coordinator) >= TRANSPORT_BACKOFF_START_SECONDS

    async def test_successful_job_restores_the_normal_rate(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        _start_backoff(coordinator)

        for job in coordinator.poll_jobs:
            job.next_due = 0.0
        await run_tick(coordinator)

        assert coordinator.backoff_seconds is None
        assert _update_interval_seconds(coordinator) < TRANSPORT_BACKOFF_START_SECONDS


class TestSilentUnitScheduling:
    def test_silent_units_are_polled_less_often(self, hass: HomeAssistant) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        flow_job = next(job for job in coordinator.poll_jobs if job.key == "flow")
        hours_job = next(job for job in coordinator.poll_jobs if job.key == "hours")
        assert coordinator._job_interval(flow_job) == flow_job.interval_seconds

        client.silent_seconds_by_slave[_UNIT_1.slave] = ROOM_SILENT_AFTER_SECONDS + 1

        assert coordinator._job_interval(flow_job) == SILENT_ROOM_POLL_SECONDS
        assert coordinator._job_interval(hours_job) == hours_job.interval_seconds

    def test_units_that_never_answered_count_as_silent(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        assert not coordinator._room_silent("unit_1")

        coordinator._scheduler._started_at -= ROOM_SILENT_AFTER_SECONDS + 1

        assert coordinator._room_silent("unit_1")


class TestCoordinator:
    async def test_async_discover_gateway_units_uses_client(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])

        discovered = await coordinator.async_discover_gateway_units()

        assert discovered == [2, 3, 4]
        assert client.discover_calls == [(2, 16)]

    async def test_async_probe_slave_details_uses_client(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])

        details = await coordinator.async_probe_slave_details(4)

        assert details == UnitProbeResult("plain", "ID 4", product_id=4)
        assert client.probe_calls == [4]

    async def test_async_set_level_writes_without_forced_refresh(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=30)}

        await coordinator.async_set_airflow("unit_1", 55, 55)

        assert client.write_level_calls == [("unit_1", 55)]
        assert coordinator.data["unit_1"].target_level == 30
        assert client.read_calls == []

    async def test_async_set_unbalanced_levels_writes_without_forced_refresh(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=30, extract_target_level=35)}

        await coordinator.async_set_airflow("unit_1", 40, 35)

        assert client.write_unbalanced_calls == [("unit_1", 40, 35)]
        assert client.read_calls == []

    async def test_async_set_preset_mode_writes_only_the_preset_and_reads_it_back_once(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=50, extract_target_level=70)}

        with patch(_SLEEP, new=AsyncMock()) as sleep:
            await coordinator.async_set_preset_mode("unit_1", "medium")

        assert client.write_preset_mode_calls == [("unit_1", "medium")]
        assert client.write_level_calls == []
        assert client.write_unbalanced_calls == []
        assert len(client.read_calls) == 1
        sleep.assert_awaited_once_with(WRITE_SETTLE_SECONDS)

    async def test_unconfirmed_mode_readback_is_left_to_the_regular_polls(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=50, preset_mode="low")}
        client.next_read_state = RoomState(target_level=50, preset_mode="low")

        await coordinator.async_set_preset_mode("unit_1", "high")

        assert len(client.read_calls) == 1
        confirmation = coordinator.write_confirmations.by_room["unit_1"]["preset_mode"]
        assert confirmation.status == "mismatch"
        assert coordinator.write_confirmations.needs_confirmation("unit_1", "preset_mode")

    async def test_async_activate_intensive_writes_intensive_preset(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=30)}

        await coordinator.async_activate_intensive("unit_1")

        assert client.write_preset_mode_calls == [("unit_1", "intensive")]

    async def test_mode_write_during_intensive_is_unverifiable_not_a_problem(
        self,
        hass: HomeAssistant,
    ) -> None:
        """The intensive status hides the base mode the write changed (HW-1)."""
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {
            "unit_1": RoomState(operation_mode="manual", target_level=30, intensive_active=True)
        }
        client.next_read_state = RoomState(
            operation_mode="manual", target_level=30, intensive_active=True
        )

        await coordinator.async_set_operation_mode("unit_1", "humidity_control")

        confirmation = coordinator.write_confirmations.by_room["unit_1"]["operation_mode"]
        assert confirmation.status == "unverifiable"
        assert coordinator.data_health_stale("unit_1") is False

    async def test_intensive_write_is_confirmed_when_the_unit_reports_it(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        client.next_read_state = RoomState(target_level=30, intensive_active=True)

        await coordinator.async_activate_intensive("unit_1")

        confirmation = coordinator.write_confirmations.by_room["unit_1"]["intensive"]
        assert confirmation.status == "confirmed"

    async def test_async_deactivate_intensive_clears_only_the_override(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=30, intensive_active=True)}
        client.next_read_state = RoomState(target_level=30, intensive_active=False)

        await coordinator.async_deactivate_intensive("unit_1")

        assert client.clear_intensive_calls == ["unit_1"]
        assert client.write_preset_mode_calls == []
        assert coordinator.safe_data["unit_1"].intensive_active is False
        confirmation = coordinator.write_confirmations.by_room["unit_1"]["intensive"]
        assert confirmation.status == "confirmed"

    async def test_control_setting_keeps_confirmed_value_until_readback(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": RoomState(humidity_starting_point=50)}
        observed_during_settle: list[int | None] = []
        delays: list[float] = []

        async def _observe_confirmed_state(seconds: float) -> None:
            delays.append(seconds)
            observed_during_settle.append(coordinator.safe_data["unit_1"].humidity_starting_point)

        client.next_read_state = RoomState(humidity_starting_point=70)
        with patch(_SLEEP, side_effect=_observe_confirmed_state):
            await coordinator.async_set_control_setting("unit_1", "humidity_starting_point", 70)

        assert observed_during_settle == [50]
        # The shorter mode-write delay was measured on mode writes only (HW-2).
        assert delays == [CONTROL_SETTING_SETTLE_SECONDS]
        assert coordinator.safe_data["unit_1"].humidity_starting_point == 70
        assert (
            coordinator.write_confirmations.by_room["unit_1"][_HUMIDITY_START_WRITE].status
            == "confirmed"
        )
        assert client.write_control_setting_calls == [("unit_1", "humidity_starting_point", 70)]

    def test_write_confirmation_ignores_values_from_before_the_write(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_F])
        started_at = dt_util.utcnow()
        before_write = _control_settings_read_at(started_at - timedelta(seconds=1))
        coordinator.write_confirmations.by_room["unit_1"] = {
            _HUMIDITY_START_WRITE: WriteConfirmation(
                expected_value=70, started_at=started_at, baseline=before_write[0][1]
            )
        }
        state = RoomState(humidity_starting_point=70, group_read_health=before_write)

        coordinator._confirm_pending_writes({"unit_1": state})

        confirmation = coordinator.write_confirmations.by_room["unit_1"][_HUMIDITY_START_WRITE]
        assert confirmation.status == "pending"
        assert confirmation.actual_value is None

        state = replace(
            state,
            group_read_health=_control_settings_read_at(started_at + timedelta(seconds=1)),
        )
        coordinator._confirm_pending_writes({"unit_1": state})

        assert (
            coordinator.write_confirmations.by_room["unit_1"][_HUMIDITY_START_WRITE].status
            == "confirmed"
        )

    def test_confirmed_write_is_not_downgraded_after_value_changes(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_F])
        started_at = dt_util.utcnow()
        coordinator.write_confirmations.by_room["unit_1"] = {
            _HUMIDITY_START_WRITE: WriteConfirmation(
                expected_value=70,
                started_at=started_at,
                status="confirmed",
                actual_value=70,
            )
        }
        state = RoomState(
            humidity_starting_point=60,
            group_read_health=_control_settings_read_at(started_at + timedelta(seconds=5)),
        )

        coordinator._confirm_pending_writes({"unit_1": state})

        confirmation = coordinator.write_confirmations.by_room["unit_1"][_HUMIDITY_START_WRITE]
        assert confirmation.status == "confirmed"
        assert confirmation.actual_value == 70

    def test_pending_write_without_readback_turns_unconfirmed(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": RoomState(humidity_starting_point=50)}
        now = dt_util.utcnow()
        coordinator.write_confirmations.by_room["unit_1"] = {
            _HUMIDITY_START_WRITE: WriteConfirmation(expected_value=70, started_at=now)
        }

        assert coordinator.data_health_stale("unit_1") is False

        coordinator.write_confirmations.by_room["unit_1"][_HUMIDITY_START_WRITE] = (
            WriteConfirmation(
                expected_value=70,
                started_at=now - timedelta(seconds=WRITE_CONFIRMATION_TIMEOUT_SECONDS + 1),
            )
        )

        assert _write_status(coordinator, _HUMIDITY_START_WRITE) == "unconfirmed"
        assert coordinator.data_health_stale("unit_1") is True

    async def test_control_setting_keeps_confirmed_value_when_refresh_fails(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": RoomState(humidity_starting_point=50)}
        client.read_room = _failing("confirmation failed")  # type: ignore[method-assign]

        await coordinator.async_set_control_setting("unit_1", "humidity_starting_point", 70)

        assert coordinator.safe_data["unit_1"].humidity_starting_point == 50
        assert (
            coordinator.write_confirmations.by_room["unit_1"][_HUMIDITY_START_WRITE].status
            == "unconfirmed"
        )

    async def test_failed_control_setting_is_counted_once(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        diagnostics = await CumulativeDiagnostics.async_create(hass, "write-issue")
        coordinator.cumulative_diagnostics = diagnostics
        coordinator.data = {"unit_1": RoomState(humidity_starting_point=50)}
        client.write_control_setting = _failing("write failed")  # type: ignore[method-assign]

        with pytest.raises(HomeAssistantError):
            await coordinator.async_set_control_setting("unit_1", "humidity_starting_point", 70)

        snapshot = diagnostics.diagnostics()
        assert snapshot["write_issues"] == {"unit_1": {"send_failure": {_HUMIDITY_START_WRITE: 1}}}

    async def test_control_setting_publishes_the_actual_written_step(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": RoomState(humidity_min_level=10)}
        observed_during_settle: list[int | None] = []

        async def _observe(_seconds: float) -> None:
            observed_during_settle.append(coordinator.safe_data["unit_1"].humidity_min_level)

        # The client rounds 15 onto the 10-step grid.
        client.write_control_setting = AsyncMock(return_value=20)  # type: ignore[method-assign]
        client.next_read_state = RoomState(humidity_min_level=20)
        with patch(_SLEEP, side_effect=_observe):
            await coordinator.async_set_control_setting("unit_1", "humidity_min_level", 15)

        assert observed_during_settle == [10]
        assert coordinator.safe_data["unit_1"].humidity_min_level == 20

    @pytest.mark.parametrize(
        ("state", "setting_key", "value"),
        [
            (RoomState(humidity_max_level=50), "humidity_min_level", 60),
            (RoomState(humidity_min_level=50), "humidity_max_level", 40),
        ],
        ids=("minimum-above-maximum", "maximum-below-minimum"),
    )
    async def test_an_inverted_level_range_is_refused(
        self, hass: HomeAssistant, state: RoomState, setting_key: str, value: int
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": state}

        with pytest.raises(ServiceValidationError) as err:
            await coordinator.async_set_control_setting("unit_1", setting_key, value)

        assert err.value.translation_key == "control_level_range"
        assert client.write_control_setting_calls == []

    async def test_levels_are_compared_after_rounding_to_the_register_step(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": RoomState(humidity_max_level=50)}

        await coordinator.async_set_control_setting("unit_1", "humidity_min_level", 54)

        assert client.write_control_setting_calls == [("unit_1", "humidity_min_level", 54)]

    @pytest.mark.parametrize("family", ["humidity", "co2"])
    @pytest.mark.parametrize("minimum_first", [False, True], ids=("maximum-first", "minimum-first"))
    async def test_concurrent_setting_writes_cannot_invert_the_range(
        self,
        hass: HomeAssistant,
        family: str,
        minimum_first: bool,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        min_key, max_key = f"{family}_min_level", f"{family}_max_level"
        client.next_read_state = _control_level_state(family, 10, 100)
        coordinator.data = {"unit_1": client.next_read_state}

        async def _yielding_write(room: RoomConfig, setting_key: str, value: int) -> int:
            await asyncio.sleep(0)
            client.write_control_setting_calls.append((room.key, setting_key, value))
            client.next_read_state = _set_control_level(client.next_read_state, setting_key, value)
            return value

        client.write_control_setting = _yielding_write  # type: ignore[method-assign]
        writes = [(min_key, 80), (max_key, 20)]
        if not minimum_first:
            writes.reverse()
        results = await asyncio.wait_for(
            asyncio.gather(
                *(
                    coordinator.async_set_control_setting("unit_1", key, value)
                    for key, value in writes
                ),
                return_exceptions=True,
            ),
            5,
        )

        assert results[0] is None
        assert isinstance(results[1], ServiceValidationError)
        assert results[1].translation_key == "control_level_range"
        assert client.write_control_setting_calls == [("unit_1", *writes[0])]
        state = coordinator.safe_data["unit_1"]
        minimum, maximum = _control_level_range(state, family)
        assert minimum is not None and maximum is not None
        assert minimum <= maximum

    @pytest.mark.parametrize("family", ["humidity", "co2"])
    @pytest.mark.parametrize("minimum_first", [False, True], ids=("maximum-first", "minimum-first"))
    async def test_unconfirmed_setting_is_used_when_the_readback_fails(
        self,
        hass: HomeAssistant,
        family: str,
        minimum_first: bool,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        min_key, max_key = f"{family}_min_level", f"{family}_max_level"
        coordinator.data = {"unit_1": _control_level_state(family, 10, 100)}
        client.read_room = _failing("readback failed")  # type: ignore[method-assign]
        writes = [(min_key, 80), (max_key, 20)]
        if not minimum_first:
            writes.reverse()

        await coordinator.async_set_control_setting("unit_1", *writes[0])
        with pytest.raises(ServiceValidationError) as err:
            await coordinator.async_set_control_setting("unit_1", *writes[1])

        assert err.value.translation_key == "control_level_range"
        assert client.write_control_setting_calls == [("unit_1", *writes[0])]

    async def test_mismatched_setting_readback_is_used_instead_of_the_requested_value(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": RoomState(humidity_min_level=10, humidity_max_level=100)}
        client.next_read_state = RoomState(humidity_min_level=30, humidity_max_level=100)

        await coordinator.async_set_control_setting("unit_1", "humidity_min_level", 80)
        client.next_read_state = RoomState(humidity_min_level=30, humidity_max_level=40)
        await coordinator.async_set_control_setting("unit_1", "humidity_max_level", 40)

        assert client.write_control_setting_calls == [
            ("unit_1", "humidity_min_level", 80),
            ("unit_1", "humidity_max_level", 40),
        ]

    def test_build_jobs_only_includes_relevant_groups(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(
            hass,
            [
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
            ],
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
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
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
        coordinator, _ = _build_coordinator(
            hass,
            [RoomConfig(key="broken", name="Broken", profile="ii_plain", slave=2)],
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
        coordinator, client = _build_coordinator(hass, [room])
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
            return_value=_read_result(state, groups[1:], failed={groups[0]: "register refused"})
        )
        job = PollJob("mixed", "unit_1", plan, 60, 0.0)

        await run_job(coordinator, {}, job)

        assert diagnostics.diagnostics()["read_failures"] == {"unit_1": {groups[0]: 1}}


_FIXTURES = (_skip_settle_delays,)
