"""Shared test helpers for coordinator test modules."""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable, Iterable
from contextlib import asynccontextmanager
from datetime import datetime
from unittest.mock import AsyncMock

from homeassistant.core import HomeAssistant
from modbus_connection.mock import MockModbusConnection
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import DOMAIN
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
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
    TEST_ROOM_2,
    TEST_UNIT_1,
    FakeCoordinatorClient,
    record_transport_failure,
)

SLEEP_PATCH = "custom_components.meltem_ventilation.coordinator.async_sleep"
ROOM_1 = TEST_UNIT_1
ROOM_2 = TEST_ROOM_2
UNIT_F = RoomConfig(key="unit_1", name="Unit 1", profile="ii_f", slave=2)
HUMIDITY_START_WRITE = "control_setting:humidity_starting_point"


def failing(message: str = "boom") -> AsyncMock:
    return AsyncMock(side_effect=MeltemModbusError(message))


def build_coordinator(
    hass: HomeAssistant,
    *rooms: RoomConfig,
    max_requests_per_second: float = 2.0,
    allow_writes: bool = True,
    allow_optional_reads: bool = False,
    fresh_read_groups: tuple[str, ...] | None = None,
    next_balanced_target_readback: int | None = 0,
    rooms_list: list[RoomConfig] | None = None,
) -> tuple[MeltemDataUpdateCoordinator, FakeCoordinatorClient]:
    """Create a coordinator with a fake in-memory client."""

    entry = MockConfigEntry(domain=DOMAIN, title="Meltem", version=1, source="user")
    entry.add_to_hass(hass)
    client = FakeCoordinatorClient(
        fresh_read_groups=fresh_read_groups,
        next_balanced_target_readback=next_balanced_target_readback,
        allow_writes=allow_writes,
        allow_optional_reads=allow_optional_reads,
    )
    resolved_rooms = rooms_list if rooms_list is not None else (list(rooms) or [ROOM_1])
    coordinator = MeltemDataUpdateCoordinator(
        hass,
        config_entry=entry,
        client=client,
        rooms=resolved_rooms,
        max_requests_per_second=max_requests_per_second,
    )
    return coordinator, client


def build_polling_coordinator(
    hass: HomeAssistant,
    *rooms: RoomConfig,
    max_requests_per_second: float = 2.0,
    allow_writes: bool = False,
    fresh_read_groups: tuple[str, ...] = (),
) -> tuple[MeltemDataUpdateCoordinator, FakeCoordinatorClient]:
    """Create a coordinator configured for polling and optional-read tests."""

    return build_coordinator(
        hass,
        *rooms,
        max_requests_per_second=max_requests_per_second,
        allow_writes=allow_writes,
        allow_optional_reads=True,
        fresh_read_groups=fresh_read_groups,
        next_balanced_target_readback=42,
    )


def build_with_fresh_airflow(
    hass: HomeAssistant,
) -> tuple[MeltemDataUpdateCoordinator, FakeCoordinatorClient]:
    """Create a polling coordinator whose flow and flow_control groups start fresh."""

    return build_polling_coordinator(hass, fresh_read_groups=("flow", "flow_control"))


@asynccontextmanager
async def real_client_coordinator(
    hass: HomeAssistant,
    *rooms: RoomConfig,
    max_requests_per_second: float = 1000.0,
    client_max_requests_per_second: float | None = None,
    port: str = "/dev/test",
    cumulative_diagnostics: CumulativeDiagnostics | None = None,
    link: MockModbusConnection | None = None,
    on_request: Callable[[str], None] | None = None,
) -> AsyncIterator[
    tuple[MeltemDataUpdateCoordinator, MeltemModbusClient, MockModbusConnection, MockConfigEntry]
]:
    """Wire a real ``MeltemModbusClient`` + ``MeltemDataUpdateCoordinator`` and guarantee teardown."""

    conn = link if link is not None else MockModbusConnection()
    client = MeltemModbusClient(
        conn.for_unit,
        port=port,
        max_requests_per_second=client_max_requests_per_second,
        on_request=on_request,
    )
    entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
    entry.add_to_hass(hass)
    coordinator = MeltemDataUpdateCoordinator(
        hass,
        config_entry=entry,
        client=client,
        rooms=list(rooms) or [ROOM_1],
        max_requests_per_second=max_requests_per_second,
        cumulative_diagnostics=cumulative_diagnostics,
    )
    try:
        yield coordinator, client, conn, entry
    finally:
        await coordinator.async_shutdown()
        client.shutdown()


def start_backoff(coordinator: MeltemDataUpdateCoordinator) -> None:
    for _ in range(TRANSPORT_BACKOFF_AFTER_FAILURES):
        record_transport_failure(coordinator)


def set_jobs_due(coordinator: MeltemDataUpdateCoordinator, next_due: float) -> None:
    for job in coordinator.poll_jobs:
        job.next_due = next_due


def due_job(group_key: str, room_key: str = "unit_1") -> PollJob:
    group = next(group for group in JOB_GROUPS if group.key == group_key)
    return PollJob(group.key, room_key, group.refresh_plan, group.interval_seconds, 0.0)


def read_ok(at: datetime) -> ReadHealth:
    return ReadHealth(last_attempt=at, last_successful_read=at)


def with_health(state: RoomState, group_keys: Iterable[str], health: ReadHealth) -> RoomState:
    for group_key in group_keys:
        state = state.with_read_health(group_key, health)
    return state


def write_status(coordinator: MeltemDataUpdateCoordinator, write_key: str) -> str:
    writes = coordinator.data_health_attributes("unit_1")["writes"]
    assert isinstance(writes, dict)
    confirmation = writes[write_key]
    assert isinstance(confirmation, dict)
    status = confirmation.get("status")
    assert isinstance(status, str)
    return status
