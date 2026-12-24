"""Test doubles shared by the platform tests."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from typing import cast
from unittest.mock import MagicMock, create_autospec

from homeassistant.util import dt as dt_util

from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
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
from custom_components.meltem_ventilation.polling import PollJob

TEST_ENTRY_ID = "test-entry-id"
TEST_GATEWAY_MAC = "02:00:00:00:00:01"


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
    for group_key in group_keys:
        state = state.with_read_health(
            group_key,
            ReadHealth(
                last_attempt=read_at,
                last_successful_read=read_at,
                last_success_monotonic=monotonic,
            ),
        )
    return state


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
        self.discover_strict_calls: list[tuple[int, int, bool]] = []
        self.probe_calls: list[int] = []
        self.read_calls: list[tuple[str, RefreshPlan]] = []
        self.write_level_calls: list[tuple[str, int]] = []
        self.write_unbalanced_calls: list[tuple[str, int, int]] = []
        self.write_operating_mode_calls: list[tuple[str, str]] = []
        self.write_operating_mode_details: list[tuple[str, str, int, int]] = []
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
        self.last_request_rate: float | None = None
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
        self.discover_strict_calls.append((start, end, strict))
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
        self.write_operating_mode_details.append(
            (room.key, operation_mode, balanced_level, extract_level)
        )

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
        self.last_request_rate = max_requests_per_second

    def transport_diagnostics(self) -> dict[str, float | int | None]:
        if not self._allow_writes:
            raise AssertionError(
                "Transport diagnostics are not expected in coordinator polling tests"
            )
        return {}

    def shutdown(self) -> None:
        pass


def mock_coordinator() -> MagicMock:
    """Return a coordinator double that only offers the real coordinator's interface.

    Methods keep their real signatures, and a misspelled or removed member
    fails the test instead of returning another mock. Attributes the real
    coordinator only sets in ``__init__``, such as ``rooms`` or ``client``,
    have to be set by the test.
    """

    coordinator = create_autospec(MeltemDataUpdateCoordinator, instance=True)
    coordinator.entry_id = TEST_ENTRY_ID
    coordinator.hass = None
    coordinator.last_update_success = True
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
