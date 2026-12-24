"""Shared test helpers and fixtures for coordinator test modules."""

from __future__ import annotations

import time
from collections.abc import Iterable, Iterator
from dataclasses import replace
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import DOMAIN
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    RoomConfig,
    RoomState,
)
from custom_components.meltem_ventilation.polling import (
    JOB_GROUPS,
    TRANSPORT_BACKOFF_AFTER_FAILURES,
    PollJob,
)

from .common import (
    TEST_GATEWAY_MAC,
    FakeCoordinatorClient,
    make_read_result,
    with_fresh_read_groups,
)

_SLEEP = "custom_components.meltem_ventilation.coordinator.async_sleep"
_UNIT_1 = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
_UNIT_F = RoomConfig(key="unit_1", name="Unit 1", profile="ii_f", slave=2)
_HUMIDITY_START_WRITE = "control_setting:humidity_starting_point"
_ROOM_1 = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
_ROOM_2 = RoomConfig(key="unit_2", name="Unit 2", profile="ii_fc", slave=3)
_TEST_GATEWAY_MAC = TEST_GATEWAY_MAC

_read_result = make_read_result
_with_fresh_read_groups = with_fresh_read_groups


@pytest.fixture(autouse=True)
def _skip_settle_delays() -> Iterator[None]:
    with patch(_SLEEP, new=AsyncMock()):
        yield


@pytest.fixture(name="clock")
def clock_fixture(monkeypatch: pytest.MonkeyPatch) -> SimpleNamespace:
    clock = SimpleNamespace(now=time.monotonic())
    for module in ("coordinator", "gateway_reads", "overlay"):
        monkeypatch.setattr(
            f"custom_components.meltem_ventilation.{module}.time",
            SimpleNamespace(monotonic=lambda: clock.now),
        )
    return clock


def _failing(message: str = "boom") -> AsyncMock:
    return AsyncMock(side_effect=MeltemModbusError(message))


def _fresh(state: RoomState) -> dict[str, RoomState]:
    return {"unit_1": with_fresh_read_groups(state, "flow", "flow_control")}


def _control_settings_read_at(read_at: datetime) -> tuple[tuple[str, ReadHealth], ...]:
    return (("control_settings", ReadHealth(last_attempt=read_at, last_successful_read=read_at)),)


def _mock_entry(hass: HomeAssistant) -> MockConfigEntry:
    entry = MockConfigEntry(domain=DOMAIN, title="Meltem", version=1, source="user")
    entry.add_to_hass(hass)
    return entry


def _build_coordinator(
    hass: HomeAssistant,
    rooms: list[RoomConfig],
) -> tuple[MeltemDataUpdateCoordinator, FakeCoordinatorClient]:
    """Create a coordinator with a fake client."""
    client = FakeCoordinatorClient()
    coordinator = MeltemDataUpdateCoordinator(
        hass,
        config_entry=_mock_entry(hass),
        client=client,
        rooms=rooms,
        max_requests_per_second=2.0,
    )
    return coordinator, client


def _build(
    hass: HomeAssistant,
    *rooms: RoomConfig,
    max_requests_per_second: float = 2.0,
    allow_writes: bool = False,
) -> tuple[MeltemDataUpdateCoordinator, FakeCoordinatorClient]:
    entry = MockConfigEntry(domain=DOMAIN, title="Meltem", version=1, source="user")
    entry.add_to_hass(hass)
    client = FakeCoordinatorClient(
        fresh_read_groups=(),
        next_balanced_target_readback=42,
        allow_writes=allow_writes,
        allow_optional_reads=True,
    )
    coordinator = MeltemDataUpdateCoordinator(
        hass,
        config_entry=entry,
        client=client,
        rooms=list(rooms) or [_ROOM_1],
        max_requests_per_second=max_requests_per_second,
    )
    return coordinator, client


def _build_with_fresh_airflow(
    hass: HomeAssistant,
) -> tuple[MeltemDataUpdateCoordinator, FakeCoordinatorClient]:
    coordinator, client = _build(hass)
    client.fresh_read_groups = ("flow", "flow_control")
    return coordinator, client


def _start_backoff(coordinator: MeltemDataUpdateCoordinator) -> None:
    for _ in range(TRANSPORT_BACKOFF_AFTER_FAILURES):
        coordinator._on_transport_failure()


def _update_interval_seconds(coordinator: MeltemDataUpdateCoordinator) -> float:
    return coordinator.next_poll_delay


def _startup_job_count(coordinator: MeltemDataUpdateCoordinator) -> int:
    startup_jobs = coordinator._scheduler.startup_jobs
    assert startup_jobs is not None
    return len(startup_jobs)


def _set_jobs_due(coordinator: MeltemDataUpdateCoordinator, next_due: float) -> None:
    for job in coordinator.poll_jobs:
        job.next_due = next_due


def _due_job(group_key: str, room_key: str = "unit_1") -> PollJob:
    group = next(group for group in JOB_GROUPS if group.key == group_key)
    return PollJob(group.key, room_key, group.refresh_plan, group.interval_seconds, 0.0)


def _read_ok(at: datetime) -> ReadHealth:
    return ReadHealth(last_attempt=at, last_successful_read=at)


def _fresh_manual_state() -> RoomState:
    return RoomState(operation_mode="manual").with_read_health(
        "flow_control", _read_ok(dt_util.utcnow())
    )


def _with_health(state: RoomState, group_keys: Iterable[str], health: ReadHealth) -> RoomState:
    for group_key in group_keys:
        state = state.with_read_health(group_key, health)
    return state


def _write_status(coordinator: MeltemDataUpdateCoordinator, write_key: str) -> str:
    writes = coordinator.data_health_attributes("unit_1")["writes"]
    assert isinstance(writes, dict)
    confirmation = writes[write_key]
    assert isinstance(confirmation, dict)
    status = confirmation.get("status")
    assert isinstance(status, str)
    return status


def _control_level_state(family: str, minimum: int, maximum: int) -> RoomState:
    if family == "humidity":
        return RoomState(humidity_min_level=minimum, humidity_max_level=maximum)
    if family == "co2":
        return RoomState(co2_min_level=minimum, co2_max_level=maximum)
    raise AssertionError(f"Unexpected control family: {family}")


def _set_control_level(state: RoomState, setting_key: str, value: int) -> RoomState:
    if setting_key == "humidity_min_level":
        return replace(state, humidity_min_level=value)
    if setting_key == "humidity_max_level":
        return replace(state, humidity_max_level=value)
    if setting_key == "co2_min_level":
        return replace(state, co2_min_level=value)
    if setting_key == "co2_max_level":
        return replace(state, co2_max_level=value)
    raise AssertionError(f"Unexpected control setting: {setting_key}")


def _control_level_range(state: RoomState, family: str) -> tuple[int | None, int | None]:
    if family == "humidity":
        return state.humidity_min_level, state.humidity_max_level
    if family == "co2":
        return state.co2_min_level, state.co2_max_level
    raise AssertionError(f"Unexpected control family: {family}")
