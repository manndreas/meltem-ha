"""Shared test doubles, setup helpers, and coordinator step drivers."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace
from types import MappingProxyType
from typing import TYPE_CHECKING, Any, Final, Literal, cast
from unittest.mock import AsyncMock, MagicMock, NonCallableMock, create_autospec

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
from modbus_connection.mock import MockModbusUnit
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    CONF_PORT,
    CONF_ROOMS,
    CONF_SLAVE,
    DOMAIN,
    PRODUCT_ID_GATEWAY_BRDG,
    PRODUCT_ID_M_WRG_II,
)
from custom_components.meltem_ventilation.coordinator import (
    MeltemDataUpdateCoordinator,
    _JobRunResult,
)
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    normalize_control_setting,
    normalize_external_input_setting,
)
from custom_components.meltem_ventilation.models import (
    EMPTY_ROOM_STATE,
    CoordinatorClient,
    DeviceSettingValue,
    GatewayClockStatus,
    GatewayIdentityInfo,
    GatewayRfStatistics,
    ReadHealth,
    ReadJobOutcome,
    RefreshPlan,
    RoomConfig,
    RoomRead,
    RoomState,
    ScheduleSwitchPoint,
    UnitProbeResult,
)
from custom_components.meltem_ventilation.overlay import OptimisticOverlay
from custom_components.meltem_ventilation.polling import AIRFLOW_REFRESH_PLAN, PollJob
from custom_components.meltem_ventilation.units import (
    unit_subentries as unit_subentries,
)
from custom_components.meltem_ventilation.units import (
    unit_subentry_data,
)

TEST_ENTRY_ID: Final = "test-entry-id"
TEST_GATEWAY_MAC: Final = "02:00:00:00:00:01"
TEST_PORT: Final = "/dev/ttyACM0"
TEST_STABLE_PORT: Final = "/dev/serial/by-id/test"
TEST_UNIT_1: Final = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
TEST_ROOM_2: Final = RoomConfig(key="unit_2", name="Unit 2", profile="ii_fc", slave=3)

_DEFAULT_GATEWAY_UPTIME: Final = 123
_DEFAULT_GATEWAY_UTC_CLOCK: Final = 1792580112
_DEFAULT_GATEWAY_NODE_COUNT: Final = 6
_DEFAULT_GATEWAY_RF_STATISTICS: Final = GatewayRfStatistics(75, 147, 0.260866672, 0.035489265)
_DEFAULT_GATEWAY_IDENTITY: Final = GatewayIdentityInfo(
    product_id=PRODUCT_ID_GATEWAY_BRDG,
    software_version=65332,
    oem_number=107,
    software_build_date="2023-10-18",
    product_name="BRDG-02EM23",
)
_DEFAULT_GATEWAY_CLOCK_STATUS: Final = GatewayClockStatus(
    utc_timestamp=_DEFAULT_GATEWAY_UTC_CLOCK,
    local_timestamp=_DEFAULT_GATEWAY_UTC_CLOCK + 3600,
    uptime_seconds=_DEFAULT_GATEWAY_UPTIME,
    dst_type=4,
    tz_offset_minutes=60,
)
_DEFAULT_EXTERNAL_INPUT_SETTING: Final = 60


def _noop() -> None:
    """No-op callback for mocked listener unsubscribes and cancelled overlay timers."""


@dataclass(slots=True)
class MonotonicClock:
    """Controllable monotonic clock for deterministic backoff, store, and timing tests."""

    now: float = 100.0

    def monotonic(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def install_monotonic_clock(
    monkeypatch: pytest.MonkeyPatch,
    *,
    start: float = 100.0,
    advance_sleeps: bool = False,
    modules: Iterable[str] = ("device.transport", "modbus_client", "read_health"),
) -> MonotonicClock:
    """Stub ``time.monotonic`` across selected modules, optionally advancing on transport sleeps."""

    clock = MonotonicClock(start)
    for module in modules:
        monkeypatch.setattr(f"custom_components.meltem_ventilation.{module}.time", clock)
    if advance_sleeps:

        async def _advance(seconds: float) -> None:
            clock.advance(seconds)

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", _advance
        )
    return clock


def read_events(unit: MockModbusUnit, *, register_type: str | None = None) -> list[tuple[int, int]]:
    """Return ``(address, count)`` pairs recorded on a mock Modbus unit."""

    return [
        (event.address, event.count)
        for event in unit.read_events
        if register_type is None or event.register_type == register_type
    ]


_DEFAULT_CLIENT_PATCHES: Final[Mapping[str, object]] = MappingProxyType(
    {
        "async_validate_gateway": None,
        "async_read_gateway_uptime": _DEFAULT_GATEWAY_UPTIME,
        "async_read_gateway_mac": TEST_GATEWAY_MAC,
        "async_read_gateway_utc_clock": _DEFAULT_GATEWAY_UTC_CLOCK,
        "async_read_gateway_node_count": _DEFAULT_GATEWAY_NODE_COUNT,
        "async_read_gateway_rf_statistics": _DEFAULT_GATEWAY_RF_STATISTICS,
        "async_read_gateway_identity": _DEFAULT_GATEWAY_IDENTITY,
        "async_read_gateway_clock_status": _DEFAULT_GATEWAY_CLOCK_STATUS,
        "async_read_room_app_setup_code": "R000001",
        "async_read_external_input_setting": _DEFAULT_EXTERNAL_INPUT_SETTING,
        "async_read_unit_software_build_date": "2022-12-07",
        "async_read_diagnostic_tag": 8,
        "read_room": RoomRead(EMPTY_ROOM_STATE, ReadJobOutcome()),
    }
)


def patch_meltem_client(
    monkeypatch: pytest.MonkeyPatch,
    *,
    resolve_port: bool = False,
    **overrides: Any,
) -> None:
    """Stub ``MeltemModbusClient`` methods and ``async_refresh`` for full HA entry setup."""

    values = {**_DEFAULT_CLIENT_PATCHES, **overrides}
    for name, value in values.items():
        mock = value if isinstance(value, NonCallableMock) else AsyncMock(return_value=value)
        monkeypatch.setattr(MeltemModbusClient, name, mock)
    monkeypatch.setattr(MeltemDataUpdateCoordinator, "async_refresh", AsyncMock())
    if resolve_port:
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.flow_helpers.resolve_preferred_port_path",
            lambda port: port,
        )


async def setup_meltem_entry(
    hass: HomeAssistant,
    rooms: Iterable[Mapping[str, Any]],
    *,
    port: str = TEST_PORT,
    title: str = "Meltem",
    entry_id: str | None = None,
    unique_id: str | None = None,
    legacy: bool = False,
    subentry_ids: Mapping[int, str] | None = None,
) -> MockConfigEntry:
    """Add and set up a ``MockConfigEntry`` with the given unit definitions."""

    room_list = [dict(room) for room in rooms]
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
            if subentry_ids and room[CONF_SLAVE] in subentry_ids:
                subentry["subentry_id"] = subentry_ids[room[CONF_SLAVE]]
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

    if not group_keys:
        return state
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
        self.clear_intensive_flags: list[bool] = []
        self.clear_stale_scheduler_flags: list[bool] = []
        self.write_preset_mode_calls: list[tuple[str, str]] = []
        self.clear_intensive_calls: list[str] = []
        self.clear_intensive_base_states: list[RoomState | None] = []
        self.write_time_program_calls: list[tuple[str, bool, bool]] = []
        self.write_control_setting_calls: list[tuple[str, str, int]] = []
        self.device_setting_read_calls: list[tuple[str, int]] = []
        self.device_setting_write_calls: list[tuple[str, int, DeviceSettingValue]] = []
        self.device_setting_values: dict[tuple[str, int], DeviceSettingValue] = {}
        self.staged_tag_ids: dict[int, int] = {}
        self.schedule_slots: dict[str, list[ScheduleSwitchPoint]] = {}
        self.schedule_slot_read_calls: list[tuple[str, int]] = []
        self.schedule_add_calls: list[tuple[str, ScheduleSwitchPoint]] = []
        self.schedule_edit_calls: list[
            tuple[str, int, ScheduleSwitchPoint, tuple[int, int, int] | None]
        ] = []
        self.schedule_delete_calls: list[tuple[str, int, tuple[int, int, int] | None]] = []
        self.schedule_clear_calls: list[str] = []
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
        self.node_count = _DEFAULT_GATEWAY_NODE_COUNT
        self.node_count_error: MeltemModbusError | None = None
        self.rf_statistics_calls = 0
        self.rf_statistics_error: MeltemModbusError | None = None
        self.external_input_calls: list[tuple[str, str]] = []
        self.external_input_error: MeltemModbusError | None = None
        self.external_input_values: dict[tuple[str, str], int] = {}
        self.write_external_input_calls: list[tuple[str, str, int]] = []
        self.transport_diagnostics_data: dict[str, float | int | None] = {}
        self.gateway_identity: GatewayIdentityInfo = _DEFAULT_GATEWAY_IDENTITY
        self.gateway_clock_status: GatewayClockStatus = _DEFAULT_GATEWAY_CLOCK_STATUS
        self.gateway_time_settings_writes: list[tuple[int, int]] = []
        self.soft_reboot_calls = 0
        self.soft_reboot_error: MeltemModbusError | None = None
        self.abort_binding_calls = 0
        self.binding_product_id_writes: list[int] = []
        self.binding_serial_writes: list[int] = []
        self.create_node_calls: list[int] = []
        self.start_binding_calls: list[tuple[int, Literal["p2p", "broadcast"]]] = []
        self.remove_node_calls: list[int] = []
        self.binding_status_code = 2
        self.unit_received_product_ids: dict[int, int | None] = {}
        self.unit_software_versions: dict[int, int | None] = {}
        self.unit_software_build_dates: dict[int, str | None] = {}
        self.unit_app_setup_codes: dict[int, str | None] = {}
        self.diagnostic_tag_reads: list[tuple[str, int]] = []
        self.diagnostic_tag_values: dict[tuple[str, int], int] = {}
        self.unit_build_date_reads: list[int] = []
        self.cleared_slaves: list[int] = []
        self.clear_after_reboot_calls = 0

    def _require_writes(
        self, message: str = "Writes are not expected in coordinator polling tests"
    ) -> None:
        if not self._allow_writes:
            raise AssertionError(message)

    def _require_optional_reads(self, message: str) -> None:
        if not self._allow_optional_reads:
            raise AssertionError(message)

    async def async_disconnect_gateway(self) -> None:
        self._require_writes("Gateway disconnection is not expected in polling tests")
        self.disconnect_calls += 1

    async def discover_gateway_units(
        self, start: int, end: int, *, strict: bool = False
    ) -> list[int]:
        self._require_writes("Gateway discovery is not expected in coordinator polling tests")
        self.discover_calls.append((start, end))
        return [2, 3, 4]

    async def async_read_gateway_uptime(self) -> int:
        self._require_optional_reads("Optional gateway uptime is disabled in these tests")
        self.uptime_calls += 1
        if self.uptime_error is not None:
            raise self.uptime_error
        return _DEFAULT_GATEWAY_UPTIME

    async def async_read_gateway_mac(self) -> str:
        self._require_optional_reads("Gateway MAC reads are not expected in these tests")
        self.gateway_mac_calls += 1
        return TEST_GATEWAY_MAC

    async def async_read_gateway_utc_clock(self) -> int:
        self._require_optional_reads("Optional gateway UTC clock is disabled in these tests")
        self.utc_clock_calls += 1
        if self.utc_clock_error is not None:
            raise self.utc_clock_error
        return _DEFAULT_GATEWAY_UTC_CLOCK

    async def async_read_gateway_node_count(self) -> int:
        self._require_optional_reads("Optional gateway node count is disabled in these tests")
        self.node_count_calls += 1
        if self.node_count_error is not None:
            raise self.node_count_error
        return self.node_count

    async def async_read_gateway_rf_statistics(self) -> GatewayRfStatistics:
        self._require_optional_reads("Optional gateway RF statistics are disabled in these tests")
        self.rf_statistics_calls += 1
        if self.rf_statistics_error is not None:
            raise self.rf_statistics_error
        return _DEFAULT_GATEWAY_RF_STATISTICS

    async def async_read_gateway_identity(self) -> GatewayIdentityInfo:
        return self.gateway_identity

    async def async_read_gateway_clock_status(self) -> GatewayClockStatus:
        return self.gateway_clock_status

    async def async_write_gateway_time_settings(
        self, dst_type: int, tz_offset_minutes: int
    ) -> None:
        self._require_writes()
        self.gateway_time_settings_writes.append((dst_type, tz_offset_minutes))
        self.gateway_clock_status = replace(
            self.gateway_clock_status,
            dst_type=dst_type,
            tz_offset_minutes=tz_offset_minutes,
        )

    async def async_soft_reboot_gateway(self) -> None:
        self._require_writes()
        self.soft_reboot_calls += 1
        if self.soft_reboot_error is not None:
            raise self.soft_reboot_error

    async def async_abort_gateway_binding(self) -> None:
        self._require_writes()
        self.abort_binding_calls += 1

    async def async_write_binding_product_id(self, product_id: int) -> None:
        self._require_writes()
        self.binding_product_id_writes.append(product_id)

    async def async_write_binding_serial(self, serial: int) -> None:
        self._require_writes()
        self.binding_serial_writes.append(serial)

    async def async_create_gateway_node(self, slave: int) -> None:
        self._require_writes()
        self.create_node_calls.append(slave)

    async def async_start_gateway_binding(
        self, slave: int, *, mode: Literal["p2p", "broadcast"]
    ) -> None:
        self._require_writes()
        self.start_binding_calls.append((slave, mode))

    async def async_remove_gateway_node(self, slave: int) -> None:
        self._require_writes()
        self.remove_node_calls.append(slave)

    async def async_read_gateway_binding_status(self) -> int:
        return self.binding_status_code

    async def async_read_unit_received_product_id(self, slave: int) -> int | None:
        return self.unit_received_product_ids.get(slave, PRODUCT_ID_M_WRG_II)

    async def async_read_unit_software_version(self, slave: int) -> int | None:
        return self.unit_software_versions.get(slave, 2584)

    async def async_read_unit_software_build_date(self, slave: int) -> str | None:
        self.unit_build_date_reads.append(slave)
        return self.unit_software_build_dates.get(slave, "2022-12-07")

    async def async_read_unit_app_setup_code(self, slave: int) -> str | None:
        return self.unit_app_setup_codes.get(slave, f"R{slave:06X}")

    async def async_read_diagnostic_tag(self, room: RoomConfig, tag_id: int) -> int:
        self.diagnostic_tag_reads.append((room.key, tag_id))
        return self.diagnostic_tag_values.get((room.key, tag_id), 8)

    def clear_slave_state(self, slave: int) -> None:
        self.cleared_slaves.append(slave)
        self.staged_tag_ids.pop(slave, None)

    def clear_after_gateway_reboot(self) -> None:
        self.clear_after_reboot_calls += 1
        self.staged_tag_ids.clear()

    async def async_read_room_app_setup_code(self, room: RoomConfig) -> str | None:
        raise AssertionError("Optional app setup code reads are disabled in these tests")

    async def async_read_external_input_setting(self, room: RoomConfig, key: str) -> int:
        self._require_optional_reads("External input diagnostics are disabled in these tests")
        self.external_input_calls.append((room.key, key))
        if self.external_input_error is not None:
            raise self.external_input_error
        return self.external_input_values.get((room.key, key), _DEFAULT_EXTERNAL_INPUT_SETTING)

    async def async_write_external_input_setting(
        self, room: RoomConfig, key: str, value: int
    ) -> int:
        self._require_writes()
        self.write_external_input_calls.append((room.key, key, value))
        stepped = normalize_external_input_setting(key, value)
        self.external_input_values[(room.key, key)] = stepped
        return stepped

    async def probe_slave_details(self, slave: int) -> UnitProbeResult:
        self._require_writes("Gateway probing is not expected in coordinator polling tests")
        self.probe_calls.append(slave)
        return UnitProbeResult("plain", f"ID {slave}", product_id=slave)

    async def read_room(
        self,
        room: RoomConfig,
        previous_state: RoomState,
        refresh_plan: RefreshPlan,
        *,
        disabled_entities: frozenset[str] = frozenset(),
    ) -> RoomRead:
        del disabled_entities
        self.read_calls.append((room.key, refresh_plan))
        if room.key == "broken":
            raise MeltemModbusError("boom")
        if room.key in self.fail_rooms:
            raise MeltemModbusError(f"boom: {room.key}")
        plan_groups = refresh_plan.read_groups()
        groups = (
            plan_groups
            if self.fresh_read_groups is None
            else tuple(g for g in self.fresh_read_groups if g in plan_groups)
        )
        return make_read_result(
            with_fresh_read_groups(self.next_read_state, *groups),
            plan_groups,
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

    async def write_level(
        self,
        room: RoomConfig,
        level: int,
        *,
        clear_intensive: bool = False,
        clear_stale_scheduler: bool = False,
    ) -> None:
        self._require_writes()
        self.write_level_calls.append((room.key, level))
        self.clear_intensive_flags.append(clear_intensive)
        self.clear_stale_scheduler_flags.append(clear_stale_scheduler)

    async def write_unbalanced_levels(
        self,
        room: RoomConfig,
        supply_level: int,
        extract_level: int,
        *,
        clear_intensive: bool = False,
        clear_stale_scheduler: bool = False,
    ) -> None:
        self._require_writes()
        self.write_unbalanced_calls.append((room.key, supply_level, extract_level))
        self.clear_intensive_flags.append(clear_intensive)
        self.clear_stale_scheduler_flags.append(clear_stale_scheduler)

    async def write_operating_mode(
        self,
        room: RoomConfig,
        operation_mode: str,
        balanced_level: int,
        extract_level: int,
        *,
        clear_intensive: bool = False,
        clear_stale_scheduler: bool = False,
    ) -> None:
        self._require_writes()
        self.write_operating_mode_calls.append((room.key, operation_mode))
        self.clear_intensive_flags.append(clear_intensive)
        self.clear_stale_scheduler_flags.append(clear_stale_scheduler)

    async def write_preset_mode(
        self,
        room: RoomConfig,
        preset_mode: str,
        *,
        clear_stale_scheduler: bool = False,
    ) -> None:
        self._require_writes()
        self.write_preset_mode_calls.append((room.key, preset_mode))
        self.clear_stale_scheduler_flags.append(clear_stale_scheduler)

    async def clear_intensive(
        self,
        room: RoomConfig,
        *,
        base_state: RoomState | None = None,
        clear_stale_scheduler: bool = False,
    ) -> None:
        self._require_writes()
        self.clear_intensive_calls.append(room.key)
        self.clear_intensive_base_states.append(base_state)
        self.clear_stale_scheduler_flags.append(clear_stale_scheduler)

    async def write_time_program(
        self,
        room: RoomConfig,
        enabled: bool,
        *,
        clear_stale_intensive: bool = False,
    ) -> None:
        self._require_writes()
        self.write_time_program_calls.append((room.key, enabled, clear_stale_intensive))

    async def write_control_setting(self, room: RoomConfig, setting_key: str, value: int) -> int:
        self._require_writes()
        self.write_control_setting_calls.append((room.key, setting_key, value))
        return normalize_control_setting(setting_key, value)

    def staged_tag_id(self, slave: int) -> int | None:
        return self.staged_tag_ids.get(slave)

    async def read_device_setting(self, room: RoomConfig, tag_id: int) -> DeviceSettingValue:
        self.device_setting_read_calls.append((room.key, tag_id))
        if (room.key, tag_id) in self.device_setting_values:
            if self.staged_tag_ids.get(room.slave) == tag_id:
                self.staged_tag_ids.pop(room.slave, None)
            return self.device_setting_values[(room.key, tag_id)]
        raise AssertionError(f"Device setting read not configured for {(room.key, tag_id)}")

    async def write_device_setting(
        self, room: RoomConfig, tag_id: int, value: DeviceSettingValue
    ) -> DeviceSettingValue:
        self._require_writes()
        self.device_setting_write_calls.append((room.key, tag_id, value))
        self.device_setting_values[(room.key, tag_id)] = value
        return value

    async def read_schedule_slot(self, room: RoomConfig, slot: int) -> ScheduleSwitchPoint | None:
        self.schedule_slot_read_calls.append((room.key, slot))
        points = self.schedule_slots.get(room.key, [])
        return points[slot] if slot < len(points) else None

    async def add_schedule_point(self, room: RoomConfig, point: ScheduleSwitchPoint) -> None:
        self._require_writes()
        self.schedule_add_calls.append((room.key, point))
        points = list(self.schedule_slots.get(room.key, []))
        points.append(point)
        points.sort(key=lambda item: (item.day_of_week, item.hour, item.minute))
        self.schedule_slots[room.key] = [
            replace(item, slot=index) for index, item in enumerate(points)
        ]

    async def edit_schedule_point(
        self,
        room: RoomConfig,
        slot: int,
        point: ScheduleSwitchPoint,
        *,
        expected_timestamp: tuple[int, int, int] | None = None,
    ) -> None:
        self._require_writes()
        self.schedule_edit_calls.append((room.key, slot, point, expected_timestamp))
        points = list(self.schedule_slots.get(room.key, []))
        points[slot] = point
        points.sort(key=lambda item: (item.day_of_week, item.hour, item.minute))
        self.schedule_slots[room.key] = [
            replace(item, slot=index) for index, item in enumerate(points)
        ]

    async def delete_schedule_point(
        self,
        room: RoomConfig,
        slot: int,
        *,
        expected_timestamp: tuple[int, int, int] | None = None,
    ) -> None:
        self._require_writes()
        self.schedule_delete_calls.append((room.key, slot, expected_timestamp))
        points = list(self.schedule_slots.get(room.key, []))
        points.pop(slot)
        self.schedule_slots[room.key] = [
            replace(item, slot=index) for index, item in enumerate(points)
        ]

    async def clear_schedule(self, room: RoomConfig) -> None:
        self._require_writes()
        self.schedule_clear_calls.append(room.key)
        self.schedule_slots[room.key] = []

    def update_request_rate(self, max_requests_per_second: float) -> None:
        self.max_requests_per_second = max_requests_per_second

    def transport_diagnostics(self) -> dict[str, float | int | None]:
        return dict(self.transport_diagnostics_data)

    def shutdown(self) -> None:
        pass


if TYPE_CHECKING:
    # Ensure FakeCoordinatorClient stays structurally compatible with CoordinatorClient.
    _COORDINATOR_CLIENT_PROTOCOL_CHECK: type[CoordinatorClient] = FakeCoordinatorClient


def mock_coordinator(
    *,
    data: Mapping[str, RoomState] | None = None,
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
    coordinator.gateway_device_id = None
    coordinator.gateway_identity = None
    coordinator.gateway_clock_status = None
    coordinator.gateway_clock_read_at_utc = None
    coordinator.cumulative_diagnostics = None
    coordinator.polling_stopped = False
    coordinator.hass = None
    coordinator.config_entry = None
    coordinator.data = {} if data is None else dict(data)
    type(coordinator).safe_data = property(
        lambda self: self.data if isinstance(self.data, dict) else {},
        lambda self, value: setattr(self, "data", value),
    )
    coordinator.last_update_success = True
    coordinator.room_available.return_value = available
    coordinator.room_updated.return_value = True
    coordinator.read_group_for_entity.side_effect = (
        MeltemDataUpdateCoordinator.read_group_for_entity
    )
    coordinator.read_group_available.return_value = read_group_available
    coordinator.read_group_fresh.return_value = read_group_fresh
    coordinator.optimistic_intensive.return_value = None
    coordinator.optimistic_preset_mode.return_value = None
    coordinator.optimistic_time_program.return_value = None
    coordinator.flow_write_uncertain.return_value = False
    coordinator.level_write_fallback.return_value = None
    coordinator.async_add_listener.return_value = _noop
    coordinator.async_add_diagnostic_listener.return_value = _noop
    coordinator.async_add_cumulative_diagnostic_listener.return_value = _noop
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
        entry = overlay._entries[room_key]
        entry.cancel_expiry()
        overlay._entries[room_key] = replace(entry, expires_at=float("-inf"), cancel_expiry=_noop)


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
    *,
    refresh_plan: RefreshPlan = AIRFLOW_REFRESH_PLAN,
    connection_error: MeltemConnectionError | None = None,
) -> bool:
    """Trigger a post-write room refresh and return whether a read was attempted."""

    return await coordinator._async_refresh_room_after_write(
        room,
        refresh_plan=refresh_plan,
        connection_error=connection_error,
    )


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
