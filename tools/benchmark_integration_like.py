"""Run integration-like Meltem polling loops against a local gateway."""

from __future__ import annotations

import argparse
import asyncio
import time
from collections.abc import AsyncIterator, Awaitable, Callable, Mapping
from contextlib import asynccontextmanager
from functools import partial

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
    "new_transport_policy",
    "open_connection",
    "parse_args",
    "parse_profile",
    "prepare_unit",
    "print_rooms",
    "record",
    "run_airflow_long_observe",
    "run_cycles",
    "run_mode",
    "run_write_idle_check",
    "run_write_observe",
    "run_write_refresh",
]

SINGLE_ROOM_MODES = ("write_refresh", "write_idle_check", "write_observe", "airflow_long_observe")
MODES = ("full", "scheduler", *SINGLE_ROOM_MODES)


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
        f"  unit {slave:>2} {label:<22} {status:<4} {sample.latency_ms:>6.1f} ms  {detail}".rstrip()
    )


def _airflow(state: RoomState) -> int | None:
    """Return the target airflow, or the measured supply airflow without a target.

    A target of 0 (unit off) is a valid target, not a missing one.
    """

    return state.target_level if state.target_level is not None else state.supply_air_flow


async def _read_single(unit: ModbusReader, address: int) -> int | None:
    registers = await read_or_none(unit, address, 1)
    return None if registers is None else registers[0]


async def _read_raw_snapshot(unit: ModbusReader, *, detailed: bool = False) -> dict[str, object]:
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
    rooms: list[RoomConfig],
    cycles: int,
    plans: Mapping[str, RefreshPlan],
) -> list[Sample]:
    """Read every plan for every room in each cycle, like the integration's scheduler."""

    states: dict[str, RoomState] = {}
    samples: list[Sample] = []
    for cycle in range(1, cycles + 1):
        print(f"cycle {cycle}/{cycles}")
        for label, plan in plans.items():
            for room in rooms:
                start = time.perf_counter()
                try:
                    states[room.key], outcome = await client.read_room(
                        room, states.get(room.key, RoomState()), plan
                    )
                except MeltemConnectionError:
                    raise
                except Exception as err:  # noqa: BLE001 - record per-sample failures without aborting
                    record(
                        samples, room.slave, label, start, f"{type(err).__name__}: {err}", ok=False
                    )
                else:
                    # Only this read's errors count, not old ones of skipped groups.
                    failures = format_plan_failures(plan, outcome)
                    record(samples, room.slave, label, start, "; ".join(failures), ok=not failures)
    return samples


async def _read_baseline(client: MeltemModbusClient, room: RoomConfig) -> tuple[RoomState, int]:
    """Read the room's airflow; raise RuntimeError when it cannot be determined."""

    state = await client.read_room_state(room, RoomState(), AIRFLOW_PLAN)
    baseline = _airflow(state)
    if baseline is None:
        raise RuntimeError(f"Could not determine baseline airflow for slave {room.slave}")
    return state, baseline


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

    for index in range(1, max(1, int(observe_seconds / sample_interval)) + 1):
        await asyncio.sleep(sample_interval)
        start = time.perf_counter()
        value = await read()
        record(samples, slave, f"observe_{index}", start, str(value))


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
            print(f"ERROR: restoring airflow of slave {slave} failed: {type(err).__name__}: {err}")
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

    # Raw reads share the client's rate limit and quarantine, like the integration.
    unit = client.unit_for(room.slave)
    baseline_state, baseline_flow = await _read_baseline(client, room)
    target_flow = max(0, baseline_flow + delta)
    samples: list[Sample] = []

    async def write_and_poll(target: int, label: str) -> None:
        await _timed_write(client, room, target, label, samples)
        print(f"  raw after {label}: {await _read_raw_snapshot(unit)}")
        await asyncio.sleep(settle_seconds)
        phase = f"post_{label}"
        for attempt in range(1, max_polls + 1):
            start = time.perf_counter()
            airflow = _airflow(await client.read_room_state(room, baseline_state, AIRFLOW_PLAN))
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
            await asyncio.sleep(poll_interval)
        raise RuntimeError(
            f"{phase} did not reach expected airflow {target} for slave {room.slave}"
        )

    print(f"write_refresh slave={room.slave} baseline={baseline_flow} target={target_flow}")
    print(f"  raw before: {await _read_raw_snapshot(unit)}")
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

    _, baseline_flow = await _read_baseline(client, room)
    target_flow = max(0, baseline_flow + delta)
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
        f"target={target_flow} idle={idle_seconds}s"
    )

    async def restore() -> None:
        await _timed_write(client, room, baseline_flow, "restore", samples)
        print("  idling for 5.0s before final readback")
        await asyncio.sleep(5.0)
        await read_back("read_after_restore", baseline_flow)

    async with _restore_after_write(room.slave, restore):
        await _timed_write(client, room, target_flow, "write", samples)
        print(f"  idling for {idle_seconds:.1f}s without reads")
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

    unit = client.unit_for(room.slave)
    snapshot = partial(_read_raw_snapshot, unit, detailed=True)

    before = await snapshot()
    flow_block = before["flow_block_41020_41021"]
    if not isinstance(flow_block, list) or len(flow_block) < 2:
        raise RuntimeError(f"Could not determine baseline airflow for slave {room.slave}")
    baseline_flow = flow_block[1]
    target_flow = max(0, baseline_flow + delta)
    samples: list[Sample] = []

    print(
        f"write_observe slave={room.slave} baseline={baseline_flow} target={target_flow} "
        f"observe={observe_seconds}s interval={sample_interval}s"
    )
    print(f"  snapshot before: {before}")

    async def restore() -> None:
        await _timed_write(client, room, baseline_flow, "restore", samples)
        await asyncio.sleep(5.0)
        print(f"  snapshot after restore: {await snapshot()}")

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

    read_flow_block = partial(
        read_or_none, client.unit_for(room.slave), const.REGISTER_EXTRACT_AIR_FLOW, 2
    )
    samples: list[Sample] = []

    print(
        f"airflow_long_observe slave={room.slave} target={target} "
        f"observe={observe_seconds}s interval={sample_interval}s restore={restore_target}"
    )
    print(f"  flow before: {await read_flow_block()}")

    async def restore() -> None:
        await _timed_write(client, room, restore_target, "restore", samples)
        await asyncio.sleep(10.0)
        print(f"  flow after restore: {await read_flow_block()}")

    async with _restore_after_write(room.slave, restore):
        await _timed_write(client, room, target, "write", samples)
        await _observe(samples, room.slave, read_flow_block, observe_seconds, sample_interval)
    return samples


async def run_mode(
    args: argparse.Namespace,
    client: MeltemModbusClient,
    rooms: list[RoomConfig],
) -> list[Sample]:
    """Run the experiment that ``--mode`` selects."""

    if args.mode == "full":
        return await run_cycles(client, rooms, args.cycles, {"full_refresh": RefreshPlan()})
    if args.mode == "scheduler":
        return await run_cycles(client, rooms, args.cycles, SCHEDULER_PLANS)

    room = rooms[args.room_index - 1]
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


def parse_args() -> argparse.Namespace:
    parser = tool_parser("Run integration-like polling loops against a Meltem gateway.")
    parser.add_argument(
        "--gap",
        type=float,
        default=DEFAULT_GAP_SECONDS,
        help="Pause between requests in seconds (default: the integration's %(default)s).",
    )
    parser.add_argument(
        "--rate",
        type=float,
        default=DEFAULT_MAX_REQUESTS_PER_SECOND,
        help="Maximum read requests per second, 0 for no limit "
        "(default: the integration's %(default)s).",
    )
    parser.add_argument("--cycles", type=int, default=2)
    parser.add_argument("--mode", choices=MODES, default="scheduler")
    parser.add_argument(
        "--room-index",
        type=int,
        help="1-based position in the rooms list; required for the single-room modes.",
    )
    parser.add_argument(
        "--profile",
        action="append",
        type=parse_profile,
        default=[],
        help="SLAVE=PROFILE, e.g. 3=s_plain for an M-WRG-S. Repeatable.",
    )
    parser.add_argument("--delta", type=int, default=4)
    parser.add_argument("--settle-seconds", type=float, default=1.5)
    parser.add_argument("--poll-interval", type=float, default=1.0)
    parser.add_argument("--max-polls", type=int, default=8)
    parser.add_argument("--idle-seconds", type=float, default=12.0)
    parser.add_argument("--observe-seconds", type=float, default=20.0)
    parser.add_argument("--sample-interval", type=float, default=2.0)
    parser.add_argument("--target", type=int, default=10)
    parser.add_argument("--restore-target", type=int, default=60)
    args = parser.parse_args()
    if args.mode in SINGLE_ROOM_MODES and args.room_index is None:
        parser.error(f"--room-index is required for --mode {args.mode}")
    if args.gap < 0:
        parser.error("--gap must be >= 0")
    if args.rate < 0:
        parser.error("--rate must be >= 0")
    if args.cycles < 1:
        parser.error("--cycles must be >= 1")
    if args.max_polls < 1:
        parser.error("--max-polls must be >= 1")
    if args.sample_interval <= 0:
        parser.error("--sample-interval must be > 0")
    for flag, attr in (
        ("--settle-seconds", "settle_seconds"),
        ("--poll-interval", "poll_interval"),
        ("--idle-seconds", "idle_seconds"),
        ("--observe-seconds", "observe_seconds"),
    ):
        if getattr(args, attr) < 0:
            parser.error(f"{flag} must be >= 0")
    return args


async def main() -> int:
    args = parse_args()

    # The first request opens the link, after every unit asked for its
    # timeout, just like the shared connection in Home Assistant.
    _, timeout = resolve_link_params(args.port)
    connection = open_connection(args.port)
    try:
        rooms = await discover_rooms(connection, args.port, dict(args.profile), gap=args.gap)
        print_rooms(rooms)
        if args.mode in SINGLE_ROOM_MODES:
            if not rooms:
                print("ERROR: no rooms discovered on the gateway")
                return 2
            if not 1 <= args.room_index <= len(rooms):
                print(f"ERROR: --room-index must be between 1 and {len(rooms)}")
                return 2
        print(f"mode: {args.mode}")
        print(f"gap: {args.gap}s")
        print(f"rate: {args.rate or 'unlimited'} req/s")
        print(f"timeout: {timeout}s")
        print(f"cycles: {args.cycles}")
        print()

        client = MeltemModbusClient(
            connection.for_unit,
            port=args.port,
            max_requests_per_second=args.rate or None,
            message_spacing=args.gap,
            timeout=timeout,
        )
        samples = await run_mode(args, client, rooms)
    finally:
        await connection.close()

    return print_summary(samples)


if __name__ == "__main__":
    run(main, lost_link_errors=(MeltemConnectionError,))
