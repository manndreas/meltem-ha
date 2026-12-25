"""Tests for coordinator startup progression, scheduler ticks, and post-write refreshes."""

from __future__ import annotations

import asyncio
import itertools
import time
from collections.abc import Mapping
from dataclasses import replace
from datetime import timedelta
from functools import partial
from types import SimpleNamespace
from unittest.mock import patch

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
from pytest_homeassistant.common import async_fire_time_changed

from custom_components.meltem_ventilation.binary_sensor import (
    BINARY_SENSOR_DESCRIPTIONS,
    MeltemBinarySensorEntity,
    MeltemDataHealthBinarySensor,
)
from custom_components.meltem_ventilation.const import (
    DOMAIN,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_EXTRACT_AIR_TEMPERATURE,
    REGISTER_MODE_STATUS,
    TRANSPORT_READ_RECOVERY_SECONDS,
)
from custom_components.meltem_ventilation.coordinator import (
    LOCAL_DIAGNOSTIC_REFRESH_INTERVAL,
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
    TRANSPORT_BACKOFF_MAX_SECONDS,
    TRANSPORT_BACKOFF_START_SECONDS,
    UNREAD_GROUP_RETRY_SECONDS,
    room_needs_job,
)

from ._coordinator_test_helpers import (
    ROOM_1 as _ROOM_1,
)
from ._coordinator_test_helpers import (
    ROOM_2 as _ROOM_2,
)
from ._coordinator_test_helpers import (
    build_polling_coordinator as _build,
)
from ._coordinator_test_helpers import (
    build_with_fresh_airflow as _build_with_fresh_airflow,
)
from ._coordinator_test_helpers import (
    read_ok as _read_ok,
)
from ._coordinator_test_helpers import (
    real_client_coordinator,
)
from ._coordinator_test_helpers import (
    set_jobs_due as _set_jobs_due,
)
from .common import (
    allow_next_read,
    has_startup_jobs,
    record_transport_failure,
    refresh_room_after_write,
    run_tick,
    skip_startup,
    transport_failure_count,
)
from .common import (
    make_read_result as _read_result,
)
from .common import (
    startup_job_count as _startup_job_count,
)

pytestmark = pytest.mark.usefixtures("skip_settle_delays")


def _update_interval_seconds(coordinator: MeltemDataUpdateCoordinator) -> float:
    return coordinator.next_poll_delay


class TestFirstRefresh:
    async def test_first_refresh_publishes_one_room_before_reading_the_next(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = _build(hass, _ROOM_1, _ROOM_2)

        await coordinator.async_refresh()

        assert coordinator.data == {"unit_1": client.next_read_state}
        assert client.read_calls == [("unit_1", AIRFLOW_REFRESH_PLAN)]
        assert client.target_read_calls == []
        assert coordinator.data_health_stale("unit_2") is None
        assert not coordinator.room_available("unit_2")
        clock.now += _update_interval_seconds(coordinator)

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
        coordinator, client = _build(hass, _ROOM_1, _ROOM_2)
        expected = {(job.room_key, job.refresh_plan) for job in coordinator.poll_jobs}
        await coordinator.async_refresh()
        attempts = 1
        while has_startup_jobs(coordinator):
            clock.now += _update_interval_seconds(coordinator)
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
        coordinator, client = _build(hass, _ROOM_1, _ROOM_2)
        client.fail_rooms = {"unit_1"}

        await coordinator.async_refresh()

        assert not coordinator.last_update_success
        assert _update_interval_seconds(coordinator) == TRANSPORT_BACKOFF_START_SECONDS
        clock.now += _update_interval_seconds(coordinator)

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
        coordinator, client = _build(hass, _ROOM_1, _ROOM_2, max_requests_per_second=2.0)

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
        coordinator, client = _build(hass)
        client.fail_rooms = {"unit_1"}

        await coordinator.async_refresh()

        assert not coordinator.last_update_success
        assert coordinator.next_poll_delay == TRANSPORT_BACKOFF_START_SECONDS

    async def test_a_first_refresh_without_any_room_values_backs_off(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass)
        client.next_read_state = RoomState().with_read_health(
            "flow",
            ReadHealth(last_attempt=dt_util.utcnow(), consecutive_failures=1, last_error="timeout"),
        )

        await coordinator.async_refresh()

        assert not coordinator.last_update_success
        assert coordinator.next_poll_delay == TRANSPORT_BACKOFF_START_SECONDS

    async def test_startup_skipped_job_preserves_transport_backoff(
        self, hass: HomeAssistant
    ) -> None:
        async with real_client_coordinator(hass, _ROOM_1) as (coordinator, client, link, _):
            unit = link.for_unit(_ROOM_1.slave)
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

            for _ in range(3):
                record_transport_failure(coordinator)
            with pytest.raises(UpdateFailed):
                await poll()
            assert len(unit.read_events) == reads_before
            assert transport_failure_count(coordinator) == 3
            assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS

            client._component_backoff.until[(_ROOM_1.slave, "airflow")] = time.monotonic() - 1
            client._mode_backoff.until[(_ROOM_1.slave, "mode_status")] = time.monotonic() - 1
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
        coordinator, client = _build(hass, _ROOM_1, _ROOM_2)
        unanswered = RoomState().with_read_health(
            "flow",
            ReadHealth(last_attempt=dt_util.utcnow(), consecutive_failures=1, last_error="timeout"),
        )
        working = RoomState(target_level=42)
        reads = [_read_result(unanswered, failed={"flow": "timeout"}), _read_result(working)]
        with patch.object(client, "read_room", side_effect=reads):
            await coordinator.async_refresh()
            clock.now += _update_interval_seconds(coordinator)
            await coordinator.async_refresh()

        assert coordinator.data == {"unit_1": unanswered, "unit_2": working}
        assert coordinator.last_update_success

    async def test_periodic_flow_jobs_continue_during_slow_startup(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = _build(hass, _ROOM_1, _ROOM_2)
        await coordinator.async_refresh()
        pending_count = _startup_job_count(coordinator)
        clock.now += 11.0

        await coordinator.async_refresh()
        clock.now += _update_interval_seconds(coordinator)
        await coordinator.async_refresh()

        assert client.read_calls == [
            ("unit_1", AIRFLOW_REFRESH_PLAN),
            ("unit_1", AIRFLOW_REFRESH_PLAN),
            ("unit_2", AIRFLOW_REFRESH_PLAN),
        ]
        assert _startup_job_count(coordinator) == pending_count - 1

    async def test_startup_job_is_rescheduled_from_completion(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = _build(hass)

        async def _slow_read(*args: object) -> RoomRead:
            clock.now += 15.0
            return _read_result(client.next_read_state)

        with patch.object(client, "read_room", side_effect=_slow_read):
            await coordinator.async_refresh()

        flow = next(job for job in coordinator.poll_jobs if job.key == "flow")
        assert flow.next_due == clock.now + flow.interval_seconds

    async def test_persistent_outage_keeps_backoff_and_failed_health(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = _build(hass)
        client.fail_rooms = {"unit_1"}
        for _ in range(20):
            await coordinator.async_refresh()
            assert not coordinator.last_update_success
            assert _update_interval_seconds(coordinator) >= TRANSPORT_BACKOFF_START_SECONDS
            clock.now += _update_interval_seconds(coordinator)
        assert not has_startup_jobs(coordinator)
        assert (
            coordinator._startup_states["unit_1"].read_health_for("flow").consecutive_failures >= 3
        )

    async def test_group_unread_at_startup_is_retried_before_its_interval(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        """Units can refuse every read for minutes after a gateway restart (H-3)."""
        coordinator, client = _build(hass)
        client.fail_rooms = {"unit_1"}
        started = clock.now
        hours = next(job for job in coordinator.poll_jobs if job.key == "hours")
        for _ in range(50):
            await coordinator.async_refresh()
            if ("unit_1", hours.refresh_plan) in client.read_calls:
                break
            clock.now += _update_interval_seconds(coordinator)

        retry = max(UNREAD_GROUP_RETRY_SECONDS, clock.now - started)
        assert retry < hours.interval_seconds
        assert hours.next_due == pytest.approx(clock.now + retry)

        async def _answer(room: RoomConfig, previous: RoomState, plan: RefreshPlan) -> RoomRead:
            client.read_calls.append((room.key, plan))
            at = dt_util.utcnow()
            for group_key in plan.read_groups():
                previous = previous.with_read_health(group_key, _read_ok(at))
            return _read_result(replace(previous, target_level=42), plan.read_groups())

        with patch.object(client, "read_room", side_effect=_answer):
            for _ in range(200):
                if client.read_calls.count(("unit_1", hours.refresh_plan)) >= 2:
                    break
                clock.now += _update_interval_seconds(coordinator)
                await coordinator.async_refresh()

        assert client.read_calls.count(("unit_1", hours.refresh_plan)) == 2
        assert hours.next_due == pytest.approx(clock.now + hours.interval_seconds)

    async def test_status_only_room_starts_without_an_airflow_read(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        room = replace(_ROOM_1, supported_entity_keys=frozenset({"error_status"}))
        coordinator, client = _build(hass, room)

        await coordinator.async_refresh()

        assert client.read_calls == [("unit_1", RefreshPlan.only(refresh_status=True))]
        assert not has_startup_jobs(coordinator)

    async def test_rate_limited_tick_during_failed_startup_stays_unsuccessful(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = _build(hass)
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
        coordinator, client = _build(hass)
        await coordinator.async_refresh()
        skip_startup(coordinator)
        _set_jobs_due(coordinator, clock.now + 60.0)
        clock.now += 10.0

        coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", True)
        await coordinator.async_refresh()

        assert client.uptime_calls == 1
        assert coordinator._scheduler.last_read_started == clock.now

        # A room job that becomes due before the read spacing expires waits for
        # the next slot.
        _set_jobs_due(coordinator, clock.now)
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
        logical_time = SimpleNamespace(monotonic=lambda: clock.now)
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.time", logical_time
        )
        monkeypatch.setattr("custom_components.meltem_ventilation.modbus_client.time", logical_time)
        utc_time = SimpleNamespace(utcnow=lambda: utc + timedelta(seconds=clock.now - baseline))
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.modbus_client._utcnow", utc_time.utcnow
        )
        monkeypatch.setattr("custom_components.meltem_ventilation.read_health.dt_util", utc_time)

        async def _sleep(seconds: float) -> None:
            clock.now += seconds

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", _sleep
        )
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
                link.for_unit(room.slave).holding.update({41020: [30, 30], 41100: [3, 60, 0]})
                link.for_unit(room.slave).on_write(writes.append)
            slaves = {link.for_unit(slave): slave for slave in range(1, 8)}
            link.for_unit(1).holding[43901] = len(rooms)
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
                    clock.now += _update_interval_seconds(coordinator)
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
                    state.error_status is False and state.operating_hours == 0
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
        async with real_client_coordinator(hass, _ROOM_1, max_requests_per_second=2.0) as (
            coordinator,
            _,
            link,
            _,
        ):
            unit = link.for_unit(_ROOM_1.slave)
            unit.holding[41020] = [30, 30]
            original_read = unit.read_holding_registers

            async def _read(address: int, count: int) -> list[int]:
                if address == 41100:
                    raise IllegalDataAddressError()
                return await original_read(address, count)

            monkeypatch.setattr(unit, "read_holding_registers", _read)

            for _ in range(3):
                await coordinator.async_refresh()
                clock.now += 11.0

            # The second refresh is periodic flow; the third makes startup progress.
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
            assert MeltemDataHealthBinarySensor(coordinator, _ROOM_1).is_on is True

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
        clock: SimpleNamespace,
        error: Exception,
        backoff_seconds: float | None,
    ) -> None:
        async with real_client_coordinator(hass, _ROOM_1, max_requests_per_second=10.0) as (
            coordinator,
            client,
            link,
            _,
        ):
            unit = link.for_unit(_ROOM_1.slave)
            unit.holding.update({41020: [30, 30], 41100: [3, 60, 0]})

            await coordinator.async_refresh()
            assert coordinator.room_available("unit_1") is True

            unit.fail_requests(error)
            transport_clock = SimpleNamespace(now=time.monotonic())
            with patch(
                "custom_components.meltem_ventilation.device.transport.time",
                SimpleNamespace(monotonic=lambda: transport_clock.now),
            ):
                for attempt in range(3):
                    assert coordinator.room_available("unit_1") is True, attempt
                    for job in coordinator.poll_jobs:
                        job.next_due = 0.0
                    allow_next_read(coordinator)
                    await run_tick(coordinator)
                    # The read pause after an unanswered request has to end first.
                    transport_clock.now += TRANSPORT_READ_RECOVERY_SECONDS

            assert coordinator.room_available("unit_1") is False
            assert coordinator.last_job_error is not None
            assert client.read_quarantined(_ROOM_1.slave) is isinstance(
                error, (ModbusTimeoutError, ModbusProtocolError)
            )
            assert coordinator.backoff_seconds == backoff_seconds

    async def test_balanced_target_readback_persists_across_coarse_status_polls(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        async with real_client_coordinator(hass, _ROOM_1, max_requests_per_second=10.0) as (
            coordinator,
            _,
            link,
            _,
        ):
            unit = link.for_unit(_ROOM_1.slave)
            unit.holding.update({41020: [65, 65], 41100: [3, 206, 0], 41121: [130]})
            coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (65, 65))

            await coordinator.async_refresh()
            assert (
                coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"].status
                == "confirmed"
            )
            assert coordinator.effective_levels("unit_1") == (65, 65)

            clock.now += 11.0
            skip_startup(coordinator)
            for job in coordinator.poll_jobs:
                if job.key == "flow":
                    job.next_due = 0.0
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
        job_due: bool,
        fail_at_clock: bool,
    ) -> None:
        coordinator, client = _build(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        _set_jobs_due(coordinator, 0.0 if job_due else time.monotonic() + 9999)
        events: list[str] = []
        read_room = client.read_room

        async def record_room_read(
            room: RoomConfig, previous_state: RoomState, refresh_plan: RefreshPlan
        ) -> RoomRead:
            assert coordinator._gateway_lock.locked()
            events.append("room")
            return await read_room(room, previous_state, refresh_plan)

        async def record_gateway_read(name: str) -> None:
            assert coordinator._gateway_lock.locked()
            events.append(name)
            if name == "utc_clock" and fail_at_clock:
                raise RuntimeError("clock failed")

        monkeypatch.setattr(client, "read_room", record_room_read)
        for name, read in coordinator.optional_gateway_reads.items():
            monkeypatch.setattr(read, "async_read_if_due", partial(record_gateway_read, name))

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
        await coordinator.async_shutdown()

    async def test_empty_data_triggers_one_startup_job(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass)
        coordinator.data = {}

        data = await run_tick(coordinator)

        assert data == {"unit_1": client.next_read_state}
        assert client.read_calls == [("unit_1", AIRFLOW_REFRESH_PLAN)]

    async def test_existing_data_runs_one_incremental_job(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        _set_jobs_due(coordinator, 0.0)

        await run_tick(coordinator)

        assert len(client.read_calls) == 1
        assert client.read_calls[0][1] != RefreshPlan()

    async def test_no_due_job_returns_existing_data(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass)
        existing = {"unit_1": RoomState(target_level=99)}
        coordinator.data = existing
        _set_jobs_due(coordinator, time.monotonic() + 9999)

        assert await run_tick(coordinator) is existing
        assert client.read_calls == []

    async def test_total_startup_outage_raises_update_failed(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass, _ROOM_1, _ROOM_2)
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
        coordinator, client = _build(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        client.fail_rooms = {"unit_1"}
        _set_jobs_due(coordinator, 0.0)

        data = await run_tick(coordinator)

        assert data["unit_1"].target_level == 10
        assert data["unit_1"].read_health_for("flow").last_error == "boom: unit_1"


class TestSchedulerWakeups:
    async def test_idle_tick_sleeps_until_the_next_job_is_due(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build(hass)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        _set_jobs_due(coordinator, time.monotonic() + 30.0)

        await run_tick(coordinator)

        assert 29.0 < _update_interval_seconds(coordinator) <= 30.0

    async def test_next_tick_never_undercuts_the_request_rate(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build(hass)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        _set_jobs_due(coordinator, time.monotonic() - 1.0)

        await run_tick(coordinator)

        assert _update_interval_seconds(coordinator) == coordinator._scheduler.tick_seconds

    def test_next_tick_waits_exactly_until_the_next_due_job(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build(hass)
        skip_startup(coordinator)
        due_in = 3.0
        _set_jobs_due(coordinator, time.monotonic() + due_in)

        coordinator._schedule_next_tick()

        assert due_in - 0.1 < _update_interval_seconds(coordinator) <= due_in

    async def test_jobs_respect_the_request_rate_cap(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        _set_jobs_due(coordinator, 0.0)

        await run_tick(coordinator)
        await run_tick(coordinator)

        assert len(client.read_calls) == 1

    async def test_post_write_reads_count_against_the_request_rate_cap(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        _set_jobs_due(coordinator, 0.0)

        await refresh_room_after_write(coordinator, _ROOM_1)
        await run_tick(coordinator)

        assert len(client.read_calls) == 1

    def test_backoff_interval_survives_rescheduling(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build(hass)
        coordinator._scheduler.backoff_seconds = TRANSPORT_BACKOFF_MAX_SECONDS
        coordinator._next_poll_delay = TRANSPORT_BACKOFF_MAX_SECONDS

        coordinator._schedule_next_tick()

        assert _update_interval_seconds(coordinator) == TRANSPORT_BACKOFF_MAX_SECONDS

    async def test_silent_room_recovery_restores_normal_flow_interval(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        skip_startup(coordinator)
        client.silent_seconds_by_slave[_ROOM_1.slave] = 180.0
        flow = next(job for job in coordinator.poll_jobs if job.key == "flow")
        status = next(job for job in coordinator.poll_jobs if job.key == "status")
        _set_jobs_due(coordinator, clock.now + 3600.0)
        flow.next_due = clock.now
        orig_read = client.read_room

        async def _recover(
            room: RoomConfig, previous_state: RoomState, refresh_plan: RefreshPlan
        ) -> RoomRead:
            client.silent_seconds_by_slave[room.slave] = 0.0
            return await orig_read(room, previous_state, refresh_plan)

        with patch.object(client, "read_room", side_effect=_recover):
            await run_tick(coordinator)

        assert flow.next_due == pytest.approx(clock.now + flow.interval_seconds)

        # Recovering on another job (e.g. status) also un-stretches a stretched flow job.
        client.silent_seconds_by_slave[_ROOM_1.slave] = 180.0
        flow.next_due = clock.now + 60.0
        status.next_due = clock.now
        allow_next_read(coordinator)
        with patch.object(client, "read_room", side_effect=_recover):
            await run_tick(coordinator)

        assert flow.next_due == pytest.approx(clock.now + flow.interval_seconds)
        await coordinator.async_shutdown()

    async def test_quarantined_slow_job_retries_after_recovery_without_burning_rate_slot(
        self, hass: HomeAssistant, clock: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.time",
            SimpleNamespace(monotonic=lambda: clock.now),
        )

        async def _advance(seconds: float) -> None:
            clock.now += seconds

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", _advance
        )
        async with real_client_coordinator(
            hass,
            _ROOM_1,
            _ROOM_2,
            max_requests_per_second=0.5,
            client_max_requests_per_second=1000.0,
        ) as (coordinator, client, link, _):
            unit_1 = link.for_unit(_ROOM_1.slave)
            unit_2 = link.for_unit(_ROOM_2.slave)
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
            await client.read_room(_ROOM_1, RoomState(), AIRFLOW_REFRESH_PLAN)
            assert client.read_quarantined(_ROOM_1.slave)

            _set_jobs_due(coordinator, clock.now + 9999.0)
            hours_1 = next(
                job
                for job in coordinator.poll_jobs
                if job.room_key == "unit_1" and job.key == "hours"
            )
            flow_2 = next(
                job
                for job in coordinator.poll_jobs
                if job.room_key == "unit_2" and job.key == "flow"
            )
            hours_1.next_due = clock.now
            flow_2.next_due = clock.now + 0.1
            allow_next_read(coordinator)
            coordinator._scheduler.last_read_started = clock.now - 10.0

            await run_tick(coordinator)

            # Slow job retries after quarantine instead of 3600 s, and did not consume a rate slot.
            assert hours_1.next_due == pytest.approx(clock.now + TRANSPORT_READ_RECOVERY_SECONDS)
            assert coordinator._scheduler.last_read_started == clock.now - 10.0

            clock.now += 0.1
            updated = await run_tick(coordinator)
            assert updated["unit_2"].supply_air_flow == 30

    async def test_optional_gateway_reads_skipped_during_gateway_backoff(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        skip_startup(coordinator)
        _set_jobs_due(coordinator, clock.now + 9999.0)
        coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", True)
        for _ in range(3):
            record_transport_failure(coordinator)
        assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS

        # Idle tick during backoff must not hammer the gateway with optional reads.
        await run_tick(coordinator)
        assert client.uptime_calls == 0

        # A skipped room job during backoff also skips optional reads.
        flow = next(job for job in coordinator.poll_jobs if job.key == "flow")
        flow.next_due = clock.now
        with patch.object(
            client, "read_room", return_value=RoomRead(coordinator.data["unit_1"], ReadJobOutcome())
        ):
            await run_tick(coordinator)
        assert client.uptime_calls == 0

        # Once a room job succeeds, backoff clears and optional reads run again.
        flow.next_due = clock.now
        allow_next_read(coordinator)
        await run_tick(coordinator)
        assert coordinator.backoff_seconds is None
        assert client.uptime_calls == 1
        await coordinator.async_shutdown()


class TestJobScheduling:
    def test_jobs_of_one_group_are_staggered_across_rooms(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build(hass, _ROOM_1, _ROOM_2)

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
        room = replace(_ROOM_1, supported_entity_keys=supported_entity_keys)

        assert {group.key for group in JOB_GROUPS if room_needs_job(room, group)} == needed_jobs


class TestPostWriteRefresh:
    async def test_refresh_after_write_updates_data(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        client.next_read_state = RoomState(target_level=50, extract_air_flow=50, supply_air_flow=50)

        await refresh_room_after_write(coordinator, _ROOM_1)

        assert coordinator.data["unit_1"].target_level == 50

    async def test_refresh_after_write_waits_for_the_request_rate_slot(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass, max_requests_per_second=0.5)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        coordinator._scheduler.last_read_started = time.monotonic()

        waiting = asyncio.Event()
        resume = asyncio.Event()
        delays: list[float] = []

        async def _sleep(seconds: float) -> None:
            delays.append(seconds)
            waiting.set()
            await resume.wait()

        with patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=_sleep):
            task = asyncio.create_task(refresh_room_after_write(coordinator, _ROOM_1))
            await waiting.wait()
            assert client.read_calls == []
            resume.set()
            await task

        assert len(delays) == 1
        assert 0 < delays[0] <= 2.0
        assert len(client.read_calls) == 1

    async def test_refresh_after_write_reads_once(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        stale = RoomState(target_level=10, extract_air_flow=10, supply_air_flow=10)

        with patch.object(client, "read_room", return_value=_read_result(stale)) as read_mock:
            await refresh_room_after_write(coordinator, _ROOM_1)

        assert read_mock.call_count == 1
        assert coordinator.data["unit_1"].target_level == 10

    async def test_refresh_after_write_failure_keeps_cached_data(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        client.fail_rooms = {"unit_1"}

        await refresh_room_after_write(coordinator, _ROOM_1)

        assert coordinator.data["unit_1"].target_level == 10
        assert coordinator.data["unit_1"].read_health_for("flow").consecutive_failures == 1

    async def test_successful_post_write_readback_clears_gateway_backoff(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_with_fresh_airflow(hass)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        for _ in range(3):
            record_transport_failure(coordinator)
        assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS

        await refresh_room_after_write(coordinator, _ROOM_1)

        assert coordinator.backoff_seconds is None

    async def test_successful_post_write_readback_recovers_unavailable_room(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = _build(hass)
        state = RoomState(target_level=42)
        coordinator.data = {"unit_1": state}
        client.next_read_state = state
        runtime = coordinator.room_runtime("unit_1")
        runtime.read_failures = 3
        runtime.unavailable_logged = True
        client.silent_seconds_by_slave[_ROOM_1.slave] = 180.0
        flow = next(job for job in coordinator.poll_jobs if job.key == "flow")
        flow.next_due = clock.now + 60.0
        assert not coordinator.room_available("unit_1")

        notified: list[bool] = []
        coordinator.async_add_listener(
            lambda: notified.append(coordinator.room_available("unit_1"))
        )
        orig_read = client.read_room

        async def _recover(
            room: RoomConfig, previous_state: RoomState, refresh_plan: RefreshPlan
        ) -> RoomRead:
            client.silent_seconds_by_slave[room.slave] = 0.0
            return await orig_read(room, previous_state, refresh_plan)

        with (
            patch.object(client, "read_room", side_effect=_recover),
            patch("custom_components.meltem_ventilation.coordinator._LOGGER.info") as info,
        ):
            await refresh_room_after_write(coordinator, _ROOM_1)

        assert runtime.read_failures == 0
        assert not runtime.unavailable_logged
        assert coordinator.room_available("unit_1")
        assert flow.next_due == pytest.approx(clock.now + flow.interval_seconds)
        assert notified == [True]
        info.assert_called_once_with("Meltem room %s reachable again", "unit_1")
        await coordinator.async_shutdown()

    async def test_post_write_readback_during_read_pause_stays_pending_and_reschedules(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = SimpleNamespace(now=100.0)
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.time",
            SimpleNamespace(monotonic=lambda: clock.now),
        )
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.coordinator.time",
            SimpleNamespace(monotonic=lambda: clock.now),
        )
        cumulative = await CumulativeDiagnostics.async_create(hass, "quarantine-entry")
        async with real_client_coordinator(
            hass,
            _ROOM_2,
            max_requests_per_second=100.0,
            port="/dev/ttyACM0",
            cumulative_diagnostics=cumulative,
        ) as (coordinator, client, link, _):
            unit = link.for_unit(_ROOM_2.slave)
            unit.holding.update(
                {
                    REGISTER_EXTRACT_AIR_FLOW: [30, 30],
                    REGISTER_MODE_STATUS: [3, 60, 0],
                    42000: [60, 10, 60, 800, 10, 60],
                }
            )
            skip_startup(coordinator)
            settings_job = next(
                job for job in coordinator.poll_jobs if job.key == "control_settings"
            )
            settings_job.next_due = clock.now + 3600.0
            coordinator.data = {
                _ROOM_2.key: (
                    await client.read_room(
                        _ROOM_2, RoomState(), RefreshPlan.only(refresh_control_settings=True)
                    )
                ).state
            }

            unit.fail_read(REGISTER_EXTRACT_AIR_TEMPERATURE, ModbusTimeoutError("silent"))
            await client.read_room(
                _ROOM_2, coordinator.data[_ROOM_2.key], RefreshPlan.only(refresh_temperatures=True)
            )

            clock.now += 1.0
            unit.holding[42000] = [55, 10, 60, 800, 10, 60]
            await coordinator.async_set_control_setting(_ROOM_2.key, "humidity_starting_point", 55)

            confirmation = coordinator.write_confirmations.by_room[_ROOM_2.key][
                "control_setting:humidity_starting_point"
            ]
            assert confirmation.status == "pending"
            assert cumulative.write_issues == 0
            assert not coordinator.data_health_stale(_ROOM_2.key)
            assert settings_job.next_due == pytest.approx(
                clock.now + TRANSPORT_READ_RECOVERY_SECONDS
            )

            clock.now += TRANSPORT_READ_RECOVERY_SECONDS
            for job in coordinator.poll_jobs:
                if job is not settings_job:
                    job.next_due = clock.now + 3600.0
            allow_next_read(coordinator)
            await coordinator.async_refresh()

            assert coordinator.data[_ROOM_2.key].humidity_starting_point == 55
            assert (
                coordinator.write_confirmations.by_room[_ROOM_2.key][
                    "control_setting:humidity_starting_point"
                ].status
                == "confirmed"
            )

    async def test_failed_flow_write_during_read_pause_marks_airflow_uncertain(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass)
        read_at = dt_util.utcnow()
        coordinator.data = {
            "unit_1": RoomState(
                operation_mode="manual",
                target_level=40,
                supply_air_flow=40,
                extract_air_flow=40,
            )
            .with_read_health(
                "flow", ReadHealth(last_attempt=read_at, last_successful_read=read_at)
            )
            .with_read_health(
                "flow_control", ReadHealth(last_attempt=read_at, last_successful_read=read_at)
            )
        }
        flow_job = next(job for job in coordinator.poll_jobs if job.key == "flow")
        flow_job.next_due = time.monotonic() + 600.0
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

        assert coordinator.effective_levels("unit_1") == (None, None)
        assert flow_job.next_due <= time.monotonic() + TRANSPORT_READ_RECOVERY_SECONDS

    async def test_failed_write_on_lost_connection_skips_second_network_read(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass)
        read_at = dt_util.utcnow()
        coordinator.data = {
            "unit_1": RoomState(operation_mode="manual", target_level=40).with_read_health(
                "flow_control", ReadHealth(last_attempt=read_at, last_successful_read=read_at)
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
        coordinator, client = _build(hass, allow_writes=True)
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
        with (
            patch.object(
                client,
                "read_room",
                return_value=_read_result(failed_state, failed={"flow": "timeout"}, answered=False),
            ),
        ):
            await refresh_room_after_write(coordinator, _ROOM_1)

        assert coordinator.last_update_success is False
        assert coordinator.safe_data["unit_1"].read_health_for("flow").last_error == "timeout"

    async def test_post_write_readback_during_failed_startup_preserves_and_recovers_startup_state(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = _build(hass, allow_writes=True)
        client.fail_rooms = {"unit_1"}
        await coordinator.async_refresh()
        assert coordinator.data is None
        assert coordinator.last_update_success is False
        assert coordinator._startup_states

        # A failed post-write readback during failed startup updates _startup_states,
        # leaving coordinator.data as None and last_update_success False.
        await refresh_room_after_write(coordinator, _ROOM_1)
        assert coordinator.data is None
        assert coordinator.last_update_success is False
        assert (
            coordinator._startup_states["unit_1"].read_health_for("flow").consecutive_failures == 2
        )

        # A successful post-write readback with real data clears _startup_states so a
        # subsequent idle tick does not raise UpdateFailed.
        client.fail_rooms.clear()
        clock.now += 10.0
        await refresh_room_after_write(coordinator, _ROOM_1)
        assert coordinator.last_update_success is True
        assert coordinator.safe_data["unit_1"].has_data
        assert coordinator._startup_states == {}

        _set_jobs_due(coordinator, clock.now + 9999.0)
        await coordinator.async_refresh()
        assert coordinator.last_update_success is True
        await coordinator.async_shutdown()

    async def test_quarantined_post_write_readback_does_not_burn_rate_slot(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = _build(hass, max_requests_per_second=0.5)
        coordinator.data = {"unit_1": RoomState(target_level=10)}
        previous_stamp = clock.now - 10.0
        coordinator._scheduler.last_read_started = previous_stamp

        with patch.object(
            client,
            "read_room",
            return_value=RoomRead(coordinator.data["unit_1"], ReadJobOutcome()),
        ):
            attempted = await coordinator._async_refresh_room_after_write(_ROOM_1)

        assert attempted is False
        assert coordinator._scheduler.last_read_started == previous_stamp
        await coordinator.async_shutdown()

    async def test_optional_read_error_after_room_job_preserves_job_completion_and_recovery(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        coordinator, client = _build(hass)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        skip_startup(coordinator)
        for _ in range(3):
            record_transport_failure(coordinator)
        assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS
        flow = next(job for job in coordinator.poll_jobs if job.key == "flow")
        _set_jobs_due(coordinator, clock.now + 9999.0)
        flow.next_due = clock.now
        allow_next_read(coordinator)
        coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", True)

        async def _boom() -> int:
            raise RuntimeError("optional boom")

        monkeypatch.setattr(client, "async_read_gateway_uptime", _boom)

        with pytest.raises(RuntimeError, match="optional boom"):
            await run_tick(coordinator)

        assert coordinator.backoff_seconds is None
        assert flow.next_due > clock.now
        await coordinator.async_shutdown()

    def test_poll_jobs_setter_keeps_scheduler_in_sync(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build(hass)
        flow_only = [job for job in coordinator.poll_jobs if job.key == "flow"]
        coordinator.poll_jobs = flow_only
        assert coordinator.poll_jobs is coordinator._scheduler.jobs
        assert coordinator._scheduler.jobs == flow_only

    async def test_reset_cumulative_diagnostics_notifies_frontend_even_on_flush_error(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, _ = _build(hass)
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
        await coordinator.async_shutdown()

    async def test_unchanged_post_write_refresh_scopes_pending_confirmation_timeout_notification(
        self, hass: HomeAssistant
    ) -> None:
        from custom_components.meltem_ventilation.const import (
            WRITE_CONFIRMATION_TIMEOUT_SECONDS,
        )

        coordinator, client = _build(hass, _ROOM_1, _ROOM_2)
        state = RoomState(target_level=42)
        coordinator.data = {"unit_1": state, "unit_2": state}
        client.next_read_state = state
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (60, 60))
        confirmation = coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"]
        coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"] = replace(
            confirmation,
            started_monotonic=(confirmation.started_monotonic or time.monotonic())
            - (WRITE_CONFIRMATION_TIMEOUT_SECONDS + 1),
        )
        seen: list[tuple[bool, bool]] = []
        coordinator.async_add_listener(
            lambda: seen.append(
                (coordinator.room_updated("unit_1"), coordinator.room_updated("unit_2"))
            )
        )

        await refresh_room_after_write(coordinator, _ROOM_1)

        assert seen == [(True, False)]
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
        coordinator, _ = _build(hass, max_requests_per_second=max_requests_per_second)

        assert coordinator.next_poll_delay == interval_seconds
        assert not coordinator.poll_scheduled


class TestListenerScope:
    async def test_a_read_job_only_updates_the_entities_of_its_unit(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass, _ROOM_1, _ROOM_2)
        seen: list[tuple[bool, bool]] = []
        coordinator.async_add_listener(
            lambda: seen.append(
                (coordinator.room_updated("unit_1"), coordinator.room_updated("unit_2"))
            )
        )

        await coordinator.async_refresh()
        clock.now += _update_interval_seconds(coordinator)
        await coordinator.async_refresh()
        client.fresh_read_groups = ("flow",)
        await refresh_room_after_write(coordinator, _ROOM_1)

        assert client.read_calls[:2] == [
            ("unit_1", AIRFLOW_REFRESH_PLAN),
            ("unit_2", AIRFLOW_REFRESH_PLAN),
        ]
        assert seen[:3] == [(True, False), (False, True), (True, False)]
        # Outside a scoped update, every unit counts as updated.
        assert coordinator.room_updated("unit_1")
        assert coordinator.room_updated("unit_2")
        await coordinator.async_shutdown()

    async def test_an_update_after_a_failure_reaches_every_unit(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass, _ROOM_1, _ROOM_2)
        seen: list[tuple[bool, bool]] = []
        coordinator.async_add_listener(
            lambda: seen.append(
                (coordinator.room_updated("unit_1"), coordinator.room_updated("unit_2"))
            )
        )
        client.fail_rooms = {"unit_1"}

        await coordinator.async_refresh()
        assert not coordinator.last_update_success
        client.fail_rooms = set()
        clock.now += _update_interval_seconds(coordinator)
        await coordinator.async_refresh()

        assert coordinator.last_update_success
        assert seen == [(True, True), (True, True)]
        await coordinator.async_shutdown()

    async def test_multi_room_update_notifies_each_affected_room_without_wildcard(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass, _ROOM_1, _ROOM_2)
        coordinator.data = {
            "unit_1": RoomState(target_level=30),
            "unit_2": RoomState(target_level=30),
        }
        client.fresh_read_groups = ("flow", "flow_control")
        skip_startup(coordinator)
        _set_jobs_due(coordinator, clock.now + 99_999)
        next(job for job in coordinator.poll_jobs if job.room_key == "unit_1").next_due = clock.now
        coordinator.set_external_input_enabled("unit_2", "external_input_level", True)

        with patch(
            "custom_components.meltem_ventilation.coordinator.async_notify_frontend_update"
        ) as notify_fe:
            await coordinator.async_refresh()

        assert [
            (call.kwargs["room_key"], call.kwargs["topic"]) for call in notify_fe.call_args_list
        ] == [("unit_1", "room"), ("unit_2", "room")]
        await coordinator.async_shutdown()

    async def test_time_dependent_diagnostics_share_one_timer(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build(hass)
        calls: list[str] = []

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
            async_fire_time_changed(hass, dt_util.utcnow() + 2 * LOCAL_DIAGNOSTIC_REFRESH_INTERVAL)
            await hass.async_block_till_done()
            assert calls == ["a", "b", "b"]

            remove_second()
            async_fire_time_changed(hass, dt_util.utcnow() + 3 * LOCAL_DIAGNOSTIC_REFRESH_INTERVAL)
            await hass.async_block_till_done()
            assert calls == ["a", "b", "b"]

            coordinator.async_add_diagnostic_listener(lambda: None)()
            assert track.call_count == 2
        await coordinator.async_shutdown()

    async def test_cumulative_diagnostic_listeners_share_one_timer_and_reset_hook(
        self, hass: HomeAssistant
    ) -> None:
        from custom_components.meltem_ventilation.coordinator import (
            CUMULATIVE_DIAGNOSTIC_REFRESH_INTERVAL,
        )
        from custom_components.meltem_ventilation.cumulative_diagnostics import (
            CumulativeDiagnostics,
        )

        coordinator, _ = _build(hass)
        diagnostics = await CumulativeDiagnostics.async_create(hass, "cum-timer-entry")
        coordinator.cumulative_diagnostics = diagnostics
        calls: list[str] = []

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

            async_fire_time_changed(hass, dt_util.utcnow() + CUMULATIVE_DIAGNOSTIC_REFRESH_INTERVAL)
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
        await coordinator.async_shutdown()

    async def test_shutdown_cancels_shared_diagnostic_timers_and_clears_listeners(
        self, hass: HomeAssistant
    ) -> None:
        from custom_components.meltem_ventilation.coordinator import (
            CUMULATIVE_DIAGNOSTIC_REFRESH_INTERVAL,
        )

        coordinator, _ = _build(hass)
        diag_calls: list[str] = []
        cum_calls: list[str] = []

        remove_diag = coordinator.async_add_diagnostic_listener(lambda: diag_calls.append("diag"))
        remove_cum = coordinator.async_add_cumulative_diagnostic_listener(
            lambda: cum_calls.append("cum")
        )
        assert coordinator._diagnostic_timers._remove_timer is not None
        assert coordinator._cumulative_diagnostic_timers._remove_timer is not None

        await coordinator.async_shutdown()

        assert coordinator._diagnostic_timers._remove_timer is None
        assert coordinator._cumulative_diagnostic_timers._remove_timer is None
        assert not coordinator._diagnostic_timers._listeners
        assert not coordinator._cumulative_diagnostic_timers._listeners

        # Advancing past both intervals fires neither listener, and late unsub calls are safe no-ops.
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


class TestPollScheduler:
    async def test_each_tick_schedules_the_next_one_after_the_planned_delay(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass, max_requests_per_second=0.2)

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
        await coordinator.async_shutdown()

    async def test_a_new_request_rate_moves_a_waiting_tick(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build(hass, max_requests_per_second=0.5)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        skip_startup(coordinator)
        _set_jobs_due(coordinator, time.monotonic() - 1.0)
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
        await coordinator.async_shutdown()

    async def test_an_unexpected_error_keeps_the_scheduler_running(
        self, hass: HomeAssistant, caplog: pytest.LogCaptureFixture
    ) -> None:
        coordinator, client = _build(hass)

        async def _crash(*_args: object) -> RoomRead:
            raise RuntimeError("bug")

        client.read_room = _crash  # type: ignore[method-assign, assignment]

        await coordinator.async_poll()

        assert not coordinator.last_update_success
        assert "Unexpected error fetching Meltem Modbus data" in caplog.text
        assert coordinator.poll_scheduled
        await coordinator.async_shutdown()

    async def test_home_assistant_stopping_ends_polling(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        """Home Assistant does not unload entries when it stops, so the ticks end themselves."""
        coordinator, client = _build(hass, max_requests_per_second=10.0)
        await coordinator.async_poll()
        assert coordinator.poll_scheduled

        hass.set_state(CoreState.stopping)
        clock.now += 60
        async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=60))
        await hass.async_block_till_done()
        await coordinator.async_poll()

        assert len(client.read_calls) == 1
        assert not coordinator.poll_scheduled
        hass.set_state(CoreState.running)
        await coordinator.async_shutdown()

    async def test_disabled_polling_leaves_refreshes_to_the_user(self, hass: HomeAssistant) -> None:
        coordinator, client = _build(hass)
        entry = coordinator.config_entry
        assert entry is not None
        hass.config_entries.async_update_entry(entry, pref_disable_polling=True)

        await coordinator.async_poll()

        assert len(client.read_calls) == 1
        assert not coordinator.poll_scheduled
        await coordinator.async_shutdown()

    async def test_shutdown_stops_the_scheduler(self, hass: HomeAssistant) -> None:
        coordinator, client = _build(hass)
        await coordinator.async_poll()
        assert coordinator.poll_scheduled

        await coordinator.async_shutdown()
        assert not coordinator.poll_scheduled

        await coordinator.async_poll()
        assert not coordinator.poll_scheduled
        async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=60))
        await hass.async_block_till_done()
        assert len(client.read_calls) == 1

    async def test_a_due_tick_runs_as_a_background_task_of_the_entry(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, _ = _build(hass)
        entry = coordinator.config_entry
        assert entry is not None

        with patch.object(
            entry, "async_create_background_task", wraps=entry.async_create_background_task
        ) as create_task:
            coordinator._async_schedule_poll(0.0)
            async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=1))
            await hass.async_block_till_done()

        assert create_task.call_count == 1
        assert create_task.call_args.args[2] == "Meltem poll tick"
        await coordinator.async_shutdown()
