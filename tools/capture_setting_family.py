"""Capture and diff Meltem setting-related register families.

This tool is meant for focused before/after experiments against one logical
setting family at a time, or against ad-hoc ``--range`` values. It stores a
timestamped snapshot with metadata and can diff against the previous capture
of the same family or a specified file.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import tempfile
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Final, TypeIs

from tools._link import (
    MAX_REGISTERS_PER_READ,
    ModbusReader,
    check_read_allowed,
    open_link,
    parse_register_range,
    read_or_none,
    run,
    tool_parser,
)

CUSTOM_FAMILY: Final = "custom"
DEFAULT_OUTPUT_DIR: Final = Path("tmp/setting-captures")
_MIN_MODBUS_UNIT_ID: Final = 1
_MAX_MODBUS_UNIT_ID: Final = 247
_MAX_U16: Final = 0xFFFF
_MAX_LABEL_LENGTH: Final = 80
_CAPTURE_STAMP_RE: Final = re.compile(r"^(\d{8}-\d{6})(?:_(\d{1,9}))?(?=-|\.json\Z)")


def _is_strict_int(value: object) -> TypeIs[int]:
    """Return True for ``int`` values excluding ``bool``."""

    return isinstance(value, int) and not isinstance(value, bool)


def _parse_ascii_uint(text: str) -> int | None:
    """Parse a non-empty ASCII decimal integer without signs, underscores, or Unicode digits."""

    if not (text and text.isascii() and text.isdigit()):
        return None
    try:
        return int(text)
    except ValueError:
        return None


@dataclass(frozen=True, slots=True)
class RegisterRange:
    start: int
    end: int
    label: str

    def __post_init__(self) -> None:
        if not _is_strict_int(self.start) or not _is_strict_int(self.end):
            raise ValueError(
                f"register range bounds must be integers, got {self.start!r}..{self.end!r}"
            )
        if not 0 <= self.start <= self.end <= _MAX_U16:
            raise ValueError(
                f"register range {self.start}..{self.end} must stay within "
                f"0..{_MAX_U16} with end >= start"
            )
        if not isinstance(self.label, str) or not self.label.strip():
            raise ValueError("register range label must be a non-empty string")

    @property
    def count(self) -> int:
        return self.end - self.start + 1


@dataclass(frozen=True, slots=True)
class FamilySpec:
    name: str
    description: str
    ranges: tuple[RegisterRange, ...]


COMMON_SHADOW_RANGES: Final[tuple[RegisterRange, ...]] = (
    RegisterRange(51100, 51113, "shadow_a"),
    RegisterRange(51120, 51133, "shadow_b"),
    RegisterRange(51150, 51151, "shadow_commit"),
    RegisterRange(52000, 52010, "meta_words"),
)

DISCOVERY_RANGES: Final[tuple[RegisterRange, ...]] = (
    RegisterRange(40000, 40025, "product_and_device_info"),
    RegisterRange(40200, 40209, "unknown_402xx"),
    RegisterRange(41000, 41029, "status_and_measurements"),
    RegisterRange(41100, 41113, "mode_and_runtime_state"),
)

RUNTIME_RANGES: Final[tuple[RegisterRange, ...]] = (
    RegisterRange(41120, 41124, "runtime_preset"),
    RegisterRange(41132, 41132, "runtime_commit"),
)

DOCUMENTED_CONFIG_RANGE: Final = RegisterRange(42000, 42009, "documented_config")

FAMILY_SPECS: Final[dict[str, FamilySpec]] = {
    spec.name: spec
    for spec in (
        FamilySpec(
            "intensive",
            "Intensive ventilation airflow and run-on settings.",
            (*RUNTIME_RANGES, *COMMON_SHADOW_RANGES),
        ),
        FamilySpec(
            "keypad",
            "LOW/MED/HIGH and one-sided shortcut default settings.",
            (
                *DISCOVERY_RANGES,
                *RUNTIME_RANGES,
                DOCUMENTED_CONFIG_RANGE,
                *COMMON_SHADOW_RANGES,
            ),
        ),
        FamilySpec(
            "cross_ventilation",
            "Supply-only and extract-only related default airflow settings.",
            (*RUNTIME_RANGES, *COMMON_SHADOW_RANGES),
        ),
        FamilySpec(
            "humidity",
            "Documented humidity configuration registers and related shadows.",
            (RegisterRange(42000, 42002, "documented_humidity"), *COMMON_SHADOW_RANGES),
        ),
        FamilySpec(
            "co2",
            "Documented CO2 configuration registers and related shadows.",
            (RegisterRange(42003, 42005, "documented_co2"), *COMMON_SHADOW_RANGES),
        ),
        FamilySpec(
            "all_known",
            "Known runtime, documented config, and shadow ranges combined.",
            (*RUNTIME_RANGES, DOCUMENTED_CONFIG_RANGE, *COMMON_SHADOW_RANGES),
        ),
    )
}


def validate_capture(slave: int, family: FamilySpec) -> None:
    """Reject forbidden unit IDs or register ranges before opening the gateway link."""

    if not family.ranges:
        raise ValueError("capture family must define at least one register range")
    for register_range in family.ranges:
        check_read_allowed(slave, register_range.start, register_range.count)


async def read_range(unit: ModbusReader, register_range: RegisterRange) -> dict[int, int | None]:
    """Read one range in chunks; refused or short chunks fall back to single reads."""

    values: dict[int, int | None] = dict.fromkeys(
        range(register_range.start, register_range.end + 1)
    )
    for chunk_start in range(register_range.start, register_range.end + 1, MAX_REGISTERS_PER_READ):
        count = min(MAX_REGISTERS_PER_READ, register_range.end - chunk_start + 1)
        registers = await read_or_none(unit, chunk_start, count)
        if registers is not None and len(registers) == count:
            values.update(zip(range(chunk_start, chunk_start + count), registers, strict=True))
        elif count > 1:
            for address in range(chunk_start, chunk_start + count):
                single = await read_or_none(unit, address, 1)
                if single is not None and len(single) == 1:
                    values[address] = single[0]
    return values


async def capture_snapshot(unit: ModbusReader, family: FamilySpec) -> dict[str, int | None]:
    """Capture all ranges for one family into a numerically ordered string-keyed map."""

    values: dict[int, int | None] = {}
    for register_range in family.ranges:
        values.update(await read_range(unit, register_range))
    return {str(address): value for address, value in sorted(values.items())}


def _sanitize_segment(text: str, *, fallback: str) -> str:
    """Return a single safe ASCII filename segment with no path traversal."""

    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", text.strip())
    cleaned = re.sub(r"\.{2,}", "_", cleaned)
    cleaned = re.sub(r"_+", "_", cleaned).strip("._-")
    if len(cleaned) > _MAX_LABEL_LENGTH:
        cleaned = cleaned[:_MAX_LABEL_LENGTH].rstrip("._-")
    return cleaned or fallback


def _capture_name_parts(
    *,
    family: str,
    slave: int,
    label: str,
    timestamp: datetime | None,
) -> tuple[str, str, str]:
    if not _is_strict_int(slave) or not _MIN_MODBUS_UNIT_ID <= slave <= _MAX_MODBUS_UNIT_ID:
        raise ValueError(
            f"slave address {slave!r} must be an integer between "
            f"{_MIN_MODBUS_UNIT_ID} and {_MAX_MODBUS_UNIT_ID}"
        )
    captured_at = datetime.now() if timestamp is None else timestamp
    stamp = captured_at.strftime("%Y%m%d-%H%M%S")
    safe_family = _sanitize_segment(family, fallback=CUSTOM_FAMILY)
    safe_label = _sanitize_segment(label, fallback="capture")
    return safe_family, stamp, safe_label


def build_output_path(
    output_dir: Path,
    *,
    family: str,
    slave: int,
    label: str,
    timestamp: datetime | None = None,
) -> Path:
    """Build a timestamped output path for one capture."""

    safe_family, stamp, safe_label = _capture_name_parts(
        family=family,
        slave=slave,
        label=label,
        timestamp=timestamp,
    )
    return output_dir / f"{safe_family}-slave{slave}-{stamp}-{safe_label}.json"


def _resolve_unique_output_path(
    output_dir: Path,
    *,
    family: str,
    slave: int,
    label: str,
    timestamp: datetime,
) -> Path:
    """Return a non-colliding capture path, appending a numeric suffix within the same second."""

    safe_family, stamp, safe_label = _capture_name_parts(
        family=family,
        slave=slave,
        label=label,
        timestamp=timestamp,
    )
    base = output_dir / f"{safe_family}-slave{slave}-{stamp}-{safe_label}.json"
    if not base.exists() and not base.is_symlink():
        return base
    suffix = 2
    while True:
        candidate = (
            output_dir / f"{safe_family}-slave{slave}-{stamp}_{suffix:02d}-{safe_label}.json"
        )
        if not candidate.exists() and not candidate.is_symlink():
            return candidate
        suffix += 1


def write_json_atomic(path: Path, payload: Mapping[str, object]) -> None:
    """Write ``payload`` as UTF-8 JSON via a same-directory temporary file."""

    path.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(payload, indent=2, sort_keys=True) + "\n"
    fd, tmp_name = tempfile.mkstemp(
        dir=path.parent,
        prefix=f".{path.name}.",
        suffix=".tmp",
    )
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(serialized)
            handle.flush()
            os.fsync(handle.fileno())
        tmp_path.replace(path)
    except BaseException:
        tmp_path.unlink(missing_ok=True)
        raise


def load_values(path: Path) -> dict[str, int | None]:
    """Load and validate values from a structured capture file or a plain snapshot map."""

    try:
        raw_text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError as err:
        raise ValueError(f"snapshot is not valid UTF-8: {path}") from err
    try:
        data = json.loads(raw_text)
    except json.JSONDecodeError as err:
        raise ValueError(f"invalid JSON in snapshot {path}: {err}") from err
    if not isinstance(data, dict):
        raise ValueError(f"unsupported snapshot format: {path}")

    if "values" in data or "metadata" in data:
        raw_values = data.get("values")
        if not isinstance(raw_values, dict):
            raise ValueError(f"unsupported snapshot format: {path}")
    else:
        raw_values = data

    parsed: dict[str, int | None] = {}
    for raw_key, raw_value in raw_values.items():
        address = _parse_ascii_uint(raw_key) if isinstance(raw_key, str) else None
        if address is None or address > _MAX_U16:
            raise ValueError(f"invalid register address {raw_key!r} in snapshot: {path}")
        if raw_value is not None and (
            not _is_strict_int(raw_value) or not 0 <= raw_value <= _MAX_U16
        ):
            raise ValueError(
                f"invalid register value {raw_value!r} for address {address} in snapshot: {path}"
            )
        canonical_key = str(address)
        if canonical_key in parsed:
            raise ValueError(f"duplicate register address {address} in snapshot: {path}")
        parsed[canonical_key] = raw_value
    return parsed


def _diff_sort_key(key: str) -> tuple[int, int, str]:
    address = _parse_ascii_uint(key)
    if address is not None:
        return (0, address, key)
    return (1, 0, key)


def print_diff(before: Mapping[str, int | None], after: Mapping[str, int | None]) -> int:
    """Print changed values only and return the number of changed addresses."""

    changed = 0
    for key in sorted(set(before) | set(after), key=_diff_sort_key):
        old_value = before.get(key)
        new_value = after.get(key)
        if old_value == new_value and type(old_value) is type(new_value):
            continue
        print(f"{key}: {old_value} -> {new_value}")
        changed += 1
    if changed == 0:
        print("no changes")
    return changed


def _capture_sort_key(path: Path, prefix: str) -> tuple[str, int, int, str]:
    rest = path.name.removeprefix(prefix)
    match = _CAPTURE_STAMP_RE.match(rest)
    stamp = match.group(1) if match else ""
    sequence = int(match.group(2)) if match and match.group(2) else (1 if match else 0)
    try:
        mtime_ns = path.stat().st_mtime_ns
    except OSError:
        mtime_ns = 0
    return (stamp, sequence, mtime_ns, path.name)


def find_latest_capture(
    output_dir: Path,
    *,
    family: str,
    slave: int,
    exclude: Path | None = None,
) -> Path | None:
    """Find the newest earlier capture file for the same family and slave."""

    if not output_dir.is_dir():
        return None
    safe_family = _sanitize_segment(family, fallback=CUSTOM_FAMILY)
    prefix = f"{safe_family}-slave{slave}-"
    exclude_resolved = exclude.resolve() if exclude is not None else None
    candidates: list[Path] = []
    for candidate in output_dir.iterdir():
        if not (
            candidate.name.startswith(prefix)
            and candidate.name.endswith(".json")
            and candidate.is_file()
        ):
            continue
        if exclude is not None and (
            candidate == exclude or candidate.resolve() == exclude_resolved
        ):
            continue
        candidates.append(candidate)
    if not candidates:
        return None
    return max(candidates, key=lambda path: _capture_sort_key(path, prefix))


def parse_slave(value: str) -> int:
    """Parse one Modbus unit address in the valid 1..247 range."""

    address = _parse_ascii_uint(value.strip()) if isinstance(value, str) else None
    if address is None:
        raise argparse.ArgumentTypeError(
            f"invalid Modbus address {value!r}; expected an integer between "
            f"{_MIN_MODBUS_UNIT_ID} and {_MAX_MODBUS_UNIT_ID}"
        )
    if not _MIN_MODBUS_UNIT_ID <= address <= _MAX_MODBUS_UNIT_ID:
        raise argparse.ArgumentTypeError(
            f"Modbus address {address} must be between "
            f"{_MIN_MODBUS_UNIT_ID} and {_MAX_MODBUS_UNIT_ID}"
        )
    return address


def parse_label(value: str) -> str:
    """Parse a non-empty human label for one capture."""

    if not isinstance(value, str):
        raise argparse.ArgumentTypeError(f"invalid label {value!r}; expected a non-empty string")
    cleaned = value.strip()
    if not cleaned or "\x00" in cleaned:
        raise argparse.ArgumentTypeError("label must be a non-empty string")
    return cleaned


def _parse_path(value: str, *, name: str) -> Path:
    """Parse a non-empty filesystem path without embedded NUL bytes."""

    cleaned = value.strip()
    if not cleaned or "\x00" in cleaned:
        raise argparse.ArgumentTypeError(f"invalid {name} {value!r}; expected a non-empty path")
    return Path(cleaned)


def _parse_output_dir(value: str) -> Path:
    return _parse_path(value, name="output directory")


def _parse_compare_path(value: str) -> Path:
    return _parse_path(value, name="compare snapshot path")


def _normalize_family(value: str) -> str:
    return value.strip().lower()


def parse_custom_range(value: str) -> RegisterRange:
    """Parse one ad-hoc ``--range`` in start:count or start-end form."""

    if not isinstance(value, str):
        raise argparse.ArgumentTypeError(f"invalid register range {value!r}")
    try:
        start, end = parse_register_range(value)
    except ValueError as err:
        raise argparse.ArgumentTypeError(f"invalid register range {value!r}") from err
    return RegisterRange(start, end, f"range_{start}_{end}")


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = tool_parser("Capture or diff focused Meltem setting register families.")
    parser.add_argument(
        "--slave",
        type=parse_slave,
        help="Modbus address of the unit (1..247).",
    )
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument(
        "--family",
        type=_normalize_family,
        choices=tuple(sorted(FAMILY_SPECS)),
        help="Named setting family to capture.",
    )
    selection.add_argument(
        "--range",
        dest="ranges",
        action="append",
        metavar="RANGE",
        type=parse_custom_range,
        help=(
            f"Ad-hoc register range instead of --family, e.g. 41120:5 or 42000-42009. "
            f"Repeatable; stored as family '{CUSTOM_FAMILY}'."
        ),
    )
    parser.add_argument(
        "--label",
        type=parse_label,
        help="Short human label for this capture, e.g. baseline or low-60.",
    )
    parser.add_argument(
        "--output-dir",
        type=_parse_output_dir,
        default=DEFAULT_OUTPUT_DIR,
        help="Directory for captured JSON snapshots (default: %(default)s).",
    )
    compare = parser.add_mutually_exclusive_group()
    compare.add_argument(
        "--compare-to",
        type=_parse_compare_path,
        help="Optional path to an older capture file to diff against.",
    )
    compare.add_argument(
        "--compare-latest",
        action="store_true",
        help="Diff against the newest earlier capture of the same family and slave.",
    )
    parser.add_argument(
        "--list-families",
        action="store_true",
        help="List known families and exit.",
    )
    args = parser.parse_args(argv)
    if not args.list_families:
        missing: list[str] = []
        if args.slave is None:
            missing.append("--slave")
        if args.label is None:
            missing.append("--label")
        if args.family is None and not args.ranges:
            missing.append("--family or --range")
        if missing:
            parser.error(
                f"the following arguments are required unless --list-families is used: "
                f"{', '.join(missing)}"
            )
    return args


def print_families() -> None:
    """Print the known families with their register ranges."""

    for name, spec in sorted(FAMILY_SPECS.items()):
        print(f"{name}: {spec.description}")
        for register_range in spec.ranges:
            print(
                f"  - {register_range.label}: "
                f"{register_range.start}..{register_range.end} ({register_range.count})"
            )


def build_payload(
    args: argparse.Namespace,
    family: FamilySpec,
    values: Mapping[str, int | None],
    *,
    timestamp: datetime | None = None,
) -> dict[str, object]:
    """Return the capture file content: metadata plus non-null captured values."""

    captured_at = datetime.now() if timestamp is None else timestamp
    port = args.port.strip() if isinstance(args.port, str) else args.port
    label = args.label.strip() if isinstance(args.label, str) else args.label
    return {
        "metadata": {
            "timestamp": captured_at.isoformat(timespec="seconds"),
            "family": family.name,
            "description": family.description,
            "slave": args.slave,
            "port": port,
            "label": label,
            "ranges": [
                {
                    "label": register_range.label,
                    "start": register_range.start,
                    "end": register_range.end,
                }
                for register_range in family.ranges
            ],
        },
        "values": {key: value for key, value in values.items() if value is not None},
    }


def _resolve_family(args: argparse.Namespace) -> FamilySpec:
    if args.family is not None:
        return FAMILY_SPECS[args.family]
    return FamilySpec(
        CUSTOM_FAMILY,
        "Ad-hoc register ranges.",
        tuple(dict.fromkeys(args.ranges)),
    )


def _load_compare_snapshot(path: Path) -> dict[str, int | None] | None:
    """Validate and load a comparison snapshot, printing an error on failure."""

    if not path.exists():
        print(f"ERROR: compare snapshot does not exist: {path}")
        return None
    if not path.is_file():
        print(f"ERROR: compare snapshot is not a file: {path}")
        return None
    try:
        return load_values(path)
    except (OSError, ValueError) as err:
        print(f"ERROR: could not load compare snapshot {path}: {err}")
        return None


def _validate_output_dir(output_dir: Path) -> bool:
    """Return False and print an error if ``output_dir`` or an existing parent is not a directory."""

    for candidate in (output_dir, *output_dir.parents):
        if candidate.exists() or candidate.is_symlink():
            if not candidate.is_dir():
                print(f"ERROR: output directory is not a directory: {output_dir}")
                return False
            return True
    return True


async def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)

    if args.list_families:
        print_families()
        return 0

    family = _resolve_family(args)
    slave: int = args.slave
    port: str = args.port
    label: str = args.label
    output_dir: Path = args.output_dir

    # Validate gateway safety, output path, and explicit compare target before opening the link.
    validate_capture(slave, family)
    if not _validate_output_dir(output_dir):
        return 1

    compare_path: Path | None = args.compare_to
    compare_values: dict[str, int | None] | None = None
    if compare_path is not None:
        compare_values = _load_compare_snapshot(compare_path)
        if compare_values is None:
            return 3

    async with open_link(port) as link:
        values = await capture_snapshot(link.for_unit(slave), family)

    captured_at = datetime.now()
    output_path = _resolve_unique_output_path(
        output_dir,
        family=family.name,
        slave=slave,
        label=label,
        timestamp=captured_at,
    )
    payload = build_payload(args, family, values, timestamp=captured_at)
    try:
        write_json_atomic(output_path, payload)
    except OSError as err:
        print(f"ERROR: could not write snapshot {output_path}: {err}")
        return 1

    readable = sum(1 for value in values.values() if value is not None)
    print(f"captured {family.name} snapshot to {output_path} ({readable}/{len(values)} registers)")

    if compare_path is None and args.compare_latest:
        compare_path = find_latest_capture(
            output_dir,
            family=family.name,
            slave=slave,
            exclude=output_path,
        )
        if compare_path is None:
            print(f"no earlier {family.name} capture for slave {slave} to compare against")
            return 0
        compare_values = _load_compare_snapshot(compare_path)
        if compare_values is None:
            return 3

    if compare_path is not None and compare_values is not None:
        print(f"diff against {compare_path}")
        print_diff(compare_values, values)
    return 0


if __name__ == "__main__":
    run(main)
