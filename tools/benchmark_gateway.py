"""Benchmark simple Modbus request patterns and register-read profiles against the Meltem gateway."""

from __future__ import annotations

import argparse
import asyncio
import math
import statistics
import time
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Final, Literal, Protocol

from modbus_connection import ModbusConnectionError, ModbusError, ModbusExceptionError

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

type RequestSpec = tuple[int, int, str]

_MIN_MODBUS_UNIT_ID: Final = 1
_MAX_MODBUS_UNIT_ID: Final = 247

DEFAULT_SCENARIO: Final = "airflow_single"
DEFAULT_CYCLES: Final = 3
DEFAULT_GAP: Final = 0.3

REGISTER_OUTDOOR_AIR_TEMPERATURE: Final = 41002
# Documented as extract in the Meltem table (swapped with 41000 on the gateway);
# kept at 41004 so T-2 temperature benchmark scenarios stay comparable.
REGISTER_EXTRACT_AIR_TEMPERATURE: Final = 41004
REGISTER_SUPPLY_AIR_TEMPERATURE: Final = 41009
REGISTER_ERROR_STATUS: Final = 41016
REGISTER_FILTER_CHANGE_DUE: Final = 41017
REGISTER_FROST_PROTECTION_ACTIVE: Final = 41018
REGISTER_EXTRACT_AIR_FLOW: Final = 41020
REGISTER_SUPPLY_AIR_FLOW: Final = 41021

# Per-register profiling specs (formerly standalone tools/profile_register_reads.py).
PROFILE_SPECS: Final[tuple[RequestSpec, ...]] = (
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
SCENARIOS: Final[dict[str, tuple[RequestSpec, ...]]] = {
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


class UnitConnection(Protocol):
    """Connection surface needed to obtain per-unit Modbus readers."""

    def for_unit(self, unit_id: int, /) -> ModbusReader: ...


@dataclass(frozen=True, slots=True)
class _ProfileSample:
    """One timed profile read distinguishing OK, answered exceptions, and transport errors."""

    status: Literal["OK", "ERR", "EXC"]
    answered: bool
    latency_ms: float
    detail: str


def _format_error(err: Exception) -> str:
    """Format an exception with its class name and optional message."""

    message = str(err)
    return f"{type(err).__name__}: {message}" if message else type(err).__name__


def _parse_ascii_uint(text: str) -> int | None:
    """Parse a non-empty ASCII decimal integer without signs, underscores, or Unicode digits."""

    if text and text.isascii() and text.isdigit():
        return int(text)
    return None


def _validate_run_params(units: Sequence[int], *, cycles: int, gap: float) -> None:
    """Validate runtime parameters for scenario and profile runners."""

    if not units:
        raise ValueError("units must not be empty")
    for unit in units:
        if (
            isinstance(unit, bool)
            or not isinstance(unit, int)
            or not _MIN_MODBUS_UNIT_ID <= unit <= _MAX_MODBUS_UNIT_ID
        ):
            raise ValueError(
                f"invalid Modbus unit address {unit!r}; "
                f"expected {_MIN_MODBUS_UNIT_ID}..{_MAX_MODBUS_UNIT_ID}"
            )
    if isinstance(cycles, bool) or not isinstance(cycles, int) or cycles < 1:
        raise ValueError("cycles must be a positive integer")
    if (
        isinstance(gap, bool)
        or not isinstance(gap, (int, float))
        or not math.isfinite(gap)
        or gap < 0
    ):
        raise ValueError("gap must be a non-negative finite number")


async def read_block(unit: ModbusReader, address: int, count: int) -> Sample:
    """Read one register block and measure its latency."""

    start = time.perf_counter()
    try:
        registers = await unit.read_holding_registers(address, count)
    except ModbusConnectionError:
        raise
    except ModbusError as err:
        return Sample(False, elapsed_ms(start), _format_error(err))
    return Sample(True, elapsed_ms(start), str(registers))


async def _profile_block(unit: ModbusReader, address: int, count: int) -> _ProfileSample:
    """Read one register block, distinguishing answered exceptions from unanswered errors."""

    start = time.perf_counter()
    try:
        registers = await unit.read_holding_registers(address, count)
    except ModbusConnectionError:
        raise
    except ModbusExceptionError as err:
        # The unit answered, just with an exception code.
        return _ProfileSample("ERR", True, elapsed_ms(start), _format_error(err))
    except ModbusError as err:
        return _ProfileSample("EXC", False, elapsed_ms(start), _format_error(err))
    return _ProfileSample("OK", True, elapsed_ms(start), str(registers))


async def run_scenario(
    connection: UnitConnection,
    *,
    units: Sequence[int],
    scenario: str,
    cycles: int,
    gap: float,
) -> list[Sample]:
    """Run one scenario across all units."""

    _validate_run_params(units, cycles=cycles, gap=gap)
    specs = SCENARIOS[scenario]
    modbus_units = [(unit, connection.for_unit(unit)) for unit in units]
    total_requests = cycles * len(modbus_units) * len(specs)
    request_index = 0
    samples: list[Sample] = []

    for cycle in range(1, cycles + 1):
        print(f"cycle {cycle}/{cycles}")
        for unit, modbus_unit in modbus_units:
            for address, count, label in specs:
                sample = await read_block(modbus_unit, address, count)
                samples.append(sample)
                status = "OK" if sample.ok else "ERR"
                print(
                    f"  unit {unit:>2} {label:<24} {status:<3} "
                    f"{sample.latency_ms:>6.1f} ms  {sample.detail}"
                )
                request_index += 1
                # Slept after the measurement, so the gap never counts as latency.
                if gap > 0 and request_index < total_requests:
                    await asyncio.sleep(gap)
    return samples


def _print_profile_summary(
    *,
    total: int,
    latencies: dict[str, list[float]],
    exception_counts: Counter[str],
    transport_error_counts: Counter[str],
) -> int:
    """Print per-spec profile counts and answered latency stats; return 1 on any failure."""

    print("summary:")
    has_failures = False
    for _, _, label in PROFILE_SPECS:
        answered_latencies = latencies[label]
        err_count = exception_counts[label]
        exc_count = transport_error_counts[label]
        failed = err_count + exc_count
        if failed:
            has_failures = True
        avg_text = (
            f"{statistics.mean(answered_latencies):>6.1f}" if answered_latencies else f"{'n/a':>6}"
        )
        max_text = f"{max(answered_latencies):>6.1f}" if answered_latencies else f"{'n/a':>6}"
        print(
            f"  {label:<24} total={total:<3} failures={failed:<3} "
            f"err={err_count:<3} exc={exc_count:<3} avg_ms={avg_text} max_ms={max_text}"
        )
    return 1 if has_failures else 0


async def run_profile_scenario(
    connection: UnitConnection,
    *,
    units: Sequence[int],
    cycles: int,
    gap: float,
) -> int:
    """Profile each spec across all units, distinguishing answered exceptions from timeouts."""

    _validate_run_params(units, cycles=cycles, gap=gap)
    latencies: dict[str, list[float]] = {label: [] for _, _, label in PROFILE_SPECS}
    exception_counts: Counter[str] = Counter()
    transport_error_counts: Counter[str] = Counter()
    modbus_units = [(unit, connection.for_unit(unit)) for unit in units]
    total_requests = cycles * len(modbus_units) * len(PROFILE_SPECS)
    request_index = 0

    for cycle in range(1, cycles + 1):
        print(f"cycle {cycle}/{cycles}")
        for unit, modbus_unit in modbus_units:
            for address, count, label in PROFILE_SPECS:
                sample = await _profile_block(modbus_unit, address, count)
                if sample.answered:
                    latencies[label].append(sample.latency_ms)
                if sample.status == "ERR":
                    exception_counts[label] += 1
                elif sample.status == "EXC":
                    transport_error_counts[label] += 1
                print(
                    f"  unit {unit:>2} {label:<24} {sample.status:<4} "
                    f"{sample.latency_ms:>6.1f} ms  {sample.detail}"
                )
                request_index += 1
                if gap > 0 and request_index < total_requests:
                    await asyncio.sleep(gap)
        print()

    return _print_profile_summary(
        total=cycles * len(modbus_units),
        latencies=latencies,
        exception_counts=exception_counts,
        transport_error_counts=transport_error_counts,
    )


def parse_gateway_id(value: str) -> int:
    """Parse one Modbus gateway unit address in the valid 1..247 range."""

    address = _parse_ascii_uint(value.strip()) if isinstance(value, str) else None
    if address is None:
        raise argparse.ArgumentTypeError(
            f"invalid gateway address {value!r}; expected an integer between "
            f"{_MIN_MODBUS_UNIT_ID} and {_MAX_MODBUS_UNIT_ID}"
        )
    if not _MIN_MODBUS_UNIT_ID <= address <= _MAX_MODBUS_UNIT_ID:
        raise argparse.ArgumentTypeError(
            f"gateway address {address} must be between "
            f"{_MIN_MODBUS_UNIT_ID} and {_MAX_MODBUS_UNIT_ID}"
        )
    return address


def parse_units(value: str) -> list[int] | None:
    """Parse a comma-separated address list; ``auto`` means None."""

    if not isinstance(value, str):
        raise argparse.ArgumentTypeError(
            "units must be 'auto' or comma-separated Modbus addresses "
            f"({_MIN_MODBUS_UNIT_ID}..{_MAX_MODBUS_UNIT_ID})"
        )
    cleaned = value.strip()
    return None if cleaned.lower() == "auto" else parse_addresses(cleaned)


def _parse_positive_int(value: str) -> int:
    """Parse a positive ASCII decimal integer (>= 1)."""

    parsed = _parse_ascii_uint(value.strip())
    if parsed is None or parsed < 1:
        raise argparse.ArgumentTypeError(f"invalid integer {value!r}; expected an integer >= 1")
    return parsed


def _parse_non_negative_float(value: str) -> float:
    """Parse a finite non-negative ASCII float without leading signs or underscores."""

    part = value.strip()
    if not part or not part.isascii() or "_" in part or part.startswith(("+", "-")):
        raise argparse.ArgumentTypeError(
            f"invalid duration {value!r}; expected a finite number >= 0"
        )
    try:
        parsed = float(part)
    except ValueError as err:
        raise argparse.ArgumentTypeError(
            f"invalid duration {value!r}; expected a finite number >= 0"
        ) from err
    if not math.isfinite(parsed):
        raise argparse.ArgumentTypeError(
            f"invalid duration {value!r}; expected a finite number >= 0"
        )
    return parsed


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = tool_parser("Benchmark simple request patterns against a Meltem gateway.")
    parser.add_argument(
        "--gateway-id",
        type=parse_gateway_id,
        default=GATEWAY_DEVICE_ID,
        help=(
            f"Modbus address of the gateway ({_MIN_MODBUS_UNIT_ID}..{_MAX_MODBUS_UNIT_ID}; "
            "default: %(default)s)."
        ),
    )
    parser.add_argument(
        "--scenario",
        choices=SCENARIOS,
        default=DEFAULT_SCENARIO,
        help="Request pattern to benchmark (default: %(default)s).",
    )
    parser.add_argument(
        "--cycles",
        type=_parse_positive_int,
        default=DEFAULT_CYCLES,
        help="Number of benchmark cycles to run (default: %(default)s).",
    )
    parser.add_argument(
        "--gap",
        type=_parse_non_negative_float,
        default=DEFAULT_GAP,
        help="Pause between requests in seconds, excluded from latency (default: %(default)s).",
    )
    parser.add_argument(
        "--units",
        type=parse_units,
        default="auto",
        help="Comma-separated unit addresses, or 'auto' to read them from the gateway.",
    )
    return parser.parse_args(argv)


async def main() -> int:
    args = parse_args()
    # The gap is slept explicitly outside the measured latency, so the link
    # itself adds no extra spacing.
    async with open_link(args.port, message_spacing=None) as link:
        units = args.units
        if units is None:
            units = await discover_units(link.for_unit(args.gateway_id), gap=args.gap)
        if not units:
            print(f"ERROR: no units discovered on gateway {args.gateway_id}")
            return 2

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
