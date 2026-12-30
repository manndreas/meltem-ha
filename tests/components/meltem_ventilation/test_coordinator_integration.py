"""Integration tests for scheduled room read jobs and error classification."""

from __future__ import annotations

import logging
import math
import struct
from collections.abc import Mapping
from dataclasses import replace
from datetime import timedelta
from types import SimpleNamespace
from typing import Final
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import issue_registry as ir
from homeassistant.util import dt as dt_util
from modbus_connection import (
    AcknowledgeError,
    IllegalDataAddressError,
    ModbusTimeoutError,
)

from custom_components.meltem_ventilation.binary_sensor import (
    MeltemDataHealthBinarySensor,
)
from custom_components.meltem_ventilation.const import (
    AIRFLOW_STALE_AFTER_SECONDS,
    DOMAIN,
    OPTIONAL_ROOM_ENTITY_KEYS,
    READ_FAILURE_THRESHOLD,
    REGISTER_CO2_EXTRACT_AIR,
    REGISTER_DEVICE_FAULT,
    REGISTER_ERROR_STATUS,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_EXTRACT_AIR_TEMPERATURE,
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_MODE_STATUS,
    REGISTER_RF_COMM_STATUS,
    REGISTER_RF_LAST_SEEN_AGE,
    REGISTER_RF_SIGNAL_STRENGTH,
    REGISTER_SUPPLY_AIR_TEMPERATURE,
    REGISTER_VALUE_ERROR_STATUS,
    TRANSPORT_READ_RECOVERY_SECONDS,
    WRITE_HEALTH_RETENTION_SECONDS,
    WriteStatus,
)
from custom_components.meltem_ventilation.coordinator import (
    ROOM_UNAVAILABLE_AFTER_FAILURES,
    MeltemDataUpdateCoordinator,
)
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.missing_sensors import MISSING_SENSOR_ISSUE_AFTER_READS
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemModbusError,
    supported_entity_keys_for_profile,
)
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    ReadJobOutcome,
    RefreshPlan,
    RoomRead,
    RoomState,
)
from custom_components.meltem_ventilation.polling import (
    JOB_GROUPS,
    TRANSPORT_BACKOFF_AFTER_FAILURES,
    TRANSPORT_BACKOFF_START_SECONDS,
    JobGroup,
)
from custom_components.meltem_ventilation.sensor import (
    SENSOR_DESCRIPTIONS,
    MeltemMoldRiskSensor,
    MeltemSensorEntity,
)

from ._coordinator_test_helpers import (
    ROOM_1,
    ROOM_2,
    UNIT_F,
    build_polling_coordinator,
    build_with_fresh_airflow,
    due_job,
    read_ok,
    real_client_coordinator,
    start_backoff,
    with_health,
    write_status,
)
from .common import (
    FakeCoordinatorClient,
    allow_next_read,
    confirm_pending_writes,
    execute_job,
    record_transport_failure,
    run_job,
    run_tick,
    skip_startup,
    transport_failure_count,
)

pytestmark = pytest.mark.usefixtures("skip_settle_delays")

_COORDINATOR_LOGGER: Final = "custom_components.meltem_ventilation.coordinator"
_UNIT_F_SUPPORTED: Final = replace(
    UNIT_F,
    supported_entity_keys=frozenset(supported_entity_keys_for_profile("ii_f")),
)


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


def _cumulative_diagnostics() -> CumulativeDiagnostics:
    """Create an in-memory ``CumulativeDiagnostics`` backed by a no-op store."""

    return CumulativeDiagnostics(MagicMock(async_save=AsyncMock()), None)


async def _run_only_job_tick(
    coordinator: MeltemDataUpdateCoordinator,
    job_key: str,
    *,
    room_key: str | None = None,
) -> dict[str, RoomState]:
    """Schedule only ``job_key`` (optionally for ``room_key``) as due and run one tick."""

    for job in coordinator.poll_jobs:
        matches = job.key == job_key and (room_key is None or job.room_key == room_key)
        job.next_due = 0.0 if matches else float("inf")
    allow_next_read(coordinator)
    coordinator.data = await run_tick(coordinator)
    return coordinator.safe_data


def _fresh_manual_state() -> RoomState:
    return RoomState(operation_mode="manual").with_read_health(
        "flow_control", read_ok(dt_util.utcnow())
    )


class TestReadOneJob:
    @pytest.mark.parametrize(
        ("device_name", "unit_name"),
        [("Meltem Modbus Unit 2", "Meltem Modbus Unit 2"), (None, "Unit 2")],
        ids=("device-name", "no-device"),
    )
    async def test_sensor_placeholders_raise_a_repair_issue_until_a_value_arrives(
        self, hass: HomeAssistant, device_name: str | None, unit_name: str
    ) -> None:
        issues = ir.async_get(hass)
        async with real_client_coordinator(hass, ROOM_2) as (coordinator, _, link, entry):
            unit = link.for_unit(ROOM_2.slave)
            unit.holding.update(
                {
                    REGISTER_EXTRACT_AIR_TEMPERATURE: [0, 0] * 3,
                    REGISTER_SUPPLY_AIR_TEMPERATURE: [0, 0],
                    REGISTER_HUMIDITY_EXTRACT_AIR: [45, 32767],
                    REGISTER_HUMIDITY_SUPPLY_AIR: [47],
                }
            )
            if device_name is not None:
                dr.async_get(hass).async_get_or_create(
                    config_entry_id=entry.entry_id,
                    identifiers={(DOMAIN, ROOM_2.key)},
                    name=device_name,
                )
            issue_id = f"missing_sensors_{entry.entry_id}_unit_2"
            for attempt in range(MISSING_SENSOR_ISSUE_AFTER_READS):
                coordinator.data = await run_job(
                    coordinator, coordinator.safe_data, due_job("temperature", "unit_2")
                )
                if attempt < MISSING_SENSOR_ISSUE_AFTER_READS - 1:
                    assert issues.async_get_issue(DOMAIN, issue_id) is None
            assert coordinator.safe_data["unit_2"].co2_extract_air is None
            assert coordinator.safe_data["unit_2"].humidity_extract_air == 45
            assert coordinator.room_available("unit_2")
            issue = issues.async_get_issue(DOMAIN, issue_id)
            assert issue is not None
            assert issue.translation_placeholders == {
                "unit": unit_name,
                "profile": "M-WRG-II (-FC)",
            }

            unit.holding[REGISTER_CO2_EXTRACT_AIR] = 800
            coordinator.data = await run_job(
                coordinator, coordinator.safe_data, due_job("temperature", "unit_2")
            )
            assert coordinator.safe_data["unit_2"].co2_extract_air == 800
            assert issues.async_get_issue(DOMAIN, issue_id) is None

            unit.holding[REGISTER_CO2_EXTRACT_AIR] = 32767
            for attempt in range(MISSING_SENSOR_ISSUE_AFTER_READS):
                coordinator.data = await run_job(
                    coordinator, coordinator.safe_data, due_job("temperature", "unit_2")
                )
                if attempt < MISSING_SENSOR_ISSUE_AFTER_READS - 1:
                    assert issues.async_get_issue(DOMAIN, issue_id) is None
            assert issues.async_get_issue(DOMAIN, issue_id) is not None
        # Unloading keeps the issue; the next setup drops it once the profile has no CO2.
        assert issues.async_get_issue(DOMAIN, issue_id) is not None
        reloaded = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=FakeCoordinatorClient(),
            rooms=[replace(ROOM_2, profile="ii_f")],
            max_requests_per_second=1000,
        )
        try:
            assert issues.async_get_issue(DOMAIN, issue_id) is None
        finally:
            await reloaded.async_shutdown()

    async def test_quarantined_room_recovers_after_the_pause(
        self, hass: HomeAssistant, clock: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        _bind_modbus_clock(monkeypatch, clock)
        cumulative = _cumulative_diagnostics()
        async with real_client_coordinator(hass, ROOM_1, cumulative_diagnostics=cumulative) as (
            coordinator,
            client,
            link,
            _,
        ):
            unit = link.for_unit(ROOM_1.slave)
            unit.holding[REGISTER_EXTRACT_AIR_FLOW] = [30, 30]
            unit.holding[REGISTER_MODE_STATUS] = [3, 60, 0]
            coordinator.data = await run_job(coordinator, {}, due_job("flow"))
            unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, ModbusTimeoutError("silent"))
            coordinator.data = await run_job(coordinator, coordinator.data, due_job("flow"))
            # One lost telegram pauses the reads but keeps the valid cached values.
            assert client.read_quarantined(ROOM_1.slave)
            assert coordinator.room_available("unit_1")
            health = coordinator.safe_data["unit_1"].group_read_health
            reads = len(unit.read_events)
            failures = cumulative.failed_read_groups
            result = await execute_job(coordinator, coordinator.data, due_job("flow"))
            coordinator.data = result.states
            assert len(unit.read_events) == reads
            assert coordinator.safe_data["unit_1"].group_read_health == health
            assert cumulative.failed_read_groups == failures
            assert not result.attempted

            clock.now += TRANSPORT_READ_RECOVERY_SECONDS
            assert coordinator.room_available("unit_1")
            unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, None)
            coordinator.data = await run_job(coordinator, coordinator.data, due_job("flow"))
            assert coordinator.room_available("unit_1")
            assert not client.read_quarantined(ROOM_1.slave)
            flow_health = coordinator.safe_data["unit_1"].read_health_for("flow")
            assert flow_health.last_error is None
            assert flow_health.consecutive_failures == 0

    async def test_only_gateway_rf_status_does_not_clear_a_room_failure_streak(
        self, hass: HomeAssistant
    ) -> None:
        room = replace(ROOM_1, supported_entity_keys=frozenset({"rf_comm_status"}))
        async with real_client_coordinator(hass, room) as (coordinator, _, link, _):
            unit = link.for_unit(room.slave)
            unit.holding[REGISTER_RF_LAST_SEEN_AGE] = [12, 0]
            coordinator.data = {"unit_1": RoomState(target_level=20)}
            coordinator.room_runtime("unit_1").read_failures = 2
            skip_startup(coordinator)

            await _run_only_job_tick(coordinator, "status")

            assert [event.address for event in unit.read_events] == [REGISTER_RF_LAST_SEEN_AGE]
            assert coordinator.safe_data["unit_1"].rf_comm_status is False
            assert coordinator.room_runtime("unit_1").read_failures == 2
            assert coordinator.backoff_seconds is None

    @pytest.mark.usefixtures("sleeps")
    async def test_gateway_rf_status_does_not_make_an_unreadable_room_reachable(
        self, hass: HomeAssistant
    ) -> None:
        async with real_client_coordinator(hass, ROOM_1) as (coordinator, _, link, _):
            unit = link.for_unit(ROOM_1.slave)
            unit.fail_read(REGISTER_ERROR_STATUS, IllegalDataAddressError())
            unit.holding[REGISTER_RF_LAST_SEEN_AGE] = [12, 0]
            coordinator.data = {"unit_1": RoomState(target_level=20)}
            skip_startup(coordinator)

            for _ in range(ROOM_UNAVAILABLE_AFTER_FAILURES):
                await _run_only_job_tick(coordinator, "status")

            assert not coordinator.room_available("unit_1")
            assert (
                coordinator.room_runtime("unit_1").read_failures == ROOM_UNAVAILABLE_AFTER_FAILURES
            )
            assert coordinator.backoff_seconds is None
            assert transport_failure_count(coordinator) == 0

    async def test_bridge_rf_job_does_not_clear_room_failures_or_quarantine(
        self, hass: HomeAssistant, clock: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        _bind_modbus_clock(monkeypatch, clock)
        async with real_client_coordinator(hass, ROOM_1) as (coordinator, client, link, _):
            for key in (
                "device_fault",
                "value_error_status",
                "rf_signal_strength",
            ):
                coordinator.set_optional_room_entity_enabled("unit_1", key, True)
            unit = link.for_unit(ROOM_1.slave)
            unit.holding.update(
                {
                    REGISTER_DEVICE_FAULT: [0],
                    REGISTER_VALUE_ERROR_STATUS: [0],
                    REGISTER_RF_SIGNAL_STRENGTH: [65493],
                }
            )
            unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, ModbusTimeoutError("silent"))
            coordinator.data = {"unit_1": RoomState(target_level=20)}
            coordinator.data = await run_job(coordinator, coordinator.data, due_job("flow"))
            assert client.read_quarantined(ROOM_1.slave)
            # Let the recovery pause expire so the RF job runs while quarantine stays set.
            clock.now += TRANSPORT_READ_RECOVERY_SECONDS
            coordinator.room_runtime("unit_1").read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
            skip_startup(coordinator)

            await _run_only_job_tick(coordinator, "rf")

            assert coordinator.safe_data["unit_1"].device_fault is False
            assert coordinator.safe_data["unit_1"].rf_signal_strength == -43
            assert (
                coordinator.room_runtime("unit_1").read_failures == ROOM_UNAVAILABLE_AFTER_FAILURES
            )
            assert not coordinator.room_available("unit_1")
            assert client.read_quarantined(ROOM_1.slave)
            assert client.seconds_since_successful_read(ROOM_1.slave) is None

    @pytest.mark.usefixtures("sleeps")
    async def test_partial_group_skip_preserves_health_but_counts_actual_answers(
        self, hass: HomeAssistant
    ) -> None:
        async with real_client_coordinator(hass, _UNIT_F_SUPPORTED) as (coordinator, _, link, _):
            unit = link.for_unit(_UNIT_F_SUPPORTED.slave)
            unit.holding[REGISTER_EXTRACT_AIR_TEMPERATURE] = [0, 0, 0, 0, 0, 0]
            unit.fail_read(REGISTER_SUPPLY_AIR_TEMPERATURE, AcknowledgeError())
            coordinator.data = {"unit_1": RoomState(target_level=20)}
            skip_startup(coordinator)

            await _run_only_job_tick(coordinator, "temperature")
            health = coordinator.safe_data["unit_1"].read_health_for("temperature")
            reads_before = len(unit.read_events)
            start_backoff(coordinator)
            coordinator.room_runtime("unit_1").read_failures = 2
            await _run_only_job_tick(coordinator, "temperature")

            assert REGISTER_SUPPLY_AIR_TEMPERATURE not in [
                event.address for event in unit.read_events[reads_before:]
            ]
            assert coordinator.safe_data["unit_1"].read_health_for("temperature") == health
            assert coordinator.backoff_seconds is None
            assert transport_failure_count(coordinator) == 0
            assert coordinator.room_runtime("unit_1").read_failures == 0

    @pytest.mark.usefixtures("sleeps")
    async def test_partial_nan_temperature_keeps_other_temperature_sensors_available(
        self, hass: HomeAssistant
    ) -> None:
        def _float_words(value: float) -> list[int]:
            high, low = struct.unpack(">HH", struct.pack(">f", value))
            return [low, high]

        room_s_f = replace(
            UNIT_F,
            profile="s_f",
            supported_entity_keys=frozenset(supported_entity_keys_for_profile("s_f")),
        )
        descriptions = {desc.key: desc for desc in SENSOR_DESCRIPTIONS}
        async with real_client_coordinator(hass, room_s_f) as (coordinator, _, link, _):
            unit = link.for_unit(room_s_f.slave)
            unit.holding[REGISTER_EXTRACT_AIR_TEMPERATURE] = (
                _float_words(20.98) + _float_words(math.nan) + _float_words(12.8)
            )
            unit.holding[REGISTER_SUPPLY_AIR_TEMPERATURE] = _float_words(math.nan)
            unit.holding[REGISTER_HUMIDITY_EXTRACT_AIR] = [50]
            unit.holding[REGISTER_HUMIDITY_SUPPLY_AIR] = [45]
            coordinator.data = {"unit_1": RoomState(extract_air_flow=30, supply_air_flow=30)}
            coordinator.data["unit_1"] = coordinator.data["unit_1"].with_read_health(
                "flow", read_ok(dt_util.utcnow())
            )
            skip_startup(coordinator)

            await _run_only_job_tick(coordinator, "temperature")

            assert coordinator.read_group_available("unit_1", "temperature") is True
            assert coordinator.read_group_available("unit_1", "air_quality") is True
            assert coordinator.data_health_stale("unit_1") is False

            data_health = MeltemDataHealthBinarySensor(coordinator, room_s_f)
            assert data_health.is_on is False

            extract_temp = MeltemSensorEntity(
                coordinator, room_s_f, descriptions["extract_air_temperature"]
            )
            exhaust_temp = MeltemSensorEntity(
                coordinator, room_s_f, descriptions["exhaust_temperature"]
            )
            outdoor_temp = MeltemSensorEntity(
                coordinator, room_s_f, descriptions["outdoor_air_temperature"]
            )
            dew_point = MeltemSensorEntity(
                coordinator, room_s_f, descriptions["dew_point_extract_air"]
            )
            abs_hum = MeltemSensorEntity(
                coordinator, room_s_f, descriptions["absolute_humidity_extract_air"]
            )
            hrv = MeltemSensorEntity(
                coordinator, room_s_f, descriptions["heat_recovery_efficiency"]
            )
            mold = MeltemMoldRiskSensor(coordinator, room_s_f)

            assert extract_temp.available is True
            assert extract_temp.native_value == pytest.approx(20.98)
            assert exhaust_temp.available is True
            assert exhaust_temp.native_value == pytest.approx(12.8)
            assert outdoor_temp.available is True
            assert outdoor_temp.native_value is None
            assert dew_point.available is True
            assert dew_point.native_value == pytest.approx(10.1, abs=0.2)
            assert abs_hum.available is True
            assert abs_hum.native_value == pytest.approx(9.14, abs=0.05)
            assert mold.available is True
            assert mold.native_value == "low"
            assert hrv.available is True
            assert hrv.native_value is None
            assert hrv.extra_state_attributes == {"calculation_status": "missing_readings"}

    async def test_partial_temperature_read_proves_the_gateway_and_room_answered(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, clock: SimpleNamespace
    ) -> None:
        _bind_modbus_clock(monkeypatch, clock)
        outcomes: list[str] = []
        async with real_client_coordinator(hass, _UNIT_F_SUPPORTED, on_request=outcomes.append) as (
            coordinator,
            client,
            link,
            _,
        ):
            unit = link.for_unit(_UNIT_F_SUPPORTED.slave)
            unit.holding[REGISTER_EXTRACT_AIR_TEMPERATURE] = [0, 0, 0, 0, 0, 0]
            unit.fail_read(REGISTER_SUPPLY_AIR_TEMPERATURE, ModbusTimeoutError("silent"))
            coordinator.data = {"unit_1": RoomState(target_level=20)}
            skip_startup(coordinator)

            for _ in range(3):
                await _run_only_job_tick(coordinator, "temperature")
                clock.now += 1

            assert outcomes.count("no_answer") == 1
            assert outcomes.count("success") == 1
            state = coordinator.safe_data["unit_1"]
            assert state.exhaust_temperature == 0.0
            assert state.read_health_for("temperature").last_error_timed_out
            assert state.read_health_for("temperature").consecutive_failures == 1
            assert transport_failure_count(coordinator) == 0
            assert coordinator.backoff_seconds is None
            # The answered blocks keep the unit reachable despite the paused reads.
            assert client.read_quarantined(_UNIT_F_SUPPORTED.slave)
            assert coordinator.room_available("unit_1")

            unit.fail_read(REGISTER_SUPPLY_AIR_TEMPERATURE, None)
            await _run_only_job_tick(coordinator, "temperature")
            assert outcomes.count("success") == 1
            assert coordinator.safe_data["unit_1"].read_health_for("temperature") == (
                state.read_health_for("temperature")
            )

    async def test_mixed_rf_failures_neither_mark_an_outage_nor_hide_the_recovery(
        self, hass: HomeAssistant, clock: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        _bind_modbus_clock(monkeypatch, clock)
        refused_registers = (
            REGISTER_DEVICE_FAULT,
            REGISTER_VALUE_ERROR_STATUS,
        )
        async with real_client_coordinator(hass, ROOM_1, ROOM_2) as (
            coordinator,
            client,
            link,
            _,
        ):
            for key in (
                "device_fault",
                "value_error_status",
                "rf_signal_strength",
            ):
                coordinator.set_optional_room_entity_enabled("unit_1", key, True)
            unit = link.for_unit(ROOM_1.slave)
            for register in refused_registers:
                unit.holding[register] = 0
                unit.fail_read(register, AcknowledgeError())
            unit.holding[REGISTER_RF_SIGNAL_STRENGTH] = 42
            unit.fail_read(REGISTER_RF_SIGNAL_STRENGTH, ModbusTimeoutError("silent"))
            coordinator.data = {
                "unit_1": RoomState(target_level=30),
                "unit_2": RoomState(target_level=40),
            }
            coordinator.room_runtime("unit_1").read_failures = 2
            skip_startup(coordinator)

            async def _poll_rf() -> None:
                await _run_only_job_tick(coordinator, "rf", room_key="unit_1")
                clock.now += 1

            await _poll_rf()
            first = coordinator.safe_data["unit_1"]
            assert not first.read_health_for("device_fault").last_error_timed_out
            assert first.read_health_for("rf_signal").last_error_timed_out
            assert coordinator.room_runtime("unit_1").read_failures == 2
            # Bridge-local RF answers neither count as a unit answer nor end the streak.
            assert client.seconds_since_successful_read(ROOM_1.slave) is None
            assert coordinator.room_available("unit_1")
            assert coordinator.room_available("unit_2")
            assert coordinator.backoff_seconds is None

            first_reads = [event.address for event in unit.read_events]
            await _poll_rf()
            second = coordinator.safe_data["unit_1"]
            assert second.read_health_for("device_fault") == first.read_health_for("device_fault")
            assert second.read_health_for("value_error") == first.read_health_for("value_error")
            assert second.read_health_for("rf_signal").consecutive_failures == 1
            assert unit.read_events[len(first_reads) :] == []
            assert coordinator.room_runtime("unit_1").read_failures == 2
            assert coordinator.room_available("unit_1")
            assert transport_failure_count(coordinator) == 0

            for _ in range(2):
                await _poll_rf()
            assert coordinator.room_available("unit_1")
            assert coordinator.room_available("unit_2")
            assert coordinator.backoff_seconds is None

            for register in refused_registers:
                unit.fail_read(register, None)
            unit.fail_read(REGISTER_RF_SIGNAL_STRENGTH, None)
            # Advance past both component backoff and the read recovery pause, staying under the
            # room silence threshold.
            clock.now += 60
            await _poll_rf()
            recovered = coordinator.safe_data["unit_1"]
            for group in ("rf_signal", "device_fault", "value_error"):
                health = recovered.read_health_for(group)
                assert health.consecutive_failures == 0, group
                assert health.last_error is None, group
                assert health.last_successful_read is not None, group
            assert recovered.rf_signal_strength == 42
            # Bridge-local RF answers still neither count as a unit answer nor end the streak.
            assert coordinator.room_runtime("unit_1").read_failures == 2
            assert client.seconds_since_successful_read(ROOM_1.slave) is None
            assert coordinator.room_available("unit_1")
            assert coordinator.room_available("unit_2")
            assert coordinator.backoff_seconds is None

    async def test_backed_off_flow_job_preserves_room_failure_streak_until_success(
        self, hass: HomeAssistant, clock: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        _bind_modbus_clock(monkeypatch, clock)
        async with real_client_coordinator(
            hass, ROOM_1, max_requests_per_second=2.0, client_max_requests_per_second=2.0
        ) as (coordinator, _, link, _):
            unit = link.for_unit(ROOM_1.slave)
            unit.holding.update(
                {
                    REGISTER_EXTRACT_AIR_FLOW: [30, 30],
                    REGISTER_MODE_STATUS: [3, 60, 0],
                }
            )
            unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, AcknowledgeError())
            unit.fail_read(REGISTER_MODE_STATUS, AcknowledgeError())
            coordinator.data = {"unit_1": RoomState(target_level=30)}
            coordinator.room_runtime("unit_1").read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES - 1
            job = due_job("flow")

            first = await run_job(coordinator, coordinator.data, job)
            assert (
                coordinator.room_runtime("unit_1").read_failures == ROOM_UNAVAILABLE_AFTER_FAILURES
            )
            assert not coordinator.room_available("unit_1")
            reads_after_failure = len(unit.read_events)

            second = await run_job(coordinator, first, job)

            assert len(unit.read_events) == reads_after_failure
            assert (
                coordinator.room_runtime("unit_1").read_failures == ROOM_UNAVAILABLE_AFTER_FAILURES
            )
            assert not coordinator.room_available("unit_1")

            # Advance past both airflow and mode-status backoffs so the next poll retries both.
            clock.now += 60
            unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, None)
            unit.fail_read(REGISTER_MODE_STATUS, None)

            recovered = await run_job(coordinator, second, job)

            assert recovered["unit_1"].read_health_for("flow").last_error is None
            assert coordinator.room_runtime("unit_1").read_failures == 0
            assert coordinator.room_available("unit_1")

    async def test_fully_skipped_job_does_not_clear_gateway_backoff(
        self, hass: HomeAssistant
    ) -> None:
        async with real_client_coordinator(hass, ROOM_1) as (coordinator, _, link, _):
            unit = link.for_unit(ROOM_1.slave)
            unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, AcknowledgeError())
            unit.fail_read(REGISTER_MODE_STATUS, AcknowledgeError())
            coordinator.data = await run_job(
                coordinator,
                {"unit_1": RoomState(target_level=30, supply_air_flow=30)},
                due_job("flow"),
            )
            reads_before = len(unit.read_events)
            start_backoff(coordinator)
            assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS
            skip_startup(coordinator)

            await _run_only_job_tick(coordinator, "flow")

            assert len(unit.read_events) == reads_before
            assert transport_failure_count(coordinator) == TRANSPORT_BACKOFF_AFTER_FAILURES
            assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS

    @pytest.mark.parametrize("secondary_timeout", [False, True], ids=("answered", "timeout"))
    async def test_secondary_read_tracks_link_without_clearing_flow_failure(
        self, hass: HomeAssistant, secondary_timeout: bool
    ) -> None:
        async with real_client_coordinator(hass, ROOM_1) as (coordinator, _, link, _):
            unit = link.for_unit(ROOM_1.slave)
            unit.holding[REGISTER_MODE_STATUS] = [3, 60, 0]
            unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, AcknowledgeError())
            coordinator.data = await run_job(
                coordinator, {"unit_1": RoomState(supply_air_flow=30)}, due_job("flow")
            )
            assert coordinator.room_runtime("unit_1").read_failures == 1
            if secondary_timeout:
                unit.fail_read(REGISTER_MODE_STATUS, ModbusTimeoutError("silent"))
                for _ in range(TRANSPORT_BACKOFF_AFTER_FAILURES - 1):
                    record_transport_failure(coordinator)
            else:
                start_backoff(coordinator)
            reads_before = len(unit.read_events)
            skip_startup(coordinator)

            await _run_only_job_tick(coordinator, "flow")

            assert [
                event.address
                for event in unit.read_events[reads_before:]
                if event.register_type == "holding"
            ] == [REGISTER_MODE_STATUS]
            assert coordinator.room_runtime("unit_1").read_failures == 1
            assert transport_failure_count(coordinator) == (
                TRANSPORT_BACKOFF_AFTER_FAILURES if secondary_timeout else 0
            )
            assert coordinator.backoff_seconds == (
                TRANSPORT_BACKOFF_START_SECONDS if secondary_timeout else None
            )

    async def test_backed_off_component_does_not_add_failed_group_counts(
        self, hass: HomeAssistant
    ) -> None:
        cumulative = _cumulative_diagnostics()
        async with real_client_coordinator(
            hass, ROOM_1, max_requests_per_second=2.0, cumulative_diagnostics=cumulative
        ) as (coordinator, _, link, _):
            unit = link.for_unit(ROOM_1.slave)
            unit.holding[REGISTER_EXTRACT_AIR_FLOW] = [30, 30]
            unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, AcknowledgeError())

            first = await run_job(coordinator, {}, due_job("flow"))
            first_health = first["unit_1"].read_health_for("flow")
            assert cumulative.failed_read_groups == 1
            failures_after_attempt = cumulative.request_failures

            second = await run_job(coordinator, first, due_job("flow"))

            assert cumulative.failed_read_groups == 1
            assert cumulative.request_failures == failures_after_attempt
            assert second["unit_1"].read_health_for("flow") == first_health

    async def test_airflow_timeouts_do_not_recount_a_backed_off_mode(
        self, hass: HomeAssistant, clock: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        _bind_modbus_clock(monkeypatch, clock)
        cumulative = _cumulative_diagnostics()
        async with real_client_coordinator(hass, ROOM_1, cumulative_diagnostics=cumulative) as (
            coordinator,
            _,
            link,
            _,
        ):
            unit = link.for_unit(ROOM_1.slave)
            unit.holding[REGISTER_EXTRACT_AIR_FLOW] = [30, 30]
            unit.holding[REGISTER_MODE_STATUS] = [3, 60, 0]
            unit.fail_read(REGISTER_MODE_STATUS, AcknowledgeError())
            state = await run_job(coordinator, {}, due_job("flow"))
            original = cumulative.diagnostics()["read_failures"]
            assert original == {"unit_1": {"flow_control": 1, "intensive": 1}}
            unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, ModbusTimeoutError("silent"))
            for _ in range(2):
                state = await run_job(coordinator, state, due_job("flow"))
            assert cumulative.diagnostics()["read_failures"] == {
                "unit_1": {"flow": 1, "flow_control": 1, "intensive": 1}
            }

    async def test_successful_read_merges_state(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass, ROOM_1, ROOM_2)
        client.next_read_state = RoomState(target_level=77)
        previous = {
            "unit_1": RoomState(target_level=10),
            "unit_2": RoomState(target_level=20),
        }

        result = await run_job(coordinator, previous, due_job("flow"))

        assert result["unit_1"].target_level == 77
        assert result["unit_2"].target_level == 20

    async def test_pending_balanced_write_reads_exact_target_on_airflow_poll(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = build_with_fresh_airflow(hass)
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (65, 65))
        client.next_read_state = _fresh_manual_state()
        client.next_balanced_target_readback = 65

        result = await run_job(coordinator, {}, due_job("flow"))

        assert client.target_read_calls == ["unit_1"]
        assert result["unit_1"].balanced_target_readback == 65
        confirm_pending_writes(coordinator, result)
        assert write_status(coordinator, "airflow_levels") == "confirmed"

    async def test_balanced_write_mismatch_can_recover_with_later_exact_readback(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = build_with_fresh_airflow(hass)
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (63, 63))
        client.next_read_state = RoomState(
            operation_mode="unbalanced",
            target_level=63,
            extract_target_level=60,
        ).with_read_health("flow_control", read_ok(dt_util.utcnow()))

        first_result = await run_job(coordinator, {}, due_job("flow"))
        confirm_pending_writes(coordinator, first_result)

        confirmation = coordinator.write_confirmations.get("unit_1", "airflow_levels")
        assert confirmation is not None
        assert confirmation.status == "mismatch"
        assert confirmation.actual_value == (63, 60)
        assert client.target_read_calls == []

        client.next_read_state = _fresh_manual_state()
        client.next_balanced_target_readback = 63

        second_result = await run_job(coordinator, first_result, due_job("flow"))
        confirm_pending_writes(coordinator, second_result)

        confirmation = coordinator.write_confirmations.get("unit_1", "airflow_levels")
        assert confirmation is not None
        assert client.target_read_calls == ["unit_1"]
        assert second_result["unit_1"].balanced_target_readback == 63
        assert confirmation.status == "confirmed"
        assert confirmation.actual_value == (63, 63)

    async def test_poll_without_pending_balanced_write_skips_target_register(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = build_with_fresh_airflow(hass)
        client.next_read_state = _fresh_manual_state()

        with patch.object(
            coordinator,
            "_read_balanced_target_if_pending",
            wraps=coordinator._read_balanced_target_if_pending,
        ) as check_target:
            await run_job(coordinator, {}, due_job("flow"))

        check_target.assert_awaited_once()
        assert client.target_read_calls == []

    async def test_unbalanced_write_skips_balanced_target_register(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = build_with_fresh_airflow(hass)
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (40, 60))
        client.next_read_state = RoomState(
            operation_mode="unbalanced",
            target_level=40,
            extract_target_level=60,
        ).with_read_health("flow_control", read_ok(dt_util.utcnow()))

        with patch.object(
            coordinator,
            "_read_balanced_target_if_pending",
            wraps=coordinator._read_balanced_target_if_pending,
        ) as check_target:
            await run_job(coordinator, {}, due_job("flow"))

        check_target.assert_awaited_once()
        assert client.target_read_calls == []

    async def test_unreadable_target_register_does_not_confirm_from_status_or_measured_airflow(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = build_with_fresh_airflow(hass)
        client.next_read_state = RoomState(
            operation_mode="manual",
            target_level=65,
            balanced_target_readback=None,
        ).with_read_health("flow_control", read_ok(dt_util.utcnow()))
        client.target_read_error = MeltemModbusError("read 41121 refused")
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (65, 65))

        result = await run_job(coordinator, {}, due_job("flow"))
        confirm_pending_writes(coordinator, result)

        assert client.target_read_calls == ["unit_1"]
        assert result["unit_1"].balanced_target_readback is None
        assert write_status(coordinator, "airflow_levels") == "pending"

    async def test_target_register_is_not_read_after_the_health_retention(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = build_with_fresh_airflow(hass)
        client.next_read_state = _fresh_manual_state()
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (65, 65))
        coordinator.write_confirmations.set_status("unit_1", "airflow_levels", WriteStatus.MISMATCH)
        confirmation = coordinator.write_confirmations.get("unit_1", "airflow_levels")
        assert confirmation is not None
        assert confirmation.started_monotonic is not None
        coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"] = replace(
            confirmation,
            started_at=confirmation.started_at
            - timedelta(seconds=WRITE_HEALTH_RETENTION_SECONDS + 1),
            started_monotonic=confirmation.started_monotonic - (WRITE_HEALTH_RETENTION_SECONDS + 1),
        )

        with patch.object(
            coordinator,
            "_read_balanced_target_if_pending",
            wraps=coordinator._read_balanced_target_if_pending,
        ) as check_target:
            await run_job(coordinator, {}, due_job("flow"))

        check_target.assert_awaited_once()
        assert client.target_read_calls == []

    async def test_failing_target_register_warns_once_per_failing_streak(
        self, hass: HomeAssistant, caplog: pytest.LogCaptureFixture
    ) -> None:
        coordinator, client = build_with_fresh_airflow(hass)
        client.next_read_state = _fresh_manual_state()
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (65, 65))
        refused = MeltemModbusError("read 41121 refused")

        with caplog.at_level(logging.DEBUG, logger=_COORDINATOR_LOGGER):
            for error in (refused, refused, None, refused):
                client.target_read_error = error
                await run_job(coordinator, {}, due_job("flow"))

        assert len(client.target_read_calls) == 4
        assert [record.levelno for record in caplog.records] == [
            logging.WARNING,
            logging.DEBUG,
            logging.WARNING,
        ]
        assert all("read 41121 refused" in record.message for record in caplog.records)

    async def test_quick_mode_code_in_target_register_leaves_the_write_pending(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = build_with_fresh_airflow(hass)
        client.next_read_state = _fresh_manual_state()
        client.next_balanced_target_readback = None
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (65, 65))

        result = await run_job(coordinator, {}, due_job("flow"))
        confirm_pending_writes(coordinator, result)

        assert client.target_read_calls == ["unit_1"]
        assert result["unit_1"].balanced_target_readback is None
        assert write_status(coordinator, "airflow_levels") == "pending"

    async def test_unverifiable_balanced_write_is_judged_after_intensive_ends(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = build_with_fresh_airflow(hass)
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (65, 65))
        client.next_read_state = replace(_fresh_manual_state(), intensive_active=True)

        during = await run_job(coordinator, {}, due_job("flow"))
        confirm_pending_writes(coordinator, during)

        assert client.target_read_calls == []
        assert write_status(coordinator, "airflow_levels") == "unverifiable"

        client.next_read_state = _fresh_manual_state()
        client.next_balanced_target_readback = 65
        after = await run_job(coordinator, during, due_job("flow"))
        confirm_pending_writes(coordinator, after)

        assert client.target_read_calls == ["unit_1"]
        assert write_status(coordinator, "airflow_levels") == "confirmed"

    async def test_failed_read_preserves_previous(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        client.fail_rooms = {"unit_1"}
        previous = {"unit_1": RoomState(target_level=55)}

        result = await run_job(coordinator, previous, due_job("flow"))

        assert result["unit_1"].target_level == 55
        assert result["unit_1"].read_health_for("flow").consecutive_failures == 1

    async def test_failed_status_job_only_increments_status_health(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        client.fail_rooms = {"unit_1"}
        flow_health = replace(read_ok(dt_util.utcnow()), consecutive_failures=1)
        previous = {"unit_1": RoomState().with_read_health("flow", flow_health)}

        state = (await run_job(coordinator, previous, due_job("status")))["unit_1"]

        assert state.read_health_for("flow") == flow_health
        assert state.read_health_for("status").consecutive_failures == 1
        assert state.read_health_for("status").last_error == "boom: unit_1"

    @pytest.mark.parametrize("group", JOB_GROUPS, ids=lambda group: group.key)
    async def test_each_read_group_failure_is_isolated_and_recovers(
        self,
        hass: HomeAssistant,
        group: JobGroup,
    ) -> None:
        room = replace(ROOM_1, profile="ii_fc_voc")
        coordinator, client = build_polling_coordinator(hass, room)
        # Enable optional room entities so rf and fan_hours failure isolation is exercised too.
        for key in OPTIONAL_ROOM_ENTITY_KEYS:
            coordinator.set_optional_room_entity_enabled(room.key, key, True)
        read_groups = group.refresh_plan.read_groups()
        neighbor_group = "flow" if "status" in read_groups else "status"
        previous_time = dt_util.utcnow()
        neighbor_health = ReadHealth(
            last_attempt=previous_time,
            last_successful_read=previous_time,
            consecutive_failures=1,
            last_error="neighbor group failed",
        )
        previous_state = with_health(
            RoomState(target_level=55), read_groups, read_ok(previous_time)
        ).with_read_health(neighbor_group, neighbor_health)
        job = due_job(group.key, room.key)
        client.fail_rooms = {room.key}

        failed_states = await run_job(coordinator, {room.key: previous_state}, job)
        failed_state = failed_states[room.key]

        assert failed_state.target_level == 55
        for group_key in read_groups:
            health = failed_state.read_health_for(group_key)
            assert health.consecutive_failures == 1
            assert health.last_error == f"boom: {room.key}"
        assert failed_state.read_health_for(neighbor_group) == neighbor_health

        client.fail_rooms.clear()
        recovery_time = dt_util.utcnow()
        client.next_read_state = with_health(failed_state, read_groups, read_ok(recovery_time))

        recovered_state = (await run_job(coordinator, failed_states, job))[room.key]

        for group_key in read_groups:
            health = recovered_state.read_health_for(group_key)
            assert health.consecutive_failures == 0
            assert health.last_error is None
            assert health.last_successful_read == recovery_time
        assert recovered_state.read_health_for(neighbor_group) == neighbor_health
        assert recovered_state.target_level == 55

    async def test_repeated_failed_flow_reads_mark_airflow_stale(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        client.fail_rooms = {"unit_1"}
        state_map = {"unit_1": RoomState(target_level=55)}
        job = due_job("flow")

        for _ in range(READ_FAILURE_THRESHOLD):
            state_map = await run_job(coordinator, state_map, job)

        coordinator.data = state_map
        assert (
            state_map["unit_1"].read_health_for("flow").consecutive_failures
            == READ_FAILURE_THRESHOLD
        )
        assert coordinator.data_health_attributes("unit_1")["flow"]["stale"] is True
        assert coordinator.read_group_available("unit_1", "flow") is False

    async def test_other_job_success_does_not_clear_airflow_failures(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        flow_health = ReadHealth(
            last_attempt=dt_util.utcnow(),
            consecutive_failures=2,
            last_error="airflow block read failed",
        )
        previous = RoomState().with_read_health("flow", flow_health)
        client.next_read_state = replace(previous, error_status=False)

        result = await run_job(coordinator, {"unit_1": previous}, due_job("status"))

        assert result["unit_1"].read_health_for("flow").consecutive_failures == 2

    def test_airflow_data_becomes_stale_after_success_timestamp_expires(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_polling_coordinator(hass)
        expired = read_ok(dt_util.utcnow() - timedelta(seconds=AIRFLOW_STALE_AFTER_SECONDS + 1))
        coordinator.data = {
            "unit_1": RoomState(supply_air_flow=30).with_read_health("flow", expired)
        }

        assert coordinator.data_health_attributes("unit_1")["flow"]["stale"] is True
        assert coordinator.read_group_available("unit_1", "flow") is False

    def test_airflow_health_metadata_does_not_count_as_room_data(self) -> None:
        failed_read = ReadHealth(
            last_attempt=dt_util.utcnow(),
            consecutive_failures=1,
            last_error="read failed",
        )

        assert not RoomState().with_read_health("flow", failed_read).has_data

    def test_bridge_rf_fields_alone_do_not_count_as_room_data(self) -> None:
        bridge_only = RoomState(
            rf_comm_status=True,
            device_fault=False,
            value_error_status=False,
            rf_last_seen_age_seconds=120,
            rf_signal_strength=20,
        )

        assert not bridge_only.has_data

    async def test_bridge_only_status_answer_keeps_silent_unit_unavailable(
        self, hass: HomeAssistant
    ) -> None:
        async with real_client_coordinator(hass, ROOM_1) as (coordinator, client, link, _):
            unit = link.for_unit(ROOM_1.slave)
            unit.holding[REGISTER_RF_COMM_STATUS] = 1
            unit.fail_read(REGISTER_ERROR_STATUS, AcknowledgeError())

            state, outcome = await client.read_room(
                ROOM_1, RoomState(), RefreshPlan.only(refresh_status=True)
            )
            assert state.rf_comm_status is True
            assert state.error_status is None
            assert not state.has_data
            assert not outcome.unit_success_groups

            coordinator.data = {"unit_1": state}
            assert coordinator.room_available("unit_1") is False

    def test_failed_but_never_read_group_is_not_reported_as_healthy(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = build_polling_coordinator(hass)
        # A timeout says nothing about the unit, so it waits for the failure threshold.
        health = ReadHealth(
            last_attempt=dt_util.utcnow(),
            consecutive_failures=1,
            last_error="read failed",
            last_error_timed_out=True,
        )
        coordinator.data = {"unit_1": RoomState().with_read_health("flow", health)}
        coordinator.last_update_success = True
        sensor = MeltemDataHealthBinarySensor(coordinator, ROOM_1)

        assert sensor.is_on is None
        flow_attributes = sensor.extra_state_attributes["flow"]
        assert isinstance(flow_attributes, Mapping)
        assert flow_attributes["stale"] is None

        coordinator.data = {
            "unit_1": RoomState().with_read_health(
                "flow", replace(health, consecutive_failures=READ_FAILURE_THRESHOLD)
            )
        }
        assert sensor.is_on is True
        flow_attributes = sensor.extra_state_attributes["flow"]
        assert isinstance(flow_attributes, Mapping)
        assert flow_attributes["stale"] is True

    async def test_refused_fan_hours_while_hours_is_skipped_does_not_increment_room_failures(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = build_polling_coordinator(hass)
        state = RoomState(target_level=30)
        coordinator.data = {"unit_1": state}
        outcome = ReadJobOutcome(
            attempted_groups=frozenset({"fan_hours"}),
            recorded_groups=frozenset({"fan_hours"}),
            errors={"fan_hours": "illegal address"},
            answered=True,
        )
        try:
            with patch.object(client, "read_room", return_value=RoomRead(state, outcome)):
                result = await execute_job(coordinator, coordinator.data, due_job("hours"))

            assert not result.link_failure
            assert result.error is not None
            assert coordinator.room_runtime("unit_1").read_failures == 0
            assert coordinator.room_available("unit_1")
        finally:
            await coordinator.async_shutdown()
