"""Write one or more Meltem holding registers to a unit.

This helper is intentionally small and explicit so we can reproduce app-origin
register writes during reverse-engineering sessions.
"""

from __future__ import annotations

import argparse
from collections.abc import Awaitable, Sequence
from typing import Final, Protocol, TypeIs

from modbus_connection import ModbusConnectionError, ModbusError

from tools._link import check_write_allowed, open_link, run, tool_parser

_MAX_REGISTER_U16: Final = 0xFFFF


class RegisterWriter(Protocol):
    """Single-register write interface used by this tool."""

    def write_register(self, address: int, value: int) -> Awaitable[None]: ...


def _is_strict_int(value: object) -> TypeIs[int]:
    """Return True for ``int`` values excluding ``bool``."""

    return isinstance(value, int) and not isinstance(value, bool)


def _is_ascii_digits(text: str) -> bool:
    """Return True for a non-empty ASCII decimal digit string."""

    return bool(text) and text.isascii() and text.isdigit()


def _parse_u16_digits(text: str, *, field: str) -> int:
    """Convert an ASCII digit string to an unsigned 16-bit integer (0..65535)."""

    try:
        parsed = int(text)
    except ValueError as err:
        raise argparse.ArgumentTypeError(
            f"{field} must be between 0 and {_MAX_REGISTER_U16}"
        ) from err
    if parsed > _MAX_REGISTER_U16:
        raise argparse.ArgumentTypeError(
            f"{field} {parsed} must be between 0 and {_MAX_REGISTER_U16}"
        )
    return parsed


def parse_write(value: str) -> tuple[int, int]:
    """Parse one write pair in ADDRESS=VALUE form."""

    if not isinstance(value, str):
        raise argparse.ArgumentTypeError(f"invalid write {value!r}; expected ADDRESS=VALUE")
    cleaned = value.strip()
    address_text, separator, register_text = cleaned.partition("=")
    if not separator:
        raise argparse.ArgumentTypeError("write must look like ADDRESS=VALUE")
    if not (_is_ascii_digits(address_text) and _is_ascii_digits(register_text)):
        raise argparse.ArgumentTypeError(f"invalid write {value!r}; expected ADDRESS=VALUE")
    address = _parse_u16_digits(address_text, field="register address")
    register_value = _parse_u16_digits(register_text, field="register value")
    return address, register_value


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = tool_parser("Write one or more Meltem holding registers.", slave=True)
    parser.add_argument(
        "--write",
        action="append",
        type=parse_write,
        required=True,
        metavar="ADDRESS=VALUE",
        help="Register write in ADDRESS=VALUE form. Repeat in execution order.",
    )
    parser.add_argument(
        "--keep-going",
        action="store_true",
        help="Continue after a failed write. By default the sequence stops, so a "
        "trailing apply (41132) never activates a half-written mode.",
    )
    return parser.parse_args(argv)


def validate_writes(slave: int, writes: Sequence[tuple[int, int]]) -> None:
    """Validate unit address, write safety rules, and u16 bounds before opening the link."""

    if not writes:
        raise ValueError("at least one register write is required")
    for address, register_value in writes:
        check_write_allowed(slave, address)
        if not _is_strict_int(register_value) or not 0 <= register_value <= _MAX_REGISTER_U16:
            raise ValueError(
                f"register value {register_value!r} must be an integer between 0 and "
                f"{_MAX_REGISTER_U16}"
            )


async def execute_writes(
    unit: RegisterWriter,
    writes: Sequence[tuple[int, int]],
    *,
    keep_going: bool = False,
) -> int:
    """Send register writes in order; return 0 if all succeed, else 1."""

    failed = False
    for index, (address, value) in enumerate(writes):
        try:
            await unit.write_register(address, value)
        except ModbusConnectionError:
            raise
        except ModbusError as err:
            detail = f"{type(err).__name__}: {err}" if str(err) else type(err).__name__
            print(f"write {address}={value} -> {detail}")
            failed = True
            if not keep_going:
                skipped = len(writes) - index - 1
                if skipped > 0:
                    print(f"stopped; {skipped} later write(s) not sent")
                break
            continue
        print(f"write {address}={value} -> ok")
    return 1 if failed else 0


async def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)
    port: str = args.port
    slave: int = args.slave
    writes: list[tuple[int, int]] = args.write
    keep_going: bool = args.keep_going

    # Validate every write before opening the link so a rejected sequence sends nothing.
    validate_writes(slave, writes)
    async with open_link(port) as link:
        return await execute_writes(link.for_unit(slave), writes, keep_going=keep_going)


if __name__ == "__main__":
    run(main)
