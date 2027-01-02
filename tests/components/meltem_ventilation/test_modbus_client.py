"""Tests for how MeltemModbusClient reads gateway blocks, request shapes, and measured values."""

from __future__ import annotations

import math
from dataclasses import replace
from unittest.mock import AsyncMock, patch

import pytest
from modbus_connection import (
    AcknowledgeError,
    ModbusProtocolError,
    ModbusTimeoutError,
)
from modbus_connection.mock import MockModbusConnection, MockModbusUnit, WriteEvent

from custom_components.meltem_ventilation import read_health
from custom_components.meltem_ventilation.const import (
    CO2_PROFILES,
    REGISTER_CO2_EXTRACT_AIR,
    REGISTER_CO2_SUPPLY_AIR,
    REGISTER_EXHAUST_AIR_TEMPERATURE,
    REGISTER_EXTRACT_AIR_TEMPERATURE,
    REGISTER_GATEWAY_UPTIME,
    REGISTER_GATEWAY_UTC_CLOCK,
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_STARTING_POINT,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_MODE_STATUS,
    REGISTER_OPERATING_HOURS,
    REGISTER_OUTDOOR_AIR_TEMPERATURE,
    REGISTER_SUPPLY_AIR_TEMPERATURE,
    TRANSPORT_READ_RECOVERY_SECONDS,
)
from custom_components.meltem_ventilation.device import MeltemGateway
from custom_components.meltem_ventilation.device.components import (
    Airflow,
    Uint32Register,
)
from custom_components.meltem_ventilation.modbus_client import (
    MeltemModbusClient,
)
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import (
    EMPTY_ROOM_STATE,
    RefreshPlan,
    RoomConfig,
    RoomState,
)

from ._modbus_client_helpers import (
    _CONTROL_SETTINGS,
    _F,
    _FC,
    _FC_VOC,
    _FLOW,
    _PLAIN,
    _REJECTED,
    _S_F,
    _S_FC,
    _TEMPERATURES,
    _float_words,
    _reads,
    _seed_environment,
    _values,
)
from .common import install_monotonic_clock

pytestmark = pytest.mark.usefixtures("sleeps")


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
    clock = install_monotonic_clock(monkeypatch, advance_sleeps=True)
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
        assert state.absolute_humidity_extract_air == pytest.approx(8.639, abs=0.001)
        assert state.absolute_humidity_supply_air == pytest.approx(6.911, abs=0.001)

        # Temperature-only refresh changes temperature without reading humidity:
        # preserve the previous paired absolute humidity instead of wiping it to None
        # or mixing the new temperature with stale humidity.
        unit.holding[REGISTER_EXTRACT_AIR_TEMPERATURE] = (
            _float_words(24.0) + _float_words(7.0) + _float_words(19.0)
        )
        partial = await client.read_room_state(
            _F, state, RefreshPlan.only(refresh_temperatures=True)
        )
        assert partial.extract_air_temperature == pytest.approx(24.0)
        assert partial.outdoor_air_temperature == pytest.approx(7.0)
        assert partial.humidity_extract_air == 50
        assert partial.absolute_humidity_extract_air == state.absolute_humidity_extract_air
        assert partial.absolute_humidity_supply_air == state.absolute_humidity_supply_air
        assert partial.read_health_for("air_quality") == state.read_health_for("air_quality")

        env_only = await client.read_room_state(
            _F, RoomState(), RefreshPlan.only(refresh_environment=True)
        )
        assert env_only.read_health_for("temperature").last_attempt is None
        assert env_only.read_health_for("air_quality").last_attempt is not None
        assert env_only.absolute_humidity_extract_air is None

        # Full paired refresh recomputes from the new paired readings.
        unit.holding[REGISTER_EXTRACT_AIR_TEMPERATURE] = (
            _float_words(20.0) + _float_words(7.0) + _float_words(19.0)
        )
        recovered = await client.read_room_state(_F, partial, _TEMPERATURES)
        assert recovered.absolute_humidity_extract_air == pytest.approx(8.639, abs=0.001)
        # Explicit hardware "no sensor" sentinel (239) still clears derived humidity to None.
        unit.holding[REGISTER_HUMIDITY_SUPPLY_AIR] = [239]
        missing = await client.read_room_state(_F, recovered, _TEMPERATURES)
        assert missing.absolute_humidity_extract_air == pytest.approx(8.639, abs=0.001)
        assert missing.absolute_humidity_supply_air is None

    async def test_absolute_humidity_preserves_last_valid_after_partial_read_failure(
        self, client: MeltemModbusClient, unit: MockModbusUnit
    ) -> None:
        _seed_environment(unit)
        state = await client.read_room_state(_F, RoomState(), _TEMPERATURES)
        assert state.absolute_humidity_extract_air == pytest.approx(8.639, abs=0.001)
        assert state.absolute_humidity_supply_air == pytest.approx(6.911, abs=0.001)

        # Transient failure on extract air quality keeps the last valid extract
        # absolute humidity instead of wiping it to None while supply updates fresh.
        unit.holding[REGISTER_EXTRACT_AIR_TEMPERATURE] = (
            _float_words(22.0) + _float_words(5.0) + _float_words(14.0)
        )
        unit.fail_read(REGISTER_HUMIDITY_EXTRACT_AIR, _REJECTED)
        failed_aq = await client.read_room_state(_F, state, _TEMPERATURES)
        assert failed_aq.humidity_extract_air == 50
        assert failed_aq.absolute_humidity_extract_air == state.absolute_humidity_extract_air
        assert failed_aq.absolute_humidity_supply_air == pytest.approx(6.911, abs=0.001)
        assert failed_aq.read_health_for("air_quality").last_error is not None
        assert failed_aq.read_health_for("temperature").last_error is None

        # Transient failure on temperatures while air quality succeeds also preserves
        # the last valid derived extract absolute humidity.
        unit.fail_read(REGISTER_HUMIDITY_EXTRACT_AIR, None)
        unit.fail_read(REGISTER_EXTRACT_AIR_TEMPERATURE, _REJECTED)
        failed_temp = await client.read_room_state(_F, state, _TEMPERATURES)
        assert failed_temp.absolute_humidity_extract_air == state.absolute_humidity_extract_air
        assert failed_temp.absolute_humidity_supply_air == pytest.approx(6.911, abs=0.001)
        assert failed_temp.read_health_for("temperature").last_error is not None

    async def test_absolute_humidity_is_preserved_when_neither_input_component_updates(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = install_monotonic_clock(monkeypatch)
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
        clock = install_monotonic_clock(monkeypatch)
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
