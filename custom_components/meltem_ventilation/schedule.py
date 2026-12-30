"""Pure codec and validators for Meltem weekly schedule switchpoints (``49011..49017``)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from types import MappingProxyType
from typing import Final

from .coercion import is_strict_int
from .const import (
    ALL_PROFILES,
    APP_UNBALANCED_PRESET_BASE,
    CO2_PROFILES,
    HUMIDITY_PROFILES,
    MODE_AUTOMATIC_VALUE,
    MODE_CO2_CONTROL_VALUE,
    MODE_HUMIDITY_CONTROL_VALUE,
    MODE_MANUAL,
    MODE_OFF,
    MODE_SENSOR_CONTROL,
    MODE_UNBALANCED,
    OPERATION_MODE_AUTOMATIC,
    OPERATION_MODE_CO2_CONTROL,
    OPERATION_MODE_HUMIDITY_CONTROL,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_OFF,
    OPERATION_MODE_UNBALANCED,
    PRESET_MODE_CODE_HIGH,
    PRESET_MODE_CODE_LOW,
    PRESET_MODE_CODE_MEDIUM,
    SCHEDULE_MAX_PER_DAY,
    SCHEDULE_MAX_SLOTS,
    PresetMode,
)
from .modbus_helpers import MeltemModbusError
from .models import ScheduleSwitchPoint

__all__ = [
    "SCHEDULE_AIRFLOW_MAX",
    "SCHEDULE_AIRFLOW_STEP",
    "SCHEDULE_MODE_PROFILES",
    "decode_schedule_registers",
    "encode_schedule_registers",
    "is_empty_schedule_payload",
    "schedule_modes_for_profile",
    "schedule_point_signature",
    "schedules_equal",
    "validate_schedule_batch_addition",
    "validate_schedule_edit",
    "validate_schedule_point",
]

SCHEDULE_AIRFLOW_STEP: Final = 10
SCHEDULE_AIRFLOW_MAX: Final = 100
_SCHEDULE_REGISTER_COUNT: Final = 7
_SCHEDULE_AIRFLOW_CODE_MIN: Final = APP_UNBALANCED_PRESET_BASE + 1
_SCHEDULE_AIRFLOW_CODE_MAX: Final = APP_UNBALANCED_PRESET_BASE + 10

_SCHEDULE_MODE_LOW: Final = str(PresetMode.LOW)
_SCHEDULE_MODE_MEDIUM: Final = str(PresetMode.MEDIUM)
_SCHEDULE_MODE_HIGH: Final = str(PresetMode.HIGH)

SCHEDULE_MODE_PROFILES: Final[Mapping[str, frozenset[str]]] = MappingProxyType(
    {
        OPERATION_MODE_OFF: ALL_PROFILES,
        _SCHEDULE_MODE_LOW: ALL_PROFILES,
        _SCHEDULE_MODE_MEDIUM: ALL_PROFILES,
        _SCHEDULE_MODE_HIGH: ALL_PROFILES,
        OPERATION_MODE_MANUAL: ALL_PROFILES,
        OPERATION_MODE_UNBALANCED: ALL_PROFILES,
        OPERATION_MODE_HUMIDITY_CONTROL: HUMIDITY_PROFILES,
        OPERATION_MODE_CO2_CONTROL: CO2_PROFILES,
        OPERATION_MODE_AUTOMATIC: CO2_PROFILES,
    }
)

_FIXED_MODE_TO_REGISTERS: Final[Mapping[str, tuple[int, int, int]]] = MappingProxyType(
    {
        OPERATION_MODE_OFF: (MODE_OFF, 0, 0),
        _SCHEDULE_MODE_LOW: (MODE_MANUAL, PRESET_MODE_CODE_LOW, 0),
        _SCHEDULE_MODE_MEDIUM: (MODE_MANUAL, PRESET_MODE_CODE_MEDIUM, 0),
        _SCHEDULE_MODE_HIGH: (MODE_MANUAL, PRESET_MODE_CODE_HIGH, 0),
        OPERATION_MODE_HUMIDITY_CONTROL: (MODE_SENSOR_CONTROL, MODE_HUMIDITY_CONTROL_VALUE, 0),
        OPERATION_MODE_CO2_CONTROL: (MODE_SENSOR_CONTROL, MODE_CO2_CONTROL_VALUE, 0),
        OPERATION_MODE_AUTOMATIC: (MODE_SENSOR_CONTROL, MODE_AUTOMATIC_VALUE, 0),
    }
)
_REGISTERS_TO_FIXED_MODE: Final[Mapping[tuple[int, int, int], str]] = MappingProxyType(
    {regs: mode for mode, regs in _FIXED_MODE_TO_REGISTERS.items()}
)


def schedule_modes_for_profile(profile: str) -> tuple[str, ...]:
    """Return the weekly schedule modes supported by ``profile``."""

    return tuple(mode for mode, profiles in SCHEDULE_MODE_PROFILES.items() if profile in profiles)


def _encode_airflow_code(airflow: int) -> int:
    if airflow == 0:
        return 0
    return APP_UNBALANCED_PRESET_BASE + airflow // SCHEDULE_AIRFLOW_STEP


def _decode_airflow_code(code: int, *, allow_zero: bool) -> int | None:
    if allow_zero and code == 0:
        return 0
    if _SCHEDULE_AIRFLOW_CODE_MIN <= code <= _SCHEDULE_AIRFLOW_CODE_MAX:
        return (code - APP_UNBALANCED_PRESET_BASE) * SCHEDULE_AIRFLOW_STEP
    return None


def _is_valid_stepped_airflow(value: object, *, min_value: int) -> bool:
    return (
        is_strict_int(value)
        and min_value <= value <= SCHEDULE_AIRFLOW_MAX
        and value % SCHEDULE_AIRFLOW_STEP == 0
    )


def _validate_slot_and_time(
    slot: object, day_of_week: object, hour: object, minute: object
) -> None:
    if not is_strict_int(slot) or not 0 <= slot < SCHEDULE_MAX_SLOTS:
        raise MeltemModbusError(
            f"Schedule slot must be an integer in 0..{SCHEDULE_MAX_SLOTS - 1}, got {slot!r}"
        )
    if not is_strict_int(day_of_week) or not 0 <= day_of_week <= 6:
        raise MeltemModbusError(
            f"Schedule day_of_week must be an integer in 0..6, got {day_of_week!r}"
        )
    if not is_strict_int(hour) or not 0 <= hour <= 23:
        raise MeltemModbusError(f"Schedule hour must be an integer in 0..23, got {hour!r}")
    if not is_strict_int(minute) or not 0 <= minute <= 59:
        raise MeltemModbusError(f"Schedule minute must be an integer in 0..59, got {minute!r}")


def validate_schedule_point(point: ScheduleSwitchPoint, *, profile: str) -> None:
    """Validate one switchpoint's slot, timestamp, mode, airflows, and profile compatibility."""

    _validate_slot_and_time(point.slot, point.day_of_week, point.hour, point.minute)
    profiles = SCHEDULE_MODE_PROFILES.get(point.mode)
    if profiles is None:
        raise MeltemModbusError(f"Unsupported schedule mode: {point.mode!r}")
    if profile not in profiles:
        raise MeltemModbusError(
            f"Schedule mode {point.mode!r} is not supported on profile {profile!r}"
        )
    if point.mode == OPERATION_MODE_MANUAL:
        if not _is_valid_stepped_airflow(point.supply_airflow, min_value=SCHEDULE_AIRFLOW_STEP):
            raise MeltemModbusError(
                "Manual schedule mode requires supply_airflow in 10..100 (step 10), "
                f"got {point.supply_airflow!r}"
            )
        if point.extract_airflow is not None:
            raise MeltemModbusError("Manual schedule mode must not specify extract_airflow")
        return
    if point.mode == OPERATION_MODE_UNBALANCED:
        if not _is_valid_stepped_airflow(point.supply_airflow, min_value=0) or (
            not _is_valid_stepped_airflow(point.extract_airflow, min_value=0)
        ):
            raise MeltemModbusError(
                "Unbalanced schedule mode requires supply_airflow and extract_airflow in "
                f"0..100 (step 10), got ({point.supply_airflow!r}, {point.extract_airflow!r})"
            )
        if point.supply_airflow == 0 and point.extract_airflow == 0:
            raise MeltemModbusError("Unbalanced schedule mode cannot use 0/0 airflow; use off mode")
        return
    if point.supply_airflow is not None or point.extract_airflow is not None:
        raise MeltemModbusError(
            f"Schedule mode {point.mode!r} does not accept explicit airflow levels"
        )


def encode_schedule_registers(
    point: ScheduleSwitchPoint, *, profile: str
) -> tuple[int, int, int, int, int, int, int]:
    """Validate and encode one switchpoint into the 7 holding registers ``49011..49017``."""

    validate_schedule_point(point, profile=profile)
    if point.mode == OPERATION_MODE_MANUAL:
        assert point.supply_airflow is not None
        mode_tuple = (MODE_MANUAL, _encode_airflow_code(point.supply_airflow), 0)
    elif point.mode == OPERATION_MODE_UNBALANCED:
        assert point.supply_airflow is not None and point.extract_airflow is not None
        mode_tuple = (
            MODE_UNBALANCED,
            _encode_airflow_code(point.supply_airflow),
            _encode_airflow_code(point.extract_airflow),
        )
    else:
        mode_tuple = _FIXED_MODE_TO_REGISTERS[point.mode]
    return (
        point.slot,
        point.day_of_week,
        point.hour,
        point.minute,
        mode_tuple[0],
        mode_tuple[1],
        mode_tuple[2],
    )


def is_empty_schedule_payload(registers: Sequence[int]) -> bool:
    """Return whether ``49011..49017`` holds an all-zero empty slot payload (``49012..49017``)."""

    return len(registers) == _SCHEDULE_REGISTER_COUNT and all(
        is_strict_int(value) and value == 0 for value in registers[1:]
    )


def decode_schedule_registers(registers: Sequence[int]) -> ScheduleSwitchPoint:
    """Decode the 7 holding registers ``49011..49017`` into one ``ScheduleSwitchPoint``."""

    if len(registers) != _SCHEDULE_REGISTER_COUNT or not all(
        is_strict_int(value) for value in registers
    ):
        raise MeltemModbusError(
            f"Schedule slot payload must contain 7 integer registers, got {list(registers)!r}"
        )
    slot, day_of_week, hour, minute, mode_reg, value_1, value_2 = registers
    _validate_slot_and_time(slot, day_of_week, hour, minute)

    fixed_mode = _REGISTERS_TO_FIXED_MODE.get((mode_reg, value_1, value_2))
    if fixed_mode is not None:
        return ScheduleSwitchPoint(
            slot=slot,
            day_of_week=day_of_week,
            hour=hour,
            minute=minute,
            mode=fixed_mode,
        )
    if mode_reg == MODE_MANUAL and value_2 == 0:
        airflow = _decode_airflow_code(value_1, allow_zero=False)
        if airflow is not None:
            return ScheduleSwitchPoint(
                slot=slot,
                day_of_week=day_of_week,
                hour=hour,
                minute=minute,
                mode=OPERATION_MODE_MANUAL,
                supply_airflow=airflow,
            )
    if mode_reg == MODE_UNBALANCED:
        supply = _decode_airflow_code(value_1, allow_zero=True)
        extract = _decode_airflow_code(value_2, allow_zero=True)
        if supply is not None and extract is not None and (supply > 0 or extract > 0):
            return ScheduleSwitchPoint(
                slot=slot,
                day_of_week=day_of_week,
                hour=hour,
                minute=minute,
                mode=OPERATION_MODE_UNBALANCED,
                supply_airflow=supply,
                extract_airflow=extract,
            )
    raise MeltemModbusError(
        f"Unsupported schedule mode registers ({mode_reg}, {value_1}, {value_2}) in slot {slot}"
    )


def validate_schedule_batch_addition(
    existing: Sequence[ScheduleSwitchPoint],
    additions: Sequence[ScheduleSwitchPoint],
    *,
    profile: str,
) -> None:
    """Atomically validate adding one or more switchpoints before sending any Modbus writes."""

    if not additions:
        raise MeltemModbusError("At least one schedule switchpoint is required")
    for point in additions:
        validate_schedule_point(point, profile=profile)
    if len(existing) + len(additions) > SCHEDULE_MAX_SLOTS:
        raise MeltemModbusError(
            f"Schedule cannot exceed {SCHEDULE_MAX_SLOTS} switchpoints "
            f"(have {len(existing)}, adding {len(additions)})"
        )
    seen_timestamps = {(point.day_of_week, point.hour, point.minute) for point in existing}
    day_counts: dict[int, int] = {}
    for point in existing:
        day_counts[point.day_of_week] = day_counts.get(point.day_of_week, 0) + 1
    for point in additions:
        timestamp = (point.day_of_week, point.hour, point.minute)
        if timestamp in seen_timestamps:
            raise MeltemModbusError(
                f"Duplicate schedule switchpoint at day {point.day_of_week} "
                f"{point.hour:02d}:{point.minute:02d}"
            )
        seen_timestamps.add(timestamp)
        next_count = day_counts.get(point.day_of_week, 0) + 1
        if next_count > SCHEDULE_MAX_PER_DAY:
            raise MeltemModbusError(
                f"Day {point.day_of_week} cannot exceed {SCHEDULE_MAX_PER_DAY} switchpoints"
            )
        day_counts[point.day_of_week] = next_count


def validate_schedule_edit(
    existing: Sequence[ScheduleSwitchPoint],
    slot: int,
    updated: ScheduleSwitchPoint,
    *,
    profile: str,
) -> None:
    """Validate editing an existing schedule slot against duplicates, limits, and profile."""

    if not is_strict_int(slot) or not 0 <= slot < SCHEDULE_MAX_SLOTS:
        raise MeltemModbusError(
            f"Schedule slot must be an integer in 0..{SCHEDULE_MAX_SLOTS - 1}, got {slot!r}"
        )
    if not any(point.slot == slot for point in existing):
        raise MeltemModbusError(f"Schedule slot {slot} does not exist")
    validate_schedule_point(updated, profile=profile)
    others = [point for point in existing if point.slot != slot]
    timestamp = (updated.day_of_week, updated.hour, updated.minute)
    if any((point.day_of_week, point.hour, point.minute) == timestamp for point in others):
        raise MeltemModbusError(
            f"Duplicate schedule switchpoint at day {updated.day_of_week} "
            f"{updated.hour:02d}:{updated.minute:02d}"
        )
    day_count = sum(1 for point in others if point.day_of_week == updated.day_of_week) + 1
    if day_count > SCHEDULE_MAX_PER_DAY:
        raise MeltemModbusError(
            f"Day {updated.day_of_week} cannot exceed {SCHEDULE_MAX_PER_DAY} switchpoints"
        )


def schedule_point_signature(
    point: ScheduleSwitchPoint,
) -> tuple[int, int, int, str, int | None, int | None]:
    """Return the slot-independent canonical tuple for one switchpoint."""

    return (
        point.day_of_week,
        point.hour,
        point.minute,
        point.mode,
        point.supply_airflow,
        point.extract_airflow,
    )


def schedules_equal(
    left: Sequence[ScheduleSwitchPoint],
    right: Sequence[ScheduleSwitchPoint],
) -> bool:
    """Return whether two weekly schedules are canonically equal ignoring slot indices."""

    return sorted(schedule_point_signature(point) for point in left) == sorted(
        schedule_point_signature(point) for point in right
    )
