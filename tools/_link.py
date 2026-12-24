"""Serial link settings and helpers shared by the gateway tools.

The tools run without Home Assistant, so they keep their own copy of the link
settings instead of importing them from the integration.
"""

from __future__ import annotations

import argparse
import asyncio
import statistics
import time
from collections.abc import AsyncIterator, Awaitable, Callable, Sequence
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Protocol

from modbus_connection import (
    ModbusConnectionError,
    ModbusError,
    ModbusSerialParams,
    ModbusTcpParams,
)
from modbus_connection.tmodbus import ModbusConnection, TmodbusUnit

DEFAULT_PORT = "/dev/ttyACM0"
DEFAULT_NETWORK_PORT = 5020
DEFAULT_MODBUS_TCP_PORT = 502
GATEWAY_DEVICE_ID = 1
TIMEOUT = 0.8
NETWORK_TIMEOUT = 5.0
REQUEST_GAP_SECONDS = 0.1
MAX_REGISTERS_PER_READ = 120
_SOCKET_BAUDRATE = 115200

REGISTER_GATEWAY_NUMBER_OF_NODES = 43901
REGISTER_GATEWAY_NODE_ADDRESS_1 = 43902

# The Meltem app's gateway setup writes the cloud credential, the cloud URL and
# a GUID field here (docs/dev/APK_ANALYSIS.md), so no tool may read the block.
GATEWAY_SETUP_BLOCK = (41030, 41098)
# Baud rate (30000) and Modbus slave address (30002); wrong values silence the unit.
UNIT_BUS_CONFIG_BLOCK = (30000, 30002)


class LinkOpenError(Exception):
    """The serial port could not be opened, usually because it is in use."""


class ForbiddenReadError(Exception):
    """A tool tried to read registers that must never be read."""


class ForbiddenWriteError(Exception):
    """A tool tried to write registers or addresses that must never be written."""


def _check_read_unit(unit_id: int) -> None:
    if unit_id == 0:
        raise ForbiddenReadError("refusing to read from the Modbus broadcast address 0")
    if not 1 <= unit_id <= 247:
        raise ForbiddenReadError(
            f"refusing to read from invalid Modbus address {unit_id}; expected 1..247"
        )


def _check_write_unit(unit_id: int) -> None:
    if unit_id == 0:
        raise ForbiddenWriteError("refusing to write to the Modbus broadcast address 0")
    if not 1 <= unit_id <= 247:
        raise ForbiddenWriteError(
            f"refusing to write to invalid Modbus address {unit_id}; expected 1..247"
        )
    if unit_id == GATEWAY_DEVICE_ID:
        raise ForbiddenWriteError(f"refusing to write to the gateway (unit {GATEWAY_DEVICE_ID})")


def check_read_allowed(unit_id: int, address: int, count: int) -> None:
    """Raise ``ForbiddenReadError`` if a read uses broadcast, invalid bounds, or gateway setup."""

    _check_read_unit(unit_id)
    if count <= 0:
        raise ForbiddenReadError(f"refusing read with non-positive register count {count}")
    end = address + count - 1
    if address < 0 or end > 0xFFFF:
        raise ForbiddenReadError(f"refusing out-of-range register read {address}..{end}")
    first, last = GATEWAY_SETUP_BLOCK
    if unit_id == GATEWAY_DEVICE_ID and address <= last and end >= first:
        raise ForbiddenReadError(
            f"refusing to read {address}..{end} on the gateway: "
            f"{first}..{last} hold its cloud credential and binding"
        )


def check_write_allowed(unit_id: int, address: int, count: int = 1) -> None:
    """Raise ``ForbiddenWriteError`` if a write targets broadcast, the gateway, or bus config."""

    if unit_id == 0:
        raise ForbiddenWriteError("refusing to write to the Modbus broadcast address 0")
    if not 1 <= unit_id <= 247:
        raise ForbiddenWriteError(
            f"refusing to write to invalid Modbus address {unit_id}; expected 1..247"
        )
    if count <= 0:
        raise ForbiddenWriteError(f"refusing write with non-positive register count {count}")
    end = address + count - 1
    if address < 0 or end > 0xFFFF:
        raise ForbiddenWriteError(f"refusing out-of-range register write {address}..{end}")
    if unit_id == GATEWAY_DEVICE_ID:
        raise ForbiddenWriteError(
            f"refusing to write {address}..{end} on the gateway (unit {GATEWAY_DEVICE_ID})"
        )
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
        if sub_function != 0:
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
    """A connection whose units refuse reads of the gateway's setup block."""

    def for_unit(self, unit_id: int) -> TmodbusUnit:
        return GuardedUnit(self, unit_id)


class ModbusReader(Protocol):
    """The holding-register read interface shared by the gateway tools."""

    def read_holding_registers(self, address: int, count: int) -> Awaitable[list[int]]: ...

    def read_input_registers(self, address: int, count: int) -> Awaitable[list[int]]: ...


@dataclass(frozen=True)
class Sample:
    """One timed request, or one timed request sequence."""

    ok: bool
    latency_ms: float
    detail: str = ""


def serial_params(port: str) -> ModbusSerialParams:
    """Return the gateway's fixed link settings: 19200 baud, 8E1."""

    return ModbusSerialParams(device=port, baudrate=19200, bytesize=8, parity="E", stopbits=1)


def _split_host_port(endpoint: str, default_port: int) -> tuple[str, int]:
    endpoint = endpoint.strip()
    if not endpoint:
        raise ValueError("network endpoint requires a host")
    if endpoint.startswith("["):
        host, bracket, rest = endpoint[1:].partition("]")
        if not bracket or not host:
            raise ValueError(f"invalid IPv6 endpoint {endpoint!r}")
        if not rest:
            return host, default_port
        if not rest.startswith(":"):
            raise ValueError(f"invalid IPv6 endpoint {endpoint!r}")
        port_text = rest[1:]
    elif endpoint.count(":") == 1:
        host, _, port_text = endpoint.partition(":")
        if not host:
            raise ValueError(f"invalid network endpoint {endpoint!r}")
    else:
        return endpoint, default_port
    try:
        port = int(port_text)
    except ValueError as err:
        raise ValueError(f"invalid TCP port {port_text!r}") from err
    if not 1 <= port <= 65535:
        raise ValueError("TCP port must be between 1 and 65535")
    return host, port


def link_params(port: str) -> tuple[ModbusSerialParams | ModbusTcpParams, float]:
    """Return connection parameters and timeout for serial, RTU-over-TCP, or Modbus TCP."""

    for prefix in ("socket://", "rtu-over-tcp://"):
        if port.startswith(prefix):
            host, tcp_port = _split_host_port(port.removeprefix(prefix), DEFAULT_NETWORK_PORT)
            bracketed = f"[{host}]" if ":" in host else host
            return (
                ModbusSerialParams(
                    device=f"socket://{bracketed}:{tcp_port}",
                    baudrate=_SOCKET_BAUDRATE,
                    framer="rtu",
                ),
                NETWORK_TIMEOUT,
            )
    for prefix in ("tcp://", "modbus-tcp://"):
        if port.startswith(prefix):
            host, tcp_port = _split_host_port(port.removeprefix(prefix), DEFAULT_MODBUS_TCP_PORT)
            return ModbusTcpParams(host=host, port=tcp_port), NETWORK_TIMEOUT
    return serial_params(port), TIMEOUT


@asynccontextmanager
async def open_link(
    port: str, *, message_spacing: float | None = REQUEST_GAP_SECONDS
) -> AsyncIterator[ModbusConnection]:
    """Open the gateway link and close it again on exit.

    Benchmarks pass ``message_spacing=None`` and sleep their own gap, so the gap
    never counts as latency.
    """

    try:
        params, timeout = link_params(port)
    except ValueError as err:
        raise LinkOpenError(f"invalid gateway connection {port!r}: {err}") from err
    link = GuardedModbusConnection(params, timeout=timeout, message_spacing=message_spacing)
    try:
        await link.connect()
    except ModbusConnectionError as err:
        raise LinkOpenError(f"could not open gateway connection on {port}: {err}") from err
    try:
        yield link
    finally:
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

    (node_count,) = await gateway.read_holding_registers(REGISTER_GATEWAY_NUMBER_OF_NODES, 1)
    await asyncio.sleep(gap)
    if node_count <= 0:
        return []
    addresses = await gateway.read_holding_registers(
        REGISTER_GATEWAY_NODE_ADDRESS_1, min(32, node_count)
    )
    await asyncio.sleep(gap)
    discovered: list[int] = []
    seen: set[int] = set()
    for raw_address in addresses:
        address = int(raw_address)
        if not 2 <= address <= 247 or address in seen:
            continue
        seen.add(address)
        discovered.append(address)
    return discovered


def elapsed_ms(start: float) -> float:
    """Return the milliseconds since ``start``, a ``time.perf_counter()`` reading."""

    return (time.perf_counter() - start) * 1000


def print_summary(samples: list[Sample]) -> int:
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
        parser.add_argument("--slave", type=int, required=True, help="Modbus address of the unit.")
    return parser


def parse_addresses(value: str) -> list[int]:
    """Parse a comma-separated list of Modbus addresses."""

    return [int(part) for part in value.split(",") if part.strip()]


def parse_register_range(value: str) -> tuple[int, int]:
    """Parse ``start:count`` or ``start-end`` into an inclusive (start, end) pair."""

    if ":" in value:
        start_s, count_s = value.split(":", 1)
        try:
            start, count = int(start_s), int(count_s)
        except ValueError as err:
            raise argparse.ArgumentTypeError(f"invalid register range {value!r}") from err
        if count <= 0:
            raise argparse.ArgumentTypeError("count must be > 0")
        end = start + count - 1
    elif "-" in value:
        start_s, end_s = value.split("-", 1)
        try:
            start, end = int(start_s), int(end_s)
        except ValueError as err:
            raise argparse.ArgumentTypeError(f"invalid register range {value!r}") from err
        if end < start:
            raise argparse.ArgumentTypeError("end must be >= start")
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
