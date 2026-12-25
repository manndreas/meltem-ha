"""Test doubles shared by the platform tests."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import replace
from typing import Any, cast
from unittest.mock import AsyncMock, MagicMock, create_autospec

import pytest
from homeassistant.config_entries import ConfigEntry, ConfigSubentry
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
from modbus_connection.mock import MockModbusUnit
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import CONF_PORT, CONF_ROOMS, DOMAIN
from custom_components.meltem_ventilation.coordinator import (
    MeltemDataUpdateCoordinator,
    _JobRunResult,
)
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemModbusError,
    normalize_control_setting,
    normalize_external_input_setting,
)
from custom_components.meltem_ventilation.models import (
    GatewayRfStatistics,
    ReadHealth,
    ReadJobOutcome,
    RefreshPlan,
    RoomConfig,
    RoomRead,
    RoomState,
    UnitProbeResult,
)
from custom_components.meltem_ventilation.overlay import OptimisticOverlay
from custom_components.meltem_ventilation.polling import PollJob
from custom_components.meltem_ventilation.units import unit_subentry_data

TEST_ENTRY_ID = "test-entry-id"
TEST_GATEWAY_MAC = "02:00:00:00:00:01"
TEST_PORT = "/dev/ttyACM0"
TEST_STABLE_PORT = "/dev/serial/by-id/test"
TEST_UNIT_1 = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
TEST_ROOM_2 = RoomConfig(key="unit_2", name="Unit 2", profile="ii_fc", slave=3)


def unit_subentries(entry: ConfigEntry) -> list[ConfigSubentry]:
    """Return an entry's unit subentries ordered by Modbus slave ID."""

    return sorted(entry.subentries.values(), key=lambda subentry: subentry.data["slave"])


def read_events(unit: MockModbusUnit, *, register_type: str | None = None) -> list[tuple[int, int]]:
    """Return ``(address, count)`` pairs recorded on a mock Modbus unit."""

    return [
        (event.address, event.count)
        for event in unit.read_events
        if register_type is None or event.register_type == register_type
    ]


_DEFAULT_CLIENT_PATCHES: dict[str, Any] = {
    "async_validate_gateway": None,
    "async_read_gateway_uptime": 123,
    "async_read_gateway_mac": TEST_GATEWAY_MAC,
    "async_read_gateway_utc_clock": 1792580112,
    "async_read_gateway_node_count": 6,
    "async_read_gateway_rf_statistics": GatewayRfStatistics(75, 147, 0.260866672, 0.035489265),
    "async_read_room_app_setup_code": "R000001",
    "async_read_external_input_setting": 60,
    "read_room": RoomRead(RoomState(), ReadJobOutcome()),
}


def patch_meltem_client(
    monkeypatch: pytest.MonkeyPatch,
    *,
    resolve_port: bool = False,
    **overrides: Any,
) -> None:
    """Stub ``MeltemModbusClient`` methods and ``async_refresh`` for full HA entry setup."""

    values = {**_DEFAULT_CLIENT_PATCHES, **overrides}
    for name, value in values.items():
        mock = value if isinstance(value, AsyncMock) else AsyncMock(return_value=value)
        monkeypatch.setattr(f"custom_components.meltem_ventilation.MeltemModbusClient.{name}", mock)
    monkeypatch.setattr(
        "custom_components.meltem_ventilation.coordinator."
        "MeltemDataUpdateCoordinator.async_refresh",
        AsyncMock(),
    )
    if resolve_port:
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.flow_helpers.resolve_preferred_port_path",
            lambda port: port,
        )


async def setup_meltem_entry(
    hass: HomeAssistant,
    rooms: Iterable[dict[str, Any]],
    *,
    port: str = TEST_PORT,
    title: str = "Meltem",
    entry_id: str | None = None,
    unique_id: str | None = None,
    legacy: bool = False,
    subentry_ids: Mapping[int, str] | None = None,
) -> MockConfigEntry:
    """Add and set up a ``MockConfigEntry`` with the given unit definitions."""

    room_list = list(rooms)
    kwargs: dict[str, Any] = {"domain": DOMAIN, "title": title, "source": "user"}
    if entry_id is not None:
        kwargs["entry_id"] = entry_id
    if unique_id is not None:
        kwargs["unique_id"] = unique_id
    if legacy:
        entry = MockConfigEntry(data={CONF_PORT: port, CONF_ROOMS: room_list}, version=1, **kwargs)
    else:
        subentries = []
        for room in room_list:
            subentry: dict[str, Any] = dict(unit_subentry_data(room))
            if subentry_ids and room["slave"] in subentry_ids:
                subentry["subentry_id"] = subentry_ids[room["slave"]]
            subentries.append(subentry)
        entry = MockConfigEntry(
            data={CONF_PORT: port},
            subentries_data=subentries,
            version=2,
            **kwargs,
        )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


def make_read_result(
    state: RoomState,
    ok: Iterable[str] = (),
    *,
    failed: Mapping[str, str] | None = None,
    answered: bool = True,
    value_groups: Iterable[str] | None = None,
) -> RoomRead:
    """Return a room read whose ``ok`` groups the unit answered and ``failed`` groups did not."""

    ok_groups = frozenset(ok)
    errors = dict(failed or {})
    recorded = ok_groups | frozenset(errors)
    return RoomRead(
        state,
        ReadJobOutcome(
            attempted_groups=recorded,
            recorded_groups=recorded,
            errors=errors,
            answered=answered and bool(recorded),
            unit_success_groups=ok_groups,
            value_groups=ok_groups if value_groups is None else frozenset(value_groups),
        ),
    )


def with_fresh_read_groups(
    state: RoomState,
    *group_keys: str,
    monotonic: float | None = None,
) -> RoomState:
    """Stamp ``group_keys`` on ``state`` as freshly read at ``utcnow()``."""

    read_at = dt_util.utcnow()
    health = ReadHealth(
        last_attempt=read_at,
        last_successful_read=read_at,
        last_success_monotonic=monotonic,
    )
    return state.with_read_health_updates(dict.fromkeys(group_keys, health))


class FakeCoordinatorClient:
    """Shared in-memory ``CoordinatorClient`` test double."""

    def __init__(
        self,
        *,
        fresh_read_groups: tuple[str, ...] | None = None,
        next_balanced_target_readback: int | None = 0,
        allow_writes: bool = True,
        allow_optional_reads: bool = False,
    ) -> None:
        self._allow_writes = allow_writes
        self._allow_optional_reads = allow_optional_reads
        self.disconnect_calls = 0
        self.discover_calls: list[tuple[int, int]] = []
        self.probe_calls: list[int] = []
        self.read_calls: list[tuple[str, RefreshPlan]] = []
        self.write_level_calls: list[tuple[str, int]] = []
        self.write_unbalanced_calls: list[tuple[str, int, int]] = []
        self.write_operating_mode_calls: list[tuple[str, str]] = []
        self.write_preset_mode_calls: list[tuple[str, str]] = []
        self.clear_intensive_calls: list[str] = []
        self.write_control_setting_calls: list[tuple[str, str, int]] = []
        self.silent_seconds_by_slave: dict[int, float] = {}
        self.next_read_state = RoomState(target_level=42)
        self.fresh_read_groups = fresh_read_groups
        self.target_read_calls: list[str] = []
        self.next_balanced_target_readback = next_balanced_target_readback
        self.target_read_error: MeltemModbusError | None = None
        self.fail_rooms: set[str] = set()
        self.max_requests_per_second: float | None = None
        self.uptime_calls = 0
        self.uptime_error: MeltemModbusError | None = None
        self.gateway_mac_calls = 0
        self.utc_clock_calls = 0
        self.utc_clock_error: MeltemModbusError | None = None
        self.node_count_calls = 0
        self.node_count = 6
        self.node_count_error: MeltemModbusError | None = None
        self.rf_statistics_calls = 0
        self.rf_statistics_error: MeltemModbusError | None = None
        self.external_input_calls: list[tuple[str, str]] = []
        self.external_input_error: MeltemModbusError | None = None
        self.external_input_values: dict[tuple[str, str], int] = {}
        self.write_external_input_calls: list[tuple[str, str, int]] = []

    async def async_disconnect_gateway(self) -> None:
        if not self._allow_writes:
            raise AssertionError("Gateway disconnection is not expected in polling tests")
        self.disconnect_calls += 1

    async def discover_gateway_units(
        self, start: int, end: int, *, strict: bool = False
    ) -> list[int]:
        if not self._allow_writes:
            raise AssertionError("Gateway discovery is not expected in coordinator polling tests")
        self.discover_calls.append((start, end))
        return [2, 3, 4]

    async def async_read_gateway_uptime(self) -> int:
        if not self._allow_optional_reads:
            raise AssertionError("Optional gateway uptime is disabled in these tests")
        self.uptime_calls += 1
        if self.uptime_error is not None:
            raise self.uptime_error
        return 123

    async def async_read_gateway_mac(self) -> str:
        if not self._allow_optional_reads:
            raise AssertionError("Gateway MAC reads are not expected in these tests")
        self.gateway_mac_calls += 1
        return TEST_GATEWAY_MAC

    async def async_read_gateway_utc_clock(self) -> int:
        if not self._allow_optional_reads:
            raise AssertionError("Optional gateway UTC clock is disabled in these tests")
        self.utc_clock_calls += 1
        if self.utc_clock_error is not None:
            raise self.utc_clock_error
        return 1792580112

    async def async_read_gateway_node_count(self) -> int:
        if not self._allow_optional_reads:
            raise AssertionError("Optional gateway node count is disabled in these tests")
        self.node_count_calls += 1
        if self.node_count_error is not None:
            raise self.node_count_error
        return self.node_count

    async def async_read_gateway_rf_statistics(self) -> GatewayRfStatistics:
        if not self._allow_optional_reads:
            raise AssertionError("Optional gateway RF statistics are disabled in these tests")
        self.rf_statistics_calls += 1
        if self.rf_statistics_error is not None:
            raise self.rf_statistics_error
        return GatewayRfStatistics(75, 147, 0.260866672, 0.035489265)

    async def async_read_room_app_setup_code(self, room: RoomConfig) -> str | None:
        raise AssertionError("Optional app setup code reads are disabled in these tests")

    async def async_read_external_input_setting(self, room: RoomConfig, key: str) -> int:
        if not self._allow_optional_reads:
            raise AssertionError("External input diagnostics are disabled in these tests")
        self.external_input_calls.append((room.key, key))
        if self.external_input_error is not None:
            raise self.external_input_error
        return self.external_input_values.get((room.key, key), 60)

    async def async_write_external_input_setting(
        self, room: RoomConfig, key: str, value: int
    ) -> int:
        if not self._allow_writes:
            raise AssertionError("Writes are not expected in coordinator polling tests")
        self.write_external_input_calls.append((room.key, key, value))
        stepped = normalize_external_input_setting(key, value)
        self.external_input_values[(room.key, key)] = stepped
        return stepped

    async def probe_slave_details(self, slave: int) -> UnitProbeResult:
        if not self._allow_writes:
            raise AssertionError("Gateway probing is not expected in coordinator polling tests")
        self.probe_calls.append(slave)
        return UnitProbeResult("plain", f"ID {slave}", product_id=slave)

    async def read_room(
        self,
        room: RoomConfig,
        previous_state: RoomState,
        refresh_plan: RefreshPlan,
    ) -> RoomRead:
        self.read_calls.append((room.key, refresh_plan))
        if room.key == "broken":
            raise MeltemModbusError("boom")
        if room.key in self.fail_rooms:
            raise MeltemModbusError(f"boom: {room.key}")
        groups = (
            refresh_plan.read_groups()
            if self.fresh_read_groups is None
            else tuple(g for g in self.fresh_read_groups if g in refresh_plan.read_groups())
        )
        return make_read_result(
            with_fresh_read_groups(self.next_read_state, *groups),
            refresh_plan.read_groups(),
        )

    async def read_balanced_target_readback(self, room: RoomConfig) -> int | None:
        self.target_read_calls.append(room.key)
        if self.target_read_error is not None:
            raise self.target_read_error
        return self.next_balanced_target_readback

    def seconds_since_successful_read(self, slave: int) -> float | None:
        return self.silent_seconds_by_slave.get(slave)

    def read_quarantined(self, slave: int) -> bool:
        return False

    async def write_level(self, room: RoomConfig, level: int) -> None:
        if not self._allow_writes:
            raise AssertionError("Writes are not expected in coordinator polling tests")
        self.write_level_calls.append((room.key, level))

    async def write_unbalanced_levels(
        self, room: RoomConfig, supply_level: int, extract_level: int
    ) -> None:
        if not self._allow_writes:
            raise AssertionError("Writes are not expected in coordinator polling tests")
        self.write_unbalanced_calls.append((room.key, supply_level, extract_level))

    async def write_operating_mode(
        self,
        room: RoomConfig,
        operation_mode: str,
        balanced_level: int,
        extract_level: int,
    ) -> None:
        if not self._allow_writes:
            raise AssertionError("Writes are not expected in coordinator polling tests")
        self.write_operating_mode_calls.append((room.key, operation_mode))

    async def write_preset_mode(self, room: RoomConfig, preset_mode: str) -> None:
        if not self._allow_writes:
            raise AssertionError("Writes are not expected in coordinator polling tests")
        self.write_preset_mode_calls.append((room.key, preset_mode))

    async def clear_intensive(self, room: RoomConfig) -> None:
        if not self._allow_writes:
            raise AssertionError("Writes are not expected in coordinator polling tests")
        self.clear_intensive_calls.append(room.key)

    async def write_control_setting(self, room: RoomConfig, setting_key: str, value: int) -> int:
        if not self._allow_writes:
            raise AssertionError("Writes are not expected in coordinator polling tests")
        self.write_control_setting_calls.append((room.key, setting_key, value))
        return normalize_control_setting(setting_key, value)

    def update_request_rate(self, max_requests_per_second: float) -> None:
        self.max_requests_per_second = max_requests_per_second

    def transport_diagnostics(self) -> dict[str, float | int | None]:
        if not self._allow_writes:
            raise AssertionError(
                "Transport diagnostics are not expected in coordinator polling tests"
            )
        return {}

    def shutdown(self) -> None:
        pass


def mock_coordinator(
    *,
    data: dict[str, RoomState] | None = None,
    available: bool = True,
    read_group_available: bool = True,
    read_group_fresh: bool = True,
) -> MagicMock:
    """Return a coordinator double that only offers the real coordinator's interface.

    Methods keep their real signatures, and a misspelled or removed member
    fails the test instead of returning another mock. Attributes the real
    coordinator only sets in ``__init__``, such as ``rooms`` or ``client``,
    have to be set by the test.
    """

    coordinator = create_autospec(MeltemDataUpdateCoordinator, instance=True)
    coordinator.entry_id = TEST_ENTRY_ID
    coordinator.hass = None
    coordinator.config_entry = None
    coordinator.data = {} if data is None else dict(data)
    type(coordinator).safe_data = property(
        lambda self: self.data if isinstance(self.data, dict) else {},
        lambda self, value: setattr(self, "data", value),
    )
    coordinator.last_update_success = True
    coordinator.room_available.return_value = available
    coordinator.read_group_for_entity.side_effect = (
        MeltemDataUpdateCoordinator.read_group_for_entity
    )
    coordinator.read_group_available.return_value = read_group_available
    coordinator.read_group_fresh.return_value = read_group_fresh
    coordinator.optimistic_intensive.return_value = None
    coordinator.optimistic_preset_mode.return_value = None
    coordinator.async_add_listener = MagicMock(return_value=lambda: None)
    coordinator.airflow_linked.return_value = False
    coordinator.unit_display_name.side_effect = lambda room: room.name
    return cast(MagicMock, coordinator)


# The scheduler tests drive single steps of a real coordinator. These helpers
# are the only place that reaches into its internals for that, so a change to
# them breaks one helper instead of every test.


def skip_startup(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Treat the first pass over all read groups as done."""

    coordinator._scheduler.startup_jobs = []


def allow_next_read(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Let the next read start now, regardless of the request-rate cap."""

    coordinator._scheduler.last_read_started = None


async def run_tick(coordinator: MeltemDataUpdateCoordinator) -> dict[str, RoomState]:
    """Run one poll tick and return its data; failures raise like in Home Assistant."""

    return await coordinator._async_update_data()


async def run_job(
    coordinator: MeltemDataUpdateCoordinator,
    states: dict[str, RoomState],
    job: PollJob,
) -> dict[str, RoomState]:
    """Run one read job on ``states`` and return the merged state map."""

    return (await coordinator._async_execute_job(states, job)).states


async def execute_job(
    coordinator: MeltemDataUpdateCoordinator,
    states: dict[str, RoomState],
    job: PollJob,
) -> _JobRunResult:
    """Run one read job on ``states`` and return its full execution result."""

    return await coordinator._async_execute_job(states, job)


def confirm_pending_writes(
    coordinator: MeltemDataUpdateCoordinator,
    states: Mapping[str, RoomState],
) -> None:
    """Run pending-write confirmation against ``states``."""

    coordinator._confirm_pending_writes(states)


def record_transport_failure(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Record one gateway transport failure on the scheduler."""

    coordinator._on_transport_failure()


def record_transport_success(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Record one gateway transport success on the scheduler."""

    coordinator._on_transport_success()


def _set_optimistic_overlay[T](
    overlay: OptimisticOverlay[T, Any],
    room_key: str,
    value: T,
    *,
    expired: bool = False,
) -> None:
    overlay.set(room_key, value)
    if expired:
        overlay._entries[room_key] = replace(overlay._entries[room_key], expires_at=0.0)


def set_optimistic_levels(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    levels: tuple[int, int],
    *,
    expired: bool = False,
) -> None:
    """Seed (or expire) a pending airflow level overlay for ``room_key``."""

    _set_optimistic_overlay(coordinator._writes.levels_overlay, room_key, levels, expired=expired)


def clear_optimistic_levels(coordinator: MeltemDataUpdateCoordinator, room_key: str) -> None:
    """Clear any pending airflow level overlay for ``room_key``."""

    coordinator._writes.levels_overlay.clear(room_key)


def has_optimistic_levels(coordinator: MeltemDataUpdateCoordinator, room_key: str) -> bool:
    """Return whether ``room_key`` still holds a pending airflow level overlay."""

    return room_key in coordinator._writes.levels_overlay


def set_optimistic_preset(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    preset: str,
    *,
    expired: bool = False,
) -> None:
    """Seed (or expire) a pending preset overlay for ``room_key``."""

    _set_optimistic_overlay(coordinator._writes.presets_overlay, room_key, preset, expired=expired)


def set_optimistic_intensive(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    active: bool,
    *,
    expired: bool = False,
) -> None:
    """Seed (or expire) a pending intensive-mode overlay for ``room_key``."""

    _set_optimistic_overlay(
        coordinator._writes.intensive_overlay, room_key, active, expired=expired
    )


async def refresh_room_after_write(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
) -> None:
    """Trigger a post-write room refresh."""

    await coordinator._async_refresh_room_after_write(room)


def has_startup_jobs(coordinator: MeltemDataUpdateCoordinator) -> bool:
    """Return whether startup read jobs remain queued."""

    return bool(coordinator._scheduler.startup_jobs)


def startup_job_count(coordinator: MeltemDataUpdateCoordinator) -> int:
    """Return the number of queued startup read jobs."""

    startup_jobs = coordinator._scheduler.startup_jobs
    assert startup_jobs is not None
    return len(startup_jobs)


def transport_failure_count(coordinator: MeltemDataUpdateCoordinator) -> int:
    """Return the scheduler's consecutive transport failure count."""

    return coordinator._scheduler.consecutive_transport_failures
