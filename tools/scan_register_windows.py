"""Scan Meltem register windows and summarize which ranges are readable.

This helper is intended for reverse-engineering work. It does not diff values;
it builds a quick "heatmap" of which address windows respond at all via Modbus
function 0x03 (holding registers) and/or 0x04 (input registers).
"""

from __future__ import annotations

import argparse
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Final, Literal, TypeIs

from modbus_connection import (
    ModbusConnectionError,
    ModbusError,
    ModbusTimeoutError,
)

from tools._link import (
    MAX_REGISTERS_PER_READ,
    ModbusReader,
    check_read_allowed,
    open_link,
    run,
    tool_parser,
)

type FunctionName = Literal["holding", "input"]
type WindowStatus = Literal["ok", "partial", "error", "none", "empty"]

STATUSES: Final[tuple[WindowStatus, ...]] = ("ok", "partial", "error", "none", "empty")
_FUNCTION_SELECTIONS: Final[dict[str, tuple[FunctionName, ...]]] = {
    "holding": ("holding",),
    "input": ("input",),
    "both": ("holding", "input"),
}
_MIN_REGISTER_ADDRESS: Final = 0
_MAX_REGISTER_ADDRESS: Final = 0xFFFF
_SAMPLE_PREVIEW_LIMIT: Final = 6


@dataclass(frozen=True, slots=True)
class WindowResult:
    start: int
    end: int
    function_name: FunctionName
    status: WindowStatus
    values_seen: int
    sample: tuple[int, ...]
    detail: str = ""


def _is_strict_int(value: object) -> TypeIs[int]:
    """Return True for ``int`` values excluding ``bool``."""
    return isinstance(value, int) and not isinstance(value, bool)


def _parse_ascii_uint(value: str, *, name: str) -> int:
    """Parse a non-empty ASCII decimal unsigned integer without signs or underscores."""
    part = value.strip()
    if not part or not part.isascii() or not part.isdigit():
        raise argparse.ArgumentTypeError(
            f"invalid {name} {value!r}; expected a non-negative integer"
        )
    try:
        return int(part)
    except ValueError as err:
        raise argparse.ArgumentTypeError(
            f"invalid {name} {value!r}; expected a non-negative integer"
        ) from err


def _parse_register_address(value: str) -> int:
    address = _parse_ascii_uint(value, name="register address")
    if not _MIN_REGISTER_ADDRESS <= address <= _MAX_REGISTER_ADDRESS:
        raise argparse.ArgumentTypeError(
            f"register address {address} must be between "
            f"{_MIN_REGISTER_ADDRESS} and {_MAX_REGISTER_ADDRESS}"
        )
    return address


def _parse_window_size(value: str) -> int:
    window = _parse_ascii_uint(value, name="window size")
    if not 1 <= window <= MAX_REGISTERS_PER_READ:
        raise argparse.ArgumentTypeError(
            f"window size {window} must be between 1 and {MAX_REGISTERS_PER_READ}"
        )
    return window


def _parse_step_size(value: str) -> int:
    step = _parse_ascii_uint(value, name="step size")
    if step <= 0:
        raise argparse.ArgumentTypeError("step size must be > 0")
    return step


def _normalize_function(value: str) -> str:
    return value.strip().lower()


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = tool_parser("Scan readable Meltem register windows.", slave=True)
    parser.add_argument(
        "--start",
        type=_parse_register_address,
        required=True,
        help="First register address to scan (0..65535).",
    )
    parser.add_argument(
        "--end",
        type=_parse_register_address,
        required=True,
        help="Last register address to scan, inclusive (0..65535).",
    )
    parser.add_argument(
        "--window",
        type=_parse_window_size,
        default=MAX_REGISTERS_PER_READ,
        help=f"Registers to probe per request window, 1 to {MAX_REGISTERS_PER_READ}.",
    )
    parser.add_argument(
        "--step",
        type=_parse_step_size,
        default=None,
        help="Address step between windows. Defaults to --window.",
    )
    parser.add_argument(
        "--function",
        type=_normalize_function,
        choices=tuple(_FUNCTION_SELECTIONS),
        default="both",
        help="Modbus register function to scan: holding (0x03), input (0x04), or both.",
    )
    output_filter = parser.add_mutually_exclusive_group()
    output_filter.add_argument(
        "--show-ok",
        action="store_true",
        help="Print all windows, including successful ones (default omits 'ok' rows).",
    )
    output_filter.add_argument(
        "--only-ok",
        action="store_true",
        help="Print only successful ('ok') windows.",
    )
    args = parser.parse_args(argv)
    if args.end < args.start:
        parser.error("--end must be >= --start")
    if args.step is None:
        args.step = args.window
    return args


def _validate_address_range(start: int, end: int) -> None:
    if not _is_strict_int(start) or not _is_strict_int(end):
        raise ValueError(f"register range bounds must be integers, got {start!r}..{end!r}")
    if not _MIN_REGISTER_ADDRESS <= start <= _MAX_REGISTER_ADDRESS or not (
        _MIN_REGISTER_ADDRESS <= end <= _MAX_REGISTER_ADDRESS
    ):
        raise ValueError(
            f"register range {start}..{end} must be between "
            f"{_MIN_REGISTER_ADDRESS} and {_MAX_REGISTER_ADDRESS}"
        )
    if end < start:
        raise ValueError(f"register range end ({end}) must be >= start ({start})")


def plan_windows(
    start: int,
    end: int,
    *,
    window: int,
    step: int,
) -> tuple[tuple[int, int], ...]:
    """Return inclusive ``(window_start, window_end)`` spans covering ``start..end``."""
    _validate_address_range(start, end)
    if not _is_strict_int(window) or not 1 <= window <= MAX_REGISTERS_PER_READ:
        raise ValueError(f"window ({window!r}) must be between 1 and {MAX_REGISTERS_PER_READ}")
    if not _is_strict_int(step) or step <= 0:
        raise ValueError(f"step ({step!r}) must be > 0")
    return tuple(
        (window_start, min(end, window_start + window - 1))
        for window_start in range(start, end + 1, step)
    )


def should_print_result(result: WindowResult, *, show_ok: bool, only_ok: bool) -> bool:
    """Return whether one scanned window should be printed for the active filter."""
    if show_ok and only_ok:
        raise ValueError("show_ok and only_ok are mutually exclusive")
    if only_ok:
        return result.status == "ok"
    if show_ok:
        return True
    return result.status != "ok"


def _validate_window_bounds(start: int, end: int) -> int:
    _validate_address_range(start, end)
    count = end - start + 1
    if count > MAX_REGISTERS_PER_READ:
        raise ValueError(
            f"window {start}..{end} requests {count} registers, "
            f"exceeding the maximum of {MAX_REGISTERS_PER_READ}"
        )
    return count


async def read_window(
    unit: ModbusReader,
    *,
    start: int,
    end: int,
    function_name: FunctionName,
) -> WindowResult:
    """Probe one inclusive register window and classify the unit's response."""
    count = _validate_window_bounds(start, end)
    if function_name == "holding":
        read_fn = unit.read_holding_registers
    elif function_name == "input":
        read_fn = unit.read_input_registers
    else:
        raise ValueError(
            f"unsupported Modbus function {function_name!r}; expected 'holding' or 'input'"
        )

    values: tuple[int, ...] = ()
    detail = ""
    try:
        values = tuple(await read_fn(start, count))
    except ModbusConnectionError:
        raise
    except ModbusTimeoutError:
        status: WindowStatus = "none"
    except ModbusError as err:
        status = "error"
        detail = type(err).__name__
    else:
        if not values:
            status = "empty"
        else:
            status = "ok" if len(values) >= count else "partial"

    return WindowResult(
        start=start,
        end=end,
        function_name=function_name,
        status=status,
        values_seen=len(values),
        sample=values[:_SAMPLE_PREVIEW_LIMIT],
        detail=detail,
    )


def format_result(result: WindowResult) -> str:
    """Format one scanned window as a single aligned output line."""
    sample_text = list(result.sample)
    line = (
        f"{result.function_name:<7} {result.start:>5}..{result.end:<5} "
        f"{result.status:<7} values={result.values_seen:<3} sample={sample_text}"
    )
    if result.detail:
        return f"{line} detail={result.detail}"
    return line


async def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)
    function_names = _FUNCTION_SELECTIONS[args.function]
    windows = plan_windows(args.start, args.end, window=args.window, step=args.step)
    # Validate every planned window before opening the link so a forbidden scan sends nothing.
    for window_start, window_end in windows:
        check_read_allowed(args.slave, window_start, window_end - window_start + 1)

    totals: dict[FunctionName, Counter[WindowStatus]] = {name: Counter() for name in function_names}

    async with open_link(args.port) as link:
        unit = link.for_unit(args.slave)
        print(
            f"scanning slave {args.slave} on {args.port.strip()} "
            f"from {args.start} to {args.end} "
            f"window={args.window} step={args.step} function={args.function}",
            flush=True,
        )
        print(flush=True)

        for window_start, window_end in windows:
            for function_name in function_names:
                result = await read_window(
                    unit,
                    start=window_start,
                    end=window_end,
                    function_name=function_name,
                )
                totals[function_name][result.status] += 1
                if should_print_result(
                    result,
                    show_ok=args.show_ok,
                    only_ok=args.only_ok,
                ):
                    print(format_result(result), flush=True)

    print()
    print("summary:")
    for function_name in function_names:
        counts = " ".join(f"{status}={totals[function_name][status]:<3}" for status in STATUSES)
        print(f"  {function_name:<7} {counts}".rstrip())
    return 0


if __name__ == "__main__":
    run(main)
