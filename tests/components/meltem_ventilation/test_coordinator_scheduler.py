"""Tests for coordinator startup progression, scheduler ticks, and post-write refreshes."""

from __future__ import annotations

import asyncio
import itertools
import logging
from collections.abc import Mapping
from dataclasses import replace
from datetime import timedelta
from functools import partial
from types import SimpleNamespace
from typing import Final
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.core import CoreState, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.event import async_call_later, async_track_time_interval
from homeassistant.helpers.update_coordinator import UpdateFailed
from homeassistant.util import dt as dt_util
from modbus_connection import (
    AcknowledgeError,
    GatewayPathUnavailableError,
    GatewayTargetError,
    IllegalDataAddressError,
    ModbusProtocolError,
    ModbusTimeoutError,
)
from modbus_connection.mock import MockModbusUnit, WriteEvent
from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed

from custom_components.meltem_ventilation.binary_sensor import (
    BINARY_SENSOR_DESCRIPTIONS,
    MeltemBinarySensorEntity,
    MeltemDataHealthBinarySensor,
)
from custom_components.meltem_ventilation.const import (
    DOMAIN,
    REGISTER_CURRENT_LEVEL,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_EXTRACT_AIR_TEMPERATURE,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REGISTER_HUMIDITY_STARTING_POINT,
    REGISTER_MODE_STATUS,
    TRANSPORT_READ_RECOVERY_SECONDS,
    WRITE_CONFIRMATION_TIMEOUT_SECONDS,
)
from custom_components.meltem_ventilation.coordinator import (
    CUMULATIVE_DIAGNOSTIC_REFRESH_INTERVAL,
    LOCAL_DIAGNOSTIC_REFRESH_INTERVAL,
    ROOM_SILENT_AFTER_SECONDS,
    ROOM_UNAVAILABLE_AFTER_FAILURES,
    MeltemDataUpdateCoordinator,
)
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    supported_entity_keys_for_profile,
)
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    ReadJobOutcome,
    RefreshPlan,
    RoomConfig,
    RoomRead,
    RoomState,
)
from custom_components.meltem_ventilation.polling import (
    AIRFLOW_REFRESH_PLAN,
    JOB_GROUPS,
    STARTUP_UNREAD_RETRY_SECONDS,
    STARTUP_UNREAD_RETRY_WINDOW_SECONDS,
    TRANSPORT_BACKOFF_AFTER_FAILURES,
    TRANSPORT_BACKOFF_MAX_SECONDS,
    TRANSPORT_BACKOFF_START_SECONDS,
    UNREAD_GROUP_RETRY_SECONDS,
    PollJob,
    room_needs_job,
)

from ._coordinator_test_helpers import (
    HUMIDITY_START_WRITE,
    ROOM_1,
    ROOM_2,
    SLEEP_PATCH,
    build_polling_coordinator,
    build_with_fresh_airflow,
    read_ok,
    real_client_coordinator,
    set_jobs_due,
    start_backoff,
    with_health,
    write_status,
)
from .common import (
    allow_next_read,
    has_startup_jobs,
    make_read_result,
    record_transport_failure,
    refresh_room_after_write,
    run_tick,
    skip_startup,
    startup_job_count,
    transport_failure_count,
)

pytestmark = pytest.mark.usefixtures("skip_settle_delays")

_COORDINATOR_LOGGER: Final = "custom_components.meltem_ventilation.coordinator"


def _bind_modbus_clock(monkeypatch: pytest.MonkeyPatch, clock: SimpleNamespace) -> None:
    """Share ``clock`` with the Modbus client, transport policy, and read health."""

    fake_time = SimpleNamespace(monotonic=lambda: clock.now)
    for module in ("device.transport", "modbus_client", "read_health"):
        monkeypatch.setattr(f"custom_components.meltem_ventilation.{module}.time", fake_time)

    async def _advance(seconds: float) -> None:
        clock.now += seconds

    monkeypatch.setattr(
        "custom_components.meltem_ventilation.device.transport.async_sleep", _advance
    )


def _poll_job(
    coordinator: MeltemDataUpdateCoordinator,
    key: str,
    room_key: str | None = None,
) -> PollJob:
    """Return the first scheduled poll job matching ``key`` (and optional ``room_key``)."""

    return next(
        job
        for job in coordinator.poll_jobs
        if job.key == key and (room_key is None or job.room_key == room_key)
    )


class TestFirstRefresh:
    async def test_first_refresh_publishes_one_room_before_reading_the_next(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, ROOM_1, ROOM_2)

        await coordinator.async_refresh()

        assert coordinator.data == {"unit_1": client.next_read_state}
        assert client.read_calls == [("unit_1", AIRFLOW_REFRESH_PLAN)]
        assert client.target_read_calls == []
        assert coordinator.data_health_stale("unit_2") is None
        assert not coordinator.room_available("unit_2")
        clock.now += coordinator.next_poll_delay

        await coordinator.async_refresh()

        assert coordinator.data == {
            "unit_1": client.next_read_state,
            "unit_2": client.next_read_state,
        }
        assert client.read_calls == [
            ("unit_1", AIRFLOW_REFRESH_PLAN),
            ("unit_2", AIRFLOW_REFRESH_PLAN),
        ]

    async def test_startup_reads_every_supported_job_without_hour_long_delays(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, ROOM_1, ROOM_2)
        expected = {(job.room_key, job.refresh_plan) for job in coordinator.poll_jobs}
        await coordinator.async_refresh()
        attempts = 1
        while has_startup_jobs(coordinator):
            delay = coordinator.next_poll_delay
            assert delay == pytest.approx(0.5)
            clock.now += delay
            await coordinator.async_refresh()
            attempts += 1
            assert attempts <= len(expected) * 2

        assert set(client.read_calls) == expected
        assert all(plan != RefreshPlan() for _, plan in client.read_calls)
        assert len(coordinator.data) == 2

    async def test_startup_failure_does_not_prevent_the_next_room_from_recovering(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, ROOM_1, ROOM_2)
        client.fail_rooms = {"unit_1"}

        await coordinator.async_refresh()

        assert not coordinator.last_update_success
        assert coordinator.next_poll_delay == TRANSPORT_BACKOFF_START_SECONDS
        clock.now += coordinator.next_poll_delay

        await coordinator.async_refresh()

        failed_state = coordinator.data["unit_1"]
        assert not failed_state.has_data
        assert failed_state.read_health_for("flow").last_error == "boom: unit_1"
        assert failed_state.read_health_for("status").last_attempt is None
        assert coordinator.data["unit_2"] == client.next_read_state
        assert coordinator.last_update_success
        assert coordinator.backoff_seconds is None

    async def test_startup_keeps_the_job_rate_between_rooms(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(
            hass, ROOM_1, ROOM_2, max_requests_per_second=2.0
        )

        await coordinator.async_refresh()
        await coordinator.async_refresh()

        assert len(client.read_calls) == 1
        clock.now += 0.5
        await coordinator.async_refresh()
        assert len(client.read_calls) == 2

    async def test_a_failed_first_refresh_is_retried_after_the_backoff_start(
        self,
        hass: HomeAssistant,
    ) -> None:
        """Retrying at the request rate would hammer a gateway that is down."""
        coordinator, client = build_polling_coordinator(hass)
        client.fail_rooms = {"unit_1"}

        await coordinator.async_refresh()

        assert not coordinator.last_update_success
        assert coordinator.next_poll_delay == TRANSPORT_BACKOFF_START_SECONDS

    async def test_a_first_refresh_without_any_room_values_backs_off(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        client.next_read_state = RoomState().with_read_health(
            "flow",
            ReadHealth(last_attempt=dt_util.utcnow(), consecutive_failures=1, last_error="timeout"),
        )

        await coordinator.async_refresh()

        assert not coordinator.last_update_success
        assert coordinator.next_poll_delay == TRANSPORT_BACKOFF_START_SECONDS

    async def test_startup_skipped_job_preserves_transport_backoff(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        clock: SimpleNamespace,
    ) -> None:
        _bind_modbus_clock(monkeypatch, clock)
        async with real_client_coordinator(hass, ROOM_1) as (coordinator, _, link, _):
            unit = link.for_unit(ROOM_1.slave)
            unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, AcknowledgeError())
            unit.fail_read(REGISTER_MODE_STATUS, AcknowledgeError())
            skip_startup(coordinator)

            async def poll() -> None:
                for job in coordinator.poll_jobs:
                    job.next_due = 0.0 if job.key == "flow" else float("inf")
                allow_next_read(coordinator)
                await run_tick(coordinator)

            with pytest.raises(UpdateFailed):
                await poll()
            assert transport_failure_count(coordinator) == 0
            reads_before = len(unit.read_events)

            start_backoff(coordinator)
            with pytest.raises(UpdateFailed):
                await poll()
            assert len(unit.read_events) == reads_before
            assert transport_failure_count(coordinator) == TRANSPORT_BACKOFF_AFTER_FAILURES
            assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS

            # Advance past both component (10 s) and mode (30 s) refusal backoffs.
            clock.now += 60.0
            unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, None)
            unit.fail_read(REGISTER_MODE_STATUS, None)
            unit.holding[REGISTER_EXTRACT_AIR_FLOW] = [30, 30]
            unit.holding[REGISTER_MODE_STATUS] = [3, 60, 0]
            await poll()
            assert transport_failure_count(coordinator) == 0
            assert coordinator.backoff_seconds is None

    async def test_first_refresh_keeps_working_room_when_another_has_no_values(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, ROOM_1, ROOM_2)
        unanswered = RoomState().with_read_health(
            "flow",
            ReadHealth(last_attempt=dt_util.utcnow(), consecutive_failures=1, last_error="timeout"),
        )
        working = RoomState(target_level=42)
        reads = [
            make_read_result(unanswered, failed={"flow": "timeout"}),
            make_read_result(working),
        ]
        with patch.object(client, "read_room", side_effect=reads):
            await coordinator.async_refresh()
            clock.now += coordinator.next_poll_delay
            await coordinator.async_refresh()

        assert coordinator.data == {"unit_1": unanswered, "unit_2": working}
        assert coordinator.last_update_success

    async def test_periodic_flow_jobs_continue_during_slow_startup(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, ROOM_1, ROOM_2)
        await coordinator.async_refresh()
        pending_count = startup_job_count(coordinator)
        clock.now += 11.0

        await coordinator.async_refresh()
        clock.now += coordinator.next_poll_delay
        await coordinator.async_refresh()

        assert client.read_calls == [
            ("unit_1", AIRFLOW_REFRESH_PLAN),
            ("unit_1", AIRFLOW_REFRESH_PLAN),
            ("unit_2", AIRFLOW_REFRESH_PLAN),
        ]
        assert startup_job_count(coordinator) == pending_count - 1

    async def test_startup_job_is_rescheduled_from_completion(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)

        async def _slow_read(*_args: object, **_kwargs: object) -> RoomRead:
            clock.now += 15.0
            return make_read_result(client.next_read_state)

        with patch.object(client, "read_room", side_effect=_slow_read):
            await coordinator.async_refresh()

        flow = _poll_job(coordinator, "flow")
        assert flow.next_due == clock.now + flow.interval_seconds

    async def test_persistent_outage_keeps_backoff_and_failed_health(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        client.fail_rooms = {"unit_1"}
        for _ in range(20):
            await coordinator.async_refresh()
            assert not coordinator.last_update_success
            assert coordinator.next_poll_delay >= TRANSPORT_BACKOFF_START_SECONDS
            clock.now += coordinator.next_poll_delay
        assert not has_startup_jobs(coordinator)
        assert (
            coordinator._startup_states["unit_1"].read_health_for("flow").consecutive_failures
            >= ROOM_UNAVAILABLE_AFTER_FAILURES
        )

    async def test_group_unread_at_startup_is_retried_before_its_interval(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        """Units can refuse every read for minutes after a gateway restart (H-3)."""
        coordinator, client = build_polling_coordinator(hass)
        client.fail_rooms = {"unit_1"}
        started = clock.now
        hours = _poll_job(coordinator, "hours")
        for _ in range(50):
            await coordinator.async_refresh()
            if ("unit_1", hours.refresh_plan) in client.read_calls:
                break
            clock.now += coordinator.next_poll_delay

        assert ("unit_1", hours.refresh_plan) in client.read_calls
        retry = max(UNREAD_GROUP_RETRY_SECONDS, clock.now - started)
        assert retry < hours.interval_seconds
        assert hours.next_due == pytest.approx(clock.now + retry)

        async def _answer(
            room: RoomConfig,
            previous: RoomState,
            plan: RefreshPlan,
            *,
            disabled_entities: frozenset[str] = frozenset(),
        ) -> RoomRead:
            del disabled_entities
            client.read_calls.append((room.key, plan))
            at = dt_util.utcnow()
            previous = with_health(previous, plan.read_groups(), read_ok(at))
            return make_read_result(replace(previous, target_level=42), plan.read_groups())

        with patch.object(client, "read_room", side_effect=_answer):
            for _ in range(200):
                if client.read_calls.count(("unit_1", hours.refresh_plan)) >= 2:
                    break
                clock.now += coordinator.next_poll_delay
                await coordinator.async_refresh()

        assert client.read_calls.count(("unit_1", hours.refresh_plan)) == 2
        assert hours.next_due == pytest.approx(clock.now + hours.interval_seconds)

    async def test_status_only_room_starts_without_an_airflow_read(
        self,
        hass: HomeAssistant,
    ) -> None:
        room = replace(ROOM_1, supported_entity_keys=frozenset({"error_status"}))
        coordinator, client = build_polling_coordinator(hass, room)

        await coordinator.async_refresh()

        assert client.read_calls == [("unit_1", RefreshPlan.only(refresh_status=True))]
        assert not has_startup_jobs(coordinator)

    async def test_rate_limited_tick_during_failed_startup_stays_unsuccessful(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        client.fail_rooms = {"unit_1"}

        await coordinator.async_refresh()
        assert not coordinator.last_update_success
        # A local keeps the type checker from narrowing the coordinator itself.
        data = coordinator.data
        assert data is None
        assert transport_failure_count(coordinator) == 1
        assert client.uptime_calls == 0

        # A refresh inside the request-rate spacing skips room jobs, runs the
        # due gateway read, and keeps the startup failure without adding a
        # second transport failure.
        coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", True)
        await coordinator.async_refresh()

        assert not coordinator.last_update_success
        data = coordinator.data
        assert data is None
        assert transport_failure_count(coordinator) == 1
        assert client.uptime_calls == 1
        assert coordinator.optional_gateway_value("uptime") == 123
        assert coordinator.next_poll_delay >= TRANSPORT_BACKOFF_START_SECONDS

    async def test_optional_gateway_read_updates_coordinator_read_spacing(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        await coordinator.async_refresh()
        skip_startup(coordinator)
        set_jobs_due(coordinator, clock.now + 60.0)
        clock.now += 10.0

        coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", True)
        await coordinator.async_refresh()

        assert client.uptime_calls == 1
        assert coordinator._scheduler.last_read_started == clock.now

        # A room job that becomes due before the read spacing expires waits for
        # the next slot.
        set_jobs_due(coordinator, clock.now)
        reads_before = len(client.read_calls)
        await coordinator.async_refresh()
        assert len(client.read_calls) == reads_before


class TestStartupWithRealClient:
    @pytest.mark.parametrize("rate", [0.5, 3.0, 10.0])
    async def test_six_rooms_publish_incrementally_with_a_shared_telegram_limit(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        clock: SimpleNamespace,
        rate: float,
    ) -> None:
        rooms = [
            RoomConfig(
                key=f"unit_{slave}",
                name=f"Unit {slave}",
                profile="ii_plain",
                slave=slave,
                supported_entity_keys=frozenset(supported_entity_keys_for_profile("ii_plain")),
            )
            for slave in range(2, 8)
        ]
        baseline = clock.now
        utc = dt_util.utcnow()
        _bind_modbus_clock(monkeypatch, clock)
        utc_time = SimpleNamespace(utcnow=lambda: utc + timedelta(seconds=clock.now - baseline))
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.modbus_client._utcnow", utc_time.utcnow
        )
        monkeypatch.setattr("custom_components.meltem_ventilation.read_health.dt_util", utc_time)
        async with real_client_coordinator(
            hass, *rooms, max_requests_per_second=rate, client_max_requests_per_second=rate
        ) as (
            coordinator,
            client,
            link,
            _,
        ):
            writes: list[WriteEvent] = []
            for room in rooms:
                link.for_unit(room.slave).holding.update(
                    {REGISTER_EXTRACT_AIR_FLOW: [30, 30], REGISTER_MODE_STATUS: [3, 60, 0]}
                )
                link.for_unit(room.slave).on_write(writes.append)
            slaves = {link.for_unit(slave): slave for slave in range(1, 8)}
            link.for_unit(1).holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = len(rooms)
            reads: list[tuple[float, int, int]] = []
            original_read = MockModbusUnit.read_holding_registers

            async def _read(unit: MockModbusUnit, address: int, count: int) -> list[int]:
                reads.append((clock.now, slaves[unit], address))
                return await original_read(unit, address, count)

            monkeypatch.setattr(MockModbusUnit, "read_holding_registers", _read)
            snapshots: list[dict[str, RoomState]] = []
            remove_listener = coordinator.async_add_listener(
                lambda: snapshots.append(coordinator.safe_data)
            )
            try:
                await client.async_validate_gateway()
                await coordinator.async_refresh()

                assert len(snapshots) == 1
                assert set(snapshots[0]) == {"unit_2"}
                assert snapshots[0]["unit_2"].supply_air_flow == 30
                assert snapshots[0]["unit_2"].error_status is None
                assert coordinator.data_health_attributes("unit_2")["status"]["stale"] is None
                status_description = next(
                    description
                    for description in BINARY_SENSOR_DESCRIPTIONS
                    if description.key == "error_status"
                )
                status_sensor = MeltemBinarySensorEntity(coordinator, rooms[0], status_description)
                assert not status_sensor.available
                health_sensor = MeltemDataHealthBinarySensor(coordinator, rooms[0])
                assert health_sensor.is_on is False
                status_attributes = health_sensor.extra_state_attributes["status"]
                assert isinstance(status_attributes, Mapping)
                assert status_attributes["stale"] is None

                steps = 0
                while has_startup_jobs(coordinator):
                    clock.now += coordinator.next_poll_delay
                    await coordinator.async_refresh()
                    steps += 1
                    assert steps < 100

                assert coordinator.state_room_count == 6
                for job in coordinator.poll_jobs:
                    job.next_due = (
                        0.0 if job.room_key == "unit_2" and job.key == "status" else float("inf")
                    )
                clock.now += 1 / rate
                allow_next_read(coordinator)
                await coordinator.async_refresh()
                with patch.object(status_sensor, "async_write_ha_state"):
                    status_sensor._handle_coordinator_update()
                assert status_sensor.available
                assert all(
                    state.error_status is False
                    and state.operating_hours is None
                    and state.software_version == 0
                    for state in coordinator.safe_data.values()
                )
                assert all(
                    later[0] - earlier[0] >= 1 / rate - 1e-8
                    for earlier, later in itertools.pairwise(reads)
                )
                assert all(
                    len(set(later) - set(earlier)) <= 1
                    for earlier, later in itertools.pairwise(snapshots)
                )
                assert not writes
            finally:
                remove_listener()

    async def test_mode_refusal_is_flagged_without_recounting_during_startup_backoff(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, clock: SimpleNamespace
    ) -> None:
        _bind_modbus_clock(monkeypatch, clock)
        async with real_client_coordinator(hass, ROOM_1, max_requests_per_second=2.0) as (
            coordinator,
            _,
            link,
            _,
        ):
            unit = link.for_unit(ROOM_1.slave)
            unit.holding[REGISTER_EXTRACT_AIR_FLOW] = [30, 30]
            unit.fail_read(REGISTER_MODE_STATUS, IllegalDataAddressError())

            await coordinator.async_refresh()
            # Periodic flow runs while mode_status is still in its 30 s refusal backoff.
            clock.now += 11.0
            await coordinator.async_refresh()
            # The third refresh advances startup, then periodic flow runs again before backoff ends.
            clock.now += coordinator.next_poll_delay
            await coordinator.async_refresh()
            clock.now += 11.0
            await coordinator.async_refresh()

            assert coordinator.last_update_success
            assert coordinator.safe_data["unit_1"].supply_air_flow == 30
            assert coordinator.read_group_available("unit_1", "flow")
            mode_health = coordinator.safe_data["unit_1"].read_health_for("flow_control")
            assert mode_health.consecutive_failures == 1
            assert mode_health.last_error is not None
            # The refused map is never delivered, so Read health flags it right away
            # instead of waiting for the backed-off retries.
            assert coordinator.data_health_attributes("unit_1")["flow_control"]["stale"] is True
            assert MeltemDataHealthBinarySensor(coordinator, ROOM_1).is_on is True

    @pytest.mark.parametrize(
        ("error", "backoff_seconds"),
        [
            # Three unanswered jobs in a row slow down polling of the whole gateway.
            (ModbusTimeoutError("silent"), TRANSPORT_BACKOFF_START_SECONDS),
            (ModbusProtocolError("invalid response"), TRANSPORT_BACKOFF_START_SECONDS),
            # A unit that refuses reads still answers, so the link is healthy.
            (IllegalDataAddressError(), None),
            (GatewayPathUnavailableError(), None),
            (GatewayTargetError(), None),
        ],
    )
    async def test_real_client_failures_mark_room_unavailable_and_back_off_without_an_answer(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        clock: SimpleNamespace,
        error: Exception,
        backoff_seconds: float | None,
    ) -> None:
        _bind_modbus_clock(monkeypatch, clock)
        async with real_client_coordinator(hass, ROOM_1, max_requests_per_second=10.0) as (
            coordinator,
            client,
            link,
            _,
        ):
            unit = link.for_unit(ROOM_1.slave)
            unit.holding.update(
                {REGISTER_EXTRACT_AIR_FLOW: [30, 30], REGISTER_MODE_STATUS: [3, 60, 0]}
            )

            await coordinator.async_refresh()
            assert coordinator.room_available("unit_1") is True

            unit.fail_requests(error)
            for attempt in range(ROOM_UNAVAILABLE_AFTER_FAILURES):
                assert coordinator.room_available("unit_1") is True, attempt
                set_jobs_due(coordinator, 0.0)
                allow_next_read(coordinator)
                await run_tick(coordinator)
                # The read pause after an unanswered request has to end first.
                clock.now += TRANSPORT_READ_RECOVERY_SECONDS

            assert coordinator.room_available("unit_1") is False
            assert coordinator.last_job_error is not None
            assert client.read_quarantined(ROOM_1.slave) is isinstance(
                error, (ModbusTimeoutError, ModbusProtocolError)
            )
            assert coordinator.backoff_seconds == backoff_seconds

    async def test_balanced_target_readback_persists_across_coarse_status_polls(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        async with real_client_coordinator(hass, ROOM_1, max_requests_per_second=10.0) as (
            coordinator,
            _,
            link,
            _,
        ):
            unit = link.for_unit(ROOM_1.slave)
            unit.holding.update(
                {
                    REGISTER_EXTRACT_AIR_FLOW: [65, 65],
                    REGISTER_MODE_STATUS: [3, 206, 0],
                    REGISTER_CURRENT_LEVEL: [130],
                }
            )
            coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (65, 65))

            await coordinator.async_refresh()
            assert write_status(coordinator, "airflow_levels") == "confirmed"
            assert coordinator.effective_levels("unit_1") == (65, 65)

            clock.now += 11.0
            skip_startup(coordinator)
            _poll_job(coordinator, "flow").next_due = 0.0
            allow_next_read(coordinator)
            await run_tick(coordinator)

            assert coordinator.effective_levels("unit_1") == (65, 65)


class TestAsyncUpdateData:
    @pytest.mark.parametrize("job_due", [False, True])
    @pytest.mark.parametrize("fail_at_clock", [False, True])
    async def test_optional_gateway_reads_run_in_order_under_lock(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        clock: SimpleNamespace,
        job_due: bool,
        fail_at_clock: bool,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        set_jobs_due(coordinator, 0.0 if job_due else clock.now + 9999.0)
        events: list[str] = []
        read_room = client.read_room

        async def record_room_read(
            room: RoomConfig,
            previous_state: RoomState,
            refresh_plan: RefreshPlan,
            *,
            disabled_entities: frozenset[str] = frozenset(),
        ) -> RoomRead:
            assert coordinator._gateway_lock.locked()
            events.append("room")
            return await read_room(
                room, previous_state, refresh_plan, disabled_entities=disabled_entities
            )

        async def record_gateway_read(name: str) -> None:
            assert coordinator._gateway_lock.locked()
            events.append(name)
            if name == "utc_clock" and fail_at_clock:
                raise RuntimeError("clock failed")

        monkeypatch.setattr(client, "read_room", record_room_read)
        for name, read in coordinator.optional_gateway_reads.items():
            monkeypatch.setattr(read, "async_read_if_due", partial(record_gateway_read, name))

        try:
            if fail_at_clock:
                with pytest.raises(RuntimeError, match="clock failed"):
                    await run_tick(coordinator)
            else:
                await run_tick(coordinator)

            assert events == (["room"] if job_due else []) + (
                ["uptime", "utc_clock"]
                if fail_at_clock
                else ["uptime", "utc_clock", "connected_devices", "rf_statistics", "unit_list"]
            )
            assert not coordinator._gateway_lock.locked()
        finally:
            await coordinator.async_shutdown()

    async def test_empty_data_triggers_one_startup_job(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        coordinator.data = {}

        data = await run_tick(coordinator)

        assert data == {"unit_1": client.next_read_state}
        assert client.read_calls == [("unit_1", AIRFLOW_REFRESH_PLAN)]

    async def test_existing_data_runs_one_incremental_job(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        set_jobs_due(coordinator, 0.0)

        await run_tick(coordinator)

        assert len(client.read_calls) == 1
        assert client.read_calls[0][1] != RefreshPlan()

    async def test_no_due_job_returns_existing_data(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        existing = {"unit_1": RoomState(target_level=99)}
        coordinator.data = existing
        set_jobs_due(coordinator, clock.now + 9999.0)

        assert await run_tick(coordinator) is existing
        assert client.read_calls == []

    async def test_total_startup_outage_raises_update_failed(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, ROOM_1, ROOM_2)
        coordinator.data = {}
        client.fail_rooms = {"unit_1", "unit_2"}

        with pytest.raises(UpdateFailed) as err:
            await run_tick(coordinator)

        assert err.value.translation_domain == DOMAIN
        assert err.value.translation_key == "gateway_communication_failed"

    async def test_incremental_transport_failure_keeps_cached_state(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        client.fail_rooms = {"unit_1"}
        set_jobs_due(coordinator, 0.0)

        data = await run_tick(coordinator)

        assert data["unit_1"].target_level == 10
        assert data["unit_1"].read_health_for("flow").last_error == "boom: unit_1"


class TestSchedulerWakeups:
    async def test_idle_tick_sleeps_until_the_next_job_is_due(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, _ = build_polling_coordinator(hass)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        set_jobs_due(coordinator, clock.now + 30.0)

        await run_tick(coordinator)

        assert coordinator.next_poll_delay == pytest.approx(30.0)

    async def test_next_tick_never_undercuts_the_request_rate(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, _ = build_polling_coordinator(hass, max_requests_per_second=2.0)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        set_jobs_due(coordinator, clock.now - 1.0)

        await run_tick(coordinator)

        assert coordinator.next_poll_delay == 0.5

    def test_next_tick_waits_exactly_until_the_next_due_job(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, _ = build_polling_coordinator(hass)
        skip_startup(coordinator)
        due_in = 3.0
        set_jobs_due(coordinator, clock.now + due_in)

        coordinator._schedule_next_tick()

        assert coordinator.next_poll_delay == pytest.approx(due_in)

    async def test_jobs_respect_the_request_rate_cap(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        set_jobs_due(coordinator, 0.0)

        await run_tick(coordinator)
        await run_tick(coordinator)

        assert len(client.read_calls) == 1

    async def test_post_write_reads_count_against_the_request_rate_cap(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        set_jobs_due(coordinator, 0.0)

        await refresh_room_after_write(coordinator, ROOM_1)
        await run_tick(coordinator)

        assert len(client.read_calls) == 1

    def test_backoff_interval_survives_rescheduling(self, hass: HomeAssistant) -> None:
        coordinator, _ = build_polling_coordinator(hass)
        while coordinator.backoff_seconds != TRANSPORT_BACKOFF_MAX_SECONDS:
            record_transport_failure(coordinator)
        assert coordinator.next_poll_delay == TRANSPORT_BACKOFF_MAX_SECONDS

        coordinator._schedule_next_tick()

        assert coordinator.next_poll_delay == TRANSPORT_BACKOFF_MAX_SECONDS

    async def test_silent_room_recovery_restores_normal_flow_interval(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        skip_startup(coordinator)
        client.silent_seconds_by_slave[ROOM_1.slave] = 180.0
        flow = _poll_job(coordinator, "flow")
        status = _poll_job(coordinator, "status")
        set_jobs_due(coordinator, clock.now + 3600.0)
        flow.next_due = clock.now
        orig_read = client.read_room

        async def _recover(
            room: RoomConfig,
            previous_state: RoomState,
            refresh_plan: RefreshPlan,
            *,
            disabled_entities: frozenset[str] = frozenset(),
        ) -> RoomRead:
            client.silent_seconds_by_slave[room.slave] = 0.0
            return await orig_read(
                room, previous_state, refresh_plan, disabled_entities=disabled_entities
            )

        try:
            with patch.object(client, "read_room", side_effect=_recover):
                await run_tick(coordinator)

            assert flow.next_due == pytest.approx(clock.now + flow.interval_seconds)

            # Recovering on another job (e.g. status) also un-stretches a stretched flow job.
            client.silent_seconds_by_slave[ROOM_1.slave] = 180.0
            flow.next_due = clock.now + 60.0
            status.next_due = clock.now
            allow_next_read(coordinator)
            with patch.object(client, "read_room", side_effect=_recover):
                await run_tick(coordinator)

            assert flow.next_due == pytest.approx(clock.now + flow.interval_seconds)
        finally:
            await coordinator.async_shutdown()

    async def test_quarantined_slow_job_retries_after_recovery_without_burning_rate_slot(
        self, hass: HomeAssistant, clock: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        _bind_modbus_clock(monkeypatch, clock)
        async with real_client_coordinator(
            hass,
            ROOM_1,
            ROOM_2,
            max_requests_per_second=0.5,
            client_max_requests_per_second=1000.0,
        ) as (coordinator, client, link, _):
            unit_1 = link.for_unit(ROOM_1.slave)
            unit_2 = link.for_unit(ROOM_2.slave)
            unit_1.fail_read(REGISTER_EXTRACT_AIR_FLOW, ModbusTimeoutError("silent"))
            unit_2.holding.update(
                {REGISTER_EXTRACT_AIR_FLOW: [30, 30], REGISTER_MODE_STATUS: [3, 60, 0]}
            )
            coordinator.data = {
                "unit_1": RoomState(target_level=30),
                "unit_2": RoomState(target_level=30),
            }
            skip_startup(coordinator)
            # Trigger a 5 s read quarantine on unit_1.
            await client.read_room(ROOM_1, RoomState(), AIRFLOW_REFRESH_PLAN)
            assert client.read_quarantined(ROOM_1.slave)

            set_jobs_due(coordinator, clock.now + 9999.0)
            hours_1 = _poll_job(coordinator, "hours", "unit_1")
            flow_2 = _poll_job(coordinator, "flow", "unit_2")
            hours_1.next_due = clock.now
            flow_2.next_due = clock.now + 0.1
            previous_stamp = clock.now - 10.0
            coordinator._scheduler.last_read_started = previous_stamp

            await run_tick(coordinator)

            # Slow job retries after quarantine instead of 3600 s, and did not consume a rate slot.
            assert hours_1.next_due == pytest.approx(clock.now + TRANSPORT_READ_RECOVERY_SECONDS)
            assert coordinator._scheduler.last_read_started == previous_stamp

            clock.now += 0.1
            updated = await run_tick(coordinator)
            assert updated["unit_2"].supply_air_flow == 30

    async def test_optional_gateway_reads_skipped_during_gateway_backoff(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        skip_startup(coordinator)
        set_jobs_due(coordinator, clock.now + 9999.0)
        coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", True)
        start_backoff(coordinator)
        assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS

        try:
            # Idle tick during backoff must not hammer the gateway with optional reads.
            await run_tick(coordinator)
            assert client.uptime_calls == 0

            # A skipped room job during backoff also skips optional reads.
            flow = _poll_job(coordinator, "flow")
            flow.next_due = clock.now
            with patch.object(
                client,
                "read_room",
                return_value=RoomRead(coordinator.data["unit_1"], ReadJobOutcome()),
            ):
                await run_tick(coordinator)
            assert client.uptime_calls == 0

            # Once a room job succeeds, backoff clears and optional reads run again.
            flow.next_due = clock.now
            allow_next_read(coordinator)
            await run_tick(coordinator)
            assert coordinator.backoff_seconds is None
            assert client.uptime_calls == 1
        finally:
            await coordinator.async_shutdown()


class TestJobScheduling:
    def test_jobs_of_one_group_are_staggered_across_rooms(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_polling_coordinator(hass, ROOM_1, ROOM_2)

        first, second = (job for job in coordinator.poll_jobs if job.key == "flow")

        assert second.next_due > first.next_due

    @pytest.mark.parametrize(
        ("supported_entity_keys", "needed_jobs"),
        [
            (None, {group.key for group in JOB_GROUPS}),
            (frozenset({"extract_air_flow"}), {"flow"}),
            (frozenset({"error_status"}), {"status"}),
        ],
        ids=("unfiltered", "airflow-only", "status-only"),
    )
    def test_room_only_needs_jobs_for_its_entities(
        self,
        supported_entity_keys: frozenset[str] | None,
        needed_jobs: set[str],
    ) -> None:
        room = replace(ROOM_1, supported_entity_keys=supported_entity_keys)

        assert {group.key for group in JOB_GROUPS if room_needs_job(room, group)} == needed_jobs


class TestPostWriteRefresh:
    async def test_refresh_after_write_updates_data(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        client.next_read_state = RoomState(target_level=50, extract_air_flow=50, supply_air_flow=50)

        await refresh_room_after_write(coordinator, ROOM_1)

        assert coordinator.data["unit_1"].target_level == 50

    async def test_refresh_after_write_waits_for_the_request_rate_slot(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, max_requests_per_second=0.5)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        coordinator._scheduler.last_read_started = clock.now

        waiting = asyncio.Event()
        resume = asyncio.Event()
        delays: list[float] = []

        async def _sleep(seconds: float) -> None:
            delays.append(seconds)
            waiting.set()
            await resume.wait()

        with patch(SLEEP_PATCH, new=_sleep):
            task = asyncio.create_task(refresh_room_after_write(coordinator, ROOM_1))
            await waiting.wait()
            assert client.read_calls == []
            resume.set()
            await task

        assert delays == [pytest.approx(2.0)]
        assert len(client.read_calls) == 1

    async def test_refresh_after_write_reads_once(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        stale = RoomState(target_level=10, extract_air_flow=10, supply_air_flow=10)

        with patch.object(client, "read_room", return_value=make_read_result(stale)) as read_mock:
            await refresh_room_after_write(coordinator, ROOM_1)

        assert read_mock.call_count == 1
        assert coordinator.data["unit_1"].target_level == 10

    async def test_refresh_after_write_failure_keeps_cached_data(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        client.fail_rooms = {"unit_1"}

        await refresh_room_after_write(coordinator, ROOM_1)

        assert coordinator.data["unit_1"].target_level == 10
        assert coordinator.data["unit_1"].read_health_for("flow").consecutive_failures == 1

    async def test_successful_post_write_readback_clears_gateway_backoff(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_with_fresh_airflow(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        start_backoff(coordinator)
        assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS

        await refresh_room_after_write(coordinator, ROOM_1)

        assert coordinator.backoff_seconds is None

    async def test_successful_post_write_readback_recovers_unavailable_room(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        state = RoomState(target_level=42)
        coordinator.data = {"unit_1": state}
        client.next_read_state = state
        runtime = coordinator.room_runtime("unit_1")
        runtime.read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
        runtime.unavailable_logged = True
        client.silent_seconds_by_slave[ROOM_1.slave] = 180.0
        flow = _poll_job(coordinator, "flow")
        flow.next_due = clock.now + 60.0
        assert not coordinator.room_available("unit_1")

        notified: list[bool] = []
        coordinator.async_add_listener(
            lambda: notified.append(coordinator.room_available("unit_1"))
        )
        orig_read = client.read_room

        async def _recover(
            room: RoomConfig,
            previous_state: RoomState,
            refresh_plan: RefreshPlan,
            *,
            disabled_entities: frozenset[str] = frozenset(),
        ) -> RoomRead:
            client.silent_seconds_by_slave[room.slave] = 0.0
            return await orig_read(
                room, previous_state, refresh_plan, disabled_entities=disabled_entities
            )

        try:
            with (
                patch.object(client, "read_room", side_effect=_recover),
                caplog.at_level(logging.INFO, logger=_COORDINATOR_LOGGER),
            ):
                await refresh_room_after_write(coordinator, ROOM_1)

            assert runtime.read_failures == 0
            assert not runtime.unavailable_logged
            assert coordinator.room_available("unit_1")
            assert flow.next_due == pytest.approx(clock.now + flow.interval_seconds)
            assert notified == [True]
            assert [r.message for r in caplog.records if r.levelno == logging.INFO] == [
                "Meltem room unit_1 reachable again"
            ]
        finally:
            await coordinator.async_shutdown()

    async def test_post_write_readback_during_read_pause_stays_pending_and_reschedules(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        clock: SimpleNamespace,
    ) -> None:
        _bind_modbus_clock(monkeypatch, clock)
        cumulative = await CumulativeDiagnostics.async_create(hass, "quarantine-entry")
        async with real_client_coordinator(
            hass,
            ROOM_2,
            max_requests_per_second=100.0,
            port="/dev/ttyACM0",
            cumulative_diagnostics=cumulative,
        ) as (coordinator, client, link, _):
            unit = link.for_unit(ROOM_2.slave)
            unit.holding.update(
                {
                    REGISTER_EXTRACT_AIR_FLOW: [30, 30],
                    REGISTER_MODE_STATUS: [3, 60, 0],
                    REGISTER_HUMIDITY_STARTING_POINT: [60, 10, 60, 800, 10, 60],
                }
            )
            skip_startup(coordinator)
            settings_job = _poll_job(coordinator, "control_settings")
            settings_job.next_due = clock.now + 3600.0
            coordinator.data = {
                ROOM_2.key: (
                    await client.read_room(
                        ROOM_2, RoomState(), RefreshPlan.only(refresh_control_settings=True)
                    )
                ).state
            }

            unit.fail_read(REGISTER_EXTRACT_AIR_TEMPERATURE, ModbusTimeoutError("silent"))
            await client.read_room(
                ROOM_2, coordinator.data[ROOM_2.key], RefreshPlan.only(refresh_temperatures=True)
            )

            clock.now += 1.0
            unit.holding[REGISTER_HUMIDITY_STARTING_POINT] = [55, 10, 60, 800, 10, 60]
            await coordinator.async_set_control_setting(ROOM_2.key, "humidity_starting_point", 55)

            assert write_status(coordinator, HUMIDITY_START_WRITE, ROOM_2.key) == "pending"
            assert cumulative.write_issues == 0
            assert not coordinator.data_health_stale(ROOM_2.key)
            assert settings_job.next_due == pytest.approx(
                clock.now + TRANSPORT_READ_RECOVERY_SECONDS
            )

            clock.now += TRANSPORT_READ_RECOVERY_SECONDS
            for job in coordinator.poll_jobs:
                if job is not settings_job:
                    job.next_due = clock.now + 3600.0
            allow_next_read(coordinator)
            await coordinator.async_refresh()

            assert coordinator.data[ROOM_2.key].humidity_starting_point == 55
            assert write_status(coordinator, HUMIDITY_START_WRITE, ROOM_2.key) == "confirmed"

    async def test_failed_flow_write_during_read_pause_marks_airflow_uncertain(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        read_at = dt_util.utcnow()
        coordinator.data = {
            "unit_1": with_health(
                RoomState(
                    operation_mode="manual",
                    target_level=40,
                    supply_air_flow=40,
                    extract_air_flow=40,
                ),
                ("flow", "flow_control"),
                read_ok(read_at),
            )
        }
        flow_job = _poll_job(coordinator, "flow")
        flow_job.next_due = clock.now + 600.0
        with (
            patch.object(
                client, "write_preset_mode", side_effect=MeltemModbusError("apply timed out")
            ),
            patch.object(
                client,
                "read_room",
                return_value=RoomRead(coordinator.data["unit_1"], ReadJobOutcome()),
            ),
            pytest.raises(HomeAssistantError),
        ):
            await coordinator.async_set_preset_mode("unit_1", "high")

        assert coordinator.flow_write_uncertain("unit_1")
        assert coordinator.effective_levels("unit_1") == (None, None)
        assert flow_job.next_due == pytest.approx(clock.now + TRANSPORT_READ_RECOVERY_SECONDS)

    async def test_failed_write_on_lost_connection_skips_second_network_read(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        read_at = dt_util.utcnow()
        coordinator.data = {
            "unit_1": RoomState(operation_mode="manual", target_level=40).with_read_health(
                "flow_control", read_ok(read_at)
            )
        }
        with (
            patch.object(
                client, "write_preset_mode", side_effect=MeltemConnectionError("bridge down")
            ),
            patch.object(client, "read_room") as read_mock,
            pytest.raises(HomeAssistantError),
        ):
            await coordinator.async_set_preset_mode("unit_1", "high")

        read_mock.assert_not_called()
        assert (
            coordinator.data["unit_1"].read_health_for("flow_control").last_error == "bridge down"
        )

    async def test_soft_failed_post_write_readback_during_outage_keeps_failure_state(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, allow_writes=True)
        coordinator.data = {"unit_1": RoomState(operation_mode="manual", target_level=40)}
        coordinator.last_update_success = False
        failed_state = RoomState(operation_mode="manual", target_level=40).with_read_health(
            "flow",
            ReadHealth(
                last_attempt=dt_util.utcnow(),
                consecutive_failures=1,
                last_error="timeout",
                last_error_timed_out=True,
            ),
        )
        with patch.object(
            client,
            "read_room",
            return_value=make_read_result(failed_state, failed={"flow": "timeout"}, answered=False),
        ):
            await refresh_room_after_write(coordinator, ROOM_1)

        assert coordinator.last_update_success is False
        assert coordinator.safe_data["unit_1"].read_health_for("flow").last_error == "timeout"

    async def test_post_write_readback_during_failed_startup_preserves_and_recovers_startup_state(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, allow_writes=True)
        client.fail_rooms = {"unit_1"}
        try:
            await coordinator.async_refresh()
            assert coordinator.data is None
            assert coordinator.last_update_success is False
            assert coordinator._startup_states

            # A failed post-write readback during failed startup updates _startup_states,
            # leaving coordinator.data as None and last_update_success False.
            await refresh_room_after_write(coordinator, ROOM_1)
            assert coordinator.data is None
            assert coordinator.last_update_success is False
            assert (
                coordinator._startup_states["unit_1"].read_health_for("flow").consecutive_failures
                == 2
            )

            # A successful post-write readback with real data clears _startup_states so a
            # subsequent idle tick does not raise UpdateFailed.
            client.fail_rooms.clear()
            clock.now += 10.0
            await refresh_room_after_write(coordinator, ROOM_1)
            assert coordinator.last_update_success is True
            assert coordinator.safe_data["unit_1"].has_data
            assert coordinator._startup_states == {}

            set_jobs_due(coordinator, clock.now + 9999.0)
            await coordinator.async_refresh()
            assert coordinator.last_update_success is True
        finally:
            await coordinator.async_shutdown()

    async def test_quarantined_post_write_readback_does_not_burn_rate_slot(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, max_requests_per_second=0.5)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        previous_stamp = clock.now - 10.0
        coordinator._scheduler.last_read_started = previous_stamp

        try:
            with patch.object(
                client,
                "read_room",
                return_value=RoomRead(coordinator.data["unit_1"], ReadJobOutcome()),
            ):
                attempted = await refresh_room_after_write(coordinator, ROOM_1)

            assert attempted is False
            assert coordinator._scheduler.last_read_started == previous_stamp
        finally:
            await coordinator.async_shutdown()

    async def test_optional_read_error_after_room_job_preserves_job_completion_and_recovery(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        skip_startup(coordinator)
        start_backoff(coordinator)
        assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS
        flow = _poll_job(coordinator, "flow")
        set_jobs_due(coordinator, clock.now + 9999.0)
        flow.next_due = clock.now
        allow_next_read(coordinator)
        coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", True)

        async def _boom() -> int:
            raise RuntimeError("optional boom")

        monkeypatch.setattr(client, "async_read_gateway_uptime", _boom)

        try:
            with pytest.raises(RuntimeError, match="optional boom"):
                await run_tick(coordinator)

            assert coordinator.backoff_seconds is None
            assert flow.next_due > clock.now
        finally:
            await coordinator.async_shutdown()

    def test_poll_jobs_setter_keeps_scheduler_in_sync(self, hass: HomeAssistant) -> None:
        coordinator, _ = build_polling_coordinator(hass)
        flow_only = [job for job in coordinator.poll_jobs if job.key == "flow"]
        coordinator.poll_jobs = flow_only
        assert coordinator.poll_jobs is coordinator._scheduler.jobs
        assert coordinator._scheduler.jobs == flow_only

    async def test_reset_cumulative_diagnostics_notifies_frontend_even_on_flush_error(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, _ = build_polling_coordinator(hass)
        try:
            with patch(
                "custom_components.meltem_ventilation.coordinator.async_notify_frontend_update"
            ) as notify_fe:
                # No-op when cumulative diagnostics are absent.
                await coordinator.async_reset_cumulative_diagnostics()
                notify_fe.assert_not_called()

                diagnostics = await CumulativeDiagnostics.async_create(hass, "reset-err-entry")
                coordinator.cumulative_diagnostics = diagnostics
                with (
                    patch.object(diagnostics, "async_flush", side_effect=OSError("disk full")),
                    pytest.raises(OSError, match="disk full"),
                ):
                    await coordinator.async_reset_cumulative_diagnostics()

                notify_fe.assert_called_once_with(
                    hass, entry_id=coordinator.entry_id, topic="diagnostics"
                )
        finally:
            await coordinator.async_shutdown()

    async def test_unchanged_post_write_refresh_scopes_pending_confirmation_timeout_notification(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, ROOM_1, ROOM_2)
        state = RoomState(target_level=42)
        coordinator.data = {"unit_1": state, "unit_2": state}
        client.next_read_state = state
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (60, 60))
        confirmation = coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"]
        assert confirmation.started_monotonic is not None
        coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"] = replace(
            confirmation,
            started_monotonic=confirmation.started_monotonic
            - (WRITE_CONFIRMATION_TIMEOUT_SECONDS + 1),
        )
        seen: list[tuple[bool, bool]] = []
        coordinator.async_add_listener(
            lambda: seen.append(
                (coordinator.room_updated("unit_1"), coordinator.room_updated("unit_2"))
            )
        )

        try:
            await refresh_room_after_write(coordinator, ROOM_1)

            assert seen == [(True, False)]
        finally:
            await coordinator.async_shutdown()


class TestTickInterval:
    @pytest.mark.parametrize(
        ("max_requests_per_second", "interval_seconds"), [(2.0, 0.5), (0.2, 5.0)]
    )
    def test_initial_interval_follows_the_request_rate(
        self,
        hass: HomeAssistant,
        max_requests_per_second: float,
        interval_seconds: float,
    ) -> None:
        coordinator, _ = build_polling_coordinator(
            hass, max_requests_per_second=max_requests_per_second
        )

        assert coordinator.next_poll_delay == interval_seconds
        assert not coordinator.poll_scheduled


class TestListenerScope:
    async def test_a_read_job_only_updates_the_entities_of_its_unit(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, ROOM_1, ROOM_2)
        seen: list[tuple[bool, bool]] = []
        coordinator.async_add_listener(
            lambda: seen.append(
                (coordinator.room_updated("unit_1"), coordinator.room_updated("unit_2"))
            )
        )

        try:
            await coordinator.async_refresh()
            clock.now += coordinator.next_poll_delay
            await coordinator.async_refresh()
            client.fresh_read_groups = ("flow",)
            await refresh_room_after_write(coordinator, ROOM_1)

            assert client.read_calls[:2] == [
                ("unit_1", AIRFLOW_REFRESH_PLAN),
                ("unit_2", AIRFLOW_REFRESH_PLAN),
            ]
            assert seen[:3] == [(True, False), (False, True), (True, False)]
            # Outside a scoped update, every unit counts as updated.
            assert coordinator.room_updated("unit_1")
            assert coordinator.room_updated("unit_2")
        finally:
            await coordinator.async_shutdown()

    async def test_an_update_after_a_failure_reaches_every_unit(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, ROOM_1, ROOM_2)
        seen: list[tuple[bool, bool]] = []
        coordinator.async_add_listener(
            lambda: seen.append(
                (coordinator.room_updated("unit_1"), coordinator.room_updated("unit_2"))
            )
        )
        client.fail_rooms = {"unit_1"}

        try:
            await coordinator.async_refresh()
            assert not coordinator.last_update_success
            client.fail_rooms = set()
            clock.now += coordinator.next_poll_delay
            await coordinator.async_refresh()

            assert coordinator.last_update_success
            assert seen == [(True, True), (True, True)]
        finally:
            await coordinator.async_shutdown()

    async def test_multi_room_update_notifies_each_affected_room_without_wildcard(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, ROOM_1, ROOM_2)
        coordinator.data = {
            "unit_1": RoomState(target_level=30),
            "unit_2": RoomState(target_level=30),
        }
        client.fresh_read_groups = ("flow", "flow_control")
        skip_startup(coordinator)
        set_jobs_due(coordinator, clock.now + 99_999)
        _poll_job(coordinator, "flow", "unit_1").next_due = clock.now
        coordinator.set_external_input_enabled("unit_2", "external_input_level", True)

        try:
            with patch(
                "custom_components.meltem_ventilation.coordinator.async_notify_frontend_update"
            ) as notify_fe:
                await coordinator.async_refresh()

            assert [
                (call.kwargs["room_key"], call.kwargs["topic"]) for call in notify_fe.call_args_list
            ] == [("unit_1", "flow"), ("unit_2", "settings")]
        finally:
            await coordinator.async_shutdown()

    async def test_time_dependent_diagnostics_share_one_timer(self, hass: HomeAssistant) -> None:
        coordinator, _ = build_polling_coordinator(hass)
        calls: list[str] = []

        try:
            with patch(
                "custom_components.meltem_ventilation.coordinator.async_track_time_interval",
                wraps=async_track_time_interval,
            ) as track:
                remove_first = coordinator.async_add_diagnostic_listener(lambda: calls.append("a"))
                remove_second = coordinator.async_add_diagnostic_listener(lambda: calls.append("b"))
                assert track.call_count == 1

                async_fire_time_changed(hass, dt_util.utcnow() + LOCAL_DIAGNOSTIC_REFRESH_INTERVAL)
                await hass.async_block_till_done()
                assert calls == ["a", "b"]

                remove_first()
                async_fire_time_changed(
                    hass, dt_util.utcnow() + 2 * LOCAL_DIAGNOSTIC_REFRESH_INTERVAL
                )
                await hass.async_block_till_done()
                assert calls == ["a", "b", "b"]

                remove_second()
                async_fire_time_changed(
                    hass, dt_util.utcnow() + 3 * LOCAL_DIAGNOSTIC_REFRESH_INTERVAL
                )
                await hass.async_block_till_done()
                assert calls == ["a", "b", "b"]

                coordinator.async_add_diagnostic_listener(lambda: None)()
                assert track.call_count == 2
        finally:
            await coordinator.async_shutdown()

    async def test_cumulative_diagnostic_listeners_share_one_timer_and_reset_hook(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, _ = build_polling_coordinator(hass)
        diagnostics = await CumulativeDiagnostics.async_create(hass, "cum-timer-entry")
        coordinator.cumulative_diagnostics = diagnostics
        calls: list[str] = []

        try:
            with patch(
                "custom_components.meltem_ventilation.coordinator.async_track_time_interval",
                wraps=async_track_time_interval,
            ) as track:
                remove_first = coordinator.async_add_cumulative_diagnostic_listener(
                    lambda: calls.append("a")
                )
                remove_second = coordinator.async_add_cumulative_diagnostic_listener(
                    lambda: calls.append("b")
                )
                assert track.call_count == 1

                async_fire_time_changed(
                    hass, dt_util.utcnow() + CUMULATIVE_DIAGNOSTIC_REFRESH_INTERVAL
                )
                await hass.async_block_till_done()
                assert calls == ["a", "b"]

                await diagnostics.async_reset()
                assert calls == ["a", "b", "a", "b"]

                remove_first()
                await diagnostics.async_reset()
                assert calls == ["a", "b", "a", "b", "b"]

                remove_second()
                await diagnostics.async_reset()
                assert calls == ["a", "b", "a", "b", "b"]

            coordinator.cumulative_diagnostics = None
            coordinator.async_add_cumulative_diagnostic_listener(lambda: None)()
        finally:
            diagnostics.close()
            await coordinator.async_shutdown()

    async def test_shutdown_cancels_shared_diagnostic_timers_and_clears_listeners(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, _ = build_polling_coordinator(hass)
        diag_calls: list[str] = []
        cum_calls: list[str] = []

        remove_diag = coordinator.async_add_diagnostic_listener(lambda: diag_calls.append("diag"))
        remove_cum = coordinator.async_add_cumulative_diagnostic_listener(
            lambda: cum_calls.append("cum")
        )
        try:
            assert coordinator._diagnostic_timers._remove_timer is not None
            assert coordinator._cumulative_diagnostic_timers._remove_timer is not None

            await coordinator.async_shutdown()

            assert coordinator._diagnostic_timers._remove_timer is None
            assert coordinator._cumulative_diagnostic_timers._remove_timer is None
            assert not coordinator._diagnostic_timers._listeners
            assert not coordinator._cumulative_diagnostic_timers._listeners

            # Advancing past both intervals fires neither listener,
            # and late unsub calls are safe no-ops.
            async_fire_time_changed(
                hass,
                dt_util.utcnow()
                + max(LOCAL_DIAGNOSTIC_REFRESH_INTERVAL, CUMULATIVE_DIAGNOSTIC_REFRESH_INTERVAL),
            )
            await hass.async_block_till_done()
            assert diag_calls == []
            assert cum_calls == []
            remove_diag()
            remove_cum()
        finally:
            await coordinator.async_shutdown()


class TestPollScheduler:
    async def test_each_tick_schedules_the_next_one_after_the_planned_delay(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, max_requests_per_second=0.2)

        try:
            await coordinator.async_poll()

            assert client.read_calls == [("unit_1", AIRFLOW_REFRESH_PLAN)]
            assert coordinator.poll_scheduled
            delay = coordinator.next_poll_delay
            assert delay == 5.0
            clock.now += delay
            async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=delay - 1.0))
            await hass.async_block_till_done()
            assert len(client.read_calls) == 1

            async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=delay + 0.1))
            await hass.async_block_till_done()
            assert len(client.read_calls) == 2
            assert coordinator.poll_scheduled
        finally:
            await coordinator.async_shutdown()

    async def test_a_new_request_rate_moves_a_waiting_tick(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, _ = build_polling_coordinator(hass, max_requests_per_second=0.5)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        skip_startup(coordinator)
        set_jobs_due(coordinator, clock.now - 1.0)
        try:
            await coordinator.async_poll()
            assert coordinator.next_poll_delay == 2.0

            with patch(
                "custom_components.meltem_ventilation.coordinator.async_call_later",
                wraps=async_call_later,
            ) as call_later:
                coordinator.update_request_rate(4.0)

            assert coordinator.next_poll_delay == 0.25
            assert call_later.call_args.args[1] == 0.25
            assert coordinator.poll_scheduled
        finally:
            await coordinator.async_shutdown()

    async def test_an_unexpected_error_keeps_the_scheduler_running(
        self, hass: HomeAssistant, caplog: pytest.LogCaptureFixture
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)

        try:
            with patch.object(client, "read_room", side_effect=RuntimeError("bug")):
                await coordinator.async_poll()

            assert not coordinator.last_update_success
            assert "Unexpected error fetching Meltem Modbus data" in caplog.text
            assert coordinator.poll_scheduled
        finally:
            await coordinator.async_shutdown()

    async def test_home_assistant_stopping_ends_polling(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        """Home Assistant does not unload entries when it stops, so the ticks end themselves."""
        coordinator, client = build_polling_coordinator(hass, max_requests_per_second=10.0)
        try:
            await coordinator.async_poll()
            assert coordinator.poll_scheduled

            hass.set_state(CoreState.stopping)
            clock.now += 60
            async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=60))
            await hass.async_block_till_done()
            await coordinator.async_poll()

            assert len(client.read_calls) == 1
            assert not coordinator.poll_scheduled
        finally:
            hass.set_state(CoreState.running)
            await coordinator.async_shutdown()

    async def test_disabled_polling_leaves_refreshes_to_the_user(self, hass: HomeAssistant) -> None:
        coordinator, client = build_polling_coordinator(hass)
        entry = coordinator.config_entry
        assert entry is not None
        hass.config_entries.async_update_entry(entry, pref_disable_polling=True)

        try:
            await coordinator.async_poll()

            assert len(client.read_calls) == 1
            assert not coordinator.poll_scheduled
        finally:
            await coordinator.async_shutdown()

    async def test_shutdown_stops_the_scheduler(self, hass: HomeAssistant) -> None:
        coordinator, client = build_polling_coordinator(hass)
        try:
            await coordinator.async_poll()
            assert coordinator.poll_scheduled

            await coordinator.async_shutdown()
            assert not coordinator.poll_scheduled

            await coordinator.async_poll()
            assert not coordinator.poll_scheduled
            async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=60))
            await hass.async_block_till_done()
            assert len(client.read_calls) == 1
        finally:
            await coordinator.async_shutdown()

    async def test_a_due_tick_runs_as_a_background_task_of_the_entry(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, _ = build_polling_coordinator(hass)
        entry = coordinator.config_entry
        assert entry is not None

        try:
            await coordinator.async_poll()
            with patch.object(
                entry, "async_create_background_task", wraps=entry.async_create_background_task
            ) as create_task:
                async_fire_time_changed(
                    hass,
                    dt_util.utcnow() + timedelta(seconds=coordinator.next_poll_delay + 0.1),
                )
                await hass.async_block_till_done()

            assert create_task.call_count == 1
            assert create_task.call_args.args[2] == "Meltem poll tick"
        finally:
            await coordinator.async_shutdown()


class TestStartupInitializingState:
    async def test_room_initializing_and_connectivity_cover_all_guards(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, ROOM_1, ROOM_2)
        try:
            # Freshly booted coordinator: both rooms are initializing with unknown connectivity.
            assert coordinator.room_initializing("unit_1") is True
            assert coordinator.room_initializing("unit_2") is True
            assert coordinator.room_connectivity("unit_1") is None
            assert coordinator.room_connectivity("unit_2") is None
            assert coordinator.startup_in_progress is True

            # 1-2 transient failures keep initializing True and connectivity None.
            client.fail_rooms = {"unit_1"}
            await coordinator.async_refresh()
            assert coordinator.room_runtime("unit_1").read_failures == 1
            assert coordinator.room_initializing("unit_1") is True
            assert coordinator.room_connectivity("unit_1") is None

            # Hitting ROOM_UNAVAILABLE_AFTER_FAILURES ends initialization and marks offline.
            coordinator.room_runtime("unit_1").read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
            assert coordinator.room_initializing("unit_1") is False
            assert coordinator.room_connectivity("unit_1") is False

            # Reset failures: unbinding also ends initialization immediately.
            coordinator.room_runtime("unit_1").read_failures = 0
            coordinator._unbound_slaves.add(ROOM_1.slave)
            assert coordinator.room_initializing("unit_1") is False
            assert coordinator.room_connectivity("unit_1") is False
            coordinator._unbound_slaves.clear()

            # Gateway disconnect ends initialization for all rooms; attempted room is False,
            # unattempted room stays None.
            with patch.object(
                client, "transport_diagnostics", return_value={"seconds_since_any_answer": 120.0}
            ):
                assert coordinator.room_initializing("unit_1") is False
                assert coordinator.room_initializing("unit_2") is False
                assert coordinator.room_connectivity("unit_1") is False
                assert coordinator.room_connectivity("unit_2") is None
                assert coordinator.startup_in_progress is False

            # Active transport backoff ends initialization.
            coordinator._scheduler.backoff_seconds = TRANSPORT_BACKOFF_START_SECONDS
            assert coordinator.room_initializing("unit_1") is False
            assert coordinator.startup_in_progress is False
            coordinator._scheduler.backoff_seconds = None

            # Exceeding ROOM_SILENT_AFTER_SECONDS bounds the startup window.
            clock.now += ROOM_SILENT_AFTER_SECONDS + 1.0
            assert coordinator.room_initializing("unit_1") is False
            assert coordinator.room_connectivity("unit_1") is False
            assert coordinator.room_connectivity("unit_2") is None
            assert coordinator.startup_in_progress is False

            # Reset clock: once unit_1 has data, it is available and no longer initializing,
            # even if it later becomes unavailable while retaining cached data.
            clock.now -= ROOM_SILENT_AFTER_SECONDS + 1.0
            populated = RoomState(target_level=30).with_read_health(
                "flow", read_ok(dt_util.utcnow())
            )
            coordinator.async_set_updated_data({"unit_1": populated})
            assert coordinator.room_initializing("unit_1") is False
            assert coordinator.room_connectivity("unit_1") is True
            coordinator.room_runtime("unit_1").read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
            assert coordinator.room_available("unit_1") is False
            assert coordinator.room_initializing("unit_1") is False
            assert coordinator.room_connectivity("unit_1") is False
        finally:
            await coordinator.async_shutdown()

    async def test_startup_in_progress_and_listener_transition_broadcast(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        # Empty gateway is never initializing.
        empty_coord, _ = build_polling_coordinator(hass)
        empty_coord.rooms = []
        assert empty_coord.startup_in_progress is False
        await empty_coord.async_shutdown()

        coordinator, _client = build_polling_coordinator(hass, ROOM_1, ROOM_2)
        try:
            with patch(
                "custom_components.meltem_ventilation.coordinator.async_notify_frontend_update"
            ) as notify_fe:
                # First refresh populates unit_1 while startup_jobs and unit_2 remain pending.
                await coordinator.async_refresh()
                assert coordinator.startup_in_progress is True
                assert coordinator.room_initializing("unit_1") is False
                assert coordinator.room_initializing("unit_2") is True
                notify_fe.reset_mock()

                # Second refresh populates unit_2 while slow startup jobs still remain queued.
                clock.now += coordinator.next_poll_delay
                await coordinator.async_refresh()
                assert coordinator.room_initializing("unit_2") is False
                assert has_startup_jobs(coordinator)
                assert coordinator.startup_in_progress is True
                # Startup state stayed True -> room-scoped push only, no spurious diagnostics push.
                assert notify_fe.call_count == 1
                assert notify_fe.call_args.kwargs == {
                    "entry_id": coordinator.entry_id,
                    "room_key": "unit_2",
                    "topic": "flow",
                }
                notify_fe.reset_mock()

                # Draining the final startup job transitions startup_in_progress True -> False
                # and forces BOTH unscoped room and diagnostics broadcasts.
                while has_startup_jobs(coordinator):
                    notify_fe.reset_mock()
                    clock.now += coordinator.next_poll_delay
                    await coordinator.async_refresh()

                assert coordinator.startup_in_progress is False
                calls = [call.kwargs for call in notify_fe.call_args_list]
                assert {
                    "entry_id": coordinator.entry_id,
                    "room_key": None,
                    "topic": "room",
                } in calls
                assert {
                    "entry_id": coordinator.entry_id,
                    "topic": "diagnostics",
                } in calls

                # Subsequent regular updates stay room-scoped again.
                notify_fe.reset_mock()
                clock.now += coordinator.next_poll_delay
                await coordinator.async_refresh()
                assert coordinator.startup_in_progress is False
                assert all(
                    call.kwargs.get("room_key") is not None for call in notify_fe.call_args_list
                )
        finally:
            await coordinator.async_shutdown()

    async def test_unread_slow_group_retries_faster_during_startup_window(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        try:
            hours = _poll_job(coordinator, "hours")
            at = dt_util.utcnow()

            async def _read_with_hours_failing(
                room: RoomConfig,
                previous: RoomState,
                plan: RefreshPlan,
                *,
                disabled_entities: frozenset[str] = frozenset(),
            ) -> RoomRead:
                del disabled_entities
                client.read_calls.append((room.key, plan))
                if plan == hours.refresh_plan:
                    failed_health = ReadHealth().failed(at, "acknowledge", timed_out=False)
                    return make_read_result(
                        with_health(previous, plan.read_groups(), failed_health),
                        failed=dict.fromkeys(plan.read_groups(), "acknowledge"),
                        answered=True,
                    )
                return make_read_result(
                    replace(
                        with_health(previous, plan.read_groups(), read_ok(at)), target_level=30
                    ),
                    plan.read_groups(),
                )

            with patch.object(client, "read_room", side_effect=_read_with_hours_failing):
                # Drain startup jobs inside the 120 s startup retry window.
                for _ in range(20):
                    await coordinator.async_refresh()
                    if ("unit_1", hours.refresh_plan) in client.read_calls:
                        break
                    clock.now += coordinator.next_poll_delay

                assert ("unit_1", hours.refresh_plan) in client.read_calls
                assert coordinator._scheduler.elapsed_since_start() < (
                    STARTUP_UNREAD_RETRY_WINDOW_SECONDS
                )
                assert hours.next_due == pytest.approx(clock.now + STARTUP_UNREAD_RETRY_SECONDS)

                # Once past the 120 s startup window, an unread slow group backs off to elapsed uptime.
                clock.now += STARTUP_UNREAD_RETRY_WINDOW_SECONDS + 30.0
                elapsed_at_retry = coordinator._scheduler.elapsed_since_start()
                skip_startup(coordinator)
                set_jobs_due(coordinator, clock.now + 999.0)
                hours.next_due = clock.now
                allow_next_read(coordinator)
                await coordinator.async_refresh()
                assert hours.next_due == pytest.approx(
                    clock.now + max(UNREAD_GROUP_RETRY_SECONDS, elapsed_at_retry)
                )
        finally:
            await coordinator.async_shutdown()

    async def test_room_group_initializing_and_last_job_error_room_key_tracking(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, ROOM_1, ROOM_2)
        try:
            assert coordinator.startup_in_progress is True
            assert coordinator.room_group_initializing("unit_1", "flow") is True
            assert coordinator.last_job_error_room_key is None

            # Failed room read (outcome=None / exception) sets last_job_error_room_key.
            with patch.object(
                client,
                "read_room",
                side_effect=MeltemConnectionError("Gateway timeout"),
            ):
                await coordinator.async_refresh()
            assert coordinator.last_job_error is not None
            assert coordinator.last_job_error_room_key == "unit_1"
            assert coordinator.room_group_initializing("unit_1", "flow") is True

            # Outcome-level group failure sets last_job_error_room_key; 3 failures clears group initializing.
            at = dt_util.utcnow()
            fail_three = ReadHealth(
                last_attempt=at,
                consecutive_failures=3,
                last_error="Acknowledge 0x05",
                last_error_timed_out=False,
            )
            coordinator._startup_states["unit_1"] = with_health(
                RoomState(), ("filter",), fail_three
            )
            assert coordinator.room_group_initializing("unit_1", "filter") is False

            # Unavailable room clears room_group_initializing immediately.
            coordinator.room_runtime("unit_1").read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
            assert coordinator.room_group_initializing("unit_1", "flow") is False
            coordinator.room_runtime("unit_1").read_failures = 0

            # Successful read on the next queued room (unit_2) clears last_job_error_room_key
            # and marks unit_2's flow group initialized while slower groups stay initializing.
            async def _read_ok_room(
                room: RoomConfig,
                previous: RoomState,
                plan: RefreshPlan,
                *,
                disabled_entities: frozenset[str] = frozenset(),
            ) -> RoomRead:
                del room, disabled_entities
                return make_read_result(
                    replace(
                        with_health(previous, plan.read_groups(), read_ok(at)), target_level=30
                    ),
                    plan.read_groups(),
                )

            with patch.object(client, "read_room", side_effect=_read_ok_room):
                clock.now += coordinator.next_poll_delay
                await coordinator.async_refresh()
            assert coordinator.last_job_error is None
            assert coordinator.last_job_error_room_key is None
            assert coordinator.room_group_initializing("unit_2", "flow") is False
            assert coordinator.room_group_initializing("unit_2", "filter") is True

            # Once startup_in_progress becomes False, room_group_initializing is always False.
            skip_startup(coordinator)
            coordinator.data = {
                "unit_1": coordinator.safe_data["unit_2"],
                "unit_2": coordinator.safe_data["unit_2"],
            }
            assert coordinator.startup_in_progress is False
            assert coordinator.room_group_initializing("unit_2", "filter") is False
        finally:
            await coordinator.async_shutdown()

        # Empty-gateway liveness error keeps last_job_error_room_key as None.
        empty_coord, empty_client = build_polling_coordinator(hass)
        try:
            empty_coord.rooms = []
            empty_coord.poll_jobs = []
            empty_coord._scheduler.startup_jobs = []
            with patch.object(
                empty_client,
                "async_read_gateway_node_count",
                side_effect=MeltemConnectionError("Gateway down"),
            ):
                await empty_coord.async_refresh()
            assert empty_coord.last_job_error is not None
            assert empty_coord.last_job_error_room_key is None

            clock.now += 60.0
            with patch.object(empty_client, "async_read_gateway_node_count", return_value=0):
                await empty_coord.async_refresh()
            assert empty_coord.last_job_error is None
            assert empty_coord.last_job_error_room_key is None
        finally:
            await empty_coord.async_shutdown()

    async def test_fail_startup_update_broadcasts_on_repeated_update_failed_transitions(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, ROOM_1)
        try:
            with (
                patch.object(
                    client,
                    "read_room",
                    side_effect=MeltemConnectionError("Gateway unreachable"),
                ),
                patch(
                    "custom_components.meltem_ventilation.coordinator.async_notify_frontend_update"
                ) as notify_fe,
            ):
                # First startup failure transitions last_update_success True -> False while
                # startup_in_progress stays True (sub-backoff).
                await coordinator.async_refresh()
                assert coordinator.last_update_success is False
                assert coordinator.backoff_seconds is None
                assert coordinator.startup_in_progress is True
                notify_fe.reset_mock()

                # Repeated failure still sub-backoff with unchanged startup/gateway state does not spam.
                clock.now += coordinator.next_poll_delay
                await coordinator.async_refresh()
                assert coordinator.last_update_success is False
                assert coordinator.backoff_seconds is None
                assert coordinator.startup_in_progress is True
                assert notify_fe.call_count == 0

                # Third consecutive failure activates backoff -> startup_in_progress flips True -> False
                # while last_update_success is ALREADY False; listeners MUST broadcast immediately.
                clock.now += coordinator.next_poll_delay
                await coordinator.async_refresh()
                assert coordinator.last_update_success is False
                assert coordinator.backoff_seconds is not None
                assert coordinator.startup_in_progress is False
                calls = [call.kwargs for call in notify_fe.call_args_list]
                assert {
                    "entry_id": coordinator.entry_id,
                    "room_key": None,
                    "topic": "room",
                } in calls
                assert {
                    "entry_id": coordinator.entry_id,
                    "topic": "diagnostics",
                } in calls

                # A subsequent repeated failure with no further transition does not re-broadcast.
                notify_fe.reset_mock()
                clock.now += coordinator.next_poll_delay
                await coordinator.async_refresh()
                assert notify_fe.call_count == 0

                # If gateway_connected transitions None -> False during a repeated UpdateFailed,
                # listeners broadcast immediately again.
                with patch.object(
                    client,
                    "transport_diagnostics",
                    return_value={"seconds_since_any_answer": 999.0},
                ):
                    clock.now += coordinator.next_poll_delay
                    await coordinator.async_refresh()
                gw_calls = [call.kwargs for call in notify_fe.call_args_list]
                assert {
                    "entry_id": coordinator.entry_id,
                    "topic": "diagnostics",
                } in gw_calls
        finally:
            await coordinator.async_shutdown()


class TestLargeGatewayDynamicScaling:
    async def test_sixteen_units_at_low_rate_keep_airflow_fresh_integrate_thermal_energy_and_run_trickle(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        from custom_components.meltem_ventilation.coordinator.device_config import (
            DEVICE_CONFIG_TRICKLE_GAP_SECONDS,
        )
        from custom_components.meltem_ventilation.device_config_store import DeviceConfigStore
        from custom_components.meltem_ventilation.device_settings import (
            device_settings_for_profile,
        )
        from custom_components.meltem_ventilation.thermal_energy import (
            MeltemHeatRecoveryEnergySensor,
        )

        from .common import FakeCoordinatorClient

        rooms = [
            RoomConfig(key=f"unit_{idx}", name=f"Unit {idx}", profile="ii_fc", slave=idx + 1)
            for idx in range(1, 16)
        ]
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem 15", version=2, source="user")
        entry.add_to_hass(hass)
        client = FakeCoordinatorClient(allow_optional_reads=True)
        for room in rooms:
            for spec in device_settings_for_profile(room.profile):
                client.device_setting_values[(room.key, spec.tag_id)] = spec.default
        raw_store = MagicMock()
        raw_store.async_save = AsyncMock()
        raw_store.async_delay_save = MagicMock()
        dev_store = DeviceConfigStore(raw_store, None)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=client,
            rooms=rooms,
            max_requests_per_second=1.0,
            device_config_store=dev_store,
        )
        coordinator.set_optional_gateway_read_enabled("unit_list", "new_unit_issue", False)
        try:
            # 1. Optional gateway reads are deferred while multi-unit airflow startup runs.
            coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", True)
            await coordinator.async_refresh()
            assert client.uptime_calls == 0

            # 2. Warmup window scales past rigid 120 s (15 * 20 / 1.0 = 300 s).
            clock.now += 150.0
            assert coordinator.startup_in_progress is True
            assert coordinator.room_initializing("unit_15") is True

            # 3. 45 s old airflow reading stays fresh & available (dynamic stale limit = 135 s),
            #    allowing thermal_energy integration to advance instead of resetting to 0.0000 kWh.
            now_utc = dt_util.utcnow()
            flow_45s = ReadHealth(
                last_attempt=now_utc - timedelta(seconds=45),
                last_successful_read=now_utc - timedelta(seconds=45),
                last_success_monotonic=clock.now - 45.0,
            )
            temp_ok = ReadHealth(
                last_attempt=now_utc,
                last_successful_read=now_utc,
                last_success_monotonic=clock.now,
            )
            room_state = (
                RoomState(
                    supply_air_flow=60,
                    extract_air_flow=60,
                    outdoor_air_temperature=0.0,
                    supply_air_temperature=18.0,
                    extract_air_temperature=21.0,
                    exhaust_temperature=3.0,
                )
                .with_read_health("flow", flow_45s)
                .with_read_health("temperature", temp_ok)
            )
            coordinator.data = {room.key: room_state for room in rooms}
            coordinator.last_update_success = True
            assert coordinator.read_group_available("unit_1", "flow") is True
            assert coordinator.read_group_fresh("unit_1", "flow") is True

            sensor = MeltemHeatRecoveryEnergySensor(coordinator, rooms[0])
            sensor._sample_power()
            clock.now += 45.0
            # Even 90 s since last flow sample is still within the 135 s dynamic limit.
            sensor._sample_power()
            assert sensor.native_value > 0.0

            # 4. Fairness preemption does not starve device-config trickle when flow is
            #    structurally overdue by 25 s (< dynamic 37 s overdue floor at 15 units @ 1 req/s).
            skip_startup(coordinator)
            coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", False)
            for _ in range(4):
                coordinator._device_config.note_regular_job_run(clock.now)
                clock.now += 1.0
            clock.now += DEVICE_CONFIG_TRICKLE_GAP_SECONDS + 2.0
            for job in coordinator.poll_jobs:
                if job.key == "flow":
                    job.next_due = clock.now - 25.0
            allow_next_read(coordinator)
            assert (
                coordinator._device_config.should_preempt_for_fairness(
                    clock.now, tick_seconds=coordinator._scheduler.tick_seconds
                )
                is True
            )
        finally:
            await coordinator.async_shutdown()
