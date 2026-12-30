"""Tests for the register model of the mock gateway."""

from __future__ import annotations

import asyncio
import contextlib
import json
import struct
from collections.abc import AsyncIterator, Iterable, Mapping
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from pathlib import Path

import pytest

from custom_components.meltem_ventilation.const import (
    MODE_AUTOMATIC_VALUE,
    MODE_CO2_CONTROL_VALUE,
    MODE_HUMIDITY_CONTROL_VALUE,
    MODE_MANUAL,
    MODE_OFF,
    MODE_SENSOR_CONTROL,
    MODE_TEMPERATURE_PROGRAM_VALUE,
    MODE_UNBALANCED,
    PRESET_MODE_CODE_HIGH,
    PRESET_MODE_CODE_INTENSIVE,
    PRESET_MODE_CODE_INTERVAL,
    PRESET_MODE_CODE_LOW,
    PRESET_MODE_CODE_MEDIUM,
    PRESET_MODE_CODE_NIGHT,
    PRODUCT_ID_M_WRG,
    PRODUCT_ID_M_WRG_II,
    PROFILE_METADATA,
    REGISTER_APP_SETUP_CODE,
    REGISTER_APPLY,
    REGISTER_CO2_EXTRACT_AIR,
    REGISTER_CO2_SUPPLY_AIR,
    REGISTER_CURRENT_LEVEL,
    REGISTER_DAYS_UNTIL_FILTER_CHANGE,
    REGISTER_ERROR_STATUS,
    REGISTER_EXHAUST_AIR_TEMPERATURE,
    REGISTER_EXTERNAL_INPUT_LEVEL,
    REGISTER_EXTERNAL_INPUT_ON_DELAY,
    REGISTER_EXTERNAL_INPUT_RUN_ON,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_EXTRACT_AIR_TARGET_LEVEL,
    REGISTER_EXTRACT_AIR_TEMPERATURE,
    REGISTER_FAN_MOTOR_HOURS,
    REGISTER_FILTER_CHANGE_DUE,
    REGISTER_FROST_PROTECTION_ACTIVE,
    REGISTER_GATEWAY_MAC_START,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REGISTER_GATEWAY_RF_LOAD_CURRENT_HOUR,
    REGISTER_GATEWAY_RF_LOAD_PREVIOUS_HOUR,
    REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR,
    REGISTER_GATEWAY_RF_MESSAGES_PREVIOUS_HOUR,
    REGISTER_GATEWAY_UPTIME,
    REGISTER_GATEWAY_UTC_CLOCK,
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_STARTING_POINT,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_MODE,
    REGISTER_MODE_STATUS,
    REGISTER_OPERATING_HOURS,
    REGISTER_OUTDOOR_AIR_TEMPERATURE,
    REGISTER_OVERRIDE_MODE_STATUS,
    REGISTER_PRESET_MODE,
    REGISTER_PRESET_VALUE,
    REGISTER_PRODUCT_ID,
    REGISTER_RF_COMM_STATUS,
    REGISTER_RF_LAST_SEEN_AGE,
    REGISTER_RF_SIGNAL_STRENGTH,
    REGISTER_SCHEDULE_COMMAND,
    REGISTER_SCHEDULE_HOUR,
    REGISTER_SCHEDULE_MINUTE,
    REGISTER_SCHEDULE_MODE,
    REGISTER_SCHEDULE_SLOT,
    REGISTER_SCHEDULE_VALUE_1,
    REGISTER_SCHEDULE_VALUE_2,
    REGISTER_SCHEDULE_WEEKDAY,
    REGISTER_SCHEDULER_COMMAND,
    REGISTER_SCHEDULER_STATE,
    REGISTER_SOFTWARE_VERSION,
    REGISTER_SUPPLY_AIR_TEMPERATURE,
    REGISTER_TAG_READ_SELECTOR,
    REGISTER_TAG_VALUE_HIGH,
    REGISTER_TAG_VALUE_LOW,
    REGISTER_TAG_WRITE_ID,
    REGISTER_TAG_WRITE_STATUS,
    REGISTER_TAG_WRITE_SUBINDEX,
    REGISTER_TAG_WRITE_VALUE_HIGH,
    REGISTER_TAG_WRITE_VALUE_LOW,
    REGISTER_VOC_EXTRACT_AIR,
    REGISTER_VOC_SUPPLY_AIR,
    SCHEDULE_COMMAND_ADD,
    SCHEDULE_COMMAND_DELETE,
    SCHEDULE_COMMAND_DELETE_ALL,
    SCHEDULE_COMMAND_EDIT,
    SCHEDULE_COMMAND_READ,
    SCHEDULE_RESULT_EMPTY,
    SCHEDULE_RESULT_OK,
    SCHEDULE_STATUS_FINISHED,
    SCHEDULER_COMMAND_CLEAR,
    SCHEDULER_COMMAND_DISABLE,
    SCHEDULER_COMMAND_ENABLE,
    TAG_WRITE_STATUS_SUCCESS,
    profile_max_airflow,
)
from custom_components.meltem_ventilation.device_settings import device_settings_for_profile
from tools._mock_model import (
    ACKNOWLEDGE,
    BINDING_COMMAND_ABORT,
    BINDING_MODE_BROADCAST,
    BINDING_MODE_P2P_SERIAL,
    BINDING_STATUS_COMPLETED,
    BINDING_STATUS_IN_PROGRESS,
    BINDING_STATUS_INVALID_MODBUS_ADDRESS,
    BINDING_STATUS_INVALID_SERIAL,
    BINDING_STATUS_NO_ANSWER,
    BINDING_STATUS_NODE_CREATED,
    BINDING_STATUS_NODE_LIST_FULL,
    BINDING_STATUS_NOT_AVAILABLE,
    BINDING_STATUS_UNKNOWN_PRODUCT_TYPE,
    COLD_TAG_REGISTERS,
    GATEWAY_ADDRESS,
    GATEWAY_CLOUD_CREDENTIALS_END,
    GATEWAY_CLOUD_CREDENTIALS_START,
    GATEWAY_OEM_NUMBER,
    GATEWAY_PRODUCT_ID,
    GATEWAY_PRODUCT_NAME,
    GATEWAY_SOFT_REBOOT_MAGIC,
    GATEWAY_SOFTWARE_VERSION,
    ILLEGAL_DATA_ADDRESS,
    ILLEGAL_DATA_VALUE,
    INITIAL_UPTIME_SECONDS,
    MAX_REGISTER_COUNT,
    MAX_WRITE_REGISTER_COUNT,
    NO_HUMIDITY_VALUE,
    NO_SENSOR_VALUE,
    READ_ONLY_REGISTERS,
    REGISTER_ACTUAL_BINDING_STATUS,
    REGISTER_BINDING_COMMAND,
    REGISTER_BINDING_PRODUCT_ID,
    REGISTER_BINDING_PRODUCT_SERIAL,
    REGISTER_BOUND_STATUS,
    REGISTER_CREATE_NODE,
    REGISTER_FIRST_ADDR_TO_ASSIGN,
    REGISTER_GATEWAY_DST_TYPE,
    REGISTER_GATEWAY_LOCAL_CLOCK,
    REGISTER_GATEWAY_OEM_MIRROR,
    REGISTER_GATEWAY_RESET_COMMAND,
    REGISTER_GATEWAY_TZ_OFFSET,
    REGISTER_OEM_NUMBER,
    REGISTER_PRODUCT_NAME_START,
    REGISTER_PRODUCT_NAME_WORD_COUNT,
    REGISTER_RECEIVED_PRODUCT_ID,
    REGISTER_REMOVE_NODE,
    REGISTER_SOFTWARE_BUILD_DATE,
    SET_REGISTERS,
    TAG_ID_AVAILABLE_INTERNAL_SENSORS,
    UNIT_BOUND_STATUS_NEW_BOUND,
    WRITE_ONLY_REGISTERS,
    IntensiveStatusEncoding,
    MockGatewayModel,
    ModbusException,
    RegisterMapError,
    ScheduleFileError,
    dst_delta_seconds,
    load_register_map,
    load_schedule_file,
    parse_register_range,
    unit_default_tags,
    unit_registers,
    word_swapped_float,
    word_swapped_u32,
)
from tools.mock_gateway import (
    MbapRtuTcpMockBridge,
    RtuTcpMockGateway,
    build_gateway,
    parse_args,
    parse_refused_tags,
    parse_units,
    request_echo,
    rtu_frame,
)

_WALL_CLOCK = 1_800_000_000.0
_MAX = profile_max_airflow("ii_fc_voc")
_S_MAX = profile_max_airflow("s_plain")

_PROFILE_EXPECTATIONS: tuple[tuple[str, int, bool, bool, bool], ...] = (
    ("s_plain", PRODUCT_ID_M_WRG, False, False, False),
    ("s_f", PRODUCT_ID_M_WRG, True, False, False),
    ("s_fc", PRODUCT_ID_M_WRG, True, True, False),
    ("ii_plain", PRODUCT_ID_M_WRG_II, False, False, False),
    ("ii_f", PRODUCT_ID_M_WRG_II, True, False, False),
    ("ii_fc", PRODUCT_ID_M_WRG_II, True, True, False),
    ("ii_fc_voc", PRODUCT_ID_M_WRG_II, True, True, True),
)


class _Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def _model(
    units: dict[int, str] | None = None,
    *,
    no_units: bool = False,
    silent_units: Iterable[int] = (),
    refused_tags: Mapping[int, Iterable[int]] | None = None,
    warmup_seconds: float = 0,
    settle_seconds: float = 0,
    intensive_status_encoding: IntensiveStatusEncoding = "3/227",
    wall_time: float = _WALL_CLOCK,
) -> tuple[MockGatewayModel, _Clock]:
    clock = _Clock()
    model = MockGatewayModel(
        {2: "ii_fc_voc"} if units is None else units,
        no_units=no_units,
        silent_units=silent_units,
        refused_tags=refused_tags,
        warmup_seconds=warmup_seconds,
        settle_seconds=settle_seconds,
        intensive_status_encoding=intensive_status_encoding,
        clock=clock,
        wall_clock=lambda: wall_time,
    )
    return model, clock


def _read_words(model: MockGatewayModel, address: int, register: int, count: int) -> list[int]:
    result = model.read(address, register, count)
    assert isinstance(result, list)
    assert len(result) == count
    return result


def _decode_word_swapped_u32(words: list[int]) -> int:
    low_word, high_word = words
    return low_word | (high_word << 16)


def _decode_word_swapped_float(words: list[int]) -> float:
    low_word, high_word = words
    return float(struct.unpack(">f", struct.pack(">HH", high_word, low_word))[0])


def _write_all(
    model: MockGatewayModel, writes: tuple[tuple[int, int], ...], *, address: int = 2
) -> None:
    for register, value in (*writes, (REGISTER_APPLY, 0)):
        assert model.write(address, register, value) is None


def _status_and_airflow(
    model: MockGatewayModel, *, address: int = 2
) -> tuple[list[int], list[int]]:
    return (
        _read_words(model, address, REGISTER_MODE_STATUS, 3),
        _read_words(model, address, REGISTER_EXTRACT_AIR_FLOW, 2),
    )


def test_word_swapped_encodings_place_low_word_first() -> None:
    # 116852 == 0x0001_C874; 1_800_000_000 == 0x6B49_D200.
    assert word_swapped_u32(41000, PRODUCT_ID_M_WRG_II) == {41000: 0xC874, 41001: 0x0001}
    assert word_swapped_u32(41019, int(_WALL_CLOCK)) == {41019: 0xD200, 41020: 0x6B49}

    # IEEE 754 big-endian: 21.5 == 0x41AC_0000, -4.25 == 0xC088_0000, 21.3 == 0x41AA_6666.
    assert word_swapped_float(41002, 21.5) == {41002: 0x0000, 41003: 0x41AC}
    assert word_swapped_float(41002, -4.25) == {41002: 0x0000, 41003: 0xC088}
    encoded_21_3 = word_swapped_float(41002, 21.3)
    assert encoded_21_3 == {41002: 0x6666, 41003: 0x41AA}
    assert _decode_word_swapped_float([encoded_21_3[41002], encoded_21_3[41003]]) == pytest.approx(
        21.3
    )


@pytest.mark.parametrize(
    ("profile", "product_id", "has_humidity", "has_co2", "has_voc"),
    _PROFILE_EXPECTATIONS,
    ids=[row[0] for row in _PROFILE_EXPECTATIONS],
)
def test_unit_profile_registers_match_capabilities_and_series(
    profile: str,
    product_id: int,
    has_humidity: bool,
    has_co2: bool,
    has_voc: bool,
) -> None:
    model, _ = _model({2: profile})

    assert _decode_word_swapped_u32(_read_words(model, 2, REGISTER_PRODUCT_ID, 2)) == product_id
    assert _read_words(model, 2, REGISTER_APP_SETUP_CODE, 2) == [0xA002, 0]
    assert _read_words(model, 2, REGISTER_SOFTWARE_VERSION, 1) == [2326]
    # Signed 16-bit two's complement for -43 dBm.
    assert _read_words(model, 2, REGISTER_RF_SIGNAL_STRENGTH, 1) == [0x10000 - 43]
    assert _read_words(model, 2, REGISTER_HUMIDITY_EXTRACT_AIR, 1) == [
        48 if has_humidity else NO_HUMIDITY_VALUE
    ]
    assert _read_words(model, 2, REGISTER_HUMIDITY_SUPPLY_AIR, 1) == [
        44 if has_humidity else NO_HUMIDITY_VALUE
    ]
    assert _read_words(model, 2, REGISTER_CO2_EXTRACT_AIR, 1) == [
        720 if has_co2 else NO_SENSOR_VALUE
    ]
    assert _read_words(model, 2, REGISTER_VOC_SUPPLY_AIR, 1) == [
        360 if has_voc else NO_SENSOR_VALUE
    ]
    assert _read_words(model, 2, REGISTER_VOC_EXTRACT_AIR, 1) == [
        340 if has_voc else NO_SENSOR_VALUE
    ]
    assert _read_words(model, 2, REGISTER_CO2_SUPPLY_AIR, 1) == [
        650 if has_voc else NO_SENSOR_VALUE
    ]
    for register, expected in (
        (REGISTER_EXTRACT_AIR_TEMPERATURE, 21.5),
        (REGISTER_OUTDOOR_AIR_TEMPERATURE, 8.0),
        (REGISTER_EXHAUST_AIR_TEMPERATURE, 19.0),
        (REGISTER_SUPPLY_AIR_TEMPERATURE, 17.5),
    ):
        assert _decode_word_swapped_float(_read_words(model, 2, register, 2)) == pytest.approx(
            expected
        )
    assert _decode_word_swapped_u32(_read_words(model, 2, REGISTER_OPERATING_HOURS, 2)) == 12345
    assert _decode_word_swapped_u32(_read_words(model, 2, REGISTER_FAN_MOTOR_HOURS, 2)) == 6789
    assert _read_words(model, 2, REGISTER_DAYS_UNTIL_FILTER_CHANGE, 1) == [120]
    assert _read_words(model, 2, REGISTER_EXTERNAL_INPUT_LEVEL, 1) == [60]
    assert _read_words(model, 2, REGISTER_EXTERNAL_INPUT_ON_DELAY, 1) == [1]
    assert _read_words(model, 2, REGISTER_EXTERNAL_INPUT_RUN_ON, 1) == [15]


def test_gateway_initial_registers_and_profile_matrix_coverage() -> None:
    assert {row[0] for row in _PROFILE_EXPECTATIONS} == set(PROFILE_METADATA)

    model, _ = _model()

    assert model.answers(GATEWAY_ADDRESS)
    assert not model.answers(9)
    assert not model.answers(True)
    assert not model.answers(False)
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_MAC_START, 3) == [0x0200, 0, 1]
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR, 1) == [75]
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_RF_MESSAGES_PREVIOUS_HOUR, 1) == [
        147
    ]
    assert _decode_word_swapped_float(
        _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_RF_LOAD_CURRENT_HOUR, 2)
    ) == pytest.approx(18.5)
    assert _decode_word_swapped_float(
        _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_RF_LOAD_PREVIOUS_HOUR, 2)
    ) == pytest.approx(12.25)


def test_reads_outside_the_readable_islands_fail_as_a_whole() -> None:
    model, _ = _model()

    _read_words(model, 2, 41000, 35)
    assert model.read(2, 41000, 36) == ILLEGAL_DATA_ADDRESS
    assert model.read(2, 41035, 1) == ILLEGAL_DATA_ADDRESS
    # 40023 lies between two islands, so the whole block fails.
    assert model.read(2, 40020, 5) == ILLEGAL_DATA_ADDRESS
    # Crossing from a set register into an unreadable register returns Illegal Data Address.
    assert model.read(2, REGISTER_PRESET_VALUE, 2) == ILLEGAL_DATA_ADDRESS
    # Count and u16 address-range bounds (including negative and bool inputs) fail with 0x03.
    assert model.read(2, -1, 1) == ILLEGAL_DATA_VALUE
    assert model.read(2, -5, 10) == ILLEGAL_DATA_VALUE
    assert model.read(2, True, 1) == ILLEGAL_DATA_VALUE
    assert model.read(2, 41000, True) == ILLEGAL_DATA_VALUE
    assert model.read(2, 41000, False) == ILLEGAL_DATA_VALUE
    assert model.read(2, 41000, 0) == ILLEGAL_DATA_VALUE
    assert model.read(2, 41000, -1) == ILLEGAL_DATA_VALUE
    assert model.read(2, 41000, MAX_REGISTER_COUNT + 1) == ILLEGAL_DATA_VALUE
    assert model.read(2, 0xFFFF, 2) == ILLEGAL_DATA_VALUE
    assert model.read(2, 0x10000, 1) == ILLEGAL_DATA_VALUE
    assert model.read(2, 0xFFFF, 1) == ILLEGAL_DATA_ADDRESS

    assert model.read(GATEWAY_ADDRESS, 41998, 4) == ILLEGAL_DATA_ADDRESS
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_NUMBER_OF_NODES, 2) == [1, 2]
    assert model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_NUMBER_OF_NODES, 3) == (
        ILLEGAL_DATA_ADDRESS
    )
    assert model.writes == 0
    with pytest.raises(ValueError):
        model.read(9, 41000, 1)
    with pytest.raises(ValueError):
        model.read(True, REGISTER_GATEWAY_UPTIME, 2)


def test_writes_enforce_u16_bounds_and_register_islands() -> None:
    model, _ = _model()

    # Negative, > 0xFFFF, and bool registers or values return Illegal Data Value.
    for register, value in (
        (-1, 0),
        (0x10000, 0),
        (True, 0),
        (False, 0),
        (REGISTER_CURRENT_LEVEL, -1),
        (REGISTER_CURRENT_LEVEL, 0x10000),
        (REGISTER_CURRENT_LEVEL, True),
        (REGISTER_APPLY, False),
    ):
        assert model.write(2, register, value) == ILLEGAL_DATA_VALUE

    # Registers outside the modeled islands (and not set/apply/extra) return Illegal Data Address.
    for register in (0, 30000, 40023, 41035, 41125, 41133, 51100, 0xFFFF):
        assert model.write(2, register, 1) == ILLEGAL_DATA_ADDRESS
        assert register not in model.registers[2]

    assert model.writes == 0
    assert model.readable_set_registers(2) == frozenset()

    # An extra register exposed via set_register becomes writable on units, not on the gateway.
    model.set_register(2, 51100, 4354)
    assert model.write(2, 51100, 4355) is None
    assert _read_words(model, 2, 51100, 1) == [4355]
    assert model.writes == 1

    model.set_register(GATEWAY_ADDRESS, 52000, 7)
    assert model.write(GATEWAY_ADDRESS, 52000, 8) == ILLEGAL_DATA_ADDRESS
    assert model.writes == 1
    with pytest.raises(ValueError):
        model.write(9, REGISTER_CURRENT_LEVEL, 80)
    with pytest.raises(ValueError):
        model.write(True, REGISTER_GATEWAY_UPTIME, 1)


def test_set_registers_acknowledge_until_written() -> None:
    model, _ = _model()
    assert model.read(2, REGISTER_CURRENT_LEVEL, 1) == ACKNOWLEDGE
    # Peek bypasses set-register read locks and exposes the initial mirrored value.
    assert model.peek(2, REGISTER_CURRENT_LEVEL) == [80]

    _write_all(model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, 100)))

    assert model.writes == 3
    assert _read_words(model, 2, REGISTER_CURRENT_LEVEL, 1) == [100]
    assert _read_words(model, 2, REGISTER_MODE, 2) == [MODE_MANUAL, 100]
    # The extract target and the intensive registers were not written.
    assert model.read(2, REGISTER_MODE, 5) == ACKNOWLEDGE
    assert model.read(2, REGISTER_APPLY, 1) == ILLEGAL_DATA_ADDRESS
    assert model.readable_set_registers(2) == {REGISTER_MODE, REGISTER_CURRENT_LEVEL}

    # Non-zero apply writes do not commit pending set-register changes.
    assert model.write(2, REGISTER_CURRENT_LEVEL, 40) is None
    assert model.write(2, REGISTER_APPLY, 1) is None
    assert _status_and_airflow(model) == ([MODE_MANUAL, 100, 100], [_MAX // 2, _MAX // 2])

    # Non-set registers update immediately without requiring apply or unlocking set readback.
    assert model.write(2, REGISTER_HUMIDITY_STARTING_POINT, 65) is None
    assert _read_words(model, 2, REGISTER_HUMIDITY_STARTING_POINT, 1) == [65]
    assert model.readable_set_registers(2) == {REGISTER_MODE, REGISTER_CURRENT_LEVEL}

    model.reboot()
    assert model.read(2, REGISTER_CURRENT_LEVEL, 1) == ACKNOWLEDGE
    assert model.readable_set_registers(2) == frozenset()


def test_warmup_acknowledges_the_sensor_blocks_until_it_ends() -> None:
    model, clock = _model(warmup_seconds=60)

    # All three warm-up ranges return Acknowledge, including partial overlaps.
    assert model.read(2, 41000, 6) == ACKNOWLEDGE
    assert model.read(2, 41006, 3) == ACKNOWLEDGE
    assert model.read(2, 41009, 3) == ACKNOWLEDGE
    assert model.read(2, 41016, 6) == ACKNOWLEDGE
    assert model.read(2, REGISTER_EXTRACT_AIR_FLOW, 2) == ACKNOWLEDGE
    # Other unit blocks and gateway registers still answer during warm-up.
    _read_words(model, 2, 41007, 2)
    _read_words(model, 2, 40100, 5)
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_NUMBER_OF_NODES, 2) == [1, 2]
    assert model.warmup_remaining == 60

    clock.now += 75
    assert model.warmup_remaining == 0.0
    _read_words(model, 2, 41000, 6)

    model.start_warmup(10)
    assert model.warmup_remaining == 10
    assert model.read(2, 41000, 6) == ACKNOWLEDGE
    model.start_warmup(0)
    assert model.warmup_remaining == 0.0
    _read_words(model, 2, 41000, 6)

    # Reboot restarts the configured warm-up, and an explicit value updates it.
    model.reboot()
    assert model.warmup_remaining == 60
    assert model.read(2, 41000, 6) == ACKNOWLEDGE
    model.reboot(15)
    assert model.warmup_seconds == 15
    assert model.warmup_remaining == 15

    with pytest.raises(ValueError):
        model.start_warmup(-1)


@pytest.mark.parametrize(
    ("writes", "status", "airflow"),
    [
        pytest.param(
            ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, 100)),
            [MODE_MANUAL, 100, 100],
            [_MAX // 2, _MAX // 2],
            id="balanced",
        ),
        pytest.param(
            (
                (REGISTER_MODE, MODE_UNBALANCED),
                (REGISTER_CURRENT_LEVEL, 60),
                (REGISTER_EXTRACT_AIR_TARGET_LEVEL, 120),
            ),
            [MODE_UNBALANCED, 60, 120],
            [round(120 * _MAX / 200), round(60 * _MAX / 200)],
            id="unbalanced",
        ),
        pytest.param(
            (
                (REGISTER_MODE, MODE_UNBALANCED),
                (REGISTER_CURRENT_LEVEL, 0),
                (REGISTER_EXTRACT_AIR_TARGET_LEVEL, 204),
            ),
            [MODE_UNBALANCED, 0, 204],
            [40, 0],
            id="app-extract-preset",
        ),
        pytest.param(
            ((REGISTER_MODE, MODE_SENSOR_CONTROL), (REGISTER_CURRENT_LEVEL, MODE_AUTOMATIC_VALUE)),
            [MODE_SENSOR_CONTROL, 48, 48],
            [40, 40],
            id="automatic",
        ),
        pytest.param(
            (
                (REGISTER_MODE, MODE_SENSOR_CONTROL),
                (REGISTER_CURRENT_LEVEL, MODE_HUMIDITY_CONTROL_VALUE),
            ),
            [MODE_SENSOR_CONTROL, 112, 112],
            [40, 40],
            id="humidity-control",
        ),
        pytest.param(
            (
                (REGISTER_MODE, MODE_SENSOR_CONTROL),
                (REGISTER_CURRENT_LEVEL, MODE_CO2_CONTROL_VALUE),
            ),
            [MODE_SENSOR_CONTROL, 176, 176],
            [40, 40],
            id="co2-control",
        ),
        pytest.param(
            ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW)),
            [MODE_MANUAL, PRESET_MODE_CODE_LOW, PRESET_MODE_CODE_LOW],
            [20, 20],
            id="quick-low",
        ),
        pytest.param(
            ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_MEDIUM)),
            [MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, PRESET_MODE_CODE_MEDIUM],
            [30, 30],
            id="quick-medium",
        ),
        pytest.param(
            ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_HIGH)),
            [MODE_MANUAL, PRESET_MODE_CODE_HIGH, PRESET_MODE_CODE_HIGH],
            [60, 60],
            id="quick-high",
        ),
        pytest.param(
            ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_INTENSIVE)),
            [MODE_MANUAL, PRESET_MODE_CODE_INTENSIVE, PRESET_MODE_CODE_INTENSIVE],
            [80, 80],
            id="quick-intensive",
        ),
        pytest.param(
            ((REGISTER_MODE, MODE_OFF), (REGISTER_CURRENT_LEVEL, 0)),
            [MODE_OFF, 0, 0],
            [0, 0],
            id="off",
        ),
        pytest.param(
            ((REGISTER_MODE, MODE_OFF), (REGISTER_CURRENT_LEVEL, 80)),
            [MODE_OFF, 80, 80],
            [0, 0],
            id="off-nonzero-level",
        ),
    ],
)
def test_commits_update_status_and_airflow(
    writes: tuple[tuple[int, int], ...], status: list[int], airflow: list[int]
) -> None:
    model, _ = _model()

    _write_all(model, writes)

    assert _status_and_airflow(model) == (status, airflow)


def test_sensor_control_preserves_prior_airflow_and_s_profile_clamps_airflow() -> None:
    model, _ = _model({2: "s_fc"})
    assert _S_MAX == 97

    # Scaled airflow on an M-WRG-S unit uses max 97 m3/h and caps app presets at 97.
    _write_all(model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, 100)))
    assert _status_and_airflow(model) == ([MODE_MANUAL, 100, 100], [48, 48])

    # Switching to sensor control preserves the previously running airflow.
    _write_all(
        model,
        ((REGISTER_MODE, MODE_SENSOR_CONTROL), (REGISTER_CURRENT_LEVEL, MODE_CO2_CONTROL_VALUE)),
    )
    assert _status_and_airflow(model) == ([MODE_SENSOR_CONTROL, 176, 176], [48, 48])

    # App unbalanced preset 210 (100 m3/h) clamps to the profile maximum of 97 m3/h.
    _write_all(
        model,
        (
            (REGISTER_MODE, MODE_UNBALANCED),
            (REGISTER_CURRENT_LEVEL, 200),
            (REGISTER_EXTRACT_AIR_TARGET_LEVEL, 210),
        ),
    )
    assert _status_and_airflow(model) == ([MODE_UNBALANCED, 200, 210], [_S_MAX, _S_MAX])


def test_intensive_runs_on_until_the_shadow_registers_are_cleared() -> None:
    model, _ = _model()

    _write_all(
        model,
        ((REGISTER_PRESET_MODE, MODE_MANUAL), (REGISTER_PRESET_VALUE, PRESET_MODE_CODE_INTENSIVE)),
    )
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_INTENSIVE, PRESET_MODE_CODE_INTENSIVE],
        [80, 80],
    )

    _write_all(model, ((REGISTER_MODE, MODE_OFF), (REGISTER_CURRENT_LEVEL, 0)))
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_INTENSIVE, PRESET_MODE_CODE_INTENSIVE],
        [80, 80],
    )

    _write_all(model, ((REGISTER_PRESET_MODE, 0), (REGISTER_PRESET_VALUE, 0)))
    assert _status_and_airflow(model) == ([MODE_OFF, 0, 0], [0, 0])

    # Clearing either shadow register breaks the 3/227 pair and ends intensive on commit.
    for clear_register in (REGISTER_PRESET_MODE, REGISTER_PRESET_VALUE):
        _write_all(
            model,
            (
                (REGISTER_PRESET_MODE, MODE_MANUAL),
                (REGISTER_PRESET_VALUE, PRESET_MODE_CODE_INTENSIVE),
            ),
        )
        _write_all(model, ((clear_register, 0),))
        assert _status_and_airflow(model) == ([MODE_OFF, 0, 0], [0, 0])


def test_settle_delays_status_and_airflow_but_not_the_set_registers() -> None:
    model, clock = _model(settle_seconds=2)

    _write_all(model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, 100)))

    assert _status_and_airflow(model) == ([MODE_MANUAL, 80, 80], [40, 40])
    assert _read_words(model, 2, REGISTER_CURRENT_LEVEL, 1) == [100]
    assert "settling for 2.0 s" in model.describe()

    clock.now += 1.5
    assert _status_and_airflow(model) == ([MODE_MANUAL, 80, 80], [40, 40])
    assert "settling for 0.5 s" in model.describe()

    # A second commit before settlement supersedes the first and restarts the settle window.
    _write_all(model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, 140)))
    clock.now += 1.0
    assert _status_and_airflow(model) == ([MODE_MANUAL, 80, 80], [40, 40])

    clock.now += 1.0
    # Reading raw registers also settles expired commits.
    raw = model.registers
    assert raw[2][REGISTER_MODE_STATUS] == MODE_MANUAL
    assert _status_and_airflow(model) == ([MODE_MANUAL, 140, 140], [70, 70])


def test_a_reboot_completes_a_pending_commit_and_app_change_cancels_it() -> None:
    model, clock = _model(settle_seconds=60)
    _write_all(model, ((REGISTER_MODE, MODE_OFF), (REGISTER_CURRENT_LEVEL, 0)))

    model.reboot()
    assert _status_and_airflow(model) == ([MODE_OFF, 0, 0], [0, 0])

    # An invalid app change must leave any in-flight Modbus settle intact.
    _write_all(model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, 120)))
    with pytest.raises(ValueError):
        model.app_change(2, "high", "40")
    with pytest.raises(ValueError):
        model.app_change(2, "500")
    clock.now += 60
    assert _status_and_airflow(model) == ([MODE_MANUAL, 120, 120], [60, 60])

    # A valid app change overrides immediately and cancels any in-flight Modbus settle.
    _write_all(model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, 160)))
    model.app_change(2, "low")
    clock.now += 60
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_LOW, PRESET_MODE_CODE_LOW],
        [20, 20],
    )


@pytest.mark.parametrize(
    ("change", "status", "airflow"),
    [
        pytest.param(
            ("low",),
            [MODE_MANUAL, PRESET_MODE_CODE_LOW, PRESET_MODE_CODE_LOW],
            [20, 20],
            id="low",
        ),
        pytest.param(
            ("medium",),
            [MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, PRESET_MODE_CODE_MEDIUM],
            [30, 30],
            id="medium",
        ),
        pytest.param(
            ("high",),
            [MODE_MANUAL, PRESET_MODE_CODE_HIGH, PRESET_MODE_CODE_HIGH],
            [60, 60],
            id="high",
        ),
        pytest.param(("off",), [MODE_OFF, 0, 0], [0, 0], id="off"),
        pytest.param(
            ("interval",), [MODE_MANUAL, PRESET_MODE_CODE_INTERVAL, 0], [30, 30], id="interval"
        ),
        pytest.param(
            ("temperature_program",),
            [MODE_SENSOR_CONTROL, MODE_TEMPERATURE_PROGRAM_VALUE, 0],
            [0, 0],
            id="temperature-program",
        ),
        pytest.param(
            ("night_ventilation",),
            [MODE_MANUAL, PRESET_MODE_CODE_NIGHT, 0],
            [10, 10],
            id="night-ventilation",
        ),
        pytest.param(("0",), [MODE_MANUAL, 0, 0], [0, 0], id="zero"),
        pytest.param(("60",), [MODE_MANUAL, 120, 120], [60, 60], id="balanced"),
        pytest.param(("50", "50"), [MODE_MANUAL, 100, 100], [50, 50], id="balanced-explicit"),
        pytest.param(("40", "60"), [MODE_UNBALANCED, 80, 120], [60, 40], id="unbalanced"),
    ],
)
def test_app_changes_bypass_the_set_registers(
    change: tuple[str, ...], status: list[int], airflow: list[int]
) -> None:
    model, _ = _model({2: "ii_plain"})
    assert profile_max_airflow("ii_plain") == 100

    model.app_change(2, *change)

    assert _status_and_airflow(model) == (status, airflow)
    assert model.read(2, REGISTER_CURRENT_LEVEL, 1) == ACKNOWLEDGE


def test_app_intensive_zeros_base_set_registers_and_requires_base_rewrite_to_exit() -> None:
    model, _ = _model({2: "ii_plain"})

    model.app_change(2, "intensive")

    assert _status_and_airflow(model) == ([0, 0, 0], [80, 80])
    assert _read_words(model, 2, REGISTER_OVERRIDE_MODE_STATUS, 3) == [
        MODE_MANUAL,
        PRESET_MODE_CODE_INTENSIVE,
        0,
    ]
    assert _read_words(model, 2, REGISTER_MODE, 2) == [0, 0]
    assert _read_words(model, 2, REGISTER_PRESET_MODE, 2) == [
        MODE_MANUAL,
        PRESET_MODE_CODE_INTENSIVE,
    ]

    # Bare clear without rewriting 41120..41121 fails to exit intensive on hardware.
    _write_all(model, ((REGISTER_PRESET_MODE, 0), (REGISTER_PRESET_VALUE, 0)))
    assert _status_and_airflow(model) == ([0, 0, 0], [80, 80])

    # Rewriting the base mode alongside 41123/41124=0 exits intensive immediately.
    _write_all(
        model,
        (
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW),
        ),
    )
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_LOW, PRESET_MODE_CODE_LOW],
        [20, 20],
    )
    assert _read_words(model, 2, REGISTER_OVERRIDE_MODE_STATUS, 3) == [0, 0, 0]


def test_app_program_commits_and_scheduler_state_register() -> None:
    model, _ = _model({2: "ii_plain"})

    for mode, sub_mode, flow in (
        (MODE_MANUAL, PRESET_MODE_CODE_INTERVAL, [30, 30]),
        (MODE_SENSOR_CONTROL, MODE_TEMPERATURE_PROGRAM_VALUE, [0, 0]),
        (MODE_MANUAL, PRESET_MODE_CODE_NIGHT, [10, 10]),
    ):
        _write_all(model, ((REGISTER_MODE, mode), (REGISTER_CURRENT_LEVEL, sub_mode)))
        assert _status_and_airflow(model) == ([mode, sub_mode, 0], flow)

    model.set_scheduler_state(2, 1)
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]
    model.set_scheduler_state(2, 3)
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]

    for invalid in (-1, 0x10000, True):
        with pytest.raises(ValueError):
            model.set_scheduler_state(2, invalid)
    with pytest.raises(ValueError):
        model.set_scheduler_state(GATEWAY_ADDRESS, 1)


def test_set_rf_status_updates_age_and_comm_loss_registers() -> None:
    model, _ = _model({2: "ii_plain"})

    model.set_rf_status(2, last_seen_age=630, comm_lost=False)
    assert _read_words(model, 2, REGISTER_RF_LAST_SEEN_AGE, 2) == [630, 0]

    model.set_rf_status(2, last_seen_age=1809, comm_lost=True)
    assert _read_words(model, 2, REGISTER_RF_LAST_SEEN_AGE, 2) == [1809, 1]

    model.set_rf_status(2, last_seen_age=5)
    assert _read_words(model, 2, REGISTER_RF_LAST_SEEN_AGE, 2) == [5, 1]

    model.set_rf_status(2, comm_lost=False)
    assert _read_words(model, 2, REGISTER_RF_COMM_STATUS, 1) == [0]

    for invalid_age in (-1, 0x10000, True):
        with pytest.raises(ValueError):
            model.set_rf_status(2, last_seen_age=invalid_age)
    with pytest.raises(ValueError):
        model.set_rf_status(2, comm_lost=1)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        model.set_rf_status(GATEWAY_ADDRESS, last_seen_age=10)


@pytest.mark.parametrize(
    "change",
    [
        ("500",),
        ("fast",),
        ("+40",),
        ("4_0",),
        (" 40 ",),
        ("٤٠",),
        ("60", "-1"),
        ("60", "high"),
        ("off", "0"),
        ("low", "20"),
        ("medium", "30"),
        ("high", "60"),
        ("intensive", "80"),
    ],
)
def test_app_changes_reject_invalid_airflow(change: tuple[str, ...]) -> None:
    model, _ = _model({2: "ii_plain"})

    with pytest.raises(ValueError):
        model.app_change(2, *change)


def test_app_changes_enforce_profile_max_and_unit_address() -> None:
    model, _ = _model({2: "s_plain"})

    model.app_change(2, "97")
    assert _status_and_airflow(model) == ([MODE_MANUAL, 200, 200], [97, 97])

    with pytest.raises(ValueError):
        model.app_change(2, "98")
    with pytest.raises(ValueError):
        model.app_change(GATEWAY_ADDRESS, "off")


def test_pairing_updates_the_gateway_unit_list() -> None:
    model, _ = _model({2: "ii_plain"})

    model.check_address(GATEWAY_ADDRESS)
    model.check_address(2)

    model.pair(4, "ii_f")
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_NUMBER_OF_NODES, 3) == [2, 2, 4]
    assert model.answers(4)

    # Re-pairing an already paired unit with the same profile keeps its registers and list order.
    model.set_register(4, 41006, 77)
    model.pair(4, "ii_f")
    assert model.paired == [2, 4]
    assert model.peek(4, 41006) == [77]

    model.unpair(2)
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_NUMBER_OF_NODES, 3) == [1, 4, 0]
    assert not model.answers(2)
    # Unpairing an already-unpaired unit is a no-op.
    model.unpair(2)
    assert model.paired == [4]

    model.pair(2, "ii_plain")
    # A unit paired again is listed last, as the real list follows pairing order.
    assert model.paired == [4, 2]

    model.set_silent(4, True)
    assert not model.answers(4)
    model.set_silent(4, False)
    assert model.answers(4)

    for invalid in ((17, "ii_f"), (5, "nope")):
        with pytest.raises(ValueError):
            model.pair(*invalid)
    with pytest.raises(ValueError):
        model.unpair(9)
    with pytest.raises(ValueError):
        model.unpair(GATEWAY_ADDRESS)
    with pytest.raises(ValueError):
        model.set_silent(GATEWAY_ADDRESS, True)


def test_initial_no_units_and_silent_units_flags() -> None:
    unlisted, _ = _model({2: "ii_plain"}, no_units=True)
    assert unlisted.units == {2: "ii_plain"}
    assert unlisted.paired == []
    assert not unlisted.answers(2)
    assert _read_words(unlisted, GATEWAY_ADDRESS, REGISTER_GATEWAY_NUMBER_OF_NODES, 2) == [0, 0]
    unlisted.set_register(2, 41006, 99)
    unlisted.pair(2, "ii_plain")
    assert unlisted.paired == [2]
    assert unlisted.answers(2)
    assert unlisted.peek(2, 41006) == [99]

    silent, _ = _model({2: "ii_plain", 3: "ii_f"}, silent_units=[3])
    assert silent.paired == [2, 3]
    assert silent.answers(2)
    assert not silent.answers(3)


def test_pairing_with_another_profile_rebuilds_the_unit() -> None:
    model, _ = _model({2: "ii_plain"})
    model.set_register(2, 41006, 99)

    model.pair(2, "ii_f")

    assert model.units == {2: "ii_f"}
    assert model.peek(2, REGISTER_HUMIDITY_EXTRACT_AIR) == [48]


def test_uptime_and_utc_clock_follow_the_clocks() -> None:
    model, clock = _model()

    assert (
        _decode_word_swapped_u32(_read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_UPTIME, 2))
        == INITIAL_UPTIME_SECONDS
    )
    clock.now += 10
    assert (
        _decode_word_swapped_u32(model.peek(GATEWAY_ADDRESS, REGISTER_GATEWAY_UPTIME, 2))
        == INITIAL_UPTIME_SECONDS + 10
    )

    model.clock_offset = -30
    utc_words = _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_UTC_CLOCK, 2)
    # 1_799_999_970 == 0x6B49_D1E2 -> low word 0xD1E2 first, high word 0x6B49 second.
    assert utc_words == [0xD1E2, 0x6B49]
    assert _decode_word_swapped_u32(utc_words) == int(_WALL_CLOCK) - 30

    # Raw register inspection refreshes the gateway clock too.
    clock.now += 25
    raw_gateway = model.registers[GATEWAY_ADDRESS]
    assert (
        _decode_word_swapped_u32(
            [raw_gateway[REGISTER_GATEWAY_UPTIME], raw_gateway[REGISTER_GATEWAY_UPTIME + 1]]
        )
        == INITIAL_UPTIME_SECONDS + 35
    )

    model.reboot()
    clock.now += 5
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_UPTIME, 2) == [5, 0]


def test_flags_and_refused_registers() -> None:
    model, _ = _model()

    for flag, register in (
        ("error", REGISTER_ERROR_STATUS),
        ("filter", REGISTER_FILTER_CHANGE_DUE),
        ("frost", REGISTER_FROST_PROTECTION_ACTIVE),
    ):
        model.set_flag(2, flag, True)
        assert _read_words(model, 2, register, 1) == [1]
        model.set_flag(2, flag, False)
        assert _read_words(model, 2, register, 1) == [0]

    with pytest.raises(ValueError):
        model.set_flag(2, "smoke", True)
    with pytest.raises(ValueError):
        model.set_flag(GATEWAY_ADDRESS, "filter", True)

    before_value = model.peek(2, 41007)
    model.refuse(2, (41007, 41007))
    assert model.read(2, 41006, 6) == ILLEGAL_DATA_ADDRESS
    assert model.write(2, 41007, 1) == ILLEGAL_DATA_ADDRESS
    assert model.writes == 0
    assert model.peek(2, 41007) == before_value
    assert model.refused(2) == {41007}
    model.refuse(2, (41007, 41007), refused=False)
    _read_words(model, 2, 41006, 6)

    model.refuse(GATEWAY_ADDRESS, (REGISTER_GATEWAY_UPTIME, REGISTER_GATEWAY_UPTIME + 1))
    assert model.read(GATEWAY_ADDRESS, REGISTER_GATEWAY_UPTIME, 2) == ILLEGAL_DATA_ADDRESS
    assert "gateway refuses 41019-41020" in model.describe()

    for bad_range in ((-1, 0), (0, 0x10000), (41008, 41007), (True, 1), (0, True), (False, 5)):
        with pytest.raises(ValueError):
            model.refuse(2, bad_range)
    assert model.refused(2) == frozenset()

    for register, count in (
        (-1, 1),
        (0x10000, 1),
        (0xFFFF, 2),
        (41000, 0),
        (41000, -1),
        (True, 1),
        (41000, True),
    ):
        with pytest.raises(ValueError):
            model.peek(2, register, count)


def test_set_register_makes_other_addresses_readable() -> None:
    model, _ = _model()

    model.set_register(2, 51100, 4354)
    model.set_register(2, 0xFFFF, 42)
    model.set_register(GATEWAY_ADDRESS, 52000, 7)

    assert _read_words(model, 2, 51100, 1) == [4354]
    assert _read_words(model, 2, 0xFFFF, 1) == [42]
    assert _read_words(model, GATEWAY_ADDRESS, 52000, 1) == [7]

    # Setting a previously refused register clears the refusal for both reads and writes.
    model.refuse(2, (41007, 41007))
    model.refuse(2, (51100, 51100))
    model.set_register(2, 41007, 500)
    model.set_register(2, 51100, 4356)
    assert model.refused(2) == frozenset()
    assert _read_words(model, 2, 41007, 1) == [500]
    assert _read_words(model, 2, 51100, 1) == [4356]
    assert model.write(2, 41007, 501) is None
    assert model.write(2, 51100, 4357) is None

    for register, value in (
        (-1, 0),
        (70000, 0),
        (41006, -1),
        (41006, 70000),
        (True, 0),
        (False, 0),
        (41006, True),
        (41006, False),
    ):
        with pytest.raises(ValueError):
            model.set_register(2, register, value)


def test_describe_summarises_units_and_overrides() -> None:
    model, _ = _model({2: "ii_fc_voc", 3: "ii_plain"}, warmup_seconds=30)
    model.unpair(3)
    model.set_silent(2, True)
    model.refuse(2, (41007, 41008))
    model.refuse(2, (41010, 41010))
    model.refuse(2, (41012, 41013))
    _write_all(model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, 100)))

    summary = model.describe()

    assert "warm-up 30 s left" in summary
    assert "units listed [2]" in summary
    assert "unit 2: ii_fc_voc (paired, silent), status 3/100/100" in summary
    assert "readable set registers 41120-41121" in summary
    assert "refuses 41007-41008, 41010, 41012-41013" in summary
    assert "unit 3: ii_plain (not paired)" in summary


def test_captures_override_registers_and_readability() -> None:
    model, _ = _model()
    model.refuse(2, (41006, 41006))

    model.apply_register_map(
        {
            "metadata": {"slave": 2, "label": "capture"},
            "values": {"41006": 50, "41007": None, "41120": None, "41132": None, "51100": 4354},
        }
    )

    # A concrete value clears any prior refusal on that register.
    assert _read_words(model, 2, 41006, 1) == [50]
    assert model.read(2, 41007, 1) == ILLEGAL_DATA_ADDRESS
    assert _read_words(model, 2, 51100, 1) == [4354]
    # Unreadable set registers in a capture only mean "not written yet".
    assert model.read(2, REGISTER_MODE, 1) == ACKNOWLEDGE
    assert model.refused(2) == {41007}


def test_register_maps_round_trip() -> None:
    source, _ = _model({2: "ii_fc_voc", 3: "ii_plain"})
    source.pair(4, "ii_f")
    source.unpair(3)
    source.set_register(2, 41006, 55)
    source.refuse(2, (41012, 41012))
    source.refuse(GATEWAY_ADDRESS, (REGISTER_GATEWAY_UPTIME, REGISTER_GATEWAY_UPTIME + 1))
    data = json.loads(json.dumps(source.to_register_map()))
    # Stale node count in the gateway map must be overwritten by the paired unit list.
    data["gateway"]["registers"][str(REGISTER_GATEWAY_NUMBER_OF_NODES)] = 9

    target, _ = _model({2: "ii_plain"})
    target.apply_register_map(data)

    assert data["format"] == 1
    assert target.units == source.units
    assert target.paired == [2, 4]
    assert _read_words(target, GATEWAY_ADDRESS, REGISTER_GATEWAY_NUMBER_OF_NODES, 3) == [2, 2, 4]
    assert target.peek(2, 41006) == [55]
    assert target.refused(2) == {41012}
    assert target.refused(GATEWAY_ADDRESS) == {
        REGISTER_GATEWAY_UPTIME,
        REGISTER_GATEWAY_UPTIME + 1,
    }
    # Write-only APPLY must stay unreadable across register-map round trips.
    assert str(REGISTER_APPLY) not in data["units"]["2"]["registers"]
    assert target.read(2, REGISTER_APPLY, 1) == ILLEGAL_DATA_ADDRESS

    # Omitting "profile" for an already-configured unit keeps its existing profile.
    target.apply_register_map({"format": 1, "units": {"2": {"registers": {"41006": 61}}}})
    assert target.units[2] == "ii_fc_voc"
    assert target.peek(2, 41006) == [61]


def test_apply_register_map_rejects_bad_register_atomically() -> None:
    model, _ = _model()
    before = model.peek(2, 41006)

    with pytest.raises(RegisterMapError):
        model.apply_register_map(
            {
                "metadata": {"slave": 2},
                "values": {"41006": 99, "41007": True},
            }
        )

    assert model.peek(2, 41006) == before


@pytest.mark.parametrize(
    "data",
    [
        pytest.param({"format": 99}, id="format"),
        pytest.param({"format": True}, id="format-bool"),
        pytest.param({"format": 1.0}, id="format-float"),
        pytest.param({"format": 1, "units": []}, id="units-type"),
        pytest.param({"format": 1, "gateway": []}, id="gateway-type"),
        pytest.param({"format": 1, "gateway": {"registers": []}}, id="gateway-registers-type"),
        pytest.param({"format": 1, "units": {"4": {}}}, id="missing-profile"),
        pytest.param({"format": 1, "units": {"4": {"profile": 123}}}, id="profile-type"),
        pytest.param(
            {"format": 1, "units": {"2": {"profile": "ii_f", "paired": "false"}}},
            id="paired-type",
        ),
        pytest.param({"format": 1, "units": {"abc": {"profile": "ii_f"}}}, id="unit-key"),
        pytest.param({"format": 1, "units": {"+2": {"profile": "ii_f"}}}, id="unit-key-plus"),
        pytest.param({"format": 1, "units": {"٢": {"profile": "ii_f"}}}, id="unit-key-non-ascii"),
        pytest.param({"format": 1, "units": {"20": {"profile": "ii_f"}}}, id="address"),
        pytest.param({"format": 1, "units": {"4": {"profile": "nope"}}}, id="profile"),
        pytest.param({"format": 1, "units": {"2": []}}, id="unit-type"),
        pytest.param({"format": 1, "units": {"2": {"registers": []}}}, id="registers-type"),
        pytest.param({"format": 1, "units": {"2": {"registers": {"x": 1}}}}, id="register"),
        pytest.param({"format": 1, "units": {"2": {"registers": {"-1": 1}}}}, id="register-neg"),
        pytest.param(
            {"format": 1, "units": {"2": {"registers": {"+41006": 1}}}}, id="register-plus"
        ),
        pytest.param(
            {"format": 1, "units": {"2": {"registers": {"٤١٠٠٦": 1}}}}, id="register-non-ascii"
        ),
        pytest.param({"format": 1, "units": {"2": {"registers": {"70000": 1}}}}, id="range"),
        pytest.param({"format": 1, "units": {"2": {"registers": {"41006": -1}}}}, id="value-neg"),
        pytest.param(
            {"format": 1, "units": {"2": {"registers": {"41006": 65536}}}}, id="value-high"
        ),
        pytest.param({"format": 1, "units": {"2": {"registers": {"41006": 1.5}}}}, id="value"),
        pytest.param({"format": 1, "units": {"2": {"registers": {"41006": True}}}}, id="bool"),
        pytest.param({"metadata": {"slave": 5}, "values": {}}, id="capture-unit"),
        pytest.param({"metadata": {"slave": True}, "values": {}}, id="capture-slave-bool-true"),
        pytest.param({"metadata": {"slave": False}, "values": {}}, id="capture-slave-bool-false"),
        pytest.param({"metadata": {"slave": 2.0}, "values": {}}, id="capture-slave-float"),
        pytest.param({"metadata": [], "values": {}}, id="capture-metadata"),
        pytest.param({"metadata": {"slave": 2}, "values": []}, id="capture-values"),
    ],
)
def test_invalid_register_maps_are_rejected(data: dict[str, object]) -> None:
    model, _ = _model()

    with pytest.raises(RegisterMapError):
        model.apply_register_map(data)


def test_load_register_map_reports_unreadable_files(tmp_path: Path) -> None:
    path = tmp_path / "map.json"
    with pytest.raises(RegisterMapError, match="cannot read"):
        load_register_map(path)
    path.write_text("{", encoding="utf-8")
    with pytest.raises(RegisterMapError, match="cannot read"):
        load_register_map(path)
    path.write_text("[]", encoding="utf-8")
    with pytest.raises(RegisterMapError, match="JSON object"):
        load_register_map(path)
    path.write_text('{"format": 1}', encoding="utf-8")
    assert load_register_map(path) == {"format": 1}


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("0", (0, 0)),
        ("65535", (65535, 65535)),
        ("0-65535", (0, 65535)),
        ("41007", (41007, 41007)),
        ("41007-41008", (41007, 41008)),
    ],
)
def test_parse_register_range(text: str, expected: tuple[int, int]) -> None:
    assert parse_register_range(text) == expected


@pytest.mark.parametrize(
    "text",
    [
        "",
        "x",
        "-",
        "-1",
        "-41007",
        "41007-",
        "41007--41008",
        "41008-41007",
        "1-2-3",
        "70000",
        "0-65536",
        "+41007",
        "41_007",
        " 41007 ",
        "41007- 41008",
        "٤١٠٠٧",
        "41007-٤١٠٠٨",
    ],
)
def test_parse_register_range_rejects_invalid_ranges(text: str) -> None:
    with pytest.raises(ValueError):
        parse_register_range(text)


def test_unit_registers_encodes_wide_setup_code_and_validates_profile() -> None:
    registers = unit_registers("ii_plain", 0x123456)
    assert registers[REGISTER_APP_SETUP_CODE] == 0x3456
    assert registers[REGISTER_APP_SETUP_CODE + 1] == 0x0012
    with pytest.raises(ValueError):
        unit_registers("nope", 1)


def test_invalid_model_arguments_are_rejected() -> None:
    for bad_seconds in (-1, float("nan"), float("inf"), True):
        with pytest.raises(ValueError):
            MockGatewayModel({2: "ii_plain"}, warmup_seconds=bad_seconds)
        with pytest.raises(ValueError):
            MockGatewayModel({2: "ii_plain"}, settle_seconds=bad_seconds)
    with pytest.raises(ValueError):
        MockGatewayModel({2: "ii_plain"}, silent_units=[3])
    with pytest.raises(ValueError):
        MockGatewayModel({2: "ii_plain"}, silent_units=[GATEWAY_ADDRESS])
    with pytest.raises(ValueError):
        MockGatewayModel({GATEWAY_ADDRESS: "ii_plain"})
    with pytest.raises(ValueError):
        MockGatewayModel({True: "ii_plain"})
    with pytest.raises(ValueError):
        MockGatewayModel({17: "ii_plain"})
    with pytest.raises(ValueError):
        MockGatewayModel({2: "nope"})

    model, _ = _model()
    for bad_seconds in (-1, float("nan"), float("inf"), True):
        with pytest.raises(ValueError):
            model.reboot(bad_seconds)
        with pytest.raises(ValueError):
            model.start_warmup(bad_seconds)
    with pytest.raises(ValueError):
        model.check_address(9)
    with pytest.raises(ValueError):
        model.check_address(True)
    with pytest.raises(ValueError):
        MockGatewayModel({2: "ii_plain"}, intensive_status_encoding="invalid")  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        model.intensive_status_encoding = "invalid"  # type: ignore[assignment]


def test_write_history_records_accepted_writes_per_unit() -> None:
    model, _ = _model({2: "ii_fc_voc", 3: "ii_f"})
    assert model.write_history == []
    assert model.writes_for(2) == []
    assert model.writes_for(3) == []

    # Rejected writes are not added to write_history.
    model.refuse(2, (REGISTER_EXTRACT_AIR_TARGET_LEVEL, REGISTER_EXTRACT_AIR_TARGET_LEVEL))
    assert model.write(2, REGISTER_EXTRACT_AIR_TARGET_LEVEL, 60) == ILLEGAL_DATA_ADDRESS
    assert model.write(2, REGISTER_CURRENT_LEVEL, 0x10000) == ILLEGAL_DATA_VALUE
    assert model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_NUMBER_OF_NODES, 3) == ILLEGAL_DATA_ADDRESS
    assert model.write_history == []
    assert model.writes == 0

    _write_all(model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, 100)), address=2)
    _write_all(
        model,
        ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW)),
        address=3,
    )

    assert model.write_history == [
        (2, REGISTER_MODE, MODE_MANUAL),
        (2, REGISTER_CURRENT_LEVEL, 100),
        (2, REGISTER_APPLY, 0),
        (3, REGISTER_MODE, MODE_MANUAL),
        (3, REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW),
        (3, REGISTER_APPLY, 0),
    ]
    assert model.writes_for(2) == [
        (REGISTER_MODE, MODE_MANUAL),
        (REGISTER_CURRENT_LEVEL, 100),
        (REGISTER_APPLY, 0),
    ]
    assert model.writes_for(3) == [
        (REGISTER_MODE, MODE_MANUAL),
        (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW),
        (REGISTER_APPLY, 0),
    ]
    assert model.writes == 6

    model.clear_write_history()
    assert model.write_history == []
    assert model.writes_for(2) == []
    assert model.writes == 6

    with pytest.raises(ValueError):
        model.writes_for(9)
    with pytest.raises(ValueError):
        model.writes_for(True)


def test_intensive_status_encoding_and_override_registers() -> None:
    model, _ = _model(intensive_status_encoding="0/0")
    assert model.intensive_status_encoding == "0/0"

    _write_all(
        model,
        ((REGISTER_PRESET_MODE, MODE_MANUAL), (REGISTER_PRESET_VALUE, PRESET_MODE_CODE_INTENSIVE)),
    )
    assert _status_and_airflow(model) == ([0, 0, 0], [80, 80])
    assert _read_words(model, 2, REGISTER_OVERRIDE_MODE_STATUS, 3) == [
        MODE_MANUAL,
        PRESET_MODE_CODE_INTENSIVE,
        0,
    ]

    # On a cold unit (41120 unwritten), bare 41123/41124=0 leaves intensive active.
    _write_all(model, ((REGISTER_PRESET_MODE, 0), (REGISTER_PRESET_VALUE, 0)))
    assert _status_and_airflow(model) == ([0, 0, 0], [80, 80])
    assert _read_words(model, 2, REGISTER_OVERRIDE_MODE_STATUS, 3) == [
        MODE_MANUAL,
        PRESET_MODE_CODE_INTENSIVE,
        0,
    ]

    # Rewriting the base mode in the same commit exits intensive cleanly.
    _write_all(
        model,
        (
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, 80),
        ),
    )
    assert _status_and_airflow(model) == ([MODE_MANUAL, 80, 80], [40, 40])
    assert _read_words(model, 2, REGISTER_OVERRIDE_MODE_STATUS, 3) == [0, 0, 0]

    # Switching encoding via property updates subsequent commits.
    model.intensive_status_encoding = "3/227"
    _write_all(
        model,
        ((REGISTER_PRESET_MODE, MODE_MANUAL), (REGISTER_PRESET_VALUE, PRESET_MODE_CODE_INTENSIVE)),
    )
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_INTENSIVE, PRESET_MODE_CODE_INTENSIVE],
        [80, 80],
    )
    assert _read_words(model, 2, REGISTER_OVERRIDE_MODE_STATUS, 3) == [0, 0, 0]

    # App-triggered intensive sets 0/0/0 + 41103..41105 = [3, 227, 0]; non-intensive clears them.
    model.app_change(2, "intensive")
    assert _status_and_airflow(model) == ([0, 0, 0], [80, 80])
    assert _read_words(model, 2, REGISTER_OVERRIDE_MODE_STATUS, 3) == [
        MODE_MANUAL,
        PRESET_MODE_CODE_INTENSIVE,
        0,
    ]
    model.app_change(2, "low")
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_LOW, PRESET_MODE_CODE_LOW],
        [20, 20],
    )
    assert _read_words(model, 2, REGISTER_OVERRIDE_MODE_STATUS, 3) == [0, 0, 0]


@pytest.mark.parametrize("encoding", ["3/227", "0/0"])
def test_expire_intensive_leaves_shadow_registers_latched(
    encoding: IntensiveStatusEncoding,
) -> None:
    model, _ = _model(intensive_status_encoding=encoding)
    expected_intensive_status = (
        [0, 0, 0]
        if encoding == "0/0"
        else [MODE_MANUAL, PRESET_MODE_CODE_INTENSIVE, PRESET_MODE_CODE_INTENSIVE]
    )

    _write_all(
        model,
        (
            (REGISTER_MODE, MODE_SENSOR_CONTROL),
            (REGISTER_CURRENT_LEVEL, MODE_HUMIDITY_CONTROL_VALUE),
        ),
    )
    assert _status_and_airflow(model) == ([MODE_SENSOR_CONTROL, 112, 112], [40, 40])

    _write_all(
        model,
        ((REGISTER_PRESET_MODE, MODE_MANUAL), (REGISTER_PRESET_VALUE, PRESET_MODE_CODE_INTENSIVE)),
    )
    assert _status_and_airflow(model) == (expected_intensive_status, [80, 80])

    # Self-expiry clears status/override registers and restores base mode while keeping 41123/41124.
    model.expire_intensive(2)
    assert _read_words(model, 2, REGISTER_PRESET_MODE, 2) == [
        MODE_MANUAL,
        PRESET_MODE_CODE_INTENSIVE,
    ]
    assert _read_words(model, 2, REGISTER_OVERRIDE_MODE_STATUS, 3) == [0, 0, 0]
    assert _status_and_airflow(model) == ([MODE_SENSOR_CONTROL, 112, 112], [40, 40])

    # Any later commit that does not clear 41123/41124 re-triggers intensive (HW-1).
    _write_all(model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, 100)))
    assert _status_and_airflow(model) == (expected_intensive_status, [80, 80])

    # Clearing 41123/41124 in the commit lets the base mode apply cleanly.
    _write_all(
        model,
        (
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, 100),
        ),
    )
    assert _read_words(model, 2, REGISTER_OVERRIDE_MODE_STATUS, 3) == [0, 0, 0]
    assert _status_and_airflow(model) == ([MODE_MANUAL, 100, 100], [50, 50])

    with pytest.raises(ValueError):
        model.expire_intensive(GATEWAY_ADDRESS)
    with pytest.raises(ValueError):
        model.expire_intensive(9)


def test_external_override_masks_status_until_released() -> None:
    model, clock = _model({2: "ii_fc_voc", 3: "s_plain"}, settle_seconds=2.0)

    # Default airflow uses REGISTER_EXTERNAL_INPUT_LEVEL capped by profile max.
    model.set_register(3, REGISTER_EXTERNAL_INPUT_LEVEL, 100)
    model.set_external_override(2, True)
    model.set_external_override(3, True, override_mode=12, override_sub_mode=100)
    assert _status_and_airflow(model, address=2) == ([0, 0, 0], [60, 60])
    assert _read_words(model, 2, REGISTER_OVERRIDE_MODE_STATUS, 3) == [0, 0, 0]
    assert _status_and_airflow(model, address=3) == ([0, 0, 0], [_S_MAX, _S_MAX])
    assert _read_words(model, 3, REGISTER_OVERRIDE_MODE_STATUS, 3) == [12, 100, 0]
    assert "external override 12/100" in model.describe()

    # Explicit override mode/sub-mode and airflow stay active across Modbus commits.
    model.set_external_override(2, True, override_mode=12, override_sub_mode=60, airflow=80)
    assert _status_and_airflow(model, address=2) == ([0, 0, 0], [80, 80])
    assert _read_words(model, 2, REGISTER_OVERRIDE_MODE_STATUS, 3) == [12, 60, 0]

    _write_all(
        model,
        (
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW),
        ),
        address=2,
    )
    assert model.peek(2, REGISTER_MODE, 2) == [MODE_MANUAL, PRESET_MODE_CODE_LOW]
    assert _status_and_airflow(model, address=2) == ([0, 0, 0], [80, 80])
    assert _read_words(model, 2, REGISTER_OVERRIDE_MODE_STATUS, 3) == [12, 60, 0]
    clock.now += 5.0
    assert _status_and_airflow(model, address=2) == ([0, 0, 0], [80, 80])
    # App changes and expire_intensive also leave an active external override intact.
    model.app_change(2, "high")
    model.expire_intensive(2)
    assert _status_and_airflow(model, address=2) == ([0, 0, 0], [80, 80])

    # Releasing the override immediately applies the base mode stored underneath.
    model.set_external_override(2, False)
    assert _status_and_airflow(model, address=2) == (
        [MODE_MANUAL, PRESET_MODE_CODE_LOW, PRESET_MODE_CODE_LOW],
        [20, 20],
    )
    assert _read_words(model, 2, REGISTER_OVERRIDE_MODE_STATUS, 3) == [0, 0, 0]

    # Invalid arguments are rejected.
    with pytest.raises(ValueError):
        model.set_external_override(GATEWAY_ADDRESS, True)
    with pytest.raises(ValueError):
        model.set_external_override(9, True)
    with pytest.raises(ValueError):
        model.set_external_override(2, 1)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        model.set_external_override(2, True, override_mode=-1)
    with pytest.raises(ValueError):
        model.set_external_override(2, True, override_sub_mode=0x10000)
    with pytest.raises(ValueError):
        model.set_external_override(2, True, override_mode=True)
    with pytest.raises(ValueError):
        model.set_external_override(2, True, airflow=-1)
    with pytest.raises(ValueError):
        model.set_external_override(2, True, airflow=101)
    with pytest.raises(ValueError):
        model.set_external_override(3, True, airflow=98)
    with pytest.raises(ValueError):
        model.set_external_override(2, True, airflow=True)


def test_staged_registers_persist_without_apply_until_next_commit() -> None:
    model, _ = _model()

    # Partial unbalanced write staged without 41132 = 0 leaves status unchanged (HW-8).
    assert model.write(2, REGISTER_MODE, MODE_UNBALANCED) is None
    assert model.write(2, REGISTER_CURRENT_LEVEL, 60) is None
    assert model.peek(2, REGISTER_MODE, 2) == [MODE_UNBALANCED, 60]
    assert _status_and_airflow(model) == ([MODE_MANUAL, 80, 80], [40, 40])

    # A later intensive commit activates intensive while the staged base registers remain.
    _write_all(
        model,
        ((REGISTER_PRESET_MODE, MODE_MANUAL), (REGISTER_PRESET_VALUE, PRESET_MODE_CODE_INTENSIVE)),
    )
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_INTENSIVE, PRESET_MODE_CODE_INTENSIVE],
        [80, 80],
    )

    # Clearing intensive without rewriting base registers exposes the staged unbalanced mode.
    _write_all(model, ((REGISTER_PRESET_MODE, 0), (REGISTER_PRESET_VALUE, 0)))
    assert _status_and_airflow(model) == ([MODE_UNBALANCED, 60, 80], [40, 30])


def _write_tag(model: MockGatewayModel, address: int, tag_id: int, raw: int) -> int | None:
    assert model.write(address, REGISTER_TAG_WRITE_ID, tag_id) is None
    assert model.write(address, REGISTER_TAG_WRITE_SUBINDEX, 0) is None
    assert model.write(address, REGISTER_TAG_WRITE_VALUE_LOW, raw & 0xFFFF) is None
    return model.write(address, REGISTER_TAG_WRITE_VALUE_HIGH, (raw >> 16) & 0xFFFF)


def _read_tag(model: MockGatewayModel, address: int, tag_id: int) -> int:
    assert model.write(address, REGISTER_TAG_READ_SELECTOR, tag_id) is None
    return _decode_word_swapped_u32(_read_words(model, address, REGISTER_TAG_VALUE_LOW, 2))


def _stage_schedule_slot(
    model: MockGatewayModel,
    address: int,
    slot: int,
    day: int,
    hour: int,
    minute: int,
    mode_reg: int,
    value_1: int,
    value_2: int,
) -> None:
    for register, value in (
        (REGISTER_SCHEDULE_SLOT, slot),
        (REGISTER_SCHEDULE_WEEKDAY, day),
        (REGISTER_SCHEDULE_HOUR, hour),
        (REGISTER_SCHEDULE_MINUTE, minute),
        (REGISTER_SCHEDULE_MODE, mode_reg),
        (REGISTER_SCHEDULE_VALUE_1, value_1),
        (REGISTER_SCHEDULE_VALUE_2, value_2),
    ):
        assert model.write(address, register, value) is None


def test_default_tags_match_quick_mode_and_profile_catalog() -> None:
    for profile in PROFILE_METADATA:
        tags = unit_default_tags(profile)
        expected_ids = {spec.tag_id for spec in device_settings_for_profile(profile)}
        assert set(tags) == expected_ids
        assert tags[11] == 80
        assert tags[12] == 15
        assert tags[13] == 20
        assert tags[14] == 30
        assert tags[15] == 60

    model, _ = _model({2: "ii_fc_voc", 3: "s_plain"})
    assert model.tag_value(2, 81) == 6
    assert model.tag_value(2, 82) == 60
    assert model.tag_value(2, 58) == 360
    assert model.tag_value(2, 152) == 1500
    assert model.tag_value(3, 13) == 20
    with pytest.raises(ValueError):
        model.tag_value(3, 58)
    with pytest.raises(ValueError):
        model.tag_value(2, True)
    with pytest.raises(ValueError):
        model.tag_value(GATEWAY_ADDRESS, 13)

    model.set_tag(2, 81, 14)
    assert model.tag_value(2, 81) == 14
    with pytest.raises(ValueError):
        model.set_tag(3, 58, 120)
    with pytest.raises(ValueError):
        model.set_tag(2, 8, 4)
    with pytest.raises(ValueError):
        model.set_tag(2, 13, True)


def test_tag_and_schedule_register_access_classes_and_cold_acknowledge() -> None:
    model, _ = _model({2: "ii_fc_voc"})

    # 41125 stays unmapped while 41126 is in SET_REGISTERS and starts cold 0x05.
    assert 41125 not in SET_REGISTERS
    assert REGISTER_SCHEDULER_COMMAND in SET_REGISTERS
    assert model.read(2, 41125, 1) == ILLEGAL_DATA_ADDRESS
    assert model.write(2, 41125, 1) == ILLEGAL_DATA_ADDRESS
    assert model.read(2, REGISTER_SCHEDULER_COMMAND, 1) == ACKNOWLEDGE

    # Read-only registers reject FC 0x06 with Illegal Data Address.
    for register in READ_ONLY_REGISTERS:
        assert model.write(2, register, 1) == ILLEGAL_DATA_ADDRESS

    # Write-only registers reject FC 0x03 with Illegal Data Address.
    for register in WRITE_ONLY_REGISTERS:
        assert model.read(2, register, 1) == ILLEGAL_DATA_ADDRESS

    # Cold 0x05 on 40901..40902 and 40954 until tag select / commit.
    assert model.read(2, REGISTER_TAG_VALUE_LOW, 2) == ACKNOWLEDGE
    assert model.read(2, REGISTER_TAG_VALUE_HIGH, 1) == ACKNOWLEDGE
    assert model.read(2, REGISTER_TAG_WRITE_STATUS, 1) == ACKNOWLEDGE

    # Selecting a tag unlocks 40901..40902 while 40954 stays cold 0x05 until a write commits.
    assert _read_tag(model, 2, 13) == 20
    assert model.read(2, REGISTER_TAG_WRITE_STATUS, 1) == ACKNOWLEDGE

    # Writing a tag unlocks 40954 = 2 and persists in NVM across reboot.
    assert _write_tag(model, 2, 13, 25) is None
    assert _read_words(model, 2, REGISTER_TAG_WRITE_STATUS, 1) == [TAG_WRITE_STATUS_SUCCESS]
    assert model.write(2, REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_CLEAR) is None
    assert _read_words(model, 2, REGISTER_SCHEDULER_COMMAND, 1) == [SCHEDULER_COMMAND_CLEAR]
    assert REGISTER_SCHEDULER_COMMAND in model.readable_set_registers(2)

    # Reboot re-locks cold tag and set registers while preserving NVM tag values.
    model.reboot()
    assert model.read(2, REGISTER_TAG_VALUE_LOW, 2) == ACKNOWLEDGE
    assert model.read(2, REGISTER_TAG_WRITE_STATUS, 1) == ACKNOWLEDGE
    assert model.read(2, REGISTER_SCHEDULER_COMMAND, 1) == ACKNOWLEDGE
    assert _read_tag(model, 2, 13) == 25


def test_tag_read_write_validation_and_refused_tags() -> None:
    model, _ = _model({2: "ii_f", 3: "s_plain"}, refused_tags={3: (60, 61)})

    assert model.refused_tags(3) == frozenset({60, 61})
    assert "refused tags 60-61" in model.describe()

    # Unknown, service, profile-incompatible, and unit-refused tags fail with 0x02.
    for address, bad_tag in (
        (2, 0),
        (2, 100),
        (2, 60110),
        (2, 151),
        (3, 58),
        (3, 65),
        (3, 60),
    ):
        before_writes = model.writes
        assert model.write(address, REGISTER_TAG_READ_SELECTOR, bad_tag) == ILLEGAL_DATA_ADDRESS
        assert model.writes == before_writes
        assert _write_tag(model, address, bad_tag, 10) == ILLEGAL_DATA_ADDRESS

    # Committing 40952 without staging 40949 fails with 0x02.
    model.reboot()
    assert model.write(2, REGISTER_TAG_WRITE_VALUE_HIGH, 0) == ILLEGAL_DATA_ADDRESS

    # Out-of-bounds value or non-zero subindex fails with 0x03 without mutating NVM.
    assert _write_tag(model, 2, 8, 4) == ILLEGAL_DATA_VALUE
    assert _write_tag(model, 2, 81, 101) == ILLEGAL_DATA_VALUE
    assert _write_tag(model, 2, 13, 0x10014) == ILLEGAL_DATA_VALUE
    assert model.tag_value(2, 8) == 5
    assert model.tag_value(2, 81) == 6
    assert model.write(2, REGISTER_TAG_WRITE_ID, 13) is None
    assert model.write(2, REGISTER_TAG_WRITE_SUBINDEX, 1) is None
    assert model.write(2, REGISTER_TAG_WRITE_VALUE_LOW, 25) is None
    assert model.write(2, REGISTER_TAG_WRITE_VALUE_HIGH, 0) == ILLEGAL_DATA_VALUE
    assert model.tag_value(2, 13) == 20

    # Un-refusing a tag re-enables reads and writes.
    model.refuse_tags(3, (60,), refused=False)
    assert model.refused_tags(3) == frozenset({61})
    assert _read_tag(model, 3, 60) == 10
    assert _write_tag(model, 3, 60, 20) is None
    assert _read_tag(model, 3, 60) == 20

    for bad in (-1, 0x10000, True):
        with pytest.raises(ValueError):
            model.refuse_tags(3, (bad,))
    with pytest.raises(ValueError):
        model.refuse_tags(GATEWAY_ADDRESS, (13,))


def test_live_preset_and_program_airflow_coupled_to_tag_store_and_settle() -> None:
    model, clock = _model({2: "ii_f", 3: "s_f", 4: "ii_plain"}, settle_seconds=1.5)

    # Active LOW preset updates live airflow via Tag 13 respecting settle_seconds.
    _write_all(
        model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW))
    )
    clock.now += 1.5
    assert _status_and_airflow(model, address=2) == (
        [MODE_MANUAL, PRESET_MODE_CODE_LOW, PRESET_MODE_CODE_LOW],
        [20, 20],
    )
    assert _write_tag(model, 2, 13, 25) is None
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [20, 20]
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [25, 25]

    # Updating an unrelated tag does not alter the active mode's airflow.
    assert _write_tag(model, 2, 15, 75) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [25, 25]

    # Switching to HIGH immediately uses updated Tag 15 = 75.
    _write_all(
        model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_HIGH))
    )
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [75, 75]

    # Active INTERVAL updates from Tag 66; active NIGHT updates asymmetric supply/extract (60/61).
    _write_all(
        model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_INTERVAL))
    )
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [30, 30]
    assert _write_tag(model, 2, 66, 45) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [45, 45]

    _write_all(
        model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_NIGHT))
    )
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [10, 10]
    assert _write_tag(model, 2, 60, 25) is None
    assert _write_tag(model, 2, 61, 15) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [15, 25]

    # TEMPERATURE_PROGRAM uses Tag 65 when supply temp (17.5 C) is inside [Tag 81/2, Tag 82/2].
    _write_all(
        model,
        (
            (REGISTER_MODE, MODE_SENSOR_CONTROL),
            (REGISTER_CURRENT_LEVEL, MODE_TEMPERATURE_PROGRAM_VALUE),
        ),
    )
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [30, 30]
    assert _write_tag(model, 2, 65, 50) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [50, 50]
    # Raising min temp (Tag 81) to 20.0 C (raw 40) pauses flow (17.5 < 20.0).
    assert _write_tag(model, 2, 81, 40) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [0, 0]
    assert _write_tag(model, 2, 81, 6) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [50, 50]

    # Plain unit stays at 0/0 in temperature_program because it has no supply temp sensor.
    _write_all(
        model,
        (
            (REGISTER_MODE, MODE_SENSOR_CONTROL),
            (REGISTER_CURRENT_LEVEL, MODE_TEMPERATURE_PROGRAM_VALUE),
        ),
        address=4,
    )
    clock.now += 1.5
    assert _read_words(model, 4, REGISTER_EXTRACT_AIR_FLOW, 2) == [0, 0]

    # Intensive (both encodings) follows Tag 11 and clamps to 97 m3/h on M-WRG-S while storing 100.
    model.intensive_status_encoding = "0/0"
    _write_all(
        model,
        ((REGISTER_PRESET_MODE, MODE_MANUAL), (REGISTER_PRESET_VALUE, PRESET_MODE_CODE_INTENSIVE)),
        address=3,
    )
    clock.now += 1.5
    assert _read_words(model, 3, REGISTER_EXTRACT_AIR_FLOW, 2) == [80, 80]
    assert _write_tag(model, 3, 13, 30) is None
    clock.now += 1.5
    assert _read_words(model, 3, REGISTER_EXTRACT_AIR_FLOW, 2) == [80, 80]
    assert _write_tag(model, 3, 11, 100) is None
    clock.now += 1.5
    assert _read_tag(model, 3, 11) == 100
    assert _read_words(model, 3, REGISTER_EXTRACT_AIR_FLOW, 2) == [_S_MAX, _S_MAX]

    # Non-finite supply temperature causes temperature_program to pause at 0/0.
    for reg, word in word_swapped_float(REGISTER_SUPPLY_AIR_TEMPERATURE, float("nan")).items():
        model.set_register(2, reg, word)
    assert _write_tag(model, 2, 65, 45) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [0, 0]

    # External override suppresses live tag airflow recalculation until released.
    model.set_external_override(2, True, airflow=60)
    assert _write_tag(model, 2, 65, 90) is None
    clock.now += 1.5
    assert _read_words(model, 2, REGISTER_EXTRACT_AIR_FLOW, 2) == [60, 60]


def test_schedule_register_hole_and_crud_autosort_autocompact_deleteall() -> None:
    model, _ = _model({2: "ii_f"})

    # 49003..49010 is an unmapped hole: single reads, spanning reads, and writes all fail 0x02.
    for hole_reg in range(49003, 49011):
        assert model.read(2, hole_reg, 1) == ILLEGAL_DATA_ADDRESS
        assert model.write(2, hole_reg, 0) == ILLEGAL_DATA_ADDRESS
    assert model.read(2, REGISTER_SCHEDULE_COMMAND, 18) == ILLEGAL_DATA_ADDRESS

    # Invalid command or out-of-range slot returns 0x03.
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, 5) == ILLEGAL_DATA_VALUE
    assert model.write(2, REGISTER_SCHEDULE_SLOT, 42) is None
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ) == ILLEGAL_DATA_VALUE

    # Empty READ slot 0 returns [0, 3, 1] and zeroes 49012..49017 while keeping 49011 = 0.
    assert model.write(2, REGISTER_SCHEDULE_SLOT, 0) is None
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [
        SCHEDULE_COMMAND_READ,
        SCHEDULE_STATUS_FINISHED,
        SCHEDULE_RESULT_EMPTY,
    ]
    assert _read_words(model, 2, REGISTER_SCHEDULE_SLOT, 7) == [0, 0, 0, 0, 0, 0, 0]

    # ADD 3 unsorted points (Wed 14:00 LOW, Mon 08:00 MED, Fri 20:00 MANUAL 50) -> auto-sorted.
    for slot, day, hour, minute, mode_reg, v1, v2 in (
        (0, 2, 14, 0, MODE_MANUAL, PRESET_MODE_CODE_LOW, 0),
        (1, 0, 8, 0, MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0),
        (2, 4, 20, 0, MODE_MANUAL, 205, 0),
    ):
        _stage_schedule_slot(model, 2, slot, day, hour, minute, mode_reg, v1, v2)
        assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
        assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [
            SCHEDULE_COMMAND_ADD,
            SCHEDULE_STATUS_FINISHED,
            SCHEDULE_RESULT_OK,
        ]
    assert "schedule 3 points" in model.describe()

    expected_sorted = (
        [0, 0, 8, 0, MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0],
        [1, 2, 14, 0, MODE_MANUAL, PRESET_MODE_CODE_LOW, 0],
        [2, 4, 20, 0, MODE_MANUAL, 205, 0],
    )
    for slot, expected_payload in enumerate(expected_sorted):
        assert model.write(2, REGISTER_SCHEDULE_SLOT, slot) is None
        assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ) is None
        assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [0, 3, 0]
        assert _read_words(model, 2, REGISTER_SCHEDULE_SLOT, 7) == expected_payload
    assert model.write(2, REGISTER_SCHEDULE_SLOT, 3) is None
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [0, 3, 1]
    assert _read_words(model, 2, REGISTER_SCHEDULE_SLOT, 7) == [3, 0, 0, 0, 0, 0, 0]

    # ADD rejects duplicate timestamp and profile-incompatible CO2 mode on ii_f with result 1.
    _stage_schedule_slot(model, 2, 0, 0, 8, 0, MODE_MANUAL, PRESET_MODE_CODE_HIGH, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [4, 3, 1]
    _stage_schedule_slot(model, 2, 0, 1, 9, 0, MODE_SENSOR_CONTROL, MODE_CO2_CONTROL_VALUE, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [4, 3, 1]
    assert len(model.schedule_points(2)) == 3

    # EDIT updates slot 1 in place; rejects out-of-range/missing slots and duplicates.
    _stage_schedule_slot(model, 2, 1, 2, 14, 0, MODE_MANUAL, PRESET_MODE_CODE_HIGH, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_EDIT) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [1, 3, 0]
    assert model.schedule_points(2)[1].mode == "high"

    _stage_schedule_slot(model, 2, 5, 2, 15, 0, MODE_MANUAL, PRESET_MODE_CODE_LOW, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_EDIT) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [1, 3, 1]

    _stage_schedule_slot(model, 2, 1, 0, 8, 0, MODE_MANUAL, PRESET_MODE_CODE_LOW, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_EDIT) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [1, 3, 1]

    # DELETE middle slot 1 auto-compacts slot 2 into slot 1.
    assert model.write(2, REGISTER_SCHEDULE_SLOT, 1) is None
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [2, 3, 0]
    assert [point.slot for point in model.schedule_points(2)] == [0, 1]
    assert model.schedule_points(2)[1].day_of_week == 4

    # Deleting an empty slot returns error result 1.
    assert model.write(2, REGISTER_SCHEDULE_SLOT, 2) is None
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [2, 3, 1]

    # Enforce <= 6 switchpoints per day limit.
    for hour in (9, 10, 11, 12, 13):
        _stage_schedule_slot(model, 2, 0, 0, hour, 0, MODE_MANUAL, PRESET_MODE_CODE_LOW, 0)
        assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
        assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [4, 3, 0]
    _stage_schedule_slot(model, 2, 0, 0, 14, 0, MODE_MANUAL, PRESET_MODE_CODE_LOW, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [4, 3, 1]

    # DELETEALL clears all slots atomically.
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE_ALL) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [3, 3, 0]
    assert model.schedule_points(2) == []
    assert model.write(2, REGISTER_SCHEDULE_SLOT, 0) is None
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ) is None
    assert _read_words(model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [0, 3, 1]


def test_scheduler_command_sticky_latch_and_state_transitions() -> None:
    # Deterministic Wednesday 2026-12-30 04:00 UTC (weekday == 2).
    wednesday = datetime(2026, 12, 30, 4, 0, tzinfo=UTC).timestamp()
    model, _ = _model({2: "ii_fc"}, wall_time=wednesday)

    # Start in OFF and add Mon 00:05 MED + Fri 20:00 HIGH.
    _write_all(model, ((REGISTER_MODE, MODE_OFF), (REGISTER_CURRENT_LEVEL, 0)))
    assert _status_and_airflow(model) == ([MODE_OFF, 0, 0], [0, 0])
    _stage_schedule_slot(model, 2, 0, 0, 0, 5, MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
    _stage_schedule_slot(model, 2, 1, 4, 20, 0, MODE_MANUAL, PRESET_MODE_CODE_HIGH, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None

    # 41126 = 1 activates directly from OFF and applies elapsed Mon 00:05 MED.
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
    assert _status_and_airflow(model) == ([MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0], [30, 30])
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]

    # Stale 41126 == 1 clobbers a normal 41120..41121 write that omits 41126 = 0.
    _write_all(
        model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW))
    )
    assert _status_and_airflow(model) == ([MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0], [30, 30])
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]

    # Standalone 41126 = 3 directly from active schedule (41106 == 1) restores saved prior mode (OFF).
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),))
    assert _status_and_airflow(model) == ([MODE_OFF, 0, 0], [0, 0])
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]

    # Re-enable schedule (41106 = 1), then override with 41126 = 0 + LOW (41106: 1 -> 2).
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
    assert _status_and_airflow(model) == ([MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0], [30, 30])
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]

    # Clearing 41126 = 0 alongside 41120..41121 applies LOW and transitions 41106: 1 -> 2.
    _write_all(
        model,
        (
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW),
            (REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_CLEAR),
        ),
    )
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_LOW, PRESET_MODE_CODE_LOW],
        [20, 20],
    )
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [2]

    # Standalone 41126 = 3 after a manual override (41106 == 2) keeps the manual override (LOW).
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),))
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_LOW, PRESET_MODE_CODE_LOW],
        [20, 20],
    )
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]

    # Writing a new base mode while 41126 holds stale 3 applies the new base mode cleanly.
    _write_all(
        model, ((REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_HIGH))
    )
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_HIGH, PRESET_MODE_CODE_HIGH],
        [60, 60],
    )
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]

    # Before the first switchpoint of the week (Mon 00:00), wrap around to Fri 20:00 HIGH.
    model.clock_offset = int(datetime(2026, 12, 28, 0, 0, tzinfo=UTC).timestamp() - wednesday)
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
    assert _status_and_airflow(model) == ([MODE_MANUAL, PRESET_MODE_CODE_HIGH, 0], [60, 60])
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]

    # Writing 41126 = 3 alongside a newly staged base mode applies that new mode directly.
    _write_all(
        model,
        (
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW),
            (REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),
        ),
    )
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_LOW, PRESET_MODE_CODE_LOW],
        [20, 20],
    )
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]

    # Exercise remaining schedule switchpoint modes: off, manual, unbalanced, sensor, and empty.
    for mode_reg, v1, v2, expected_status, expected_flow in (
        (MODE_OFF, 0, 0, [MODE_OFF, 0, 0], [0, 0]),
        (MODE_MANUAL, 205, 0, [MODE_MANUAL, 205, 0], [50, 50]),
        (MODE_UNBALANCED, 204, 207, [MODE_UNBALANCED, 204, 207], [70, 40]),
        (
            MODE_SENSOR_CONTROL,
            MODE_HUMIDITY_CONTROL_VALUE,
            0,
            [MODE_SENSOR_CONTROL, 112, 112],
            [70, 40],
        ),
    ):
        assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE_ALL) is None
        _stage_schedule_slot(model, 2, 0, 0, 0, 0, mode_reg, v1, v2)
        assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
        _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
        assert _status_and_airflow(model) == (expected_status, expected_flow)

    # DELETEALL resets 41106 to 0; enabling with an empty schedule sets 41106 = 1 without
    # altering current status; disabling twice exercises the no-saved-status branch cleanly.
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE_ALL) is None
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [0]
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),))
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),))
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]

    # Deleting the final remaining slot via DELETE also resets 41106 to 0.
    _stage_schedule_slot(model, 2, 0, 0, 8, 0, MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]
    assert model.write(2, REGISTER_SCHEDULE_SLOT, 0) is None
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE) is None
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [0]

    # 41126 in (1, 3) during intensive or external override updates 41106 while keeping override masked.
    _stage_schedule_slot(model, 2, 0, 0, 8, 0, MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0)
    assert model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD) is None
    _write_all(
        model,
        (
            (REGISTER_PRESET_MODE, MODE_MANUAL),
            (REGISTER_PRESET_VALUE, PRESET_MODE_CODE_INTENSIVE),
        ),
    )
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_INTENSIVE, PRESET_MODE_CODE_INTENSIVE],
        [80, 80],
    )
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_INTENSIVE, PRESET_MODE_CODE_INTENSIVE],
        [80, 80],
    )
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),))
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]
    assert _status_and_airflow(model) == (
        [MODE_MANUAL, PRESET_MODE_CODE_INTENSIVE, PRESET_MODE_CODE_INTENSIVE],
        [80, 80],
    )
    _write_all(model, ((REGISTER_PRESET_MODE, 0), (REGISTER_PRESET_VALUE, 0)))

    model.set_external_override(2, True, override_mode=3, override_sub_mode=225, airflow=55)
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),))
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [1]
    assert _status_and_airflow(model) == ([0, 0, 0], [55, 55])
    _write_all(model, ((REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),))
    assert _read_words(model, 2, REGISTER_SCHEDULER_STATE, 1) == [3]
    assert _status_and_airflow(model) == ([0, 0, 0], [55, 55])
    model.set_external_override(2, False)

    # Writing REGISTER_TAG_WRITE_ID (40949) resets tag_write_status_ready until 40952 commits.
    assert _write_tag(model, 2, 13, 25) is None
    assert model.read(2, REGISTER_TAG_WRITE_STATUS, 1) == [TAG_WRITE_STATUS_SUCCESS]
    assert model.write(2, REGISTER_TAG_WRITE_ID, 14) is None
    assert model.read(2, REGISTER_TAG_WRITE_STATUS, 1) == ACKNOWLEDGE


def test_capture_map_excludes_write_only_and_cold_tag_registers_from_refused() -> None:
    model, _ = _model({2: "ii_fc_voc"})
    null_entries: dict[str, int | None] = {
        str(reg): None for reg in (*WRITE_ONLY_REGISTERS, *COLD_TAG_REGISTERS, *SET_REGISTERS)
    }
    null_entries["41007"] = None

    model.apply_register_map({"metadata": {"slave": 2}, "values": null_entries})

    assert model.refused(2) == {41007}
    assert model.read(2, REGISTER_SCHEDULER_COMMAND, 1) == ACKNOWLEDGE
    assert model.read(2, REGISTER_TAG_VALUE_LOW, 2) == ACKNOWLEDGE
    assert model.read(2, REGISTER_TAG_WRITE_STATUS, 1) == ACKNOWLEDGE
    assert _read_tag(model, 2, 13) == 20
    assert _write_tag(model, 2, 13, 35) is None
    assert _read_tag(model, 2, 13) == 35

    dumped = model.to_register_map()
    units = dumped["units"]
    assert isinstance(units, dict)
    unit_2 = units["2"]
    assert isinstance(unit_2, dict)
    registers = unit_2["registers"]
    assert isinstance(registers, dict)
    for write_only_reg in WRITE_ONLY_REGISTERS:
        assert str(write_only_reg) not in registers


def test_set_schedule_seeds_sorted_switchpoints_and_validates() -> None:
    from custom_components.meltem_ventilation.models import ScheduleSwitchPoint

    model, _ = _model({2: "ii_fc", 3: "s_plain"})
    model.set_schedule(
        2,
        (
            ScheduleSwitchPoint(slot=0, day_of_week=5, hour=22, minute=30, mode="low"),
            ScheduleSwitchPoint(slot=0, day_of_week=0, hour=7, minute=0, mode="automatic"),
            ScheduleSwitchPoint(
                slot=0,
                day_of_week=2,
                hour=18,
                minute=0,
                mode="unbalanced",
                supply_airflow=30,
                extract_airflow=60,
            ),
        ),
    )

    points = model.schedule_points(2)
    assert [(pt.slot, pt.day_of_week, pt.hour, pt.minute, pt.mode) for pt in points] == [
        (0, 0, 7, 0, "automatic"),
        (1, 2, 18, 0, "unbalanced"),
        (2, 5, 22, 30, "low"),
    ]
    assert (points[1].supply_airflow, points[1].extract_airflow) == (30, 60)

    # Empty sequence clears existing schedule cleanly.
    model.set_schedule(2, ())
    assert model.schedule_points(2) == []

    # Profile-incompatible mode and duplicate timestamps raise ValueError.
    with pytest.raises(ValueError, match="not supported on profile"):
        model.set_schedule(
            3, (ScheduleSwitchPoint(slot=0, day_of_week=0, hour=8, minute=0, mode="automatic"),)
        )
    with pytest.raises(ValueError, match="Duplicate schedule switchpoint"):
        model.set_schedule(
            3,
            (
                ScheduleSwitchPoint(slot=0, day_of_week=0, hour=8, minute=0, mode="low"),
                ScheduleSwitchPoint(slot=0, day_of_week=0, hour=8, minute=0, mode="high"),
            ),
        )


def test_parse_refused_tags_and_cli_refuse_tag_flag() -> None:
    assert parse_refused_tags("4:58") == (4, (58,))
    assert parse_refused_tags("4:58,60,61") == (4, (58, 60, 61))
    assert parse_refused_tags("247:0,65535") == (247, (0, 65535))

    for bad in (
        "",
        "4",
        "4:",
        ":58",
        "0:58",
        "248:58",
        "-1:58",
        "+4:58",
        "4:58,",
        "4:,58",
        "4:58,,60",
        "4:65536",
        "4:-1",
        "4:abc",
    ):
        with pytest.raises(SystemExit):
            parse_args(["--refuse-tag", bad])

    args = parse_args(
        [
            "--units",
            "2:ii_fc,4:ii_plain",
            "--refuse-tag",
            "4:58,60",
            "--refuse-tag",
            "4:61",
        ]
    )
    gateway = build_gateway(args)
    assert gateway.model.refused_tags(4) == frozenset({58, 60, 61})
    assert gateway.model.refused_tags(2) == frozenset()

    # Runtime 0x02 refusal on refused tags while non-refused tags keep answering.
    for tag_id in (58, 60, 61):
        assert gateway.model.write(4, REGISTER_TAG_READ_SELECTOR, tag_id) == ILLEGAL_DATA_ADDRESS
    assert _read_tag(gateway.model, 4, 13) == 20
    assert _read_tag(gateway.model, 2, 60) == 10

    # Gateway address 1 or unconfigured unit address fails cleanly in build_gateway.
    with pytest.raises(ValueError, match="not the gateway"):
        build_gateway(parse_args(["--units", "2:ii_plain", "--refuse-tag", "1:13"]))
    with pytest.raises(ValueError, match="no unit 9 is configured"):
        build_gateway(parse_args(["--units", "2:ii_plain", "--refuse-tag", "9:13"]))


def test_load_schedule_file_and_cli_schedule_file_flag(tmp_path: Path) -> None:
    schedule_path = tmp_path / "schedules.json"
    schedule_path.write_text(
        json.dumps(
            {
                "2": [
                    {"day_of_week": 4, "hour": 22, "minute": 0, "mode": "low"},
                    {
                        "day_of_week": 0,
                        "hour": 7,
                        "minute": 30,
                        "mode": "unbalanced",
                        "supply_airflow": 30,
                        "extract_airflow": 50,
                    },
                    {
                        "day_of_week": 2,
                        "hour": 12,
                        "minute": 0,
                        "mode": "manual",
                        "supply_airflow": 40,
                    },
                ],
                "3": [{"day_of_week": 1, "hour": 8, "minute": 0, "mode": "humidity_control"}],
            }
        ),
        encoding="utf-8",
    )

    loaded = load_schedule_file(schedule_path)
    assert set(loaded) == {2, 3}
    assert len(loaded[2]) == 3

    gateway = build_gateway(
        parse_args(["--units", "2:ii_plain,3:ii_f", "--schedule-file", str(schedule_path)])
    )
    points_2 = gateway.model.schedule_points(2)
    assert [(pt.slot, pt.day_of_week, pt.hour, pt.minute, pt.mode) for pt in points_2] == [
        (0, 0, 7, 30, "unbalanced"),
        (1, 2, 12, 0, "manual"),
        (2, 4, 22, 0, "low"),
    ]
    assert (points_2[0].supply_airflow, points_2[0].extract_airflow) == (30, 50)
    assert points_2[1].supply_airflow == 40

    # Runtime Modbus 49000 READ returns the seeded, sorted switchpoints and empty sentinel.
    assert gateway.model.write(2, REGISTER_SCHEDULE_SLOT, 0) is None
    assert gateway.model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ) is None
    assert _read_words(gateway.model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [0, 3, 0]
    assert _read_words(gateway.model, 2, REGISTER_SCHEDULE_SLOT, 7) == [
        0,
        0,
        7,
        30,
        MODE_UNBALANCED,
        203,
        205,
    ]
    assert gateway.model.write(2, REGISTER_SCHEDULE_SLOT, 3) is None
    assert gateway.model.write(2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ) is None
    assert _read_words(gateway.model, 2, REGISTER_SCHEDULE_COMMAND, 3) == [0, 3, 1]

    # Validation errors on bad schedule files.
    with pytest.raises(ScheduleFileError, match="cannot read schedule file"):
        load_schedule_file(tmp_path / "missing.json")

    for idx, payload in enumerate(
        (
            "[]",
            '{"not-a-num": []}',
            '{"1": []}',
            '{"2": "not-a-list"}',
            '{"2": ["not-an-object"]}',
            '{"2": [{"day_of_week": 0, "hour": 8, "minute": 0, "mode": "low", "extra": 1}]}',
            '{"2": [{"day_of_week": 7, "hour": 8, "minute": 0, "mode": "low"}]}',
            '{"2": [{"day_of_week": true, "hour": 8, "minute": 0, "mode": "low"}]}',
            '{"2": [{"day_of_week": 0, "hour": 24, "minute": 0, "mode": "low"}]}',
            '{"2": [{"day_of_week": 0, "hour": 8, "minute": 60, "mode": "low"}]}',
            '{"2": [{"day_of_week": 0, "hour": 8, "minute": 0, "mode": ""}]}',
            '{"2": [{"day_of_week": 0, "hour": 8, "minute": 0, "mode": "manual", "supply_airflow": "40"}]}',
            '{"2": [{"day_of_week": 0, "hour": 8, "minute": 0, "mode": "unbalanced", "extract_airflow": true}]}',
        )
    ):
        bad_path = tmp_path / f"bad_{idx}.json"
        bad_path.write_text(payload, encoding="utf-8")
        with pytest.raises(ScheduleFileError):
            load_schedule_file(bad_path)

    # Profile mismatch on schedule seed fails cleanly during build_gateway.
    incompatible_path = tmp_path / "incompatible.json"
    incompatible_path.write_text(
        json.dumps({"2": [{"day_of_week": 0, "hour": 8, "minute": 0, "mode": "co2_control"}]}),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="not supported on profile"):
        build_gateway(
            parse_args(["--units", "2:ii_plain", "--schedule-file", str(incompatible_path)])
        )


def _decode_ascii_words(words: list[int]) -> str:
    raw = b"".join(word.to_bytes(2, "big") for word in words)
    return raw.split(b"\x00", 1)[0].decode("ascii")


def _fc10_pdu(
    address: int, values: list[int], *, quantity: int | None = None, byte_count: int | None = None
) -> bytes:
    qty = len(values) if quantity is None else quantity
    bcount = len(values) * 2 if byte_count is None else byte_count
    return (
        bytes((0x10,))
        + address.to_bytes(2, "big")
        + qty.to_bytes(2, "big")
        + bytes((bcount,))
        + b"".join(value.to_bytes(2, "big") for value in values)
    )


def _fc10_rtu_frame(
    unit_id: int,
    address: int,
    values: list[int],
    *,
    quantity: int | None = None,
    byte_count: int | None = None,
) -> bytes:
    return rtu_frame(
        bytes((unit_id,)) + _fc10_pdu(address, values, quantity=quantity, byte_count=byte_count)
    )


def _mbap_frame(transaction_id: int, unit_id: int, pdu: bytes) -> bytes:
    return (
        transaction_id.to_bytes(2, "big")
        + b"\x00\x00"
        + (len(pdu) + 1).to_bytes(2, "big")
        + bytes((unit_id,))
        + pdu
    )


async def _read_mbap_reply(reader: asyncio.StreamReader) -> tuple[int, bytes]:
    header = await reader.readexactly(7)
    pdu = await reader.readexactly(int.from_bytes(header[4:6], "big") - 1)
    return int.from_bytes(header[:2], "big"), pdu


@asynccontextmanager
async def _open_tcp(
    port: int,
) -> AsyncIterator[tuple[asyncio.StreamReader, asyncio.StreamWriter]]:
    reader, writer = await asyncio.open_connection("127.0.0.1", port)
    try:
        yield reader, writer
    finally:
        writer.close()
        with contextlib.suppress(OSError):
            await writer.wait_closed()


def test_gateway_identity_and_cloud_credential_block() -> None:
    model, _ = _model({2: "ii_plain"})

    assert (
        _decode_word_swapped_u32(_read_words(model, GATEWAY_ADDRESS, REGISTER_PRODUCT_ID, 2))
        == GATEWAY_PRODUCT_ID
    )
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_SOFTWARE_VERSION, 1) == [
        GATEWAY_SOFTWARE_VERSION
    ]
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_OEM_NUMBER, 1) == [GATEWAY_OEM_NUMBER]
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_OEM_MIRROR, 1) == [
        GATEWAY_OEM_NUMBER
    ]
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_SOFTWARE_BUILD_DATE, 2) == [
        2023,
        (18 << 8) | 10,
    ]
    name_words = _read_words(
        model, GATEWAY_ADDRESS, REGISTER_PRODUCT_NAME_START, REGISTER_PRODUCT_NAME_WORD_COUNT
    )
    assert _decode_ascii_words(name_words) == GATEWAY_PRODUCT_NAME

    # Identity registers are strictly read-only over both FC 0x06 and FC 0x10.
    for register in (
        REGISTER_PRODUCT_ID,
        REGISTER_SOFTWARE_VERSION,
        REGISTER_OEM_NUMBER,
        REGISTER_SOFTWARE_BUILD_DATE,
        REGISTER_PRODUCT_NAME_START,
        REGISTER_GATEWAY_OEM_MIRROR,
    ):
        assert model.write(GATEWAY_ADDRESS, register, 1) == ILLEGAL_DATA_ADDRESS
        with pytest.raises(ModbusException) as exc_info:
            model.write_many(GATEWAY_ADDRESS, register, [1])
        assert exc_info.value.code == ILLEGAL_DATA_ADDRESS

    # Cloud credential block 41030..41098 is permanently rejected on reads, writes, and overrides.
    for reg in (GATEWAY_CLOUD_CREDENTIALS_START, 41050, GATEWAY_CLOUD_CREDENTIALS_END):
        assert model.read(GATEWAY_ADDRESS, reg, 1) == ILLEGAL_DATA_ADDRESS
        assert model.write(GATEWAY_ADDRESS, reg, 0) == ILLEGAL_DATA_ADDRESS
        with pytest.raises(ModbusException) as exc_info:
            model.write_many(GATEWAY_ADDRESS, reg, [0])
        assert exc_info.value.code == ILLEGAL_DATA_ADDRESS
        with pytest.raises(ValueError, match="cloud credential"):
            model.set_register(GATEWAY_ADDRESS, reg, 123)

    # Register maps containing 41030..41098 cannot expose them on the gateway.
    model.apply_register_map(
        {"format": 1, "gateway": {"registers": {str(GATEWAY_CLOUD_CREDENTIALS_START): 42}}}
    )
    assert model.read(GATEWAY_ADDRESS, GATEWAY_CLOUD_CREDENTIALS_START, 1) == ILLEGAL_DATA_ADDRESS


def test_gateway_clock_timezone_eu_dst_and_no_ntp() -> None:
    # Default configuration uses Europe/Berlin defaults (DST=4, TZ=+60).
    winter_ts = datetime(2026, 1, 15, 12, 0, 0, tzinfo=UTC).timestamp()
    clock = _Clock()
    wall = [winter_ts]
    model = MockGatewayModel({2: "ii_plain"}, clock=clock, wall_clock=lambda: wall[0])

    # 8-word clock block 41015..41022: UTC(2), LOCAL(2), UPTIME(2), DST(1), TZ(1).
    block = _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_UTC_CLOCK, 8)
    assert _decode_word_swapped_u32(block[0:2]) == int(winter_ts)
    assert _decode_word_swapped_u32(block[2:4]) == int(winter_ts) + 3600
    assert block[6] == 4
    assert block[7] == 60

    # UTC_TIME (41015..41016) and LOCAL_TIME (41017..41018) reject writes with 0x02.
    for reg in (
        REGISTER_GATEWAY_UTC_CLOCK,
        REGISTER_GATEWAY_UTC_CLOCK + 1,
        REGISTER_GATEWAY_LOCAL_CLOCK,
        REGISTER_GATEWAY_LOCAL_CLOCK + 1,
    ):
        assert model.write(GATEWAY_ADDRESS, reg, 0) == ILLEGAL_DATA_ADDRESS
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(GATEWAY_ADDRESS, REGISTER_GATEWAY_UTC_CLOCK, [0, 0])
    assert exc_info.value.code == ILLEGAL_DATA_ADDRESS

    # Exact EU DST transition boundaries in 2026: last Sunday March (29th) & October (25th) 01:00 UTC.
    before_spring = int(datetime(2026, 3, 29, 0, 59, 59, tzinfo=UTC).timestamp())
    at_spring = int(datetime(2026, 3, 29, 1, 0, 0, tzinfo=UTC).timestamp())
    before_autumn = int(datetime(2026, 10, 25, 0, 59, 59, tzinfo=UTC).timestamp())
    at_autumn = int(datetime(2026, 10, 25, 1, 0, 0, tzinfo=UTC).timestamp())

    assert dst_delta_seconds(4, before_spring) == 0
    assert dst_delta_seconds(4, at_spring) == 3600
    assert dst_delta_seconds(4, before_autumn) == 3600
    assert dst_delta_seconds(4, at_autumn) == 0
    assert dst_delta_seconds(0, at_spring) == 0
    assert dst_delta_seconds(4, 0) == 0

    wall[0] = float(at_spring)
    assert (
        _decode_word_swapped_u32(
            _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_LOCAL_CLOCK, 2)
        )
        == at_spring + 7200
    )

    # Disabling DST removes the +3600 s summer shift immediately.
    assert model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, 0) is None
    assert (
        _decode_word_swapped_u32(
            _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_LOCAL_CLOCK, 2)
        )
        == at_spring + 3600
    )

    # Negative two's-complement timezone offsets (-300 = UTC-5, -720 = UTC-12) and +840 = UTC+14.
    assert model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_TZ_OFFSET, (-300) & 0xFFFF) is None
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_TZ_OFFSET, 1) == [65236]
    assert (
        _decode_word_swapped_u32(
            _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_LOCAL_CLOCK, 2)
        )
        == at_spring - 300 * 60
    )

    model.write_many(GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, [4, (-720) & 0xFFFF])
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, 2) == [4, (-720) & 0xFFFF]
    assert model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_TZ_OFFSET, 840) is None

    # Invalid DST values and out-of-range timezone offsets return 0x03 without mutation.
    for bad_dst in (1, 2, 3, 5, 255):
        assert (
            model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, bad_dst) == ILLEGAL_DATA_VALUE
        )
    for bad_tz in ((-721) & 0xFFFF, 841, 0x8000):
        assert (
            model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_TZ_OFFSET, bad_tz) == ILLEGAL_DATA_VALUE
        )
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, 2) == [4, 840]

    # no_ntp mode reports UTC = 0 and LOCAL = UTC + 60 * TZ_OFFSET (matching pre-NTP hardware).
    no_ntp_model = MockGatewayModel(
        {2: "ii_plain"},
        no_ntp=True,
        tz_offset=60,
        dst_type=4,
        clock=clock,
        wall_clock=lambda: winter_ts,
    )
    assert (
        _decode_word_swapped_u32(
            _read_words(no_ntp_model, GATEWAY_ADDRESS, REGISTER_GATEWAY_UTC_CLOCK, 2)
        )
        == 0
    )
    assert (
        _decode_word_swapped_u32(
            _read_words(no_ntp_model, GATEWAY_ADDRESS, REGISTER_GATEWAY_LOCAL_CLOCK, 2)
        )
        == 3600
    )


def test_gateway_soft_reboot_preserves_flash_and_blocks_factory_reset() -> None:
    model, clock = _model({2: "ii_plain", 3: "ii_f"}, warmup_seconds=15)
    clock.now += 30
    assert model.warmup_remaining == 0.0

    # Customize TZ/DST and unlock a unit set register before soft reboot.
    assert model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, 0) is None
    assert model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_TZ_OFFSET, (-120) & 0xFFFF) is None
    assert model.write(2, REGISTER_CURRENT_LEVEL, 100) is None
    assert _read_words(model, 2, REGISTER_CURRENT_LEVEL, 1) == [100]

    # Reading 41107 is rejected (write-only).
    assert model.read(GATEWAY_ADDRESS, REGISTER_GATEWAY_RESET_COMMAND, 1) == ILLEGAL_DATA_ADDRESS

    # FC 0x10 touching 41107 is strictly forbidden even with the magic value.
    writes_before = model.writes
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(
            GATEWAY_ADDRESS, REGISTER_GATEWAY_RESET_COMMAND, [GATEWAY_SOFT_REBOOT_MAGIC]
        )
    assert exc_info.value.code == ILLEGAL_DATA_ADDRESS
    assert model.writes == writes_before

    # Factory reset magic (56789) and any non-12345 value fail with 0x03 and change nothing.
    uptime_before = _decode_word_swapped_u32(
        _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_UPTIME, 2)
    )
    for forbidden in (56789, 0, 12344, 12346, 65535):
        assert (
            model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_RESET_COMMAND, forbidden)
            == ILLEGAL_DATA_VALUE
        )
    assert model.writes == writes_before
    assert (
        _decode_word_swapped_u32(_read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_UPTIME, 2))
        == uptime_before
    )
    assert _read_words(model, 2, REGISTER_CURRENT_LEVEL, 1) == [100]

    # Valid FC 0x06 soft reboot resets uptime, restarts warmup, locks set registers,
    # and preserves paired nodes plus DST/TZ flash settings.
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_RESET_COMMAND, GATEWAY_SOFT_REBOOT_MAGIC)
        is None
    )
    assert (
        _decode_word_swapped_u32(_read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_UPTIME, 2))
        == 0
    )
    assert model.warmup_remaining == 15.0
    assert model.read(2, REGISTER_CURRENT_LEVEL, 1) == ACKNOWLEDGE
    assert model.paired == [2, 3]
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, 2) == [0, (-120) & 0xFFFF]


def test_gateway_pairing_engine_lifecycle_errors_and_outcomes() -> None:
    clock = _Clock()
    # Start with a 0-unit empty gateway!
    model = MockGatewayModel({}, pair_delay=0.5, clock=clock, wall_clock=lambda: _WALL_CLOCK)
    assert model.paired == []
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_NUMBER_OF_NODES, 1) == [0]
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_FIRST_ADDR_TO_ASSIGN, 1) == [1]
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_NOT_AVAILABLE
    ]

    # Write-only pairing registers reject reads with 0x02; 43006 and 43900 reject writes.
    for reg in (REGISTER_BINDING_COMMAND, REGISTER_CREATE_NODE, REGISTER_REMOVE_NODE):
        assert model.read(GATEWAY_ADDRESS, reg, 1) == ILLEGAL_DATA_ADDRESS
    for reg in (REGISTER_FIRST_ADDR_TO_ASSIGN, REGISTER_ACTUAL_BINDING_STATUS):
        assert model.write(GATEWAY_ADDRESS, reg, 1) == ILLEGAL_DATA_ADDRESS

    # REMOVE_NODE on non-existent slot or gateway address 1 is a safe no-op.
    assert model.write(GATEWAY_ADDRESS, REGISTER_REMOVE_NODE, 16) is None
    assert model.write(GATEWAY_ADDRESS, REGISTER_REMOVE_NODE, 1) is None
    assert model.paired == []

    # CREATE_NODE errors: invalid address (103) and unknown product type (201).
    for bad_slave in (0, 1, 17, 255):
        assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, bad_slave) is None
        assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
            BINDING_STATUS_INVALID_MODBUS_ADDRESS
        ]
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 2) is None
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_UNKNOWN_PRODUCT_TYPE
    ]

    # P2P success from empty gateway: write PID (FC 0x10), CREATE_NODE, write serial (FC 0x10), BIND.
    pid_ii = word_swapped_u32(REGISTER_BINDING_PRODUCT_ID, PRODUCT_ID_M_WRG_II)
    model.write_many(
        GATEWAY_ADDRESS,
        REGISTER_BINDING_PRODUCT_ID,
        [pid_ii[REGISTER_BINDING_PRODUCT_ID], pid_ii[REGISTER_BINDING_PRODUCT_ID + 1]],
    )
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 2) is None
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_NODE_CREATED
    ]
    assert model.paired == [2]
    # Ghost node signature: RF_ADDRESS = 0, PID = 0x0001C874, SW = 0, RPID = 0.
    assert _read_words(model, 2, REGISTER_APP_SETUP_CODE, 5) == [
        0,
        0,
        pid_ii[REGISTER_BINDING_PRODUCT_ID],
        pid_ii[REGISTER_BINDING_PRODUCT_ID + 1],
        0,
    ]
    assert _read_words(model, 2, REGISTER_RECEIVED_PRODUCT_ID, 2) == [0, 0]

    # Duplicate CREATE_NODE on occupied slot 2 returns 103.
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 2) is None
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_INVALID_MODBUS_ADDRESS
    ]

    # BINDING_COMMAND validation: invalid mode code (0x03), unpaired slave (103), invalid serial (105).
    assert model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, 0x0205) == ILLEGAL_DATA_VALUE
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (5 << 8) | BINDING_MODE_P2P_SERIAL)
        is None
    )
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_INVALID_MODBUS_ADDRESS
    ]
    # Serial == 0 -> 105; serial > 0xFFFFFF -> 105.
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (2 << 8) | BINDING_MODE_P2P_SERIAL)
        is None
    )
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_INVALID_SERIAL
    ]
    model.write_many(GATEWAY_ADDRESS, REGISTER_BINDING_PRODUCT_SERIAL, [0x0000, 0x0100])
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (2 << 8) | BINDING_MODE_P2P_SERIAL)
        is None
    )
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_INVALID_SERIAL
    ]

    # Valid P2P bind with serial 0x123456 transitions 1 -> 2 after pair_delay.
    serial_words = word_swapped_u32(REGISTER_BINDING_PRODUCT_SERIAL, 0x123456)
    model.write_many(
        GATEWAY_ADDRESS,
        REGISTER_BINDING_PRODUCT_SERIAL,
        [
            serial_words[REGISTER_BINDING_PRODUCT_SERIAL],
            serial_words[REGISTER_BINDING_PRODUCT_SERIAL + 1],
        ],
    )
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (2 << 8) | BINDING_MODE_P2P_SERIAL)
        is None
    )
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_IN_PROGRESS
    ]
    clock.now += 0.25
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_IN_PROGRESS
    ]
    clock.now += 0.25
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_COMPLETED
    ]
    assert _decode_word_swapped_u32(_read_words(model, 2, REGISTER_APP_SETUP_CODE, 2)) == 0x123456
    assert (
        _decode_word_swapped_u32(_read_words(model, 2, REGISTER_RECEIVED_PRODUCT_ID, 2))
        == PRODUCT_ID_M_WRG_II
    )
    assert _read_words(model, 2, REGISTER_SOFTWARE_VERSION, 1) == [2326]
    assert _read_words(model, 2, REGISTER_SOFTWARE_BUILD_DATE, 2) == [2021, (15 << 8) | 7]
    assert _read_words(model, 2, REGISTER_BOUND_STATUS, 1) == [UNIT_BOUND_STATUS_NEW_BOUND]

    # Broadcast binding with ABORT cancels cleanly before completion.
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 3) is None
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (3 << 8) | BINDING_MODE_BROADCAST)
        is None
    )
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_IN_PROGRESS
    ]
    assert model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, BINDING_COMMAND_ABORT) is None
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_NOT_AVAILABLE
    ]
    clock.now += 1.0
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_NOT_AVAILABLE
    ]

    # Broadcast success assigns deterministic non-zero RF_ADDRESS; zeroing 43000..43001 falls
    # back to the unbound ghost node's stored product ID.
    model.write_many(GATEWAY_ADDRESS, REGISTER_BINDING_PRODUCT_ID, [0, 0])
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (3 << 8) | BINDING_MODE_BROADCAST)
        is None
    )
    clock.now += 0.5
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_COMPLETED
    ]
    assert _decode_word_swapped_u32(_read_words(model, 3, REGISTER_APP_SETUP_CODE, 2)) == 0xB003
    assert (
        _decode_word_swapped_u32(_read_words(model, 3, REGISTER_PRODUCT_ID, 2))
        == PRODUCT_ID_M_WRG_II
    )
    model.write_many(
        GATEWAY_ADDRESS,
        REGISTER_BINDING_PRODUCT_ID,
        [pid_ii[REGISTER_BINDING_PRODUCT_ID], pid_ii[REGISTER_BINDING_PRODUCT_ID + 1]],
    )

    # no_answer outcome transitions 1 -> 100.
    model.pair_outcome = "no_answer"
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 4) is None
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (4 << 8) | BINDING_MODE_BROADCAST)
        is None
    )
    clock.now += 0.5
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_NO_ANSWER
    ]
    assert model.write(GATEWAY_ADDRESS, REGISTER_REMOVE_NODE, 4) is None
    assert 4 not in model.paired
    assert not model.answers(4)

    # series_mismatch_s: M-WRG-II bind completes with 40021 == M-WRG-S; retry as M-WRG-S succeeds!
    model.pair_outcome = "series_mismatch_s"
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 4) is None
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (4 << 8) | BINDING_MODE_BROADCAST)
        is None
    )
    clock.now += 0.5
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_COMPLETED
    ]
    assert (
        _decode_word_swapped_u32(_read_words(model, 4, REGISTER_PRODUCT_ID, 2))
        == PRODUCT_ID_M_WRG_II
    )
    assert (
        _decode_word_swapped_u32(_read_words(model, 4, REGISTER_RECEIVED_PRODUCT_ID, 2))
        == PRODUCT_ID_M_WRG
    )

    assert model.write(GATEWAY_ADDRESS, REGISTER_REMOVE_NODE, 4) is None
    pid_s = word_swapped_u32(REGISTER_BINDING_PRODUCT_ID, PRODUCT_ID_M_WRG)
    model.write_many(
        GATEWAY_ADDRESS,
        REGISTER_BINDING_PRODUCT_ID,
        [pid_s[REGISTER_BINDING_PRODUCT_ID], pid_s[REGISTER_BINDING_PRODUCT_ID + 1]],
    )
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 4) is None
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (4 << 8) | BINDING_MODE_BROADCAST)
        is None
    )
    clock.now += 0.5
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_COMPLETED
    ]
    assert (
        _decode_word_swapped_u32(_read_words(model, 4, REGISTER_PRODUCT_ID, 2)) == PRODUCT_ID_M_WRG
    )
    assert (
        _decode_word_swapped_u32(_read_words(model, 4, REGISTER_RECEIVED_PRODUCT_ID, 2))
        == PRODUCT_ID_M_WRG
    )
    assert model.units[4] == "s_plain"

    # REMOVE_NODE during an in-flight binding cancels the pending timer cleanly.
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 5) is None
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (5 << 8) | BINDING_MODE_BROADCAST)
        is None
    )
    assert model.write(GATEWAY_ADDRESS, REGISTER_REMOVE_NODE, 5) is None
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_NOT_AVAILABLE
    ]

    # NODE_LIST_FULL (102) when all 15 unit slots (2..16) are occupied.
    full_model = MockGatewayModel(
        dict.fromkeys(range(2, 17), "ii_plain"),
        clock=clock,
        wall_clock=lambda: _WALL_CLOCK,
    )
    full_model.write_many(
        GATEWAY_ADDRESS,
        REGISTER_BINDING_PRODUCT_ID,
        [pid_ii[REGISTER_BINDING_PRODUCT_ID], pid_ii[REGISTER_BINDING_PRODUCT_ID + 1]],
    )
    assert full_model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 2) is None
    assert _read_words(full_model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_NODE_LIST_FULL
    ]


def test_unit_build_dates_and_readonly_diagnostic_tag_33() -> None:
    model, _ = _model({2: "ii_plain", 3: "ii_f", 4: "ii_fc", 5: "ii_fc_voc", 6: "s_plain"})

    # Unit build dates at 40009..40010 (default fw 2326 -> 2021-07-15; fw 2584 -> 2022-12-07).
    for slave in (2, 3, 4, 5, 6):
        assert _read_words(model, slave, REGISTER_SOFTWARE_BUILD_DATE, 2) == [2021, (15 << 8) | 7]
    regs_2584 = unit_registers("ii_plain", 0xA005, software_version=2584)
    assert regs_2584[REGISTER_SOFTWARE_BUILD_DATE] == 2022
    assert regs_2584[REGISTER_SOFTWARE_BUILD_DATE + 1] == (7 << 8) | 12

    # Tag 33 defaults per profile: 8 on plain, higher capability bits on -F / -FC / -VOC.
    expected_masks = {2: 8, 3: 24, 4: 56, 5: 120, 6: 8}
    for slave, mask in expected_masks.items():
        assert model.diagnostic_tag_value(slave, TAG_ID_AVAILABLE_INTERNAL_SENSORS) == mask
        assert _read_tag(model, slave, TAG_ID_AVAILABLE_INTERNAL_SENSORS) == mask
        # Writes to Tag 33 are strictly rejected with 0x02 over FC 0x06 and FC 0x10.
        assert (
            _write_tag(model, slave, TAG_ID_AVAILABLE_INTERNAL_SENSORS, 0) == ILLEGAL_DATA_ADDRESS
        )
        with pytest.raises(ModbusException) as exc_info:
            model.write_many(
                slave, REGISTER_TAG_WRITE_ID, [TAG_ID_AVAILABLE_INTERNAL_SENSORS, 0, 0, 0]
            )
        assert exc_info.value.code == ILLEGAL_DATA_ADDRESS

    # Configurable via set_diagnostic_tag helper; set_tag rejects read-only Tag 33.
    model.set_diagnostic_tag(2, TAG_ID_AVAILABLE_INTERNAL_SENSORS, 0x0001_0008)
    assert _read_tag(model, 2, TAG_ID_AVAILABLE_INTERNAL_SENSORS) == 0x0001_0008
    with pytest.raises(ValueError):
        model.set_tag(2, TAG_ID_AVAILABLE_INTERNAL_SENSORS, 8)
    with pytest.raises(ValueError):
        model.set_diagnostic_tag(2, TAG_ID_AVAILABLE_INTERNAL_SENSORS, -1)
    with pytest.raises(ValueError):
        model.set_diagnostic_tag(2, 999, 8)
    with pytest.raises(ValueError):
        model.diagnostic_tag_value(2, 999)

    # refuse_tags([33]) makes Tag 33 select return 0x02 cleanly.
    model.refuse_tags(2, [TAG_ID_AVAILABLE_INTERNAL_SENSORS])
    assert (
        model.write(2, REGISTER_TAG_READ_SELECTOR, TAG_ID_AVAILABLE_INTERNAL_SENSORS)
        == ILLEGAL_DATA_ADDRESS
    )


def test_write_many_atomicity_on_gateway_and_units() -> None:
    model, _ = _model({2: "ii_fc_voc"})

    # Invalid framing bounds and non-u16 values fail with 0x03 without mutating state.
    for start, values in (
        (41120, []),
        (41120, [0] * (MAX_WRITE_REGISTER_COUNT + 1)),
        (0xFFFF, [1, 2]),
        (-1, [1]),
        (41120, [True]),
        (41120, [0x10000]),
    ):
        with pytest.raises(ModbusException) as exc_info:
            model.write_many(2, start, values)
        assert exc_info.value.code == ILLEGAL_DATA_VALUE

    # Gateway partial-error atomicity: valid DST + invalid TZ must NOT mutate DST!
    writes_before = model.writes
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, [0, 999])
    assert exc_info.value.code == ILLEGAL_DATA_VALUE
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, 2) == [4, 60]
    assert model.writes == writes_before

    # Unit partial-error atomicity: spanning 41124..41125 (unmapped) leaves 41124 untouched.
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(2, REGISTER_PRESET_VALUE, [227, 0])
    assert exc_info.value.code == ILLEGAL_DATA_ADDRESS
    assert model.peek(2, REGISTER_PRESET_VALUE) == [0]
    assert model.writes == writes_before

    # Unit atomic tag write via FC 0x10: invalid value leaves 40949..40951 and NVM untouched.
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(2, REGISTER_TAG_WRITE_ID, [13, 0, 999, 0])
    assert exc_info.value.code == ILLEGAL_DATA_VALUE
    assert model.tag_value(2, 13) == 20
    assert model.writes == writes_before

    # Valid atomic FC 0x10 tag write succeeds and updates NVM + status register 40954.
    model.write_many(2, REGISTER_TAG_WRITE_ID, [13, 0, 25, 0])
    assert model.tag_value(2, 13) == 25
    assert _read_words(model, 2, REGISTER_TAG_WRITE_STATUS, 1) == [TAG_WRITE_STATUS_SUCCESS]

    # Valid atomic FC 0x10 mode + level write + FC 0x10 APPLY commit.
    model.write_many(2, REGISTER_MODE, [MODE_MANUAL, 100])
    assert _read_words(model, 2, REGISTER_MODE, 2) == [MODE_MANUAL, 100]
    model.write_many(2, REGISTER_APPLY, [0])
    assert _status_and_airflow(model, address=2) == ([MODE_MANUAL, 100, 100], [50, 50])

    # FC 0x10 tag read selector validates user tags, diagnostic Tag 33, refused tags, and unknown tags.
    model.write_many(2, REGISTER_TAG_READ_SELECTOR, [13])
    assert _decode_word_swapped_u32(_read_words(model, 2, REGISTER_TAG_VALUE_LOW, 2)) == 25
    model.write_many(2, REGISTER_TAG_READ_SELECTOR, [TAG_ID_AVAILABLE_INTERNAL_SENSORS])
    assert _decode_word_swapped_u32(_read_words(model, 2, REGISTER_TAG_VALUE_LOW, 2)) == 120
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(2, REGISTER_TAG_READ_SELECTOR, [999])
    assert exc_info.value.code == ILLEGAL_DATA_ADDRESS
    model.refuse_tags(2, [13])
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(2, REGISTER_TAG_READ_SELECTOR, [13])
    assert exc_info.value.code == ILLEGAL_DATA_ADDRESS
    model.refuse_tags(2, [13], refused=False)

    # Atomic FC 0x10 schedule slot write + READ/ADD/invalid-slot schedule command validation.
    model.write_many(2, REGISTER_SCHEDULE_SLOT, [0, 0, 8, 0, MODE_MANUAL, PRESET_MODE_CODE_LOW, 0])
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(2, REGISTER_SCHEDULE_COMMAND, [99])
    assert exc_info.value.code == ILLEGAL_DATA_VALUE
    model.write_many(2, REGISTER_SCHEDULE_COMMAND, [SCHEDULE_COMMAND_ADD])
    assert len(model.schedule_points(2)) == 1
    model.write_many(2, REGISTER_SCHEDULE_COMMAND, [SCHEDULE_COMMAND_READ])
    assert _read_words(model, 2, REGISTER_SCHEDULE_SLOT, 7) == [
        0,
        0,
        8,
        0,
        MODE_MANUAL,
        PRESET_MODE_CODE_LOW,
        0,
    ]
    model.write_many(2, REGISTER_SCHEDULE_SLOT, [99])
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(2, REGISTER_SCHEDULE_COMMAND, [SCHEDULE_COMMAND_READ])
    assert exc_info.value.code == ILLEGAL_DATA_VALUE


async def test_rtu_and_mbap_fc10_framing_and_faults(socket_enabled: None) -> None:
    gateway = RtuTcpMockGateway({2: "ii_fc_voc"})
    rtu_port = await gateway.start("127.0.0.1", 0)
    bridge = MbapRtuTcpMockBridge("127.0.0.1", rtu_port)
    mbap_port = await bridge.start("127.0.0.1", 0)
    try:
        async with _open_tcp(rtu_port) as (reader, writer):
            # Valid RTU FC 0x10 to Slave 1 (43000..43001 = M-WRG-II PID).
            writer.write(_fc10_rtu_frame(1, REGISTER_BINDING_PRODUCT_ID, [0xC874, 0x0001]))
            await writer.drain()
            reply = await asyncio.wait_for(reader.readexactly(8), 2)
            assert reply == rtu_frame(
                bytes((1, 0x10)) + request_echo(REGISTER_BINDING_PRODUCT_ID, 2)
            )
            assert gateway.model.peek(1, REGISTER_BINDING_PRODUCT_ID, 2) == [0xC874, 0x0001]

            # Valid RTU FC 0x10 to Unit 2 (41120..41121).
            writer.write(_fc10_rtu_frame(2, REGISTER_MODE, [MODE_MANUAL, 120]))
            await writer.drain()
            reply = await asyncio.wait_for(reader.readexactly(8), 2)
            assert reply == rtu_frame(bytes((2, 0x10)) + request_echo(REGISTER_MODE, 2))
            assert gateway.model.peek(2, REGISTER_MODE, 2) == [MODE_MANUAL, 120]

            # Invalid quantity (0) and mismatched byte_count return 0x90 0x03.
            writer.write(
                _fc10_rtu_frame(1, REGISTER_BINDING_PRODUCT_ID, [], quantity=0, byte_count=0)
            )
            await writer.drain()
            assert await asyncio.wait_for(reader.readexactly(5), 2) == rtu_frame(
                bytes((1, 0x90, 0x03))
            )

            writer.write(
                _fc10_rtu_frame(1, REGISTER_BINDING_PRODUCT_ID, [0xC874], quantity=2, byte_count=2)
            )
            await writer.drain()
            assert await asyncio.wait_for(reader.readexactly(5), 2) == rtu_frame(
                bytes((1, 0x90, 0x03))
            )

            # Forbidden FC 0x10 to 41107 returns 0x90 0x02.
            writer.write(
                _fc10_rtu_frame(1, REGISTER_GATEWAY_RESET_COMMAND, [GATEWAY_SOFT_REBOOT_MAGIC])
            )
            await writer.drain()
            assert await asyncio.wait_for(reader.readexactly(5), 2) == rtu_frame(
                bytes((1, 0x90, 0x02))
            )

            # Frame distortion faults on FC 0x10 (wrong-address and wrong-value).
            gateway.inject_fault("wrong-address", 1)
            writer.write(_fc10_rtu_frame(1, REGISTER_BINDING_PRODUCT_SERIAL, [0x1234, 0x0000]))
            await writer.drain()
            assert await asyncio.wait_for(reader.readexactly(8), 2) == rtu_frame(
                bytes((1, 0x10)) + request_echo(REGISTER_BINDING_PRODUCT_SERIAL + 1, 2)
            )

            gateway.inject_fault("wrong-value", 1)
            writer.write(_fc10_rtu_frame(1, REGISTER_BINDING_PRODUCT_SERIAL, [0x5678, 0x0000]))
            await writer.drain()
            assert await asyncio.wait_for(reader.readexactly(8), 2) == rtu_frame(
                bytes((1, 0x10)) + request_echo(REGISTER_BINDING_PRODUCT_SERIAL, 3)
            )

        # Truncated RTU FC 0x10 frame closes client cleanly.
        async with _open_tcp(rtu_port) as (reader, writer):
            writer.write(bytes((1, 0x10, 0xA7, 0xF8)))
            await writer.drain()
            writer.write_eof()
            assert await asyncio.wait_for(reader.read(), 2) == b""

        # MBAP FC 0x10 requests, replies, exceptions, and malformed PDUs.
        async with _open_tcp(mbap_port) as (reader, writer):
            # Valid MBAP FC 0x10 write to gateway 41021..41022.
            writer.write(
                _mbap_frame(7, 1, _fc10_pdu(REGISTER_GATEWAY_DST_TYPE, [0, (-60) & 0xFFFF]))
            )
            await writer.drain()
            assert await asyncio.wait_for(_read_mbap_reply(reader), 2) == (
                7,
                bytes((0x10,)) + request_echo(REGISTER_GATEWAY_DST_TYPE, 2),
            )
            assert gateway.model.peek(1, REGISTER_GATEWAY_DST_TYPE, 2) == [0, (-60) & 0xFFFF]

            # Valid MBAP FC 0x10 write to unit 2 tag registers 40949..40952.
            writer.write(_mbap_frame(8, 2, _fc10_pdu(REGISTER_TAG_WRITE_ID, [14, 0, 35, 0])))
            await writer.drain()
            assert await asyncio.wait_for(_read_mbap_reply(reader), 2) == (
                8,
                bytes((0x10,)) + request_echo(REGISTER_TAG_WRITE_ID, 4),
            )
            assert gateway.model.tag_value(2, 14) == 35

            # Exception forwarded cleanly over MBAP (FC 0x10 to UTC clock 41015..41016 -> 0x90 0x02).
            writer.write(_mbap_frame(9, 1, _fc10_pdu(REGISTER_GATEWAY_UTC_CLOCK, [0, 0])))
            await writer.drain()
            assert await asyncio.wait_for(_read_mbap_reply(reader), 2) == (9, bytes((0x90, 0x02)))

            # Malformed MBAP FC 0x10 PDU (byte_count doesn't match remaining bytes) closes client.
            writer.write(
                _mbap_frame(10, 1, bytes((0x10, 0xA7, 0xF8, 0x00, 0x01, 0x04, 0x00, 0x01)))
            )
            await writer.drain()
            assert await asyncio.wait_for(reader.read(), 2) == b""
    finally:
        await bridge.close()
        await gateway.close()


def test_cli_empty_gateway_and_commissioning_flags() -> None:
    # parse_units("none") returns {}, and CLI --units accepts both "none" and "".
    assert parse_units("none") == {}
    assert parse_units(" NONE ") == {}
    assert parse_args(["--units", "none"]).units == {}
    assert parse_args(["--units", ""]).units == {}

    empty_gw = build_gateway(
        parse_args(
            [
                "--units",
                "none",
                "--mock-tz-offset",
                "-300",
                "--mock-dst-type",
                "0",
                "--mock-no-ntp",
                "--mock-pair-outcome",
                "series_mismatch_s",
                "--mock-pair-delay",
                "0.25",
                "--mock-pair-profile",
                "ii_fc",
            ]
        )
    )
    assert empty_gw.model.units == {}
    assert empty_gw.model.paired == []
    assert empty_gw.model.no_ntp is True
    assert empty_gw.model.pair_outcome == "series_mismatch_s"
    assert empty_gw.model.pair_delay == 0.25
    assert empty_gw.model.pair_profile == "ii_fc"
    empty_gw.model.pair_profile = "s_f"
    assert empty_gw.model.pair_profile == "s_f"
    with pytest.raises(ValueError, match="unknown profile"):
        empty_gw.model.pair_profile = "bogus"
    assert empty_gw.model.peek(GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, 2) == [
        0,
        (-300) & 0xFFFF,
    ]

    # Invalid commissioning CLI arguments and model arguments are rejected cleanly.
    for bad_argv in (
        ["--mock-tz-offset", "-721"],
        ["--mock-tz-offset", "841"],
        ["--mock-dst-type", "2"],
        ["--mock-pair-outcome", "bogus"],
        ["--mock-pair-delay", "-0.1"],
        ["--mock-pair-delay", "nan"],
        ["--mock-pair-profile", "unknown_profile"],
    ):
        with pytest.raises(SystemExit):
            parse_args(bad_argv)

    with pytest.raises(ValueError, match="timezone offset"):
        MockGatewayModel({}, tz_offset=-721)
    with pytest.raises(ValueError, match="daylight saving"):
        MockGatewayModel({}, dst_type=2)
    with pytest.raises(ValueError, match="no_ntp"):
        MockGatewayModel({}, no_ntp=1)  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="pair outcome"):
        MockGatewayModel({}, pair_outcome="invalid")  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="pair delay"):
        MockGatewayModel({}, pair_delay=-1)
    with pytest.raises(ValueError, match="unknown profile"):
        MockGatewayModel({}, pair_profile="nope")
