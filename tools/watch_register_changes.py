"""Watch Meltem register ranges and print only changes.

This is intended for app-vs-Modbus comparison work: start the watcher, change
something in the Meltem app, and look for register ranges that moved.
"""

from __future__ import annotations

import argparse
import math
import time
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Final

from modbus_connection import ModbusConnectionError, ModbusError, ModbusExceptionError

from tools._link import (
    MAX_REGISTERS_PER_READ,
    ModbusReader,
    check_read_allowed,
    open_link,
    parse_register_range,
    run,
    sleep_interval,
    tool_parser,
)

DEFAULT_INTERVAL: Final = 1.0
_MAX_REGISTER_ADDRESS: Final = 0xFFFF


@dataclass(frozen=True, slots=True)
class RegisterRange:
    """One contiguous holding-register read window."""

    start: int
    count: int

    def __post_init__(self) -> None:
        if isinstance(self.start, bool) or not isinstance(self.start, int):
            raise ValueError(f"start must be an integer, got {self.start!r}")
        if isinstance(self.count, bool) or not isinstance(self.count, int):
            raise ValueError(f"count must be an integer, got {self.count!r}")
        if not 1 <= self.count <= MAX_REGISTERS_PER_READ:
            raise ValueError(
                f"count must be between 1 and {MAX_REGISTERS_PER_READ}, got {self.count}"
            )
        if not 0 <= self.start <= self.end <= _MAX_REGISTER_ADDRESS:
            raise ValueError(
                f"register range {self.start}..{self.end} must stay within "
                f"0..{_MAX_REGISTER_ADDRESS}"
            )

    @property
    def end(self) -> int:
        return self.start + self.count - 1

    @property
    def label(self) -> str:
        return f"{self.start}..{self.end}"


@dataclass(frozen=True, slots=True)
class RangeReading:
    """Outcome of one holding-register range read."""

    values: tuple[int, ...] | None
    error_key: str | None = None
    error_detail: str | None = None

    @property
    def state_key(self) -> tuple[int, ...] | str | None:
        """Stable comparison key so repeated identical values or errors do not spam output."""

        return self.values if self.values is not None else self.error_key


DEFAULT_RANGES: Final[tuple[RegisterRange, ...]] = (
    RegisterRange(41016, 6),
    RegisterRange(41120, 3),
    RegisterRange(41132, 1),
    RegisterRange(42000, 10),
)


def parse_range(value: str) -> RegisterRange:
    """Parse one CLI range in either start:count or start-end form."""

    start, end = parse_register_range(value)
    count = end - start + 1
    if count > MAX_REGISTERS_PER_READ:
        raise argparse.ArgumentTypeError(
            f"register range {start}..{end} has {count} registers; "
            f"maximum is {MAX_REGISTERS_PER_READ} per read"
        )
    return RegisterRange(start, count)


def parse_interval(value: str) -> float:
    """Parse a non-negative finite polling interval in seconds."""

    try:
        interval = float(value)
    except ValueError as err:
        raise argparse.ArgumentTypeError(f"invalid interval {value!r}") from err
    if not math.isfinite(interval) or interval < 0:
        raise argparse.ArgumentTypeError("must be a finite number >= 0")
    return 0.0 if interval == 0 else interval


def resolve_ranges(ranges: Sequence[RegisterRange] | None) -> tuple[RegisterRange, ...]:
    """Return deduplicated watched ranges in order, defaulting to ``DEFAULT_RANGES``."""

    if not ranges:
        return DEFAULT_RANGES
    return tuple(dict.fromkeys(ranges))


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = tool_parser("Watch Meltem holding-register ranges and print changes only.", slave=True)
    parser.add_argument(
        "--interval",
        type=parse_interval,
        default=DEFAULT_INTERVAL,
        help="Seconds from the start of one poll round to the start of the next "
        "(default: %(default)s).",
    )
    parser.add_argument(
        "--range",
        dest="ranges",
        action="append",
        metavar="RANGE",
        type=parse_range,
        help=(
            f"Holding-register range to watch, e.g. 41120:3 or 42000-42009 "
            f"(1..{MAX_REGISTERS_PER_READ} registers). Repeatable."
        ),
    )
    return parser.parse_args(argv)


async def read_range(unit: ModbusReader, register_range: RegisterRange) -> RangeReading:
    """Read one holding-register range, classifying transient errors and short replies."""

    try:
        raw_values = await unit.read_holding_registers(register_range.start, register_range.count)
    except ModbusConnectionError:
        raise
    except ModbusError as err:
        error_name = type(err).__name__
        if isinstance(err, ModbusExceptionError) and err.exception_code is not None:
            error_key = f"{error_name}:{int(err.exception_code)}"
        else:
            error_key = error_name
        message = str(err).strip()
        detail = f"{error_name}: {message}" if message else error_name
        return RangeReading(values=None, error_key=error_key, error_detail=detail)

    values = tuple(raw_values)
    if len(values) != register_range.count:
        return RangeReading(
            values=None,
            error_key=f"unexpected_length:{len(values)}",
            error_detail=f"unexpected register count {len(values)}/{register_range.count}",
        )
    return RangeReading(values=values)


def format_change(
    register_range: RegisterRange,
    reading: RangeReading,
    *,
    previous_reading: RangeReading | None,
    last_values: tuple[int, ...] | None,
    stamp: str,
) -> str:
    """Format one timestamped state-change line for terminal output."""

    if reading.values is None:
        detail = f" ({reading.error_detail})" if reading.error_detail else ""
        shown = f"unavailable{detail}"
    else:
        shown = str(list(reading.values))
        if last_values is not None and len(last_values) == len(reading.values):
            diffs = [
                f"{register_range.start + offset}: {old}->{new}"
                for offset, (old, new) in enumerate(zip(last_values, reading.values, strict=True))
                if old != new
            ]
            if diffs:
                shown = f"{shown}  ({', '.join(diffs)})"
            elif previous_reading is not None and previous_reading.values is None:
                shown = f"{shown}  (recovered)"
    return f"{stamp}  {register_range.label:<16} {shown}"


async def poll_round(
    unit: ModbusReader,
    ranges: Sequence[RegisterRange],
    *,
    previous: dict[RegisterRange, RangeReading],
    last_values: dict[RegisterRange, tuple[int, ...]],
) -> None:
    """Poll each watched range once and print any state transition."""

    for register_range in ranges:
        current = await read_range(unit, register_range)
        prior = previous.get(register_range)
        if prior is not None and prior.state_key == current.state_key:
            continue

        prior_values = last_values.get(register_range)
        previous[register_range] = current
        if current.values is not None:
            last_values[register_range] = current.values

        stamp = datetime.now().strftime("%H:%M:%S")
        print(
            format_change(
                register_range,
                current,
                previous_reading=prior,
                last_values=prior_values,
                stamp=stamp,
            ),
            flush=True,
        )


async def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args() if argv is None else parse_args(argv)
    ranges = resolve_ranges(args.ranges)
    # Validate every range before opening the link so forbidden reads never open the port.
    for register_range in ranges:
        check_read_allowed(args.slave, register_range.start, register_range.count)

    previous: dict[RegisterRange, RangeReading] = {}
    last_values: dict[RegisterRange, tuple[int, ...]] = {}

    async with open_link(args.port) as link:
        unit = link.for_unit(args.slave)
        print(f"watching slave {args.slave} on {args.port}")
        print("ranges:")
        for register_range in ranges:
            print(f"  {register_range.label}")
        print("press Ctrl+C to stop")
        print(flush=True)

        while True:
            round_start = time.monotonic()
            await poll_round(unit, ranges, previous=previous, last_values=last_values)
            await sleep_interval(round_start, args.interval)


if __name__ == "__main__":
    run(main)
