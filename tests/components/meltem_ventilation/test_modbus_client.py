"""Tests for how MeltemModbusClient reads and decodes gateway and room state.

The client runs against an in-memory gateway, so every test exercises the
real request shapes, the retry policy, and the decode logic together.
"""

from __future__ import annotations

import math
import struct
from collections.abc import Mapping
from dataclasses import dataclass, replace
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.util import dt as dt_util
from modbus_connection import (
    AcknowledgeError,
    GatewayTargetError,
    IllegalDataAddressError,
    ModbusError,
    ModbusProtocolError,
    ModbusTimeoutError,
)
from modbus_connection.mock import MockModbusConnection, MockModbusUnit, WriteEvent

from custom_components.meltem_ventilation import read_health
from custom_components.meltem_ventilation.const import (
    CO2_PROFILES,
    MODE_AUTOMATIC_VALUE,
    MODE_CO2_CONTROL_VALUE,
    MODE_HUMIDITY_CONTROL_VALUE,
    MODE_MANUAL,
    MODE_OFF,
    MODE_SENSOR_CONTROL,
    MODE_STATUS_SENSOR_MODE_TO_RAW_VALUE,
    MODE_TEMPERATURE_PROGRAM_VALUE,
    MODE_UNBALANCED,
    PRESET_MODE_CODE_HIGH,
    PRESET_MODE_CODE_INTENSIVE,
    PRESET_MODE_CODE_INTERVAL,
    PRESET_MODE_CODE_LOW,
    PRESET_MODE_CODE_MEDIUM,
    PRESET_MODE_CODE_NIGHT,
    PROFILE_METADATA,
    REGISTER_CO2_EXTRACT_AIR,
    REGISTER_CO2_SUPPLY_AIR,
    REGISTER_CURRENT_LEVEL,
    REGISTER_EXHAUST_AIR_TEMPERATURE,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_EXTRACT_AIR_TEMPERATURE,
    REGISTER_GATEWAY_UPTIME,
    REGISTER_GATEWAY_UTC_CLOCK,
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_STARTING_POINT,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_MODE,
    REGISTER_MODE_STATUS,
    REGISTER_OPERATING_HOURS,
    REGISTER_OUTDOOR_AIR_TEMPERATURE,
    REGISTER_RF_COMM_STATUS,
    REGISTER_RF_LAST_SEEN_AGE,
    REGISTER_SUPPLY_AIR_TEMPERATURE,
    TRANSPORT_READ_RECOVERY_SECONDS,
)
from custom_components.meltem_ventilation.device import MeltemGateway
from custom_components.meltem_ventilation.device.components import (
    Airflow,
    ModeStatus,
    Uint32Register,
)
from custom_components.meltem_ventilation.device.transport import ReadQuarantinedError
from custom_components.meltem_ventilation.modbus_client import (
    MeltemModbusClient,
    _ReadBackoff,
)
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.mode_codec import (
    CLEAR_INTENSIVE,
    ModeRead,
    apply_mode_read,
    clear_intensive_writes,
    scale_airflow_to_raw,
    scale_raw_level_to_airflow,
)
from custom_components.meltem_ventilation.models import (
    EMPTY_ROOM_STATE,
    ReadHealth,
    RefreshPlan,
    RoomConfig,
    RoomState,
)

from .common import read_events

pytestmark = pytest.mark.usefixtures("sleeps")

_PLAIN = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
_S_PLAIN = replace(_PLAIN, profile="s_plain")
_F = replace(_PLAIN, profile="ii_f")
_FC = replace(_PLAIN, profile="ii_fc")
_FC_VOC = replace(_PLAIN, profile="ii_fc_voc")
_S_FC = replace(_S_PLAIN, profile="s_fc")
_S_F = replace(_S_PLAIN, profile="s_f")
_FLOW = RefreshPlan.only(refresh_airflow=True)
_TEMPERATURES = RefreshPlan.only(refresh_temperatures=True, refresh_environment=True)
_CONTROL_SETTINGS = RefreshPlan.only(refresh_control_settings=True)
_REJECTED = IllegalDataAddressError()


@dataclass(slots=True)
class _MonotonicClock:
    """Controllable monotonic clock for deterministic backoff and quarantine tests."""

    now: float = 100.0

    def monotonic(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def _install_monotonic_clock(
    monkeypatch: pytest.MonkeyPatch,
    *,
    start: float = 100.0,
    advance_sleeps: bool = False,
) -> _MonotonicClock:
    """Stub ``time.monotonic`` across transport, client, and read-health modules."""

    clock = _MonotonicClock(start)
    for module in ("device.transport", "modbus_client", "read_health"):
        monkeypatch.setattr(f"custom_components.meltem_ventilation.{module}.time", clock)
    if advance_sleeps:

        async def _advance(seconds: float) -> None:
            clock.advance(seconds)

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", _advance
        )
    return clock


@pytest.fixture(name="unit")
def unit_fixture(link: MockModbusConnection) -> MockModbusUnit:
    return link.for_unit(2)


def _reads(unit: MockModbusUnit) -> list[tuple[int, int]]:
    return read_events(unit, register_type="holding")


def _float_words(value: float) -> list[int]:
    high, low = struct.unpack(">HH", struct.pack(">f", value))
    return [low, high]


def _seed(
    unit: MockModbusUnit,
    *,
    flow: tuple[int, int] = (30, 30),
    mode: list[int] | None = None,
) -> None:
    """Seed airflow and, optionally, write registers plus current-mode status."""

    unit.holding[REGISTER_EXTRACT_AIR_FLOW] = list(flow)
    if mode is None:
        unit.holding[REGISTER_MODE_STATUS] = [MODE_OFF, 0, 0, 0, 0, 0, 0]
        return

    unit.holding[REGISTER_MODE] = list(mode)
    status_mode, status_current, status_extract = mode[:3]
    override_mode, override_current, override_extract = 0, 0, 0
    if status_mode == MODE_SENSOR_CONTROL:
        write_to_status_mode = {
            write_value: status_mode_value
            for status_mode_value, write_value in MODE_STATUS_SENSOR_MODE_TO_RAW_VALUE.items()
        }
        status_current = write_to_status_mode.get(status_current, status_current)
    if len(mode) > 4 and mode[3] == MODE_MANUAL and mode[4] == PRESET_MODE_CODE_INTENSIVE:
        # Observed on hardware units while an intensive override is running.
        status_mode, status_current, status_extract = 0, 0, 0
        override_mode, override_current, override_extract = (
            MODE_MANUAL,
            PRESET_MODE_CODE_INTENSIVE,
            0,
        )
    unit.holding[REGISTER_MODE_STATUS] = [
        status_mode,
        status_current,
        status_extract,
        override_mode,
        override_current,
        override_extract,
        0,
    ]


def _seed_environment(
    unit: MockModbusUnit,
    *,
    temps: tuple[float, float, float] = (20.0, 5.5, 19.0),
    supply_temp: float = 20.0,
    extract_aq: tuple[int, ...] = (50, 780),
    supply_aq: tuple[int, ...] = (40,),
) -> None:
    """Seed temperature and air-quality holding registers for one room."""

    extract_temp, outdoor_temp, exhaust_temp = temps
    unit.holding.update(
        {
            REGISTER_EXTRACT_AIR_TEMPERATURE: (
                _float_words(extract_temp) + _float_words(outdoor_temp) + _float_words(exhaust_temp)
            ),
            REGISTER_SUPPLY_AIR_TEMPERATURE: _float_words(supply_temp),
            REGISTER_HUMIDITY_EXTRACT_AIR: list(extract_aq),
            REGISTER_HUMIDITY_SUPPLY_AIR: list(supply_aq),
        }
    )


def _reject_mode_status_read(unit: MockModbusUnit) -> None:
    """Make the read-only current-state map unavailable."""

    unit.fail_read(REGISTER_MODE_STATUS, _REJECTED)


async def _read_flow(
    client: MeltemModbusClient,
    previous: RoomState = EMPTY_ROOM_STATE,
    room: RoomConfig = _PLAIN,
) -> RoomState:
    return await client.read_room_state(room, previous, _FLOW)


def _values(state: RoomState, expected: Mapping[str, object]) -> dict[str, object]:
    """Return the state's values for the fields named in ``expected``."""
    return {name: getattr(state, name) for name in expected}


async def test_gateway_uptime_reads_two_words_on_bridge_only(
    client: MeltemModbusClient, link: MockModbusConnection, unit: MockModbusUnit
) -> None:
    gateway = link.for_unit(1)
    gateway.holding[41019] = [0x007B, 0]
    assert await client.async_read_gateway_uptime() == 123
    assert _reads(gateway) == [(41019, 2)]
    assert _reads(unit) == []


async def test_gateway_clock_recovers_after_an_uptime_timeout(
    client: MeltemModbusClient, link: MockModbusConnection, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = _install_monotonic_clock(monkeypatch, advance_sleeps=True)
    client.update_request_rate(0.5)
    gateway = link.for_unit(1)
    gateway.holding[REGISTER_GATEWAY_UPTIME] = [123, 0]
    gateway.holding[REGISTER_GATEWAY_UTC_CLOCK] = lambda: [
        (1700000000 + int(clock.now)) & 0xFFFF,
        (1700000000 + int(clock.now)) >> 16,
    ]
    original_read = gateway.read_holding_registers
    failed = False

    async def read(address: int, count: int) -> list[int]:
        nonlocal failed
        if address == REGISTER_GATEWAY_UPTIME and not failed:
            failed = True
            raise ModbusTimeoutError("silent")
        return await original_read(address, count)

    monkeypatch.setattr(gateway, "read_holding_registers", read)
    with pytest.raises(MeltemModbusError, match="silent"):
        await client.async_read_gateway_uptime()
    assert client.read_quarantined(1)
    with pytest.raises(MeltemModbusError, match="quarantined"):
        await client.async_read_gateway_utc_clock()
    assert not gateway.read_events
    clock.advance(TRANSPORT_READ_RECOVERY_SECONDS)
    assert await client.async_read_gateway_utc_clock() == 1700000105
    assert await client.async_read_gateway_utc_clock() == 1700000107
    assert _reads(gateway) == [(REGISTER_GATEWAY_UTC_CLOCK, 2)] * 2
    assert not client.read_quarantined(1)


@pytest.mark.parametrize("count", [0, 6])
async def test_gateway_node_count_reads_bridge_only(
    client: MeltemModbusClient, link: MockModbusConnection, unit: MockModbusUnit, count: int
) -> None:
    gateway = link.for_unit(1)
    gateway.holding[43901] = [count]
    assert await client.async_read_gateway_node_count() == count
    assert _reads(gateway) == [(43901, 1)]
    assert _reads(unit) == []


async def test_gateway_rf_statistics_decode_bridge_block(
    client: MeltemModbusClient, link: MockModbusConnection, unit: MockModbusUnit
) -> None:
    gateway = link.for_unit(1)
    gateway.holding[42100] = [75, 147, 36945, 16005, 23857, 15633]

    statistics = await client.async_read_gateway_rf_statistics()

    assert statistics.messages_current_hour == 75
    assert statistics.messages_previous_hour == 147
    assert statistics.load_current_hour == pytest.approx(0.260866672)
    assert statistics.load_previous_hour == pytest.approx(0.035489265)
    assert _reads(gateway) == [(42100, 6)]
    assert _reads(unit) == []


@pytest.mark.parametrize(
    ("low_word", "high_word", "expected"),
    [
        (0, 0, None),
        (1, 0, "R000001"),
        (2, 0, "R000002"),
        (3, 0, "R000003"),
        (0, 1, "R010000"),
        (0xABCD, 0x12, "R12ABCD"),
        (0xFFFF, 0xFF, "RFFFFFF"),
        (0, 0x100, None),
        (7217, 256, None),
        (0xFFFF, 0x100, None),
    ],
)
async def test_room_app_setup_code_decodes_data_matrix_suffix(
    client: MeltemModbusClient,
    unit: MockModbusUnit,
    low_word: int,
    high_word: int,
    expected: str | None,
) -> None:
    unit.holding[40000] = [low_word, high_word]

    assert await client.async_read_room_app_setup_code(_PLAIN) == expected
    assert _reads(unit) == [(40000, 2)]


@pytest.mark.parametrize("address", [41032, 41015])
async def test_diagnostic_components_decode_both_words(unit: MockModbusUnit, address: int) -> None:
    unit.holding[address] = [0x007B, 2]
    component = Uint32Register(unit, base_offset=address)

    await component.async_update()

    assert component.value == 131195
    assert _reads(unit) == [(address, 2)]


@pytest.mark.parametrize("load", [float("nan"), float("inf"), float("-inf"), -1.0, 101.0])
async def test_invalid_rf_load_keeps_other_statistics(
    client: MeltemModbusClient, link: MockModbusConnection, load: float
) -> None:
    gateway = link.for_unit(1)
    gateway.holding[42100] = [0, 147, *_float_words(load), 0, 0]

    statistics = await client.async_read_gateway_rf_statistics()

    assert statistics.messages_current_hour == 0
    assert statistics.messages_previous_hour == 147
    assert statistics.load_current_hour is None
    assert statistics.load_previous_hour == 0.0


@pytest.mark.parametrize(
    ("raw_load", "expected"),
    [(-0.0, 0.0), (0.0, 0.0), (100.0, 100.0)],
    ids=["negative-zero", "zero", "hundred"],
)
async def test_rf_load_boundaries_and_negative_zero_canonicalization(
    client: MeltemModbusClient,
    link: MockModbusConnection,
    raw_load: float,
    expected: float,
) -> None:
    gateway = link.for_unit(1)
    words = _float_words(raw_load)
    gateway.holding[42100] = [1, 2, *words, *words]

    statistics = await client.async_read_gateway_rf_statistics()

    assert statistics.load_current_hour == expected
    assert statistics.load_previous_hour == expected
    assert statistics.load_current_hour is not None
    assert statistics.load_previous_hour is not None
    assert math.copysign(1.0, statistics.load_current_hour) == 1.0
    assert math.copysign(1.0, statistics.load_previous_hour) == 1.0


@pytest.mark.parametrize(
    ("raw_rssi", "expected"), [(0, 0), (32767, 32767), (32768, -32768), (65493, -43), (65535, -1)]
)
async def test_rf_diagnostics_read_separate_registers(
    client: MeltemModbusClient, unit: MockModbusUnit, raw_rssi: int, expected: int
) -> None:
    unit.holding[40103] = [0]
    unit.holding[40104] = [0]
    unit.holding[40109] = [raw_rssi]

    state, outcome = await client.read_room(
        _PLAIN, EMPTY_ROOM_STATE, RefreshPlan.only(refresh_rf_diagnostics=True)
    )

    assert state.device_fault is False
    assert state.value_error_status is False
    assert state.rf_signal_strength == expected
    assert sorted(_reads(unit)) == [(40103, 1), (40104, 1), (40109, 1)]
    assert outcome.recorded_groups == {"device_fault", "value_error", "rf_signal"}
    assert outcome.unit_success_groups == frozenset()
    assert outcome.value_groups == frozenset()
    assert client.seconds_since_successful_read(_PLAIN.slave) is None


async def test_status_read_includes_combined_rf_status_block_and_isolates_refusal(
    client: MeltemModbusClient, unit: MockModbusUnit
) -> None:
    unit.holding[41016] = [0, 0, 0]
    unit.holding[40100] = [1809, 1]
    plan = RefreshPlan.only(refresh_status=True)

    state, outcome = await client.read_room(_PLAIN, EMPTY_ROOM_STATE, plan)

    assert _reads(unit) == [(41016, 3), (40100, 2)]
    assert state.error_status is False
    assert state.frost_protection_active is False
    assert state.rf_last_seen_age_seconds == 1809
    assert state.rf_comm_status is True
    assert outcome.recorded_groups == {"status", "rf_last_seen"}
    assert outcome.unit_success_groups == {"status"}
    assert state.read_health_for("rf_last_seen").last_error is None

    # Refusing 40100..40101 backs off rf_status without failing status.
    unit.read_events.clear()
    unit.fail_read(40100, _REJECTED)
    failed_state, failed_outcome = await client.read_room(_PLAIN, EMPTY_ROOM_STATE, plan)
    assert _reads(unit) == [(41016, 3), (40100, 2)]
    assert failed_state.error_status is False
    assert failed_outcome.unit_success_groups == {"status"}
    assert "status" not in failed_outcome.errors
    assert "rf_last_seen" in failed_outcome.errors
    assert failed_state.read_health_for("rf_last_seen").last_error_timed_out is False

    # Backoff skips 40100..40101 on the next status poll while still reading 41016..41018.
    unit.read_events.clear()
    next_state = await client.read_room_state(_PLAIN, failed_state, plan)
    assert _reads(unit) == [(41016, 3)]
    assert next_state.read_health_for("rf_last_seen") == failed_state.read_health_for(
        "rf_last_seen"
    )


@pytest.mark.parametrize(
    ("fault", "value_error", "expected_fault", "expected_value_error"),
    [(0, 0, False, False), (1, 1, True, True), (2, 2, True, None), (65535, 65535, None, None)],
)
async def test_device_fault_and_value_error_decoding(
    client: MeltemModbusClient,
    unit: MockModbusUnit,
    fault: int,
    value_error: int,
    expected_fault: bool | None,
    expected_value_error: bool | None,
) -> None:
    unit.holding[40103] = [fault]
    unit.holding[40104] = [value_error]
    previous = RoomState(device_fault=True, value_error_status=True)

    state = await client.read_room_state(
        _PLAIN, previous, RefreshPlan.only(refresh_rf_diagnostics=True)
    )

    assert state.device_fault is expected_fault
    assert state.value_error_status is expected_value_error


async def test_rejected_rf_diagnostic_does_not_fail_other_groups(
    client: MeltemModbusClient, unit: MockModbusUnit
) -> None:
    unit.holding[40103] = [0]
    unit.fail_read(40109, _REJECTED)
    plan = RefreshPlan.only(refresh_rf_diagnostics=True)

    state = await client.read_room_state(_PLAIN, EMPTY_ROOM_STATE, plan)

    assert state.device_fault is False
    assert state.read_health_for("device_fault").last_error is None
    assert state.read_health_for("device_fault").last_successful_read is not None
    rf_signal_health = state.read_health_for("rf_signal")
    assert rf_signal_health.last_error is not None
    assert rf_signal_health.last_successful_read is None
    assert rf_signal_health.last_error_timed_out is False
    assert state.read_health_for("status").last_attempt is None

    second = await client.read_room_state(_PLAIN, state, plan)
    assert _reads(unit).count((40109, 1)) == 1
    assert _reads(unit).count((40103, 1)) == 2
    assert second.read_health_for("rf_signal") == rf_signal_health


async def test_fan_hours_have_independent_read_health(
    client: MeltemModbusClient, unit: MockModbusUnit
) -> None:
    unit.holding[41030] = [123, 1]
    unit.fail_read(41032, _REJECTED)
    plan = RefreshPlan.only(refresh_operating_hours=True)

    state = await client.read_room_state(_PLAIN, EMPTY_ROOM_STATE, plan)

    assert state.operating_hours == 65659
    assert state.read_health_for("hours").last_error is None
    assert state.read_health_for("hours").last_successful_read is not None
    fan_hours_health = state.read_health_for("fan_hours")
    assert fan_hours_health.last_error is not None
    assert fan_hours_health.last_successful_read is None
    assert fan_hours_health.last_error_timed_out is False

    second = await client.read_room_state(_PLAIN, state, plan)
    assert _reads(unit).count((41032, 2)) == 1
    assert _reads(unit).count((41030, 2)) == 2
    assert second.read_health_for("fan_hours") == fan_hours_health


@pytest.mark.parametrize("seconds", [1792580112, 0x12345678])
async def test_gateway_utc_clock_reads_bridge_only(
    client: MeltemModbusClient, link: MockModbusConnection, unit: MockModbusUnit, seconds: int
) -> None:
    gateway = link.for_unit(1)
    gateway.holding[41015] = [seconds & 0xFFFF, seconds >> 16]

    assert await client.async_read_gateway_utc_clock() == seconds
    assert _reads(gateway) == [(41015, 2)]
    assert _reads(unit) == []


@pytest.mark.parametrize(
    "words",
    [[0x0000, 0x0000], [0xFFFF, 0xFFFF]],
    ids=["zero-unset", "all-ones-unknown"],
)
async def test_gateway_utc_clock_rejects_unknown_value(
    client: MeltemModbusClient, link: MockModbusConnection, words: list[int]
) -> None:
    link.for_unit(1).holding[41015] = words

    with pytest.raises(MeltemModbusError, match="no valid time"):
        await client.async_read_gateway_utc_clock()


async def test_gateway_node_count_rejects_missing_value(link: MockModbusConnection) -> None:
    gateway = MeltemGateway(link.for_unit(1))
    with (
        patch.object(gateway.node_count, "async_update", AsyncMock(return_value=None)),
        pytest.raises(ModbusProtocolError, match="node count"),
    ):
        await gateway.async_read_node_count()


async def test_gateway_node_addresses_validates_count_and_missing_values(
    link: MockModbusConnection,
) -> None:
    gateway = MeltemGateway(link.for_unit(1))

    assert await gateway.async_read_node_addresses(0) == []
    with pytest.raises(ValueError, match="between 0 and 125"):
        await gateway.async_read_node_addresses(-1)
    with pytest.raises(ValueError, match="between 0 and 125"):
        await gateway.async_read_node_addresses(126)

    with (
        patch(
            "custom_components.meltem_ventilation.device.device.ManualComponent.async_update",
            AsyncMock(return_value={"0": None}),
        ),
        pytest.raises(ModbusProtocolError, match="node address"),
    ):
        await gateway.async_read_node_addresses(1)


@pytest.mark.parametrize(
    ("key", "address", "value"),
    [
        ("external_input_level", 42007, 60),
        ("external_input_on_delay", 42008, 1),
        ("external_input_run_on", 42009, 15),
    ],
)
async def test_external_input_setting_reads_only_its_register(
    client: MeltemModbusClient, unit: MockModbusUnit, key: str, address: int, value: int
) -> None:
    unit.holding[address] = [value]
    writes: list[WriteEvent] = []
    unit.on_write(writes.append)

    assert await client.async_read_external_input_setting(_PLAIN, key) == value
    assert _reads(unit) == [(address, 1)]
    assert not writes


@pytest.mark.parametrize(
    ("key", "address", "value"),
    [
        ("external_input_level", 42007, 0),
        ("external_input_level", 42007, 32767),
        ("external_input_on_delay", 42008, 241),
        ("external_input_run_on", 42009, 65535),
    ],
)
async def test_external_input_setting_rejects_out_of_range_values(
    client: MeltemModbusClient, unit: MockModbusUnit, key: str, address: int, value: int
) -> None:
    unit.holding[address] = [value]
    with pytest.raises(MeltemModbusError, match="Invalid .* readback"):
        await client.async_read_external_input_setting(_PLAIN, key)
    assert _reads(unit) == [(address, 1)]


async def test_external_input_setting_surfaces_unsupported_read(
    client: MeltemModbusClient, unit: MockModbusUnit
) -> None:
    unit.fail_read(42007, _REJECTED)
    with pytest.raises(MeltemModbusError, match="external_input_level"):
        await client.async_read_external_input_setting(_PLAIN, "external_input_level")
    assert _reads(unit) == [(42007, 1)]


async def test_external_input_setting_rejects_unknown_key_without_reading(
    client: MeltemModbusClient, unit: MockModbusUnit
) -> None:
    with pytest.raises(MeltemModbusError, match="Unknown external input setting"):
        await client.async_read_external_input_setting(_PLAIN, "unknown")
    assert not unit.read_events


@pytest.mark.parametrize(
    ("key", "address", "requested", "expected"),
    [
        ("external_input_level", 42007, 46, 50),
        ("external_input_level", 42007, 3, 10),
        ("external_input_level", 42007, 120, 100),
        ("external_input_on_delay", 42008, 5, 5),
        ("external_input_run_on", 42009, 250, 240),
    ],
)
async def test_external_input_setting_writes_stepped_register(
    client: MeltemModbusClient,
    unit: MockModbusUnit,
    key: str,
    address: int,
    requested: int,
    expected: int,
) -> None:
    writes: list[WriteEvent] = []
    unit.on_write(writes.append)

    assert await client.async_write_external_input_setting(_PLAIN, key, requested) == expected
    assert [(event.address, event.function_code, event.values) for event in writes] == [
        (address, 0x06, [expected])
    ]
    assert not unit.read_events


async def test_external_input_write_rejects_unknown_key_without_writing(
    client: MeltemModbusClient, unit: MockModbusUnit
) -> None:
    writes: list[WriteEvent] = []
    unit.on_write(writes.append)
    with pytest.raises(MeltemModbusError, match="Unknown external input setting"):
        await client.async_write_external_input_setting(_PLAIN, "unknown", 50)
    assert not writes


# ---------------------------------------------------------------------------
#  Request shapes
# ---------------------------------------------------------------------------


class TestRequestShapes:
    async def test_full_read_keeps_the_established_block_order(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        await client.read_room_state(_FC_VOC, RoomState(), RefreshPlan())

        assert _reads(unit) == [
            (41020, 2),
            (41000, 6),
            (41009, 2),
            (41006, 8),
            (41016, 3),
            (41027, 1),
            (41030, 2),
            (41032, 2),
            (40004, 1),
            (42000, 6),
            (40100, 2),
            (40103, 1),
            (40104, 1),
            (40109, 1),
            (REGISTER_MODE_STATUS, 7),
        ]

    async def test_plain_profile_reads_only_the_exhaust_temperature(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.holding[REGISTER_EXTRACT_AIR_TEMPERATURE] = (
            _float_words(20.0) + _float_words(5.0) + _float_words(21.0)
        )

        state = await client.read_room_state(_PLAIN, RoomState(), _TEMPERATURES)

        expected = {
            "exhaust_temperature": 21.0,
            "outdoor_air_temperature": None,
            "extract_air_temperature": None,
            "supply_air_temperature": None,
        }
        assert _reads(unit) == [(REGISTER_EXHAUST_AIR_TEMPERATURE, 2)]
        assert _values(state, expected) == expected

    async def test_plain_profile_keeps_previous_extended_measurements(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.holding[REGISTER_EXHAUST_AIR_TEMPERATURE] = _float_words(21.0)
        previous = RoomState(
            outdoor_air_temperature=5.5,
            extract_air_temperature=22.0,
            supply_air_temperature=18.5,
            humidity_extract_air=44,
            co2_extract_air=780,
            humidity_supply_air=46,
            voc_supply_air=120,
        )

        state = await client.read_room_state(_PLAIN, previous, _TEMPERATURES)

        assert _reads(unit) == [(REGISTER_EXHAUST_AIR_TEMPERATURE, 2)]
        assert state.exhaust_temperature == 21.0
        assert (
            replace(
                state,
                exhaust_temperature=previous.exhaust_temperature,
                group_read_health=previous.group_read_health,
            )
            == previous
        )

    async def test_unsupported_control_settings_are_not_read(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        room = replace(_PLAIN, supported_entity_keys=frozenset({"extract_air_flow"}))

        state = await client.read_room_state(room, RoomState(), _CONTROL_SETTINGS)

        assert _reads(unit) == []
        assert state.read_health_for("control_settings").last_attempt is None

    @pytest.mark.parametrize(
        ("room", "extract_air_quality"),
        [(_F, (41006, 1)), (_S_F, (41006, 1)), (_FC, (41006, 2)), (_S_FC, (41006, 2))],
    )
    async def test_sensor_profiles_read_only_the_registers_of_their_sensors(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        room: RoomConfig,
        extract_air_quality: tuple[int, int],
    ) -> None:
        # An M-WRG-S/Z-T-F refused the merged 41006..41011 block with
        # Acknowledge (HW-10), so -F and -FC skip the registers they have no
        # sensor for.
        _seed_environment(
            unit,
            temps=(21.0, 10.0, 18.0),
            supply_temp=19.0,
            extract_aq=(45, 780),
            supply_aq=(50,),
        )
        for register in (41008, 41012, 41013):
            unit.fail_read(register, AcknowledgeError())
        if room.profile not in CO2_PROFILES:
            unit.fail_read(REGISTER_CO2_EXTRACT_AIR, AcknowledgeError())

        state = await client.read_room_state(room, RoomState(), _TEMPERATURES)

        assert _reads(unit) == [
            (REGISTER_EXTRACT_AIR_TEMPERATURE, 6),
            (REGISTER_SUPPLY_AIR_TEMPERATURE, 2),
            extract_air_quality,
            (REGISTER_HUMIDITY_SUPPLY_AIR, 1),
        ]
        assert state.supply_air_temperature == 19.0
        assert state.humidity_extract_air == 45
        assert state.co2_extract_air == (780 if room.profile in CO2_PROFILES else None)
        assert state.humidity_supply_air == 50
        assert state.read_health_for("temperature").consecutive_failures == 0
        assert state.read_health_for("air_quality").consecutive_failures == 0

    @pytest.mark.parametrize(
        ("profile", "forbidden_registers"),
        [
            ("s_f", {41007, 41008, 41012, 41013}),
            ("ii_f", {41007, 41008, 41012, 41013}),
            ("s_fc", {41008, 41012, 41013}),
            ("ii_fc", {41008, 41012, 41013}),
        ],
    )
    async def test_full_poll_never_reads_unfitted_air_quality_registers(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        profile: str,
        forbidden_registers: set[int],
    ) -> None:
        # Guardrail for HW-10 / issue #11: a block read that spans an unfitted
        # register fails as a whole on hardware that rejects that register.
        room = replace(_PLAIN, profile=profile)
        await client.read_room_state(room, RoomState(), RefreshPlan())

        touched = {reg for start, count in _reads(unit) for reg in range(start, start + count)}
        assert not (touched & forbidden_registers)

    @pytest.mark.parametrize(
        ("profile", "expected_read"),
        [
            ("s_plain", None),
            ("ii_plain", None),
            ("s_f", (REGISTER_HUMIDITY_STARTING_POINT, 3)),
            ("ii_f", (REGISTER_HUMIDITY_STARTING_POINT, 3)),
            ("s_fc", (REGISTER_HUMIDITY_STARTING_POINT, 6)),
            ("ii_fc", (REGISTER_HUMIDITY_STARTING_POINT, 6)),
            ("ii_fc_voc", (REGISTER_HUMIDITY_STARTING_POINT, 6)),
        ],
    )
    async def test_control_settings_read_shape_matches_profile(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        profile: str,
        expected_read: tuple[int, int] | None,
    ) -> None:
        unit.holding[REGISTER_HUMIDITY_STARTING_POINT] = [55, 10, 90, 800, 20, 80]
        if profile not in CO2_PROFILES:
            for register in range(
                REGISTER_HUMIDITY_STARTING_POINT + 3, REGISTER_HUMIDITY_STARTING_POINT + 6
            ):
                unit.fail_read(register, AcknowledgeError())
        if expected_read is None:
            for register in range(
                REGISTER_HUMIDITY_STARTING_POINT, REGISTER_HUMIDITY_STARTING_POINT + 3
            ):
                unit.fail_read(register, AcknowledgeError())

        room = replace(_PLAIN, profile=profile)
        state = await client.read_room_state(room, RoomState(), _CONTROL_SETTINGS)

        if expected_read is None:
            assert _reads(unit) == []
            assert state.read_health_for("control_settings").last_attempt is None
            return

        assert _reads(unit) == [expected_read]
        assert state.read_health_for("control_settings").consecutive_failures == 0
        assert state.humidity_starting_point == 55
        assert state.humidity_min_level == 10
        assert state.humidity_max_level == 90
        if profile in CO2_PROFILES:
            assert state.co2_starting_point == 800
            assert state.co2_min_level == 20
            assert state.co2_max_level == 80
        else:
            assert state.co2_starting_point is None
            assert state.co2_min_level is None
            assert state.co2_max_level is None


# ---------------------------------------------------------------------------
#  Measured values
# ---------------------------------------------------------------------------


class TestMeasuredValues:
    async def test_absolute_humidity_uses_one_fresh_pair_without_extra_reads(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed_environment(unit, supply_aq=(0,))
        state = await client.read_room_state(_F, RoomState(), _TEMPERATURES)

        assert state.absolute_humidity_extract_air == pytest.approx(8.639, abs=0.001)
        assert state.absolute_humidity_supply_air == 0.0
        assert _reads(unit) == [(41000, 6), (41009, 2), (41006, 1), (41011, 1)]

    async def test_absolute_humidity_does_not_combine_a_partial_read_with_old_inputs(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed_environment(unit)
        state = await client.read_room_state(_F, RoomState(), _TEMPERATURES)
        assert state.absolute_humidity_extract_air is not None
        assert state.absolute_humidity_supply_air is not None

        unit.holding[REGISTER_EXTRACT_AIR_TEMPERATURE] = (
            _float_words(20.0) + _float_words(7.0) + _float_words(19.0)
        )
        partial = await client.read_room_state(
            _F, state, RefreshPlan.only(refresh_temperatures=True)
        )
        assert partial.outdoor_air_temperature == pytest.approx(7.0)
        assert partial.humidity_extract_air == 50
        assert partial.absolute_humidity_extract_air is None
        assert partial.absolute_humidity_supply_air is None
        assert partial.read_health_for("air_quality") == state.read_health_for("air_quality")

        env_only = await client.read_room_state(
            _F, RoomState(), RefreshPlan.only(refresh_environment=True)
        )
        assert env_only.read_health_for("temperature").last_attempt is None
        assert env_only.read_health_for("air_quality").last_attempt is not None

        recovered = await client.read_room_state(_F, partial, _TEMPERATURES)
        assert recovered.absolute_humidity_extract_air == pytest.approx(8.639, abs=0.001)
        unit.holding[REGISTER_HUMIDITY_SUPPLY_AIR] = [239]
        missing = await client.read_room_state(_F, recovered, _TEMPERATURES)
        assert missing.absolute_humidity_extract_air == pytest.approx(8.639, abs=0.001)
        assert missing.absolute_humidity_supply_air is None

    async def test_absolute_humidity_clears_after_an_air_quality_read_fails(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed_environment(unit)
        state = await client.read_room_state(_F, RoomState(), _TEMPERATURES)
        unit.fail_read(REGISTER_HUMIDITY_EXTRACT_AIR, _REJECTED)

        failed = await client.read_room_state(_F, state, _TEMPERATURES)
        assert failed.humidity_extract_air == 50
        assert failed.absolute_humidity_extract_air is None
        # The supply side is read separately and still pairs fresh inputs.
        assert failed.absolute_humidity_supply_air == pytest.approx(6.911, abs=0.001)
        assert failed.read_health_for("air_quality").last_error is not None
        assert failed.read_health_for("temperature").last_error is None

    async def test_absolute_humidity_is_preserved_when_neither_input_component_updates(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = _install_monotonic_clock(monkeypatch)
        _seed_environment(unit)
        initial = await client.read_room_state(_F, RoomState(), _TEMPERATURES)
        assert initial.absolute_humidity_extract_air == pytest.approx(8.639, abs=0.001)
        assert initial.absolute_humidity_supply_air == pytest.approx(6.911, abs=0.001)

        # A timeout on the first block aborts the poll before any component updates.
        unit.fail_read(REGISTER_EXTRACT_AIR_TEMPERATURE, ModbusTimeoutError("silent"))
        timed_out = await client.read_room_state(_F, initial, _TEMPERATURES)
        assert timed_out.absolute_humidity_extract_air == initial.absolute_humidity_extract_air
        assert timed_out.absolute_humidity_supply_air == initial.absolute_humidity_supply_air
        assert timed_out.read_health_for("temperature").last_error_timed_out is True
        assert timed_out.read_health_for("air_quality").last_error_timed_out is True

        # When every temperature and air-quality component is backed off, cached values stay.
        clock.advance(TRANSPORT_READ_RECOVERY_SECONDS)
        for register in (
            REGISTER_EXTRACT_AIR_TEMPERATURE,
            REGISTER_SUPPLY_AIR_TEMPERATURE,
            REGISTER_HUMIDITY_EXTRACT_AIR,
            REGISTER_HUMIDITY_SUPPLY_AIR,
        ):
            unit.fail_read(register, AcknowledgeError())
        first_refusal = await client.read_room_state(_F, initial, _TEMPERATURES)
        reads_after_refusal = len(_reads(unit))
        backed_off = await client.read_room_state(_F, first_refusal, _TEMPERATURES)
        assert len(_reads(unit)) == reads_after_refusal
        assert backed_off.group_read_health == first_refusal.group_read_health
        assert first_refusal.absolute_humidity_extract_air == initial.absolute_humidity_extract_air
        assert first_refusal.absolute_humidity_supply_air == initial.absolute_humidity_supply_air
        assert backed_off.absolute_humidity_extract_air == initial.absolute_humidity_extract_air
        assert backed_off.absolute_humidity_supply_air == initial.absolute_humidity_supply_air

    async def test_refused_air_quality_read_leaves_the_temperatures_available(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        # The temperatures of an M-WRG-S/Z-T-F went unavailable with the
        # air-quality read they shared a read group with (HW-10).
        clock = _install_monotonic_clock(monkeypatch)
        unit.holding.update(
            {
                REGISTER_EXTRACT_AIR_TEMPERATURE: (
                    _float_words(19.3) + _float_words(6.9) + _float_words(11.7)
                ),
                REGISTER_SUPPLY_AIR_TEMPERATURE: _float_words(17.0),
            }
        )
        unit.fail_read(REGISTER_HUMIDITY_EXTRACT_AIR, AcknowledgeError())
        unit.fail_read(REGISTER_HUMIDITY_SUPPLY_AIR, AcknowledgeError())
        state = RoomState()
        for _ in range(2):
            state = await client.read_room_state(_S_F, state, _TEMPERATURES)
            clock.advance(60.0)
        state, outcome = await client.read_room(_S_F, state, _TEMPERATURES)

        assert state.extract_air_temperature == pytest.approx(19.3)
        assert state.outdoor_air_temperature == pytest.approx(6.9)
        assert state.exhaust_temperature == pytest.approx(11.7)
        assert state.supply_air_temperature == pytest.approx(17.0)
        assert state.read_health_for("air_quality").consecutive_failures == 3
        assert read_health.group_available(state, "temperature")
        assert not read_health.group_available(state, "air_quality")
        assert outcome.errors.keys() == {"air_quality"}
        assert read_health.job_read_failure(_S_F, outcome, _TEMPERATURES) is None

    async def test_fc_voc_profile_reads_temperatures_and_air_quality(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed_environment(
            unit,
            temps=(22.0, 5.5, 19.0),
            supply_temp=18.5,
            extract_aq=(44, 780, 420),
            supply_aq=(46, 850, 120),
        )

        state = await client.read_room_state(_FC_VOC, RoomState(), _TEMPERATURES)

        assert _reads(unit) == [(41000, 6), (41009, 2), (41006, 8)]
        expected = {
            "extract_air_temperature": 22.0,
            "outdoor_air_temperature": 5.5,
            "exhaust_temperature": 19.0,
            "supply_air_temperature": 18.5,
            "humidity_extract_air": 44,
            "humidity_supply_air": 46,
            "co2_extract_air": 780,
            "co2_supply_air": 850,
            "voc_extract_air": 420,
            "voc_supply_air": 120,
        }
        assert _values(state, expected) == expected

    async def test_co2_only_profile_does_not_read_supply_co2(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        # The -FC variants only carry an extract-air CO2 sensor (unit matrix).
        _seed_environment(
            unit,
            temps=(22.0, 5.5, 19.0),
            supply_temp=18.5,
            extract_aq=(44, 780),
            supply_aq=(46,),
        )
        unit.holding[REGISTER_CO2_SUPPLY_AIR] = [32767]

        state, outcome = await client.read_room(_FC, RoomState(), _TEMPERATURES)

        assert state.co2_extract_air == 780
        assert state.co2_supply_air is None
        assert "co2_supply_air" not in outcome.missing_sensor_values
        assert _reads(unit) == [(41000, 6), (41009, 2), (41006, 2), (41011, 1)]

    async def test_partial_nan_temperature_clears_missing_channels_without_failing_the_group(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        # Regression guard: a humidity-equipped M-WRG-S reporting NaN for
        # unfitted outdoor/supply temperature channels must keep its valid
        # extract/exhaust temperatures and derived sensors available.
        _seed_environment(
            unit,
            temps=(20.98, math.nan, 12.8),
            supply_temp=math.nan,
            extract_aq=(50,),
            supply_aq=(45,),
        )
        previous = RoomState(
            outdoor_air_temperature=5.5,
            supply_air_temperature=19.5,
            absolute_humidity_supply_air=7.1,
        )

        state, outcome = await client.read_room(_S_F, previous, _TEMPERATURES)

        assert state.extract_air_temperature == pytest.approx(20.98)
        assert state.exhaust_temperature == pytest.approx(12.8)
        assert state.outdoor_air_temperature is None
        assert state.supply_air_temperature is None
        assert state.humidity_extract_air == 50
        assert state.humidity_supply_air == 45
        assert state.absolute_humidity_extract_air == pytest.approx(9.139, abs=0.01)
        assert state.absolute_humidity_supply_air is None
        assert outcome.errors == {}
        health = state.read_health_for("temperature")
        assert health.consecutive_failures == 0
        assert health.last_error is None
        assert health.last_successful_read is not None
        assert read_health.group_available(state, "temperature") is True
        assert (
            read_health.data_health_stale(state, writes_unhealthy=False, has_writes=False) is False
        )

    @pytest.mark.parametrize("room", [_PLAIN, _F], ids=["plain", "sensor"])
    async def test_all_nan_temperatures_keep_previous_values_and_fail_the_group(
        self, client: MeltemModbusClient, unit: MockModbusUnit, room: RoomConfig
    ) -> None:
        plan = RefreshPlan.only(refresh_temperatures=True)
        unit.holding[REGISTER_EXTRACT_AIR_TEMPERATURE] = (
            _float_words(21.0) + _float_words(6.0) + _float_words(15.0)
        )
        unit.holding[REGISTER_SUPPLY_AIR_TEMPERATURE] = _float_words(19.5)
        initial = await client.read_room_state(room, RoomState(), plan)
        unit.holding[REGISTER_EXTRACT_AIR_TEMPERATURE] = (
            _float_words(math.nan) + _float_words(math.nan) + _float_words(math.nan)
        )
        unit.holding[REGISTER_SUPPLY_AIR_TEMPERATURE] = _float_words(math.nan)

        failed = await client.read_room_state(room, initial, plan)
        without_previous = await client.read_room_state(room, RoomState(), plan)

        assert without_previous.exhaust_temperature is None
        assert failed.exhaust_temperature == pytest.approx(15.0)
        if room is _F:
            assert failed.supply_air_temperature == pytest.approx(19.5)
        health = failed.read_health_for("temperature")
        assert health.consecutive_failures == 1
        assert (
            health.last_successful_read
            == initial.read_health_for("temperature").last_successful_read
        )
        assert health.last_error == "Invalid exhaust_temperature readback: None"
        assert health.last_error_timed_out is False

    async def test_infinite_temperature_fails_the_group_even_with_valid_siblings(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        plan = RefreshPlan.only(refresh_temperatures=True)
        unit.holding[REGISTER_EXTRACT_AIR_TEMPERATURE] = (
            _float_words(21.0) + _float_words(6.0) + _float_words(15.0)
        )
        unit.holding[REGISTER_SUPPLY_AIR_TEMPERATURE] = _float_words(19.5)
        initial = await client.read_room_state(_F, RoomState(), plan)
        unit.holding[REGISTER_OUTDOOR_AIR_TEMPERATURE] = _float_words(math.nan)
        unit.holding[REGISTER_SUPPLY_AIR_TEMPERATURE] = _float_words(math.inf)

        failed = await client.read_room_state(_F, initial, plan)

        assert failed.supply_air_temperature == pytest.approx(19.5)
        assert failed.outdoor_air_temperature == pytest.approx(6.0)
        health = failed.read_health_for("temperature")
        assert health.consecutive_failures == 1
        assert (
            health.last_successful_read
            == initial.read_health_for("temperature").last_successful_read
        )
        assert health.last_error == "Invalid supply_air_temperature readback: inf"
        assert health.last_error_timed_out is False

    async def test_partial_nan_temperature_preserves_sibling_component_modbus_error(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        plan = RefreshPlan.only(refresh_temperatures=True)
        previous = RoomState(outdoor_air_temperature=5.5, supply_air_temperature=19.5)
        unit.holding[REGISTER_EXTRACT_AIR_TEMPERATURE] = (
            _float_words(20.98) + _float_words(math.nan) + _float_words(12.8)
        )
        unit.fail_read(REGISTER_SUPPLY_AIR_TEMPERATURE, AcknowledgeError())

        failed_supply = await client.read_room_state(_S_F, previous, plan)
        supply_health = failed_supply.read_health_for("temperature")
        assert supply_health.consecutive_failures == 1
        assert supply_health.last_error is not None
        assert "Invalid " not in supply_health.last_error
        assert failed_supply.outdoor_air_temperature == pytest.approx(5.5)
        assert failed_supply.supply_air_temperature == pytest.approx(19.5)

        unit.fail_read(REGISTER_SUPPLY_AIR_TEMPERATURE, None)
        unit.holding[REGISTER_SUPPLY_AIR_TEMPERATURE] = _float_words(math.nan)
        unit.fail_read(REGISTER_EXTRACT_AIR_TEMPERATURE, AcknowledgeError())

        failed_block = await client.read_room_state(_S_F, previous, plan)
        block_health = failed_block.read_health_for("temperature")
        assert block_health.consecutive_failures == 1
        assert block_health.last_error is not None
        assert "Invalid " not in block_health.last_error
        assert failed_block.supply_air_temperature == pytest.approx(19.5)

    async def test_unexpected_none_on_non_temperature_register_fails_the_group(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        with patch.object(Airflow, "async_update", AsyncMock(return_value=None)):
            state, outcome = await client.read_room(_PLAIN, RoomState(), _FLOW)

        assert outcome.errors["flow"] == "Invalid extract_air_flow readback: None"
        assert state.read_health_for("flow").consecutive_failures == 1
        assert state.read_health_for("flow").last_successful_read is None

    async def test_hardware_sentinel_air_quality_values_become_unknown_without_failing_the_group(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed_environment(
            unit,
            temps=(22.0, 5.5, 19.0),
            supply_temp=18.5,
            extract_aq=(239, 32767, 32767),
            supply_aq=(239, 32767, 32767),
        )
        previous = RoomState(
            humidity_extract_air=44,
            humidity_supply_air=46,
            co2_extract_air=780,
            co2_supply_air=850,
            voc_extract_air=120,
            voc_supply_air=120,
        )

        state, outcome = await client.read_room(_FC_VOC, previous, _TEMPERATURES)

        # A placeholder means no reading, so the last value must not look current.
        assert state.humidity_extract_air is None
        assert state.humidity_supply_air is None
        assert state.co2_extract_air is None
        assert state.co2_supply_air is None
        assert state.voc_extract_air is None
        assert state.voc_supply_air is None
        assert outcome.missing_sensor_values == {
            "humidity_extract_air",
            "humidity_supply_air",
            "co2_extract_air",
            "co2_supply_air",
            "voc_extract_air",
            "voc_supply_air",
        }
        assert outcome.sensor_values == frozenset()
        # One sensor without a reading must not fail either air-quality or temperature health.
        assert state.exhaust_temperature == 19.0
        assert state.extract_air_temperature == 22.0
        for group in ("temperature", "air_quality"):
            health = state.read_health_for(group)
            assert health.consecutive_failures == 0
            assert health.last_error is None
            assert health.last_successful_read is not None

    async def test_one_sentinel_does_not_discard_the_valid_air_quality_values(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed_environment(
            unit,
            temps=(22.0, 5.5, 19.0),
            supply_temp=18.5,
            extract_aq=(45, 800, 400),
            supply_aq=(47, 800, 32767),
        )

        state, outcome = await client.read_room(_FC_VOC, RoomState(), _TEMPERATURES)

        assert state.humidity_extract_air == 45
        assert state.co2_extract_air == 800
        assert state.voc_extract_air == 400
        assert state.humidity_supply_air == 47
        assert state.co2_supply_air == 800
        assert state.voc_supply_air is None
        assert outcome.missing_sensor_values == {"voc_supply_air"}
        assert outcome.sensor_values == {
            "humidity_extract_air",
            "co2_extract_air",
            "voc_extract_air",
            "co2_supply_air",
            "humidity_supply_air",
        }
        assert state.read_health_for("temperature").consecutive_failures == 0
        assert state.read_health_for("air_quality").consecutive_failures == 0
        assert state.read_health_for("air_quality").last_error is None

    async def test_operating_hours_are_a_little_endian_uint32(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.holding[REGISTER_OPERATING_HOURS] = [5, 1]

        state = await client.read_room_state(
            _PLAIN, RoomState(), RefreshPlan.only(refresh_operating_hours=True)
        )

        assert state.operating_hours == 65541


# ---------------------------------------------------------------------------
#  Read health
# ---------------------------------------------------------------------------


class TestReadHealth:
    async def test_acknowledged_airflow_reads_back_off_without_touching_health(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, AcknowledgeError())

        first = await _read_flow(client)
        first_flow_health = first.read_health_for("flow")
        first_airflow_reads = _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2))
        assert first_airflow_reads == 1

        second = await _read_flow(client, first)

        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == first_airflow_reads
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == 2
        second_flow_health = second.read_health_for("flow")
        assert second_flow_health == first_flow_health
        assert second_flow_health.consecutive_failures == 1

    async def test_acknowledged_airflow_backoff_grows_and_clears_after_success(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = _install_monotonic_clock(monkeypatch)
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, AcknowledgeError())

        first = await _read_flow(client)
        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 1

        clock.advance(9.9)
        await _read_flow(client, first)
        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 1

        clock.advance(0.1)
        second = await _read_flow(client, first)
        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 2
        assert second.read_health_for("flow").consecutive_failures == 2

        # Second refusal doubles the pause to 20 s.
        clock.advance(19.9)
        await _read_flow(client, second)
        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 2

        clock.advance(0.1)
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, None)
        recovered = await _read_flow(client, second)
        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 3
        assert recovered.read_health_for("flow").consecutive_failures == 0
        assert recovered.read_health_for("flow").last_error is None

        # A later refusal starts back at the 10 s initial pause rather than 40 s.
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, AcknowledgeError())
        relapsed = await _read_flow(client, recovered)
        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 4
        clock.advance(10.0)
        await _read_flow(client, relapsed)
        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 5

    async def test_component_backoff_starts_when_poll_completes(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = _install_monotonic_clock(monkeypatch)
        original_read = unit.read_holding_registers
        attempts = 0

        async def slow_read(address: int, count: int) -> list[int]:
            nonlocal attempts
            if address == REGISTER_EXTRACT_AIR_FLOW:
                attempts += 1
                if attempts == 1:
                    clock.advance(15.0)
                raise AcknowledgeError()
            return await original_read(address, count)

        monkeypatch.setattr(unit, "read_holding_registers", slow_read)
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])

        first = await _read_flow(client)
        assert attempts == 1

        # Poll finished at t=115.0, so the 10 s pause lasts until t=125.0.
        clock.now = 124.9
        await _read_flow(client, first)
        assert attempts == 1

        clock.now = 125.0
        await _read_flow(client, first)
        assert attempts == 2

    async def test_unread_groups_are_not_recorded_as_fresh(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.holding[REGISTER_EXTRACT_AIR_TEMPERATURE] = (
            _float_words(20.0) + _float_words(5.0) + _float_words(21.0)
        )

        state, outcome = await client.read_room(_PLAIN, RoomState(), _TEMPERATURES)

        assert state.read_health_for("temperature").last_successful_read is not None
        assert state.read_health_for("air_quality").last_attempt is None
        assert state.read_health_for("air_quality").last_successful_read is None
        assert "air_quality" not in outcome.recorded_groups

    async def test_fan_level_entity_keys_still_read_mode_status(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        room = replace(_PLAIN, supported_entity_keys=frozenset({"supply_level", "extract_level"}))
        _seed(unit, mode=[MODE_MANUAL, 120, 0, 0, 0])

        state, outcome = await client.read_room(room, RoomState(), _FLOW)

        assert state.target_level == 60
        assert (REGISTER_MODE_STATUS, 7) in _reads(unit)
        assert "flow_control" in outcome.recorded_groups
        assert state.read_health_for("flow_control").last_successful_read is not None

    async def test_room_without_mode_entities_skips_mode_status_read(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        room = replace(
            _PLAIN, supported_entity_keys=frozenset({"extract_air_flow", "supply_air_flow"})
        )
        _seed(unit, flow=(45, 45), mode=[MODE_MANUAL, 120, 0, 0, 0])

        state, outcome = await client.read_room(room, RoomState(), _FLOW)

        assert _reads(unit) == [(REGISTER_EXTRACT_AIR_FLOW, 2)]
        assert state.supply_air_flow == 45
        assert state.target_level == 45
        assert outcome.attempted_groups == {"flow"}
        assert outcome.recorded_groups == {"flow"}
        assert state.read_health_for("flow_control").last_attempt is None
        assert state.read_health_for("intensive").last_attempt is None

    async def test_unanswered_flow_poll_preserves_target_and_readback(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, ModbusTimeoutError("silent"))
        previous = RoomState(
            extract_air_flow=30,
            supply_air_flow=30,
            operation_mode="manual",
            target_level=60,
            balanced_target_readback=60,
        )

        state = await _read_flow(client, previous)

        assert state.operation_mode == "manual"
        assert state.target_level == 60
        assert state.balanced_target_readback == 60

    async def test_mode_status_with_missing_fields_records_error(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(30, 30))
        with patch.object(ModeStatus, "async_update", AsyncMock(return_value=None)):
            state, outcome = await client.read_room(_PLAIN, RoomState(), _FLOW)

        for group in ("flow_control", "intensive"):
            health = state.read_health_for(group)
            assert health.last_error == "Invalid mode status readback"
            assert health.last_successful_read is None
            assert group not in outcome.unit_success_groups

    async def test_mode_status_generic_modbus_error_records_error_without_backoff_or_silence(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(30, 30))
        with patch.object(
            ModeStatus,
            "async_update",
            AsyncMock(side_effect=ModbusError("unexpected modbus error")),
        ):
            state, outcome = await client.read_room(_PLAIN, RoomState(), _FLOW)

        assert state.supply_air_flow == 30
        assert not client._mode_backoff.is_active((2, "mode_status"))
        for group in ("flow_control", "intensive"):
            health = state.read_health_for(group)
            assert health.last_error == "unexpected modbus error"
            assert group in outcome.errors

    async def test_other_modbus_exceptions_do_not_back_off_airflow_reads(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, _REJECTED)

        first = await _read_flow(client)
        second = await _read_flow(client, first)

        assert _reads(unit).count((REGISTER_EXTRACT_AIR_FLOW, 2)) == 2
        assert second.read_health_for("flow").consecutive_failures == 2

    async def test_airflow_health_tracks_failure_and_recovery(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])

        first = await _read_flow(client)
        assert first.supply_air_flow == 30
        first_health = first.read_health_for("flow")
        assert first_health.last_successful_read is not None
        assert first_health.consecutive_failures == 0
        assert first_health.last_error is None

        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, _REJECTED)
        failed = await _read_flow(client, first)
        assert failed.supply_air_flow == 30
        failed_health = failed.read_health_for("flow")
        assert failed_health.last_successful_read == first_health.last_successful_read
        assert failed_health.consecutive_failures == 1
        assert failed_health.last_error is not None

        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, None)
        recovered_health = (await _read_flow(client, failed)).read_health_for("flow")
        assert recovered_health.consecutive_failures == 0
        assert recovered_health.last_error is None

    async def test_control_settings_round_trip_and_recover(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.holding[REGISTER_HUMIDITY_STARTING_POINT] = [55, 10, 90, 800, 10, 90]
        unit.fail_read(REGISTER_HUMIDITY_STARTING_POINT, _REJECTED)

        failed = await client.read_room_state(
            _F, RoomState(humidity_starting_point=50), _CONTROL_SETTINGS
        )
        health = failed.read_health_for("control_settings")
        assert failed.humidity_starting_point == 50
        assert health.consecutive_failures == 1
        assert health.last_successful_read is None
        assert health.last_error is not None

        unit.fail_read(REGISTER_HUMIDITY_STARTING_POINT, None)
        recovered = await client.read_room_state(_F, failed, _CONTROL_SETTINGS)
        health = recovered.read_health_for("control_settings")
        assert recovered.humidity_starting_point == 55
        assert health.consecutive_failures == 0
        assert health.last_error is None

        unit.fail_read(REGISTER_HUMIDITY_STARTING_POINT, AcknowledgeError())
        refused = await client.read_room_state(_F, recovered, _CONTROL_SETTINGS)
        reads_after_refusal = len(_reads(unit))
        skipped = await client.read_room_state(_F, refused, _CONTROL_SETTINGS)
        assert len(_reads(unit)) == reads_after_refusal
        assert skipped.read_health_for("control_settings") == refused.read_health_for(
            "control_settings"
        )

        unit.fail_read(REGISTER_HUMIDITY_STARTING_POINT, None)
        assert await client.write_control_setting(_F, "humidity_starting_point", 70) == 70
        confirmed = await client.read_room_state(_F, refused, _CONTROL_SETTINGS)
        assert len(_reads(unit)) == reads_after_refusal + 1
        assert confirmed.humidity_starting_point == 70
        assert confirmed.read_health_for("control_settings").consecutive_failures == 0

    @pytest.mark.parametrize("error_type", [ModbusTimeoutError, ModbusProtocolError])
    async def test_no_answer_is_told_apart_from_an_exception_response(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        error_type: type[ModbusTimeoutError | ModbusProtocolError],
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        first = await _read_flow(client)

        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, _REJECTED)
        refused = (await _read_flow(client, first)).read_health_for("flow")
        assert refused.last_error is not None
        assert refused.last_error_timed_out is False

        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, error_type("no valid response"))
        silent = (await _read_flow(client, first)).read_health_for("flow")
        assert silent.last_error is not None
        assert silent.last_error_timed_out is True

    @pytest.mark.parametrize("error_type", [ModbusTimeoutError, ModbusProtocolError])
    async def test_unanswered_airflow_skips_mode_reads(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        error_type: type[ModbusTimeoutError | ModbusProtocolError],
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, error_type("no valid response"))

        state = await _read_flow(client)

        assert _reads(unit) == [(REGISTER_EXTRACT_AIR_FLOW, 2)]
        assert not [event for event in unit.read_events if event.register_type == "input"]
        for group in ("flow", "flow_control", "intensive"):
            health = state.read_health_for(group)
            assert health.last_error is not None
            assert health.last_error_timed_out is True

    async def test_airflow_timeout_does_not_recount_backed_off_mode(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = _install_monotonic_clock(monkeypatch)
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        first = await _read_flow(client)
        unit.fail_read(REGISTER_MODE_STATUS, IllegalDataAddressError())
        refused = await _read_flow(client, first)
        mode_health = refused.read_health_for("flow_control")
        intensive_health = refused.read_health_for("intensive")
        mode_reads = _reads(unit).count((REGISTER_MODE_STATUS, 7))

        # Wait until just before the 30 s mode backoff ends, then trigger a 5 s read quarantine.
        clock.advance(28.0)
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, ModbusTimeoutError("silent"))
        failed = await _read_flow(client, refused)
        failed = await _read_flow(client, failed)

        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == mode_reads
        assert failed.read_health_for("flow_control") == mode_health
        assert failed.read_health_for("intensive") == intensive_health
        assert failed.read_health_for("flow").consecutive_failures == 1

        # Past the mode backoff, the active read quarantine still suppresses polling.
        clock.advance(3.0)
        unit.fail_read(REGISTER_MODE_STATUS, None)
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, None)
        still_quarantined = await _read_flow(client, failed)
        assert still_quarantined.group_read_health == failed.group_read_health
        assert client.read_quarantined(_PLAIN.slave)

        # Once the quarantine ends, both airflow and mode recover.
        clock.advance(TRANSPORT_READ_RECOVERY_SECONDS - 3.0)
        recovered = await _read_flow(client, still_quarantined)
        assert not client.read_quarantined(_PLAIN.slave)
        for group in ("flow", "flow_control", "intensive"):
            assert recovered.read_health_for(group).consecutive_failures == 0

    async def test_mode_status_acknowledge_error_uses_short_10s_backoff(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = _install_monotonic_clock(monkeypatch)
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        first = await _read_flow(client)
        unit.fail_read(REGISTER_MODE_STATUS, AcknowledgeError())
        await _read_flow(client, first)
        mode_reads = _reads(unit).count((REGISTER_MODE_STATUS, 7))

        # Still backed off at 9 s (short 10 s backoff, not 30 s).
        clock.advance(9.0)
        await _read_flow(client, first)
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == mode_reads

        # Recovers as soon as the 10 s short backoff expires.
        clock.advance(1.5)
        unit.fail_read(REGISTER_MODE_STATUS, None)
        recovered = await _read_flow(client, first)
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == mode_reads + 1
        assert recovered.read_health_for("flow_control").consecutive_failures == 0

    async def test_rf_last_seen_age_0xffff_maps_to_none(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
    ) -> None:
        _seed(unit)
        unit.holding[REGISTER_RF_LAST_SEEN_AGE] = 0xFFFF
        unit.holding[REGISTER_RF_COMM_STATUS] = 0

        state = await client.read_room_state(
            _PLAIN, refresh_plan=RefreshPlan.only(refresh_status=True)
        )

        assert state.rf_last_seen_age_seconds is None
        assert state.rf_comm_status is False

    async def test_exception_and_timeout_in_one_group_still_prove_a_response(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        room = replace(
            _F, supported_entity_keys=frozenset({"exhaust_temperature", "supply_air_temperature"})
        )
        unit.fail_read(REGISTER_EXTRACT_AIR_TEMPERATURE, IllegalDataAddressError())
        unit.fail_read(REGISTER_SUPPLY_AIR_TEMPERATURE, ModbusTimeoutError("silent"))

        state, outcome = await client.read_room(room, RoomState(), _TEMPERATURES)

        health = state.read_health_for("temperature")
        assert health.last_error_timed_out
        assert outcome.answered
        assert not outcome.value_groups
        assert outcome.recorded_groups == {"temperature"}
        assert outcome.errors.keys() == {"temperature"}
        assert not read_health.job_read_unanswered(room, outcome, _TEMPERATURES)
        failure = read_health.job_read_failure(room, outcome, _TEMPERATURES)
        assert failure is not None
        assert not failure.link_failure

    async def test_exception_response_before_timed_out_retry_is_not_lost(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        room = replace(_F, supported_entity_keys=frozenset({"exhaust_temperature"}))
        monkeypatch.setattr(
            unit,
            "read_holding_registers",
            AsyncMock(side_effect=[GatewayTargetError(), ModbusTimeoutError("silent")]),
        )

        state, outcome = await client.read_room(room, RoomState(), _TEMPERATURES)

        health = state.read_health_for("temperature")
        assert health.last_error_timed_out
        assert outcome.answered
        assert not outcome.value_groups
        assert not read_health.job_read_unanswered(room, outcome, _TEMPERATURES)

    async def test_quarantined_component_poll_is_skipped_without_attempt_or_error(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.fail_read(REGISTER_EXTRACT_AIR_FLOW, ReadQuarantinedError("paused"))
        unit.fail_read(REGISTER_MODE_STATUS, ReadQuarantinedError("paused"))
        previous = RoomState(supply_air_flow=30, operation_mode="manual")

        state, outcome = await client.read_room(_PLAIN, previous, _FLOW)

        assert state == previous
        assert not outcome.attempted_groups
        assert not outcome.recorded_groups
        assert not outcome.errors
        assert not read_health.job_read_attempted(_PLAIN, outcome, _FLOW)
        assert not read_health.job_read_unanswered(_PLAIN, outcome, _FLOW)

    async def test_quarantined_mode_read_is_skipped_without_failing_mode_groups(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(40, 40))
        unit.fail_read(REGISTER_MODE_STATUS, ReadQuarantinedError("paused"))

        state, outcome = await client.read_room(_PLAIN, RoomState(), _FLOW)

        assert state.supply_air_flow == 40
        assert outcome.attempted_groups == {"flow"}
        assert outcome.recorded_groups == {"flow"}
        assert not outcome.errors
        assert state.read_health_for("flow_control").last_attempt is None
        assert state.read_health_for("intensive").last_attempt is None


# ---------------------------------------------------------------------------
#  Airflow targets
# ---------------------------------------------------------------------------


class TestAirflowTargets:
    async def test_balanced_target_uses_the_scaled_readback(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(65, 65), mode=[MODE_MANUAL, 120, 0, 0, 0])

        state = await _read_flow(client, RoomState(target_level=30))

        assert state.target_level == 60
        assert state.balanced_target_readback is None
        assert state.extract_target_level is None

    @pytest.mark.parametrize(
        ("status_level", "expected_target"),
        [(203, 30), (204, 40), (206, 60), (210, 100)],
    )
    async def test_balanced_app_encoded_status_is_not_an_exact_target_readback(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        status_level: int,
        expected_target: int,
    ) -> None:
        _seed(unit, flow=(60, 60), mode=[MODE_MANUAL, status_level, 0, 0, 0])

        state = await _read_flow(client)

        assert state.target_level == expected_target
        assert state.balanced_target_readback is None
        assert state.preset_mode is None

    async def test_balanced_target_confirmation_reads_only_set_register_41121(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.holding[REGISTER_CURRENT_LEVEL] = [130]

        target = await client.read_balanced_target_readback(_PLAIN)

        assert target == 65
        assert _reads(unit) == [(REGISTER_CURRENT_LEVEL, 1)]

    @pytest.mark.parametrize("raw_level", [PRESET_MODE_CODE_HIGH, 204])
    async def test_balanced_target_confirmation_ignores_non_airflow_codes(
        self, client: MeltemModbusClient, unit: MockModbusUnit, raw_level: int
    ) -> None:
        unit.holding[REGISTER_CURRENT_LEVEL] = [raw_level]

        assert await client.read_balanced_target_readback(_PLAIN) is None

    async def test_balanced_target_confirmation_reports_a_refused_register(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        unit.fail_read(REGISTER_CURRENT_LEVEL, _REJECTED)

        with pytest.raises(MeltemModbusError, match="balanced airflow target register 41121"):
            await client.read_balanced_target_readback(_PLAIN)

    @pytest.mark.parametrize(
        ("profile", "status_level", "flow", "expected_target"),
        [
            ("ii_plain", 211, (60, 60), 60),
            ("s_plain", 210, (97, 97), 97),
        ],
    )
    async def test_balanced_app_encoded_status_respects_profile_limit(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        profile: str,
        status_level: int,
        flow: tuple[int, int],
        expected_target: int,
    ) -> None:
        _seed(unit, flow=flow, mode=[MODE_MANUAL, status_level, 0, 0, 0])

        state = await _read_flow(client, room=replace(_PLAIN, profile=profile))

        assert state.target_level == expected_target
        assert state.balanced_target_readback is None

    async def test_target_falls_back_to_balanced_airflow(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(65, 65))
        _reject_mode_status_read(unit)

        state = await _read_flow(client, RoomState(target_level=30))

        assert state.target_level == 65
        assert state.balanced_target_readback is None
        assert state.extract_target_level is None

    @pytest.mark.parametrize("previous_target", [None, 55])
    async def test_target_is_cleared_when_airflows_diverge(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        previous_target: int | None,
    ) -> None:
        _seed(unit, flow=(30, 40))
        _reject_mode_status_read(unit)

        state = await _read_flow(client, RoomState(target_level=previous_target))

        assert state.target_level is None

    async def test_mode_status_supplies_the_targets_without_extra_reads(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 120, 0, 0, 0])
        manual = await _read_flow(
            client, RoomState(operation_mode="manual", extract_target_level=60)
        )

        _seed(unit, mode=[MODE_UNBALANCED, 120, 120, 0, 0])
        unbalanced = await _read_flow(client, RoomState(operation_mode="unbalanced"))

        assert manual.target_level == 60
        assert manual.extract_target_level is None
        assert unbalanced.extract_target_level == 60
        for state in (manual, unbalanced):
            for group in ("flow_control", "intensive"):
                health = state.read_health_for(group)
                assert health.consecutive_failures == 0
                assert health.last_successful_read == health.last_attempt
                assert health.last_error is None
        assert (
            _reads(unit)
            == [
                (REGISTER_EXTRACT_AIR_FLOW, 2),
                (REGISTER_MODE_STATUS, 7),
            ]
            * 2
        )

    @pytest.mark.parametrize("profile", sorted(PROFILE_METADATA))
    async def test_every_supported_profile_uses_the_status_map(
        self, client: MeltemModbusClient, unit: MockModbusUnit, profile: str
    ) -> None:
        unit.holding[REGISTER_EXTRACT_AIR_FLOW] = [30, 30]
        unit.holding[REGISTER_MODE_STATUS] = [MODE_MANUAL, 229, 0, 0, 0, 0, 0]

        state = await _read_flow(client, room=replace(_PLAIN, profile=profile))

        assert state.operation_mode == "manual"
        assert state.preset_mode == "medium"
        assert _reads(unit) == [
            (REGISTER_EXTRACT_AIR_FLOW, 2),
            (REGISTER_MODE_STATUS, 7),
        ]

    async def test_current_mode_status_clears_old_set_register_read_failures(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 229, 0, 0, 0])
        previous = RoomState()
        for group in ("flow_control", "intensive"):
            previous = previous.with_read_health(
                group,
                ReadHealth(
                    last_attempt=dt_util.utcnow(),
                    consecutive_failures=3,
                    last_error="holding block read at address 41120 returned 0x05",
                ),
            )

        state = await _read_flow(client, previous)

        assert state.operation_mode == "manual"
        assert state.preset_mode == "medium"
        assert state.intensive_active is False
        for group in ("flow_control", "intensive"):
            health = state.read_health_for(group)
            assert health.consecutive_failures == 0
            assert health.last_successful_read == health.last_attempt
            assert health.last_error is None

    async def test_unbalanced_app_preset_targets_decode_to_airflow(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(30, 0), mode=[MODE_UNBALANCED, 0, 203, 0, 0])

        state = await _read_flow(client, RoomState(operation_mode="unbalanced"))

        assert state.target_level == 0
        assert state.extract_target_level == 30

    @pytest.mark.parametrize(
        ("room", "supply_target"),
        [
            pytest.param(_PLAIN, 34, id="m-wrg-ii"),
            pytest.param(_S_PLAIN, 33, id="m-wrg-s"),
        ],
    )
    async def test_unbalanced_mode_status_decodes_supply_and_extract(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        room: RoomConfig,
        supply_target: int,
    ) -> None:
        unit.holding[REGISTER_EXTRACT_AIR_FLOW] = [30, 34]
        unit.holding[REGISTER_MODE_STATUS] = [MODE_UNBALANCED, 68, 203, 0, 0, 0, 0]

        state = await _read_flow(client, RoomState(), room)

        assert state.operation_mode == "unbalanced"
        assert state.target_level == supply_target
        assert state.extract_target_level == 30
        assert state.preset_mode is None
        assert state.intensive_active is False

    async def test_quick_mode_code_is_not_decoded_as_an_unbalanced_target(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        """227..230 share the >200 range but decode far above the rated airflow."""
        _seed(unit, flow=(30, 0), mode=[MODE_UNBALANCED, 229, 229, 0, 0])

        state = await _read_flow(client, RoomState(operation_mode="unbalanced"))

        assert state.target_level is None
        assert state.extract_target_level is None

    @pytest.mark.parametrize(
        ("mode_value", "expected_mode"),
        [
            (MODE_HUMIDITY_CONTROL_VALUE, "humidity_control"),
            (MODE_CO2_CONTROL_VALUE, "co2_control"),
            (MODE_AUTOMATIC_VALUE, "automatic"),
        ],
    )
    @pytest.mark.parametrize("room", [_FC, _S_FC], ids=["m-wrg-ii", "m-wrg-s"])
    async def test_sensor_mode_selector_is_not_decoded_as_a_target(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        mode_value: int,
        expected_mode: str,
        room: RoomConfig,
    ) -> None:
        """41121 carries 112/144/16 there, which would scale to 56/72/8 m3/h."""
        _seed(unit, flow=(24, 24), mode=[MODE_SENSOR_CONTROL, mode_value, 0, 0, 0])

        state = await _read_flow(client, room=room)

        assert state.operation_mode == expected_mode
        # Derived from the measured airflow, not from the mode selector.
        assert state.target_level == 24

    async def test_unbalanced_unit_without_mode_reads_keeps_both_targets(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(40, 60))
        _reject_mode_status_read(unit)

        state = await _read_flow(
            client,
            RoomState(operation_mode="unbalanced", target_level=60, extract_target_level=40),
        )

        assert state.operation_mode == "unbalanced"
        assert state.target_level == 60
        assert state.extract_target_level == 40
        assert state.read_health_for("flow_control").last_error is not None


# ---------------------------------------------------------------------------
#  Optional mode reads and their backoff
# ---------------------------------------------------------------------------


class TestModeReadBackoff:
    async def test_failed_status_block_is_backed_off(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit)
        _reject_mode_status_read(unit)

        first = await _read_flow(client)
        first_health = first.read_health_for("flow_control")
        second = await _read_flow(client, first)

        assert first.target_level == 30
        assert second.target_level == 30
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == 1
        assert second.read_health_for("flow_control") == first_health

    async def test_backed_off_status_is_retried_after_the_pause(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = _install_monotonic_clock(monkeypatch)
        _seed(unit)
        _reject_mode_status_read(unit)
        first = await _read_flow(client)

        clock.advance(29.9)
        await _read_flow(client, first)
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == 1

        clock.advance(0.1)
        await _read_flow(client, first)
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == 2

    @pytest.mark.parametrize("error_type", [ModbusTimeoutError, ModbusProtocolError])
    async def test_unanswered_mode_reads_do_not_start_backoff(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
        error_type: type[ModbusTimeoutError | ModbusProtocolError],
    ) -> None:
        """Only refused registers (HW-4) start the optional mode backoff."""
        clock = _install_monotonic_clock(monkeypatch)
        _seed(unit, mode=[MODE_MANUAL, 60, 0, 0, 0])
        unit.fail_read(REGISTER_MODE_STATUS, error_type("no valid response"))

        state = await _read_flow(client, RoomState(operation_mode="manual"))

        assert _reads(unit) == [
            (REGISTER_EXTRACT_AIR_FLOW, 2),
            (REGISTER_MODE_STATUS, 7),
        ]
        assert state.operation_mode == "manual"
        assert state.read_health_for("flow").consecutive_failures == 0
        assert state.read_health_for("flow_control").consecutive_failures == 1
        assert state.read_health_for("flow_control").last_error_timed_out is True

        # Once the 5 s read quarantine ends, mode_status is retried immediately (no 30 s backoff).
        clock.advance(TRANSPORT_READ_RECOVERY_SECONDS)
        retried = await _read_flow(client, state)
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == 2
        assert retried.read_health_for("flow_control").consecutive_failures == 2

    async def test_mode_backoff_doubles_and_caps_at_five_minutes(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = _install_monotonic_clock(monkeypatch)
        _seed(unit)
        _reject_mode_status_read(unit)

        state = RoomState()
        for expected_reads, pause_seconds in enumerate(
            (30.0, 60.0, 120.0, 240.0, 300.0, 300.0), start=1
        ):
            state = await _read_flow(client, state)
            assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == expected_reads
            clock.advance(pause_seconds - 0.1)
            state = await _read_flow(client, state)
            assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == expected_reads
            clock.advance(0.1)

    def test_backoff_caps_the_failure_counter(self, monkeypatch: pytest.MonkeyPatch) -> None:
        clock = _install_monotonic_clock(monkeypatch)
        backoff = _ReadBackoff()
        key = (2, "mode_status")

        for _ in range(1100):
            backoff.mark_failure(key)

        clock.advance(299.9)
        assert backoff.is_active(key)
        clock.advance(0.1)
        assert not backoff.is_active(key)

    async def test_successful_write_clears_the_backoff(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit)
        _reject_mode_status_read(unit)
        first = await _read_flow(client)
        await _read_flow(client, first)
        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == 1

        unit.fail_read(REGISTER_MODE_STATUS, None)
        await client.write_level(_PLAIN, 40)
        recovered = await _read_flow(client, first)

        assert _reads(unit).count((REGISTER_MODE_STATUS, 7)) == 2
        assert recovered.read_health_for("flow_control").consecutive_failures == 0
        assert recovered.read_health_for("flow_control").last_error is None


# ---------------------------------------------------------------------------
#  Operating mode, presets, and intensive
# ---------------------------------------------------------------------------


class TestModeDecoding:
    @pytest.mark.parametrize(
        ("raw_submode", "expected_mode"),
        [(48, "automatic"), (176, "co2_control"), (80, "automatic"), (208, "co2_control")],
    )
    async def test_raw_mode_status_is_preserved_before_normalization(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        raw_submode: int,
        expected_mode: str | None,
    ) -> None:
        _seed(unit, flow=(30, 30))
        unit.holding[REGISTER_MODE_STATUS] = [MODE_SENSOR_CONTROL, raw_submode, 0, 0, 0, 0, 0]

        state = await _read_flow(client, room=_FC)
        assert state.operation_mode == expected_mode
        assert state.mode_status_raw == (MODE_SENSOR_CONTROL, raw_submode, 0, 0, 0, 0, 0)
        assert _reads(unit) == [(41020, 2), (41100, 7)]

        unit.fail_read(REGISTER_MODE_STATUS, _REJECTED)
        failed = await _read_flow(client, state, _FC)
        assert failed.mode_status_raw == state.mode_status_raw
        assert failed.read_health_for("flow_control").last_error is not None

    @pytest.mark.parametrize(
        ("flow", "block", "previous", "expected_preset"),
        [
            pytest.param(
                (30, 30),
                [MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0, 0, 0],
                RoomState(operation_mode="manual"),
                "medium",
                id="app-code",
            ),
            pytest.param(
                (60, 60),
                [MODE_MANUAL, PRESET_MODE_CODE_HIGH, 0, 0, 0],
                RoomState(operation_mode="manual"),
                "high",
                id="high-preset",
            ),
            pytest.param(
                (50, 0),
                [MODE_UNBALANCED, 0, 205, 0, 0],
                RoomState(operation_mode="unbalanced"),
                "extract_only",
                id="extract-only-from-the-unbalanced-code",
            ),
            pytest.param(
                (0, 50),
                [MODE_UNBALANCED, 205, 0, 0, 0],
                RoomState(operation_mode="unbalanced"),
                "supply_only",
                id="supply-only-from-the-unbalanced-code",
            ),
            pytest.param(
                (30, 30),
                [MODE_MANUAL, 227, 0, 0, 0],
                RoomState(preset_mode="medium"),
                "medium",
                id="intensive-code-in-a-full-read-keeps-the-base-preset",
            ),
            pytest.param(
                (30, 30),
                [MODE_MANUAL, PRESET_MODE_CODE_LOW, 0, 0, 0],
                RoomState(preset_mode="intensive"),
                "low",
                id="cleared-shadow-registers-give-the-base-preset",
            ),
        ],
    )
    async def test_preset_is_decoded_from_the_mode_block(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        flow: tuple[int, int],
        block: list[int],
        previous: RoomState,
        expected_preset: str,
    ) -> None:
        _seed(unit, flow=flow, mode=block)

        state = await _read_flow(client, previous)

        assert state.preset_mode == expected_preset
        assert state.balanced_target_readback is None

    async def test_raw_200_is_not_misdecoded_as_extract_only(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, flow=(100, 0), mode=[MODE_UNBALANCED, 0, 200, 0, 0])

        state = await _read_flow(
            client, RoomState(operation_mode="unbalanced", preset_mode="extract_only")
        )

        assert state.extract_target_level == 100
        assert state.preset_mode is None

    async def test_preset_clears_in_automatic_mode(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, mode=[MODE_SENSOR_CONTROL, MODE_AUTOMATIC_VALUE, 0, 0, 0])

        state = await _read_flow(client, RoomState(operation_mode="manual", preset_mode="low"), _FC)

        assert state.operation_mode == "automatic"
        assert state.preset_mode is None

    @pytest.mark.parametrize(
        ("raw_level", "flow"),
        [
            pytest.param(0, (0, 0), id="stopped-zero"),
            pytest.param(120, (60, 60), id="nonzero-raw-level-while-spinning-down"),
            pytest.param(230, (60, 60), id="preset-code-while-spinning-down"),
        ],
    )
    async def test_off_mode_is_decoded(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        raw_level: int,
        flow: tuple[int, int],
    ) -> None:
        _seed(unit, flow=flow, mode=[MODE_OFF, raw_level, 0, 0, 0])

        state = await _read_flow(client, RoomState(operation_mode="manual", target_level=60))

        assert state.operation_mode == "off"
        assert state.target_level == 0
        assert state.extract_target_level is None
        assert state.preset_mode is None

    async def test_missing_mode_read_during_intensive_preserves_base_state(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        previous = RoomState(
            operation_mode="manual",
            target_level=40,
            balanced_target_readback=45,
            preset_mode=None,
            intensive_active=True,
            mode_status_raw=(0, 0, 0),
        )
        _seed(unit, flow=(80, 80))
        _reject_mode_status_read(unit)

        state = await _read_flow(client, previous)

        assert state.extract_air_flow == 80
        assert state.supply_air_flow == 80
        assert state.operation_mode == "manual"
        assert state.target_level == 40
        assert state.balanced_target_readback == 45
        assert state.preset_mode is None
        assert state.intensive_active is True
        assert state.mode_status_raw == (0, 0, 0)

    @pytest.mark.parametrize(
        "block",
        [
            pytest.param([MODE_MANUAL, 229, 0, MODE_MANUAL, 227], id="observed-0-0-0"),
            pytest.param([MODE_MANUAL, 227, 0, 0, 0], id="community-3-227"),
        ],
    )
    @pytest.mark.parametrize(
        "previous",
        [
            pytest.param(
                RoomState(
                    operation_mode="manual",
                    target_level=30,
                    balanced_target_readback=30,
                    preset_mode="medium",
                ),
                id="known-base",
            ),
            pytest.param(RoomState(), id="unknown-base"),
        ],
    )
    async def test_intensive_status_keeps_the_last_known_base(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        block: list[int],
        previous: RoomState,
    ) -> None:
        _seed(unit, flow=(100, 100), mode=block)

        state = await _read_flow(client, previous)

        base = {
            name: getattr(previous, name)
            for name in (
                "operation_mode",
                "target_level",
                "balanced_target_readback",
                "extract_target_level",
                "preset_mode",
            )
        }
        assert _values(state, base) == base
        assert state.intensive_active is True

    async def test_inactive_intensive_is_reported_as_false(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed(unit, mode=[MODE_MANUAL, 229, 0, 0, 0])

        state = await _read_flow(client, RoomState(intensive_active=True))

        assert state.intensive_active is False

    async def test_medium_intensive_medium_does_not_flip_to_high(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        state = RoomState()
        for block in (
            [MODE_MANUAL, 229, 0, 0, 0],
            [MODE_MANUAL, 229, 0, MODE_MANUAL, 227],
            [MODE_MANUAL, 229, 0, 0, 0],
        ):
            _seed(unit, mode=block)
            state = await _read_flow(client, state)

        assert state.preset_mode == "medium"

    @pytest.mark.parametrize(("room", "max_airflow"), [(_PLAIN, 100), (_S_PLAIN, 97)])
    def test_airflow_scaling_roundtrips_every_level(
        self, room: RoomConfig, max_airflow: int
    ) -> None:
        for level in range(max_airflow + 1):
            raw = scale_airflow_to_raw(room, level)
            assert 0 <= raw <= 200
            assert scale_raw_level_to_airflow(room, raw) == level

    def test_negative_raw_target_levels_are_rejected(self) -> None:
        state = apply_mode_read(_PLAIN, RoomState(), ModeRead(MODE_UNBALANCED, -5, -1))
        assert state.target_level is None
        assert state.extract_target_level is None

    @pytest.mark.parametrize(
        ("block", "expected_mode", "expected_scheduler"),
        [
            pytest.param(
                ModeRead(MODE_MANUAL, PRESET_MODE_CODE_INTERVAL, 0, 0, 0, 0, 1),
                "interval",
                True,
                id="interval-scheduler-active",
            ),
            pytest.param(
                ModeRead(MODE_SENSOR_CONTROL, MODE_TEMPERATURE_PROGRAM_VALUE, 0, 0, 0, 0, 3),
                "temperature_program",
                False,
                id="temperature-program-scheduler-inactive",
            ),
            pytest.param(
                ModeRead(MODE_MANUAL, PRESET_MODE_CODE_NIGHT, 0, 0, 0, 0, 2),
                "night_ventilation",
                True,
                id="night-ventilation-scheduler-2",
            ),
            pytest.param(
                ModeRead(MODE_MANUAL, PRESET_MODE_CODE_LOW, 0, 0, 0, 0, 4),
                "manual",
                True,
                id="low-scheduler-4",
            ),
            pytest.param(
                ModeRead(MODE_OFF, 0, 0, 0, 0, 0, 0),
                "off",
                False,
                id="off-scheduler-none",
            ),
        ],
    )
    def test_app_programs_and_scheduler_state_decode(
        self,
        block: ModeRead,
        expected_mode: str,
        expected_scheduler: bool,
    ) -> None:
        state = apply_mode_read(_PLAIN, RoomState(extract_air_flow=30, supply_air_flow=30), block)
        assert state.operation_mode == expected_mode
        assert state.time_program_active is expected_scheduler
        assert state.intensive_active is False
        assert state.external_override_active is False

    def test_external_override_preserves_base_state_and_handles_missing_read(self) -> None:
        base = RoomState(
            operation_mode="manual",
            target_level=30,
            balanced_target_readback=30,
            preset_mode="medium",
        )
        overridden = apply_mode_read(_PLAIN, base, ModeRead(0, 0, 0, 12, 60, 0, 1))
        assert overridden.intensive_active is False
        assert overridden.external_override_active is True
        assert overridden.time_program_active is True
        assert overridden.operation_mode == "manual"
        assert overridden.target_level == 30
        assert overridden.preset_mode == "medium"

        # A missing mode read during external override leaves the preserved base untouched.
        assert apply_mode_read(_PLAIN, overridden, None) == overridden

    @pytest.mark.parametrize(
        ("room", "base_state", "expected"),
        [
            pytest.param(_PLAIN, None, CLEAR_INTENSIVE, id="no-base-state"),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="manual", preset_mode="low"),
                (*CLEAR_INTENSIVE, ("mode", MODE_MANUAL), ("current_level", PRESET_MODE_CODE_LOW)),
                id="preset-low",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="manual", preset_mode="intensive", target_level=40),
                (*CLEAR_INTENSIVE, ("mode", MODE_MANUAL), ("current_level", 80)),
                id="ignores-intensive-preset-uses-manual-target",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="manual", preset_mode="extract_only", target_level=0),
                (*CLEAR_INTENSIVE, ("mode", MODE_OFF), ("current_level", 0)),
                id="unknown-preset-code-manual-zero-maps-off",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="off"),
                (*CLEAR_INTENSIVE, ("mode", MODE_OFF), ("current_level", 0)),
                id="off",
            ),
            pytest.param(
                _FC,
                RoomState(operation_mode="humidity_control"),
                (
                    *CLEAR_INTENSIVE,
                    ("mode", MODE_SENSOR_CONTROL),
                    ("current_level", MODE_HUMIDITY_CONTROL_VALUE),
                ),
                id="sensor-control-supported",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="humidity_control"),
                CLEAR_INTENSIVE,
                id="sensor-control-unsupported-on-plain",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="interval"),
                (
                    *CLEAR_INTENSIVE,
                    ("mode", MODE_MANUAL),
                    ("current_level", PRESET_MODE_CODE_INTERVAL),
                ),
                id="interval-program",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="temperature_program"),
                (
                    *CLEAR_INTENSIVE,
                    ("mode", MODE_SENSOR_CONTROL),
                    ("current_level", MODE_TEMPERATURE_PROGRAM_VALUE),
                ),
                id="temperature-program",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="night_ventilation"),
                (
                    *CLEAR_INTENSIVE,
                    ("mode", MODE_MANUAL),
                    ("current_level", PRESET_MODE_CODE_NIGHT),
                ),
                id="night-ventilation-program",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="unbalanced", target_level=30, extract_target_level=60),
                (
                    *CLEAR_INTENSIVE,
                    ("mode", MODE_UNBALANCED),
                    ("current_level", 60),
                    ("extract_target_level", 120),
                ),
                id="unbalanced-known-targets",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="unbalanced", target_level=30, extract_target_level=None),
                CLEAR_INTENSIVE,
                id="unbalanced-missing-extract",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="manual", target_level=30, balanced_target_readback=35),
                (*CLEAR_INTENSIVE, ("mode", MODE_MANUAL), ("current_level", 70)),
                id="manual-prefers-exact-readback",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode="manual", target_level=None),
                CLEAR_INTENSIVE,
                id="manual-unknown-target",
            ),
            pytest.param(
                _PLAIN,
                RoomState(operation_mode=None),
                CLEAR_INTENSIVE,
                id="unknown-mode",
            ),
        ],
    )
    def test_clear_intensive_writes_covers_every_base_mode(
        self,
        room: RoomConfig,
        base_state: RoomState | None,
        expected: tuple[tuple[str, int], ...],
    ) -> None:
        assert clear_intensive_writes(room, base_state) == expected


class TestMeltemGatewayMissingRegisterErrors:
    async def test_none_component_values_raise_protocol_error(
        self, link: MockModbusConnection
    ) -> None:
        gateway = MeltemGateway(link.for_unit(1))

        with (
            patch.object(gateway.rf_statistics, "async_update", AsyncMock()),
            pytest.raises(ModbusProtocolError, match="RF counters"),
        ):
            await gateway.async_read_rf_statistics()

        with (
            patch.object(gateway.mac, "async_update", AsyncMock()),
            pytest.raises(ModbusProtocolError, match="MAC registers"),
        ):
            await gateway.async_read_mac()

        with (
            patch.object(gateway.uptime, "async_update", AsyncMock()),
            pytest.raises(ModbusProtocolError, match="uptime register"),
        ):
            await gateway.async_read_uptime()

        with (
            patch.object(gateway.utc_clock, "async_update", AsyncMock()),
            pytest.raises(ModbusProtocolError, match="no valid time"),
        ):
            await gateway.async_read_utc_clock()
