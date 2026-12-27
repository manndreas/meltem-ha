"""Send single requests to one unit and print the answer or exception class with latency.

Without request options it reads current mode status at 41100 x3, followed by
the write-side mode registers for comparison.
Failed requests do not stop the remaining requests, but make the exit code 1.
"""

from __future__ import annotations

import argparse
import math
import time
from collections import Counter
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, field
from typing import Final, Protocol

from modbus_connection import ModbusConnectionError, ModbusError

from tools._link import (
    ModbusReader,
    check_read_allowed,
    elapsed_ms,
    open_link,
    parse_register_range,
    run,
    sleep_interval,
    tool_parser,
)

DEFAULT_READS: Final = ("41100:3", "41120:5", "41120:2", "41121:1", "41122:1")
INPUT_PREFIX: Final = "input:"
MAX_REGISTERS_PER_REQUEST: Final = 125
DIAGNOSTICS_SUBFUNCTION: Final = 0
DIAGNOSTICS_QUERY_DATA: Final = 0x1234
_MIN_LABEL_WIDTH: Final = 14


class ModbusRequestUnit(ModbusReader, Protocol):
    """The optional request methods supported by the raw-request CLI."""

    def diagnostics(self, sub_function: int, data: int) -> Awaitable[int]: ...

    def report_server_id(self) -> Awaitable[bytes]: ...

    def read_device_identification(self) -> Awaitable[dict[int, bytes]]: ...


@dataclass(frozen=True, slots=True)
class Request:
    label: str
    send: Callable[[ModbusRequestUnit], Awaitable[object]]
    read_span: tuple[int, int] | None = None


@dataclass(slots=True)
class Tally:
    ok: int = 0
    errors: Counter[str] = field(default_factory=Counter)
    total_ms: float = 0.0


def parse_read(value: str) -> Request:
    """Parse ``start:count`` or ``start-end``; an ``input:`` prefix reads with 0x04."""

    if not isinstance(value, str):
        raise argparse.ArgumentTypeError(f"invalid register read {value!r}")
    cleaned = value.strip()
    is_input = cleaned[: len(INPUT_PREFIX)].lower() == INPUT_PREFIX
    range_text = cleaned[len(INPUT_PREFIX) :] if is_input else cleaned
    if is_input and range_text != range_text.lstrip():
        raise argparse.ArgumentTypeError(f"invalid register range {value!r}")
    start, end = parse_register_range(range_text)
    count = end - start + 1
    if count > MAX_REGISTERS_PER_REQUEST:
        raise argparse.ArgumentTypeError(
            f"cannot read {count} registers in one request; "
            f"Modbus allows at most {MAX_REGISTERS_PER_REQUEST}"
        )
    if is_input:
        return Request(
            f"in {start} x{count}",
            lambda unit: unit.read_input_registers(start, count),
            read_span=(start, count),
        )
    return Request(
        f"{start} x{count}",
        lambda unit: unit.read_holding_registers(start, count),
        read_span=(start, count),
    )


def parse_rounds(value: str) -> int:
    """Parse ``--rounds`` as an ASCII positive decimal integer (>= 1)."""

    part = value.strip() if isinstance(value, str) else ""
    if not (part and part.isascii() and part.isdigit()):
        raise argparse.ArgumentTypeError(f"invalid round count {value!r}; expected an integer >= 1")
    rounds = int(part)
    if rounds < 1:
        raise argparse.ArgumentTypeError("must be >= 1")
    return rounds


def parse_interval(value: str) -> float:
    """Parse ``--interval`` as an ASCII non-negative finite number of seconds."""

    err_msg = f"invalid interval {value!r}; expected a finite number >= 0"
    part = value.strip() if isinstance(value, str) else ""
    if not part or not part.isascii() or "_" in part or part.startswith(("+", "-")):
        raise argparse.ArgumentTypeError(err_msg)
    try:
        interval = float(part)
    except ValueError as err:
        raise argparse.ArgumentTypeError(err_msg) from err
    if not math.isfinite(interval):
        raise argparse.ArgumentTypeError(err_msg)
    return interval


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = tool_parser(
        "Send single requests to one Meltem unit and time the answers.", slave=True
    )
    parser.add_argument(
        "--read",
        dest="reads",
        action="append",
        type=parse_read,
        default=[],
        help=(
            f"Holding registers as start:count or start-end (1..{MAX_REGISTERS_PER_REQUEST} "
            "registers), input registers with an 'input:' prefix. Repeatable, sent in this order."
        ),
    )
    parser.add_argument(
        "--diagnostics",
        action="store_true",
        help="Function 0x08 sub-function 0 (return query data) with 0x1234.",
    )
    parser.add_argument(
        "--server-id", action="store_true", help="Function 0x11 (report server ID)."
    )
    parser.add_argument(
        "--device-id",
        action="store_true",
        help="Function 0x2B/0x0E (read device identification).",
    )
    parser.add_argument(
        "--rounds",
        type=parse_rounds,
        default=1,
        help="Number of rounds to run (>= 1, default: %(default)s).",
    )
    parser.add_argument(
        "--interval",
        type=parse_interval,
        default=0.0,
        help="Seconds from the start of one round to the start of the next (>= 0).",
    )
    return parser.parse_args(argv)


def build_requests(args: argparse.Namespace) -> list[Request]:
    requests = list(args.reads or ())
    if args.diagnostics:
        requests.append(
            Request(
                f"diag 0x{DIAGNOSTICS_QUERY_DATA:04X}",
                lambda unit: unit.diagnostics(DIAGNOSTICS_SUBFUNCTION, DIAGNOSTICS_QUERY_DATA),
            )
        )
    if args.server_id:
        requests.append(Request("server id", lambda unit: unit.report_server_id()))
    if args.device_id:
        requests.append(Request("device id", lambda unit: unit.read_device_identification()))
    return requests or [parse_read(value) for value in DEFAULT_READS]


def validate_requests(slave: int, requests: Sequence[Request]) -> None:
    """Reject forbidden register reads before opening the gateway link."""

    for request in requests:
        if request.read_span is not None:
            address, count = request.read_span
            check_read_allowed(slave, address, count)


def _format_result(result: object) -> str:
    """Format a successful Modbus response for terminal output."""

    if isinstance(result, int) and not isinstance(result, bool):
        return f"{result} (0x{result:04X})"
    return str(result)


def _format_error(err: ModbusError) -> str:
    """Format a Modbus error class and optional detail message."""

    detail = str(err)
    return f"{type(err).__name__}: {detail}" if detail else type(err).__name__


async def _run_request(
    unit: ModbusRequestUnit,
    request: Request,
    tally: Tally,
    *,
    label_width: int,
) -> None:
    """Send one request, record its outcome and latency, and print one line."""

    start = time.perf_counter()
    try:
        raw_result = await request.send(unit)
    except ModbusConnectionError:
        raise
    except ModbusError as err:
        latency_ms = elapsed_ms(start)
        tally.errors[type(err).__name__] += 1
        formatted = _format_error(err)
    else:
        latency_ms = elapsed_ms(start)
        tally.ok += 1
        formatted = _format_result(raw_result)
    tally.total_ms += latency_ms
    print(f"  {request.label:<{label_width}} {latency_ms:7.1f} ms  {formatted}", flush=True)


def _print_summary(
    requests: Sequence[Request],
    tallies: Sequence[Tally],
    *,
    rounds: int,
    label_width: int,
) -> None:
    """Print per-request success counts, total latencies, and error counts."""

    print()
    print("summary:")
    for request, tally in zip(requests, tallies, strict=True):
        errors = " ".join(f"{name}={count}" for name, count in sorted(tally.errors.items()))
        print(
            f"  {request.label:<{label_width}} ok={tally.ok}/{rounds}  "
            f"total={tally.total_ms:.1f} ms  {errors}".rstrip()
        )


async def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)
    port: str = args.port
    slave: int = args.slave
    rounds: int = args.rounds
    interval: float = args.interval
    requests = build_requests(args)
    validate_requests(slave, requests)
    tallies = [Tally() for _ in requests]
    label_width = max(
        _MIN_LABEL_WIDTH,
        max((len(request.label) for request in requests), default=0),
    )

    async with open_link(port) as link:
        unit = link.for_unit(slave)
        for round_number in range(1, rounds + 1):
            round_start = time.monotonic()
            if rounds > 1:
                print(f"round {round_number}/{rounds}", flush=True)
            for request, tally in zip(requests, tallies, strict=True):
                await _run_request(unit, request, tally, label_width=label_width)
            if round_number < rounds and interval > 0:
                await sleep_interval(round_start, interval)

    _print_summary(requests, tallies, rounds=rounds, label_width=label_width)
    return 1 if any(tally.errors for tally in tallies) else 0


if __name__ == "__main__":
    run(main)
