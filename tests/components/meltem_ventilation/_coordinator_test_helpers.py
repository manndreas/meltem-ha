"""Shared test helpers for coordinator test modules."""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable, Iterable, Sequence
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Final, Never
from unittest.mock import AsyncMock

from homeassistant.core import HomeAssistant
from modbus_connection.mock import MockModbusConnection
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import DOMAIN
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.device.transport import RequestOutcome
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
    JobGroup,
    PollJob,
)
from custom_components.meltem_ventilation.write_confirmation import CONTROL_SETTING_WRITE_PREFIX

from .common import (
    TEST_ROOM_2,
    TEST_UNIT_1,
    FakeCoordinatorClient,
    record_transport_failure,
)

SLEEP_PATCH: Final = "custom_components.meltem_ventilation.coordinator.async_sleep"
ROOM_1: Final = TEST_UNIT_1
ROOM_2: Final = TEST_ROOM_2
UNIT_F: Final = RoomConfig(key="unit_1", name="Unit 1", profile="ii_f", slave=2)
HUMIDITY_START_WRITE: Final = f"{CONTROL_SETTING_WRITE_PREFIX}humidity_starting_point"

_JOB_GROUPS_BY_KEY: Final[dict[str, JobGroup]] = {group.key: group for group in JOB_GROUPS}


def _add_config_entry(hass: HomeAssistant) -> MockConfigEntry:
    """Create and register a minimal Meltem config entry on ``hass``."""

    entry = MockConfigEntry(domain=DOMAIN, title="Meltem", version=1, source="user")
    entry.add_to_hass(hass)
    return entry


def failing(message: str = "boom") -> AsyncMock:
    """Return an ``AsyncMock`` that raises a fresh ``MeltemModbusError`` on each call."""

    def _raise(*_args: object, **_kwargs: object) -> Never:
        raise MeltemModbusError(message)

    return AsyncMock(side_effect=_raise)


def build_coordinator(
    hass: HomeAssistant,
    *rooms: RoomConfig,
    max_requests_per_second: float = 2.0,
    allow_writes: bool = True,
    allow_optional_reads: bool = False,
    fresh_read_groups: tuple[str, ...] | None = None,
    next_balanced_target_readback: int | None = 0,
    rooms_list: Sequence[RoomConfig] | None = None,
) -> tuple[MeltemDataUpdateCoordinator, FakeCoordinatorClient]:
    """Create a coordinator with a fake in-memory client."""

    if rooms and rooms_list is not None:
        raise ValueError("Pass either positional rooms or rooms_list, not both")
    entry = _add_config_entry(hass)
    client = FakeCoordinatorClient(
        fresh_read_groups=fresh_read_groups,
        next_balanced_target_readback=next_balanced_target_readback,
        allow_writes=allow_writes,
        allow_optional_reads=allow_optional_reads,
    )
    resolved_rooms = list(rooms_list) if rooms_list is not None else (list(rooms) or [ROOM_1])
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
    fresh_read_groups: tuple[str, ...] | None = (),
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
    on_request: Callable[[RequestOutcome], None] | None = None,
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
    coordinator: MeltemDataUpdateCoordinator | None = None
    try:
        entry = _add_config_entry(hass)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=client,
            rooms=list(rooms) or [ROOM_1],
            max_requests_per_second=max_requests_per_second,
            cumulative_diagnostics=cumulative_diagnostics,
        )
        yield coordinator, client, conn, entry
    finally:
        try:
            if coordinator is not None:
                await coordinator.async_shutdown()
        finally:
            client.shutdown()


def start_backoff(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Record enough transport failures to enter gateway polling backoff."""

    for _ in range(TRANSPORT_BACKOFF_AFTER_FAILURES):
        record_transport_failure(coordinator)


def set_jobs_due(coordinator: MeltemDataUpdateCoordinator, next_due: float) -> None:
    """Set ``next_due`` on every scheduled poll job."""

    for job in coordinator.poll_jobs:
        job.next_due = next_due


def due_job(group_key: str, room_key: str = "unit_1") -> PollJob:
    """Build an immediately due ``PollJob`` for one registered job group."""

    group = _JOB_GROUPS_BY_KEY[group_key]
    return PollJob(group.key, room_key, group.refresh_plan, group.interval_seconds, 0.0)


def read_ok(at: datetime) -> ReadHealth:
    """Return a healthy ``ReadHealth`` stamped at ``at``."""

    return ReadHealth(last_attempt=at, last_successful_read=at)


def with_health(state: RoomState, group_keys: Iterable[str], health: ReadHealth) -> RoomState:
    """Return a copy of ``state`` with ``health`` recorded for every group in ``group_keys``."""

    return state.with_read_health_updates(dict.fromkeys(group_keys, health))


def write_status(
    coordinator: MeltemDataUpdateCoordinator, write_key: str, room_key: str = "unit_1"
) -> str:
    """Return the recorded write confirmation status for ``write_key`` on ``room_key``."""

    writes = coordinator.data_health_attributes(room_key)["writes"]
    confirmation = writes[write_key]
    assert isinstance(confirmation, dict)
    status = confirmation.get("status")
    assert isinstance(status, str)
    return status
