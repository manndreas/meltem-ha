"""Register model of the mock M-WRG-GW gateway and its units.

Behavior that follows a hardware observation names its section in
``docs/dev/MELTEM.md``. Everything else is a mock choice, not evidence of how
a real gateway or unit behaves.
"""

from __future__ import annotations

import json
import math
import struct
import time
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime
from pathlib import Path
from types import MappingProxyType
from typing import Final, Literal, TypeGuard

from custom_components.meltem_ventilation.const import (
    APP_UNBALANCED_PRESET_BASE,
    HUMIDITY_PROFILES,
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
    REGISTER_CO2_MAX_LEVEL,
    REGISTER_CO2_MIN_LEVEL,
    REGISTER_CO2_STARTING_POINT,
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
    REGISTER_EXTRACT_MODE_STATUS,
    REGISTER_FAN_MOTOR_HOURS,
    REGISTER_FILTER_CHANGE_DUE,
    REGISTER_FROST_PROTECTION_ACTIVE,
    REGISTER_GATEWAY_MAC_START,
    REGISTER_GATEWAY_NODE_ADDRESS_1,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REGISTER_GATEWAY_RF_LOAD_CURRENT_HOUR,
    REGISTER_GATEWAY_RF_LOAD_PREVIOUS_HOUR,
    REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR,
    REGISTER_GATEWAY_RF_MESSAGES_PREVIOUS_HOUR,
    REGISTER_GATEWAY_UPTIME,
    REGISTER_GATEWAY_UTC_CLOCK,
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_MAX_LEVEL,
    REGISTER_HUMIDITY_MIN_LEVEL,
    REGISTER_HUMIDITY_STARTING_POINT,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_MODE,
    REGISTER_MODE_STATUS,
    REGISTER_OPERATING_HOURS,
    REGISTER_OUTDOOR_AIR_TEMPERATURE,
    REGISTER_OVERRIDE_EXTRACT_MODE_STATUS,
    REGISTER_OVERRIDE_MODE_STATUS,
    REGISTER_OVERRIDE_SUPPLY_MODE_STATUS,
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
    REGISTER_SCHEDULE_RESULT,
    REGISTER_SCHEDULE_SLOT,
    REGISTER_SCHEDULE_STATUS,
    REGISTER_SCHEDULE_VALUE_1,
    REGISTER_SCHEDULE_VALUE_2,
    REGISTER_SCHEDULE_WEEKDAY,
    REGISTER_SCHEDULER_COMMAND,
    REGISTER_SCHEDULER_STATE,
    REGISTER_SOFTWARE_VERSION,
    REGISTER_SUPPLY_AIR_FLOW,
    REGISTER_SUPPLY_AIR_TEMPERATURE,
    REGISTER_SUPPLY_MODE_STATUS,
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
    SCHEDULE_MAX_PER_DAY,
    SCHEDULE_MAX_SLOTS,
    SCHEDULE_RESULT_EMPTY,
    SCHEDULE_RESULT_OK,
    SCHEDULE_STATUS_FINISHED,
    SCHEDULER_COMMAND_DISABLE,
    SCHEDULER_COMMAND_ENABLE,
    TAG_WRITE_STATUS_SUCCESS,
    profile_max_airflow,
)
from custom_components.meltem_ventilation.device_settings import (
    DEVICE_SETTINGS_BY_TAG_ID,
    device_settings_for_profile,
    encode_device_setting_value,
)
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import ScheduleSwitchPoint
from custom_components.meltem_ventilation.schedule import (
    decode_schedule_registers,
    encode_schedule_registers,
    validate_schedule_batch_addition,
    validate_schedule_point,
)

GATEWAY_ADDRESS: Final = 1
MIN_UNIT_ADDRESS: Final = 2
MAX_UNIT_ADDRESS: Final = 16
MAX_PAIRED_NODES: Final = MAX_UNIT_ADDRESS - MIN_UNIT_ADDRESS + 1
MAX_REGISTER_COUNT: Final = 125
MAX_WRITE_REGISTER_COUNT: Final = 123
# What the sensor registers of units without that sensor reported on hardware
# (MELTEM.md, "App-derived register survey on 2026-11-03").
NO_HUMIDITY_VALUE: Final = 239
NO_SENSOR_VALUE: Final = 32767

ILLEGAL_DATA_ADDRESS: Final = 0x02
ILLEGAL_DATA_VALUE: Final = 0x03
ACKNOWLEDGE: Final = 0x05

INITIAL_UPTIME_SECONDS: Final = 12345
REGISTER_MAP_FORMAT: Final = 1

# Gateway (Slave 1) identity, clock/timezone, soft-reboot, and local binding registers.
REGISTER_OEM_NUMBER: Final = 40005
REGISTER_SOFTWARE_BUILD_DATE: Final = 40009
REGISTER_PRODUCT_NAME_START: Final = 40011
REGISTER_PRODUCT_NAME_WORD_COUNT: Final = 10
REGISTER_RECEIVED_PRODUCT_ID: Final = 40021
REGISTER_BOUND_STATUS: Final = 40110
REGISTER_GATEWAY_LOCAL_CLOCK: Final = 41017
REGISTER_GATEWAY_DST_TYPE: Final = 41021
REGISTER_GATEWAY_TZ_OFFSET: Final = 41022
GATEWAY_CLOUD_CREDENTIALS_START: Final = 41030
GATEWAY_CLOUD_CREDENTIALS_END: Final = 41098
REGISTER_GATEWAY_OEM_MIRROR: Final = 41101
REGISTER_GATEWAY_RESET_COMMAND: Final = 41107
REGISTER_BINDING_PRODUCT_ID: Final = 43000
REGISTER_BINDING_PRODUCT_SERIAL: Final = 43002
REGISTER_BINDING_COMMAND: Final = 43004
REGISTER_CREATE_NODE: Final = 43005
REGISTER_FIRST_ADDR_TO_ASSIGN: Final = 43006
REGISTER_REMOVE_NODE: Final = 43399
REGISTER_ACTUAL_BINDING_STATUS: Final = 43900

GATEWAY_PRODUCT_ID: Final = 0x0001C848
GATEWAY_SOFTWARE_VERSION: Final = 65332
GATEWAY_OEM_NUMBER: Final = 0x006B
GATEWAY_BUILD_DATE: Final[tuple[int, int, int]] = (2023, 10, 18)
GATEWAY_PRODUCT_NAME: Final = "BRDG-02EM23"
GATEWAY_DEFAULT_DST_TYPE: Final = 4
GATEWAY_DEFAULT_TZ_OFFSET: Final = 60
GATEWAY_MIN_TZ_OFFSET: Final = -720
GATEWAY_MAX_TZ_OFFSET: Final = 840
GATEWAY_ALLOWED_DST_TYPES: Final[frozenset[int]] = frozenset({0, 4})
GATEWAY_SOFT_REBOOT_MAGIC: Final = 12345

BINDING_COMMAND_ABORT: Final = 0x00C8
BINDING_MODE_BROADCAST: Final = 0x0003
BINDING_MODE_P2P_SERIAL: Final = 0x0004
BINDING_STATUS_NOT_AVAILABLE: Final = 0
BINDING_STATUS_IN_PROGRESS: Final = 1
BINDING_STATUS_COMPLETED: Final = 2
BINDING_STATUS_NODE_CREATED: Final = 5
BINDING_STATUS_NO_ANSWER: Final = 100
BINDING_STATUS_NODE_LIST_FULL: Final = 102
BINDING_STATUS_INVALID_MODBUS_ADDRESS: Final = 103
BINDING_STATUS_INVALID_SERIAL: Final = 105
BINDING_STATUS_UNKNOWN_PRODUCT_TYPE: Final = 201
BINDING_ALLOWED_PRODUCT_IDS: Final[frozenset[int]] = frozenset(
    {PRODUCT_ID_M_WRG, PRODUCT_ID_M_WRG_II}
)
UNIT_BOUND_STATUS_NEW_BOUND: Final = 2

TAG_ID_AVAILABLE_INTERNAL_SENSORS: Final = 33
_SENSOR_MASK_BASE: Final = 0x0008
_SENSOR_MASK_HUMIDITY: Final = 0x0010
_SENSOR_MASK_CO2: Final = 0x0020
_SENSOR_MASK_VOC: Final = 0x0040

UNIT_BUILD_DATES_BY_FW: Final[Mapping[int, tuple[int, int, int]]] = MappingProxyType(
    {
        2326: (2021, 7, 15),
        2584: (2022, 12, 7),
    }
)
UNIT_DEFAULT_BUILD_DATE: Final[tuple[int, int, int]] = (2021, 7, 15)

type IntensiveStatusEncoding = Literal["3/227", "0/0"]
_INTENSIVE_STATUS_ENCODINGS: Final[frozenset[str]] = frozenset({"3/227", "0/0"})
type MockPairOutcome = Literal["success", "no_answer", "series_mismatch_s"]
MOCK_PAIR_OUTCOMES: Final[frozenset[str]] = frozenset({"success", "no_answer", "series_mismatch_s"})
DEFAULT_MOCK_PAIR_DELAY: Final = 0.5
DEFAULT_MOCK_PAIR_PROFILE: Final = "ii_plain"

# An inclusive ``(first, last)`` register range.
type RegisterRange = tuple[int, int]

# Single-register islands of the R-2 scan on units 3 and 5 (MELTEM.md,
# "Product registers and readable islands"). A block read that touches any
# other register fails as a whole with Illegal Data Address. 41113 answered in
# the later app-derived survey; 40901..40902, 40954, 49000..49002, and
# 49011..49017 belong to the tag and weekly-schedule protocols (49003..49010
# stay unmapped so spanning block reads fail as a whole).
UNIT_READABLE_RANGES: Final[tuple[RegisterRange, ...]] = (
    (40000, 40022),
    (40024, 40033),
    (40041, 40041),
    (40050, 40051),
    (40071, 40071),
    (40100, 40104),
    (40109, 40110),
    (40120, 40120),
    (40200, 40209),
    (REGISTER_TAG_VALUE_LOW, REGISTER_TAG_VALUE_HIGH),
    (REGISTER_TAG_WRITE_STATUS, REGISTER_TAG_WRITE_STATUS),
    (41000, 41034),
    (41100, 41113),
    (42000, 42009),
    (REGISTER_SCHEDULE_COMMAND, REGISTER_SCHEDULE_RESULT),
    (REGISTER_SCHEDULE_SLOT, REGISTER_SCHEDULE_VALUE_2),
)
# The gateway serves only its own registers; 41998..42001 returned 0x02
# (MELTEM.md, "Gateway registers and function codes"). Cloud credentials at
# 41030..41098 and write-only commands (41107, 43004, 43005, 43399) stay
# excluded from readable ranges.
GATEWAY_READABLE_RANGES: Final[tuple[RegisterRange, ...]] = (
    (REGISTER_PRODUCT_ID, REGISTER_OEM_NUMBER),
    (
        REGISTER_SOFTWARE_BUILD_DATE,
        REGISTER_PRODUCT_NAME_START + REGISTER_PRODUCT_NAME_WORD_COUNT - 1,
    ),
    (REGISTER_GATEWAY_MAC_START, REGISTER_GATEWAY_TZ_OFFSET),
    (REGISTER_GATEWAY_OEM_MIRROR, REGISTER_GATEWAY_OEM_MIRROR),
    (REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR, REGISTER_GATEWAY_RF_LOAD_PREVIOUS_HOUR + 1),
    (REGISTER_BINDING_PRODUCT_ID, REGISTER_BINDING_PRODUCT_SERIAL + 1),
    (REGISTER_FIRST_ADDR_TO_ASSIGN, REGISTER_FIRST_ADDR_TO_ASSIGN),
    (REGISTER_ACTUAL_BINDING_STATUS, REGISTER_GATEWAY_NODE_ADDRESS_1 + 15),
)
GATEWAY_WRITE_ONLY_REGISTERS: Final[frozenset[int]] = frozenset(
    {
        REGISTER_GATEWAY_RESET_COMMAND,
        REGISTER_BINDING_COMMAND,
        REGISTER_CREATE_NODE,
        REGISTER_REMOVE_NODE,
    }
)
GATEWAY_SINGLE_WRITABLE_REGISTERS: Final[frozenset[int]] = frozenset(
    {
        REGISTER_GATEWAY_DST_TYPE,
        REGISTER_GATEWAY_TZ_OFFSET,
        REGISTER_GATEWAY_RESET_COMMAND,
        REGISTER_BINDING_PRODUCT_ID,
        REGISTER_BINDING_PRODUCT_ID + 1,
        REGISTER_BINDING_PRODUCT_SERIAL,
        REGISTER_BINDING_PRODUCT_SERIAL + 1,
        REGISTER_BINDING_COMMAND,
        REGISTER_CREATE_NODE,
        REGISTER_REMOVE_NODE,
    }
)
GATEWAY_MULTI_WRITABLE_REGISTERS: Final[frozenset[int]] = GATEWAY_SINGLE_WRITABLE_REGISTERS - {
    REGISTER_GATEWAY_RESET_COMMAND
}
# Set registers refuse reads with Acknowledge until they were written in this
# gateway session (MELTEM.md, "Set-register readback at 41120..41124").
# Register 41125 stays unmapped (0x02); 41126 is the sticky scheduler latch.
SET_REGISTERS: Final[frozenset[int]] = frozenset(
    (*range(REGISTER_MODE, REGISTER_PRESET_VALUE + 1), REGISTER_SCHEDULER_COMMAND)
)
READ_ONLY_REGISTERS: Final[frozenset[int]] = frozenset(
    {
        REGISTER_TAG_VALUE_LOW,
        REGISTER_TAG_VALUE_HIGH,
        REGISTER_TAG_WRITE_STATUS,
        REGISTER_SCHEDULE_STATUS,
        REGISTER_SCHEDULE_RESULT,
    }
)
WRITE_ONLY_REGISTERS: Final[frozenset[int]] = frozenset(
    {
        REGISTER_TAG_READ_SELECTOR,
        REGISTER_TAG_WRITE_ID,
        REGISTER_TAG_WRITE_SUBINDEX,
        REGISTER_TAG_WRITE_VALUE_LOW,
        REGISTER_TAG_WRITE_VALUE_HIGH,
        REGISTER_APPLY,
    }
)
COLD_TAG_REGISTERS: Final[frozenset[int]] = frozenset(
    {
        REGISTER_TAG_VALUE_LOW,
        REGISTER_TAG_VALUE_HIGH,
        REGISTER_TAG_WRITE_STATUS,
    }
)
_TAG_VALUE_REGISTERS: Final[frozenset[int]] = frozenset(
    {REGISTER_TAG_VALUE_LOW, REGISTER_TAG_VALUE_HIGH}
)
_BASE_MODE_SET_REGISTERS: Final[frozenset[int]] = frozenset(
    {REGISTER_MODE, REGISTER_CURRENT_LEVEL, REGISTER_EXTRACT_AIR_TARGET_LEVEL}
)
_SCHEDULE_COMMANDS: Final[frozenset[int]] = frozenset(
    {
        SCHEDULE_COMMAND_READ,
        SCHEDULE_COMMAND_EDIT,
        SCHEDULE_COMMAND_DELETE,
        SCHEDULE_COMMAND_DELETE_ALL,
        SCHEDULE_COMMAND_ADD,
    }
)
_SCHEDULE_SLOT_REGISTERS: Final[tuple[int, ...]] = (
    REGISTER_SCHEDULE_SLOT,
    REGISTER_SCHEDULE_WEEKDAY,
    REGISTER_SCHEDULE_HOUR,
    REGISTER_SCHEDULE_MINUTE,
    REGISTER_SCHEDULE_MODE,
    REGISTER_SCHEDULE_VALUE_1,
    REGISTER_SCHEDULE_VALUE_2,
)
_PRESET_CODE_TO_TAG_ID: Final[Mapping[int, int]] = MappingProxyType(
    {
        PRESET_MODE_CODE_LOW: 13,
        PRESET_MODE_CODE_MEDIUM: 14,
        PRESET_MODE_CODE_HIGH: 15,
        PRESET_MODE_CODE_INTENSIVE: 11,
    }
)
# Keep existing mock quick-mode airflow defaults aligned with Slave 3 / W-8 so
# existing mock and control-sequence suites keep identical baseline values.
_MOCK_DEFAULT_TAG_OVERRIDES: Final[Mapping[int, int]] = MappingProxyType(
    {
        11: 80,
        12: 15,
        13: 20,
        14: 30,
        15: 60,
    }
)
_TAG_ID_INTENSIVE_AIRFLOW: Final = 11
_TAG_ID_LOW_AIRFLOW: Final = 13
_TAG_ID_MEDIUM_AIRFLOW: Final = 14
_TAG_ID_HIGH_AIRFLOW: Final = 15
_TAG_ID_NIGHT_SUPPLY_AIRFLOW: Final = 60
_TAG_ID_NIGHT_EXTRACT_AIRFLOW: Final = 61
_TAG_ID_TEMP_PROGRAM_AIRFLOW: Final = 65
_TAG_ID_INTERVAL_AIRFLOW: Final = 66
_TAG_ID_TEMP_PROGRAM_MIN: Final = 81
_TAG_ID_TEMP_PROGRAM_MAX: Final = 82
_STATUS_SNAPSHOT_REGISTERS: Final[tuple[int, ...]] = (
    REGISTER_MODE_STATUS,
    REGISTER_SUPPLY_MODE_STATUS,
    REGISTER_EXTRACT_MODE_STATUS,
    REGISTER_OVERRIDE_MODE_STATUS,
    REGISTER_OVERRIDE_SUPPLY_MODE_STATUS,
    REGISTER_OVERRIDE_EXTRACT_MODE_STATUS,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_SUPPLY_AIR_FLOW,
)
_SCHEDULER_STATE_ACTIVE: Final = 1
_SCHEDULER_STATE_OVERRIDE: Final = 2
_SCHEDULER_STATE_INACTIVE: Final = 3
# Blocks a unit answered with Acknowledge during the RF warm-up after the
# gateway connection, while it already answered others (MELTEM.md, "Request
# pacing and block reads", T-8).
WARMUP_ACKNOWLEDGE_RANGES: Final[tuple[RegisterRange, ...]] = (
    (41000, 41006),
    (41009, 41011),
    (41016, 41021),
)
# Mock choice for the quick-mode airflow; intensive ran at 80/80 m³/h in W-8.
QUICK_MODE_AIRFLOW: Final[Mapping[int, int]] = MappingProxyType(
    {
        PRESET_MODE_CODE_LOW: 20,
        PRESET_MODE_CODE_MEDIUM: 30,
        PRESET_MODE_CODE_HIGH: 60,
        PRESET_MODE_CODE_INTENSIVE: 80,
    }
)
QUICK_MODE_CODES: Final[Mapping[str, int]] = MappingProxyType(
    {
        "low": PRESET_MODE_CODE_LOW,
        "medium": PRESET_MODE_CODE_MEDIUM,
        "high": PRESET_MODE_CODE_HIGH,
    }
)
_APP_NAMED_MODES: Final[frozenset[str]] = frozenset(
    {"off", "intensive", "interval", "temperature_program", "night_ventilation", *QUICK_MODE_CODES}
)
# The sensor-control status subcodes are the write values with bit 32 set,
# as in the community decode the integration implements (MELTEM.md, "Status
# values without hardware evidence").
SENSOR_STATUS_BIT: Final = 0x20
STATUS_FLAGS: Final[Mapping[str, int]] = MappingProxyType(
    {
        "error": REGISTER_ERROR_STATUS,
        "filter": REGISTER_FILTER_CHANGE_DUE,
        "frost": REGISTER_FROST_PROTECTION_ACTIVE,
    }
)


class ModbusException(Exception):
    """Modbus exception code raised by atomic multi-register writes."""

    def __init__(self, code: int) -> None:
        self.code = code
        super().__init__(f"Modbus exception 0x{code:02X}")


class RegisterMapError(ValueError):
    """A register map file cannot be applied."""


class ScheduleFileError(ValueError):
    """A schedule seed file cannot be loaded or validated."""


_SCHEDULE_POINT_KEYS: Final[frozenset[str]] = frozenset(
    {"day_of_week", "hour", "minute", "mode", "supply_airflow", "extract_airflow"}
)


def _is_int(value: object) -> TypeGuard[int]:
    return isinstance(value, int) and not isinstance(value, bool)


def _is_u16(value: object) -> TypeGuard[int]:
    return _is_int(value) and 0 <= value <= 0xFFFF


def _parse_ascii_uint(text: str) -> int | None:
    return int(text) if text.isascii() and text.isdigit() else None


def _validate_seconds(value: float, message: str) -> float:
    if isinstance(value, bool) or not math.isfinite(value) or value < 0:
        raise ValueError(message)
    return value


def word_swapped_u32(address: int, value: int) -> dict[int, int]:
    return {address: value & 0xFFFF, address + 1: (value >> 16) & 0xFFFF}


def encode_build_date(address: int, year: int, month: int, day: int) -> dict[int, int]:
    """Encode a build date as U32 LE: ``w0 = year``, ``w1 = (day << 8) | month``."""

    return {address: year & 0xFFFF, address + 1: ((day & 0xFF) << 8) | (month & 0xFF)}


def encode_ascii_registers(
    address: int, text: str, word_count: int = REGISTER_PRODUCT_NAME_WORD_COUNT
) -> dict[int, int]:
    """Encode an ASCII string into big-endian u16 registers padded with NUL bytes."""

    raw = text.encode("ascii").ljust(word_count * 2, b"\x00")[: word_count * 2]
    return {
        address + index: int.from_bytes(raw[index * 2 : index * 2 + 2], "big")
        for index in range(word_count)
    }


def _decode_i16(raw: int) -> int:
    return raw - 0x10000 if raw >= 0x8000 else raw


def _encode_i16(value: int) -> int:
    return value & 0xFFFF


def _last_sunday_0100_utc(year: int, month: int) -> int:
    """Return the UTC epoch timestamp of the last Sunday at 01:00 UTC in March or October."""

    last_day = datetime(year, month, 31, 1, 0, tzinfo=UTC)
    days_back = (last_day.weekday() + 1) % 7
    return int(datetime(year, month, 31 - days_back, 1, 0, tzinfo=UTC).timestamp())


def dst_delta_seconds(dst_type: int, utc_timestamp: int) -> int:
    """Return the active DST offset in seconds for ``dst_type`` at ``utc_timestamp``."""

    if dst_type != 4 or utc_timestamp <= 0:
        return 0
    year = datetime.fromtimestamp(utc_timestamp, tz=UTC).year
    start = _last_sunday_0100_utc(year, 3)
    end = _last_sunday_0100_utc(year, 10)
    return 3600 if start <= utc_timestamp < end else 0


def _is_gateway_cloud_register(register: int) -> bool:
    return GATEWAY_CLOUD_CREDENTIALS_START <= register <= GATEWAY_CLOUD_CREDENTIALS_END


def _validate_tz_offset(tz_offset: int) -> int:
    if not _is_int(tz_offset) or not GATEWAY_MIN_TZ_OFFSET <= tz_offset <= GATEWAY_MAX_TZ_OFFSET:
        raise ValueError(
            f"timezone offset must be between {GATEWAY_MIN_TZ_OFFSET} and "
            f"{GATEWAY_MAX_TZ_OFFSET} minutes"
        )
    return tz_offset


def _validate_dst_type(dst_type: int) -> int:
    if not _is_int(dst_type) or dst_type not in GATEWAY_ALLOWED_DST_TYPES:
        raise ValueError("daylight saving type must be 0 (off) or 4 (EU DST)")
    return dst_type


def unit_default_diagnostic_tags(profile: str) -> dict[int, int]:
    """Build initial read-only diagnostic tag values (e.g. Tag 33) for ``profile``."""

    validate_profile(profile)
    capabilities = PROFILE_METADATA[profile].capabilities
    mask = _SENSOR_MASK_BASE
    if "humidity" in capabilities:
        mask |= _SENSOR_MASK_HUMIDITY
    if "co2" in capabilities:
        mask |= _SENSOR_MASK_CO2
    if "voc" in capabilities:
        mask |= _SENSOR_MASK_VOC
    return {TAG_ID_AVAILABLE_INTERNAL_SENSORS: mask}


def word_swapped_float(address: int, value: float) -> dict[int, int]:
    high_word, low_word = struct.unpack(">HH", struct.pack(">f", value))
    return {address: low_word, address + 1: high_word}


def _decode_word_swapped_float(low_word: int, high_word: int) -> float:
    return float(struct.unpack(">f", struct.pack(">HH", high_word, low_word))[0])


def unit_default_tags(profile: str) -> dict[int, int]:
    """Build initial raw NVM device-setting tag values for ``profile``."""

    validate_profile(profile)
    tags: dict[int, int] = {}
    for spec in device_settings_for_profile(profile):
        if spec.tag_id in _MOCK_DEFAULT_TAG_OVERRIDES:
            tags[spec.tag_id] = _MOCK_DEFAULT_TAG_OVERRIDES[spec.tag_id]
        else:
            raw, _normalized = encode_device_setting_value(spec, spec.default, profile=profile)
            tags[spec.tag_id] = raw
    return tags


def in_ranges(register: int, ranges: Iterable[RegisterRange]) -> bool:
    return any(first <= register <= last for first, last in ranges)


def parse_register_range(text: str) -> RegisterRange:
    """Parse ``REG`` or ``FIRST-LAST`` into an inclusive u16 range."""

    first_text, separator, last_text = text.partition("-")
    first = _parse_ascii_uint(first_text)
    last = _parse_ascii_uint(last_text) if separator else first
    if first is None or last is None or first > last or last > 0xFFFF:
        raise ValueError(f"invalid register range {text!r}")
    return first, last


def validate_profile(profile: str) -> str:
    if profile not in PROFILE_METADATA:
        raise ValueError(f"unknown profile {profile!r}; choose from {', '.join(PROFILE_METADATA)}")
    return profile


def validate_unit_address(address: int) -> int:
    if not _is_int(address) or not MIN_UNIT_ADDRESS <= address <= MAX_UNIT_ADDRESS:
        raise ValueError(
            f"unit addresses must be between {MIN_UNIT_ADDRESS} and {MAX_UNIT_ADDRESS}"
        )
    return address


def unit_registers(
    profile: str, app_setup_code: int, *, software_version: int = 2326
) -> dict[int, int]:
    """Build the readable registers with sensor values matching ``profile``."""

    validate_profile(profile)
    registers = {
        address: 0 for first, last in UNIT_READABLE_RANGES for address in range(first, last + 1)
    }
    capabilities = PROFILE_METADATA[profile].capabilities
    is_s_series = profile.startswith("s_")
    product_id = PRODUCT_ID_M_WRG if is_s_series else PRODUCT_ID_M_WRG_II
    product_name = "VMD-22RES22" if is_s_series else "VMD-22RPS44"
    build_year, build_month, build_day = UNIT_BUILD_DATES_BY_FW.get(
        software_version, UNIT_DEFAULT_BUILD_DATE
    )
    registers.update(word_swapped_u32(REGISTER_PRODUCT_ID, product_id))
    registers.update(word_swapped_u32(REGISTER_RECEIVED_PRODUCT_ID, product_id))
    registers.update(word_swapped_u32(REGISTER_APP_SETUP_CODE, app_setup_code))
    registers[REGISTER_SOFTWARE_VERSION] = software_version
    registers.update(
        encode_build_date(REGISTER_SOFTWARE_BUILD_DATE, build_year, build_month, build_day)
    )
    registers.update(encode_ascii_registers(REGISTER_PRODUCT_NAME_START, product_name))
    # Signed 16-bit two's complement for -43 dBm so E2E tests exercise negative RSSI decode.
    registers[REGISTER_RF_SIGNAL_STRENGTH] = 0x10000 - 43
    has_humidity = "humidity" in capabilities
    has_voc = "voc" in capabilities
    registers[REGISTER_HUMIDITY_EXTRACT_AIR] = 48 if has_humidity else NO_HUMIDITY_VALUE
    registers[REGISTER_HUMIDITY_SUPPLY_AIR] = 44 if has_humidity else NO_HUMIDITY_VALUE
    registers[REGISTER_CO2_EXTRACT_AIR] = 720 if "co2" in capabilities else NO_SENSOR_VALUE
    registers[REGISTER_VOC_SUPPLY_AIR] = 360 if has_voc else NO_SENSOR_VALUE
    # Only the app's register map knows these two; the VOC profile simulates them.
    registers[REGISTER_VOC_EXTRACT_AIR] = 340 if has_voc else NO_SENSOR_VALUE
    registers[REGISTER_CO2_SUPPLY_AIR] = 650 if has_voc else NO_SENSOR_VALUE
    for address, temperature in (
        (REGISTER_EXTRACT_AIR_TEMPERATURE, 21.5),
        (REGISTER_OUTDOOR_AIR_TEMPERATURE, 8.0),
        (REGISTER_EXHAUST_AIR_TEMPERATURE, 19.0),
        (REGISTER_SUPPLY_AIR_TEMPERATURE, 17.5),
    ):
        registers.update(word_swapped_float(address, temperature))
    registers.update(word_swapped_u32(REGISTER_OPERATING_HOURS, 12345))
    registers.update(word_swapped_u32(REGISTER_FAN_MOTOR_HOURS, 6789))
    registers[REGISTER_DAYS_UNTIL_FILTER_CHANGE] = 120
    registers[REGISTER_EXTRACT_AIR_FLOW] = 40
    registers[REGISTER_SUPPLY_AIR_FLOW] = 40
    registers[REGISTER_HUMIDITY_STARTING_POINT] = 55
    registers[REGISTER_HUMIDITY_MIN_LEVEL] = 20
    registers[REGISTER_HUMIDITY_MAX_LEVEL] = 60
    registers[REGISTER_CO2_STARTING_POINT] = 800
    registers[REGISTER_CO2_MIN_LEVEL] = 30
    registers[REGISTER_CO2_MAX_LEVEL] = 50
    # Factory defaults from docs/dev/reference/modbus.md.
    registers[REGISTER_EXTERNAL_INPUT_LEVEL] = 60
    registers[REGISTER_EXTERNAL_INPUT_ON_DELAY] = 1
    registers[REGISTER_EXTERNAL_INPUT_RUN_ON] = 15
    # Values of unknown meaning seen on every unit in the app-derived survey.
    registers.update({41015: 0xBFF8, 41019: 31, 41113: 425, 42006: 12})
    registers[REGISTER_MODE_STATUS] = MODE_MANUAL
    registers[REGISTER_SUPPLY_MODE_STATUS] = 80
    registers[REGISTER_EXTRACT_MODE_STATUS] = 80
    # The set side starts as the status map reports it, but stays unreadable
    # until written.
    registers.update(
        {
            REGISTER_MODE: MODE_MANUAL,
            REGISTER_CURRENT_LEVEL: 80,
            REGISTER_EXTRACT_AIR_TARGET_LEVEL: 80,
            REGISTER_PRESET_MODE: 0,
            REGISTER_PRESET_VALUE: 0,
            REGISTER_SCHEDULER_COMMAND: 0,
            REGISTER_APPLY: 0,
        }
    )
    return registers


def gateway_registers(
    *,
    dst_type: int = GATEWAY_DEFAULT_DST_TYPE,
    tz_offset: int = GATEWAY_DEFAULT_TZ_OFFSET,
) -> dict[int, int]:
    _validate_dst_type(dst_type)
    _validate_tz_offset(tz_offset)
    registers = {
        address: 0 for first, last in GATEWAY_READABLE_RANGES for address in range(first, last + 1)
    }
    registers.update(word_swapped_u32(REGISTER_PRODUCT_ID, GATEWAY_PRODUCT_ID))
    registers[REGISTER_SOFTWARE_VERSION] = GATEWAY_SOFTWARE_VERSION
    registers[REGISTER_OEM_NUMBER] = GATEWAY_OEM_NUMBER
    registers.update(encode_build_date(REGISTER_SOFTWARE_BUILD_DATE, *GATEWAY_BUILD_DATE))
    registers.update(encode_ascii_registers(REGISTER_PRODUCT_NAME_START, GATEWAY_PRODUCT_NAME))
    registers.update(
        {
            REGISTER_GATEWAY_MAC_START: 0x0200,
            REGISTER_GATEWAY_MAC_START + 1: 0,
            REGISTER_GATEWAY_MAC_START + 2: 1,
            REGISTER_GATEWAY_DST_TYPE: dst_type,
            REGISTER_GATEWAY_TZ_OFFSET: _encode_i16(tz_offset),
            REGISTER_GATEWAY_OEM_MIRROR: GATEWAY_OEM_NUMBER,
            REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR: 75,
            REGISTER_GATEWAY_RF_MESSAGES_PREVIOUS_HOUR: 147,
            REGISTER_FIRST_ADDR_TO_ASSIGN: 1,
            REGISTER_ACTUAL_BINDING_STATUS: BINDING_STATUS_NOT_AVAILABLE,
        }
    )
    registers.update(word_swapped_float(REGISTER_GATEWAY_RF_LOAD_CURRENT_HOUR, 18.5))
    registers.update(word_swapped_float(REGISTER_GATEWAY_RF_LOAD_PREVIOUS_HOUR, 12.25))
    return registers


def load_register_map(path: str | Path) -> dict[str, object]:
    """Read a register map or a ``capture_setting_family`` capture."""

    try:
        raw: object = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as err:
        raise RegisterMapError(f"cannot read register map {path}: {err}") from err
    if not isinstance(raw, dict):
        raise RegisterMapError(f"register map {path} must contain a JSON object")
    data: dict[str, object] = {str(key): value for key, value in raw.items()}
    return data


def _parse_optional_schedule_airflow(
    raw_value: object, *, field_name: str, unit_key: str, index: int
) -> int | None:
    if raw_value is None:
        return None
    if not _is_int(raw_value):
        raise ScheduleFileError(
            f"unit {unit_key} switchpoint {index}: {field_name!r} must be an integer or null"
        )
    return raw_value


def _parse_schedule_point_dict(raw: object, *, unit_key: str, index: int) -> ScheduleSwitchPoint:
    if not isinstance(raw, dict):
        raise ScheduleFileError(f"unit {unit_key} switchpoint {index} must be a JSON object")
    str_keys: dict[str, object] = {}
    for key, value in raw.items():
        if not isinstance(key, str) or key not in _SCHEDULE_POINT_KEYS:
            raise ScheduleFileError(
                f"unit {unit_key} switchpoint {index}: unsupported field {key!r}"
            )
        str_keys[key] = value
    day_of_week = str_keys.get("day_of_week")
    hour = str_keys.get("hour")
    minute = str_keys.get("minute")
    mode = str_keys.get("mode")
    if not _is_int(day_of_week) or not 0 <= day_of_week <= 6:
        raise ScheduleFileError(
            f"unit {unit_key} switchpoint {index}: 'day_of_week' must be an integer between 0 and 6"
        )
    if not _is_int(hour) or not 0 <= hour <= 23:
        raise ScheduleFileError(
            f"unit {unit_key} switchpoint {index}: 'hour' must be an integer between 0 and 23"
        )
    if not _is_int(minute) or not 0 <= minute <= 59:
        raise ScheduleFileError(
            f"unit {unit_key} switchpoint {index}: 'minute' must be an integer between 0 and 59"
        )
    if not isinstance(mode, str) or not mode:
        raise ScheduleFileError(
            f"unit {unit_key} switchpoint {index}: 'mode' must be a non-empty string"
        )
    supply_airflow = _parse_optional_schedule_airflow(
        str_keys.get("supply_airflow"),
        field_name="supply_airflow",
        unit_key=unit_key,
        index=index,
    )
    extract_airflow = _parse_optional_schedule_airflow(
        str_keys.get("extract_airflow"),
        field_name="extract_airflow",
        unit_key=unit_key,
        index=index,
    )
    return ScheduleSwitchPoint(
        slot=0,
        day_of_week=day_of_week,
        hour=hour,
        minute=minute,
        mode=mode,
        supply_airflow=supply_airflow,
        extract_airflow=extract_airflow,
    )


def load_schedule_file(path: str | Path) -> dict[int, tuple[ScheduleSwitchPoint, ...]]:
    """Read a JSON weekly-schedule seed file mapping unit address strings to switchpoints."""

    try:
        raw: object = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as err:
        raise ScheduleFileError(f"cannot read schedule file {path}: {err}") from err
    if not isinstance(raw, dict):
        raise ScheduleFileError(f"schedule file {path} must contain a JSON object")
    schedules: dict[int, tuple[ScheduleSwitchPoint, ...]] = {}
    for raw_key, raw_points in raw.items():
        raw_address = _parse_ascii_uint(raw_key) if isinstance(raw_key, str) else None
        if raw_address is None:
            raise ScheduleFileError(f"invalid unit address key {raw_key!r}")
        try:
            address = validate_unit_address(raw_address)
        except ValueError as err:
            raise ScheduleFileError(f"unit {raw_key}: {err}") from err
        if not isinstance(raw_points, list):
            raise ScheduleFileError(f"unit {raw_key}: schedule must be a JSON array")
        points = tuple(
            _parse_schedule_point_dict(item, unit_key=raw_key, index=index)
            for index, item in enumerate(raw_points)
        )
        schedules[address] = points
    return schedules


def _airflow(
    raw_level: int,
    max_airflow: int,
    *,
    quick_modes: bool = True,
    tags: Mapping[int, int] | None = None,
) -> int:
    """Return the airflow for a raw target, quick-mode code, or app preset value."""

    if quick_modes and raw_level in QUICK_MODE_AIRFLOW:
        tag_id = _PRESET_CODE_TO_TAG_ID[raw_level]
        configured = (
            tags.get(tag_id, QUICK_MODE_AIRFLOW[raw_level])
            if tags is not None
            else QUICK_MODE_AIRFLOW[raw_level]
        )
        return min(configured, max_airflow)
    if 0 <= raw_level <= 200:
        return round(raw_level * max_airflow / 200)
    return min((raw_level - APP_UNBALANCED_PRESET_BASE) * 10, max_airflow)


def _tag_airflow(device: _Device, tag_id: int, fallback: int, max_airflow: int) -> int:
    return min(device.tags.get(tag_id, fallback), max_airflow)


def _temperature_program_airflow(device: _Device, max_airflow: int) -> int:
    if device.profile not in HUMIDITY_PROFILES:
        return 0
    flow = device.tags.get(_TAG_ID_TEMP_PROGRAM_AIRFLOW, 30)
    min_raw = device.tags.get(_TAG_ID_TEMP_PROGRAM_MIN, 6)
    max_raw = device.tags.get(_TAG_ID_TEMP_PROGRAM_MAX, 60)
    supply_temp = _decode_word_swapped_float(
        device.registers.get(REGISTER_SUPPLY_AIR_TEMPERATURE, 0),
        device.registers.get(REGISTER_SUPPLY_AIR_TEMPERATURE + 1, 0),
    )
    if not math.isfinite(supply_temp):
        return 0
    if min_raw / 2.0 <= supply_temp <= max_raw / 2.0:
        return min(flow, max_airflow)
    return 0


def _active_mode_airflow(
    device: _Device,
    mode_status: int,
    supply_status: int,
    override_mode: int,
    override_supply: int,
    tag_id: int,
) -> tuple[int, int] | None:
    """Recompute ``(extract, supply)`` airflow if ``tag_id`` affects the active mode."""

    assert device.profile is not None
    max_airflow = profile_max_airflow(device.profile)
    is_intensive = (
        override_mode == MODE_MANUAL and override_supply == PRESET_MODE_CODE_INTENSIVE
    ) or (mode_status == MODE_MANUAL and supply_status == PRESET_MODE_CODE_INTENSIVE)
    if is_intensive:
        if tag_id != _TAG_ID_INTENSIVE_AIRFLOW:
            return None
        flow = _airflow(PRESET_MODE_CODE_INTENSIVE, max_airflow, tags=device.tags)
        return (flow, flow)
    if mode_status == MODE_MANUAL:
        if (
            supply_status in _PRESET_CODE_TO_TAG_ID
            and _PRESET_CODE_TO_TAG_ID[supply_status] == tag_id
        ):
            flow = _airflow(supply_status, max_airflow, tags=device.tags)
            return (flow, flow)
        if supply_status == PRESET_MODE_CODE_INTERVAL and tag_id == _TAG_ID_INTERVAL_AIRFLOW:
            flow = _tag_airflow(device, _TAG_ID_INTERVAL_AIRFLOW, 30, max_airflow)
            return (flow, flow)
        if supply_status == PRESET_MODE_CODE_NIGHT and tag_id in (
            _TAG_ID_NIGHT_SUPPLY_AIRFLOW,
            _TAG_ID_NIGHT_EXTRACT_AIRFLOW,
        ):
            extract_flow = _tag_airflow(device, _TAG_ID_NIGHT_EXTRACT_AIRFLOW, 10, max_airflow)
            supply_flow = _tag_airflow(device, _TAG_ID_NIGHT_SUPPLY_AIRFLOW, 10, max_airflow)
            return (extract_flow, supply_flow)
    if (
        mode_status == MODE_SENSOR_CONTROL
        and supply_status == MODE_TEMPERATURE_PROGRAM_VALUE
        and tag_id
        in (_TAG_ID_TEMP_PROGRAM_AIRFLOW, _TAG_ID_TEMP_PROGRAM_MIN, _TAG_ID_TEMP_PROGRAM_MAX)
    ):
        flow = _temperature_program_airflow(device, max_airflow)
        return (flow, flow)
    return None


@dataclass(frozen=True, slots=True)
class _ScheduleEntry:
    day_of_week: int
    hour: int
    minute: int
    mode_reg: int
    value_1: int
    value_2: int
    point: ScheduleSwitchPoint

    @property
    def sort_key(self) -> tuple[int, int, int]:
        return (self.day_of_week, self.hour, self.minute)

    def payload(self, slot: int) -> tuple[int, int, int, int, int, int, int]:
        return (
            slot,
            self.day_of_week,
            self.hour,
            self.minute,
            self.mode_reg,
            self.value_1,
            self.value_2,
        )


def _parse_schedule_entry(
    profile: str,
    slot: int,
    fields: tuple[int, int, int, int, int, int],
) -> _ScheduleEntry | None:
    day_of_week, hour, minute, mode_reg, value_1, value_2 = fields
    try:
        point = decode_schedule_registers(
            (slot, day_of_week, hour, minute, mode_reg, value_1, value_2)
        )
        validate_schedule_point(point, profile=profile)
    except MeltemModbusError:
        return None
    return _ScheduleEntry(
        day_of_week=day_of_week,
        hour=hour,
        minute=minute,
        mode_reg=mode_reg,
        value_1=value_1,
        value_2=value_2,
        point=point,
    )


def _set_schedule_status(device: _Device, command: int, result: int) -> None:
    device.registers[REGISTER_SCHEDULE_COMMAND] = command
    device.registers[REGISTER_SCHEDULE_STATUS] = SCHEDULE_STATUS_FINISHED
    device.registers[REGISTER_SCHEDULE_RESULT] = result


def _set_schedule_slot_registers(
    device: _Device, payload: tuple[int, int, int, int, int, int, int]
) -> None:
    for register, reg_value in zip(_SCHEDULE_SLOT_REGISTERS, payload, strict=True):
        device.registers[register] = reg_value


def _status(
    mode: int,
    supply: int,
    extract: int,
    extract_airflow: int | None,
    supply_airflow: int | None,
    *,
    override: tuple[int, int, int] = (0, 0, 0),
) -> dict[int, int]:
    updates = {
        REGISTER_MODE_STATUS: mode,
        REGISTER_SUPPLY_MODE_STATUS: supply,
        REGISTER_EXTRACT_MODE_STATUS: extract,
        REGISTER_OVERRIDE_MODE_STATUS: override[0],
        REGISTER_OVERRIDE_SUPPLY_MODE_STATUS: override[1],
        REGISTER_OVERRIDE_EXTRACT_MODE_STATUS: override[2],
    }
    if extract_airflow is not None and supply_airflow is not None:
        updates[REGISTER_EXTRACT_AIR_FLOW] = extract_airflow
        updates[REGISTER_SUPPLY_AIR_FLOW] = supply_airflow
    return updates


@dataclass(frozen=True, slots=True)
class _ExternalOverride:
    override_mode: int
    override_sub_mode: int
    airflow: int


def _external_override_updates(override: _ExternalOverride) -> dict[int, int]:
    return _status(
        0,
        0,
        0,
        override.airflow,
        override.airflow,
        override=(override.override_mode, override.override_sub_mode, 0),
    )


@dataclass(slots=True)
class _PendingBinding:
    slave: int
    mode: int
    product_id: int
    serial: int
    started_at: float


@dataclass(slots=True)
class _Device:
    profile: str | None
    registers: dict[int, int]
    readable_ranges: tuple[RegisterRange, ...]
    readable_extra: set[int] = field(default_factory=set)
    refused: set[int] = field(default_factory=set)
    written: set[int] = field(default_factory=set)
    tags: dict[int, int] = field(default_factory=dict)
    diagnostic_tags: dict[int, int] = field(default_factory=dict)
    refused_tags: set[int] = field(default_factory=set)
    tag_value_ready: bool = False
    tag_write_status_ready: bool = False
    tag_write_tag_id: int | None = None
    schedule: list[_ScheduleEntry] = field(default_factory=list)
    pre_schedule_status: dict[int, int] | None = None
    base_staged_since_commit: bool = False
    pending: tuple[float, dict[int, int]] | None = None
    external_override: _ExternalOverride | None = None
    pre_override_airflow: tuple[int, int] | None = None

    def readable(self, register: int) -> bool:
        return (
            in_ranges(register, self.readable_ranges)
            or register in self.readable_extra
            or (self.profile is not None and register in SET_REGISTERS)
        )

    def writable(self, register: int) -> bool:
        if self.profile is None:
            return register in GATEWAY_SINGLE_WRITABLE_REGISTERS
        if register in READ_ONLY_REGISTERS:
            return False
        return self.readable(register) or register in WRITE_ONLY_REGISTERS


class MockGatewayModel:
    """Registers and modeled behavior of one gateway and its units.

    ``clock`` drives the warm-up, settle delay and uptime; ``wall_clock`` the
    gateway's UTC clock. Both are injectable so tests can step time.
    """

    def __init__(
        self,
        units: Mapping[int, str],
        *,
        no_units: bool = False,
        silent_units: Iterable[int] = (),
        refused_tags: Mapping[int, Iterable[int]] | None = None,
        warmup_seconds: float = 0.0,
        settle_seconds: float = 0.0,
        intensive_status_encoding: IntensiveStatusEncoding = "3/227",
        tz_offset: int = GATEWAY_DEFAULT_TZ_OFFSET,
        dst_type: int = GATEWAY_DEFAULT_DST_TYPE,
        no_ntp: bool = False,
        pair_outcome: MockPairOutcome = "success",
        pair_delay: float = DEFAULT_MOCK_PAIR_DELAY,
        pair_profile: str = DEFAULT_MOCK_PAIR_PROFILE,
        clock: Callable[[], float] = time.monotonic,
        wall_clock: Callable[[], float] = time.time,
    ) -> None:
        _validate_seconds(warmup_seconds, "warm-up and settle times must be non-negative")
        _validate_seconds(settle_seconds, "warm-up and settle times must be non-negative")
        _validate_seconds(pair_delay, "pair delay must be non-negative")
        _validate_tz_offset(tz_offset)
        _validate_dst_type(dst_type)
        if not isinstance(no_ntp, bool):
            raise ValueError("no_ntp must be a boolean")
        validate_profile(pair_profile)
        self._intensive_status_encoding: IntensiveStatusEncoding = "3/227"
        self.intensive_status_encoding = intensive_status_encoding
        self._pair_outcome: MockPairOutcome = "success"
        self.pair_outcome = pair_outcome
        self.pair_delay = pair_delay
        self._pair_profile = pair_profile
        self.no_ntp = no_ntp
        self._clock = clock
        self._wall_clock = wall_clock
        self.warmup_seconds = warmup_seconds
        self.settle_seconds = settle_seconds
        self.clock_offset = 0
        self.writes = 0
        self.write_history: list[tuple[int, int, int]] = []
        self._binding_status = BINDING_STATUS_NOT_AVAILABLE
        self._pending_binding: _PendingBinding | None = None
        self._devices: dict[int, _Device] = {
            GATEWAY_ADDRESS: _Device(
                None,
                gateway_registers(dst_type=dst_type, tz_offset=tz_offset),
                GATEWAY_READABLE_RANGES,
            )
        }
        for address, profile in units.items():
            self._devices[validate_unit_address(address)] = self._new_unit(address, profile)
        self.silent: set[int] = set()
        for address in silent_units:
            self.set_silent(address, True)
        for address, tags in (refused_tags or {}).items():
            self.refuse_tags(address, tags)
        # A list, as the real gateway reports its units in pairing order.
        self.paired: list[int] = [] if no_units else sorted(units)
        self._sync_node_list()
        self._boot = clock()
        self._uptime_at_boot = INITIAL_UPTIME_SECONDS
        self._warmup_until = self._boot + warmup_seconds

    # -- Inspection -------------------------------------------------------

    @property
    def registers(self) -> dict[int, dict[int, int]]:
        """Return the raw registers by address; reading them applies no rules."""

        self._refresh_binding_state()
        self._refresh_gateway_clock()
        for device in self._devices.values():
            self._settle(device)
        return {address: device.registers for address, device in self._devices.items()}

    @property
    def units(self) -> dict[int, str]:
        self._refresh_binding_state()
        return {
            address: device.profile
            for address, device in self._devices.items()
            if device.profile is not None
        }

    @property
    def intensive_status_encoding(self) -> IntensiveStatusEncoding:
        """Return how Modbus-committed intensive is reported in ``41100..41105``."""

        return self._intensive_status_encoding

    @intensive_status_encoding.setter
    def intensive_status_encoding(self, value: IntensiveStatusEncoding) -> None:
        if value not in _INTENSIVE_STATUS_ENCODINGS:
            raise ValueError(
                f"unknown intensive status encoding {value!r}; choose from '3/227' or '0/0'"
            )
        self._intensive_status_encoding = value

    @property
    def pair_outcome(self) -> MockPairOutcome:
        """Return the configured outcome for local Modbus pairing sessions."""

        return self._pair_outcome

    @pair_outcome.setter
    def pair_outcome(self, value: MockPairOutcome) -> None:
        if value not in MOCK_PAIR_OUTCOMES:
            raise ValueError(
                f"unknown pair outcome {value!r}; "
                f"choose from {', '.join(sorted(MOCK_PAIR_OUTCOMES))}"
            )
        self._pair_outcome = value

    @property
    def pair_profile(self) -> str:
        """Return the configured default profile for newly paired units."""

        return self._pair_profile

    @pair_profile.setter
    def pair_profile(self, value: str) -> None:
        self._pair_profile = validate_profile(value)

    def writes_for(self, address: int) -> list[tuple[int, int]]:
        """Return accepted ``(register, value)`` writes recorded for ``address``."""

        self.check_address(address)
        return [
            (register, value)
            for written_address, register, value in self.write_history
            if written_address == address
        ]

    def clear_write_history(self) -> None:
        """Clear the recorded FC06 write history."""

        self.write_history.clear()

    @property
    def warmup_remaining(self) -> float:
        return max(0.0, self._warmup_until - self._clock())

    def answers(self, address: int) -> bool:
        """Return whether a request to ``address`` gets any reply at all.

        A real gateway relays nothing for an address it has no unit for, so
        such requests time out instead of getting an exception response.
        """

        if not _is_int(address):
            return False
        if address == GATEWAY_ADDRESS:
            return True
        return address in self.paired and address not in self.silent

    def check_address(self, address: int) -> None:
        """Raise ``ValueError`` unless ``address`` is the gateway or a configured unit."""

        self._device(address)

    def refused(self, address: int) -> frozenset[int]:
        return frozenset(self._device(address).refused)

    def refused_tags(self, address: int) -> frozenset[int]:
        return frozenset(self._unit(address).refused_tags)

    def tag_value(self, address: int, tag_id: int) -> int:
        """Return the raw NVM value stored for ``tag_id`` on unit ``address``."""

        device = self._unit(address)
        if not _is_int(tag_id) or tag_id not in device.tags:
            raise ValueError(f"unit {address} has no tag {tag_id!r}")
        return device.tags[tag_id]

    def diagnostic_tag_value(self, address: int, tag_id: int) -> int:
        """Return the raw value stored for read-only diagnostic ``tag_id`` on unit ``address``."""

        device = self._unit(address)
        if not _is_int(tag_id) or tag_id not in device.diagnostic_tags:
            raise ValueError(f"unit {address} has no diagnostic tag {tag_id!r}")
        return device.diagnostic_tags[tag_id]

    def set_diagnostic_tag(self, address: int, tag_id: int, raw_value: int) -> None:
        """Configure the raw u32 value of a read-only diagnostic tag (e.g. Tag 33)."""

        device = self._unit(address)
        if not _is_int(tag_id) or tag_id not in device.diagnostic_tags:
            raise ValueError(f"unit {address} has no diagnostic tag {tag_id!r}")
        if not _is_int(raw_value) or not 0 <= raw_value <= 0xFFFFFFFF:
            raise ValueError(
                f"raw value for diagnostic tag {tag_id} must be between 0 and 0xFFFFFFFF"
            )
        device.diagnostic_tags[tag_id] = raw_value

    def schedule_points(self, address: int) -> list[ScheduleSwitchPoint]:
        """Return the unit's current compacted weekly schedule switchpoints."""

        device = self._unit(address)
        return [replace(entry.point, slot=index) for index, entry in enumerate(device.schedule)]

    def readable_set_registers(self, address: int) -> frozenset[int]:
        return frozenset(self._device(address).written)

    def describe(self) -> str:
        """Return a short multi-line summary of the simulated state."""

        self._refresh_binding_state()
        uptime = max(0, self._uptime_at_boot + int(self._clock() - self._boot))
        lines = [
            f"gateway: uptime {uptime} s, clock offset {self.clock_offset} s, "
            f"warm-up {self.warmup_remaining:.0f} s left, settle {self.settle_seconds * 1000:.0f} ms,"
            f" units listed {self.paired}",
        ]
        if refused := self._device(GATEWAY_ADDRESS).refused:
            lines.append(f"gateway refuses {_format_registers(refused)}")
        for address, device in sorted(self._devices.items()):
            if device.profile is None:
                continue
            self._settle(device)
            registers = device.registers
            state = "paired" if address in self.paired else "not paired"
            if address in self.silent:
                state += ", silent"
            details = [
                f"unit {address}: {device.profile} ({state})",
                (
                    f"status {registers.get(REGISTER_MODE_STATUS)}/"
                    f"{registers.get(REGISTER_SUPPLY_MODE_STATUS)}/"
                    f"{registers.get(REGISTER_EXTRACT_MODE_STATUS)}"
                ),
                (
                    f"airflow {registers.get(REGISTER_EXTRACT_AIR_FLOW)}/"
                    f"{registers.get(REGISTER_SUPPLY_AIR_FLOW)} m3/h"
                ),
            ]
            if device.pending is not None:
                details.append(f"settling for {max(0.0, device.pending[0] - self._clock()):.1f} s")
            if device.external_override is not None:
                details.append(
                    f"external override {device.external_override.override_mode}/"
                    f"{device.external_override.override_sub_mode}"
                )
            if device.written:
                details.append(f"readable set registers {_format_registers(device.written)}")
            if device.refused:
                details.append(f"refuses {_format_registers(device.refused)}")
            if device.refused_tags:
                details.append(f"refused tags {_format_registers(device.refused_tags)}")
            if device.schedule:
                details.append(f"schedule {len(device.schedule)} points")
            lines.append(", ".join(details))
        return "\n".join(lines)

    # -- Modbus requests --------------------------------------------------

    def read(self, address: int, register: int, count: int) -> list[int] | int:
        """Return the values of a holding-register read, or an exception code."""

        if (
            not _is_u16(register)
            or not _is_int(count)
            or not 1 <= count <= MAX_REGISTER_COUNT
            or register + count > 0x10000
        ):
            return ILLEGAL_DATA_VALUE
        self._refresh_binding_state()
        device = self._device(address)
        if device.profile is None:
            self._refresh_gateway_clock()
        self._settle(device)
        registers = range(register, register + count)
        if device.profile is None and any(_is_gateway_cloud_register(item) for item in registers):
            return ILLEGAL_DATA_ADDRESS
        if any(item in device.refused or not device.readable(item) for item in registers):
            return ILLEGAL_DATA_ADDRESS
        if device.profile is not None and (ack := self._unit_read_acknowledge(device, registers)):
            return ack
        return [device.registers.get(item, 0) for item in registers]

    def _unit_read_acknowledge(self, device: _Device, registers: range) -> int | None:
        if any(item in SET_REGISTERS and item not in device.written for item in registers):
            return ACKNOWLEDGE
        if not device.tag_value_ready and any(item in _TAG_VALUE_REGISTERS for item in registers):
            return ACKNOWLEDGE
        if not device.tag_write_status_ready and REGISTER_TAG_WRITE_STATUS in registers:
            return ACKNOWLEDGE
        if self.warmup_remaining > 0 and any(
            in_ranges(item, WARMUP_ACKNOWLEDGE_RANGES) for item in registers
        ):
            return ACKNOWLEDGE
        return None

    def write(self, address: int, register: int, value: int) -> int | None:
        """Apply a single-register write; return an exception code on refusal."""

        if not _is_u16(register) or not _is_u16(value):
            return ILLEGAL_DATA_VALUE
        self._refresh_binding_state()
        device = self._device(address)
        if device.profile is None:
            if (
                _is_gateway_cloud_register(register)
                or register in device.refused
                or not device.writable(register)
            ):
                return ILLEGAL_DATA_ADDRESS
            if error := self._validate_gateway_write(register, value):
                return error
            self._apply_gateway_write(device, register, value)
            self.writes += 1
            self.write_history.append((address, register, value))
            return None
        if register in device.refused or not device.writable(register):
            return ILLEGAL_DATA_ADDRESS
        self._settle(device)
        if error := self._apply_unit_write(device, register, value):
            return error
        self.writes += 1
        self.write_history.append((address, register, value))
        if register == REGISTER_APPLY and value == 0:
            self._commit(device)
        return None

    def write_many(self, address: int, start: int, values: Sequence[int]) -> None:
        """Atomically validate and apply an FC 0x10 multi-register write.

        Raises :class:`ModbusException` without mutating state if any register
        in ``start..start + len(values) - 1`` is rejected.
        """

        if (
            not _is_u16(start)
            or not 1 <= len(values) <= MAX_WRITE_REGISTER_COUNT
            or start + len(values) > 0x10000
            or any(not _is_u16(value) for value in values)
        ):
            raise ModbusException(ILLEGAL_DATA_VALUE)
        self._refresh_binding_state()
        device = self._device(address)
        pairs = tuple((start + offset, value) for offset, value in enumerate(values))
        if device.profile is None:
            for register, _value in pairs:
                if (
                    _is_gateway_cloud_register(register)
                    or register in device.refused
                    or register not in GATEWAY_MULTI_WRITABLE_REGISTERS
                ):
                    raise ModbusException(ILLEGAL_DATA_ADDRESS)
            for register, value in pairs:
                if error := self._validate_gateway_write(register, value):
                    raise ModbusException(error)
            for register, value in pairs:
                self._apply_gateway_write(device, register, value)
                self.writes += 1
                self.write_history.append((address, register, value))
            return

        for register, _value in pairs:
            if register in device.refused or not device.writable(register):
                raise ModbusException(ILLEGAL_DATA_ADDRESS)
        if error := self._validate_unit_write_batch(device, pairs):
            raise ModbusException(error)
        self._settle(device)
        for register, value in pairs:
            assert self._apply_unit_write(device, register, value) is None
            self.writes += 1
            self.write_history.append((address, register, value))
            if register == REGISTER_APPLY and value == 0:
                self._commit(device)

    @staticmethod
    def _validate_gateway_write(register: int, value: int) -> int | None:
        if register == REGISTER_GATEWAY_DST_TYPE:
            if value not in GATEWAY_ALLOWED_DST_TYPES:
                return ILLEGAL_DATA_VALUE
            return None
        if register == REGISTER_GATEWAY_TZ_OFFSET:
            signed = _decode_i16(value)
            if not GATEWAY_MIN_TZ_OFFSET <= signed <= GATEWAY_MAX_TZ_OFFSET:
                return ILLEGAL_DATA_VALUE
            return None
        if register == REGISTER_GATEWAY_RESET_COMMAND:
            if value != GATEWAY_SOFT_REBOOT_MAGIC:
                return ILLEGAL_DATA_VALUE
            return None
        if register == REGISTER_BINDING_COMMAND:
            if value != BINDING_COMMAND_ABORT and (value & 0xFF) not in (
                BINDING_MODE_BROADCAST,
                BINDING_MODE_P2P_SERIAL,
            ):
                return ILLEGAL_DATA_VALUE
            return None
        return None

    def _apply_gateway_write(self, device: _Device, register: int, value: int) -> None:
        if register == REGISTER_GATEWAY_RESET_COMMAND:
            self.reboot()
            return
        if register == REGISTER_CREATE_NODE:
            self._handle_create_node(device, value)
            return
        if register == REGISTER_REMOVE_NODE:
            self._handle_remove_node(value)
            return
        if register == REGISTER_BINDING_COMMAND:
            self._handle_binding_command(device, value)
            return
        device.registers[register] = value

    def _validate_unit_write_batch(
        self, device: _Device, pairs: tuple[tuple[int, int], ...]
    ) -> int | None:
        assert device.profile is not None
        staged_regs = dict(device.registers)
        staged_tag_id = device.tag_write_tag_id
        for register, value in pairs:
            if register == REGISTER_TAG_READ_SELECTOR:
                if value in device.refused_tags:
                    return ILLEGAL_DATA_ADDRESS
                if value in device.diagnostic_tags:
                    continue
                spec = DEVICE_SETTINGS_BY_TAG_ID.get(value)
                if spec is None or device.profile not in spec.profiles or value not in device.tags:
                    return ILLEGAL_DATA_ADDRESS
                continue
            if register == REGISTER_TAG_WRITE_ID:
                staged_tag_id = value
                staged_regs[register] = value
                continue
            if register == REGISTER_TAG_WRITE_VALUE_HIGH:
                spec = (
                    DEVICE_SETTINGS_BY_TAG_ID.get(staged_tag_id)
                    if staged_tag_id is not None
                    else None
                )
                if (
                    staged_tag_id is None
                    or spec is None
                    or device.profile not in spec.profiles
                    or staged_tag_id in device.refused_tags
                ):
                    return ILLEGAL_DATA_ADDRESS
                subindex = staged_regs.get(REGISTER_TAG_WRITE_SUBINDEX, 0)
                low = staged_regs.get(REGISTER_TAG_WRITE_VALUE_LOW, 0)
                raw = low | (value << 16)
                min_raw = round(spec.write_min * spec.scale)
                max_raw = round(spec.write_max * spec.scale)
                if subindex != 0 or not min_raw <= raw <= max_raw:
                    return ILLEGAL_DATA_VALUE
                staged_regs[register] = value
                continue
            if register == REGISTER_SCHEDULE_COMMAND:
                if value not in _SCHEDULE_COMMANDS:
                    return ILLEGAL_DATA_VALUE
                if value in (
                    SCHEDULE_COMMAND_READ,
                    SCHEDULE_COMMAND_EDIT,
                    SCHEDULE_COMMAND_DELETE,
                ):
                    slot = staged_regs.get(REGISTER_SCHEDULE_SLOT, 0)
                    if not 0 <= slot < SCHEDULE_MAX_SLOTS:
                        return ILLEGAL_DATA_VALUE
                staged_regs[register] = value
                continue
            staged_regs[register] = value
        return None

    def _apply_unit_write(self, device: _Device, register: int, value: int) -> int | None:
        if register == REGISTER_TAG_READ_SELECTOR:
            return self._handle_tag_read_select(device, value)
        if register == REGISTER_TAG_WRITE_VALUE_HIGH:
            return self._handle_tag_write_commit(device, value)
        if register == REGISTER_SCHEDULE_COMMAND:
            return self._handle_schedule_command(device, value)
        device.registers[register] = value
        if register == REGISTER_TAG_WRITE_ID:
            device.tag_write_tag_id = value
            device.tag_write_status_ready = False
        if register in SET_REGISTERS:
            device.written.add(register)
        if register in _BASE_MODE_SET_REGISTERS:
            device.base_staged_since_commit = True
        return None

    # -- Runtime changes --------------------------------------------------

    def pair(self, address: int, profile: str) -> None:
        """Add a unit, or pair it again, and list it in the gateway."""

        validate_unit_address(address)
        validate_profile(profile)
        device = self._devices.get(address)
        if device is None or device.profile != profile:
            self._devices[address] = self._new_unit(address, profile)
        if address not in self.paired:
            self.paired.append(address)
        self._sync_node_list()

    def unpair(self, address: int) -> None:
        self._unit(address)
        if address in self.paired:
            self.paired.remove(address)
        self._sync_node_list()

    def set_silent(self, address: int, silent: bool) -> None:
        self._unit(address)
        if silent:
            self.silent.add(address)
        else:
            self.silent.discard(address)

    def set_register(self, address: int, register: int, value: int) -> None:
        if not _is_u16(register) or not _is_u16(value):
            raise ValueError("registers and values must be between 0 and 65535")
        if address == GATEWAY_ADDRESS and _is_gateway_cloud_register(register):
            raise ValueError("gateway cloud credential registers 41030..41098 are blocked")
        device = self._device(address)
        self._settle(device)
        self._store_override(device, register, value)

    def peek(self, address: int, register: int, count: int = 1) -> list[int]:
        if not _is_u16(register) or not _is_int(count) or count < 1 or register + count > 0x10000:
            raise ValueError(
                "register and count must address at least one register within 0..65535"
            )
        self._refresh_binding_state()
        device = self._device(address)
        if device.profile is None:
            self._refresh_gateway_clock()
        self._settle(device)
        return [device.registers.get(item, 0) for item in range(register, register + count)]

    def refuse(self, address: int, registers: RegisterRange, refused: bool = True) -> None:
        first, last = registers
        if not _is_u16(first) or not _is_u16(last) or first > last:
            raise ValueError(
                f"register range must be within 0..65535 with first <= last, got {registers!r}"
            )
        device = self._device(address)
        if refused:
            device.refused.update(range(first, last + 1))
        else:
            device.refused.difference_update(range(first, last + 1))

    def refuse_tags(self, address: int, tag_ids: Iterable[int], refused: bool = True) -> None:
        """Mark or unmark device-setting tags as unsupported (0x02) on one unit."""

        device = self._unit(address)
        validated: list[int] = []
        for tag_id in tag_ids:
            if not _is_u16(tag_id):
                raise ValueError(f"tag IDs must be between 0 and 65535, got {tag_id!r}")
            validated.append(tag_id)
        if refused:
            device.refused_tags.update(validated)
        else:
            device.refused_tags.difference_update(validated)

    def set_tag(self, address: int, tag_id: int, raw_value: int) -> None:
        """Directly set one profile-supported raw NVM tag value on unit ``address``."""

        device = self._unit(address)
        assert device.profile is not None
        spec = DEVICE_SETTINGS_BY_TAG_ID.get(tag_id) if _is_int(tag_id) else None
        if spec is None or device.profile not in spec.profiles:
            raise ValueError(f"tag {tag_id!r} is not supported on profile {device.profile!r}")
        min_raw = round(spec.write_min * spec.scale)
        max_raw = round(spec.write_max * spec.scale)
        if not _is_int(raw_value) or not min_raw <= raw_value <= max_raw:
            raise ValueError(f"raw value for tag {tag_id} must be between {min_raw} and {max_raw}")
        self._settle(device)
        device.tags[tag_id] = raw_value
        self._refresh_active_tag_airflow(device, tag_id)

    def set_schedule(self, address: int, points: Sequence[ScheduleSwitchPoint]) -> None:
        """Replace unit ``address``'s weekly schedule with validated, sorted switchpoints."""

        device = self._unit(address)
        assert device.profile is not None
        if not points:
            device.schedule.clear()
            return
        normalized = [replace(point, slot=0) for point in points]
        try:
            validate_schedule_batch_addition((), normalized, profile=device.profile)
            entries: list[_ScheduleEntry] = []
            for point in normalized:
                _slot, day_of_week, hour, minute, mode_reg, value_1, value_2 = (
                    encode_schedule_registers(point, profile=device.profile)
                )
                entries.append(
                    _ScheduleEntry(
                        day_of_week=day_of_week,
                        hour=hour,
                        minute=minute,
                        mode_reg=mode_reg,
                        value_1=value_1,
                        value_2=value_2,
                        point=point,
                    )
                )
        except MeltemModbusError as err:
            raise ValueError(str(err)) from err
        entries.sort(key=lambda item: item.sort_key)
        device.schedule = entries

    def set_flag(self, address: int, flag: str, active: bool) -> None:
        register = STATUS_FLAGS.get(flag)
        if register is None:
            raise ValueError(f"unknown flag {flag!r}; choose from {', '.join(STATUS_FLAGS)}")
        self._unit(address).registers[register] = int(active)

    def app_change(self, address: int, supply: str, extract: str | None = None) -> None:
        """Change the unit as the Meltem app would, without any Modbus write."""

        device = self._unit(address)
        assert device.profile is not None
        max_airflow = profile_max_airflow(device.profile)
        is_intensive = False
        if supply in _APP_NAMED_MODES:
            if extract is not None:
                raise ValueError(f"extract airflow cannot be combined with {supply!r}")
            if supply == "off":
                updates = _status(MODE_OFF, 0, 0, 0, 0)
            elif supply == "intensive":
                # An override started in the app showed 0/0/0 with 41103..41105 =
                # 3/227/0 and set-side 41120..41121 = 0/0, 41123..41124 = 3/227
                # (MELTEM.md, 2026-11-03 and 2026-12-29 live captures).
                is_intensive = True
                airflow = _airflow(PRESET_MODE_CODE_INTENSIVE, max_airflow, tags=device.tags)
                device.registers.update(
                    {
                        REGISTER_MODE: 0,
                        REGISTER_CURRENT_LEVEL: 0,
                        REGISTER_PRESET_MODE: MODE_MANUAL,
                        REGISTER_PRESET_VALUE: PRESET_MODE_CODE_INTENSIVE,
                    }
                )
                device.written.update(
                    (
                        REGISTER_MODE,
                        REGISTER_CURRENT_LEVEL,
                        REGISTER_PRESET_MODE,
                        REGISTER_PRESET_VALUE,
                    )
                )
                updates = _status(
                    0,
                    0,
                    0,
                    airflow,
                    airflow,
                    override=(MODE_MANUAL, PRESET_MODE_CODE_INTENSIVE, 0),
                )
            elif supply == "interval":
                flow = _tag_airflow(device, _TAG_ID_INTERVAL_AIRFLOW, 30, max_airflow)
                updates = _status(MODE_MANUAL, PRESET_MODE_CODE_INTERVAL, 0, flow, flow)
            elif supply == "temperature_program":
                flow = _temperature_program_airflow(device, max_airflow)
                updates = _status(
                    MODE_SENSOR_CONTROL, MODE_TEMPERATURE_PROGRAM_VALUE, 0, flow, flow
                )
            elif supply == "night_ventilation":
                supply_flow = _tag_airflow(device, _TAG_ID_NIGHT_SUPPLY_AIRFLOW, 10, max_airflow)
                extract_flow = _tag_airflow(device, _TAG_ID_NIGHT_EXTRACT_AIRFLOW, 10, max_airflow)
                updates = _status(MODE_MANUAL, PRESET_MODE_CODE_NIGHT, 0, extract_flow, supply_flow)
            else:
                code = QUICK_MODE_CODES[supply]
                airflow = _airflow(code, max_airflow, tags=device.tags)
                updates = _status(MODE_MANUAL, code, code, airflow, airflow)
        else:
            supply_airflow = self._parse_airflow(supply, max_airflow)
            extract_airflow = (
                supply_airflow if extract is None else self._parse_airflow(extract, max_airflow)
            )
            supply_raw = round(supply_airflow * 200 / max_airflow)
            extract_raw = round(extract_airflow * 200 / max_airflow)
            mode = MODE_MANUAL if supply_raw == extract_raw else MODE_UNBALANCED
            updates = _status(mode, supply_raw, extract_raw, extract_airflow, supply_airflow)
        device.pending = None
        if device.external_override is not None:
            return
        if is_intensive:
            self._capture_pre_override_airflow(device)
        else:
            device.pre_override_airflow = None
        device.registers.update(updates)

    def set_scheduler_state(self, address: int, state: int) -> None:
        """Set the weekly time-program scheduler state register ``41106``."""

        if not _is_u16(state):
            raise ValueError("scheduler state must be between 0 and 65535")
        self._unit(address).registers[REGISTER_SCHEDULER_STATE] = state

    def set_rf_status(
        self,
        address: int,
        *,
        last_seen_age: int | None = None,
        comm_lost: bool | None = None,
    ) -> None:
        """Set the bridge-local RF last-seen age ``40100`` and loss flag ``40101``."""

        device = self._unit(address)
        if last_seen_age is not None:
            if not _is_u16(last_seen_age):
                raise ValueError("last_seen_age must be between 0 and 65535")
            device.registers[REGISTER_RF_LAST_SEEN_AGE] = last_seen_age
        if comm_lost is not None:
            if not isinstance(comm_lost, bool):
                raise ValueError("comm_lost must be a boolean")
            device.registers[REGISTER_RF_COMM_STATUS] = int(comm_lost)

    def expire_intensive(self, address: int) -> None:
        """Emulate an intensive override timing out while 41123/41124 stay latched (HW-1).

        Leaves ``41123/41124`` untouched, clears ``41103..41105`` to ``0/0/0``,
        and restores ``41100..41102`` and ``41020..41021`` from the base mode in
        ``41120..41122``.
        """

        device = self._unit(address)
        device.pending = None
        if device.external_override is not None:
            return
        updates = self._base_mode_updates(device)
        self._restore_pre_override_airflow(device, updates)
        device.registers.update(updates)

    def set_external_override(
        self,
        address: int,
        active: bool,
        *,
        override_mode: int = 0,
        override_sub_mode: int = 0,
        airflow: int | None = None,
    ) -> None:
        """Force or release a non-Modbus temporary override on one unit (HW-13)."""

        device = self._unit(address)
        assert device.profile is not None
        if not isinstance(active, bool):
            raise ValueError("active must be a boolean")
        if not active:
            device.pending = None
            device.external_override = None
            updates = self._mode_updates(device)
            if not self._intensive_latched(device):
                self._restore_pre_override_airflow(device, updates)
            device.registers.update(updates)
            return
        if not _is_u16(override_mode) or not _is_u16(override_sub_mode):
            raise ValueError("override mode and sub-mode must be between 0 and 65535")
        max_airflow = profile_max_airflow(device.profile)
        if airflow is None:
            effective_airflow = min(
                device.registers.get(REGISTER_EXTERNAL_INPUT_LEVEL, 0), max_airflow
            )
        else:
            if not _is_int(airflow) or not 0 <= airflow <= max_airflow:
                raise ValueError(f"the airflow must be between 0 and {max_airflow} m3/h")
            effective_airflow = airflow
        self._settle(device, force=True)
        self._capture_pre_override_airflow(device)
        device.external_override = _ExternalOverride(
            override_mode=override_mode,
            override_sub_mode=override_sub_mode,
            airflow=effective_airflow,
        )
        device.registers.update(_external_override_updates(device.external_override))

    def reboot(self, warmup_seconds: float | None = None) -> None:
        """Restart the gateway: uptime restarts, warm-up begins, set registers lock."""

        if warmup_seconds is not None:
            self.warmup_seconds = _validate_seconds(
                warmup_seconds, "the warm-up must be non-negative"
            )
        self._boot = self._clock()
        self._uptime_at_boot = 0
        self._warmup_until = self._boot + self.warmup_seconds
        self._pending_binding = None
        self._binding_status = BINDING_STATUS_NOT_AVAILABLE
        gateway_regs = self._devices[GATEWAY_ADDRESS].registers
        for reg in (
            REGISTER_BINDING_PRODUCT_ID,
            REGISTER_BINDING_PRODUCT_ID + 1,
            REGISTER_BINDING_PRODUCT_SERIAL,
            REGISTER_BINDING_PRODUCT_SERIAL + 1,
        ):
            gateway_regs[reg] = 0
        gateway_regs[REGISTER_ACTUAL_BINDING_STATUS] = BINDING_STATUS_NOT_AVAILABLE
        for device in self._devices.values():
            self._settle(device, force=True)
            device.written.clear()
            device.tag_value_ready = False
            device.tag_write_status_ready = False
            device.tag_write_tag_id = None
            device.base_staged_since_commit = False

    def start_warmup(self, seconds: float) -> None:
        _validate_seconds(seconds, "the warm-up must be non-negative")
        self._warmup_until = self._clock() + seconds

    # -- Register maps ----------------------------------------------------

    def apply_register_map(self, data: Mapping[str, object]) -> None:
        """Apply a register map or a ``capture_setting_family`` capture.

        Values override the generated registers and become readable even
        outside the modeled islands; ``null`` marks a register as refused.
        """

        if "metadata" in data and "values" in data:
            metadata = data["metadata"]
            address = metadata.get("slave") if isinstance(metadata, Mapping) else None
            if not _is_int(address) or address not in self.units:
                raise RegisterMapError(
                    f"the capture is for unit {address!r}; add that unit with --units first"
                )
            self._apply_values(address, data["values"])
            return
        fmt = data.get("format")
        if not _is_int(fmt) or fmt != REGISTER_MAP_FORMAT:
            raise RegisterMapError(
                f"unknown register map format {fmt!r}; "
                f"expected {REGISTER_MAP_FORMAT} or a capture_setting_family capture"
            )
        gateway = data.get("gateway", {})
        if not isinstance(gateway, Mapping):
            raise RegisterMapError("'gateway' must be an object")
        self._apply_values(GATEWAY_ADDRESS, gateway.get("registers", {}))
        units = data.get("units", {})
        if not isinstance(units, Mapping):
            raise RegisterMapError("'units' must be an object")
        for key, unit in units.items():
            self._apply_unit_map(key, unit)

    def to_register_map(self) -> dict[str, object]:
        """Return the current registers in the format ``apply_register_map`` reads."""

        def values(device: _Device) -> dict[str, int | None]:
            self._settle(device)
            result: dict[str, int | None] = {
                str(register): value
                for register, value in sorted(device.registers.items())
                if device.readable(register)
            }
            result.update({str(register): None for register in sorted(device.refused)})
            return result

        self._refresh_binding_state()
        self._refresh_gateway_clock()
        return {
            "format": REGISTER_MAP_FORMAT,
            "gateway": {"registers": values(self._devices[GATEWAY_ADDRESS])},
            "units": {
                str(address): {
                    "profile": profile,
                    "paired": address in self.paired,
                    "registers": values(self._devices[address]),
                }
                for address, profile in sorted(self.units.items())
            },
        }

    # -- Internals --------------------------------------------------------

    def _new_unit(
        self,
        address: int,
        profile: str,
        *,
        app_setup_code: int | None = None,
        software_version: int = 2326,
    ) -> _Device:
        validated = validate_profile(profile)
        setup_code = (0xA000 + address) if app_setup_code is None else app_setup_code
        return _Device(
            validated,
            unit_registers(validated, setup_code, software_version=software_version),
            UNIT_READABLE_RANGES,
            tags=unit_default_tags(validated),
            diagnostic_tags=unit_default_diagnostic_tags(validated),
        )

    def _new_unbound_unit(self, product_id: int) -> _Device:
        """Create an unbound virtual ghost node created by ``CREATE_NODE`` (43005)."""

        profile = "s_plain" if product_id == PRODUCT_ID_M_WRG else "ii_plain"
        registers = unit_registers(profile, 0)
        registers.update(word_swapped_u32(REGISTER_APP_SETUP_CODE, 0))
        registers.update(word_swapped_u32(REGISTER_PRODUCT_ID, product_id))
        registers.update(word_swapped_u32(REGISTER_RECEIVED_PRODUCT_ID, 0))
        registers[REGISTER_SOFTWARE_VERSION] = 0
        registers[REGISTER_BOUND_STATUS] = 0
        return _Device(
            profile,
            registers,
            UNIT_READABLE_RANGES,
            tags=unit_default_tags(profile),
            diagnostic_tags=unit_default_diagnostic_tags(profile),
        )

    @staticmethod
    def _read_u32_le(registers: Mapping[int, int], address: int) -> int:
        return (registers.get(address, 0) & 0xFFFF) | (
            (registers.get(address + 1, 0) & 0xFFFF) << 16
        )

    def _handle_create_node(self, gateway: _Device, slave: int) -> None:
        self._pending_binding = None
        if not MIN_UNIT_ADDRESS <= slave <= MAX_UNIT_ADDRESS:
            self._binding_status = BINDING_STATUS_INVALID_MODBUS_ADDRESS
            gateway.registers[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status
            return
        if len(self.paired) >= MAX_PAIRED_NODES:
            self._binding_status = BINDING_STATUS_NODE_LIST_FULL
            gateway.registers[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status
            return
        if slave in self.paired:
            self._binding_status = BINDING_STATUS_INVALID_MODBUS_ADDRESS
            gateway.registers[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status
            return
        product_id = self._read_u32_le(gateway.registers, REGISTER_BINDING_PRODUCT_ID)
        if product_id not in BINDING_ALLOWED_PRODUCT_IDS:
            self._binding_status = BINDING_STATUS_UNKNOWN_PRODUCT_TYPE
            gateway.registers[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status
            return
        self._devices[slave] = self._new_unbound_unit(product_id)
        self.silent.discard(slave)
        self.paired.append(slave)
        self._sync_node_list()
        self._binding_status = BINDING_STATUS_NODE_CREATED
        gateway.registers[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status

    def _handle_remove_node(self, slave: int) -> None:
        if self._pending_binding is not None and self._pending_binding.slave == slave:
            self._pending_binding = None
            self._binding_status = BINDING_STATUS_NOT_AVAILABLE
            self._devices[GATEWAY_ADDRESS].registers[REGISTER_ACTUAL_BINDING_STATUS] = (
                self._binding_status
            )
        if slave in self.paired:
            self.paired.remove(slave)
            self._devices.pop(slave, None)
            self.silent.discard(slave)
            self._sync_node_list()

    def _handle_binding_command(self, gateway: _Device, command: int) -> None:
        if command == BINDING_COMMAND_ABORT:
            self._pending_binding = None
            self._binding_status = BINDING_STATUS_NOT_AVAILABLE
            gateway.registers[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status
            return
        mode = command & 0xFF
        slave = (command >> 8) & 0xFF
        if slave not in self.paired:
            self._pending_binding = None
            self._binding_status = BINDING_STATUS_INVALID_MODBUS_ADDRESS
            gateway.registers[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status
            return
        serial = self._read_u32_le(gateway.registers, REGISTER_BINDING_PRODUCT_SERIAL)
        if mode == BINDING_MODE_P2P_SERIAL and (serial == 0 or serial > 0xFFFFFF):
            self._pending_binding = None
            self._binding_status = BINDING_STATUS_INVALID_SERIAL
            gateway.registers[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status
            return
        product_id = self._read_u32_le(gateway.registers, REGISTER_BINDING_PRODUCT_ID)
        if product_id not in BINDING_ALLOWED_PRODUCT_IDS:
            existing = self._devices.get(slave)
            if existing is not None:
                product_id = self._read_u32_le(existing.registers, REGISTER_PRODUCT_ID)
        self._binding_status = BINDING_STATUS_IN_PROGRESS
        gateway.registers[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status
        self._pending_binding = _PendingBinding(
            slave=slave,
            mode=mode,
            product_id=product_id,
            serial=serial,
            started_at=self._clock(),
        )

    def _refresh_binding_state(self) -> None:
        gateway_regs = self._devices[GATEWAY_ADDRESS].registers
        pending = self._pending_binding
        if pending is None:
            gateway_regs[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status
            return
        if self._clock() - pending.started_at < self.pair_delay:
            gateway_regs[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status
            return
        self._pending_binding = None
        if self._pair_outcome == "no_answer":
            self._binding_status = BINDING_STATUS_NO_ANSWER
            gateway_regs[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status
            return
        rf_address = (
            pending.serial if pending.mode == BINDING_MODE_P2P_SERIAL else (0xB000 + pending.slave)
        )
        if self._pair_outcome == "series_mismatch_s" and pending.product_id == PRODUCT_ID_M_WRG_II:
            profile = self._pair_profile if self._pair_profile.startswith("s_") else "s_plain"
            device = self._new_unit(pending.slave, profile, app_setup_code=rf_address)
            device.registers.update(word_swapped_u32(REGISTER_PRODUCT_ID, pending.product_id))
            device.registers.update(
                word_swapped_u32(REGISTER_RECEIVED_PRODUCT_ID, PRODUCT_ID_M_WRG)
            )
            device.registers[REGISTER_BOUND_STATUS] = UNIT_BOUND_STATUS_NEW_BOUND
            self._devices[pending.slave] = device
            self._binding_status = BINDING_STATUS_COMPLETED
            gateway_regs[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status
            return
        if pending.product_id == PRODUCT_ID_M_WRG:
            profile = self._pair_profile if self._pair_profile.startswith("s_") else "s_plain"
        else:
            profile = self._pair_profile if self._pair_profile.startswith("ii_") else "ii_plain"
        device = self._new_unit(pending.slave, profile, app_setup_code=rf_address)
        device.registers[REGISTER_BOUND_STATUS] = UNIT_BOUND_STATUS_NEW_BOUND
        self._devices[pending.slave] = device
        self._binding_status = BINDING_STATUS_COMPLETED
        gateway_regs[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status

    def _device(self, address: int) -> _Device:
        device = self._devices.get(address) if _is_int(address) else None
        if device is None:
            raise ValueError(f"no unit {address} is configured")
        return device

    def _unit(self, address: int) -> _Device:
        device = self._device(address)
        if device.profile is None:
            raise ValueError("this needs a unit address, not the gateway")
        return device

    @staticmethod
    def _store_override(device: _Device, register: int, value: int) -> None:
        device.refused.discard(register)
        device.registers[register] = value
        if not device.readable(register):
            device.readable_extra.add(register)

    def _apply_unit_map(self, key: object, unit: object) -> None:
        if not isinstance(unit, Mapping):
            raise RegisterMapError(f"unit {key} must be an object")
        raw_address = _parse_ascii_uint(key) if isinstance(key, str) else None
        if raw_address is None:
            raise RegisterMapError(f"unit {key!r}: invalid unit address")
        try:
            address = validate_unit_address(raw_address)
        except ValueError as err:
            raise RegisterMapError(f"unit {key}: {err}") from err
        profile = unit.get("profile", self.units.get(address))
        if not isinstance(profile, str):
            raise RegisterMapError(f"unit {key} needs a profile")
        paired = unit.get("paired", True)
        if not isinstance(paired, bool):
            raise RegisterMapError(f"unit {key}: 'paired' must be a boolean")
        try:
            self.pair(address, profile)
        except ValueError as err:
            raise RegisterMapError(f"unit {key}: {err}") from err
        if not paired:
            self.unpair(address)
        self._apply_values(address, unit.get("registers", {}))

    def _sync_node_list(self) -> None:
        registers = self._devices[GATEWAY_ADDRESS].registers
        registers[REGISTER_GATEWAY_NUMBER_OF_NODES] = len(self.paired)
        for index in range(16):
            registers[REGISTER_GATEWAY_NODE_ADDRESS_1 + index] = (
                self.paired[index] if index < len(self.paired) else 0
            )

    def _refresh_gateway_clock(self) -> None:
        registers = self._devices[GATEWAY_ADDRESS].registers
        uptime = max(0, self._uptime_at_boot + int(self._clock() - self._boot))
        registers.update(word_swapped_u32(REGISTER_GATEWAY_UPTIME, uptime))
        utc = 0 if self.no_ntp else (int(self._wall_clock()) + self.clock_offset) & 0xFFFFFFFF
        registers.update(word_swapped_u32(REGISTER_GATEWAY_UTC_CLOCK, utc))
        dst_type = registers.get(REGISTER_GATEWAY_DST_TYPE, GATEWAY_DEFAULT_DST_TYPE)
        tz_offset = _decode_i16(
            registers.get(REGISTER_GATEWAY_TZ_OFFSET, _encode_i16(GATEWAY_DEFAULT_TZ_OFFSET))
        )
        local = (utc + 60 * tz_offset + dst_delta_seconds(dst_type, utc)) & 0xFFFFFFFF
        registers.update(word_swapped_u32(REGISTER_GATEWAY_LOCAL_CLOCK, local))
        registers[REGISTER_ACTUAL_BINDING_STATUS] = self._binding_status

    def _handle_tag_read_select(self, device: _Device, tag_id: int) -> int | None:
        assert device.profile is not None
        if tag_id in device.refused_tags:
            return ILLEGAL_DATA_ADDRESS
        if tag_id in device.diagnostic_tags:
            raw = device.diagnostic_tags[tag_id]
            device.registers[REGISTER_TAG_READ_SELECTOR] = tag_id
            device.registers[REGISTER_TAG_VALUE_LOW] = raw & 0xFFFF
            device.registers[REGISTER_TAG_VALUE_HIGH] = (raw >> 16) & 0xFFFF
            device.tag_value_ready = True
            return None
        spec = DEVICE_SETTINGS_BY_TAG_ID.get(tag_id)
        if spec is None or device.profile not in spec.profiles or tag_id not in device.tags:
            return ILLEGAL_DATA_ADDRESS
        raw = device.tags[tag_id]
        device.registers[REGISTER_TAG_READ_SELECTOR] = tag_id
        device.registers[REGISTER_TAG_VALUE_LOW] = raw & 0xFFFF
        device.registers[REGISTER_TAG_VALUE_HIGH] = (raw >> 16) & 0xFFFF
        device.tag_value_ready = True
        return None

    def _handle_tag_write_commit(self, device: _Device, value_high: int) -> int | None:
        assert device.profile is not None
        tag_id = device.tag_write_tag_id
        spec = DEVICE_SETTINGS_BY_TAG_ID.get(tag_id) if tag_id is not None else None
        if (
            tag_id is None
            or spec is None
            or device.profile not in spec.profiles
            or tag_id in device.refused_tags
        ):
            return ILLEGAL_DATA_ADDRESS
        subindex = device.registers.get(REGISTER_TAG_WRITE_SUBINDEX, 0)
        low = device.registers.get(REGISTER_TAG_WRITE_VALUE_LOW, 0)
        raw = low | (value_high << 16)
        min_raw = round(spec.write_min * spec.scale)
        max_raw = round(spec.write_max * spec.scale)
        if subindex != 0 or not min_raw <= raw <= max_raw:
            return ILLEGAL_DATA_VALUE
        device.registers[REGISTER_TAG_WRITE_VALUE_HIGH] = value_high
        device.tags[tag_id] = raw
        device.registers[REGISTER_TAG_WRITE_STATUS] = TAG_WRITE_STATUS_SUCCESS
        device.tag_write_status_ready = True
        self._refresh_active_tag_airflow(device, tag_id)
        return None

    def _refresh_active_tag_airflow(self, device: _Device, tag_id: int) -> None:
        if device.external_override is not None:
            return
        pending_regs = device.pending[1] if device.pending is not None else {}
        mode_status = pending_regs.get(
            REGISTER_MODE_STATUS, device.registers.get(REGISTER_MODE_STATUS, 0)
        )
        supply_status = pending_regs.get(
            REGISTER_SUPPLY_MODE_STATUS, device.registers.get(REGISTER_SUPPLY_MODE_STATUS, 0)
        )
        override_mode = pending_regs.get(
            REGISTER_OVERRIDE_MODE_STATUS, device.registers.get(REGISTER_OVERRIDE_MODE_STATUS, 0)
        )
        override_supply = pending_regs.get(
            REGISTER_OVERRIDE_SUPPLY_MODE_STATUS,
            device.registers.get(REGISTER_OVERRIDE_SUPPLY_MODE_STATUS, 0),
        )
        flows = _active_mode_airflow(
            device, mode_status, supply_status, override_mode, override_supply, tag_id
        )
        if flows is None:
            return
        flow_updates = {
            REGISTER_EXTRACT_AIR_FLOW: flows[0],
            REGISTER_SUPPLY_AIR_FLOW: flows[1],
        }
        if self.settle_seconds:
            merged = {**pending_regs, **flow_updates}
            device.pending = (self._clock() + self.settle_seconds, merged)
        else:
            device.registers.update(flow_updates)

    def _handle_schedule_command(self, device: _Device, command: int) -> int | None:
        assert device.profile is not None
        if command not in _SCHEDULE_COMMANDS:
            return ILLEGAL_DATA_VALUE
        if command == SCHEDULE_COMMAND_DELETE_ALL:
            device.schedule.clear()
            device.pre_schedule_status = None
            device.registers[REGISTER_SCHEDULER_STATE] = 0
            _set_schedule_status(device, command, SCHEDULE_RESULT_OK)
            return None
        if command == SCHEDULE_COMMAND_ADD:
            return self._schedule_add(device)
        slot = device.registers.get(REGISTER_SCHEDULE_SLOT, 0)
        if not 0 <= slot < SCHEDULE_MAX_SLOTS:
            return ILLEGAL_DATA_VALUE
        if command == SCHEDULE_COMMAND_READ:
            self._schedule_read(device, slot)
        elif command == SCHEDULE_COMMAND_EDIT:
            self._schedule_edit(device, slot)
        else:
            self._schedule_delete(device, slot)
        return None

    @staticmethod
    def _schedule_read(device: _Device, slot: int) -> None:
        if slot >= len(device.schedule):
            _set_schedule_status(device, SCHEDULE_COMMAND_READ, SCHEDULE_RESULT_EMPTY)
            _set_schedule_slot_registers(device, (slot, 0, 0, 0, 0, 0, 0))
            return
        _set_schedule_status(device, SCHEDULE_COMMAND_READ, SCHEDULE_RESULT_OK)
        _set_schedule_slot_registers(device, device.schedule[slot].payload(slot))

    @staticmethod
    def _schedule_fields(device: _Device) -> tuple[int, int, int, int, int, int]:
        registers = device.registers
        return (
            registers.get(REGISTER_SCHEDULE_WEEKDAY, 0),
            registers.get(REGISTER_SCHEDULE_HOUR, 0),
            registers.get(REGISTER_SCHEDULE_MINUTE, 0),
            registers.get(REGISTER_SCHEDULE_MODE, 0),
            registers.get(REGISTER_SCHEDULE_VALUE_1, 0),
            registers.get(REGISTER_SCHEDULE_VALUE_2, 0),
        )

    def _schedule_add(self, device: _Device) -> int | None:
        assert device.profile is not None
        entry = _parse_schedule_entry(device.profile, 0, self._schedule_fields(device))
        if (
            entry is None
            or len(device.schedule) >= SCHEDULE_MAX_SLOTS
            or any(existing.sort_key == entry.sort_key for existing in device.schedule)
            or sum(1 for existing in device.schedule if existing.day_of_week == entry.day_of_week)
            >= SCHEDULE_MAX_PER_DAY
        ):
            _set_schedule_status(device, SCHEDULE_COMMAND_ADD, SCHEDULE_RESULT_EMPTY)
            return None
        device.schedule.append(entry)
        device.schedule.sort(key=lambda item: item.sort_key)
        _set_schedule_status(device, SCHEDULE_COMMAND_ADD, SCHEDULE_RESULT_OK)
        return None

    def _schedule_edit(self, device: _Device, slot: int) -> None:
        assert device.profile is not None
        if slot >= len(device.schedule):
            _set_schedule_status(device, SCHEDULE_COMMAND_EDIT, SCHEDULE_RESULT_EMPTY)
            return
        entry = _parse_schedule_entry(device.profile, slot, self._schedule_fields(device))
        others = [existing for index, existing in enumerate(device.schedule) if index != slot]
        if (
            entry is None
            or any(existing.sort_key == entry.sort_key for existing in others)
            or sum(1 for existing in others if existing.day_of_week == entry.day_of_week)
            >= SCHEDULE_MAX_PER_DAY
        ):
            _set_schedule_status(device, SCHEDULE_COMMAND_EDIT, SCHEDULE_RESULT_EMPTY)
            return
        device.schedule[slot] = entry
        _set_schedule_status(device, SCHEDULE_COMMAND_EDIT, SCHEDULE_RESULT_OK)

    @staticmethod
    def _schedule_delete(device: _Device, slot: int) -> None:
        if slot >= len(device.schedule):
            _set_schedule_status(device, SCHEDULE_COMMAND_DELETE, SCHEDULE_RESULT_EMPTY)
            return
        del device.schedule[slot]
        if not device.schedule:
            device.pre_schedule_status = None
            device.registers[REGISTER_SCHEDULER_STATE] = 0
        _set_schedule_status(device, SCHEDULE_COMMAND_DELETE, SCHEDULE_RESULT_OK)

    def _active_schedule_entry(self, device: _Device) -> _ScheduleEntry | None:
        if not device.schedule:
            return None
        utc = int(self._wall_clock()) + self.clock_offset
        now = datetime.fromtimestamp(utc, tz=UTC)
        now_key = (now.weekday(), now.hour, now.minute)
        elapsed = [entry for entry in device.schedule if entry.sort_key <= now_key]
        return elapsed[-1] if elapsed else device.schedule[-1]

    @staticmethod
    def _schedule_entry_updates(device: _Device, entry: _ScheduleEntry) -> dict[int, int]:
        assert device.profile is not None
        max_airflow = profile_max_airflow(device.profile)
        mode_reg, value_1, value_2 = entry.mode_reg, entry.value_1, entry.value_2
        if mode_reg == MODE_OFF:
            return _status(MODE_OFF, 0, 0, 0, 0)
        if mode_reg == MODE_SENSOR_CONTROL:
            status = value_1 | SENSOR_STATUS_BIT
            return _status(MODE_SENSOR_CONTROL, status, status, None, None)
        if mode_reg == MODE_UNBALANCED:
            return _status(
                MODE_UNBALANCED,
                value_1,
                value_2,
                _airflow(value_2, max_airflow, quick_modes=False),
                _airflow(value_1, max_airflow, quick_modes=False),
            )
        if value_1 in _PRESET_CODE_TO_TAG_ID:
            flow = _airflow(value_1, max_airflow, tags=device.tags)
        else:
            flow = _airflow(value_1, max_airflow, quick_modes=False)
        return _status(MODE_MANUAL, value_1, 0, flow, flow)

    @staticmethod
    def _capture_status_snapshot(device: _Device) -> dict[int, int]:
        pending_regs = device.pending[1] if device.pending is not None else {}
        return {
            register: pending_regs.get(register, device.registers.get(register, 0))
            for register in _STATUS_SNAPSHOT_REGISTERS
        }

    def _scheduler_commit_updates(
        self, device: _Device, *, scheduler_cmd: int, base_staged: bool
    ) -> dict[int, int] | None:
        if scheduler_cmd == SCHEDULER_COMMAND_ENABLE:
            if device.pre_schedule_status is None:
                device.pre_schedule_status = self._capture_status_snapshot(device)
            entry = self._active_schedule_entry(device)
            updates = (
                self._schedule_entry_updates(device, entry)
                if entry is not None
                else self._capture_status_snapshot(device)
            )
            updates[REGISTER_SCHEDULER_STATE] = _SCHEDULER_STATE_ACTIVE
            return updates
        if scheduler_cmd == SCHEDULER_COMMAND_DISABLE:
            if base_staged:
                updates = self._base_mode_updates(device)
            elif device.pre_schedule_status is not None:
                updates = dict(device.pre_schedule_status)
            else:
                updates = {}
            device.pre_schedule_status = None
            updates[REGISTER_SCHEDULER_STATE] = _SCHEDULER_STATE_INACTIVE
            return updates
        return None

    def _commit(self, device: _Device) -> None:
        base_staged = device.base_staged_since_commit
        device.base_staged_since_commit = False
        scheduler_cmd = device.registers.get(REGISTER_SCHEDULER_COMMAND, 0)
        # On real hardware (2026-12-29 live captures), zeroing 41123/41124 + APPLY
        # fails to exit an active intensive override whenever 41120 is unwritten
        # (cold gateway session) or holds 0 (after an app-started BOOST).
        currently_intensive = (
            device.registers.get(REGISTER_OVERRIDE_MODE_STATUS) == MODE_MANUAL
            and device.registers.get(REGISTER_OVERRIDE_SUPPLY_MODE_STATUS)
            == PRESET_MODE_CODE_INTENSIVE
        ) or (
            device.registers.get(REGISTER_MODE_STATUS) == MODE_MANUAL
            and device.registers.get(REGISTER_SUPPLY_MODE_STATUS) == PRESET_MODE_CODE_INTENSIVE
        )
        base_mode_valid = (
            REGISTER_MODE in device.written and device.registers.get(REGISTER_MODE, 0) != 0
        )
        if (
            currently_intensive
            and device.external_override is None
            and not self._intensive_latched(device)
            and not base_mode_valid
            and scheduler_cmd not in (SCHEDULER_COMMAND_ENABLE, SCHEDULER_COMMAND_DISABLE)
        ):
            return
        updates = self._commit_updates(device, scheduler_cmd=scheduler_cmd, base_staged=base_staged)
        if device.external_override is None:
            if self._intensive_latched(device):
                self._capture_pre_override_airflow(device)
            else:
                self._restore_pre_override_airflow(device, updates)
        if self.settle_seconds:
            device.pending = (self._clock() + self.settle_seconds, updates)
        else:
            device.pending = None
            device.registers.update(updates)

    @staticmethod
    def _apply_masked_scheduler_state(
        device: _Device, updates: dict[int, int], *, scheduler_cmd: int
    ) -> None:
        if scheduler_cmd == SCHEDULER_COMMAND_ENABLE:
            updates[REGISTER_SCHEDULER_STATE] = _SCHEDULER_STATE_ACTIVE
        elif scheduler_cmd == SCHEDULER_COMMAND_DISABLE:
            device.pre_schedule_status = None
            updates[REGISTER_SCHEDULER_STATE] = _SCHEDULER_STATE_INACTIVE

    def _commit_updates(
        self, device: _Device, *, scheduler_cmd: int, base_staged: bool
    ) -> dict[int, int]:
        if device.external_override is not None:
            updates = _external_override_updates(device.external_override)
            self._apply_masked_scheduler_state(device, updates, scheduler_cmd=scheduler_cmd)
            return updates
        if self._intensive_latched(device):
            updates = self._mode_updates(device)
            self._apply_masked_scheduler_state(device, updates, scheduler_cmd=scheduler_cmd)
            return updates
        if (
            sched_updates := self._scheduler_commit_updates(
                device, scheduler_cmd=scheduler_cmd, base_staged=base_staged
            )
        ) is not None:
            return sched_updates
        updates = self._base_mode_updates(device)
        pending_regs = device.pending[1] if device.pending is not None else {}
        current_sched = pending_regs.get(
            REGISTER_SCHEDULER_STATE, device.registers.get(REGISTER_SCHEDULER_STATE, 0)
        )
        if current_sched in (_SCHEDULER_STATE_ACTIVE, _SCHEDULER_STATE_OVERRIDE):
            if base_staged:
                device.pre_schedule_status = None
            if current_sched == _SCHEDULER_STATE_ACTIVE:
                updates[REGISTER_SCHEDULER_STATE] = _SCHEDULER_STATE_OVERRIDE
        return updates

    def _settle(self, device: _Device, *, force: bool = False) -> None:
        if device.pending is not None and (force or self._clock() >= device.pending[0]):
            device.registers.update(device.pending[1])
            device.pending = None

    @staticmethod
    def _intensive_latched(device: _Device) -> bool:
        return (
            device.registers.get(REGISTER_PRESET_MODE) == MODE_MANUAL
            and device.registers.get(REGISTER_PRESET_VALUE) == PRESET_MODE_CODE_INTENSIVE
        )

    @staticmethod
    def _capture_pre_override_airflow(device: _Device) -> None:
        if device.pre_override_airflow is None:
            device.pre_override_airflow = (
                device.registers.get(REGISTER_EXTRACT_AIR_FLOW, 0),
                device.registers.get(REGISTER_SUPPLY_AIR_FLOW, 0),
            )

    @staticmethod
    def _restore_pre_override_airflow(device: _Device, updates: dict[int, int]) -> None:
        if REGISTER_EXTRACT_AIR_FLOW not in updates and device.pre_override_airflow is not None:
            updates[REGISTER_EXTRACT_AIR_FLOW], updates[REGISTER_SUPPLY_AIR_FLOW] = (
                device.pre_override_airflow
            )
        device.pre_override_airflow = None

    def _mode_updates(self, device: _Device) -> dict[int, int]:
        assert device.profile is not None
        max_airflow = profile_max_airflow(device.profile)
        # Intensive stays active while the shadow registers still hold 3/227,
        # even when the base registers switch the unit off (MELTEM.md, W-8).
        # Reporting 3/227/227 by default (versus 0/0/0 when configured or in
        # ``app_change``) lets tests exercise both intensive status encodings in
        # ``mode_codec``.
        if self._intensive_latched(device):
            airflow = _airflow(PRESET_MODE_CODE_INTENSIVE, max_airflow, tags=device.tags)
            if self._intensive_status_encoding == "0/0":
                return _status(
                    0,
                    0,
                    0,
                    airflow,
                    airflow,
                    override=(MODE_MANUAL, PRESET_MODE_CODE_INTENSIVE, 0),
                )
            return _status(
                MODE_MANUAL,
                PRESET_MODE_CODE_INTENSIVE,
                PRESET_MODE_CODE_INTENSIVE,
                airflow,
                airflow,
            )
        return self._base_mode_updates(device)

    @staticmethod
    def _base_mode_updates(device: _Device) -> dict[int, int]:
        assert device.profile is not None
        registers = device.registers
        mode = registers.get(REGISTER_MODE, MODE_MANUAL)
        level = registers.get(REGISTER_CURRENT_LEVEL, 0)
        extract = registers.get(REGISTER_EXTRACT_AIR_TARGET_LEVEL, level)
        max_airflow = profile_max_airflow(device.profile)
        if mode == MODE_SENSOR_CONTROL:
            if level == MODE_TEMPERATURE_PROGRAM_VALUE:
                flow = _temperature_program_airflow(device, max_airflow)
                return _status(mode, level, 0, flow, flow)
            status = level | SENSOR_STATUS_BIT
            return _status(mode, status, status, None, None)
        if mode == MODE_OFF:
            return _status(mode, level, level, 0, 0)
        if mode == MODE_UNBALANCED:
            # Values above 200 are app presets of 200 + airflow / 10 here.
            return _status(
                mode,
                level,
                extract,
                _airflow(extract, max_airflow, quick_modes=False),
                _airflow(level, max_airflow, quick_modes=False),
            )
        if level == PRESET_MODE_CODE_INTERVAL:
            flow = _tag_airflow(device, _TAG_ID_INTERVAL_AIRFLOW, 30, max_airflow)
            return _status(mode, level, 0, flow, flow)
        if level == PRESET_MODE_CODE_NIGHT:
            supply_flow = _tag_airflow(device, _TAG_ID_NIGHT_SUPPLY_AIRFLOW, 10, max_airflow)
            extract_flow = _tag_airflow(device, _TAG_ID_NIGHT_EXTRACT_AIRFLOW, 10, max_airflow)
            return _status(mode, level, 0, extract_flow, supply_flow)
        airflow = _airflow(level, max_airflow, tags=device.tags)
        return _status(mode, level, level, airflow, airflow)

    def _apply_values(self, address: int, values: object) -> None:
        if not isinstance(values, Mapping):
            raise RegisterMapError(f"the registers of address {address} must be an object")
        parsed: list[tuple[int, int | None]] = []
        for key, value in values.items():
            register = _parse_ascii_uint(key) if isinstance(key, str) else None
            if register is None or register > 0xFFFF:
                raise RegisterMapError(f"invalid register {key!r}")
            if value is not None and not _is_u16(value):
                raise RegisterMapError(f"register {key} needs a value between 0 and 65535")
            parsed.append((register, value))
        device = self._device(address)
        for register, value in parsed:
            if address == GATEWAY_ADDRESS and _is_gateway_cloud_register(register):
                continue
            if value is None:
                # Unreadable set, write-only, and cold-0x05 tag registers in a
                # capture mean "not written/selected yet", not permanently refused.
                if not (
                    (device.profile is None and register in GATEWAY_WRITE_ONLY_REGISTERS)
                    or (
                        device.profile is not None
                        and (
                            register in SET_REGISTERS
                            or register in WRITE_ONLY_REGISTERS
                            or register in COLD_TAG_REGISTERS
                        )
                    )
                ):
                    device.refused.add(register)
                continue
            self._store_override(device, register, value)
        if address == GATEWAY_ADDRESS:
            # The node list follows the paired units, not the map.
            self._sync_node_list()

    @staticmethod
    def _parse_airflow(text: str, max_airflow: int) -> int:
        airflow = _parse_ascii_uint(text)
        if airflow is None:
            if text.startswith("-") and _parse_ascii_uint(text[1:]) is not None:
                raise ValueError(f"the airflow must be between 0 and {max_airflow} m3/h")
            raise ValueError(
                f"expected off, low, medium, high, intensive, or an airflow in m3/h, not {text!r}"
            )
        if airflow > max_airflow:
            raise ValueError(f"the airflow must be between 0 and {max_airflow} m3/h")
        return airflow


def _format_registers(registers: Iterable[int]) -> str:
    ordered = sorted(registers)
    ranges: list[str] = []
    start = previous = ordered[0]
    for register in ordered[1:]:
        if register != previous + 1:
            ranges.append(f"{start}" if start == previous else f"{start}-{previous}")
            start = register
        previous = register
    ranges.append(f"{start}" if start == previous else f"{start}-{previous}")
    return ", ".join(ranges)
