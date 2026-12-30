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
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from types import MappingProxyType
from typing import Final, Literal, TypeGuard

from custom_components.meltem_ventilation.const import (
    APP_UNBALANCED_PRESET_BASE,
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
    REGISTER_SCHEDULER_STATE,
    REGISTER_SOFTWARE_VERSION,
    REGISTER_SUPPLY_AIR_FLOW,
    REGISTER_SUPPLY_AIR_TEMPERATURE,
    REGISTER_SUPPLY_MODE_STATUS,
    REGISTER_VOC_EXTRACT_AIR,
    REGISTER_VOC_SUPPLY_AIR,
    profile_max_airflow,
)

GATEWAY_ADDRESS: Final = 1
MIN_UNIT_ADDRESS: Final = 2
MAX_UNIT_ADDRESS: Final = 16
MAX_REGISTER_COUNT: Final = 125
# What the sensor registers of units without that sensor reported on hardware
# (MELTEM.md, "App-derived register survey on 2026-11-03").
NO_HUMIDITY_VALUE: Final = 239
NO_SENSOR_VALUE: Final = 32767

ILLEGAL_DATA_ADDRESS: Final = 0x02
ILLEGAL_DATA_VALUE: Final = 0x03
ACKNOWLEDGE: Final = 0x05

INITIAL_UPTIME_SECONDS: Final = 12345
REGISTER_MAP_FORMAT: Final = 1

type IntensiveStatusEncoding = Literal["3/227", "0/0"]
_INTENSIVE_STATUS_ENCODINGS: Final[frozenset[str]] = frozenset({"3/227", "0/0"})

# An inclusive ``(first, last)`` register range.
type RegisterRange = tuple[int, int]

# Single-register islands of the R-2 scan on units 3 and 5 (MELTEM.md,
# "Product registers and readable islands"). A block read that touches any
# other register fails as a whole with Illegal Data Address. 41113 answered in
# the later app-derived survey.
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
    (41000, 41034),
    (41100, 41113),
    (42000, 42009),
)
# The gateway serves only its own registers; 41998..42001 returned 0x02
# (MELTEM.md, "Gateway registers and function codes").
GATEWAY_READABLE_RANGES: Final[tuple[RegisterRange, ...]] = (
    (REGISTER_GATEWAY_MAC_START, REGISTER_GATEWAY_UTC_CLOCK + 1),
    (REGISTER_GATEWAY_UPTIME, REGISTER_GATEWAY_UPTIME + 1),
    (REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR, REGISTER_GATEWAY_RF_LOAD_PREVIOUS_HOUR + 1),
    (REGISTER_GATEWAY_NUMBER_OF_NODES, REGISTER_GATEWAY_NODE_ADDRESS_1 + 15),
)
# Set registers refuse reads with Acknowledge until they were written in this
# gateway session (MELTEM.md, "Set-register readback at 41120..41124").
SET_REGISTERS: Final = range(REGISTER_MODE, REGISTER_PRESET_VALUE + 1)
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


class RegisterMapError(ValueError):
    """A register map file cannot be applied."""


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


def word_swapped_float(address: int, value: float) -> dict[int, int]:
    high_word, low_word = struct.unpack(">HH", struct.pack(">f", value))
    return {address: low_word, address + 1: high_word}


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


def unit_registers(profile: str, app_setup_code: int) -> dict[int, int]:
    """Build the readable registers with sensor values matching ``profile``."""

    validate_profile(profile)
    registers = {
        address: 0 for first, last in UNIT_READABLE_RANGES for address in range(first, last + 1)
    }
    capabilities = PROFILE_METADATA[profile].capabilities
    product_id = PRODUCT_ID_M_WRG if profile.startswith("s_") else PRODUCT_ID_M_WRG_II
    registers.update(word_swapped_u32(REGISTER_PRODUCT_ID, product_id))
    registers.update(word_swapped_u32(REGISTER_APP_SETUP_CODE, app_setup_code))
    registers[REGISTER_SOFTWARE_VERSION] = 2326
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
            REGISTER_APPLY: 0,
        }
    )
    return registers


def gateway_registers() -> dict[int, int]:
    registers = {
        address: 0 for first, last in GATEWAY_READABLE_RANGES for address in range(first, last + 1)
    }
    registers.update(
        {
            REGISTER_GATEWAY_MAC_START: 0x0200,
            REGISTER_GATEWAY_MAC_START + 1: 0,
            REGISTER_GATEWAY_MAC_START + 2: 1,
            REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR: 75,
            REGISTER_GATEWAY_RF_MESSAGES_PREVIOUS_HOUR: 147,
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


def _airflow(raw_level: int, max_airflow: int, *, quick_modes: bool = True) -> int:
    """Return the airflow for a raw target, quick-mode code, or app preset value."""

    if quick_modes and raw_level in QUICK_MODE_AIRFLOW:
        return min(QUICK_MODE_AIRFLOW[raw_level], max_airflow)
    if 0 <= raw_level <= 200:
        return round(raw_level * max_airflow / 200)
    return min((raw_level - APP_UNBALANCED_PRESET_BASE) * 10, max_airflow)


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
class _Device:
    profile: str | None
    registers: dict[int, int]
    readable_ranges: tuple[RegisterRange, ...]
    readable_extra: set[int] = field(default_factory=set)
    refused: set[int] = field(default_factory=set)
    written: set[int] = field(default_factory=set)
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
        return self.profile is not None and (self.readable(register) or register == REGISTER_APPLY)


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
        warmup_seconds: float = 0.0,
        settle_seconds: float = 0.0,
        intensive_status_encoding: IntensiveStatusEncoding = "3/227",
        clock: Callable[[], float] = time.monotonic,
        wall_clock: Callable[[], float] = time.time,
    ) -> None:
        _validate_seconds(warmup_seconds, "warm-up and settle times must be non-negative")
        _validate_seconds(settle_seconds, "warm-up and settle times must be non-negative")
        self._intensive_status_encoding: IntensiveStatusEncoding = "3/227"
        self.intensive_status_encoding = intensive_status_encoding
        self._clock = clock
        self._wall_clock = wall_clock
        self.warmup_seconds = warmup_seconds
        self.settle_seconds = settle_seconds
        self.clock_offset = 0
        self.writes = 0
        self.write_history: list[tuple[int, int, int]] = []
        self._devices: dict[int, _Device] = {
            GATEWAY_ADDRESS: _Device(None, gateway_registers(), GATEWAY_READABLE_RANGES)
        }
        for address, profile in units.items():
            self._devices[validate_unit_address(address)] = self._new_unit(address, profile)
        self.silent: set[int] = set()
        for address in silent_units:
            self.set_silent(address, True)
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

        self._refresh_gateway_clock()
        for device in self._devices.values():
            self._settle(device)
        return {address: device.registers for address, device in self._devices.items()}

    @property
    def units(self) -> dict[int, str]:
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

    def readable_set_registers(self, address: int) -> frozenset[int]:
        return frozenset(self._device(address).written)

    def describe(self) -> str:
        """Return a short multi-line summary of the simulated state."""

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
        device = self._device(address)
        if device.profile is None:
            self._refresh_gateway_clock()
        self._settle(device)
        registers = range(register, register + count)
        if any(item in device.refused or not device.readable(item) for item in registers):
            return ILLEGAL_DATA_ADDRESS
        if device.profile is not None:
            if any(item in SET_REGISTERS and item not in device.written for item in registers):
                return ACKNOWLEDGE
            if self.warmup_remaining > 0 and any(
                in_ranges(item, WARMUP_ACKNOWLEDGE_RANGES) for item in registers
            ):
                return ACKNOWLEDGE
        return [device.registers.get(item, 0) for item in registers]

    def write(self, address: int, register: int, value: int) -> int | None:
        """Apply a single-register write; return an exception code on refusal."""

        if not _is_u16(register) or not _is_u16(value):
            return ILLEGAL_DATA_VALUE
        device = self._device(address)
        if register in device.refused or not device.writable(register):
            return ILLEGAL_DATA_ADDRESS
        self._settle(device)
        device.registers[register] = value
        if register in SET_REGISTERS:
            device.written.add(register)
        self.writes += 1
        self.write_history.append((address, register, value))
        if register == REGISTER_APPLY and value == 0:
            self._commit(device)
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
        device = self._device(address)
        self._settle(device)
        self._store_override(device, register, value)

    def peek(self, address: int, register: int, count: int = 1) -> list[int]:
        if not _is_u16(register) or not _is_int(count) or count < 1 or register + count > 0x10000:
            raise ValueError(
                "register and count must address at least one register within 0..65535"
            )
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
                airflow = _airflow(PRESET_MODE_CODE_INTENSIVE, max_airflow)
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
                updates = _status(MODE_MANUAL, PRESET_MODE_CODE_INTERVAL, 0, 30, 30)
            elif supply == "temperature_program":
                updates = _status(MODE_SENSOR_CONTROL, MODE_TEMPERATURE_PROGRAM_VALUE, 0, 0, 0)
            elif supply == "night_ventilation":
                updates = _status(MODE_MANUAL, PRESET_MODE_CODE_NIGHT, 0, 10, 10)
            else:
                code = QUICK_MODE_CODES[supply]
                airflow = _airflow(code, max_airflow)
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
        for device in self._devices.values():
            self._settle(device, force=True)
            device.written.clear()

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

    def _new_unit(self, address: int, profile: str) -> _Device:
        return _Device(
            validate_profile(profile),
            unit_registers(profile, 0xA000 + address),
            UNIT_READABLE_RANGES,
        )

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
        utc = int(self._wall_clock()) + self.clock_offset
        registers.update(word_swapped_u32(REGISTER_GATEWAY_UTC_CLOCK, utc & 0xFFFFFFFF))

    def _commit(self, device: _Device) -> None:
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
        ):
            return
        updates = self._mode_updates(device)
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
        if device.external_override is not None:
            return _external_override_updates(device.external_override)
        max_airflow = profile_max_airflow(device.profile)
        # Intensive stays active while the shadow registers still hold 3/227,
        # even when the base registers switch the unit off (MELTEM.md, W-8).
        # Reporting 3/227/227 by default (versus 0/0/0 when configured or in
        # ``app_change``) lets tests exercise both intensive status encodings in
        # ``mode_codec``.
        if self._intensive_latched(device):
            airflow = _airflow(PRESET_MODE_CODE_INTENSIVE, max_airflow)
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
                return _status(mode, level, 0, 0, 0)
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
            return _status(mode, level, 0, 30, 30)
        if level == PRESET_MODE_CODE_NIGHT:
            return _status(mode, level, 0, 10, 10)
        airflow = _airflow(level, max_airflow)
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
            if value is None:
                # Unreadable set registers in a capture mean "not written yet",
                # which the set-register model already covers.
                if not (
                    device.profile is not None
                    and (register in SET_REGISTERS or register == REGISTER_APPLY)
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
