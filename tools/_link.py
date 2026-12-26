"""Gateway link settings and helpers shared by the standalone CLI tools.

The tools run without Home Assistant, so they keep their own copy of the link
settings instead of importing them from the integration.
"""

from __future__ import annotations

import argparse
import asyncio
import ipaddress
import math
import re
import statistics
import time
from collections.abc import AsyncIterator, Awaitable, Callable, Sequence
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass
from typing import Final, Literal, Protocol, TypeIs

from modbus_connection import (
    ModbusConnectionError,
    ModbusError,
    ModbusSerialParams,
    ModbusTcpParams,
    ModbusTimeoutError,
)
from modbus_connection.tmodbus import ModbusConnection, TmodbusUnit

DEFAULT_PORT: Final = "/dev/ttyACM0"
DEFAULT_NETWORK_PORT: Final = 5020
DEFAULT_MODBUS_TCP_PORT: Final = 502
GATEWAY_DEVICE_ID: Final = 1
TIMEOUT: Final = 0.8
NETWORK_TIMEOUT: Final = 5.0
REQUEST_GAP_SECONDS: Final = 0.1
MAX_REGISTERS_PER_READ: Final = 120
_FIXED_BAUDRATE: Final = 19200
_FIXED_BYTESIZE: Final = 8
_FIXED_PARITY: Final = "E"
_FIXED_STOPBITS: Final = 1
_SOCKET_BAUDRATE: Final = 115200
_MAX_NODE_ADDRESSES: Final = 32
_MIN_MODBUS_UNIT_ID: Final = 1
_MAX_MODBUS_UNIT_ID: Final = 247

_HOST_LABEL: Final = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\Z")
_IPV6_SCOPE: Final = re.compile(r"[A-Za-z0-9_.-]+\Z")
_RTU_OVER_TCP_SCHEMES: Final = frozenset({"socket", "rtu-over-tcp"})
_MODBUS_TCP_SCHEMES: Final = frozenset({"tcp", "modbus-tcp"})

REGISTER_GATEWAY_NUMBER_OF_NODES: Final = 43901
REGISTER_GATEWAY_NODE_ADDRESS_1: Final = 43902

# The Meltem app's gateway setup writes the cloud credential, the cloud URL and
# a GUID field here (docs/dev/APK_ANALYSIS.md), so no tool may read the block.
GATEWAY_SETUP_BLOCK: Final = (41030, 41098)
# Baud rate (30000) and Modbus slave address (30002); wrong values silence the unit.
UNIT_BUS_CONFIG_BLOCK: Final = (30000, 30002)


class LinkOpenError(Exception):
    """The gateway link could not be opened or its endpoint was invalid."""


class ForbiddenReadError(Exception):
    """A tool tried to read registers that must never be read."""


class ForbiddenWriteError(Exception):
    """A tool tried to write registers or addresses that must never be written."""


def _is_strict_int(value: object) -> TypeIs[int]:
    """Return True for ``int`` values excluding ``bool``."""

    return isinstance(value, int) and not isinstance(value, bool)


def _check_unit_id(
    unit_id: int,
    *,
    action: Literal["read", "write"],
    error_type: type[ForbiddenReadError | ForbiddenWriteError],
) -> None:
    preposition = "from" if action == "read" else "to"
    if not _is_strict_int(unit_id):
        raise error_type(
            f"refusing to {action} {preposition} invalid Modbus address {unit_id!r}; "
            f"expected {_MIN_MODBUS_UNIT_ID}..{_MAX_MODBUS_UNIT_ID}"
        )
    if unit_id == 0:
        raise error_type(f"refusing to {action} {preposition} the Modbus broadcast address 0")
    if not _MIN_MODBUS_UNIT_ID <= unit_id <= _MAX_MODBUS_UNIT_ID:
        raise error_type(
            f"refusing to {action} {preposition} invalid Modbus address {unit_id}; "
            f"expected {_MIN_MODBUS_UNIT_ID}..{_MAX_MODBUS_UNIT_ID}"
        )


def _check_read_unit(unit_id: int) -> None:
    _check_unit_id(unit_id, action="read", error_type=ForbiddenReadError)


def _check_write_unit(unit_id: int) -> None:
    _check_unit_id(unit_id, action="write", error_type=ForbiddenWriteError)
    if unit_id == GATEWAY_DEVICE_ID:
        raise ForbiddenWriteError(f"refusing to write to the gateway (unit {GATEWAY_DEVICE_ID})")


def _validate_register_span(
    address: int,
    count: int,
    *,
    action: Literal["read", "write"],
    error_type: type[ForbiddenReadError | ForbiddenWriteError],
) -> int:
    if not _is_strict_int(count):
        raise error_type(f"refusing {action} with invalid register count {count!r}")
    if count <= 0:
        raise error_type(f"refusing {action} with non-positive register count {count}")
    if not _is_strict_int(address):
        raise error_type(f"refusing {action} with invalid register address {address!r}")
    end = address + count - 1
    if address < 0 or end > 0xFFFF:
        raise error_type(f"refusing out-of-range register {action} {address}..{end}")
    return end


def check_read_allowed(unit_id: int, address: int, count: int) -> None:
    """Raise ``ForbiddenReadError`` if a read uses broadcast, invalid bounds, or gateway setup."""

    _check_read_unit(unit_id)
    end = _validate_register_span(address, count, action="read", error_type=ForbiddenReadError)
    first, last = GATEWAY_SETUP_BLOCK
    if unit_id == GATEWAY_DEVICE_ID and address <= last and end >= first:
        raise ForbiddenReadError(
            f"refusing to read {address}..{end} on the gateway: "
            f"{first}..{last} hold its cloud credential and binding"
        )


def check_write_allowed(unit_id: int, address: int, count: int = 1) -> None:
    """Raise ``ForbiddenWriteError`` if a write targets broadcast, the gateway, or bus config."""

    _check_write_unit(unit_id)
    end = _validate_register_span(address, count, action="write", error_type=ForbiddenWriteError)
    first, last = UNIT_BUS_CONFIG_BLOCK
    if address <= last and end >= first:
        raise ForbiddenWriteError(
            f"refusing to write {address}..{end} on unit {unit_id}: "
            f"{first}..{last} configure the unit's bus link and Modbus address"
        )


class GuardedUnit(TmodbusUnit):
    """A unit that refuses reads and writes of forbidden addresses, registers, or functions."""

    def __init__(self, connection: ModbusConnection, unit_id: int) -> None:
        super().__init__(connection, unit_id)
        self._guarded_unit_id = unit_id

    async def read_holding_registers(self, address: int, count: int) -> list[int]:
        check_read_allowed(self._guarded_unit_id, address, count)
        return await super().read_holding_registers(address, count)

    async def read_input_registers(self, address: int, count: int) -> list[int]:
        check_read_allowed(self._guarded_unit_id, address, count)
        return await super().read_input_registers(address, count)

    async def read_coils(self, address: int, count: int) -> list[bool]:
        _check_read_unit(self._guarded_unit_id)
        return await super().read_coils(address, count)

    async def read_discrete_inputs(self, address: int, count: int) -> list[bool]:
        _check_read_unit(self._guarded_unit_id)
        return await super().read_discrete_inputs(address, count)

    async def read_exception_status(self) -> int:
        _check_read_unit(self._guarded_unit_id)
        return await super().read_exception_status()

    async def get_comm_event_counter(self) -> tuple[bool, int]:
        _check_read_unit(self._guarded_unit_id)
        return await super().get_comm_event_counter()

    async def get_comm_event_log(self) -> bytes:
        _check_read_unit(self._guarded_unit_id)
        return await super().get_comm_event_log()

    async def report_server_id(self) -> bytes:
        _check_read_unit(self._guarded_unit_id)
        return await super().report_server_id()

    async def read_device_identification(self) -> dict[int, bytes]:
        _check_read_unit(self._guarded_unit_id)
        return await super().read_device_identification()

    async def read_fifo_queue(self, address: int) -> list[int]:
        _check_read_unit(self._guarded_unit_id)
        return await super().read_fifo_queue(address)

    async def read_file_record(self, file: int, record: int, length: int) -> list[int]:
        _check_read_unit(self._guarded_unit_id)
        return await super().read_file_record(file, record, length)

    async def diagnostics(self, sub_function: int, data: int = 0) -> int:
        _check_read_unit(self._guarded_unit_id)
        if not _is_strict_int(sub_function) or sub_function != 0:
            raise ForbiddenWriteError(
                f"refusing diagnostics sub-function {sub_function} on unit "
                f"{self._guarded_unit_id}; only sub-function 0 (return query data) is safe"
            )
        return await super().diagnostics(sub_function, data)

    async def write_register(self, address: int, value: int) -> None:
        check_write_allowed(self._guarded_unit_id, address)
        await super().write_register(address, value)

    async def write_registers(self, address: int, values: Sequence[int]) -> None:
        check_write_allowed(self._guarded_unit_id, address, len(values))
        await super().write_registers(address, list(values))

    async def mask_write_register(self, address: int, and_mask: int, or_mask: int) -> None:
        check_write_allowed(self._guarded_unit_id, address)
        await super().mask_write_register(address, and_mask, or_mask)

    async def read_write_registers(
        self,
        read_address: int,
        read_count: int,
        write_address: int,
        write_values: list[int],
    ) -> list[int]:
        check_read_allowed(self._guarded_unit_id, read_address, read_count)
        check_write_allowed(self._guarded_unit_id, write_address, len(write_values))
        return await super().read_write_registers(
            read_address, read_count, write_address, write_values
        )

    async def write_coil(self, address: int, value: bool) -> None:
        _check_write_unit(self._guarded_unit_id)
        await super().write_coil(address, value)

    async def write_coils(self, address: int, values: list[bool]) -> None:
        _check_write_unit(self._guarded_unit_id)
        await super().write_coils(address, values)

    async def write_file_record(self, file: int, record: int, values: list[int]) -> None:
        _check_write_unit(self._guarded_unit_id)
        await super().write_file_record(file, record, values)


class GuardedModbusConnection(ModbusConnection):
    """A connection whose units guard against forbidden reads, writes, and diagnostics."""

    def for_unit(self, unit_id: int) -> TmodbusUnit:
        return GuardedUnit(self, unit_id)


class ModbusReader(Protocol):
    """The holding-register read interface shared by the gateway tools."""

    def read_holding_registers(self, address: int, count: int) -> Awaitable[list[int]]: ...

    def read_input_registers(self, address: int, count: int) -> Awaitable[list[int]]: ...


@dataclass(frozen=True, slots=True)
class Sample:
    """One timed request, or one timed request sequence."""

    ok: bool
    latency_ms: float
    detail: str = ""


def _parse_ascii_uint(text: str) -> int | None:
    """Parse a non-empty ASCII decimal integer without signs, underscores, or Unicode digits."""

    if text and text.isascii() and text.isdigit():
        return int(text)
    return None


def _validate_non_negative_duration(value: float, *, name: str) -> None:
    if (
        isinstance(value, bool)
        or not isinstance(value, (int, float))
        or not math.isfinite(value)
        or value < 0
    ):
        raise ValueError(f"{name} must be a non-negative finite number")


def serial_params(port: str) -> ModbusSerialParams:
    """Return the gateway's fixed serial link settings: 19200 baud, 8E1."""

    if not isinstance(port, str):
        raise ValueError("serial device path must be a string")
    device = port.strip()
    if not device or "://" in device or not device.isprintable():
        raise ValueError("serial device path must be a non-empty device path")
    return ModbusSerialParams(
        device=device,
        baudrate=_FIXED_BAUDRATE,
        bytesize=_FIXED_BYTESIZE,
        parity=_FIXED_PARITY,
        stopbits=_FIXED_STOPBITS,
    )


def _normalize_host(host: str, *, ipv6_only: bool = False) -> str:
    """Validate and normalize an IP literal or DNS hostname without resolving it."""

    if not host or host != host.strip():
        raise ValueError(f"invalid network host {host!r}")
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        if ipv6_only:
            raise ValueError(f"invalid IPv6 host {host!r}") from None
    else:
        if ipv6_only and not isinstance(address, ipaddress.IPv6Address):
            raise ValueError(f"invalid IPv6 host {host!r}")
        if (
            isinstance(address, ipaddress.IPv6Address)
            and address.scope_id is not None
            and not _IPV6_SCOPE.fullmatch(address.scope_id)
        ):
            raise ValueError(f"invalid IPv6 scope {address.scope_id!r}")
        return str(address)

    try:
        hostname = host.encode("idna").decode("ascii").lower()
    except UnicodeError as err:
        raise ValueError(f"invalid network host {host!r}") from err
    labels = hostname[:-1] if hostname.endswith(".") else hostname
    parts = labels.split(".")
    if (
        len(labels) > 253
        or parts[-1].isdigit()
        or any(not _HOST_LABEL.fullmatch(label) for label in parts)
    ):
        raise ValueError(f"invalid network host {host!r}")
    return hostname


def _parse_tcp_port(port_text: str) -> int:
    port = _parse_ascii_uint(port_text)
    if port is None:
        raise ValueError(f"invalid TCP port {port_text!r}")
    if not 1 <= port <= 65535:
        raise ValueError("TCP port must be between 1 and 65535")
    return port


def _split_host_port(endpoint: str, default_port: int) -> tuple[str, int]:
    if not endpoint.strip():
        raise ValueError("network endpoint requires a host")
    if endpoint != endpoint.strip():
        raise ValueError(f"invalid network endpoint {endpoint!r}")
    if endpoint.startswith("["):
        host_part, bracket, rest = endpoint[1:].partition("]")
        if not bracket or not host_part:
            raise ValueError(f"invalid IPv6 endpoint {endpoint!r}")
        if rest and not rest.startswith(":"):
            raise ValueError(f"invalid IPv6 endpoint {endpoint!r}")
        host = _normalize_host(host_part, ipv6_only=True)
        port = _parse_tcp_port(rest[1:]) if rest else default_port
        return host, port
    colon_count = endpoint.count(":")
    if colon_count == 0:
        return _normalize_host(endpoint), default_port
    if colon_count == 1:
        host_part, _, port_text = endpoint.partition(":")
        if not host_part:
            raise ValueError(f"invalid network endpoint {endpoint!r}")
        return _normalize_host(host_part), _parse_tcp_port(port_text)
    # Bare IPv6 literals contain at least two colons and take the default port;
    # malformed multi-colon strings like ``host:1:2`` are rejected here.
    return _normalize_host(endpoint, ipv6_only=True), default_port


def link_params(port: str) -> tuple[ModbusSerialParams | ModbusTcpParams, float]:
    """Return connection parameters and timeout for serial, RTU-over-TCP, or Modbus TCP."""

    if not isinstance(port, str):
        raise ValueError("gateway connection must be a string")
    cleaned = port.strip()
    if "://" in cleaned:
        scheme, _, endpoint = cleaned.partition("://")
        scheme_lower = scheme.lower()
        if scheme_lower in _RTU_OVER_TCP_SCHEMES:
            host, tcp_port = _split_host_port(endpoint, DEFAULT_NETWORK_PORT)
            bracketed = f"[{host}]" if ":" in host else host
            return (
                ModbusSerialParams(
                    device=f"socket://{bracketed}:{tcp_port}",
                    baudrate=_SOCKET_BAUDRATE,
                    framer="rtu",
                ),
                NETWORK_TIMEOUT,
            )
        if scheme_lower in _MODBUS_TCP_SCHEMES:
            host, tcp_port = _split_host_port(endpoint, DEFAULT_MODBUS_TCP_PORT)
            return ModbusTcpParams(host=host, port=tcp_port), NETWORK_TIMEOUT
        raise ValueError(f"unsupported gateway connection scheme {scheme!r}")
    return serial_params(cleaned), TIMEOUT


@asynccontextmanager
async def open_link(
    port: str, *, message_spacing: float | None = REQUEST_GAP_SECONDS
) -> AsyncIterator[ModbusConnection]:
    """Open the gateway link and close it again on exit.

    Benchmarks pass ``message_spacing=None`` and sleep their own gap, so the gap
    never counts as latency.
    """

    if message_spacing is not None:
        _validate_non_negative_duration(message_spacing, name="message_spacing")
    try:
        params, timeout = link_params(port)
    except ValueError as err:
        raise LinkOpenError(f"invalid gateway connection {port!r}: {err}") from err
    link = GuardedModbusConnection(params, timeout=timeout, message_spacing=message_spacing)
    try:
        try:
            await link.connect()
        except (ModbusConnectionError, ModbusTimeoutError) as err:
            raise LinkOpenError(f"could not open gateway connection on {port}: {err}") from err
        yield link
    finally:
        with suppress(ModbusConnectionError):
            await link.close()


async def read_or_none(unit: ModbusReader, address: int, count: int) -> list[int] | None:
    """Read holding registers, or return None when the unit refuses or stays silent.

    A lost link still raises, so a dead port does not pass for a silent unit.
    """

    try:
        return await unit.read_holding_registers(address, count)
    except ModbusConnectionError:
        raise
    except ModbusError:
        return None


async def discover_units(gateway: ModbusReader, *, gap: float = 0.0) -> list[int]:
    """Return the unit addresses configured in the gateway's bridge registers."""

    _validate_non_negative_duration(gap, name="gap")
    (node_count,) = await gateway.read_holding_registers(REGISTER_GATEWAY_NUMBER_OF_NODES, 1)
    if gap > 0:
        await asyncio.sleep(gap)
    if node_count <= 0:
        return []
    addresses = await gateway.read_holding_registers(
        REGISTER_GATEWAY_NODE_ADDRESS_1, min(_MAX_NODE_ADDRESSES, node_count)
    )
    if gap > 0:
        await asyncio.sleep(gap)
    discovered: list[int] = []
    seen: set[int] = set()
    for raw_address in addresses:
        address = int(raw_address)
        if not 2 <= address <= _MAX_MODBUS_UNIT_ID or address in seen:
            continue
        seen.add(address)
        discovered.append(address)
    return discovered


def elapsed_ms(start: float) -> float:
    """Return the milliseconds since ``start``, a ``time.perf_counter()`` reading."""

    return (time.perf_counter() - start) * 1000


async def sleep_interval(round_start: float, interval: float) -> None:
    """Sleep the remaining time of an interval starting at monotonic ``round_start``."""

    await asyncio.sleep(max(0.0, interval - (time.monotonic() - round_start)))


def print_summary(samples: Sequence[Sample]) -> int:
    """Print the request counts and latencies; return 1 if any sample failed, else 0."""

    latencies = [sample.latency_ms for sample in samples if sample.ok]
    failed = len(samples) - len(latencies)
    print()
    print("summary:")
    print(f"  total requests: {len(samples)}")
    print(f"  successful:     {len(latencies)}")
    print(f"  failed:         {failed}")
    if latencies:
        print(f"  avg latency:    {statistics.mean(latencies):.1f} ms")
        if len(latencies) >= 20:
            print(f"  p95 latency:    {statistics.quantiles(latencies, n=20)[18]:.1f} ms")
        else:
            print(f"  max latency:    {max(latencies):.1f} ms")
    return 1 if failed else 0


def _parse_modbus_address(value: str) -> int:
    """Parse one Modbus unit address in the valid 1..247 range."""

    part = value.strip()
    address = _parse_ascii_uint(part)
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


def tool_parser(description: str, *, slave: bool = False) -> argparse.ArgumentParser:
    """Return an argument parser with ``--port`` and, if asked for, a required ``--slave``."""

    parser = argparse.ArgumentParser(description=description)
    parser.add_argument(
        "--port",
        default=DEFAULT_PORT,
        help="Serial device (/dev/ttyACM0, COM3), socket://HOST[:PORT] for RTU over TCP, "
        "or tcp://HOST[:PORT] for Modbus TCP/MBAP (default: %(default)s).",
    )
    if slave:
        parser.add_argument(
            "--slave",
            type=_parse_modbus_address,
            required=True,
            help="Modbus address of the unit (1..247).",
        )
    return parser


def parse_addresses(value: str) -> list[int]:
    """Parse a non-empty comma-separated list of Modbus addresses (1..247)."""

    if not isinstance(value, str) or not value.strip():
        raise argparse.ArgumentTypeError(
            f"provide at least one Modbus address ({_MIN_MODBUS_UNIT_ID}..{_MAX_MODBUS_UNIT_ID})"
        )
    addresses: list[int] = []
    for raw_part in value.split(","):
        if not raw_part.strip():
            raise argparse.ArgumentTypeError(
                f"empty Modbus address in {value!r}; "
                f"expected comma-separated integers ({_MIN_MODBUS_UNIT_ID}..{_MAX_MODBUS_UNIT_ID})"
            )
        addresses.append(_parse_modbus_address(raw_part))
    return addresses


def parse_register_range(value: str) -> tuple[int, int]:
    """Parse ``start:count`` or ``start-end`` into an inclusive (start, end) pair."""

    cleaned = value.strip()
    if ":" in cleaned:
        start_s, count_s = cleaned.split(":", 1)
        parsed_start = _parse_ascii_uint(start_s)
        parsed_count = _parse_ascii_uint(count_s)
        if parsed_start is None or parsed_count is None:
            raise argparse.ArgumentTypeError(f"invalid register range {value!r}")
        if parsed_count <= 0:
            raise argparse.ArgumentTypeError("count must be > 0")
        start, end = parsed_start, parsed_start + parsed_count - 1
    elif "-" in cleaned:
        start_s, end_s = cleaned.split("-", 1)
        parsed_start = _parse_ascii_uint(start_s)
        parsed_end = _parse_ascii_uint(end_s)
        if parsed_start is None or parsed_end is None:
            raise argparse.ArgumentTypeError(f"invalid register range {value!r}")
        if parsed_end < parsed_start:
            raise argparse.ArgumentTypeError("end must be >= start")
        start, end = parsed_start, parsed_end
    else:
        raise argparse.ArgumentTypeError("range must use start:count or start-end")
    if not 0 <= start <= end <= 0xFFFF:
        raise argparse.ArgumentTypeError("register addresses must be between 0 and 65535")
    return start, end


def run(
    main: Callable[[], Awaitable[int]],
    *,
    lost_link_errors: tuple[type[Exception], ...] = (),
) -> None:
    """Run a tool's main coroutine and exit with its code; link failures exit with 2.

    ``lost_link_errors`` names further exceptions that mean the link went down.
    """

    connection_errors: tuple[type[BaseException], ...] = (
        ModbusConnectionError,
        *lost_link_errors,
    )
    try:
        exit_code = asyncio.run(main())
    except KeyboardInterrupt:
        exit_code = 0
    except LinkOpenError as err:
        print(f"ERROR: {err}")
        exit_code = 2
    except (ForbiddenReadError, ForbiddenWriteError) as err:
        print(f"ERROR: {err}")
        exit_code = 1
    except connection_errors as err:
        print(f"ERROR: lost the gateway connection: {err}")
        exit_code = 2
    except ModbusError as err:
        print(f"ERROR: {type(err).__name__}: {err}")
        exit_code = 1
    raise SystemExit(exit_code)
