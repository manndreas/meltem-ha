"""Tests for the per-unit Meltem self-test engine."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator, Callable, Coroutine, Mapping
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import MagicMock

import pytest
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from modbus_connection import ModbusUnit
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    DOMAIN,
    FIXED_TIMEOUT,
    OPERATION_MODE_AUTOMATIC,
    OPERATION_MODE_CO2_CONTROL,
    OPERATION_MODE_HUMIDITY_CONTROL,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_OFF,
    OPERATION_MODE_UNBALANCED,
    PRESET_MODE_INACTIVE,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.device import TransportPolicy
from custom_components.meltem_ventilation.diagnostics import (
    async_get_config_entry_diagnostics,
    redact_error,
)
from custom_components.meltem_ventilation.gateway_connection import RtuTcpGatewayConnection
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import MeltemRuntimeData, RoomConfig, RoomState
from custom_components.meltem_ventilation.self_test import (
    SELF_TEST_STEPS,
    SelfTestRunner,
    SelfTestSnapshot,
    SelfTestStepResult,
    SelfTestUnitReport,
    _compact_utc_timestamp,
    _SavedUnitState,
)
from custom_components.meltem_ventilation.units import loaded_coordinator, unit_subentry_data
from tools.mock_gateway import RtuTcpMockGateway


class FakeCoordinator:
    """In-memory coordinator double implementing ``SelfTestCoordinator``."""

    def __init__(self, rooms: list[RoomConfig]) -> None:
        self.rooms = rooms
        self._rooms_by_key = {room.key: room for room in rooms}
        self.safe_data: dict[str, RoomState] = {}
        self.last_update_success = True
        self.polling_stopped = False

        self.available_by_room: dict[str, bool] = {room.key: True for room in rooms}
        self.fresh_groups: dict[tuple[str, str], bool] = {
            (room.key, "flow_control"): True for room in rooms
        }
        self.effective_levels_by_room: dict[str, tuple[int | None, int | None]] = {}
        self.display_names: dict[str, str] = {room.key: room.name for room in rooms}

        self.refresh_queues: dict[str, list[RoomState | Exception | None]] = {}
        self.refresh_hook: Callable[[str], Coroutine[Any, Any, RoomState | None]] | None = None
        self.write_airflow_hook: Callable[[str, int, int], Coroutine[Any, Any, None]] | None = None
        self.write_preset_hook: Callable[[str, str], Coroutine[Any, Any, None]] | None = None
        self.write_mode_hook: Callable[[str, str], Coroutine[Any, Any, None]] | None = None

        self.airflow_writes: list[tuple[str, int, int]] = []
        self.preset_writes: list[tuple[str, str]] = []
        self.mode_writes: list[tuple[str, str]] = []
        self.time_program_writes: list[tuple[str, bool]] = []
        self.time_program_verify_flags: list[bool] = []
        self.write_time_program_hook: Callable[[str, bool], Coroutine[Any, Any, None]] | None = None
        self.refresh_calls: list[str] = []

    def room_config(self, room_key: str) -> RoomConfig | None:
        return self._rooms_by_key.get(room_key)

    def room_available(self, room_key: str) -> bool:
        return self.available_by_room.get(room_key, False)

    def read_group_available(self, room_key: str, group_key: str) -> bool:
        return self.fresh_groups.get((room_key, group_key), False)

    def read_group_fresh(self, room_key: str, group_key: str) -> bool:
        return self.fresh_groups.get((room_key, group_key), False)

    def effective_levels(self, room_key: str) -> tuple[int | None, int | None]:
        if room_key in self.effective_levels_by_room:
            return self.effective_levels_by_room[room_key]
        state = self.safe_data.get(room_key)
        if state is None:
            return (None, None)
        return (state.supply_air_flow, state.extract_air_flow)

    def unit_display_name(self, room: RoomConfig) -> str:
        return self.display_names.get(room.key, room.name)

    async def async_refresh_room_for_self_test(self, room_key: str) -> RoomState | None:
        self.refresh_calls.append(room_key)
        if self.refresh_hook is not None:
            return await self.refresh_hook(room_key)
        queue = self.refresh_queues.get(room_key)
        if queue:
            item = queue.pop(0)
            if isinstance(item, Exception):
                raise item
            if item is not None:
                self.safe_data[room_key] = item
            return item
        return self.safe_data.get(room_key)

    async def async_set_airflow(self, room_key: str, supply_level: int, extract_level: int) -> None:
        self.airflow_writes.append((room_key, supply_level, extract_level))
        if self.write_airflow_hook is not None:
            await self.write_airflow_hook(room_key, supply_level, extract_level)

    async def async_set_preset_mode(self, room_key: str, preset_mode: str) -> None:
        self.preset_writes.append((room_key, preset_mode))
        if self.write_preset_hook is not None:
            await self.write_preset_hook(room_key, preset_mode)

    async def async_set_operation_mode(self, room_key: str, operation_mode: str) -> None:
        self.mode_writes.append((room_key, operation_mode))
        if self.write_mode_hook is not None:
            await self.write_mode_hook(room_key, operation_mode)

    async def async_set_time_program(
        self, room_key: str, enabled: bool, *, verify_non_empty: bool = True
    ) -> None:
        self.time_program_writes.append((room_key, enabled))
        self.time_program_verify_flags.append(verify_non_empty)
        if self.write_time_program_hook is not None:
            await self.write_time_program_hook(room_key, enabled)


class FakeClock:
    """Deterministic monotonic and wall clock driven by simulated sleeps."""

    def __init__(self, start_monotonic: float = 1000.0) -> None:
        self.now = start_monotonic
        self.utc = datetime(2026, 12, 29, 10, 30, 0, tzinfo=UTC)
        self.sleeps: list[float] = []

    def monotonic(self) -> float:
        return self.now

    def utcnow(self) -> datetime:
        return self.utc

    async def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.now += seconds
        self.utc += timedelta(seconds=seconds)


def _room(
    key: str = "unit_1", name: str = "Living Room", slave: int = 2, profile: str = "ii_fc"
) -> RoomConfig:
    return RoomConfig(key=key, name=name, profile=profile, slave=slave)


def _healthy_state(
    *,
    supply: int | None = 40,
    extract: int | None = 40,
    operation_mode: str | None = OPERATION_MODE_MANUAL,
    preset_mode: str | None = None,
    frost: bool = False,
    error: bool = False,
    fault: bool = False,
    intensive: bool = False,
) -> RoomState:
    return RoomState(
        supply_air_flow=supply,
        extract_air_flow=extract,
        operation_mode=operation_mode,
        preset_mode=preset_mode,
        frost_protection_active=frost,
        error_status=error,
        device_fault=fault,
        intensive_active=intensive,
    )


def _make_runner(
    coordinator: FakeCoordinator,
    clock: FakeClock,
    *,
    on_update: Callable[[], None] | None = None,
    initial_settle_seconds: float = 5.0,
    poll_interval_seconds: float = 5.0,
    step_timeout_seconds: float = 30.0,
    restore_timeout_seconds: float = 15.0,
) -> SelfTestRunner:
    return SelfTestRunner(
        coordinator,
        on_update=on_update,
        initial_settle_seconds=initial_settle_seconds,
        poll_interval_seconds=poll_interval_seconds,
        step_timeout_seconds=step_timeout_seconds,
        restore_timeout_seconds=restore_timeout_seconds,
        sleep=clock.sleep,
        monotonic=clock.monotonic,
        utcnow=clock.utcnow,
    )


async def test_single_unit_happy_path_and_early_settle() -> None:
    """Single unit exercises 20 -> 50 -> 80, settles early, and restores airflow."""
    room = _room()
    coordinator = FakeCoordinator([room])
    coordinator.safe_data[room.key] = _healthy_state(supply=35, extract=35)
    coordinator.refresh_queues[room.key] = [
        _healthy_state(supply=35, extract=35),  # preflight
        _healthy_state(supply=22, extract=19),  # low: immediate pass within +/-5
        _healthy_state(supply=30, extract=32),  # medium: still ramping
        _healthy_state(supply=50, extract=48),  # medium: settled on second poll
        _healthy_state(supply=78, extract=82),  # high: immediate pass
    ]
    clock = FakeClock()
    observed_states: list[tuple[str, str | None, str | None, int]] = []
    runner: SelfTestRunner

    def _on_update() -> None:
        snap = runner.snapshot()
        observed_states.append(
            (snap.status, snap.current_room_key, snap.current_step, snap.completed_units)
        )

    runner = _make_runner(coordinator, clock, on_update=_on_update)
    assert not runner.is_running
    assert runner.diagnostics(redact_error=lambda m: m) is None
    assert runner.summary_lines({room.key: "Unit 1"}) == []

    snapshot = await runner.async_run()

    assert not runner.is_running
    assert snapshot.status == "completed"
    assert snapshot.target_room_keys == ("unit_1",)
    assert snapshot.completed_units == 1
    assert snapshot.total_units == 1
    assert snapshot.current_room_key is None
    assert snapshot.current_step is None
    assert snapshot.started_at is not None
    assert snapshot.finished_at is not None

    assert len(snapshot.units) == 1
    report = snapshot.units[0]
    assert report.room_key == "unit_1"
    assert report.slave == 2
    assert report.profile == "ii_fc"
    assert report.verdict == "pass"
    assert report.restored is True
    assert report.restore_error is None
    assert report.skip_reason is None
    assert report.abort_reason is None

    assert [step.step for step in report.steps] == [key for key, _ in SELF_TEST_STEPS]
    assert [step.verdict for step in report.steps] == ["pass", "pass", "pass"]
    assert report.steps[0].supply_deviation == 2
    assert report.steps[0].extract_deviation == -1
    assert report.steps[0].settle_seconds == 5.0
    assert report.steps[1].settle_seconds == 10.0
    assert report.steps[2].settle_seconds == 5.0

    assert coordinator.airflow_writes == [
        ("unit_1", 20, 20),
        ("unit_1", 50, 50),
        ("unit_1", 80, 80),
        ("unit_1", 35, 35),
    ]
    assert observed_states[0] == ("running", None, None, 0)
    assert ("running", "unit_1", "low", 0) in observed_states
    assert ("running", "unit_1", "medium", 0) in observed_states
    assert ("running", "unit_1", "high", 0) in observed_states
    assert observed_states[-1] == ("completed", None, None, 1)

    diag = runner.diagnostics(redact_error=lambda m: m)
    assert diag is not None
    assert diag["status"] == "completed"
    assert isinstance(diag["target_room_keys"], list)
    assert isinstance(diag["units"], list)
    assert isinstance(diag["units"][0]["steps"], list)
    assert "name" not in diag["units"][0]

    service_payload = runner.serialize_for_service(snapshot, redact_error=lambda m: m)
    assert service_payload["units"][0]["name"] == "Living Room"


async def test_multiple_units_sorted_by_slave_and_explicit_dedup_order() -> None:
    """Default selection sorts by slave; explicit selection deduplicates in order."""
    room_a = _room("unit_a", "Bedroom", slave=5)
    room_b = _room("unit_b", "Kitchen", slave=2)
    coordinator = FakeCoordinator([room_a, room_b])
    for r in (room_a, room_b):
        coordinator.refresh_queues[r.key] = [
            _healthy_state(supply=30, extract=30),
            _healthy_state(supply=20, extract=20),
            _healthy_state(supply=50, extract=50),
            _healthy_state(supply=80, extract=80),
        ]
    clock = FakeClock()
    runner = _make_runner(coordinator, clock)

    snapshot = await runner.async_run()
    assert snapshot.target_room_keys == ("unit_b", "unit_a")
    assert [u.room_key for u in snapshot.units] == ["unit_b", "unit_a"]

    # Now explicit order with duplicates
    coordinator.refresh_queues[room_a.key] = [
        _healthy_state(supply=30, extract=30),
        _healthy_state(supply=20, extract=20),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=80, extract=80),
    ]
    coordinator.refresh_queues[room_b.key] = [
        _healthy_state(supply=30, extract=30),
        _healthy_state(supply=20, extract=20),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=80, extract=80),
    ]
    snapshot2 = await runner.async_run(["unit_a", "unit_b", "unit_a"])
    assert snapshot2.target_room_keys == ("unit_a", "unit_b")
    assert [u.room_key for u in snapshot2.units] == ["unit_a", "unit_b"]


@pytest.mark.parametrize(
    ("initial_state", "effective", "flow_control_fresh", "expected_call"),
    [
        (
            _healthy_state(preset_mode="medium", operation_mode=OPERATION_MODE_MANUAL),
            (40, 40),
            True,
            ("preset", "medium"),
        ),
        (
            _healthy_state(
                preset_mode=PRESET_MODE_INACTIVE,
                operation_mode=OPERATION_MODE_HUMIDITY_CONTROL,
            ),
            (40, 40),
            True,
            ("mode", OPERATION_MODE_HUMIDITY_CONTROL),
        ),
        (
            _healthy_state(operation_mode=OPERATION_MODE_CO2_CONTROL),
            (None, None),
            True,
            ("mode", OPERATION_MODE_CO2_CONTROL),
        ),
        (
            _healthy_state(operation_mode=OPERATION_MODE_AUTOMATIC),
            (None, None),
            True,
            ("mode", OPERATION_MODE_AUTOMATIC),
        ),
        (
            _healthy_state(operation_mode=OPERATION_MODE_OFF, supply=0, extract=0),
            (0, 0),
            True,
            ("mode", OPERATION_MODE_OFF),
        ),
        (
            _healthy_state(operation_mode=OPERATION_MODE_UNBALANCED, supply=30, extract=55),
            (30, 55),
            True,
            ("airflow", (30, 55)),
        ),
        (
            _healthy_state(operation_mode=OPERATION_MODE_HUMIDITY_CONTROL, supply=25, extract=45),
            (None, None),
            False,
            ("airflow", (25, 45)),
        ),
    ],
)
async def test_restore_paths_for_all_pre_test_modes(
    initial_state: RoomState,
    effective: tuple[int | None, int | None],
    flow_control_fresh: bool,
    expected_call: tuple[str, Any],
) -> None:
    """Restore uses preset -> sensor mode -> off -> explicit/fallback airflow priority."""
    room = _room()
    coordinator = FakeCoordinator([room])
    coordinator.fresh_groups[(room.key, "flow_control")] = flow_control_fresh
    coordinator.effective_levels_by_room[room.key] = effective
    coordinator.refresh_queues[room.key] = [
        initial_state,
        _healthy_state(supply=20, extract=20),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=80, extract=80),
    ]
    runner = _make_runner(coordinator, FakeClock())
    snapshot = await runner.async_run()

    assert snapshot.units[0].verdict == "pass"
    assert snapshot.units[0].restored is True

    kind, payload = expected_call
    if kind == "preset":
        assert coordinator.preset_writes == [(room.key, payload)]
        assert coordinator.mode_writes == []
        assert len(coordinator.airflow_writes) == 3
    elif kind == "mode":
        assert coordinator.mode_writes == [(room.key, payload)]
        assert coordinator.preset_writes == []
        assert len(coordinator.airflow_writes) == 3
    else:
        assert coordinator.airflow_writes[-1] == (room.key, payload[0], payload[1])
        assert coordinator.preset_writes == []
        assert coordinator.mode_writes == []


async def test_warning_and_fail_verdicts_on_timeout_and_missing_measurement() -> None:
    """Timeout evaluates warn (6..12), fail (>12), and missing measurements accurately."""
    room = _room()
    coordinator = FakeCoordinator([room])
    # Step timeout 10s, initial settle 5s, poll interval 5s -> 2 polls per step.
    coordinator.refresh_queues[room.key] = [
        _healthy_state(supply=40, extract=40),  # preflight
        # low (20): warn (deviation = 8)
        _healthy_state(supply=12, extract=20),
        _healthy_state(supply=12, extract=20),
        # medium (50): fail (deviation = 15)
        _healthy_state(supply=35, extract=50),
        _healthy_state(supply=35, extract=50),
        # high (80): missing extract measurement -> fail
        _healthy_state(supply=80, extract=None),
        _healthy_state(supply=80, extract=None),
    ]
    runner = _make_runner(
        coordinator,
        FakeClock(),
        initial_settle_seconds=5.0,
        poll_interval_seconds=5.0,
        step_timeout_seconds=10.0,
    )
    snapshot = await runner.async_run()

    report = snapshot.units[0]
    assert report.verdict == "fail"
    assert report.restored is True
    assert report.steps[0].verdict == "warn"
    assert report.steps[0].detail == "tolerance_warning"
    assert report.steps[0].supply_deviation == -8
    assert report.steps[1].verdict == "fail"
    assert report.steps[1].detail == "tolerance_exceeded"
    assert report.steps[1].supply_deviation == -15
    assert report.steps[2].verdict == "fail"
    assert report.steps[2].detail == "missing_measurement"
    assert report.steps[2].extract_deviation is None


async def test_unit_verdict_warn_when_only_warnings_occur() -> None:
    """A unit with warn and pass steps and clean restore gets overall verdict 'warn'."""
    room = _room()
    coordinator = FakeCoordinator([room])
    coordinator.refresh_queues[room.key] = [
        _healthy_state(supply=40, extract=40),
        _healthy_state(supply=20, extract=20),  # pass
        _healthy_state(supply=40, extract=50),  # warn (dev 10)
        _healthy_state(supply=40, extract=50),
        _healthy_state(supply=80, extract=80),  # pass
    ]
    runner = _make_runner(coordinator, FakeClock(), step_timeout_seconds=10.0)
    snapshot = await runner.async_run()

    assert snapshot.units[0].verdict == "warn"
    assert snapshot.units[0].restored is True


async def test_write_failure_records_fail_and_still_restores() -> None:
    """A write failure marks step and unit fail, stops steps, and still restores."""
    room = _room()
    coordinator = FakeCoordinator([room])
    coordinator.refresh_queues[room.key] = [
        _healthy_state(preset_mode="low"),
        _healthy_state(supply=20, extract=20),
    ]

    async def _fail_on_medium(_room_key: str, supply: int, _extract: int) -> None:
        if supply == 50:
            raise MeltemModbusError("CRC error on /dev/ttyACM0")

    coordinator.write_airflow_hook = _fail_on_medium
    runner = _make_runner(coordinator, FakeClock())
    snapshot = await runner.async_run()

    report = snapshot.units[0]
    assert report.verdict == "fail"
    assert report.abort_reason == "write_failed"
    assert report.restored is True
    assert len(report.steps) == 2
    assert report.steps[0].verdict == "pass"
    assert report.steps[1].verdict == "fail"
    assert report.steps[1].detail == "write_failed"
    assert coordinator.preset_writes == [(room.key, "low")]


@pytest.mark.parametrize(
    ("refresh_result", "available", "effective", "flow_fresh", "expected_reason"),
    [
        (MeltemModbusError("timeout"), True, (30, 30), True, "unit_unavailable"),
        (HomeAssistantError("ha err"), True, (30, 30), True, "unit_unavailable"),
        (None, True, (30, 30), True, "unit_unavailable"),
        (_healthy_state(), False, (30, 30), True, "unit_unavailable"),
        (_healthy_state(frost=True), True, (30, 30), True, "frost_protection_active"),
        (_healthy_state(error=True), True, (30, 30), True, "unit_fault_active"),
        (_healthy_state(fault=True), True, (30, 30), True, "unit_fault_active"),
        (_healthy_state(intensive=True), True, (30, 30), True, "intensive_active"),
        (
            _healthy_state(supply=None, extract=None, operation_mode=OPERATION_MODE_MANUAL),
            True,
            (None, None),
            False,
            "state_unknown",
        ),
    ],
)
async def test_preflight_skip_conditions(
    refresh_result: RoomState | Exception | None,
    available: bool,
    effective: tuple[int | None, int | None],
    flow_fresh: bool,
    expected_reason: str,
) -> None:
    """Unsafe, unavailable, or unrestorable units are skipped with zero writes."""
    room = _room()
    coordinator = FakeCoordinator([room])
    coordinator.available_by_room[room.key] = available
    coordinator.effective_levels_by_room[room.key] = effective
    coordinator.fresh_groups[(room.key, "flow_control")] = flow_fresh
    coordinator.refresh_queues[room.key] = [refresh_result]

    runner = _make_runner(coordinator, FakeClock())
    snapshot = await runner.async_run()

    assert snapshot.status == "completed"
    report = snapshot.units[0]
    assert report.verdict == "skipped"
    assert report.skip_reason == expected_reason
    assert report.restored is True
    assert report.steps == ()
    assert coordinator.airflow_writes == []
    assert coordinator.preset_writes == []
    assert coordinator.mode_writes == []


@pytest.mark.parametrize(
    ("mid_poll_result", "mark_unavailable", "expected_abort"),
    [
        (_healthy_state(supply=20, extract=20, frost=True), False, "frost_protection_active"),
        (_healthy_state(supply=20, extract=20, error=True), False, "unit_fault_active"),
        (_healthy_state(supply=20, extract=20, fault=True), False, "unit_fault_active"),
        (MeltemModbusError("bus timeout"), False, "read_failed"),
        (None, False, "unit_unavailable"),
        (_healthy_state(supply=20, extract=20), True, "unit_unavailable"),
    ],
)
async def test_mid_step_aborts_guarantee_restore(
    mid_poll_result: RoomState | Exception | None,
    mark_unavailable: bool,
    expected_abort: str,
) -> None:
    """Mid-step fault, frost, read error, or offline event aborts and restores."""
    room = _room()
    coordinator = FakeCoordinator([room])
    poll_count = 0

    async def _refresh(_room_key: str) -> RoomState | None:
        nonlocal poll_count
        poll_count += 1
        if poll_count == 1:
            return _healthy_state(preset_mode="high")
        if mark_unavailable:
            coordinator.available_by_room[room.key] = False
        if isinstance(mid_poll_result, Exception):
            raise mid_poll_result
        return mid_poll_result

    coordinator.refresh_hook = _refresh
    runner = _make_runner(coordinator, FakeClock())
    snapshot = await runner.async_run()

    assert snapshot.status == "completed"
    report = snapshot.units[0]
    assert report.verdict == "aborted"
    assert report.abort_reason == expected_abort
    assert report.restored is True
    assert len(report.steps) == 1
    assert report.steps[0].verdict == "aborted"
    assert report.steps[0].detail == expected_abort
    assert coordinator.preset_writes == [(room.key, "high")]


async def test_cancel_idle_returns_false_and_mid_settle_wakes_immediately() -> None:
    """Cooperative cancel wakes an active settle wait immediately and restores."""
    room = _room()
    coordinator = FakeCoordinator([room])
    coordinator.refresh_queues[room.key] = [_healthy_state(preset_mode="medium")]
    clock = FakeClock()
    sleep_started = asyncio.Event()
    never_set = asyncio.Event()

    async def _blocking_sleep(_seconds: float) -> None:
        sleep_started.set()
        await never_set.wait()

    runner = SelfTestRunner(
        coordinator,
        sleep=_blocking_sleep,
        monotonic=clock.monotonic,
        utcnow=clock.utcnow,
    )
    assert runner.cancel() is False

    task = asyncio.create_task(runner.async_run())
    await sleep_started.wait()
    assert runner.is_running
    assert runner.cancel() is True

    snapshot = await asyncio.wait_for(task, timeout=2.0)
    assert snapshot.status == "cancelled"
    assert snapshot.units[0].verdict == "aborted"
    assert snapshot.units[0].abort_reason == "cancelled"
    assert snapshot.units[0].steps[0].verdict == "aborted"
    assert snapshot.units[0].steps[0].detail == "cancelled"
    assert snapshot.units[0].restored is True
    assert coordinator.preset_writes == [(room.key, "medium")]
    assert runner.cancel() is False


async def test_cancel_mid_poll_wait_and_between_units() -> None:
    """Cancel during poll interval wait aborts unit 1, restores it, and skips unit 2."""
    room1 = _room("unit_1", "Living", slave=2)
    room2 = _room("unit_2", "Bedroom", slave=3)
    coordinator = FakeCoordinator([room1, room2])
    coordinator.refresh_queues[room1.key] = [
        _healthy_state(supply=45, extract=45),  # preflight
        _healthy_state(supply=10, extract=10),  # low poll 1: not settled -> waits
    ]
    clock = FakeClock()
    sleep_count = 0
    second_sleep_started = asyncio.Event()
    blocker = asyncio.Event()

    async def _sleep(seconds: float) -> None:
        nonlocal sleep_count
        sleep_count += 1
        if sleep_count == 1:
            clock.now += seconds
            return
        second_sleep_started.set()
        await blocker.wait()

    runner = SelfTestRunner(
        coordinator,
        sleep=_sleep,
        monotonic=clock.monotonic,
        utcnow=clock.utcnow,
    )
    task = asyncio.create_task(runner.async_run())
    await second_sleep_started.wait()
    assert runner.cancel() is True

    snapshot = await asyncio.wait_for(task, timeout=2.0)
    assert snapshot.status == "cancelled"
    assert len(snapshot.units) == 1
    assert snapshot.units[0].room_key == "unit_1"
    assert snapshot.units[0].verdict == "aborted"
    assert snapshot.units[0].abort_reason == "cancelled"
    assert snapshot.units[0].restored is True
    assert coordinator.airflow_writes == [("unit_1", 20, 20), ("unit_1", 45, 45)]
    assert "unit_2" not in coordinator.refresh_calls


async def test_cancel_during_preflight_and_before_second_unit() -> None:
    """Cancel during preflight or between steps/units stops cleanly without extra writes."""
    room1 = _room("unit_1", "Living", slave=2)
    room2 = _room("unit_2", "Bedroom", slave=3)
    coordinator = FakeCoordinator([room1, room2])
    runner = _make_runner(coordinator, FakeClock(), initial_settle_seconds=0.0)

    async def _cancel_in_preflight(_room_key: str) -> RoomState | None:
        runner.cancel()
        return _healthy_state(supply=30, extract=30)

    coordinator.refresh_hook = _cancel_in_preflight
    snapshot = await runner.async_run()

    assert snapshot.status == "cancelled"
    assert len(snapshot.units) == 1
    assert snapshot.units[0].verdict == "aborted"
    assert snapshot.units[0].abort_reason == "cancelled"
    assert snapshot.units[0].restored is True
    assert coordinator.airflow_writes == []

    # Cancel during write so HW-8 in-flight write finishes, then settle sees cancel immediately.
    coordinator2 = FakeCoordinator([room1, room2])
    coordinator2.refresh_queues[room1.key] = [_healthy_state(supply=30, extract=30)]
    runner2 = _make_runner(coordinator2, FakeClock())

    async def _cancel_during_write(_room_key: str, _s: int, _e: int) -> None:
        runner2.cancel()

    coordinator2.write_airflow_hook = _cancel_during_write
    snapshot2 = await runner2.async_run()
    assert snapshot2.status == "cancelled"
    assert snapshot2.units[0].abort_reason == "cancelled"
    assert snapshot2.units[0].restored is True
    assert coordinator2.airflow_writes == [("unit_1", 20, 20), ("unit_1", 30, 30)]

    # Zero-second settle path completes normally when not cancelled.
    coordinator3 = FakeCoordinator([room1])
    coordinator3.refresh_queues[room1.key] = [
        _healthy_state(supply=30, extract=30),
        _healthy_state(supply=20, extract=20),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=80, extract=80),
    ]
    runner3 = _make_runner(coordinator3, FakeClock(), initial_settle_seconds=0.0)
    snapshot3 = await runner3.async_run()
    assert snapshot3.status == "completed"
    assert snapshot3.units[0].verdict == "pass"


async def test_restore_failure_redacted_and_marks_unit_failed() -> None:
    """Restore failure records error, redacts secrets on export, and fails unit verdict."""
    room = _room()
    coordinator = FakeCoordinator([room])
    coordinator.refresh_queues[room.key] = [
        _healthy_state(preset_mode="low"),
        _healthy_state(supply=20, extract=20),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=80, extract=80),
    ]

    async def _fail_restore(_room_key: str, _preset: str) -> None:
        raise MeltemModbusError("Write failed on /dev/ttyACM0 for R1234AB")

    coordinator.write_preset_hook = _fail_restore
    runner = _make_runner(coordinator, FakeClock())
    snapshot = await runner.async_run()

    report = snapshot.units[0]
    assert report.verdict == "fail"
    assert report.restored is False
    assert report.restore_error == "Write failed on /dev/ttyACM0 for R1234AB"

    def _redact(msg: str | None) -> str | None:
        return redact_error(msg, "/dev/ttyACM0")

    diag = runner.diagnostics(redact_error=_redact)
    assert diag is not None
    assert "/dev/ttyACM0" not in diag["units"][0]["restore_error"]
    assert "R1234AB" not in diag["units"][0]["restore_error"]

    svc = runner.serialize_for_service(snapshot, redact_error=_redact)
    assert "/dev/ttyACM0" not in svc["units"][0]["restore_error"]
    assert "R1234AB" not in svc["units"][0]["restore_error"]


async def test_restore_timeout_and_polling_stopped() -> None:
    """Restore timeout falls back to TimeoutError name; polling_stopped skips restore."""
    room = _room()
    coordinator = FakeCoordinator([room])
    coordinator.refresh_queues[room.key] = [
        _healthy_state(preset_mode="low"),
        _healthy_state(supply=20, extract=20),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=80, extract=80),
    ]

    async def _hang_restore(_room_key: str, _preset: str) -> None:
        await asyncio.sleep(10.0)

    coordinator.write_preset_hook = _hang_restore
    runner = _make_runner(coordinator, FakeClock(), restore_timeout_seconds=0.01)
    snapshot = await runner.async_run()

    assert snapshot.units[0].restored is False
    assert snapshot.units[0].restore_error == "TimeoutError"
    assert snapshot.units[0].verdict == "fail"

    # When polling_stopped flips True before restore, restore is skipped.
    coordinator2 = FakeCoordinator([room])
    coordinator2.refresh_queues[room.key] = [
        _healthy_state(preset_mode="low"),
        _healthy_state(supply=20, extract=20),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=80, extract=80),
    ]

    async def _stop_on_high(_room_key: str, supply: int, _extract: int) -> None:
        if supply == 80:
            coordinator2.polling_stopped = True

    coordinator2.write_airflow_hook = _stop_on_high
    runner2 = _make_runner(coordinator2, FakeClock())
    snapshot2 = await runner2.async_run()

    assert snapshot2.units[0].restored is False
    assert snapshot2.units[0].restore_error == "polling_stopped"
    assert coordinator2.preset_writes == []


async def test_external_cancellation_still_restores_and_unexpected_error_fails() -> None:
    """External task cancellation still executes restore; unexpected errors mark failed."""
    room = _room()
    coordinator = FakeCoordinator([room])
    coordinator.refresh_queues[room.key] = [_healthy_state(preset_mode="medium")]
    sleep_entered = asyncio.Event()
    never = asyncio.Event()

    async def _blocked_sleep(_seconds: float) -> None:
        sleep_entered.set()
        await never.wait()

    runner = SelfTestRunner(
        coordinator,
        sleep=_blocked_sleep,
        monotonic=FakeClock().monotonic,
        utcnow=FakeClock().utcnow,
    )
    task = asyncio.create_task(runner.async_run())
    await sleep_entered.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert not runner.is_running
    assert runner.snapshot().status == "cancelled"
    assert coordinator.preset_writes == [(room.key, "medium")]

    # Unexpected RuntimeError propagates from async_run and records failed snapshot.
    coordinator2 = FakeCoordinator([room])

    async def _boom(_room_key: str) -> RoomState | None:
        raise RuntimeError("unexpected bug")

    coordinator2.refresh_hook = _boom
    runner2 = _make_runner(coordinator2, FakeClock())
    with pytest.raises(RuntimeError, match="unexpected bug"):
        await runner2.async_run()
    assert not runner2.is_running
    assert runner2.snapshot().status == "failed"


async def test_validation_and_concurrency_guards(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    """Empty/invalid rooms raise ServiceValidationError; concurrent runs raise HomeAssistantError."""
    empty_coord = FakeCoordinator([])
    empty_runner = _make_runner(empty_coord, FakeClock())
    with pytest.raises(ServiceValidationError) as exc_info:
        await empty_runner.async_run()
    assert exc_info.value.translation_key == "no_valid_units"

    room = _room()
    coord = FakeCoordinator([room])
    runner = _make_runner(coord, FakeClock())

    with pytest.raises(ServiceValidationError) as empty_exc:
        await runner.async_run([])
    assert empty_exc.value.translation_key == "no_valid_units"

    with pytest.raises(ServiceValidationError) as invalid_exc:
        await runner.async_run(["nonexistent"])
    assert invalid_exc.value.translation_key == "invalid_unit_device"

    # Concurrency guard across start_background and async_run without yielding!
    coord.refresh_queues[room.key] = [
        _healthy_state(supply=30, extract=30),
        _healthy_state(supply=20, extract=20),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=80, extract=80),
    ]
    targets = runner.start_background(hass, entry)
    assert targets == ("unit_1",)
    assert runner.is_running

    with pytest.raises(HomeAssistantError) as bg_exc:
        runner.start_background(hass, entry)
    assert bg_exc.value.translation_key == "self_test_already_running"

    with pytest.raises(HomeAssistantError) as fg_exc:
        await runner.async_run()
    assert fg_exc.value.translation_key == "self_test_already_running"

    await hass.async_block_till_done(wait_background_tasks=True)
    assert not runner.is_running
    assert runner.snapshot().status == "completed"


async def test_start_background_error_suppression_and_shutdown(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    """Background task suppresses unexpected errors and async_shutdown handles normal/hung tasks."""
    room = _room()
    coord = FakeCoordinator([room])

    async def _boom(_room_key: str) -> RoomState | None:
        raise RuntimeError("background failure")

    coord.refresh_hook = _boom
    runner = _make_runner(coord, FakeClock())
    await runner.async_shutdown()  # no-op while idle

    runner.start_background(hass, entry)
    await hass.async_block_till_done(wait_background_tasks=True)
    assert not runner.is_running
    assert runner.snapshot().status == "failed"

    # Synchronous failure in entry.async_create_background_task cleans up running flag.
    broken_entry = MagicMock()
    broken_entry.async_create_background_task.side_effect = RuntimeError("cannot spawn")
    with pytest.raises(RuntimeError, match="cannot spawn"):
        runner.start_background(hass, broken_entry)
    assert not runner.is_running
    assert runner.snapshot().status == "failed"

    # Cooperative shutdown waits for active background task to restore cleanly.
    coord2 = FakeCoordinator([room])
    coord2.refresh_queues[room.key] = [_healthy_state(preset_mode="low")]
    sleep_started = asyncio.Event()
    never = asyncio.Event()

    async def _waiting_sleep(_seconds: float) -> None:
        sleep_started.set()
        await never.wait()

    runner2 = SelfTestRunner(
        coord2,
        sleep=_waiting_sleep,
        monotonic=FakeClock().monotonic,
        utcnow=FakeClock().utcnow,
    )
    runner2.start_background(hass, entry)
    await sleep_started.wait()
    await runner2.async_shutdown()
    assert not runner2.is_running
    assert runner2.snapshot().status == "cancelled"
    assert coord2.preset_writes == [(room.key, "low")]

    # Force-cancel fallback when task refuses to exit within shutdown timeout.
    coord3 = FakeCoordinator([room])
    hung_started = asyncio.Event()
    hung_never = asyncio.Event()

    async def _hung_refresh(_room_key: str) -> RoomState | None:
        hung_started.set()
        await hung_never.wait()
        return None  # pragma: no cover

    coord3.refresh_hook = _hung_refresh
    runner3 = SelfTestRunner(
        coord3,
        restore_timeout_seconds=-1.98,  # timeout = 0.02s
        sleep=FakeClock().sleep,
        monotonic=FakeClock().monotonic,
        utcnow=FakeClock().utcnow,
    )
    runner3.start_background(hass, entry)
    await hung_started.wait()
    await runner3.async_shutdown()
    assert not runner3.is_running
    assert runner3.snapshot().status == "cancelled"


async def test_summary_lines_and_service_serialization_edge_cases() -> None:
    """Summary lines format PASS, WARN, FAIL, SKIPPED, ABORTED, and fallback labels."""
    room1 = _room("unit_1", "Living", slave=2)
    coord = FakeCoordinator([room1])
    runner = _make_runner(coord, FakeClock())

    unit_pass = SelfTestUnitReport(
        room_key="unit_1",
        slave=2,
        profile="ii_fc",
        verdict="pass",
        started_at="2026-12-29T10:29:00+00:00",
        finished_at="2026-12-29T10:30:00+00:00",
        steps=(
            SelfTestStepResult("low", 20, 20, 20, 0, 0, 5.0, "pass"),
            SelfTestStepResult("medium", 50, 50, 50, 0, 0, 5.0, "pass"),
            SelfTestStepResult("high", 80, 80, 80, 0, 0, 5.0, "pass"),
        ),
        restored=True,
    )
    unit_skip = SelfTestUnitReport(
        room_key="unit_2",
        slave=3,
        profile="s_plain",
        verdict="skipped",
        started_at="2026-12-29T10:30:00+00:00",
        finished_at="2026-12-29T10:30:01+00:00",
        steps=(),
        restored=True,
        skip_reason="frost_protection_active",
    )
    unit_fail = SelfTestUnitReport(
        room_key="unit_3",
        slave=4,
        profile="ii_plain",
        verdict="fail",
        started_at="2026-12-29T10:30:01+00:00",
        finished_at="2026-12-29T10:31:00+00:00",
        steps=(
            SelfTestStepResult("low", 20, 20, 20, 0, 0, 5.0, "pass"),
            SelfTestStepResult("medium", 50, 30, 32, -20, -18, 30.0, "fail", "tolerance_exceeded"),
            SelfTestStepResult("high", 80, 45, 46, -35, -34, 30.0, "fail", "tolerance_exceeded"),
        ),
        restored=False,
        restore_error="secret /dev/ttyACM0",
    )
    unit_abort = SelfTestUnitReport(
        room_key="unit_4",
        slave=5,
        profile="ii_plain",
        verdict="aborted",
        started_at="2026-12-29T10:31:00+00:00",
        finished_at="2026-12-29T10:31:05+00:00",
        steps=(SelfTestStepResult("low", 20, None, None, None, None, 1.0, "aborted", "cancelled"),),
        restored=True,
        abort_reason="cancelled",
    )

    runner._snapshot = SelfTestSnapshot(
        status="completed",
        started_at="2026-12-29T10:29:00+00:00",
        finished_at="2026-12-29T10:30:00+00:00",
        target_room_keys=("unit_1", "unit_2", "unit_3", "unit_4"),
        completed_units=4,
        total_units=4,
        units=(unit_pass, unit_skip, unit_fail, unit_abort),
    )

    labels: Mapping[str, str] = {
        "unit_1": "Unit 1",
        "unit_2": "Unit 2",
        "unit_3": "Unit 3",
    }
    lines = runner.summary_lines(labels)
    assert lines == [
        "Self-test (completed, 2026-12-29T10:30Z):",
        "- Unit 1 (#2): PASS (20->20/20, 50->50/50, 80->80/80, restored)",
        "- Unit 2 (#3): SKIPPED (frost_protection_active)",
        "- Unit 3 (#4): FAIL (20->20/20, 50->30/32, 80->45/46, restore_failed)",
        "- unit_4 (#5): ABORTED (20->?/?, cancelled, restored)",
    ]

    # Service serialization falls back to room_key when a room is no longer configured.
    serialized = runner.serialize_for_service(
        runner.snapshot(),
        redact_error=lambda m: redact_error(m, "/dev/ttyACM0"),
    )
    assert serialized["units"][0]["name"] == "Living"
    assert serialized["units"][1]["name"] == "unit_2"
    assert "/dev/ttyACM0" not in serialized["units"][2]["restore_error"]

    # Header without timestamp and compact timestamp edge cases.
    runner._snapshot = replace(runner.snapshot(), started_at=None, finished_at=None)
    assert runner.summary_lines(labels)[0] == "Self-test (completed):"
    assert _compact_utc_timestamp("not-a-timestamp") == "not-a-timestamp"
    assert _compact_utc_timestamp("2026-12-29T10:30:00") == "2026-12-29T10:30Z"
    assert _compact_utc_timestamp("2026-12-29T12:30:00+02:00") == "2026-12-29T10:30Z"
    assert _compact_utc_timestamp("9999-12-31T23:59:59-05:00") == "9999-12-31T23:59:59-05:00"
    assert _compact_utc_timestamp("0001-01-01T00:00:00+05:00") == "0001-01-01T00:00:00+05:00"


class _LoopbackClock:
    def __init__(self, initial: float = 1000.0) -> None:
        self.now = initial

    def __call__(self) -> float:
        return self.now


@asynccontextmanager
async def _e2e_self_test_system(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    units: Mapping[int, str],
) -> AsyncIterator[tuple[RtuTcpMockGateway, MockConfigEntry, MeltemDataUpdateCoordinator]]:
    """Run a real Meltem config entry and coordinator over loopback RTU-over-TCP."""

    import custom_components.meltem_ventilation as integration_init
    from custom_components.meltem_ventilation import flow_helpers as flow_helpers_mod
    from custom_components.meltem_ventilation import modbus_client as modbus_client_mod
    from custom_components.meltem_ventilation import modbus_helpers as modbus_helpers_mod
    from custom_components.meltem_ventilation import write_controller as write_controller_mod

    orig_prepare_unit = modbus_helpers_mod.prepare_unit

    def _fast_prepare_unit(
        unit: ModbusUnit,
        unit_id: int,
        policy: TransportPolicy,
        *,
        message_spacing: float = 0.0,
        timeout: float = FIXED_TIMEOUT,
    ) -> ModbusUnit:
        del message_spacing
        return orig_prepare_unit(unit, unit_id, policy, message_spacing=0.0, timeout=timeout)

    monkeypatch.setattr(integration_init, "DEFAULT_MAX_REQUESTS_PER_SECOND", 1000.0)
    monkeypatch.setattr(write_controller_mod, "WRITE_SETTLE_SECONDS", 0.0)
    monkeypatch.setattr(modbus_helpers_mod, "prepare_unit", _fast_prepare_unit)
    monkeypatch.setattr(modbus_client_mod, "prepare_unit", _fast_prepare_unit)
    monkeypatch.setattr(flow_helpers_mod, "prepare_unit", _fast_prepare_unit)

    gateway = RtuTcpMockGateway(units, settle_seconds=0.0, clock=_LoopbackClock())
    bound_port = await gateway.start("127.0.0.1", 0)
    connection = RtuTcpGatewayConnection("127.0.0.1", bound_port)
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem Gateway M-WRG-GW",
        data=connection.as_data(),
        unique_id=connection.unique_id,
        subentries_data=[
            unit_subentry_data(
                {
                    "key": f"slave_{slave}",
                    "name": f"Unit {slave}",
                    "slave": slave,
                    "profile": profile,
                }
            )
            for slave, profile in units.items()
        ],
        version=2,
        minor_version=2,
        source="user",
        pref_disable_polling=True,
    )
    entry.add_to_hass(hass)
    try:
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        assert entry.state is ConfigEntryState.LOADED
        coordinator: MeltemDataUpdateCoordinator = entry.runtime_data.coordinator
        for room in coordinator.rooms:
            await coordinator.async_refresh_room_for_self_test(room.key)
        coordinator.self_test._initial_settle_seconds = 0.0
        coordinator.self_test._poll_interval_seconds = 0.0
        coordinator.self_test._step_timeout_seconds = 5.0
        gateway.model.clear_write_history()
        yield gateway, entry, coordinator
    finally:
        if entry.state is ConfigEntryState.LOADED:
            await hass.config_entries.async_unload(entry.entry_id)
            await hass.async_block_till_done()
        await gateway.close()


async def test_e2e_single_unit_pass_and_preset_restoration(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    socket_enabled: None,
) -> None:
    """Single unit passes 20 -> 50 -> 80 over loopback RTU-over-TCP and restores preset."""

    async with _e2e_self_test_system(hass, monkeypatch, {2: "ii_fc"}) as (
        _gateway,
        _entry,
        coordinator,
    ):
        await coordinator.async_set_preset_mode("slave_2", "high")
        state_before = coordinator.safe_data["slave_2"]
        assert state_before.preset_mode == "high"
        assert state_before.supply_air_flow == 60
        assert state_before.extract_air_flow == 60

        snapshot = await coordinator.self_test.async_run()

        assert snapshot.status == "completed"
        assert snapshot.completed_units == 1
        assert snapshot.total_units == 1
        assert len(snapshot.units) == 1
        report = snapshot.units[0]
        assert report.room_key == "slave_2"
        assert report.slave == 2
        assert report.profile == "ii_fc"
        assert report.verdict == "pass"
        assert report.restored is True
        assert report.restore_error is None
        assert [
            (
                step.step,
                step.target_airflow,
                step.supply_measured,
                step.extract_measured,
                step.verdict,
            )
            for step in report.steps
        ] == [
            ("low", 20, 20, 20, "pass"),
            ("medium", 50, 50, 50, "pass"),
            ("high", 80, 80, 80, "pass"),
        ]

        refreshed_after = await coordinator.async_refresh_room_for_self_test("slave_2")
        assert refreshed_after is not None
        assert refreshed_after.preset_mode == "high"
        assert refreshed_after.supply_air_flow == 60
        assert refreshed_after.extract_air_flow == 60


async def test_e2e_multi_unit_sequential_with_frost_skip(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    socket_enabled: None,
) -> None:
    """Multi-unit run passes healthy unit (restoring manual flow) and skips frost unit."""

    async with _e2e_self_test_system(hass, monkeypatch, {2: "ii_fc", 3: "s_plain"}) as (
        gateway,
        _entry,
        coordinator,
    ):
        await coordinator.async_set_airflow("slave_2", 35, 35)
        gateway.model.set_flag(3, "frost", True)
        gateway.model.clear_write_history()

        snapshot = await coordinator.self_test.async_run()

        assert snapshot.status == "completed"
        assert snapshot.target_room_keys == ("slave_2", "slave_3")
        assert len(snapshot.units) == 2

        healthy_report, frost_report = snapshot.units
        assert healthy_report.room_key == "slave_2"
        assert healthy_report.verdict == "pass"
        assert healthy_report.restored is True
        assert [step.verdict for step in healthy_report.steps] == ["pass", "pass", "pass"]

        refreshed_u2 = await coordinator.async_refresh_room_for_self_test("slave_2")
        assert refreshed_u2 is not None
        assert refreshed_u2.supply_air_flow == 35
        assert refreshed_u2.extract_air_flow == 35

        assert frost_report.room_key == "slave_3"
        assert frost_report.verdict == "skipped"
        assert frost_report.skip_reason == "frost_protection_active"
        assert frost_report.steps == ()
        assert frost_report.restored is True
        assert gateway.model.writes_for(3) == []


async def test_e2e_diagnostics_includes_self_test_and_redacts_connection(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    socket_enabled: None,
) -> None:
    """Diagnostics download includes self_test report after a run and redacts endpoints."""

    async with _e2e_self_test_system(hass, monkeypatch, {2: "ii_fc"}) as (
        _gateway,
        entry,
        coordinator,
    ):
        diag_before = await async_get_config_entry_diagnostics(hass, entry)
        assert diag_before["coordinator"]["self_test"] is None

        await coordinator.self_test.async_run()

        diag_after = await async_get_config_entry_diagnostics(hass, entry)
        self_test_diag = diag_after["coordinator"]["self_test"]
        assert self_test_diag is not None
        assert self_test_diag["status"] == "completed"
        assert self_test_diag["completed_units"] == 1
        assert self_test_diag["total_units"] == 1
        assert len(self_test_diag["units"]) == 1
        unit_diag = self_test_diag["units"][0]
        assert unit_diag["room_key"] == "slave_2"
        assert unit_diag["verdict"] == "pass"
        assert unit_diag["restored"] is True
        assert "name" not in unit_diag
        assert len(unit_diag["steps"]) == 3

        serialized = json.dumps(diag_after, default=str)
        assert "127.0.0.1" not in serialized

        # Also verify restore errors embedded in the self-test snapshot are redacted.
        coordinator.self_test._snapshot = replace(
            coordinator.self_test.snapshot(),
            units=(
                replace(
                    coordinator.self_test.snapshot().units[0],
                    restored=False,
                    restore_error="Connection to 127.0.0.1 lost for R1234AB",
                ),
            ),
        )
        diag_redacted = await async_get_config_entry_diagnostics(hass, entry)
        redacted_error = diag_redacted["coordinator"]["self_test"]["units"][0]["restore_error"]
        assert "127.0.0.1" not in redacted_error
        assert "R1234AB" not in redacted_error


async def test_coordinator_shutdown_cancels_polling_while_still_restoring_self_test_baseline(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Shutdown marks unloading and cancels polling without aborting self-test baseline restore."""
    from .common import FakeCoordinatorClient

    room = _room("unit_1", "Unit 1", slave=2, profile="ii_plain")
    client = FakeCoordinatorClient(allow_writes=True)
    client.next_read_state = _healthy_state(supply=35, extract=35, preset_mode="medium")
    coordinator = MeltemDataUpdateCoordinator(
        hass,
        config_entry=entry,
        client=client,
        rooms=[room],
        max_requests_per_second=10.0,
    )
    entry.runtime_data = MeltemRuntimeData(coordinator=coordinator)
    entry.mock_state(hass, ConfigEntryState.LOADED)

    sleep_started = asyncio.Event()
    never = asyncio.Event()
    restore_observations: list[tuple[bool, bool, bool, bool]] = []

    async def _blocking_sleep(_seconds: float) -> None:
        sleep_started.set()
        await never.wait()

    original_set_preset = coordinator.async_set_preset_mode

    async def _observe_restore_preset(room_key: str, preset_mode: str) -> None:
        # While self-test restores hardware baseline, unloading is active, poll timers are
        # cancelled, loaded_coordinator hides the entry, and polling_stopped stays False.
        restore_observations.append(
            (
                coordinator.is_unloading,
                coordinator.polling_stopped,
                coordinator.poll_scheduled,
                loaded_coordinator(entry) is None,
            )
        )
        # Attempts to trigger or re-arm polling during unloading must be no-ops.
        await coordinator.async_poll()
        coordinator._async_schedule_poll(1.0)
        assert coordinator.poll_scheduled is False
        await original_set_preset(room_key, preset_mode)

    monkeypatch.setattr(coordinator, "async_set_preset_mode", _observe_restore_preset)
    monkeypatch.setattr(
        "custom_components.meltem_ventilation.write_controller.WRITE_SETTLE_SECONDS", 0.0
    )
    monkeypatch.setattr(coordinator.self_test, "_sleep", _blocking_sleep)

    # Arm a live poll timer before shutdown so we verify it is cancelled before restore waits.
    coordinator._async_schedule_poll(60.0)
    assert coordinator.poll_scheduled is True
    assert coordinator.is_unloading is False
    assert coordinator.polling_stopped is False
    assert loaded_coordinator(entry) is coordinator

    coordinator.self_test.start_background(hass, entry)
    await asyncio.wait_for(sleep_started.wait(), timeout=2.0)
    assert coordinator.self_test.is_running is True

    await coordinator.async_shutdown()

    assert restore_observations == [(True, False, False, True)]
    assert coordinator.is_unloading is True
    assert coordinator.polling_stopped is True
    assert coordinator.poll_scheduled is False
    assert loaded_coordinator(entry) is None
    assert client.write_preset_mode_calls == [("unit_1", "medium")]
    snapshot = coordinator.self_test.snapshot()
    assert snapshot.status == "cancelled"
    assert len(snapshot.units) == 1
    assert snapshot.units[0].restored is True
    assert snapshot.units[0].restore_error is None

    # Unknown room key on self-test refresh returns None without I/O.
    assert await coordinator.async_refresh_room_for_self_test("unknown_room") is None


async def test_apply_saved_state_noops_when_levels_and_modes_are_missing() -> None:
    room = _room("unit_1", "Unit 1", slave=2, profile="ii_plain")
    coord = FakeCoordinator([room])
    runner = _make_runner(coord, FakeClock())

    await runner._async_apply_saved_state(
        room,
        _SavedUnitState(
            operation_mode=OPERATION_MODE_MANUAL,
            preset_mode=None,
            supply_level=None,
            extract_level=None,
        ),
    )

    assert coord.airflow_writes == []
    assert coord.mode_writes == []
    assert coord.preset_writes == []


async def test_midpoint_write_retry_recovers_from_dropped_rf_command() -> None:
    """Resend the airflow target once at half-timeout if a step is still stuck."""
    room = _room()
    coord = FakeCoordinator([room])
    coord.refresh_queues[room.key] = [
        _healthy_state(preset_mode="medium"),
        _healthy_state(supply=20, extract=20),
        _healthy_state(supply=50, extract=50),
        # Step 3 (80): stuck at 50/50 through 5s, 10s, 15s -> triggers retry at 15s (timeout=30s)
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=50, extract=50),
        # After retry at 15s, next poll reads 80/80 -> pass!
        _healthy_state(supply=80, extract=80),
    ]
    runner = _make_runner(
        coord,
        FakeClock(),
        initial_settle_seconds=5.0,
        poll_interval_seconds=5.0,
        step_timeout_seconds=30.0,
    )
    snapshot = await runner.async_run()

    report = snapshot.units[0]
    assert report.verdict == "pass"
    assert report.restored is True
    assert [step.verdict for step in report.steps] == ["pass", "pass", "pass"]
    assert coord.airflow_writes == [
        (room.key, 20, 20),
        (room.key, 50, 50),
        (room.key, 80, 80),
        (room.key, 80, 80),
    ]


async def test_midpoint_write_retry_failure_aborts_and_restores() -> None:
    """If the midpoint RF-write retry itself fails, abort with write_failed and restore."""
    room = _room()
    coord = FakeCoordinator([room])
    coord.refresh_queues[room.key] = [
        _healthy_state(preset_mode="low"),
        _healthy_state(supply=20, extract=20),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=50, extract=50),
    ]
    high_writes = 0

    async def _fail_second_high(_room_key: str, supply: int, _extract: int) -> None:
        nonlocal high_writes
        if supply == 80:
            high_writes += 1
            if high_writes == 2:
                raise MeltemModbusError("busy")

    coord.write_airflow_hook = _fail_second_high
    runner = _make_runner(
        coord,
        FakeClock(),
        initial_settle_seconds=5.0,
        poll_interval_seconds=5.0,
        step_timeout_seconds=30.0,
    )
    snapshot = await runner.async_run()

    report = snapshot.units[0]
    assert report.verdict == "fail"
    assert report.abort_reason == "write_failed"
    assert report.steps[-1].detail == "write_failed"
    assert report.restored is True
    assert coord.preset_writes == [(room.key, "low")]


async def test_foreground_async_run_tracks_task_so_shutdown_waits_for_restore() -> None:
    """Shutdown waits for an active foreground async_run() call to finish restoring."""
    room = _room()
    coord = FakeCoordinator([room])
    coord.refresh_queues[room.key] = [_healthy_state(preset_mode="high")]
    sleep_entered = asyncio.Event()
    never = asyncio.Event()

    async def _blocked_sleep(_seconds: float) -> None:
        sleep_entered.set()
        await never.wait()

    runner = SelfTestRunner(
        coord,
        sleep=_blocked_sleep,
        monotonic=FakeClock().monotonic,
        utcnow=FakeClock().utcnow,
    )
    fg_task = asyncio.create_task(runner.async_run())
    await asyncio.wait_for(sleep_entered.wait(), 5)

    # Shutdown waits until the foreground task finishes its restore before returning.
    await runner.async_shutdown()
    assert coord.preset_writes == [(room.key, "high")]
    snapshot = await asyncio.wait_for(fg_task, 5)
    assert snapshot.status == "cancelled"
    assert snapshot.units[0].restored is True
    assert runner._task is None


async def test_mid_restore_cancellation_is_shielded_and_bounded() -> None:
    """Cancelling the self-test task while restore is in flight completes the restore write."""
    room = _room()
    coord = FakeCoordinator([room])
    coord.refresh_queues[room.key] = [
        _healthy_state(preset_mode="medium"),
        _healthy_state(supply=20, extract=20),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=80, extract=80),
    ]
    restore_started = asyncio.Event()
    release_restore = asyncio.Event()
    restore_finished = False

    async def _slow_restore(_room_key: str, _preset: str) -> None:
        nonlocal restore_finished
        restore_started.set()
        await release_restore.wait()
        restore_finished = True

    coord.write_preset_hook = _slow_restore
    runner = _make_runner(coord, FakeClock(), restore_timeout_seconds=5.0)
    task = asyncio.create_task(runner.async_run())
    await asyncio.wait_for(restore_started.wait(), 5)

    # Cancel twice while restore is actively awaiting the Modbus write.
    task.cancel()
    await asyncio.sleep(0)
    task.cancel()
    assert restore_finished is False

    release_restore.set()
    with pytest.raises(asyncio.CancelledError):
        await asyncio.wait_for(task, 5)
    assert restore_finished is True
    assert coord.preset_writes == [(room.key, "medium")]
    assert not runner.is_running
    assert runner.snapshot().status == "cancelled"


async def test_stale_or_failed_refresh_never_returns_cached_values_in_real_coordinator(
    hass: HomeAssistant, entry: MockConfigEntry, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Swallowed read failures or read quarantine abort/skip instead of trusting stale cache."""
    from .common import FakeCoordinatorClient

    room = _room("unit_1", "Living", slave=2, profile="ii_plain")
    client = FakeCoordinatorClient(allow_writes=True)
    client.next_read_state = _healthy_state(supply=40, extract=40, preset_mode="medium")
    coordinator = MeltemDataUpdateCoordinator(
        hass,
        config_entry=entry,
        client=client,
        rooms=[room],
        max_requests_per_second=10.0,
    )
    monkeypatch.setattr(
        "custom_components.meltem_ventilation.write_controller.WRITE_SETTLE_SECONDS", 0.0
    )
    coordinator.self_test._initial_settle_seconds = 0.0
    coordinator.self_test._poll_interval_seconds = 0.0
    try:
        # Seed healthy live data first so room_available() stays True on a single failure.
        seeded = await coordinator.async_refresh_room_for_self_test(room.key)
        assert seeded is not None
        assert coordinator.room_available(room.key)

        # 1) Preflight with a failed refresh skips as unit_unavailable without writing.
        client.fail_rooms.add(room.key)
        snap_preflight_fail = await coordinator.self_test.async_run([room.key])
        assert snap_preflight_fail.units[0].verdict == "skipped"
        assert snap_preflight_fail.units[0].skip_reason == "unit_unavailable"
        assert client.write_level_calls == []

        # 2) Mid-step read failure aborts with read_failed (not passing on stale 20/20 cache!).
        client.fail_rooms.clear()
        client.next_read_state = _healthy_state(supply=20, extract=20, preset_mode="low")
        await coordinator.async_refresh_room_for_self_test(room.key)

        orig_read_room = client.read_room
        read_count = 0

        async def _fail_on_step_read(*args: Any, **kwargs: Any) -> Any:
            nonlocal read_count
            read_count += 1
            if read_count >= 2:
                raise MeltemModbusError("transient timeout")
            return await orig_read_room(*args, **kwargs)

        monkeypatch.setattr(client, "read_room", _fail_on_step_read)
        snap_step_fail = await coordinator.self_test.async_run([room.key])
        assert snap_step_fail.units[0].verdict == "aborted"
        assert snap_step_fail.units[0].abort_reason == "read_failed"
        assert snap_step_fail.units[0].restored is True

        # 3) Quarantined read returning untouched previous state is rejected as read_failed.
        monkeypatch.setattr(client, "read_room", orig_read_room)
        await coordinator.async_refresh_room_for_self_test(room.key)
        quarantined = False

        def _read_quarantined(_slave: int) -> bool:
            return quarantined

        monkeypatch.setattr(client, "read_quarantined", _read_quarantined)
        orig_set_airflow = coordinator.async_set_airflow

        async def _quarantine_after_write(rk: str, sup: int, ext: int) -> None:
            nonlocal quarantined
            await orig_set_airflow(rk, sup, ext)
            quarantined = True

        monkeypatch.setattr(coordinator, "async_set_airflow", _quarantine_after_write)
        snap_quarantined = await coordinator.self_test.async_run([room.key])
        assert snap_quarantined.units[0].verdict == "aborted"
        assert snap_quarantined.units[0].abort_reason == "read_failed"

        # 4) Untouched cached RoomState (identity unchanged) is also rejected as stale.
        quarantined = False
        monkeypatch.setattr(coordinator, "async_set_airflow", orig_set_airflow)
        cached = await coordinator.async_refresh_room_for_self_test(room.key)
        assert cached is not None
        monkeypatch.setattr(
            coordinator,
            "async_refresh_room_for_self_test",
            lambda _rk: asyncio.sleep(0, result=cached),
        )
        snap_same_obj = await coordinator.self_test.async_run([room.key])
        assert snap_same_obj.units[0].verdict == "skipped"
        assert snap_same_obj.units[0].skip_reason == "unit_unavailable"
    finally:
        await coordinator.async_shutdown()


async def test_restore_edge_safety_guards_and_exclusive_blocks() -> None:
    """Verify stale preset gating, jitter balancing, frost-safe restore, and exclusivity."""
    from custom_components.meltem_ventilation.coordinator import gateway_management

    room = _room()

    # 1) External override skips in preflight with zero writes.
    coord_ext = FakeCoordinator([room])
    coord_ext.refresh_queues[room.key] = [
        replace(_healthy_state(supply=40, extract=40), external_override_active=True)
    ]
    snap_ext = await _make_runner(coord_ext, FakeClock()).async_run()
    assert snap_ext.units[0].verdict == "skipped"
    assert snap_ext.units[0].skip_reason == "intensive_active"
    assert coord_ext.airflow_writes == []

    # 2) Stale flow_control ignores preset_mode and 1 m³/h jitter restores balanced airflow.
    coord_stale = FakeCoordinator([room])
    coord_stale.fresh_groups[(room.key, "flow_control")] = False
    coord_stale.effective_levels_by_room[room.key] = (30, 31)
    coord_stale.refresh_queues[room.key] = [
        _healthy_state(preset_mode="high", supply=30, extract=31),
        _healthy_state(supply=20, extract=20),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=80, extract=80),
    ]
    snap_stale = await _make_runner(coord_stale, FakeClock()).async_run()
    assert snap_stale.units[0].verdict == "pass"
    assert coord_stale.preset_writes == []
    assert coord_stale.airflow_writes[-1] == (room.key, 30, 30)

    # 3) Mid-test frost abort converts unbalanced split pre-test state to balanced restore.
    coord_frost = FakeCoordinator([room])
    coord_frost.effective_levels_by_room[room.key] = (60, 0)
    coord_frost.refresh_queues[room.key] = [
        _healthy_state(operation_mode=OPERATION_MODE_UNBALANCED, supply=60, extract=0),
        _healthy_state(supply=20, extract=20, frost=True),
    ]
    snap_frost = await _make_runner(coord_frost, FakeClock()).async_run()
    assert snap_frost.units[0].verdict == "aborted"
    assert snap_frost.units[0].abort_reason == "frost_protection_active"
    assert coord_frost.airflow_writes[-1] == (room.key, 30, 30)

    # 4) Time-program restore skips redundant slot-0 probe (verify_non_empty=False).
    coord_tp = FakeCoordinator([room])
    coord_tp.refresh_queues[room.key] = [
        replace(
            _healthy_state(supply=30, extract=30),
            time_program_active=True,
            mode_status_raw=(3, 60, 0, 0, 0, 0, 1),
        ),
        _healthy_state(supply=20, extract=20),
        _healthy_state(supply=50, extract=50),
        _healthy_state(supply=80, extract=80),
    ]
    snap_tp = await _make_runner(coord_tp, FakeClock()).async_run()
    assert snap_tp.units[0].verdict == "pass"
    assert coord_tp.time_program_writes == [(room.key, True)]
    assert coord_tp.time_program_verify_flags == [False]

    # 5) awaiting_completion pairing and active soft-reboot both block self-test start.
    coord_busy = FakeCoordinator([room])
    setattr(
        coord_busy,
        "pairing",
        MagicMock(is_running=False, snapshot=MagicMock(status="awaiting_completion")),
    )
    runner_busy = _make_runner(coord_busy, FakeClock())
    with pytest.raises(HomeAssistantError) as pair_err:
        await runner_busy.async_run()
    assert pair_err.value.translation_key == "pairing_already_running"

    setattr(coord_busy, "pairing", MagicMock(is_running=False, snapshot=MagicMock(status="idle")))
    setattr(coord_busy, "maintenance_state", gateway_management.GatewayMaintenanceState.SOFT_REBOOT)
    try:
        with pytest.raises(HomeAssistantError) as reboot_err:
            await runner_busy.async_run()
        assert reboot_err.value.translation_key == "gateway_communication_failed"
    finally:
        setattr(coord_busy, "maintenance_state", gateway_management.GatewayMaintenanceState.IDLE)
