"""Run integration-like Meltem polling loops against a local gateway."""

from __future__ import annotations

import argparse
import asyncio
import math
import time
from collections.abc import AsyncIterator, Awaitable, Callable, Mapping, Sequence
from contextlib import asynccontextmanager, suppress
from functools import partial
from typing import Final, TypeIs

from modbus_connection import ModbusConnectionError

from tools._integration import (
    AIRFLOW_PLAN,
    DEFAULT_GAP_SECONDS,
    DEFAULT_MAX_REQUESTS_PER_SECOND,
    MODEL_PROFILES,
    PROFILE_BY_DETECTED_SUFFIX,
    SCHEDULER_PLANS,
    MeltemConnectionError,
    MeltemModbusClient,
    RefreshPlan,
    RoomConfig,
    RoomState,
    const,
    detect_slave_details,
    discover_gateway_nodes,
    discover_rooms,
    format_plan_failures,
    new_transport_policy,
    open_connection,
    parse_profile,
    prepare_unit,
    print_rooms,
    resolve_link_params,
)
from tools._link import (
    ForbiddenReadError,
    ForbiddenWriteError,
    ModbusReader,
    Sample,
    elapsed_ms,
    print_summary,
    read_or_none,
    run,
    tool_parser,
)

__all__ = [
    "AIRFLOW_PLAN",
    "DEFAULT_GAP_SECONDS",
    "DEFAULT_MAX_REQUESTS_PER_SECOND",
    "MODEL_PROFILES",
    "MODES",
    "PROFILE_BY_DETECTED_SUFFIX",
    "SCHEDULER_PLANS",
    "SINGLE_ROOM_MODES",
    "MeltemConnectionError",
    "MeltemModbusClient",
    "RefreshPlan",
    "RoomConfig",
    "RoomState",
    "detect_slave_details",
    "discover_gateway_nodes",
    "discover_rooms",
    "main",
    "new_transport_policy",
    "open_connection",
    "parse_args",
    "parse_profile",
    "prepare_unit",
    "print_rooms",
    "record",
    "resolve_link_params",
    "run_airflow_long_observe",
    "run_cycles",
    "run_mode",
    "run_write_idle_check",
    "run_write_observe",
    "run_write_refresh",
]

SINGLE_ROOM_MODES: Final[tuple[str, ...]] = (
    "write_refresh",
    "write_idle_check",
    "write_observe",
    "airflow_long_observe",
)
MODES: Final[tuple[str, ...]] = ("full", "scheduler", *SINGLE_ROOM_MODES)

_RESTORE_SETTLE_SECONDS: Final = 5.0
_LONG_RESTORE_SETTLE_SECONDS: Final = 10.0
_ABORT_CYCLE_ERRORS: Final[tuple[type[BaseException], ...]] = (
    MeltemConnectionError,
    ModbusConnectionError,
    ForbiddenReadError,
    ForbiddenWriteError,
)


def _is_strict_int(value: object) -> TypeIs[int]:
    """Return True for ``int`` values excluding ``bool``."""

    return isinstance(value, int) and not isinstance(value, bool)


def _format_error(err: BaseException) -> str:
    """Format an exception with its class name and optional detail message."""

    message = str(err)
    return f"{type(err).__name__}: {message}" if message else type(err).__name__


def _validate_int(value: int, *, name: str, minimum: int | None = None) -> None:
    """Validate a strict integer parameter with an optional lower bound."""

    if not _is_strict_int(value):
        raise ValueError(f"{name} must be an integer, got {value!r}")
    if minimum is not None and value < minimum:
        raise ValueError(f"{name} must be >= {minimum}, got {value}")


def _validate_float(value: float, *, name: str, strictly_positive: bool = False) -> None:
    """Validate a finite numeric parameter (>= 0 or > 0)."""

    if (
        isinstance(value, bool)
        or not isinstance(value, (int, float))
        or not math.isfinite(value)
        or (value <= 0 if strictly_positive else value < 0)
    ):
        bound = "> 0" if strictly_positive else ">= 0"
        raise ValueError(f"{name} must be a finite number {bound}, got {value!r}")


def _observation_count(observe_seconds: float, sample_interval: float) -> int:
    """Validate observation timing and return the number of samples to take (>= 1)."""

    _validate_float(observe_seconds, name="observe_seconds")
    _validate_float(sample_interval, name="sample_interval", strictly_positive=True)
    ratio = observe_seconds / sample_interval
    if not math.isfinite(ratio):
        raise ValueError("observe_seconds / sample_interval must be finite")
    return max(1, int(ratio))


def _clamped_target(room: RoomConfig, baseline: int, delta: int) -> int:
    """Compute a balanced airflow target clamped to the room profile's 0..max range."""

    return max(0, min(const.profile_max_airflow(room.profile), baseline + delta))


def record(
    samples: list[Sample],
    slave: int,
    label: str,
    start: float,
    detail: str = "",
    *,
    ok: bool = True,
    status: str | None = None,
) -> None:
    """Append one step timed from ``start`` to ``samples`` and print it."""

    sample = Sample(ok, elapsed_ms(start), detail)
    samples.append(sample)
    status = status or ("OK" if ok else "ERR")
    print(
        f"  unit {slave:>2} {label:<22} {status:<4} {sample.latency_ms:>6.1f} ms  {detail}".rstrip(),
        flush=True,
    )


def _airflow(state: RoomState) -> int | None:
    """Return the target airflow, or the measured supply airflow without a target.

    A target of 0 (unit off) is a valid target, not a missing one.
    """

    return state.target_level if state.target_level is not None else state.supply_air_flow


async def _read_single(unit: ModbusReader, address: int) -> int | None:
    registers = await read_or_none(unit, address, 1)
    return registers[0] if registers else None


async def _read_raw_snapshot(
    unit: ModbusReader, *, detailed: bool = False
) -> dict[str, list[int] | int | None]:
    """Read raw airflow and mode registers for write-experiment diagnostics."""

    flow_block = await read_or_none(unit, const.REGISTER_EXTRACT_AIR_FLOW, 2)
    mode_status = await read_or_none(unit, const.REGISTER_MODE_STATUS, 3)
    if not detailed:
        return {
            "mode_status_41100_41102": mode_status,
            "mode_block_41120_41122": await read_or_none(unit, const.REGISTER_MODE, 3),
            "flow_block_41020_41021": flow_block,
        }
    return {
        "flow_block_41020_41021": flow_block,
        "mode_status_41100_41102": mode_status,
        "mode_41120": await _read_single(unit, const.REGISTER_MODE),
        "current_level_41121": await _read_single(unit, const.REGISTER_CURRENT_LEVEL),
        "extract_target_41122": await _read_single(unit, const.REGISTER_EXTRACT_AIR_TARGET_LEVEL),
        "software_version_40004": await _read_single(unit, const.REGISTER_SOFTWARE_VERSION),
    }


async def run_cycles(
    client: MeltemModbusClient,
    rooms: Sequence[RoomConfig],
    cycles: int,
    plans: Mapping[str, RefreshPlan],
) -> list[Sample]:
    """Read every plan for every room in each cycle, like the integration's scheduler."""

    if not rooms:
        raise ValueError("rooms must not be empty")
    if not plans:
        raise ValueError("plans must not be empty")
    _validate_int(cycles, name="cycles", minimum=1)

    states: dict[str, RoomState] = {}
    samples: list[Sample] = []
    for cycle in range(1, cycles + 1):
        print(f"cycle {cycle}/{cycles}", flush=True)
        for label, plan in plans.items():
            for room in rooms:
                previous = states[room.key] if room.key in states else RoomState()
                start = time.perf_counter()
                try:
                    states[room.key], outcome = await client.read_room(room, previous, plan)
                except _ABORT_CYCLE_ERRORS:
                    raise
                except Exception as err:  # noqa: BLE001 - record per-sample failures without aborting
                    record(samples, room.slave, label, start, _format_error(err), ok=False)
                else:
                    # Only this read's errors count, not old ones of skipped groups.
                    failures = format_plan_failures(plan, outcome)
                    record(samples, room.slave, label, start, "; ".join(failures), ok=not failures)
    return samples


async def _read_baseline(client: MeltemModbusClient, room: RoomConfig) -> int:
    """Read the room's airflow; raise RuntimeError when it cannot be determined."""

    state = await client.read_room_state(room, RoomState(), AIRFLOW_PLAN)
    baseline = _airflow(state)
    if baseline is None:
        raise RuntimeError(f"Could not determine baseline airflow for slave {room.slave}")
    return baseline


async def _timed_write(
    client: MeltemModbusClient,
    room: RoomConfig,
    target: int,
    label: str,
    samples: list[Sample],
) -> None:
    """Write one balanced target and record how long the write sequence took."""

    start = time.perf_counter()
    await client.write_level(room, target)
    record(samples, room.slave, f"{label}_target", start, f"target={target}")


async def _observe(
    samples: list[Sample],
    slave: int,
    read: Callable[[], Awaitable[object]],
    observe_seconds: float,
    sample_interval: float,
) -> None:
    """Call ``read`` every ``sample_interval`` seconds for ``observe_seconds``."""

    count = _observation_count(observe_seconds, sample_interval)
    for index in range(1, count + 1):
        await asyncio.sleep(sample_interval)
        start = time.perf_counter()
        value = await read()
        record(samples, slave, f"observe_{index}", start, str(value), ok=value is not None)


@asynccontextmanager
async def _restore_after_write(
    slave: int, restore: Callable[[], Awaitable[None]]
) -> AsyncIterator[None]:
    """Attempt restoration on every exit without masking an experiment failure."""

    phase_failed = False
    try:
        yield
    except BaseException:
        phase_failed = True
        raise
    finally:
        try:
            await restore()
        except Exception as err:
            print(
                f"ERROR: restoring airflow of slave {slave} failed: {_format_error(err)}",
                flush=True,
            )
            if not phase_failed:
                raise


async def run_write_refresh(
    client: MeltemModbusClient,
    room: RoomConfig,
    delta: int,
    settle_seconds: float,
    poll_interval: float,
    max_polls: int,
) -> list[Sample]:
    """Write one balanced airflow target, poll until applied, then restore."""

    _validate_int(delta, name="delta")
    _validate_float(settle_seconds, name="settle_seconds")
    _validate_float(poll_interval, name="poll_interval")
    _validate_int(max_polls, name="max_polls", minimum=1)

    # Raw reads share the client's rate limit and quarantine, like the integration.
    unit = client.unit_for(room.slave)
    baseline_flow = await _read_baseline(client, room)
    target_flow = _clamped_target(room, baseline_flow, delta)
    samples: list[Sample] = []

    async def write_and_poll(target: int, label: str) -> None:
        await _timed_write(client, room, target, label, samples)
        print(f"  raw after {label}: {await _read_raw_snapshot(unit)}", flush=True)
        if settle_seconds > 0:
            await asyncio.sleep(settle_seconds)
        phase = f"post_{label}"
        for attempt in range(1, max_polls + 1):
            start = time.perf_counter()
            # Start from an empty state so a timed-out or quarantined read cannot
            # falsely confirm against the pre-write baseline.
            airflow = _airflow(await client.read_room_state(room, RoomState(), AIRFLOW_PLAN))
            ok = airflow == target
            record(
                samples,
                room.slave,
                phase,
                start,
                f"poll {attempt}: airflow={airflow} expected={target}",
                ok=ok,
                status=None if ok else "WAIT",
            )
            if ok:
                return
            if attempt < max_polls and poll_interval > 0:
                await asyncio.sleep(poll_interval)
        raise RuntimeError(
            f"{phase} did not reach expected airflow {target} for slave {room.slave}"
        )

    print(
        f"write_refresh slave={room.slave} baseline={baseline_flow} target={target_flow}",
        flush=True,
    )
    print(f"  raw before: {await _read_raw_snapshot(unit)}", flush=True)
    async with _restore_after_write(room.slave, partial(write_and_poll, baseline_flow, "restore")):
        await write_and_poll(target_flow, "write")
    return samples


async def run_write_idle_check(
    client: MeltemModbusClient,
    room: RoomConfig,
    delta: int,
    idle_seconds: float,
) -> list[Sample]:
    """Write once, leave the gateway idle, then read back exactly once."""

    _validate_int(delta, name="delta")
    _validate_float(idle_seconds, name="idle_seconds")

    baseline_flow = await _read_baseline(client, room)
    target_flow = _clamped_target(room, baseline_flow, delta)
    samples: list[Sample] = []

    async def read_back(label: str, expected: int) -> None:
        start = time.perf_counter()
        airflow = _airflow(await client.read_room_state(room, RoomState(), AIRFLOW_PLAN))
        record(
            samples,
            room.slave,
            label,
            start,
            f"airflow={airflow} expected={expected}",
            ok=airflow == expected,
        )

    print(
        f"write_idle_check slave={room.slave} baseline={baseline_flow} "
        f"target={target_flow} idle={idle_seconds}s",
        flush=True,
    )

    async def restore() -> None:
        await _timed_write(client, room, baseline_flow, "restore", samples)
        print(f"  idling for {_RESTORE_SETTLE_SECONDS:.1f}s before final readback", flush=True)
        await asyncio.sleep(_RESTORE_SETTLE_SECONDS)
        await read_back("read_after_restore", baseline_flow)

    async with _restore_after_write(room.slave, restore):
        await _timed_write(client, room, target_flow, "write", samples)
        print(f"  idling for {idle_seconds:.1f}s without reads", flush=True)
        if idle_seconds > 0:
            await asyncio.sleep(idle_seconds)
        await read_back("read_after_idle", target_flow)
    return samples


async def run_write_observe(
    client: MeltemModbusClient,
    room: RoomConfig,
    delta: int,
    observe_seconds: float,
    sample_interval: float,
) -> list[Sample]:
    """Write once, then observe several candidate readback registers over time."""

    _validate_int(delta, name="delta")
    _observation_count(observe_seconds, sample_interval)

    unit = client.unit_for(room.slave)
    snapshot = partial(_read_raw_snapshot, unit, detailed=True)

    before = await snapshot()
    flow_block = before["flow_block_41020_41021"]
    if not isinstance(flow_block, list) or len(flow_block) < 2:
        raise RuntimeError(f"Could not determine baseline airflow for slave {room.slave}")
    baseline_flow = flow_block[1]
    target_flow = _clamped_target(room, baseline_flow, delta)
    samples: list[Sample] = []

    print(
        f"write_observe slave={room.slave} baseline={baseline_flow} target={target_flow} "
        f"observe={observe_seconds}s interval={sample_interval}s",
        flush=True,
    )
    print(f"  snapshot before: {before}", flush=True)

    async def restore() -> None:
        await _timed_write(client, room, baseline_flow, "restore", samples)
        await asyncio.sleep(_RESTORE_SETTLE_SECONDS)
        print(f"  snapshot after restore: {await snapshot()}", flush=True)

    async with _restore_after_write(room.slave, restore):
        await _timed_write(client, room, target_flow, "write", samples)
        await _observe(samples, room.slave, snapshot, observe_seconds, sample_interval)
    return samples


async def run_airflow_long_observe(
    client: MeltemModbusClient,
    room: RoomConfig,
    target: int,
    observe_seconds: float,
    sample_interval: float,
    restore_target: int,
) -> list[Sample]:
    """Write one target, read only airflow sparsely for a longer period, then restore."""

    _validate_int(target, name="target", minimum=0)
    _validate_int(restore_target, name="restore_target", minimum=0)
    _observation_count(observe_seconds, sample_interval)

    read_flow_block = partial(
        read_or_none, client.unit_for(room.slave), const.REGISTER_EXTRACT_AIR_FLOW, 2
    )
    samples: list[Sample] = []

    print(
        f"airflow_long_observe slave={room.slave} target={target} "
        f"observe={observe_seconds}s interval={sample_interval}s restore={restore_target}",
        flush=True,
    )
    print(f"  flow before: {await read_flow_block()}", flush=True)

    async def restore() -> None:
        await _timed_write(client, room, restore_target, "restore", samples)
        await asyncio.sleep(_LONG_RESTORE_SETTLE_SECONDS)
        print(f"  flow after restore: {await read_flow_block()}", flush=True)

    async with _restore_after_write(room.slave, restore):
        await _timed_write(client, room, target, "write", samples)
        await _observe(samples, room.slave, read_flow_block, observe_seconds, sample_interval)
    return samples


async def run_mode(
    args: argparse.Namespace,
    client: MeltemModbusClient,
    rooms: Sequence[RoomConfig],
) -> list[Sample]:
    """Run the experiment that ``--mode`` selects."""

    if args.mode == "full":
        return await run_cycles(client, rooms, args.cycles, {"full_refresh": RefreshPlan()})
    if args.mode == "scheduler":
        return await run_cycles(client, rooms, args.cycles, SCHEDULER_PLANS)
    if args.mode not in SINGLE_ROOM_MODES:
        raise ValueError(f"Unknown mode {args.mode!r}; expected one of: {', '.join(MODES)}")
    if not rooms:
        raise ValueError("rooms must not be empty")
    room_index = args.room_index
    if not _is_strict_int(room_index) or not 1 <= room_index <= len(rooms):
        raise ValueError(f"room_index must be between 1 and {len(rooms)}, got {room_index!r}")

    room = rooms[room_index - 1]
    if args.mode == "write_refresh":
        return await run_write_refresh(
            client,
            room,
            args.delta,
            args.settle_seconds,
            args.poll_interval,
            args.max_polls,
        )
    if args.mode == "write_idle_check":
        return await run_write_idle_check(client, room, args.delta, args.idle_seconds)
    if args.mode == "write_observe":
        return await run_write_observe(
            client, room, args.delta, args.observe_seconds, args.sample_interval
        )
    return await run_airflow_long_observe(
        client,
        room,
        args.target,
        args.observe_seconds,
        args.sample_interval,
        args.restore_target,
    )


def _parse_ascii_uint(text: str) -> int | None:
    """Parse a non-empty ASCII decimal integer without signs, underscores, or Unicode digits."""

    if not (text and text.isascii() and text.isdigit()):
        return None
    try:
        return int(text)
    except ValueError:
        return None


def _parse_uint_at_least(value: str, *, minimum: int) -> int:
    """Parse an ASCII decimal integer with a lower bound."""

    part = value.strip() if isinstance(value, str) else ""
    parsed = _parse_ascii_uint(part)
    if parsed is None or parsed < minimum:
        raise argparse.ArgumentTypeError(
            f"invalid integer {value!r}; expected an integer >= {minimum}"
        )
    return parsed


def _parse_positive_int(value: str) -> int:
    """Parse a positive ASCII decimal integer (>= 1)."""

    return _parse_uint_at_least(value, minimum=1)


def _parse_non_negative_int(value: str) -> int:
    """Parse a non-negative ASCII decimal integer (>= 0)."""

    return _parse_uint_at_least(value, minimum=0)


def _parse_signed_int(value: str) -> int:
    """Parse a signed ASCII decimal integer without underscores or Unicode digits."""

    if not isinstance(value, str):
        raise argparse.ArgumentTypeError(f"invalid integer {value!r}; expected an integer")
    part = value.strip()
    digits = part[1:] if part.startswith(("+", "-")) else part
    parsed = _parse_ascii_uint(digits)
    if parsed is None:
        raise argparse.ArgumentTypeError(f"invalid integer {value!r}; expected an integer")
    return -parsed if part.startswith("-") else parsed


def _parse_finite_float(value: str, *, strictly_positive: bool = False) -> float:
    """Parse a finite ASCII float without leading signs or underscores."""

    bound = "> 0" if strictly_positive else ">= 0"
    err_msg = f"invalid number {value!r}; expected a finite number {bound}"
    part = value.strip() if isinstance(value, str) else ""
    if not part or not part.isascii() or "_" in part or part.startswith(("+", "-")):
        raise argparse.ArgumentTypeError(err_msg)
    try:
        parsed = float(part)
    except ValueError as err:
        raise argparse.ArgumentTypeError(err_msg) from err
    if not math.isfinite(parsed) or (strictly_positive and parsed <= 0):
        raise argparse.ArgumentTypeError(err_msg)
    return parsed


def _parse_non_negative_float(value: str) -> float:
    """Parse a finite non-negative ASCII float (>= 0)."""

    return _parse_finite_float(value)


def _parse_positive_float(value: str) -> float:
    """Parse a finite strictly positive ASCII float (> 0)."""

    return _parse_finite_float(value, strictly_positive=True)


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = tool_parser("Run integration-like polling loops against a Meltem gateway.")
    parser.add_argument(
        "--gap",
        type=_parse_non_negative_float,
        default=DEFAULT_GAP_SECONDS,
        help="Pause between requests in seconds (default: the integration's %(default)s).",
    )
    parser.add_argument(
        "--rate",
        type=_parse_non_negative_float,
        default=DEFAULT_MAX_REQUESTS_PER_SECOND,
        help="Maximum read requests per second, 0 for no limit "
        "(default: the integration's %(default)s).",
    )
    parser.add_argument(
        "--cycles",
        type=_parse_positive_int,
        default=2,
        help="Number of benchmark cycles for full/scheduler modes (>= 1, default: %(default)s).",
    )
    parser.add_argument(
        "--mode",
        choices=MODES,
        default="scheduler",
        help="Experiment mode to run (default: %(default)s).",
    )
    parser.add_argument(
        "--room-index",
        type=_parse_positive_int,
        help="1-based position in the rooms list (>= 1); required for the single-room modes.",
    )
    parser.add_argument(
        "--profile",
        action="append",
        type=parse_profile,
        default=[],
        help="SLAVE=PROFILE, e.g. 3=s_plain for an M-WRG-S. Repeatable.",
    )
    parser.add_argument(
        "--delta",
        type=_parse_signed_int,
        default=4,
        help="Airflow change in m³/h added to baseline for write_* modes (default: %(default)s).",
    )
    parser.add_argument(
        "--settle-seconds",
        type=_parse_non_negative_float,
        default=1.5,
        help="Delay in seconds after a write before polling in write_refresh "
        "(default: %(default)s).",
    )
    parser.add_argument(
        "--poll-interval",
        type=_parse_non_negative_float,
        default=1.0,
        help="Delay in seconds between readback polls in write_refresh (default: %(default)s).",
    )
    parser.add_argument(
        "--max-polls",
        type=_parse_positive_int,
        default=8,
        help="Maximum readback polls per write in write_refresh (>= 1, default: %(default)s).",
    )
    parser.add_argument(
        "--idle-seconds",
        type=_parse_non_negative_float,
        default=12.0,
        help="Idle wait in seconds before readback in write_idle_check (default: %(default)s).",
    )
    parser.add_argument(
        "--observe-seconds",
        type=_parse_non_negative_float,
        default=20.0,
        help="Observation duration in seconds for *_observe modes (default: %(default)s).",
    )
    parser.add_argument(
        "--sample-interval",
        type=_parse_positive_float,
        default=2.0,
        help="Sampling interval in seconds for *_observe modes (> 0, default: %(default)s).",
    )
    parser.add_argument(
        "--target",
        type=_parse_non_negative_int,
        default=10,
        help="Target airflow in m³/h for airflow_long_observe (>= 0, default: %(default)s).",
    )
    parser.add_argument(
        "--restore-target",
        type=_parse_non_negative_int,
        default=60,
        help="Restore airflow in m³/h for airflow_long_observe (>= 0, default: %(default)s).",
    )
    args = parser.parse_args(argv)
    if args.mode in SINGLE_ROOM_MODES and args.room_index is None:
        parser.error(f"--room-index is required for --mode {args.mode}")
    if args.rate > 0 and not math.isfinite(1.0 / args.rate):
        parser.error("--rate is too small")
    if not math.isfinite(args.observe_seconds / args.sample_interval):
        parser.error("--observe-seconds / --sample-interval must be finite")
    return args


async def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)

    # The first request opens the link, after every unit asked for its
    # timeout, just like the shared connection in Home Assistant.
    connection = open_connection(args.port)
    try:
        rooms = await discover_rooms(connection, args.port, dict(args.profile), gap=args.gap)
        print_rooms(rooms)
        if not rooms:
            print("ERROR: no rooms discovered on the gateway", flush=True)
            return 2
        if args.mode in SINGLE_ROOM_MODES and not 1 <= args.room_index <= len(rooms):
            print(f"ERROR: --room-index must be between 1 and {len(rooms)}", flush=True)
            return 2

        _, timeout = resolve_link_params(args.port)
        rate_text = f"{args.rate} req/s" if args.rate else "unlimited"
        print(f"mode: {args.mode}", flush=True)
        print(f"gap: {args.gap}s", flush=True)
        print(f"rate: {rate_text}", flush=True)
        print(f"timeout: {timeout}s", flush=True)
        if args.mode not in SINGLE_ROOM_MODES:
            print(f"cycles: {args.cycles}", flush=True)
        print(flush=True)

        client = MeltemModbusClient(
            connection.for_unit,
            port=args.port,
            max_requests_per_second=args.rate or None,
            message_spacing=args.gap,
            timeout=timeout,
        )
        samples = await run_mode(args, client, rooms)
    finally:
        with suppress(ModbusConnectionError):
            await connection.close()

    return print_summary(samples)


if __name__ == "__main__":
    run(main, lost_link_errors=(MeltemConnectionError,))
