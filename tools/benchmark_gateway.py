"""Benchmark simple Modbus request patterns and register-read profiles against the Meltem gateway."""

from __future__ import annotations

import argparse
import asyncio
import statistics
import time
from collections import Counter

from modbus_connection import ModbusConnectionError, ModbusError, ModbusExceptionError
from modbus_connection.tmodbus import ModbusConnection

from tools._link import (
    GATEWAY_DEVICE_ID,
    ModbusReader,
    Sample,
    discover_units,
    elapsed_ms,
    open_link,
    parse_addresses,
    print_summary,
    run,
    tool_parser,
)

REGISTER_OUTDOOR_AIR_TEMPERATURE = 41002
REGISTER_EXTRACT_AIR_TEMPERATURE = 41004
REGISTER_SUPPLY_AIR_TEMPERATURE = 41009
REGISTER_ERROR_STATUS = 41016
REGISTER_FILTER_CHANGE_DUE = 41017
REGISTER_FROST_PROTECTION_ACTIVE = 41018
REGISTER_EXTRACT_AIR_FLOW = 41020
REGISTER_SUPPLY_AIR_FLOW = 41021

# Per-register profiling specs (formerly standalone tools/profile_register_reads.py).
PROFILE_SPECS: tuple[tuple[int, int, str], ...] = (
    (41020, 2, "flows_41020_41021"),
    (41100, 3, "mode_status_41100_41102"),
    (41100, 1, "mode_status_41100"),
    (41101, 1, "supply_mode_status_41101"),
    (41102, 1, "extract_mode_status_41102"),
    (41120, 1, "mode_41120"),
    (41121, 1, "current_level_41121"),
    (41122, 1, "extract_target_41122"),
    (41120, 3, "mode_block_41120_41122"),
    (41016, 3, "status_41016_41018"),
    (41002, 4, "temps_41002_41005"),
    (41009, 2, "supply_temp_41009_41010"),
    (42000, 6, "control_42000_42005"),
    (40004, 1, "software_40004"),
)

# Each request is (address, count, label).
SCENARIOS: dict[str, tuple[tuple[int, int, str], ...]] = {
    "airflow_single": (
        (REGISTER_EXTRACT_AIR_FLOW, 1, "extract_flow"),
        (REGISTER_SUPPLY_AIR_FLOW, 1, "supply_flow"),
    ),
    "airflow_block": ((REGISTER_EXTRACT_AIR_FLOW, 2, "flows_block"),),
    "status_single": (
        (REGISTER_ERROR_STATUS, 1, "error"),
        (REGISTER_FILTER_CHANGE_DUE, 1, "filter_due"),
        (REGISTER_FROST_PROTECTION_ACTIVE, 1, "frost"),
    ),
    "status_block": ((REGISTER_ERROR_STATUS, 3, "status_block"),),
    "temps_single": (
        (REGISTER_OUTDOOR_AIR_TEMPERATURE, 2, "outdoor_temp"),
        (REGISTER_EXTRACT_AIR_TEMPERATURE, 2, "extract_temp"),
        (REGISTER_SUPPLY_AIR_TEMPERATURE, 2, "supply_temp"),
    ),
    "temps_mixed_block": (
        (REGISTER_OUTDOOR_AIR_TEMPERATURE, 4, "outdoor_extract_block"),
        (REGISTER_SUPPLY_AIR_TEMPERATURE, 2, "supply_temp"),
    ),
    "profile": PROFILE_SPECS,
}


async def read_block(unit: ModbusReader, address: int, count: int) -> Sample:
    """Read one register block and measure its latency."""

    start = time.perf_counter()
    try:
        registers = await unit.read_holding_registers(address, count)
    except ModbusConnectionError:
        raise
    except ModbusError as err:
        return Sample(False, elapsed_ms(start), f"{type(err).__name__}: {err}")
    return Sample(True, elapsed_ms(start), str(registers))


async def run_scenario(
    connection: ModbusConnection,
    *,
    units: list[int],
    scenario: str,
    cycles: int,
    gap: float,
) -> list[Sample]:
    """Run one scenario across all units."""

    samples: list[Sample] = []
    for cycle in range(1, cycles + 1):
        print(f"cycle {cycle}/{cycles}")
        for unit in units:
            for address, count, label in SCENARIOS[scenario]:
                sample = await read_block(connection.for_unit(unit), address, count)
                # Slept after the measurement, so the gap never counts as latency.
                await asyncio.sleep(gap)
                samples.append(sample)
                status = "OK" if sample.ok else "ERR"
                print(
                    f"  unit {unit:>2} {label:<24} {status:<3} "
                    f"{sample.latency_ms:>6.1f} ms  {sample.detail}"
                )
    return samples


async def run_profile_scenario(
    connection: ModbusConnection,
    *,
    units: list[int],
    cycles: int,
    gap: float,
) -> int:
    """Profile each spec across all units, distinguishing answered exceptions from timeouts."""

    latencies: dict[str, list[float]] = {label: [] for _, _, label in PROFILE_SPECS}
    failures: Counter[str] = Counter()

    for cycle in range(1, cycles + 1):
        print(f"cycle {cycle}/{cycles}")
        for unit in units:
            modbus_unit = connection.for_unit(unit)
            for address, count, label in PROFILE_SPECS:
                start = time.perf_counter()
                try:
                    registers = await modbus_unit.read_holding_registers(address, count)
                except ModbusConnectionError:
                    raise
                except ModbusExceptionError as err:
                    # The unit answered, just with an exception code.
                    status, answered, detail = "ERR", True, f"{type(err).__name__}: {err}"
                except ModbusError as err:
                    status, answered, detail = "EXC", False, f"{type(err).__name__}: {err}"
                else:
                    status, answered, detail = "OK", True, str(registers)
                latency_ms = elapsed_ms(start)
                if answered:
                    latencies[label].append(latency_ms)
                if status != "OK":
                    failures[label] += 1
                print(f"  unit {unit:>2} {label:<24} {status:<4} {latency_ms:>6.1f} ms  {detail}")
                await asyncio.sleep(gap)
        print()

    total = cycles * len(units)
    print("summary:")
    for _, _, label in PROFILE_SPECS:
        answered_latencies = latencies[label]
        avg = statistics.mean(answered_latencies) if answered_latencies else 0.0
        print(f"  {label:<24} total={total:<3} failures={failures[label]:<3} avg_ms={avg:>6.1f}")
    return 1 if any(failures.values()) else 0


def parse_units(value: str) -> list[int] | None:
    """Parse a comma-separated address list; ``auto`` means None."""

    return None if value == "auto" else parse_addresses(value)


def parse_args() -> argparse.Namespace:
    parser = tool_parser("Benchmark simple request patterns against a Meltem gateway.")
    parser.add_argument("--gateway-id", type=int, default=GATEWAY_DEVICE_ID)
    parser.add_argument("--scenario", choices=SCENARIOS, default="airflow_single")
    parser.add_argument("--cycles", type=int, default=3)
    parser.add_argument("--gap", type=float, default=0.3)
    parser.add_argument(
        "--units",
        type=parse_units,
        default="auto",
        help="Comma-separated unit addresses, or 'auto' to read them from the gateway.",
    )
    args = parser.parse_args()
    if args.cycles < 1:
        parser.error("--cycles must be >= 1")
    if args.gap < 0:
        parser.error("--gap must be >= 0")
    return args


async def main() -> int:
    args = parse_args()
    # The gap is slept explicitly outside the measured latency, so the link
    # itself adds no extra spacing.
    async with open_link(args.port, message_spacing=None) as link:
        units = args.units
        if units is None:
            units = await discover_units(link.for_unit(args.gateway_id), gap=args.gap)

        print(f"units: {units}")
        print(f"scenario: {args.scenario}")
        print(f"cycles: {args.cycles}")
        print(f"gap: {args.gap}s")
        print()

        if args.scenario == "profile":
            return await run_profile_scenario(
                link,
                units=units,
                cycles=args.cycles,
                gap=args.gap,
            )

        samples = await run_scenario(
            link,
            units=units,
            scenario=args.scenario,
            cycles=args.cycles,
            gap=args.gap,
        )

    return print_summary(samples)


if __name__ == "__main__":
    run(main)
