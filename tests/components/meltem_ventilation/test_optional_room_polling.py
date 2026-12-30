"""Tests for opt-in polling of disabled-by-default room diagnostic and hours entities."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from modbus_connection import ModbusTimeoutError
from modbus_connection.mock import MockModbusConnection, MockModbusUnit
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation import read_health
from custom_components.meltem_ventilation.binary_sensor import (
    BINARY_SENSOR_DESCRIPTIONS,
    MeltemBinarySensorEntity,
)
from custom_components.meltem_ventilation.const import (
    CONF_PORT,
    DOMAIN,
    OPERATING_HOURS_REFRESH_SECONDS,
    OPTIONAL_ROOM_ENTITY_KEYS,
    READ_FAILURE_THRESHOLD,
    REGISTER_DEVICE_FAULT,
    REGISTER_ERROR_STATUS,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_FAN_MOTOR_HOURS,
    REGISTER_MODE_STATUS,
    REGISTER_OPERATING_HOURS,
    REGISTER_RF_COMM_STATUS,
    REGISTER_RF_LAST_SEEN_AGE,
    REGISTER_RF_SIGNAL_STRENGTH,
    REGISTER_SOFTWARE_VERSION,
    REGISTER_VALUE_ERROR_STATUS,
)
from custom_components.meltem_ventilation.coordinator import _clear_optional_entity_field
from custom_components.meltem_ventilation.frontend.widgets_maintenance import (
    build_filter_maintenance_response,
    build_system_health_response,
)
from custom_components.meltem_ventilation.identifiers import (
    room_entity_unique_id,
    room_identifier,
)
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    supported_entity_keys_for_profile,
)
from custom_components.meltem_ventilation.models import (
    EMPTY_ROOM_STATE,
    ReadHealth,
    RefreshPlan,
    RoomConfig,
    RoomRead,
    RoomState,
)
from custom_components.meltem_ventilation.polling import (
    JOB_GROUPS_BY_KEY,
    PollScheduler,
    room_needs_job,
)
from custom_components.meltem_ventilation.sensor import (
    SENSOR_DESCRIPTIONS,
    MeltemSensorEntity,
)
from custom_components.meltem_ventilation.units import unit_subentry_data

from ._coordinator_test_helpers import (
    ROOM_1,
    ROOM_2,
    build_polling_coordinator,
    real_client_coordinator,
    set_jobs_due,
)
from .common import (
    TEST_PORT,
    allow_next_read,
    has_startup_jobs,
    read_events,
    run_tick,
    skip_startup,
)

pytestmark = pytest.mark.usefixtures("skip_settle_delays")


def _seed_unit(unit: MockModbusUnit) -> None:
    """Populate holding registers for airflow, status, hours, software_version, and RF."""

    unit.holding.update(
        {
            REGISTER_EXTRACT_AIR_FLOW: [30, 30],
            REGISTER_MODE_STATUS: [3, 60, 0],
            REGISTER_ERROR_STATUS: [0, 0, 0],
            REGISTER_SOFTWARE_VERSION: [421],
            REGISTER_OPERATING_HOURS: [1200, 0],
            REGISTER_FAN_MOTOR_HOURS: [1100, 0],
            REGISTER_RF_COMM_STATUS: [0],
            REGISTER_RF_LAST_SEEN_AGE: [12],
            REGISTER_DEVICE_FAULT: [0],
            REGISTER_VALUE_ERROR_STATUS: [0],
            REGISTER_RF_SIGNAL_STRENGTH: [65493],  # -43 dBm signed int16
        }
    )


def _holding_reads(unit: MockModbusUnit) -> list[tuple[int, int]]:
    return read_events(unit, register_type="holding")


def _advance_transport_clock(monkeypatch: pytest.MonkeyPatch, clock: SimpleNamespace) -> None:
    """Advance ``clock`` when ``TransportPolicy`` sleeps for rate or retry pacing."""

    async def _sleep(seconds: float) -> None:
        clock.now += seconds

    monkeypatch.setattr("custom_components.meltem_ventilation.device.transport.async_sleep", _sleep)


class TestDirectModbusClientGating:
    async def test_disabled_optional_entities_skip_only_their_components(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        unit = link.for_unit(ROOM_1.slave)
        _seed_unit(unit)

        # Status job always reads error/frost (41016, 3) and combined RF status (40100, 2)
        # so RF outages and stale RF ages are detected even on default installs.
        status_state, status_outcome = await client.read_room(
            ROOM_1,
            EMPTY_ROOM_STATE,
            RefreshPlan.only(refresh_status=True),
            disabled_entities=OPTIONAL_ROOM_ENTITY_KEYS,
        )
        assert _holding_reads(unit) == [
            (REGISTER_ERROR_STATUS, 3),
            (REGISTER_RF_LAST_SEEN_AGE, 2),
        ]
        assert status_state.error_status is False
        assert status_state.frost_protection_active is False
        assert status_state.rf_last_seen_age_seconds == 12
        assert status_state.rf_comm_status is False
        assert status_outcome.recorded_groups == frozenset({"status", "rf_last_seen"})
        assert status_outcome.errors == {}

        # Hours job still reads software_version (40004) while skipping operating_hours & fan_hours.
        unit.read_events.clear()
        hours_state, hours_outcome = await client.read_room(
            ROOM_1,
            status_state,
            RefreshPlan.only(refresh_operating_hours=True),
            disabled_entities=OPTIONAL_ROOM_ENTITY_KEYS,
        )
        assert _holding_reads(unit) == [(REGISTER_SOFTWARE_VERSION, 1)]
        assert hours_state.software_version == 421
        assert hours_state.operating_hours is None
        assert hours_state.fan_motor_hours is None
        assert hours_outcome.recorded_groups == frozenset({"hours"})
        assert hours_state.read_health_for("fan_hours").last_attempt is None

        # RF job with all 3 optional RF diagnostics disabled sends zero requests and records nothing.
        unit.read_events.clear()
        rf_state, rf_outcome = await client.read_room(
            ROOM_1,
            hours_state,
            RefreshPlan.only(refresh_rf_diagnostics=True),
            disabled_entities=OPTIONAL_ROOM_ENTITY_KEYS,
        )
        assert _holding_reads(unit) == []
        assert rf_outcome.attempted_groups == frozenset()
        assert rf_outcome.recorded_groups == frozenset()
        assert rf_state == hours_state

    async def test_partial_rf_enablement_reads_only_enabled_component(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        unit = link.for_unit(ROOM_1.slave)
        _seed_unit(unit)

        disabled = OPTIONAL_ROOM_ENTITY_KEYS - {"rf_signal_strength"}
        state, outcome = await client.read_room(
            ROOM_1,
            EMPTY_ROOM_STATE,
            RefreshPlan.only(refresh_rf_diagnostics=True),
            disabled_entities=disabled,
        )

        assert _holding_reads(unit) == [(REGISTER_RF_SIGNAL_STRENGTH, 1)]
        assert state.rf_signal_strength == -43
        assert state.rf_last_seen_age_seconds is None
        assert state.device_fault is None
        assert state.value_error_status is None
        assert outcome.recorded_groups == frozenset({"rf_signal"})
        assert state.read_health_for("rf_last_seen").last_attempt is None
        assert state.read_health_for("device_fault").last_attempt is None
        assert state.read_health_for("value_error").last_attempt is None


class TestSchedulerAndReadHealthGating:
    def test_scheduler_skips_rf_job_when_disabled_and_keeps_status_and_hours(self) -> None:
        disabled = {ROOM_1.key: OPTIONAL_ROOM_ENTITY_KEYS}
        scheduler = PollScheduler(
            [ROOM_1],
            max_requests_per_second=2.0,
            now_fn=lambda: 100.0,
            disabled_entities_by_room=disabled,
        )

        job_keys = {job.key for job in scheduler.jobs}
        assert "rf" not in job_keys
        assert "status" in job_keys
        assert "hours" in job_keys

        # Enabling one RF entity creates the rf job due immediately.
        rf_group = JOB_GROUPS_BY_KEY["rf"]
        assert (
            scheduler.enable_job(
                ROOM_1,
                rf_group,
                due_now=True,
                disabled_entities=OPTIONAL_ROOM_ENTITY_KEYS - {"device_fault"},
            )
            is True
        )
        rf_job = next(job for job in scheduler.jobs if job.key == "rf")
        assert rf_job.next_due == 100.0

        # Removing the job cleans both active jobs and pending startup jobs.
        scheduler.startup_jobs = list(scheduler.jobs)
        assert scheduler.remove_job(ROOM_1.key, "rf") is True
        assert all(job.key != "rf" for job in scheduler.jobs)
        assert all(job.key != "rf" for job in scheduler.startup_jobs)
        assert scheduler.remove_job(ROOM_1.key, "rf") is False

    def test_never_read_and_failure_recording_ignore_disabled_optional_groups(self) -> None:
        hours_job = next(
            job
            for job in PollScheduler(
                [ROOM_1],
                max_requests_per_second=2.0,
                now_fn=lambda: 100.0,
                disabled_entities_by_room={ROOM_1.key: OPTIONAL_ROOM_ENTITY_KEYS},
            ).jobs
            if job.key == "hours"
        )
        now = dt_util.utcnow()
        hours_ok = RoomState(software_version=421).with_read_health(
            "hours", ReadHealth(last_attempt=now, last_successful_read=now)
        )
        assert (
            hours_job.never_read(
                ROOM_1,
                {ROOM_1.key: hours_ok},
                disabled_entities=OPTIONAL_ROOM_ENTITY_KEYS,
            )
            is False
        )

        # Transport failure on hours must not mark disabled fan_hours as failed.
        failed = read_health.record_read_failures(
            RoomState(),
            ROOM_1,
            RefreshPlan.only(refresh_operating_hours=True),
            RuntimeError("timeout"),
            disabled_entities=OPTIONAL_ROOM_ENTITY_KEYS,
        )
        assert failed.read_health_for("hours").consecutive_failures == 1
        assert failed.read_health_for("fan_hours").last_attempt is None

        # Only rf_signal enabled: once rf_signal succeeds, rf job does not spin retries.
        rf_group = JOB_GROUPS_BY_KEY["rf"]
        assert not room_needs_job(ROOM_1, rf_group, disabled_entities=OPTIONAL_ROOM_ENTITY_KEYS)
        assert room_needs_job(
            ROOM_1,
            rf_group,
            disabled_entities=OPTIONAL_ROOM_ENTITY_KEYS - {"rf_signal_strength"},
        )
        rf_scheduler = PollScheduler(
            [ROOM_1],
            max_requests_per_second=2.0,
            now_fn=lambda: 100.0,
            disabled_entities_by_room={
                ROOM_1.key: OPTIONAL_ROOM_ENTITY_KEYS - {"rf_signal_strength"}
            },
        )
        rf_job = next(job for job in rf_scheduler.jobs if job.key == "rf")
        rf_ok = RoomState(rf_signal_strength=-43).with_read_health(
            "rf_signal", ReadHealth(last_attempt=now, last_successful_read=now)
        )
        assert (
            rf_job.never_read(
                ROOM_1,
                {ROOM_1.key: rf_ok},
                disabled_entities=OPTIONAL_ROOM_ENTITY_KEYS - {"rf_signal_strength"},
            )
            is False
        )


async def _count_job_requests(
    coordinator: object,
    link: MockModbusConnection,
    rooms: list[RoomConfig],
    clock: SimpleNamespace,
    *,
    job_keys: set[str],
    ticks: int,
) -> int:
    """Run ``ticks`` ticks for ``job_keys`` across ``rooms`` and return holding read count."""

    from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator

    assert isinstance(coordinator, MeltemDataUpdateCoordinator)
    for room in rooms:
        link.for_unit(room.slave).read_events.clear()
    set_jobs_due(coordinator, clock.now + 99_999.0)
    for job in coordinator.poll_jobs:
        if job.key in job_keys:
            job.next_due = clock.now
    for _ in range(ticks):
        clock.now += 1.0
        allow_next_read(coordinator)
        await run_tick(coordinator)
    return sum(len(_holding_reads(link.for_unit(room.slave))) for room in rooms)


class TestSixUnitRequestSavings:
    async def test_six_units_save_eighteen_per_minute_and_twelve_per_hour_requests(
        self, hass: HomeAssistant, clock: SimpleNamespace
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

        # Measure default (all 5 optional entities disabled) traffic across status + rf + hours.
        async with real_client_coordinator(hass, *rooms, max_requests_per_second=100.0) as (
            coordinator,
            _,
            link,
            _,
        ):
            for room in rooms:
                _seed_unit(link.for_unit(room.slave))

            assert all(job.key != "rf" for job in coordinator.poll_jobs)

            # Drain all startup jobs once.
            while has_startup_jobs(coordinator) or not coordinator.safe_data:
                clock.now += 1.0
                await coordinator.async_refresh()

            status_rf_requests_disabled = await _count_job_requests(
                coordinator, link, rooms, clock, job_keys={"status", "rf"}, ticks=len(rooms) * 2
            )
            hours_requests_disabled = await _count_job_requests(
                coordinator, link, rooms, clock, job_keys={"hours"}, ticks=len(rooms)
            )

            # Status + RF: 2 req/unit (41016:3 + 40100:2 = 12) vs 5/unit (30) -> 18/min saved.
            assert status_rf_requests_disabled == 12
            # Hours: 1 request/unit for software_version (6 total) vs 3/unit (18 total) -> 12/hr saved.
            assert hours_requests_disabled == 6
            assert all(
                state.software_version == 421
                and state.error_status is False
                and state.rf_comm_status is False
                and state.rf_last_seen_age_seconds == 12
                and state.operating_hours is None
                and state.fan_motor_hours is None
                and state.rf_signal_strength is None
                and state.device_fault is None
                and state.value_error_status is None
                for state in coordinator.safe_data.values()
            )

            # Now enable all 5 optional entities on all 6 units and confirm baseline request count.
            for room in rooms:
                for key in OPTIONAL_ROOM_ENTITY_KEYS:
                    coordinator.set_optional_room_entity_enabled(room.key, key, True)

            status_rf_requests_enabled = await _count_job_requests(
                coordinator, link, rooms, clock, job_keys={"status", "rf"}, ticks=len(rooms) * 2
            )
            hours_requests_enabled = await _count_job_requests(
                coordinator, link, rooms, clock, job_keys={"hours"}, ticks=len(rooms)
            )

            assert status_rf_requests_enabled == 30
            assert status_rf_requests_enabled - status_rf_requests_disabled == 18
            assert hours_requests_enabled == 18
            assert hours_requests_enabled - hours_requests_disabled == 12


class TestCoordinatorLifecycleAndRegistryGating:
    async def test_enable_triggers_targeted_refresh_and_disable_clears_stale_health(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, clock: SimpleNamespace
    ) -> None:
        _advance_transport_clock(monkeypatch, clock)
        async with real_client_coordinator(hass, ROOM_1, ROOM_2, max_requests_per_second=2.0) as (
            coordinator,
            _,
            link,
            _,
        ):
            unit_1 = link.for_unit(ROOM_1.slave)
            unit_2 = link.for_unit(ROOM_2.slave)
            _seed_unit(unit_1)
            _seed_unit(unit_2)

            await coordinator.async_refresh()
            clock.now += coordinator.next_poll_delay
            await coordinator.async_refresh()
            skip_startup(coordinator)
            set_jobs_due(coordinator, clock.now + 3600.0)
            coordinator._schedule_next_tick()
            assert coordinator.next_poll_delay > 100.0
            unit_1.read_events.clear()
            unit_2.read_events.clear()

            # Enabling rf_signal_strength on unit_1 only immediately wakes polling for unit_1.
            coordinator.set_optional_room_entity_enabled("unit_1", "rf_signal_strength", True)
            assert coordinator.next_poll_delay == pytest.approx(0.5)
            clock.now += coordinator.next_poll_delay
            await coordinator.async_refresh()

            assert _holding_reads(unit_1) == [(REGISTER_RF_SIGNAL_STRENGTH, 1)]
            assert _holding_reads(unit_2) == []
            assert coordinator.safe_data["unit_1"].rf_signal_strength == -43
            assert coordinator.safe_data["unit_1"].device_fault is None
            assert coordinator.safe_data["unit_2"].rf_signal_strength is None

            # Simulate repeated timeouts making rf_signal stale on data_health.
            unit_1.fail_read(REGISTER_RF_SIGNAL_STRENGTH, ModbusTimeoutError("silent"))
            rf_job = next(
                job for job in coordinator.poll_jobs if job.room_key == "unit_1" and job.key == "rf"
            )
            for _ in range(READ_FAILURE_THRESHOLD):
                rf_job.next_due = clock.now
                # Advance past the 5 s read-recovery pause while keeping flow (< 30 s) fresh.
                clock.now += 6.0
                allow_next_read(coordinator)
                await coordinator.async_refresh()
            assert coordinator.data_health_stale("unit_1") is True

            # Disabling rf_signal_strength removes the rf job and clears stale health & value.
            coordinator.set_optional_room_entity_enabled("unit_1", "rf_signal_strength", False)
            assert all(job.key != "rf" for job in coordinator.poll_jobs)
            assert coordinator.safe_data["unit_1"].rf_signal_strength is None
            assert coordinator.safe_data["unit_1"].read_health_for("rf_signal").last_attempt is None
            assert coordinator.data_health_stale("unit_1") is False

    async def test_operating_hours_enable_after_software_version_triggers_targeted_refresh(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        async with real_client_coordinator(hass, ROOM_1, max_requests_per_second=2.0) as (
            coordinator,
            _,
            link,
            _,
        ):
            unit = link.for_unit(ROOM_1.slave)
            _seed_unit(unit)
            await coordinator.async_refresh()
            skip_startup(coordinator)

            # Run the hourly job while both operating_hours and fan_motor_hours are disabled.
            set_jobs_due(coordinator, clock.now + 99_999.0)
            hours_job = next(job for job in coordinator.poll_jobs if job.key == "hours")
            hours_job.next_due = clock.now
            unit.read_events.clear()
            clock.now += 1.0
            await coordinator.async_refresh()

            assert _holding_reads(unit) == [(REGISTER_SOFTWARE_VERSION, 1)]
            assert coordinator.safe_data["unit_1"].software_version == 421
            assert coordinator.safe_data["unit_1"].operating_hours is None
            assert hours_job.next_due == pytest.approx(clock.now + OPERATING_HOURS_REFRESH_SECONDS)

            # Enabling operating_hours moves hours due immediately without reading fan_motor_hours.
            unit.read_events.clear()
            coordinator.set_optional_room_entity_enabled("unit_1", "operating_hours", True)
            assert hours_job.next_due <= clock.now
            assert coordinator.next_poll_delay == pytest.approx(0.5)

            clock.now += coordinator.next_poll_delay
            await coordinator.async_refresh()
            assert _holding_reads(unit) == [
                (REGISTER_OPERATING_HOURS, 2),
                (REGISTER_SOFTWARE_VERSION, 1),
            ]
            assert coordinator.safe_data["unit_1"].operating_hours == 1200
            assert coordinator.safe_data["unit_1"].fan_motor_hours is None

            # Disabling operating_hours clears its value while keeping hours job for software_version.
            coordinator.set_optional_room_entity_enabled("unit_1", "operating_hours", False)
            assert coordinator.safe_data["unit_1"].operating_hours is None
            assert any(job.key == "hours" for job in coordinator.poll_jobs)

    async def test_unknown_optional_entity_key_raises_value_error(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, _ = build_polling_coordinator(hass)
        with pytest.raises(ValueError, match="Unsupported optional room entity"):
            coordinator.set_optional_room_entity_enabled("unit_1", "supply_air_flow", True)
        await coordinator.async_shutdown()

    async def test_meltem_entity_lifecycle_toggles_optional_room_entity_polling(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, _ = build_polling_coordinator(hass)
        sensor_desc = next(d for d in SENSOR_DESCRIPTIONS if d.key == "operating_hours")
        binary_desc = next(d for d in BINARY_SENSOR_DESCRIPTIONS if d.key == "device_fault")
        regular_desc = next(d for d in BINARY_SENSOR_DESCRIPTIONS if d.key == "error_status")

        hours_entity = MeltemSensorEntity(coordinator, ROOM_1, sensor_desc)
        fault_entity = MeltemBinarySensorEntity(coordinator, ROOM_1, binary_desc)
        error_entity = MeltemBinarySensorEntity(coordinator, ROOM_1, regular_desc)
        hours_entity.entity_id = "sensor.unit_1_operating_hours"
        fault_entity.entity_id = "binary_sensor.unit_1_device_fault"
        error_entity.entity_id = "binary_sensor.unit_1_error_status"
        for entity in (hours_entity, fault_entity, error_entity):
            entity.hass = hass

        assert not coordinator.optional_room_entity_enabled("unit_1", "operating_hours")
        assert not coordinator.optional_room_entity_enabled("unit_1", "device_fault")

        await hours_entity.async_added_to_hass()
        await fault_entity.async_added_to_hass()
        await error_entity.async_added_to_hass()

        assert coordinator.optional_room_entity_enabled("unit_1", "operating_hours")
        assert coordinator.optional_room_entity_enabled("unit_1", "device_fault")
        assert any(job.key == "rf" for job in coordinator.poll_jobs)

        await hours_entity.async_remove()
        await fault_entity.async_remove()
        await error_entity.async_remove()

        assert not coordinator.optional_room_entity_enabled("unit_1", "operating_hours")
        assert not coordinator.optional_room_entity_enabled("unit_1", "device_fault")
        assert all(job.key != "rf" for job in coordinator.poll_jobs)
        await coordinator.async_shutdown()

    async def test_full_ha_setup_gates_all_five_optional_entities_and_updates_widgets_on_toggle(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, clock: SimpleNamespace
    ) -> None:
        _advance_transport_clock(monkeypatch, clock)
        link = MockModbusConnection()
        unit = link.for_unit(2)
        _seed_unit(unit)
        link.for_unit(1).holding[43901] = [1]  # gateway node count for setup validation

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.async_get_unit",
            lambda _hass, _entry, _params, slave: link.for_unit(slave),
        )
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.flow_helpers.resolve_preferred_port_path",
            lambda port: port,
        )
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.modbus_client.MeltemModbusClient.async_read_gateway_mac",
            AsyncMock(return_value="02:00:00:00:00:01"),
        )

        entry = MockConfigEntry(
            domain=DOMAIN,
            title="Meltem",
            data={CONF_PORT: TEST_PORT},
            subentries_data=[
                unit_subentry_data(
                    {"key": "slave_2", "name": "Living", "slave": 2, "profile": "ii_plain"}
                )
            ],
            version=2,
            source="user",
            pref_disable_polling=True,
        )
        entry.add_to_hass(hass)
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        coordinator = entry.runtime_data.coordinator
        try:
            # All 5 optional entities start disabled in HA entity registry.
            registry = er.async_get(hass)
            for key in OPTIONAL_ROOM_ENTITY_KEYS:
                assert not coordinator.optional_room_entity_enabled("slave_2", key)
            assert all(job.key != "rf" for job in coordinator.poll_jobs)

            # Drain all startup jobs; verify none of the 5 optional registers are read,
            # while status (error_status + combined 40100..40101 RF status) and hours
            # (software_version -> sw_version) ARE read.
            unit.read_events.clear()
            while has_startup_jobs(coordinator):
                clock.now += 1.0
                allow_next_read(coordinator)
                await coordinator.async_refresh()

            # Also run status & hours explicitly in case first_refresh already ran one of them.
            set_jobs_due(coordinator, clock.now + 99_999.0)
            for job in coordinator.poll_jobs:
                if job.key in {"status", "hours"}:
                    job.next_due = clock.now
            for _ in range(2):
                clock.now += 1.0
                allow_next_read(coordinator)
                await coordinator.async_refresh()

            read_addresses = {addr for addr, _ in _holding_reads(unit)}
            assert REGISTER_ERROR_STATUS in read_addresses
            assert REGISTER_RF_LAST_SEEN_AGE in read_addresses
            assert REGISTER_SOFTWARE_VERSION in read_addresses
            for forbidden in (
                REGISTER_OPERATING_HOURS,
                REGISTER_FAN_MOTOR_HOURS,
                REGISTER_DEVICE_FAULT,
                REGISTER_VALUE_ERROR_STATUS,
                REGISTER_RF_SIGNAL_STRENGTH,
            ):
                assert forbidden not in read_addresses

            state = coordinator.safe_data["slave_2"]
            assert state.software_version == 421
            assert state.rf_last_seen_age_seconds == 12
            assert state.rf_comm_status is False
            assert state.operating_hours is None
            assert state.fan_motor_hours is None
            assert state.rf_signal_strength is None

            # Device registry received sw_version from the hours job.
            device = dr.async_get(hass).async_get_device_by_identifier(
                room_identifier("slave_2"), entry.entry_id
            )
            assert device is not None
            assert device.sw_version == "421"

            # Maintenance and system_health widgets keep disabled entities as None.
            filters_before = build_filter_maintenance_response(hass)
            assert filters_before["filters"][0]["operating_hours"] is None
            assert filters_before["filters"][0]["fan_motor_hours"] is None
            health_before = build_system_health_response(hass)
            unit_before = health_before["units"][0]
            assert unit_before["rf_signal_strength"] is None
            assert unit_before["rf_comm_status"] is None
            assert unit_before["rf_last_seen_age_seconds"] is None
            assert unit_before["device_fault"] is None

            # Enable operating_hours and rf_signal_strength via the HA entity registry.
            hours_eid = registry.async_get_entity_id(
                Platform.SENSOR,
                DOMAIN,
                room_entity_unique_id(entry.entry_id, "slave_2", "operating_hours"),
            )
            rssi_eid = registry.async_get_entity_id(
                Platform.SENSOR,
                DOMAIN,
                room_entity_unique_id(entry.entry_id, "slave_2", "rf_signal_strength"),
            )
            assert hours_eid is not None
            assert rssi_eid is not None

            set_jobs_due(coordinator, clock.now + 99_999.0)
            unit.read_events.clear()
            with patch.object(hass.config_entries, "async_schedule_reload"):
                registry.async_update_entity(hours_eid, disabled_by=None)
                registry.async_update_entity(rssi_eid, disabled_by=None)

            assert coordinator.optional_room_entity_enabled("slave_2", "operating_hours")
            assert coordinator.optional_room_entity_enabled("slave_2", "rf_signal_strength")
            assert any(job.key == "rf" for job in coordinator.poll_jobs)

            # Two targeted ticks refresh hours (operating_hours + software_version) and rf (rssi).
            for _ in range(2):
                clock.now += 1.0
                allow_next_read(coordinator)
                await coordinator.async_refresh()

            targeted_reads = _holding_reads(unit)
            assert (REGISTER_OPERATING_HOURS, 2) in targeted_reads
            assert (REGISTER_RF_SIGNAL_STRENGTH, 1) in targeted_reads
            assert (REGISTER_FAN_MOTOR_HOURS, 2) not in targeted_reads
            assert (REGISTER_DEVICE_FAULT, 1) not in targeted_reads
            assert (REGISTER_VALUE_ERROR_STATUS, 1) not in targeted_reads
            assert (REGISTER_RF_LAST_SEEN_AGE, 1) not in targeted_reads

            # Widgets promptly surface the newly enabled values.
            filters_after = build_filter_maintenance_response(hass)
            assert filters_after["filters"][0]["operating_hours"] == 1200
            assert filters_after["filters"][0]["fan_motor_hours"] is None
            health_after = build_system_health_response(hass)
            assert health_after["units"][0]["rf_signal_strength"] == -43
            assert health_after["units"][0]["device_fault"] is None

            # Disabling rf_signal_strength via ER stops rf polling and clears cached value.
            with patch.object(hass.config_entries, "async_schedule_reload"):
                registry.async_update_entity(rssi_eid, disabled_by=er.RegistryEntryDisabler.USER)
            assert not coordinator.optional_room_entity_enabled("slave_2", "rf_signal_strength")
            assert all(job.key != "rf" for job in coordinator.poll_jobs)
            assert coordinator.safe_data["slave_2"].rf_signal_strength is None
            assert build_system_health_response(hass)["units"][0]["rf_signal_strength"] is None
        finally:
            await hass.config_entries.async_unload(entry.entry_id)
            await hass.async_block_till_done()

    async def test_pre_enabled_registry_entities_are_polled_on_startup(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        async with real_client_coordinator(hass, ROOM_1, max_requests_per_second=10.0) as (
            first_coordinator,
            _,
            link,
            entry,
        ):
            # Register rf_signal_strength as already enabled before coordinator construction.
            registry = er.async_get(hass)
            registry.async_get_or_create(
                Platform.SENSOR,
                DOMAIN,
                room_entity_unique_id(entry.entry_id, ROOM_1.key, "rf_signal_strength"),
                config_entry=entry,
                disabled_by=None,
            )
            registry.async_get_or_create(
                Platform.BINARY_SENSOR,
                DOMAIN,
                room_entity_unique_id(entry.entry_id, ROOM_1.key, "device_fault"),
                config_entry=entry,
                disabled_by=er.RegistryEntryDisabler.INTEGRATION,
            )
            await first_coordinator.async_shutdown()

            unit = link.for_unit(ROOM_1.slave)
            _seed_unit(unit)
            client = MeltemModbusClient(link.for_unit, port="/dev/test")
            from custom_components.meltem_ventilation.coordinator import (
                MeltemDataUpdateCoordinator,
            )

            restarted = MeltemDataUpdateCoordinator(
                hass,
                config_entry=entry,
                client=client,
                rooms=[ROOM_1],
                max_requests_per_second=10.0,
            )
            try:
                assert restarted.optional_room_entity_enabled(ROOM_1.key, "rf_signal_strength")
                assert not restarted.optional_room_entity_enabled(ROOM_1.key, "device_fault")
                assert any(job.key == "rf" for job in restarted.poll_jobs)

                for job in restarted.poll_jobs:
                    job.next_due = 0.0 if job.key == "rf" else clock.now + 9999.0
                skip_startup(restarted)
                restarted.data = {ROOM_1.key: RoomState(target_level=30)}
                allow_next_read(restarted)
                restarted.data = await run_tick(restarted)

                assert _holding_reads(unit) == [(REGISTER_RF_SIGNAL_STRENGTH, 1)]
                assert restarted.safe_data[ROOM_1.key].rf_signal_strength == -43
                assert restarted.safe_data[ROOM_1.key].device_fault is None
            finally:
                await restarted.async_shutdown()
                client.shutdown()

    async def test_optional_room_polling_defensive_registry_and_shared_error_paths(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        state_with_hours = RoomState(operating_hours=100, software_version=421)
        assert _clear_optional_entity_field(state_with_hours, "supply_air_flow") is state_with_hours

        async with real_client_coordinator(hass, ROOM_1, max_requests_per_second=10.0) as (
            coordinator,
            client,
            link,
            entry,
        ):
            unit = link.for_unit(ROOM_1.slave)
            _seed_unit(unit)
            registry = er.async_get(hass)
            rssi_entry = registry.async_get_or_create(
                Platform.SENSOR,
                DOMAIN,
                room_entity_unique_id(entry.entry_id, ROOM_1.key, "rf_signal_strength"),
                config_entry=entry,
                disabled_by=er.RegistryEntryDisabler.INTEGRATION,
            )

            # Unknown room key is ignored cleanly.
            coordinator.set_optional_room_entity_enabled("missing_room", "rf_signal_strength", True)

            # Defensive guard when read_group_for_entity returns None.
            with patch.object(read_health, "read_group_for_entity", return_value=None):
                coordinator._on_optional_room_entity_enabled(ROOM_1, "rf_signal_strength")
                coordinator._on_optional_room_entity_disabled(ROOM_1, "rf_signal_strength")

            # Enable via registry, rename entity_id, then remove renamed entity -> polling stops.
            with patch.object(hass.config_entries, "async_schedule_reload"):
                registry.async_update_entity(rssi_entry.entity_id, disabled_by=None)
                assert coordinator.optional_room_entity_enabled(ROOM_1.key, "rf_signal_strength")
                renamed = registry.async_update_entity(
                    rssi_entry.entity_id,
                    new_entity_id="sensor.meltem_custom_rssi",
                )
                assert renamed.entity_id == "sensor.meltem_custom_rssi"
                registry.async_remove(renamed.entity_id)
            assert not coordinator.optional_room_entity_enabled(ROOM_1.key, "rf_signal_strength")

            # Malformed ER event (non-str entity_id), rename of an untracked entity,
            # and events during unloading are handled cleanly.
            from homeassistant.core import Event

            coordinator._async_handle_entity_registry_updated(
                Event(er.EVENT_ENTITY_REGISTRY_UPDATED, {"entity_id": None})  # type: ignore[arg-type]
            )
            coordinator._async_handle_entity_registry_updated(
                Event(
                    er.EVENT_ENTITY_REGISTRY_UPDATED,
                    {
                        "action": "update",
                        "entity_id": "sensor.untracked_new",
                        "old_entity_id": "sensor.untracked_old",
                    },  # type: ignore[arg-type]
                )
            )
            coordinator._unloading = True
            coordinator._async_handle_entity_registry_updated(
                Event(er.EVENT_ENTITY_REGISTRY_UPDATED, {"entity_id": "sensor.x"})  # type: ignore[arg-type]
            )
            coordinator._unloading = False

            # Disabling operating_hours when shared "hours" group had an error clears the error
            # and schedules an immediate shared refresh, even when present in _startup_states only.
            coordinator.set_optional_room_entity_enabled(ROOM_1.key, "operating_hours", True)
            failed_hours = ReadHealth(
                last_attempt=dt_util.utcnow(),
                consecutive_failures=1,
                last_error="hours timeout",
            )
            coordinator.data = {ROOM_1.key: RoomState()}
            coordinator._startup_states = {
                ROOM_1.key: RoomState(operating_hours=1200).with_read_health("hours", failed_hours)
            }
            hours_job = next(job for job in coordinator.poll_jobs if job.key == "hours")
            hours_job.next_due = clock.now + 3600.0

            coordinator.set_optional_room_entity_enabled(ROOM_1.key, "operating_hours", False)
            assert hours_job.next_due <= clock.now
            assert coordinator._startup_states[ROOM_1.key].operating_hours is None
            assert (
                coordinator._startup_states[ROOM_1.key].read_health_for("hours").last_error is None
            )

            # _async_client_read_room forwards disabled_entities directly to client.read_room.
            forwarded: list[frozenset[str]] = []
            orig_read = client.read_room

            async def _capture_read(
                room: RoomConfig,
                previous_state: RoomState,
                refresh_plan: RefreshPlan,
                *,
                disabled_entities: frozenset[str] = frozenset(),
            ) -> RoomRead:
                forwarded.append(disabled_entities)
                return await orig_read(
                    room, previous_state, refresh_plan, disabled_entities=disabled_entities
                )

            with patch.object(client, "read_room", side_effect=_capture_read):
                result = await coordinator._async_client_read_room(
                    ROOM_1,
                    EMPTY_ROOM_STATE,
                    RefreshPlan.only(refresh_airflow=True),
                    frozenset({"operating_hours"}),
                )
            assert forwarded == [frozenset({"operating_hours"})]
            assert result.state.supply_air_flow == 30
