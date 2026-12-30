"""Run the integration client against the gateway and count the requests per unit.

Every request is counted, including the retries of the transport policy. For
custom test scripts, ``import tools.count_requests as cr`` and combine
``cr.counting_client`` with the integration building blocks in ``cr.bil``.
"""

from __future__ import annotations

import argparse
import csv
import io
import math
import time
from collections import Counter
from collections.abc import Awaitable, Callable, Iterator, Mapping, Sequence
from contextlib import contextmanager, suppress
from dataclasses import dataclass, fields
from datetime import datetime
from pathlib import Path
from types import MappingProxyType
from typing import Final, Protocol, TypeIs, cast

from modbus_connection import ModbusConnectionError, ModbusUnit
from modbus_connection.tmodbus import ModbusConnection

import tools._integration as bil
from tools._link import (
    ForbiddenReadError,
    ForbiddenWriteError,
    elapsed_ms,
    parse_addresses,
    run,
    sleep_interval,
    tool_parser,
)

# Valid Modbus unit addresses for rooms: 0 is broadcast, 1 is the gateway.
_MIN_ROOM_SLAVE: Final = 2
_MAX_ROOM_SLAVE: Final = 247
_COUNTED_METHOD_PREFIXES: Final = ("read_", "write_", "mask_write_")

PLANS: Final[Mapping[str, bil.RefreshPlan]] = MappingProxyType(
    {**bil.SCHEDULER_PLANS, "full": bil.RefreshPlan()}
)
CSV_HEADER: Final[tuple[str, ...]] = ("time", "slave", "plan", "result", "requests", "latency_ms")


class CsvRowWriter(Protocol):
    """Minimal CSV row writer interface matching ``csv.writer``."""

    def writerow(self, row: Sequence[object], /) -> object: ...


def _is_strict_int(value: object) -> TypeIs[int]:
    """Return True for ``int`` values excluding ``bool``."""

    return isinstance(value, int) and not isinstance(value, bool)


def _format_error(err: Exception) -> str:
    """Format an exception with its class name and optional detail message."""

    message = str(err)
    return f"{type(err).__name__}: {message}" if message else type(err).__name__


class CountingUnit:
    """Unit wrapper that counts read and write requests per slave."""

    counts: Counter[int] = Counter()

    def __init__(self, unit: ModbusUnit, slave: int, *, counts: Counter[int] | None = None) -> None:
        self._unit = unit
        self._slave = slave
        self._counts = CountingUnit.counts if counts is None else counts

    async def read_holding_registers(self, address: int, count: int) -> list[int]:
        self._counts[self._slave] += 1
        return await self._unit.read_holding_registers(address, count)

    async def write_register(self, address: int, value: int) -> None:
        self._counts[self._slave] += 1
        await self._unit.write_register(address, value)

    def __getattr__(self, name: str) -> object:
        attr: object = getattr(self._unit, name)
        if not (callable(attr) and name.startswith(_COUNTED_METHOD_PREFIXES)):
            return attr

        async def counted(*args: object, **kwargs: object) -> object:
            self._counts[self._slave] += 1
            result = attr(*args, **kwargs)
            if not isinstance(result, Awaitable):
                raise TypeError(f"Expected awaitable from {name!r}, got {type(result).__name__}")
            return await result

        return counted


def counting_client(
    link: ModbusConnection, port: str, *, counts: Counter[int] | None = None
) -> bil.MeltemModbusClient:
    """Return an integration client whose requests land in ``counts`` (or ``CountingUnit.counts``)."""

    _, timeout = bil.resolve_link_params(port)
    return bil.MeltemModbusClient(
        lambda slave: cast(ModbusUnit, CountingUnit(link.for_unit(slave), slave, counts=counts)),
        port=port,
        timeout=timeout,
    )


@dataclass(frozen=True, slots=True)
class ScheduledPlan:
    name: str
    every: int

    def __post_init__(self) -> None:
        if self.name not in PLANS:
            raise ValueError(f"unknown plan {self.name!r}; expected one of: {', '.join(PLANS)}")
        if not _is_strict_int(self.every) or self.every < 1:
            raise ValueError(f"plan interval must be an integer >= 1, got {self.every!r}")


def _parse_ascii_uint(value: str, *, error_message: str, strip: bool = True) -> int:
    """Parse a non-empty ASCII decimal unsigned integer without signs or underscores."""

    if not isinstance(value, str):
        raise argparse.ArgumentTypeError(error_message)
    part = value.strip() if strip else value
    if not (part and part.isascii() and part.isdigit()):
        raise argparse.ArgumentTypeError(error_message)
    try:
        return int(part)
    except ValueError as err:
        raise argparse.ArgumentTypeError(error_message) from err


def parse_plan(value: str) -> ScheduledPlan:
    """Parse ``NAME`` or ``NAME/EVERY``, which runs the plan in every EVERY-th round."""

    usage = f"use NAME or NAME/EVERY (EVERY >= 1) with NAME one of: {', '.join(PLANS)}"
    if not isinstance(value, str):
        raise argparse.ArgumentTypeError(usage)
    name, separator, every_text = value.strip().partition("/")
    if name not in PLANS:
        raise argparse.ArgumentTypeError(usage)
    if not separator:
        return ScheduledPlan(name, 1)
    every = _parse_ascii_uint(every_text, error_message=usage, strip=False)
    if every < 1:
        raise argparse.ArgumentTypeError(usage)
    return ScheduledPlan(name, every)


def parse_room_slave(value: str) -> int:
    """Parse one room Modbus slave address in the valid 2..247 range."""

    err_msg = (
        f"invalid room slave address {value!r}; "
        f"expected an integer between {_MIN_ROOM_SLAVE} and {_MAX_ROOM_SLAVE}"
    )
    slave = _parse_ascii_uint(value, error_message=err_msg)
    if not _MIN_ROOM_SLAVE <= slave <= _MAX_ROOM_SLAVE:
        raise argparse.ArgumentTypeError(
            f"room slave address {slave} must be between {_MIN_ROOM_SLAVE} and {_MAX_ROOM_SLAVE}"
        )
    return slave


def parse_room_slaves(value: str) -> list[int]:
    """Parse a comma-separated list of room Modbus slave addresses (2..247)."""

    addresses = parse_addresses(value)
    for slave in addresses:
        if slave < _MIN_ROOM_SLAVE:
            raise argparse.ArgumentTypeError(
                f"room slave address {slave} must be between "
                f"{_MIN_ROOM_SLAVE} and {_MAX_ROOM_SLAVE}"
            )
    return addresses


def parse_positive_int(value: str) -> int:
    """Parse an ASCII positive decimal integer (>= 1)."""

    err_msg = f"invalid integer {value!r}; expected an integer >= 1"
    parsed = _parse_ascii_uint(value, error_message=err_msg)
    if parsed < 1:
        raise argparse.ArgumentTypeError(err_msg)
    return parsed


def parse_interval(value: str) -> float:
    """Parse ``--interval`` as an ASCII non-negative finite number of seconds."""

    err_msg = f"invalid interval {value!r}; expected a finite number >= 0"
    if not isinstance(value, str):
        raise argparse.ArgumentTypeError(err_msg)
    part = value.strip()
    if not part or not part.isascii() or "_" in part or part.startswith(("+", "-")):
        raise argparse.ArgumentTypeError(err_msg)
    try:
        interval = float(part)
    except ValueError as err:
        raise argparse.ArgumentTypeError(err_msg) from err
    if not math.isfinite(interval):
        raise argparse.ArgumentTypeError(err_msg)
    return interval


def parse_csv_path(value: str) -> Path:
    """Parse ``--csv`` as a non-empty file path."""

    if not isinstance(value, str) or not value.strip():
        raise argparse.ArgumentTypeError("--csv path must not be empty")
    return Path(value)


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = tool_parser("Run the integration client against a Meltem gateway and count requests.")
    parser.add_argument(
        "--plan",
        dest="plans",
        action="append",
        type=parse_plan,
        help=(
            f"Refresh plan ({', '.join(PLANS)}), optionally NAME/EVERY to run it only "
            "in every EVERY-th round, e.g. temperatures/6. Repeatable; default: airflow."
        ),
    )
    parser.add_argument(
        "--rounds",
        type=parse_positive_int,
        default=1,
        help="Number of rounds to run (>= 1, default: %(default)s).",
    )
    parser.add_argument(
        "--interval",
        type=parse_interval,
        default=10.0,
        help=(
            "Seconds from the start of one round to the start of the next "
            "(>= 0, default: %(default)s)."
        ),
    )
    parser.add_argument(
        "--slaves",
        type=parse_room_slaves,
        help=(
            f"Comma-separated room slave addresses ({_MIN_ROOM_SLAVE}..{_MAX_ROOM_SLAVE}) to poll; "
            "default: all discovered units."
        ),
    )
    parser.add_argument(
        "--ghost",
        type=parse_room_slave,
        help=(
            f"Also poll this unconfigured address ({_MIN_ROOM_SLAVE}..{_MAX_ROOM_SLAVE}) "
            "as an ii_plain room."
        ),
    )
    parser.add_argument(
        "--profile",
        action="append",
        type=bil.parse_profile,
        default=[],
        help="SLAVE=PROFILE, e.g. 3=s_plain for an M-WRG-S. Repeatable.",
    )
    parser.add_argument(
        "--show-state",
        action="store_true",
        help="Print the decoded room state after every job.",
    )
    parser.add_argument(
        "--diagnostics-every",
        type=parse_positive_int,
        default=1,
        help=(
            "Print the transport diagnostics and request counts every N rounds "
            "(>= 1, default: %(default)s)."
        ),
    )
    parser.add_argument(
        "--csv",
        type=parse_csv_path,
        help="Also append one line per job to this file.",
    )
    return parser.parse_args(argv)


def describe(state: bil.RoomState) -> str:
    """Return the known values of a room state, without the read health."""

    return " ".join(
        f"{field.name}={value}"
        for field in fields(state)
        if field.name != "group_read_health" and (value := getattr(state, field.name)) is not None
    )


def _select_rooms(
    discovered: Sequence[bil.RoomConfig],
    *,
    slaves: Sequence[int] | None,
    ghost: int | None,
) -> list[bil.RoomConfig]:
    """Filter discovered rooms by ``slaves`` and optionally append an unconfigured ``ghost``."""

    if slaves:
        allowed_slaves = set(slaves)
        selected = [room for room in discovered if room.slave in allowed_slaves]
    else:
        selected = list(discovered)
    if ghost is not None:
        if any(room.slave == ghost for room in selected):
            raise ValueError(f"--ghost slave {ghost} is already in the polled rooms")
        selected.append(bil.RoomConfig(key="ghost", name="Ghost", profile="ii_plain", slave=ghost))
    return selected


@contextmanager
def _open_csv_writer(
    path: Path,
) -> Iterator[tuple[CsvRowWriter, Callable[[], None]]]:
    """Open ``path`` in append mode, writing and flushing ``CSV_HEADER`` if empty."""

    with path.open("a", newline="", encoding="utf-8") as csv_file:
        writer = csv.writer(csv_file)
        is_empty = not csv_file.seekable() or csv_file.seek(0, io.SEEK_END) == 0
        if is_empty:
            writer.writerow(CSV_HEADER)
            csv_file.flush()
        yield writer, csv_file.flush


async def run_job(
    client: bil.MeltemModbusClient,
    room: bil.RoomConfig,
    previous: bil.RoomState,
    plan_name: str,
    *,
    show_state: bool,
    writer: CsvRowWriter | None,
    counts: Counter[int] | None = None,
    flush_csv: Callable[[], None] | None = None,
) -> bil.RoomState:
    """Read one plan for one room and print requests, latency, and failed groups."""

    plan = PLANS[plan_name]
    request_counts = CountingUnit.counts if counts is None else counts
    requests_before = request_counts[room.slave]
    start = time.perf_counter()
    try:
        state, outcome = await client.read_room(room, previous, plan)
    except (
        bil.MeltemConnectionError,
        ModbusConnectionError,
        ForbiddenReadError,
        ForbiddenWriteError,
    ):
        raise
    except Exception as err:  # noqa: BLE001 - report per-room errors and continue sweep
        state, result = previous, _format_error(err)
    else:
        failures = bil.format_plan_failures(plan, outcome)
        result = "; ".join(failures) or "ok"
    latency_ms = elapsed_ms(start)
    requests = request_counts[room.slave] - requests_before

    print(
        f"  slave {room.slave:>2} {plan_name:<12} {requests:>2} req {latency_ms:7.1f} ms  {result}",
        flush=True,
    )
    if show_state:
        summary = describe(state)
        print(f"    {summary}" if summary else "    (no values)", flush=True)
    if writer is not None:
        writer.writerow(
            (
                datetime.now().isoformat(timespec="seconds"),
                room.slave,
                plan_name,
                result,
                requests,
                f"{latency_ms:.1f}",
            )
        )
        if flush_csv is not None:
            flush_csv()
    return state


async def poll(
    args: argparse.Namespace,
    link: ModbusConnection,
    writer: CsvRowWriter | None = None,
    *,
    rooms: Sequence[bil.RoomConfig] | None = None,
    flush_csv: Callable[[], None] | None = None,
) -> None:
    """Discover the rooms (unless pre-discovered), then run the scheduled plans."""

    if rooms is None:
        discovered = await bil.discover_rooms(link, args.port, dict(args.profile))
        bil.print_rooms(discovered)
        selected_rooms = _select_rooms(discovered, slaves=args.slaves, ghost=args.ghost)
    else:
        selected_rooms = list(rooms)
    print(flush=True)

    plans: Sequence[ScheduledPlan] = args.plans or (ScheduledPlan("airflow", 1),)
    counts: Counter[int] = Counter()
    client = counting_client(link, args.port, counts=counts)
    states = {room.key: bil.RoomState() for room in selected_rooms}
    try:
        for round_number in range(1, args.rounds + 1):
            round_start = time.monotonic()
            print(f"round {round_number}/{args.rounds} {datetime.now():%H:%M:%S}", flush=True)
            for plan in plans:
                if (round_number - 1) % plan.every:
                    continue
                for room in selected_rooms:
                    states[room.key] = await run_job(
                        client,
                        room,
                        states[room.key],
                        plan.name,
                        show_state=args.show_state,
                        writer=writer,
                        counts=counts,
                        flush_csv=flush_csv,
                    )
            if round_number % args.diagnostics_every == 0 or round_number == args.rounds:
                print(f"  transport: {client.transport_diagnostics()}", flush=True)
                print(f"  requests:  {dict(sorted(counts.items()))}", flush=True)
            if round_number < args.rounds and args.interval > 0:
                await sleep_interval(round_start, args.interval)
    finally:
        client.shutdown()


async def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)
    link = bil.open_connection(args.port)
    try:
        discovered = await bil.discover_rooms(link, args.port, dict(args.profile))
        bil.print_rooms(discovered)
        try:
            rooms = _select_rooms(discovered, slaves=args.slaves, ghost=args.ghost)
        except ValueError as err:
            print(f"ERROR: {err}")
            return 2
        if not rooms:
            if not discovered:
                print("ERROR: no rooms discovered on the gateway")
            else:
                print("ERROR: none of the requested --slaves were discovered on the gateway")
            return 2
        if args.csv is None:
            await poll(args, link, None, rooms=rooms)
        else:
            try:
                with _open_csv_writer(args.csv) as (writer, flush_csv):
                    await poll(args, link, writer, rooms=rooms, flush_csv=flush_csv)
            except OSError as err:
                print(f"ERROR: could not write CSV file {args.csv}: {err}")
                return 2
    finally:
        with suppress(ModbusConnectionError):
            await link.close()
    return 0


if __name__ == "__main__":
    run(main, lost_link_errors=(bil.MeltemConnectionError,))
