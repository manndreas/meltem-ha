"""Integration tests for scheduled room read jobs and error classification."""

from __future__ import annotations

import logging
import time
from collections.abc import Mapping
from dataclasses import replace
from datetime import timedelta
from types import SimpleNamespace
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
from modbus_connection.mock import MockModbusConnection
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.binary_sensor import (
    MeltemDataHealthBinarySensor,
)
from custom_components.meltem_ventilation.const import (
    DOMAIN,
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
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.missing_sensors import MISSING_SENSOR_ISSUE_AFTER_READS
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemModbusError,
    supported_entity_keys_for_profile,
)
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    RefreshPlan,
    RoomConfig,
    RoomState,
)
from custom_components.meltem_ventilation.polling import (
    JOB_GROUPS,
    TRANSPORT_BACKOFF_START_SECONDS,
    JobGroup,
)

# ---------------------------------------------------------------------------
#  Helpers
from ._coordinator_test_helpers import (
    _ROOM_1,
    _ROOM_2,
    _build,
    _build_with_fresh_airflow,
    _due_job,
    _fresh_manual_state,
    _read_ok,
    _skip_settle_delays,
    _with_health,
    clock_fixture,
)
from .common import allow_next_read, run_job, run_tick, skip_startup


class TestReadOneJob:
    @pytest.mark.parametrize(
        ("device_name", "unit_name"),
        [("Meltem Modbus Unit 2", "Meltem Modbus Unit 2"), (None, "Unit 2")],
        ids=("device-name", "no-device"),
    )
    async def test_sensor_placeholders_raise_a_repair_issue_until_a_value_arrives(
        self, hass: HomeAssistant, device_name: str | None, unit_name: str
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(_ROOM_2.slave)
        unit.holding.update(
            {
                REGISTER_EXTRACT_AIR_TEMPERATURE: [0, 0] * 3,
                REGISTER_SUPPLY_AIR_TEMPERATURE: [0, 0],
                REGISTER_HUMIDITY_EXTRACT_AIR: [45, 32767],
                REGISTER_HUMIDITY_SUPPLY_AIR: [47],
            }
        )
        client = MeltemModbusClient(link.for_unit, port="/dev/test", max_requests_per_second=1000)
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
        entry.add_to_hass(hass)
        if device_name is not None:
            dr.async_get(hass).async_get_or_create(
                config_entry_id=entry.entry_id,
                identifiers={(DOMAIN, _ROOM_2.key)},
                name=device_name,
            )
        coordinator = MeltemDataUpdateCoordinator(
            hass, config_entry=entry, client=client, rooms=[_ROOM_2], max_requests_per_second=1000
        )
        issue_id = f"missing_sensors_{entry.entry_id}_unit_2"
        issues = ir.async_get(hass)
        try:
            for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
                coordinator.data = await run_job(
                    coordinator, coordinator.safe_data, _due_job("temperature", "unit_2")
                )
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
                coordinator, coordinator.safe_data, _due_job("temperature", "unit_2")
            )
            assert coordinator.safe_data["unit_2"].co2_extract_air == 800
            assert issues.async_get_issue(DOMAIN, issue_id) is None

            unit.holding[REGISTER_CO2_EXTRACT_AIR] = 32767
            for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
                coordinator.data = await run_job(
                    coordinator, coordinator.safe_data, _due_job("temperature", "unit_2")
                )
            assert issues.async_get_issue(DOMAIN, issue_id) is not None
        finally:
            await coordinator.async_shutdown()
            client.shutdown()
        # Unloading keeps the issue; the next setup drops it once the profile has no CO2.
        assert issues.async_get_issue(DOMAIN, issue_id) is not None
        reloaded = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=client,
            rooms=[replace(_ROOM_2, profile="ii_f")],
            max_requests_per_second=1000,
        )
        await reloaded.async_shutdown()
        assert issues.async_get_issue(DOMAIN, issue_id) is None

    async def test_quarantined_room_recovers_after_the_pause(
        self, hass: HomeAssistant, clock: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.time",
            SimpleNamespace(monotonic=lambda: clock.now),
        )

        async def advance(seconds: float) -> None:
            clock.now += seconds

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", advance
        )
        link = MockModbusConnection()
        unit = link.for_unit(_ROOM_1.slave)
        unit.holding[REGISTER_EXTRACT_AIR_FLOW] = [30, 30]
        unit.holding[REGISTER_MODE_STATUS] = [3, 60, 0]
        client = MeltemModbusClient(link.for_unit, port="/dev/test", max_requests_per_second=1000)
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
        entry.add_to_hass(hass)
        cumulative = CumulativeDiagnostics(MagicMock(), None)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=client,
            rooms=[_ROOM_1],
            max_requests_per_second=1000,
            cumulative_diagnostics=cumulative,
        )
        try:
            coordinator.data = await run_job(coordinator, {}, _due_job("flow"))
            unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, ModbusTimeoutError("silent"))
            coordinator.data = await run_job(coordinator, coordinator.data, _due_job("flow"))
            # One lost telegram pauses the reads but keeps the valid cached values.
            assert client.read_quarantined(_ROOM_1.slave)
            assert coordinator.room_available("unit_1")
            health = coordinator.safe_data["unit_1"].group_read_health
            reads = len(unit.read_events)
            failures = cumulative.failed_read_groups
            result = await coordinator._async_execute_job(coordinator.data, _due_job("flow"))
            coordinator.data = result.states
            assert len(unit.read_events) == reads
            assert coordinator.safe_data["unit_1"].group_read_health == health
            assert cumulative.failed_read_groups == failures
            assert not result.attempted

            clock.now += TRANSPORT_READ_RECOVERY_SECONDS
            assert coordinator.room_available("unit_1")
            unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, None)
            coordinator.data = await run_job(coordinator, coordinator.data, _due_job("flow"))
            assert coordinator.room_available("unit_1")
            assert not client.read_quarantined(_ROOM_1.slave)
            assert coordinator.safe_data["unit_1"].read_health_for("flow").last_error is None
        finally:
            client.shutdown()

    async def test_only_gateway_rf_status_does_not_clear_a_room_failure_streak(
        self, hass: HomeAssistant
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding[REGISTER_RF_COMM_STATUS] = 0
        room = replace(_ROOM_1, supported_entity_keys=frozenset({"rf_comm_status"}))
        client = MeltemModbusClient(link.for_unit, port="/dev/test", max_requests_per_second=1000)
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
        entry.add_to_hass(hass)
        coordinator = MeltemDataUpdateCoordinator(
            hass, config_entry=entry, client=client, rooms=[room], max_requests_per_second=1000
        )
        coordinator.data = {"unit_1": RoomState(target_level=20)}
        coordinator.room_runtime("unit_1").read_failures = 2
        skip_startup(coordinator)
        for job in coordinator.poll_jobs:
            job.next_due = 0.0 if job.key == "status" else float("inf")
        allow_next_read(coordinator)

        try:
            coordinator.data = await run_tick(coordinator)

            assert [event.address for event in unit.read_events] == [REGISTER_RF_COMM_STATUS]
            assert coordinator.room_runtime("unit_1").read_failures == 2
            assert coordinator.backoff_seconds is None
        finally:
            await coordinator.async_shutdown()
            client.shutdown()

    async def test_gateway_rf_status_does_not_make_an_unreadable_room_reachable(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", AsyncMock()
        )
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.fail_read(REGISTER_ERROR_STATUS, IllegalDataAddressError())
        unit.holding[REGISTER_RF_COMM_STATUS] = 0
        client = MeltemModbusClient(link.for_unit, port="/dev/test", max_requests_per_second=1000)
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
        entry.add_to_hass(hass)
        coordinator = MeltemDataUpdateCoordinator(
            hass, config_entry=entry, client=client, rooms=[_ROOM_1], max_requests_per_second=1000
        )
        coordinator.data = {"unit_1": RoomState(target_level=20)}
        skip_startup(coordinator)

        try:
            for _ in range(3):
                for job in coordinator.poll_jobs:
                    job.next_due = 0.0 if job.key == "status" else float("inf")
                allow_next_read(coordinator)
                coordinator.data = await run_tick(coordinator)

            assert not coordinator.room_available("unit_1")
            assert coordinator.backoff_seconds is None
            assert coordinator._scheduler.consecutive_transport_failures == 0
        finally:
            await coordinator.async_shutdown()
            client.shutdown()

    async def test_bridge_rf_job_does_not_clear_room_failures_or_quarantine(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", AsyncMock()
        )
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding.update(
            {
                REGISTER_RF_LAST_SEEN_AGE: [25],
                REGISTER_DEVICE_FAULT: [0],
                REGISTER_VALUE_ERROR_STATUS: [0],
                REGISTER_RF_SIGNAL_STRENGTH: [65493],
            }
        )
        client = MeltemModbusClient(link.for_unit, port="/dev/test", max_requests_per_second=1000)
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
        entry.add_to_hass(hass)
        coordinator = MeltemDataUpdateCoordinator(
            hass, config_entry=entry, client=client, rooms=[_ROOM_1], max_requests_per_second=1000
        )
        coordinator.data = {"unit_1": RoomState(target_level=20)}
        coordinator.room_runtime("unit_1").read_failures = 3
        skip_startup(coordinator)

        try:
            for job in coordinator.poll_jobs:
                job.next_due = 0.0 if job.key == "rf" else float("inf")
            allow_next_read(coordinator)
            coordinator.data = await run_tick(coordinator)

            assert coordinator.safe_data["unit_1"].rf_last_seen_age_seconds == 25
            assert coordinator.safe_data["unit_1"].rf_signal_strength == -43
            assert coordinator.room_runtime("unit_1").read_failures == 3
            assert not coordinator.room_available("unit_1")
            assert client.seconds_since_successful_read(2) is None
        finally:
            await coordinator.async_shutdown()
            client.shutdown()

    async def test_partial_group_skip_preserves_health_but_counts_actual_answers(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", AsyncMock()
        )
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding[41000] = [0, 0, 0, 0, 0, 0]
        unit.fail_read(REGISTER_SUPPLY_AIR_TEMPERATURE, AcknowledgeError())
        room = RoomConfig(
            key="unit_1",
            name="Unit 1",
            profile="ii_f",
            slave=2,
            supported_entity_keys=frozenset(supported_entity_keys_for_profile("ii_f")),
        )
        client = MeltemModbusClient(link.for_unit, port="/dev/test", max_requests_per_second=1000)
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
        entry.add_to_hass(hass)
        coordinator = MeltemDataUpdateCoordinator(
            hass, config_entry=entry, client=client, rooms=[room], max_requests_per_second=1000
        )
        coordinator.data = {"unit_1": RoomState(target_level=20)}
        skip_startup(coordinator)

        async def _poll() -> None:
            for job in coordinator.poll_jobs:
                job.next_due = 0.0 if job.key == "temperature" else float("inf")
            allow_next_read(coordinator)
            coordinator.data = await run_tick(coordinator)

        try:
            await _poll()
            health = coordinator.safe_data["unit_1"].read_health_for("temperature")
            reads_before = len(unit.read_events)
            for _ in range(3):
                coordinator._on_transport_failure()
            coordinator.room_runtime("unit_1").read_failures = 2
            await _poll()

            assert REGISTER_SUPPLY_AIR_TEMPERATURE not in [
                event.address for event in unit.read_events[reads_before:]
            ]
            assert coordinator.safe_data["unit_1"].read_health_for("temperature") == health
            assert coordinator.backoff_seconds is None
            assert coordinator._scheduler.consecutive_transport_failures == 0
            assert coordinator.room_runtime("unit_1").read_failures == 0
        finally:
            await coordinator.async_shutdown()
            client.shutdown()

    async def test_partial_temperature_read_proves_the_gateway_and_room_answered(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, clock: SimpleNamespace
    ) -> None:
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", AsyncMock()
        )
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding[41000] = [0, 0, 0, 0, 0, 0]
        unit.fail_read(REGISTER_SUPPLY_AIR_TEMPERATURE, ModbusTimeoutError("silent"))
        outcomes: list[str] = []
        room = RoomConfig(
            key="unit_1",
            name="Unit 1",
            profile="ii_f",
            slave=2,
            supported_entity_keys=frozenset(supported_entity_keys_for_profile("ii_f")),
        )
        client = MeltemModbusClient(
            link.for_unit,
            port="/dev/test",
            max_requests_per_second=1000,
            on_request=outcomes.append,
        )
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
        entry.add_to_hass(hass)
        coordinator = MeltemDataUpdateCoordinator(
            hass, config_entry=entry, client=client, rooms=[room], max_requests_per_second=1000
        )
        coordinator.data = {"unit_1": RoomState(target_level=20)}
        skip_startup(coordinator)

        try:
            for _ in range(3):
                for job in coordinator.poll_jobs:
                    job.next_due = 0.0 if job.key == "temperature" else float("inf")
                allow_next_read(coordinator)
                coordinator.data = await run_tick(coordinator)
                clock.now += 1

            assert outcomes.count("no_answer") == 1
            assert outcomes.count("success") == 1
            state = coordinator.safe_data["unit_1"]
            assert state.exhaust_temperature == 0.0
            assert state.read_health_for("temperature").last_error_timed_out
            assert state.read_health_for("temperature").consecutive_failures == 1
            assert coordinator._scheduler.consecutive_transport_failures == 0
            assert coordinator.backoff_seconds is None
            # The answered blocks keep the unit reachable despite the paused reads.
            assert client.read_quarantined(_ROOM_1.slave)
            assert coordinator.room_available("unit_1")

            unit.fail_read(REGISTER_SUPPLY_AIR_TEMPERATURE, None)
            for job in coordinator.poll_jobs:
                job.next_due = 0.0 if job.key == "temperature" else float("inf")
            allow_next_read(coordinator)
            coordinator.data = await run_tick(coordinator)
            assert coordinator.safe_data["unit_1"].read_health_for("temperature") == (
                state.read_health_for("temperature")
            )
        finally:
            await coordinator.async_shutdown()
            client.shutdown()

    async def test_mixed_rf_failures_neither_mark_an_outage_nor_hide_the_recovery(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(_ROOM_1.slave)
        refused_registers = (
            REGISTER_DEVICE_FAULT,
            REGISTER_VALUE_ERROR_STATUS,
            REGISTER_RF_LAST_SEEN_AGE,
        )
        for register in refused_registers:
            unit.holding[register] = 0
            unit.fail_read(register, AcknowledgeError())
        unit.holding[REGISTER_RF_SIGNAL_STRENGTH] = 42
        unit.fail_read(REGISTER_RF_SIGNAL_STRENGTH, ModbusTimeoutError("silent"))
        client = MeltemModbusClient(link.for_unit, port="/dev/test", max_requests_per_second=1000)
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", version=1, source="user")
        entry.add_to_hass(hass)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=client,
            rooms=[_ROOM_1, _ROOM_2],
            max_requests_per_second=1000,
        )
        coordinator.data = {
            "unit_1": RoomState(target_level=30),
            "unit_2": RoomState(target_level=40),
        }
        coordinator.room_runtime("unit_1").read_failures = 2
        skip_startup(coordinator)
        for job in coordinator.poll_jobs:
            job.next_due = 0.0 if job.room_key == "unit_1" and job.key == "rf" else float("inf")

        async def _poll_rf() -> None:
            allow_next_read(coordinator)
            for job in coordinator.poll_jobs:
                if job.room_key == "unit_1" and job.key == "rf":
                    job.next_due = 0.0
            coordinator.data = await run_tick(coordinator)
            clock.now += 1

        await _poll_rf()
        first = coordinator.safe_data["unit_1"]
        assert not first.read_health_for("rf_last_seen").last_error_timed_out
        assert first.read_health_for("rf_signal").last_error_timed_out
        assert coordinator.room_runtime("unit_1").read_failures == 2
        # Bridge-local RF answers neither count as a unit answer nor end the streak.
        assert client.seconds_since_successful_read(_ROOM_1.slave) is None
        assert coordinator.room_available("unit_1")
        assert coordinator.room_available("unit_2")
        assert coordinator.backoff_seconds is None

        first_reads = [event.address for event in unit.read_events]
        await _poll_rf()
        second = coordinator.safe_data["unit_1"]
        assert second.read_health_for("rf_last_seen") == first.read_health_for("rf_last_seen")
        assert second.read_health_for("device_fault") == first.read_health_for("device_fault")
        assert second.read_health_for("value_error") == first.read_health_for("value_error")
        assert second.read_health_for("rf_signal").consecutive_failures == 1
        assert unit.read_events[len(first_reads) :] == []
        assert coordinator.room_runtime("unit_1").read_failures == 2
        assert coordinator.room_available("unit_1")
        assert coordinator._scheduler.consecutive_transport_failures == 0

        for _ in range(2):
            await _poll_rf()
        assert coordinator.room_available("unit_1")
        assert coordinator.room_available("unit_2")
        assert coordinator.backoff_seconds is None

        for register in refused_registers:
            unit.fail_read(register, None)
        unit.fail_read(REGISTER_RF_SIGNAL_STRENGTH, None)
        for key in client._component_backoff.until:
            client._component_backoff.until[key] = time.monotonic() - 1
        # The transport keeps its own clock; end the unit's recovery pause too.
        client._policy._unanswered_reads[_ROOM_1.slave] = time.monotonic() - 1
        await _poll_rf()
        recovered = coordinator.safe_data["unit_1"]
        for group in ("rf_last_seen", "rf_signal", "device_fault", "value_error"):
            health = recovered.read_health_for(group)
            assert health.consecutive_failures == 0, group
            assert health.last_error is None, group
            assert health.last_successful_read is not None, group
        assert recovered.rf_signal_strength == 42
        # Bridge-local RF answers still neither count as a unit answer nor end the streak.
        assert coordinator.room_runtime("unit_1").read_failures == 2
        assert client.seconds_since_successful_read(_ROOM_1.slave) is None
        assert coordinator.room_available("unit_1")
        assert coordinator.room_available("unit_2")
        assert coordinator.backoff_seconds is None
        client.shutdown()

    async def test_backed_off_flow_job_preserves_room_failure_streak_until_success(
        self, hass: HomeAssistant
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(_ROOM_1.slave)
        unit.holding.update(
            {
                REGISTER_EXTRACT_AIR_FLOW: [30, 30],
                REGISTER_MODE_STATUS: [3, 60, 0],
            }
        )
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, AcknowledgeError())
        unit.fail_read(REGISTER_MODE_STATUS, AcknowledgeError())
        client = MeltemModbusClient(link.for_unit, port="/dev/test")
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", version=1, source="user")
        entry.add_to_hass(hass)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=client,
            rooms=[_ROOM_1],
            max_requests_per_second=2.0,
        )
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        coordinator.room_runtime("unit_1").read_failures = 2
        job = _due_job("flow")

        first = await run_job(coordinator, coordinator.data, job)
        assert coordinator.room_runtime("unit_1").read_failures == 3
        assert not coordinator.room_available("unit_1")
        reads_after_failure = len(unit.read_events)

        second = await run_job(coordinator, first, job)

        assert len(unit.read_events) == reads_after_failure
        assert coordinator.room_runtime("unit_1").read_failures == 3
        assert not coordinator.room_available("unit_1")

        client._component_backoff.until[(_ROOM_1.slave, "airflow")] = time.monotonic() - 1
        client._mode_backoff.until[(_ROOM_1.slave, "mode_status")] = time.monotonic() - 1
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, None)
        unit.fail_read(REGISTER_MODE_STATUS, None)

        recovered = await run_job(coordinator, second, job)

        assert recovered["unit_1"].read_health_for("flow").last_error is None
        assert coordinator.room_runtime("unit_1").read_failures == 0
        assert coordinator.room_available("unit_1")
        client.shutdown()

    async def test_fully_skipped_job_does_not_clear_gateway_backoff(
        self, hass: HomeAssistant
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(_ROOM_1.slave)
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, AcknowledgeError())
        unit.fail_read(REGISTER_MODE_STATUS, AcknowledgeError())
        client = MeltemModbusClient(link.for_unit, port="/dev/test", max_requests_per_second=1000)
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", version=1, source="user")
        entry.add_to_hass(hass)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=client,
            rooms=[_ROOM_1],
            max_requests_per_second=1000,
        )
        coordinator.data = await run_job(
            coordinator,
            {"unit_1": RoomState(target_level=30, supply_air_flow=30)},
            _due_job("flow"),
        )
        reads_before = len(unit.read_events)
        for _ in range(3):
            coordinator._on_transport_failure()
        assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS
        skip_startup(coordinator)
        for job in coordinator.poll_jobs:
            job.next_due = 0.0 if job.key == "flow" else float("inf")
        allow_next_read(coordinator)

        coordinator.data = await run_tick(coordinator)

        assert len(unit.read_events) == reads_before
        assert coordinator._scheduler.consecutive_transport_failures == 3
        assert coordinator.backoff_seconds == TRANSPORT_BACKOFF_START_SECONDS
        client.shutdown()

    @pytest.mark.parametrize("secondary_timeout", [False, True], ids=("answered", "timeout"))
    async def test_secondary_read_tracks_link_without_clearing_flow_failure(
        self, hass: HomeAssistant, secondary_timeout: bool
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(_ROOM_1.slave)
        unit.holding[REGISTER_MODE_STATUS] = [3, 60, 0]
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, AcknowledgeError())
        client = MeltemModbusClient(link.for_unit, port="/dev/test", max_requests_per_second=1000)
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", version=1, source="user")
        entry.add_to_hass(hass)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=client,
            rooms=[_ROOM_1],
            max_requests_per_second=1000,
        )
        coordinator.data = await run_job(
            coordinator, {"unit_1": RoomState(supply_air_flow=30)}, _due_job("flow")
        )
        assert coordinator.room_runtime("unit_1").read_failures == 1
        if secondary_timeout:
            unit.fail_read(REGISTER_MODE_STATUS, ModbusTimeoutError("silent"))
        reads_before = len(unit.read_events)
        for _ in range(2 if secondary_timeout else 3):
            coordinator._on_transport_failure()
        skip_startup(coordinator)
        for job in coordinator.poll_jobs:
            job.next_due = 0.0 if job.key == "flow" else float("inf")
        allow_next_read(coordinator)

        coordinator.data = await run_tick(coordinator)

        assert [
            event.address
            for event in unit.read_events[reads_before:]
            if event.register_type == "holding"
        ] == [REGISTER_MODE_STATUS]
        assert coordinator.room_runtime("unit_1").read_failures == 1
        assert coordinator._scheduler.consecutive_transport_failures == (
            3 if secondary_timeout else 0
        )
        assert coordinator.backoff_seconds == (
            TRANSPORT_BACKOFF_START_SECONDS if secondary_timeout else None
        )
        client.shutdown()

    async def test_backed_off_component_does_not_add_failed_group_counts(
        self, hass: HomeAssistant
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(_ROOM_1.slave)
        unit.holding[41020] = [30, 30]
        unit.fail_read(41020, AcknowledgeError())
        client = MeltemModbusClient(link.for_unit, port="/dev/test")
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", version=1, source="user")
        entry.add_to_hass(hass)
        cumulative = CumulativeDiagnostics(MagicMock(), None)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=client,
            rooms=[_ROOM_1],
            max_requests_per_second=2.0,
            cumulative_diagnostics=cumulative,
        )

        first = await run_job(coordinator, {}, _due_job("flow"))
        first_health = first["unit_1"].read_health_for("flow")
        assert cumulative.failed_read_groups == 1
        failures_after_attempt = cumulative.request_failures

        second = await run_job(coordinator, first, _due_job("flow"))

        assert cumulative.failed_read_groups == 1
        assert cumulative.request_failures == failures_after_attempt
        assert second["unit_1"].read_health_for("flow") == first_health
        client.shutdown()

    async def test_airflow_timeouts_do_not_recount_a_backed_off_mode(
        self, hass: HomeAssistant
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(_ROOM_1.slave)
        unit.holding[REGISTER_EXTRACT_AIR_FLOW] = [30, 30]
        unit.holding[REGISTER_MODE_STATUS] = [3, 60, 0]
        unit.fail_read(REGISTER_MODE_STATUS, AcknowledgeError())
        client = MeltemModbusClient(link.for_unit, port="/dev/test", max_requests_per_second=1000)
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
        entry.add_to_hass(hass)
        cumulative = CumulativeDiagnostics(MagicMock(), None)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=client,
            rooms=[_ROOM_1],
            max_requests_per_second=1000,
            cumulative_diagnostics=cumulative,
        )
        try:
            state = await run_job(coordinator, {}, _due_job("flow"))
            original = cumulative.diagnostics()["read_failures"]
            assert original == {"unit_1": {"flow_control": 1, "intensive": 1}}
            unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, ModbusTimeoutError("silent"))
            for _ in range(2):
                state = await run_job(coordinator, state, _due_job("flow"))
            assert cumulative.diagnostics()["read_failures"] == {
                "unit_1": {"flow": 1, "flow_control": 1, "intensive": 1}
            }
        finally:
            client.shutdown()

    async def test_successful_read_merges_state(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass, _ROOM_1, _ROOM_2)
        client.next_read_state = RoomState(target_level=77)
        previous = {
            "unit_1": RoomState(target_level=10),
            "unit_2": RoomState(target_level=20),
        }

        result = await run_job(coordinator, previous, _due_job("flow"))

        assert result["unit_1"].target_level == 77
        assert result["unit_2"].target_level == 20

    async def test_pending_balanced_write_reads_exact_target_on_airflow_poll(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_with_fresh_airflow(hass)
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (65, 65))
        fresh = dt_util.utcnow()
        client.next_read_state = RoomState(operation_mode="manual").with_read_health(
            "flow_control",
            ReadHealth(last_attempt=fresh, last_successful_read=fresh),
        )
        client.next_balanced_target_readback = 65

        result = await run_job(coordinator, {}, _due_job("flow"))

        assert client.target_read_calls == ["unit_1"]
        assert result["unit_1"].balanced_target_readback == 65
        coordinator._confirm_pending_writes(result)
        assert (
            coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"].status
            == "confirmed"
        )

    async def test_balanced_write_mismatch_can_recover_with_later_exact_readback(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_with_fresh_airflow(hass)
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (63, 63))
        first_read = dt_util.utcnow()
        client.next_read_state = RoomState(
            operation_mode="unbalanced",
            target_level=63,
            extract_target_level=60,
        ).with_read_health(
            "flow_control",
            ReadHealth(last_attempt=first_read, last_successful_read=first_read),
        )

        first_result = await run_job(coordinator, {}, _due_job("flow"))
        coordinator._confirm_pending_writes(first_result)

        confirmation = coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"]
        assert confirmation.status == "mismatch"
        assert confirmation.actual_value == (63, 60)
        assert client.target_read_calls == []

        second_read = dt_util.utcnow()
        client.next_read_state = RoomState(operation_mode="manual").with_read_health(
            "flow_control",
            ReadHealth(last_attempt=second_read, last_successful_read=second_read),
        )
        client.next_balanced_target_readback = 63

        second_result = await run_job(coordinator, first_result, _due_job("flow"))
        coordinator._confirm_pending_writes(second_result)

        confirmation = coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"]
        assert client.target_read_calls == ["unit_1"]
        assert second_result["unit_1"].balanced_target_readback == 63
        assert confirmation.status == "confirmed"
        assert confirmation.actual_value == (63, 63)

    async def test_poll_without_pending_balanced_write_skips_target_register(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_with_fresh_airflow(hass)
        client.next_read_state = _fresh_manual_state()

        with patch.object(
            coordinator,
            "_read_balanced_target_if_pending",
            wraps=coordinator._read_balanced_target_if_pending,
        ) as check_target:
            await run_job(coordinator, {}, _due_job("flow"))

        check_target.assert_awaited_once()
        assert client.target_read_calls == []

    async def test_unbalanced_write_skips_balanced_target_register(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_with_fresh_airflow(hass)
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (40, 60))
        fresh = dt_util.utcnow()
        client.next_read_state = RoomState(
            operation_mode="unbalanced",
            target_level=40,
            extract_target_level=60,
        ).with_read_health(
            "flow_control",
            ReadHealth(last_attempt=fresh, last_successful_read=fresh),
        )

        with patch.object(
            coordinator,
            "_read_balanced_target_if_pending",
            wraps=coordinator._read_balanced_target_if_pending,
        ) as check_target:
            await run_job(coordinator, {}, _due_job("flow"))

        check_target.assert_awaited_once()
        assert client.target_read_calls == []

    async def test_unreadable_target_register_does_not_confirm_from_status_or_measured_airflow(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_with_fresh_airflow(hass)
        fresh = dt_util.utcnow()
        client.next_read_state = RoomState(
            operation_mode="manual",
            target_level=65,
            balanced_target_readback=None,
        ).with_read_health(
            "flow_control",
            ReadHealth(last_attempt=fresh, last_successful_read=fresh),
        )
        client.target_read_error = MeltemModbusError("read 41121 refused")
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (65, 65))

        result = await run_job(coordinator, {}, _due_job("flow"))
        coordinator._confirm_pending_writes(result)

        assert client.target_read_calls == ["unit_1"]
        assert result["unit_1"].balanced_target_readback is None
        assert (
            coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"].status == "pending"
        )

    async def test_target_register_is_not_read_after_the_health_retention(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_with_fresh_airflow(hass)
        client.next_read_state = _fresh_manual_state()
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (65, 65))
        coordinator.write_confirmations.set_status("unit_1", "airflow_levels", "mismatch")
        confirmation = coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"]
        coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"] = replace(
            confirmation,
            started_at=confirmation.started_at
            - timedelta(seconds=WRITE_HEALTH_RETENTION_SECONDS + 1),
            started_monotonic=(confirmation.started_monotonic or time.monotonic())
            - (WRITE_HEALTH_RETENTION_SECONDS + 1),
        )

        with patch.object(
            coordinator,
            "_read_balanced_target_if_pending",
            wraps=coordinator._read_balanced_target_if_pending,
        ) as check_target:
            await run_job(coordinator, {}, _due_job("flow"))

        check_target.assert_awaited_once()
        assert client.target_read_calls == []

    async def test_failing_target_register_warns_once_per_failing_streak(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_with_fresh_airflow(hass)
        client.next_read_state = _fresh_manual_state()
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (65, 65))
        refused = MeltemModbusError("read 41121 refused")

        with patch("custom_components.meltem_ventilation.coordinator._LOGGER.log") as log:
            for error in (refused, refused, None, refused):
                client.target_read_error = error
                await run_job(coordinator, {}, _due_job("flow"))

        assert len(client.target_read_calls) == 4
        assert [call.args[0] for call in log.call_args_list] == [
            logging.WARNING,
            logging.DEBUG,
            logging.WARNING,
        ]

    async def test_quick_mode_code_in_target_register_leaves_the_write_pending(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_with_fresh_airflow(hass)
        client.next_read_state = _fresh_manual_state()
        client.next_balanced_target_readback = None
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (65, 65))

        result = await run_job(coordinator, {}, _due_job("flow"))
        coordinator._confirm_pending_writes(result)

        assert client.target_read_calls == ["unit_1"]
        assert result["unit_1"].balanced_target_readback is None
        assert (
            coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"].status == "pending"
        )

    async def test_unverifiable_balanced_write_is_judged_after_intensive_ends(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_with_fresh_airflow(hass)
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (65, 65))
        client.next_read_state = replace(_fresh_manual_state(), intensive_active=True)

        during = await run_job(coordinator, {}, _due_job("flow"))
        coordinator._confirm_pending_writes(during)

        assert client.target_read_calls == []
        assert (
            coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"].status
            == "unverifiable"
        )

        client.next_read_state = _fresh_manual_state()
        client.next_balanced_target_readback = 65
        after = await run_job(coordinator, during, _due_job("flow"))
        coordinator._confirm_pending_writes(after)

        assert client.target_read_calls == ["unit_1"]
        assert (
            coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"].status
            == "confirmed"  # type: ignore[comparison-overlap]
        )

    async def test_failed_read_preserves_previous(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass)
        client.fail_rooms = {"unit_1"}
        previous = {"unit_1": RoomState(target_level=55)}

        result = await run_job(coordinator, previous, _due_job("flow"))

        assert result["unit_1"].target_level == 55
        assert result["unit_1"].read_health_for("flow").consecutive_failures == 1

    async def test_failed_status_job_only_increments_status_health(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass)
        client.fail_rooms = {"unit_1"}
        flow_health = replace(_read_ok(dt_util.utcnow()), consecutive_failures=1)
        previous = {"unit_1": RoomState().with_read_health("flow", flow_health)}

        state = (await run_job(coordinator, previous, _due_job("status")))["unit_1"]

        assert state.read_health_for("flow") == flow_health
        assert state.read_health_for("status").consecutive_failures == 1
        assert state.read_health_for("status").last_error == "boom: unit_1"

    @pytest.mark.parametrize("group", JOB_GROUPS, ids=lambda group: group.key)
    async def test_each_read_group_failure_is_isolated_and_recovers(
        self,
        hass: HomeAssistant,
        group: JobGroup,
    ) -> None:
        room = replace(_ROOM_1, profile="ii_fc_voc")
        coordinator, client = _build(hass, room)
        read_groups = group.refresh_plan.read_groups()
        neighbor_group = "flow" if "status" in read_groups else "status"
        previous_time = dt_util.utcnow()
        neighbor_health = ReadHealth(
            last_attempt=previous_time,
            last_successful_read=previous_time,
            consecutive_failures=1,
            last_error="neighbor group failed",
        )
        previous_state = _with_health(
            RoomState(target_level=55), read_groups, _read_ok(previous_time)
        ).with_read_health(neighbor_group, neighbor_health)
        job = _due_job(group.key, room.key)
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
        client.next_read_state = _with_health(failed_state, read_groups, _read_ok(recovery_time))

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
        coordinator, client = _build(hass)
        client.fail_rooms = {"unit_1"}
        state_map = {"unit_1": RoomState(target_level=55)}
        job = _due_job("flow")

        for _ in range(3):
            state_map = await run_job(coordinator, state_map, job)

        coordinator.data = state_map
        assert state_map["unit_1"].read_health_for("flow").consecutive_failures == 3
        assert coordinator.data_health_attributes("unit_1")["flow"]["stale"] is True
        assert coordinator.read_group_available("unit_1", "flow") is False

    async def test_other_job_success_does_not_clear_airflow_failures(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build(hass)
        flow_health = ReadHealth(
            last_attempt=dt_util.utcnow(),
            consecutive_failures=2,
            last_error="airflow block read failed",
        )
        previous = RoomState().with_read_health("flow", flow_health)
        client.next_read_state = replace(previous, error_status=False)

        result = await run_job(coordinator, {"unit_1": previous}, _due_job("status"))

        assert result["unit_1"].read_health_for("flow").consecutive_failures == 2

    def test_airflow_data_becomes_stale_after_success_timestamp_expires(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build(hass)
        expired = _read_ok(dt_util.utcnow() - timedelta(seconds=31))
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
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding[REGISTER_RF_COMM_STATUS] = 1
        orig_read = unit.read_holding_registers

        async def _fail_unit_registers(address: int, count: int) -> list[int]:
            if address != REGISTER_RF_COMM_STATUS:
                raise AcknowledgeError()
            return await orig_read(address, count)

        unit.read_holding_registers = _fail_unit_registers  # type: ignore[method-assign]
        client = MeltemModbusClient(link.for_unit, port="/dev/ttyACM0")
        try:
            state, outcome = await client.read_room(
                _ROOM_1, RoomState(), RefreshPlan.only(refresh_status=True)
            )
            assert state.rf_comm_status is True
            assert state.error_status is None
            assert not state.has_data
            assert not outcome.unit_success_groups

            coordinator, _ = _build(hass)
            coordinator.data = {"unit_1": state}
            assert coordinator.room_available("unit_1") is False
            await coordinator.async_shutdown()
        finally:
            client.shutdown()

    def test_failed_but_never_read_group_is_not_reported_as_healthy(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build(hass)
        # A timeout says nothing about the unit, so it waits for the failure threshold.
        health = ReadHealth(
            last_attempt=dt_util.utcnow(),
            consecutive_failures=1,
            last_error="read failed",
            last_error_timed_out=True,
        )
        coordinator.data = {"unit_1": RoomState().with_read_health("flow", health)}
        coordinator.last_update_success = True
        sensor = MeltemDataHealthBinarySensor(coordinator, _ROOM_1)

        assert sensor.is_on is None
        flow_attributes = sensor.extra_state_attributes["flow"]
        assert isinstance(flow_attributes, Mapping)
        assert flow_attributes["stale"] is None

        coordinator.data = {
            "unit_1": RoomState().with_read_health("flow", replace(health, consecutive_failures=3))
        }
        with patch.object(sensor, "async_write_ha_state"):
            sensor._handle_coordinator_update()
        assert sensor.is_on is True

    async def test_refused_fan_hours_while_hours_is_skipped_does_not_increment_room_failures(
        self, hass: HomeAssistant
    ) -> None:
        from custom_components.meltem_ventilation.models import ReadJobOutcome, RoomRead

        coordinator, client = _build(hass)
        state = RoomState(target_level=30)
        coordinator.data = {"unit_1": state}
        outcome = ReadJobOutcome(
            attempted_groups=frozenset({"fan_hours"}),
            recorded_groups=frozenset({"fan_hours"}),
            errors={"fan_hours": "illegal address"},
            answered=True,
        )
        with patch.object(client, "read_room", return_value=RoomRead(state, outcome)):
            await run_job(coordinator, coordinator.data, _due_job("hours"))

        assert coordinator.room_runtime("unit_1").read_failures == 0
        await coordinator.async_shutdown()


_FIXTURES = (_skip_settle_delays, clock_fixture)
