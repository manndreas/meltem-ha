"""Encode Meltem mode commands and decode the read-only mode status map.

Pure functions: the register writes for a mode or preset command, the airflow
scaling of the set registers, and the decoding of ``41100..41106``.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, replace
from types import MappingProxyType
from typing import Final, Literal

from .const import (
    APP_PROGRAM_OPERATION_MODES,
    APP_PROGRAM_TO_MODE_REGISTERS,
    APP_UNBALANCED_PRESET_BASE,
    CO2_PROFILES,
    HUMIDITY_PROFILES,
    MODE_MANUAL,
    MODE_OFF,
    MODE_SENSOR_CONTROL,
    MODE_STATUS_SENSOR_MODE_TO_RAW_VALUE,
    MODE_TEMPERATURE_PROGRAM_VALUE,
    MODE_UNBALANCED,
    OPERATION_MODE_AUTOMATIC,
    OPERATION_MODE_CO2_CONTROL,
    OPERATION_MODE_HUMIDITY_CONTROL,
    OPERATION_MODE_INACTIVE,
    OPERATION_MODE_INTERVAL,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_NIGHT_VENTILATION,
    OPERATION_MODE_OFF,
    OPERATION_MODE_TEMPERATURE_PROGRAM,
    OPERATION_MODE_UNBALANCED,
    PRESET_MODE_CODE_INTENSIVE,
    PRESET_MODE_CODE_INTERVAL,
    PRESET_MODE_CODE_NIGHT,
    PRESET_MODE_EXTRACT_ONLY,
    PRESET_MODE_INTENSIVE,
    PRESET_MODE_SUPPLY_ONLY,
    PRESET_MODE_TO_RAW_CODE,
    RAW_CODE_TO_PRESET_MODE,
    RAW_VALUE_TO_SENSOR_MODE,
    SCHEDULER_ACTIVE_STATES,
    SCHEDULER_COMMAND_CLEAR,
    SCHEDULER_COMMAND_DISABLE,
    SCHEDULER_COMMAND_ENABLE,
    SENSOR_MODE_TO_RAW_VALUE,
    profile_max_airflow,
)
from .modbus_helpers import MeltemModbusError, derive_balanced_airflow
from .models import RoomConfig, RoomState, sensor_control_options

__all__ = [
    "CLEAR_INTENSIVE",
    "CLEAR_SCHEDULER",
    "RAW_AIRFLOW_MAX",
    "ModeRead",
    "ModeRegister",
    "ModeWrite",
    "apply_mode_read",
    "clear_intensive_writes",
    "operating_mode_writes",
    "operation_mode_options",
    "preset_mode_writes",
    "scale_airflow_to_raw",
    "scale_raw_level_to_airflow",
    "time_program_writes",
]

type ModeRegister = Literal[
    "mode",
    "current_level",
    "extract_target_level",
    "preset_mode",
    "preset_value",
    "scheduler_command",
]
type ModeWrite = tuple[ModeRegister, int]

# Upper bound of the raw 0..200 airflow scaling used by set and status registers.
RAW_AIRFLOW_MAX: Final = 200
_APP_UNBALANCED_PRESET_MAX: Final = APP_UNBALANCED_PRESET_BASE + 10

# Zero in both intensive shadow registers ends a running override.
CLEAR_INTENSIVE: Final[tuple[ModeWrite, ...]] = (("preset_mode", 0), ("preset_value", 0))
# Zero in 41126 clears the sticky scheduler latch before a normal mode commit.
CLEAR_SCHEDULER: Final[tuple[ModeWrite, ...]] = (("scheduler_command", SCHEDULER_COMMAND_CLEAR),)

_DIRECT_OPERATION_MODES: Final[Mapping[int, str]] = MappingProxyType(
    {
        MODE_OFF: OPERATION_MODE_OFF,
        MODE_MANUAL: OPERATION_MODE_MANUAL,
        MODE_UNBALANCED: OPERATION_MODE_UNBALANCED,
    }
)


@dataclass(slots=True, frozen=True)
class ModeRead:
    """Raw values from the read-only current-mode status map (``41100..41106``)."""

    mode: int
    current_level: int
    extract_target_level: int
    override_mode: int = 0
    override_current_level: int = 0
    override_extract_target_level: int = 0
    scheduler_state: int = 0


def scale_airflow_to_raw(room: RoomConfig, level: int) -> int:
    """Scale an airflow target in m³/h to the raw ``0..200`` register range."""

    max_airflow = profile_max_airflow(room.profile)
    return max(0, min(RAW_AIRFLOW_MAX, round(level * RAW_AIRFLOW_MAX / max_airflow)))


def scale_raw_level_to_airflow(room: RoomConfig, raw_level: int) -> int:
    """Scale a raw ``0..200`` register value back to m³/h for ``room``."""

    return round(raw_level * profile_max_airflow(room.profile) / RAW_AIRFLOW_MAX)


def operation_mode_options(room: RoomConfig) -> list[str]:
    """Return the selectable operation-mode options for ``room`` across all profiles."""

    options: list[str] = [OPERATION_MODE_INACTIVE]
    if room.profile in HUMIDITY_PROFILES:
        options.append(OPERATION_MODE_HUMIDITY_CONTROL)
    if room.profile in CO2_PROFILES:
        options.extend((OPERATION_MODE_CO2_CONTROL, OPERATION_MODE_AUTOMATIC))
    for mode in APP_PROGRAM_OPERATION_MODES:
        if mode != OPERATION_MODE_TEMPERATURE_PROGRAM or room.profile in HUMIDITY_PROFILES:
            options.append(mode)
    return options


def time_program_writes(
    enabled: bool,
    *,
    clear_stale_intensive: bool = False,
) -> tuple[ModeWrite, ...]:
    """Build the mode-block register writes to enable or disable the weekly schedule."""

    command = SCHEDULER_COMMAND_ENABLE if enabled else SCHEDULER_COMMAND_DISABLE
    clear = CLEAR_INTENSIVE if clear_stale_intensive else ()
    return (*clear, ("scheduler_command", command))


def operating_mode_writes(
    room: RoomConfig,
    operation_mode: str,
    balanced_level: int,
    extract_level: int,
    *,
    clear_intensive: bool = False,
    clear_stale_scheduler: bool = False,
) -> tuple[ModeWrite, ...]:
    """Build the mode-block register writes for ``operation_mode``.

    The unit keeps ``41123/41124`` after an intensive override has run out on
    its own, and ``41126`` is similarly sticky after a schedule enable/disable.
    ``clear_intensive`` and ``clear_stale_scheduler`` zero those shadow
    registers in the same commit so the next APPLY does not re-latch them.
    """

    clear_sched = CLEAR_SCHEDULER if clear_stale_scheduler else ()
    if operation_mode == OPERATION_MODE_OFF:
        return (*CLEAR_INTENSIVE, ("mode", MODE_OFF), ("current_level", 0), *clear_sched)
    clear = CLEAR_INTENSIVE if clear_intensive else ()
    if operation_mode == OPERATION_MODE_MANUAL:
        return (
            *clear,
            ("mode", MODE_MANUAL),
            ("current_level", scale_airflow_to_raw(room, balanced_level)),
            *clear_sched,
        )
    if operation_mode == OPERATION_MODE_UNBALANCED:
        return (
            *clear,
            ("mode", MODE_UNBALANCED),
            ("current_level", scale_airflow_to_raw(room, balanced_level)),
            ("extract_target_level", scale_airflow_to_raw(room, extract_level)),
            *clear_sched,
        )
    if (program_pair := APP_PROGRAM_TO_MODE_REGISTERS.get(operation_mode)) is not None:
        if operation_mode not in operation_mode_options(room):
            raise MeltemModbusError(
                f"Unsupported operating mode {operation_mode!r} for room {room.key}"
            )
        return (
            *clear,
            ("mode", program_pair[0]),
            ("current_level", program_pair[1]),
            *clear_sched,
        )
    sensor_control_value = SENSOR_MODE_TO_RAW_VALUE.get(operation_mode)
    if sensor_control_value is None or operation_mode not in sensor_control_options(room):
        raise MeltemModbusError(
            f"Unsupported operating mode {operation_mode!r} for room {room.key}"
        )
    return (
        *clear,
        ("mode", MODE_SENSOR_CONTROL),
        ("current_level", sensor_control_value),
        *clear_sched,
    )


def preset_mode_writes(
    room: RoomConfig,
    preset_mode: str,
    *,
    clear_stale_scheduler: bool = False,
) -> tuple[ModeWrite, ...]:
    """Build the mode-block register writes for ``preset_mode``."""

    raw_code = PRESET_MODE_TO_RAW_CODE.get(preset_mode)
    if raw_code is None:
        raise MeltemModbusError(f"Unsupported preset mode {preset_mode!r} for room {room.key}")
    clear_sched = CLEAR_SCHEDULER if clear_stale_scheduler else ()
    if preset_mode == PRESET_MODE_INTENSIVE:
        return (("preset_mode", MODE_MANUAL), ("preset_value", raw_code), *clear_sched)
    return (*CLEAR_INTENSIVE, ("mode", MODE_MANUAL), ("current_level", raw_code), *clear_sched)


def clear_intensive_writes(
    room: RoomConfig,
    base_state: RoomState | None = None,
    *,
    clear_stale_scheduler: bool = False,
) -> tuple[ModeWrite, ...]:
    """Build the register writes to cancel an intensive override reliably.

    Zeroing ``41123/41124`` alone fails to exit intensive on the gateway when
    ``41120..41121`` were never written in this session (``0x05``) or were
    zeroed by an app-started override (``[0, 0]``). Rewriting the known base
    mode in the same commit ends the override reliably and also overwrites any
    staged base registers left by an earlier interrupted command.
    """

    clear_sched = CLEAR_SCHEDULER if clear_stale_scheduler else ()
    base_writes = _clear_intensive_base_writes(room, base_state)
    return (*base_writes, *clear_sched)


def _clear_intensive_base_writes(
    room: RoomConfig, base_state: RoomState | None
) -> tuple[ModeWrite, ...]:
    if base_state is None:
        return CLEAR_INTENSIVE
    if (
        base_state.preset_mode is not None
        and base_state.preset_mode != PRESET_MODE_INTENSIVE
        and (raw_code := PRESET_MODE_TO_RAW_CODE.get(base_state.preset_mode)) is not None
    ):
        return (*CLEAR_INTENSIVE, ("mode", MODE_MANUAL), ("current_level", raw_code))
    mode = base_state.operation_mode
    if mode == OPERATION_MODE_OFF:
        return (*CLEAR_INTENSIVE, ("mode", MODE_OFF), ("current_level", 0))
    if (
        mode is not None
        and (sensor_value := SENSOR_MODE_TO_RAW_VALUE.get(mode)) is not None
        and mode in sensor_control_options(room)
    ):
        return (*CLEAR_INTENSIVE, ("mode", MODE_SENSOR_CONTROL), ("current_level", sensor_value))
    if mode is not None and (program_pair := APP_PROGRAM_TO_MODE_REGISTERS.get(mode)) is not None:
        return (*CLEAR_INTENSIVE, ("mode", program_pair[0]), ("current_level", program_pair[1]))
    if (
        mode == OPERATION_MODE_UNBALANCED
        and base_state.target_level is not None
        and base_state.extract_target_level is not None
    ):
        return (
            *CLEAR_INTENSIVE,
            ("mode", MODE_UNBALANCED),
            ("current_level", scale_airflow_to_raw(room, base_state.target_level)),
            ("extract_target_level", scale_airflow_to_raw(room, base_state.extract_target_level)),
        )
    if mode == OPERATION_MODE_MANUAL:
        level = (
            base_state.balanced_target_readback
            if base_state.balanced_target_readback is not None
            else base_state.target_level
        )
        if level is not None:
            if level <= 0:
                return (*CLEAR_INTENSIVE, ("mode", MODE_OFF), ("current_level", 0))
            return (
                *CLEAR_INTENSIVE,
                ("mode", MODE_MANUAL),
                ("current_level", scale_airflow_to_raw(room, level)),
            )
    return CLEAR_INTENSIVE


def apply_mode_read(room: RoomConfig, state: RoomState, block: ModeRead | None) -> RoomState:
    """Apply a decoded mode-status read (or its absence) to ``state``."""

    if block is None:
        if state.intensive_active or state.external_override_active:
            # While an override is active, measured airflow reflects the
            # override rather than the preserved base target.
            return state
        if state.operation_mode == OPERATION_MODE_UNBALANCED:
            return replace(state, balanced_target_readback=None)
        return replace(
            state,
            target_level=derive_balanced_airflow(state.extract_air_flow, state.supply_air_flow),
            balanced_target_readback=None,
            extract_target_level=None,
        )

    raw_status = (
        block.mode,
        block.current_level,
        block.extract_target_level,
        block.override_mode,
        block.override_current_level,
        block.override_extract_target_level,
        block.scheduler_state,
    )
    time_program_active = block.scheduler_state in SCHEDULER_ACTIVE_STATES
    if _mode_status_reports_intensive(block):
        # The intensive status hides the base mode, so the last known one stays.
        return replace(
            state,
            intensive_active=True,
            external_override_active=False,
            time_program_active=time_program_active,
            mode_status_raw=raw_status,
        )
    if _mode_status_reports_external_override(block):
        # A non-intensive temporary override masks 41100..41102; keep the base state.
        return replace(
            state,
            intensive_active=False,
            external_override_active=True,
            time_program_active=time_program_active,
            mode_status_raw=raw_status,
        )

    operation_mode = _decode_operation_mode(block.mode, block.current_level)
    target_level, extract_target_level = _decode_targets(room, state, block, operation_mode)
    return replace(
        state,
        operation_mode=operation_mode,
        target_level=target_level,
        balanced_target_readback=None,
        extract_target_level=extract_target_level,
        preset_mode=_decode_preset_mode(block),
        intensive_active=False,
        external_override_active=False,
        time_program_active=time_program_active,
        mode_status_raw=raw_status,
    )


def _decode_targets(
    room: RoomConfig,
    state: RoomState,
    block: ModeRead,
    operation_mode: str | None,
) -> tuple[int | None, int | None]:
    """Decode supply/balanced and extract target levels from a non-intensive status read."""

    if operation_mode == OPERATION_MODE_OFF:
        # Register 41101 is unused in off mode; report 0 instead of decoding it.
        return 0, None
    if operation_mode == OPERATION_MODE_UNBALANCED:
        return (
            _decode_target_level(room, block.current_level),
            _decode_target_level(room, block.extract_target_level),
        )
    if operation_mode == OPERATION_MODE_MANUAL:
        # Measured airflow can lag after writes, so prefer the current
        # target in the status map when it is plausible.
        target_level = _decode_target_level(room, block.current_level)
        if target_level is not None:
            return target_level, None
    # Quick modes, sensor control, or an unknown mode carry no balanced target register.
    return derive_balanced_airflow(state.extract_air_flow, state.supply_air_flow), None


def _decode_target_level(room: RoomConfig, raw_level: int) -> int | None:
    """Decode a raw 0..200 target or app ``201..210`` (``200 + airflow / 10``) value."""

    if raw_level < 0:
        return None
    if raw_level <= RAW_AIRFLOW_MAX:
        return scale_raw_level_to_airflow(room, raw_level)
    if raw_level <= _APP_UNBALANCED_PRESET_MAX:
        return min(
            (raw_level - APP_UNBALANCED_PRESET_BASE) * 10,
            profile_max_airflow(room.profile),
        )
    return None


def _decode_operation_mode(mode_value: int, current_value: int) -> str | None:
    if mode_value == MODE_SENSOR_CONTROL:
        if current_value == MODE_TEMPERATURE_PROGRAM_VALUE:
            return OPERATION_MODE_TEMPERATURE_PROGRAM
        normalized = MODE_STATUS_SENSOR_MODE_TO_RAW_VALUE.get(current_value, current_value)
        return RAW_VALUE_TO_SENSOR_MODE.get(normalized)
    if mode_value == MODE_MANUAL:
        if current_value == PRESET_MODE_CODE_INTERVAL:
            return OPERATION_MODE_INTERVAL
        if current_value == PRESET_MODE_CODE_NIGHT:
            return OPERATION_MODE_NIGHT_VENTILATION
    return _DIRECT_OPERATION_MODES.get(mode_value)


def _decode_preset_mode(block: ModeRead) -> str | None:
    """Return the base quick mode from a status read that does not report intensive."""

    if block.mode == MODE_MANUAL:
        return RAW_CODE_TO_PRESET_MODE.get(block.current_level)
    if block.mode == MODE_UNBALANCED:
        if block.current_level == 0 and block.extract_target_level > APP_UNBALANCED_PRESET_BASE:
            return PRESET_MODE_EXTRACT_ONLY
        if block.extract_target_level == 0 and block.current_level > APP_UNBALANCED_PRESET_BASE:
            return PRESET_MODE_SUPPLY_ONLY
    return None


def _mode_status_reports_intensive(block: ModeRead) -> bool:
    """Return whether the read-only mode map reports an intensive override.

    Hardware units report ``41100..41102 = 0/0/0`` together with
    ``41103..41104 = 3/227`` for Modbus-, app-, and keypad-started intensive;
    ``3/227`` in the base slots is the community decode.
    """

    if block.mode == MODE_MANUAL and block.current_level == PRESET_MODE_CODE_INTENSIVE:
        return True
    return (
        block.mode == 0
        and block.current_level == 0
        and block.override_mode == MODE_MANUAL
        and block.override_current_level == PRESET_MODE_CODE_INTENSIVE
    )


def _mode_status_reports_external_override(block: ModeRead) -> bool:
    """Return whether ``41100..41101 = 0/0`` reports a non-intensive override."""

    return (
        block.mode == 0 and block.current_level == 0 and not _mode_status_reports_intensive(block)
    )
