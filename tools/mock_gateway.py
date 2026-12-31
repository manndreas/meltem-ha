"""Run a stateful RTU-over-TCP mock and optional MBAP bridge for Meltem units.

The register model and the hardware behavior it follows are in
``tools/_mock_model.py``. This module adds the network servers, fault
injection, runtime commands, and the command line; see
``docs/dev/MOCK_GATEWAY.md``.
"""

from __future__ import annotations

import abc
import argparse
import asyncio
import contextlib
import json
import math
import random
import sys
import threading
import time
from collections.abc import AsyncIterator, Callable, Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from types import MappingProxyType
from typing import ClassVar, Final

from custom_components.meltem_ventilation.models import ScheduleSwitchPoint
from tools._mock_model import (
    DEFAULT_MOCK_PAIR_DELAY,
    DEFAULT_MOCK_PAIR_PROFILE,
    GATEWAY_ALLOWED_DST_TYPES,
    GATEWAY_DEFAULT_DST_TYPE,
    GATEWAY_DEFAULT_TZ_OFFSET,
    GATEWAY_MAX_TZ_OFFSET,
    GATEWAY_MIN_TZ_OFFSET,
    ILLEGAL_DATA_VALUE,
    MAX_REGISTER_COUNT,
    MAX_WRITE_REGISTER_COUNT,
    MOCK_PAIR_OUTCOMES,
    NO_HUMIDITY_VALUE,
    NO_SENSOR_VALUE,
    MockGatewayModel,
    MockPairOutcome,
    ModbusException,
    RegisterRange,
    load_register_map,
    load_schedule_file,
    parse_register_range,
    validate_profile,
    validate_unit_address,
)

__all__ = [
    "DEFAULT_UNITS",
    "FAULT_ACTIONS",
    "MAX_REGISTER_COUNT",
    "NO_HUMIDITY_VALUE",
    "NO_SENSOR_VALUE",
    "MbapRtuTcpMockBridge",
    "RtuTcpMockGateway",
    "build_gateway",
    "load_schedule_file",
    "main",
    "parse_args",
    "parse_refused_tags",
    "parse_units",
    "request_echo",
    "rtu_frame",
]

DEFAULT_UNITS: Final = "2:ii_fc_voc,3:ii_f"
DEFAULT_HOST: Final = "127.0.0.1"
DEFAULT_PORT: Final = 5020
FRAGMENT_PAUSE_SECONDS: Final = 0.02
# Longer than the integration's 5 s network timeout, so a missing RTU reply
# reaches the client as silence unless the bridge answers with an exception.
DEFAULT_MBAP_RESPONSE_TIMEOUT: Final = 6.0
# With exceptions, answer well before that timeout, as docs/DIAGNOSTICS.md
# recommends for a real bridge.
DEFAULT_MBAP_BRIDGE_EXCEPTION_TIMEOUT: Final = 1.0
# Bounded retry window when reconnecting to a single-client RTU backend without
# an in-process gateway handle (for example, a separate process or standalone test).
_BACKEND_RECONNECT_RETRY_DELAY: Final = 0.01
_BACKEND_RECONNECT_MAX_ATTEMPTS: Final = 6
_GATEWAY_IDLE_WAIT_MAX_SECONDS: Final = 0.5

type _StreamPair = tuple[asyncio.StreamReader, asyncio.StreamWriter]

# Exception replies the integration maps to distinct errors.
EXCEPTION_FAULTS: Final[Mapping[str, int]] = MappingProxyType(
    {
        "illegal-address": 0x02,
        "ack": 0x05,
        "busy": 0x06,
        "gateway-path": 0x0A,
        "gateway-target": 0x0B,
    }
)
FRAME_FAULTS: Final[tuple[str, ...]] = (
    "bad-crc",
    "short",
    "wrong-unit",
    "wrong-function",
    "wrong-length",
    "wrong-address",
    "wrong-value",
    "fragmented",
    "late",
)
FAULT_ACTIONS: Final[tuple[str, ...]] = ("timeout", "lost-reply", *EXCEPTION_FAULTS, *FRAME_FAULTS)

HELP: Final = f"""Commands (ADDR 1 is the gateway):
  help                               show this list
  status                             show the simulated state
  pair ADDR PROFILE                  add or re-pair a unit and list it in the gateway
  unpair ADDR                        remove a unit from the gateway list; its requests time out
  silent ADDR on|off                 drop or answer requests to a unit
  set ADDR REG VALUE                 set a raw register
  get ADDR REG [COUNT]               show raw registers, ignoring the read rules
  refuse ADDR REG[-REG]              answer reads and writes there with 0x02
  allow ADDR REG[-REG]               undo refuse
  flag ADDR error|filter|frost on|off
                                     set a status flag of a unit
  app ADDR off|low|medium|high|intensive
  app ADDR SUPPLY [EXTRACT]          change a unit as the Meltem app would (airflow in m3/h)
  reboot [WARMUP_S]                  restart the gateway: uptime 0, warm-up, set registers lock
  warmup SECONDS                     start an RF warm-up now
  clock OFFSET_S                     shift the gateway's UTC clock
  settle MS                          delay status and airflow after each committed write
  delay MS | delay ADDR MS           delay all replies, or the replies of one unit
  drop-rate P | corrupt-rate P       drop or corrupt this share of replies (0..1)
  fault ADDR|* ACTION [COUNT]        script the next replies; ACTION is one of
                                     {", ".join(FAULT_ACTIONS)}
  fault clear                        remove all scripted faults
  dump FILE                          write the current registers as a register map"""


def parse_units(value: str) -> dict[int, str]:
    """Parse comma-separated ``address:profile`` pairs, or ``none`` for an empty gateway."""

    stripped = value.strip()
    if not stripped:
        raise argparse.ArgumentTypeError("provide at least one address:profile pair")
    if stripped.lower() == "none":
        return {}
    units: dict[int, str] = {}
    for item in stripped.split(","):
        address_text, separator, profile = item.strip().partition(":")
        if not separator or not address_text or not profile:
            raise argparse.ArgumentTypeError(f"invalid unit {item!r}; expected address:profile")
        try:
            address = validate_unit_address(int(address_text))
            validate_profile(profile)
        except ValueError as err:
            raise argparse.ArgumentTypeError(str(err)) from err
        if address in units:
            raise argparse.ArgumentTypeError(f"duplicate unit address {address}")
        units[address] = profile
    return units


def _parse_cli_units(value: str) -> dict[int, str]:
    """Parse ``--units`` CLI values, accepting ``""`` and ``none`` for a 0-unit gateway."""

    if not value.strip():
        return {}
    return parse_units(value)


def _split_address_option(value: str, expected: str) -> tuple[int, str]:
    address_text, separator, rest = value.partition(":")
    try:
        if not separator or not rest:
            raise ValueError
        return int(address_text), rest
    except ValueError as err:
        raise argparse.ArgumentTypeError(f"invalid {value!r}; expected {expected}") from err


def _parse_strict_uint(text: str) -> int | None:
    return int(text) if text.isascii() and text.isdigit() else None


def parse_refused_tags(value: str) -> tuple[int, tuple[int, ...]]:
    """Parse ``ADDR:TAG[,TAG...]`` into a Modbus address (1..247) and u16 tag IDs."""

    address_text, separator, raw_tags = value.partition(":")
    address = _parse_strict_uint(address_text) if separator and raw_tags else None
    if address is None or not 1 <= address <= 247:
        raise argparse.ArgumentTypeError(
            f"invalid {value!r}; expected ADDR:TAG[,TAG...] with address 1..247"
        )
    tags: list[int] = []
    for part in raw_tags.split(","):
        tag_id = _parse_strict_uint(part)
        if tag_id is None or tag_id > 0xFFFF:
            raise argparse.ArgumentTypeError(
                f"invalid tag ID {part!r} in {value!r}; expected integers between 0 and 65535"
            )
        tags.append(tag_id)
    return address, tuple(tags)


def parse_refusal(value: str) -> tuple[int, RegisterRange]:
    """Parse ``ADDR:REG`` or ``ADDR:FIRST-LAST``."""

    address, registers = _split_address_option(value, "ADDR:REG or ADDR:FIRST-LAST")
    try:
        return address, parse_register_range(registers)
    except ValueError as err:
        raise argparse.ArgumentTypeError(str(err)) from err


def parse_unit_delay(value: str) -> tuple[int, float]:
    """Parse ``ADDR:MS``."""

    address, delay_text = _split_address_option(value, "ADDR:MS")
    try:
        delay = _validate_delay(float(delay_text))
    except ValueError as err:
        raise argparse.ArgumentTypeError(f"invalid delay {delay_text!r}: {err}") from err
    return address, delay


def _validate_rate(rate: float, name: str) -> float:
    if isinstance(rate, bool) or not math.isfinite(rate) or not 0 <= rate <= 1:
        raise ValueError(f"the {name} must be between 0 and 1")
    return rate


def _validate_delay(seconds: float) -> float:
    if isinstance(seconds, bool) or not math.isfinite(seconds) or seconds < 0:
        raise ValueError("delays must be finite and non-negative")
    return seconds


def _validate_positive_timeout(seconds: float) -> float:
    if isinstance(seconds, bool) or not math.isfinite(seconds) or seconds <= 0:
        raise ValueError("backend timeout must be a finite positive number")
    return seconds


def request_echo(address: int, value: int) -> bytes:
    return address.to_bytes(2, "big") + value.to_bytes(2, "big")


def rtu_frame(payload: bytes) -> bytes:
    crc = 0xFFFF
    for byte in payload:
        crc ^= byte
        for _ in range(8):
            crc = (crc >> 1) ^ (0xA001 if crc & 1 else 0)
    return payload + crc.to_bytes(2, "little")


def _exception_frame(unit_id: int, function: int, code: int) -> bytes:
    return rtu_frame(bytes((unit_id, function | 0x80, code)))


def _exception_pdu(function: int, code: int) -> bytes:
    return bytes((function | 0x80, code))


def _distort(action: str | None, response: bytes, address: int, value: int) -> bytes:
    """Return ``response`` as broken by a frame fault."""

    if action == "bad-crc":
        return response[:-1] + bytes((response[-1] ^ 0xFF,))
    if action == "short":
        return response[:-2]
    if action == "wrong-unit":
        return rtu_frame(bytes(((response[0] % 247) + 1,)) + response[1:-2])
    if action == "wrong-function":
        return rtu_frame(response[:1] + bytes((4,)) + response[2:-2])
    if response[1] == 3 and action == "wrong-length":
        return rtu_frame(response[:2] + bytes((response[2] + 2,)) + response[3:-2] + b"\0\0")
    if response[1] in (6, 0x10) and action == "wrong-address":
        return rtu_frame(response[:2] + request_echo((address + 1) & 0xFFFF, value))
    if response[1] in (6, 0x10) and action == "wrong-value":
        return rtu_frame(response[:2] + request_echo(address, (value + 1) & 0xFFFF))
    return response


@dataclass(slots=True)
class _Fault:
    address: int | None
    action: str
    remaining: int


async def _close_writer(writer: asyncio.StreamWriter) -> None:
    """Close ``writer`` without propagating transport errors on peer reset."""

    writer.close()
    with contextlib.suppress(OSError):
        await writer.wait_closed()


class _InvalidRtuResponseError(ConnectionError):
    """Raised when an RTU backend returns a malformed or mismatched reply."""


def _is_rejected_connect_error(err: BaseException) -> bool:
    """Return whether ``err`` indicates a freshly opened backend closed before replying."""

    if isinstance(err, asyncio.IncompleteReadError):
        return not err.partial
    return isinstance(err, (ConnectionResetError, BrokenPipeError, ConnectionAbortedError))


class _AsyncTcpServerBase(abc.ABC):
    """Shared asyncio TCP server lifecycle and single-client tracking for mock servers."""

    _server_name: ClassVar[str]
    _client_label: ClassVar[str]

    def __init__(self, *, single_client: bool = False) -> None:
        self.single_client = single_client
        self._active_clients = 0
        self._idle = asyncio.Event()
        self._idle.set()
        self._writers: set[asyncio.StreamWriter] = set()
        self._tasks: set[asyncio.Task[object]] = set()
        self._server: asyncio.Server | None = None

    @abc.abstractmethod
    async def _handle_client(
        self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None: ...

    def _extra_servers(self) -> list[asyncio.Server]:
        return []

    async def wait_until_idle(self) -> None:
        """Wait until no client session is active."""

        await self._idle.wait()

    @contextlib.contextmanager
    def _track_task(self) -> Iterator[None]:
        task = asyncio.current_task()
        if task is not None:
            self._tasks.add(task)
        try:
            yield
        finally:
            if task is not None:
                self._tasks.discard(task)

    async def start(self, host: str = DEFAULT_HOST, port: int = 0) -> int:
        """Start listening and return the bound port; port ``0`` picks a free one."""

        if self._server is not None:
            raise RuntimeError(f"{self._server_name} is already running")
        self._server = await asyncio.start_server(self._handle_client, host, port)
        return _bound_port(self._server)

    async def close(self) -> None:
        """Stop listening and close active client connections."""

        servers = [*(s for s in (self._server,) if s), *self._extra_servers()]
        self._server = None
        for server in servers:
            server.close()
        # Waiting for the servers first would block while a client stays connected.
        current = asyncio.current_task()
        tasks = [task for task in self._tasks if task is not current]
        for task in tasks:
            task.cancel()
        writers = tuple(self._writers)
        for writer in writers:
            writer.close()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        if writers:
            await asyncio.gather(
                *(writer.wait_closed() for writer in writers), return_exceptions=True
            )
        for server in servers:
            await server.wait_closed()

    async def serve_forever(self) -> None:
        """Wait for clients until the server is cancelled or closed."""

        if self._server is None:
            raise RuntimeError(f"{self._server_name} is not running")
        await self._server.serve_forever()

    @contextlib.asynccontextmanager
    async def _client_session(self, writer: asyncio.StreamWriter) -> AsyncIterator[object]:
        with self._track_task():
            if self.single_client and self._active_clients:
                print(f"Rejecting a second {self._client_label} (--single-client).", flush=True)
                await _close_writer(writer)
                yield None
                return
            self._active_clients += 1
            self._idle.clear()
            self._writers.add(writer)
            peer = writer.get_extra_info("peername") or "<unknown>"
            title = self._client_label[0].upper() + self._client_label[1:]
            print(f"{title} connected: {peer}", flush=True)
            try:
                yield peer
            finally:
                self._writers.discard(writer)
                self._active_clients -= 1
                if self._active_clients == 0:
                    self._idle.set()
                await _close_writer(writer)
                print(f"{title} disconnected: {peer}", flush=True)


class RtuTcpMockGateway(_AsyncTcpServerBase):
    """A stateful RTU-over-TCP server for Home Assistant smoke tests."""

    _server_name: ClassVar[str] = "mock gateway"
    _client_label: ClassVar[str] = "client"

    def __init__(
        self,
        units: Mapping[int, str],
        *,
        no_units: bool = False,
        silent_units: Sequence[int] = (),
        response_delay: float = 0,
        single_client: bool = False,
        warmup_seconds: float = 0,
        settle_seconds: float = 0,
        refused: Iterable[tuple[int, RegisterRange]] = (),
        refused_tags: Mapping[int, Iterable[int]] | None = None,
        schedules: Mapping[int, Sequence[ScheduleSwitchPoint]] | None = None,
        unit_delays: Mapping[int, float] | None = None,
        drop_rate: float = 0,
        corrupt_rate: float = 0,
        seed: int | None = None,
        register_maps: Iterable[Mapping[str, object]] = (),
        tz_offset: int = GATEWAY_DEFAULT_TZ_OFFSET,
        dst_type: int = GATEWAY_DEFAULT_DST_TYPE,
        no_ntp: bool = False,
        pair_outcome: MockPairOutcome = "success",
        pair_delay: float = DEFAULT_MOCK_PAIR_DELAY,
        pair_profile: str = DEFAULT_MOCK_PAIR_PROFILE,
        clock: Callable[[], float] = time.monotonic,
        wall_clock: Callable[[], float] = time.time,
    ) -> None:
        self.model = MockGatewayModel(
            units,
            no_units=no_units,
            silent_units=silent_units,
            warmup_seconds=warmup_seconds,
            settle_seconds=settle_seconds,
            tz_offset=tz_offset,
            dst_type=dst_type,
            no_ntp=no_ntp,
            pair_outcome=pair_outcome,
            pair_delay=pair_delay,
            pair_profile=pair_profile,
            clock=clock,
            wall_clock=wall_clock,
        )
        for data in register_maps:
            self.model.apply_register_map(data)
        for address, registers in refused:
            self.model.refuse(address, registers)
        for address, tags in (refused_tags or {}).items():
            self.model.refuse_tags(address, tags)
        for address, points in (schedules or {}).items():
            self.model.set_schedule(address, points)
        self.response_delay = _validate_delay(response_delay)
        self.unit_delays: dict[int, float] = {}
        for address, delay in (unit_delays or {}).items():
            self.set_delay(delay, address)
        super().__init__(single_client=single_client)
        self.drop_rate = _validate_rate(drop_rate, "drop rate")
        self.corrupt_rate = _validate_rate(corrupt_rate, "corrupt rate")
        self._random = random.Random(seed)
        self._faults: list[_Fault] = []
        self.requests = 0
        self._control_server: asyncio.Server | None = None

    @property
    def registers(self) -> dict[int, dict[int, int]]:
        return self.model.registers

    @property
    def writes(self) -> int:
        return self.model.writes

    # -- Faults and delays ------------------------------------------------

    def inject_fault(self, action: str, address: int | None = None, count: int = 1) -> None:
        """Apply ``action`` to the next ``count`` replies to ``address`` (any if ``None``)."""

        if address is not None:
            self.model.check_address(address)
        if action not in FAULT_ACTIONS:
            raise ValueError(f"unknown fault {action!r}; choose from {', '.join(FAULT_ACTIONS)}")
        if isinstance(count, bool) or count < 1:
            raise ValueError("the fault count must be at least 1")
        self._faults.append(_Fault(address, action, count))

    def clear_faults(self) -> None:
        self._faults.clear()

    def take_late_fault(self, address: int) -> bool:
        """Consume a leading ``late`` fault for ``address`` when bridged over MBAP."""

        if not self.model.answers(address):
            return False
        for fault in self._faults:
            if fault.address in (None, address):
                if fault.action != "late":
                    return False
                fault.remaining -= 1
                if not fault.remaining:
                    self._faults.remove(fault)
                return True
        return False

    def set_delay(self, seconds: float, address: int | None = None) -> None:
        """Delay all replies, or with ``address`` additionally the replies of that unit."""

        _validate_delay(seconds)
        if address is None:
            self.response_delay = seconds
            return
        self.model.check_address(address)
        if seconds:
            self.unit_delays[address] = seconds
        else:
            self.unit_delays.pop(address, None)

    def _take_fault(self, address: int) -> str | None:
        for fault in self._faults:
            if fault.address in (None, address):
                fault.remaining -= 1
                if not fault.remaining:
                    self._faults.remove(fault)
                return fault.action
        if self.drop_rate and self._random.random() < self.drop_rate:
            return "timeout"
        if self.corrupt_rate and self._random.random() < self.corrupt_rate:
            return "bad-crc"
        return None

    # -- Server -----------------------------------------------------------

    def _extra_servers(self) -> list[asyncio.Server]:
        control = self._control_server
        self._control_server = None
        return [control] if control is not None else []

    async def start_control(self, host: str = DEFAULT_HOST, port: int = 0) -> int:
        """Accept line-based runtime commands; return the bound port."""

        if self._control_server is not None:
            raise RuntimeError("the control port is already open")
        self._control_server = await asyncio.start_server(self._handle_control, host, port)
        return _bound_port(self._control_server)

    async def _send_reply(
        self,
        writer: asyncio.StreamWriter,
        response: bytes,
        *,
        fault: str | None,
        late_reply: bytes | None,
    ) -> bytes | None:
        if fault == "late":
            # Held back and sent just before the next reply, like a
            # reply that arrives after the client gave up.
            if late_reply is not None:
                writer.write(late_reply)
                await writer.drain()
            return response
        if late_reply is not None:
            writer.write(late_reply)
        if fault == "fragmented":
            writer.write(response[:3])
            await writer.drain()
            await asyncio.sleep(FRAGMENT_PAUSE_SECONDS)
            writer.write(response[3:])
        else:
            writer.write(response)
        await writer.drain()
        return None

    async def _read_rtu_request(self, reader: asyncio.StreamReader, peer: object) -> bytes | None:
        try:
            prefix = await reader.readexactly(2)
        except asyncio.IncompleteReadError as err:
            if err.partial:
                print(f"Truncated RTU request from {peer}; closing client.", flush=True)
            return None
        function = prefix[1]
        if function in (3, 6):
            try:
                request = prefix + await reader.readexactly(6)
            except asyncio.IncompleteReadError:
                print(f"Truncated RTU request from {peer}; closing client.", flush=True)
                return None
        elif function == 0x10:
            try:
                header_tail = await reader.readexactly(5)
                byte_count = header_tail[4]
                body_and_crc = await reader.readexactly(byte_count + 2)
            except asyncio.IncompleteReadError:
                print(f"Truncated RTU request from {peer}; closing client.", flush=True)
                return None
            request = prefix + header_tail + body_and_crc
        else:
            print(
                f"Closing client after unsupported function 0x{function:02X}.",
                flush=True,
            )
            return None
        if rtu_frame(request[:-2]) != request:
            print(f"Invalid RTU CRC from {peer}; closing client.", flush=True)
            return None
        return request

    async def _handle_client(
        self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        async with self._client_session(writer) as peer:
            if peer is None:
                return
            late_reply: bytes | None = None
            try:
                while (request := await self._read_rtu_request(reader, peer)) is not None:
                    unit_id, function = request[0], request[1]
                    self.requests += 1
                    address = int.from_bytes(request[2:4], "big")
                    value = int.from_bytes(request[4:6], "big")
                    write_payload = request[6:-2] if function == 0x10 else b""
                    if not self.model.answers(unit_id):
                        print(
                            f"DROP unit={unit_id} function=0x{function:02X} address={address}",
                            flush=True,
                        )
                        continue
                    fault = self._take_fault(unit_id)
                    if fault is not None:
                        print(
                            f"FAULT {fault} unit={unit_id} function=0x{function:02X} address={address}",
                            flush=True,
                        )
                    if fault == "timeout":
                        continue
                    if (
                        fault is not None
                        and (exception_code := EXCEPTION_FAULTS.get(fault)) is not None
                    ):
                        response = _exception_frame(unit_id, function, exception_code)
                    else:
                        response = self._respond(
                            unit_id, function, address, value, payload=write_payload
                        )
                        if fault == "lost-reply":
                            continue
                        response = _distort(fault, response, address, value)
                    delay = self.response_delay + self.unit_delays.get(unit_id, 0)
                    if delay:
                        await asyncio.sleep(delay)
                    late_reply = await self._send_reply(
                        writer, response, fault=fault, late_reply=late_reply
                    )
            except (ConnectionError, OSError) as err:
                print(f"Client {peer} disconnected: {err}", flush=True)

    def _respond(
        self,
        unit_id: int,
        function: int,
        address: int,
        value: int,
        *,
        payload: bytes = b"",
    ) -> bytes:
        if function == 3:
            result = self.model.read(unit_id, address, value)
            if isinstance(result, int):
                print(
                    f"READ unit={unit_id} {address} x{value} -> exception 0x{result:02X}",
                    flush=True,
                )
                return _exception_frame(unit_id, function, result)
            print(f"READ unit={unit_id} {address} x{value} -> {result}", flush=True)
            frame_payload = bytes((unit_id, function, value * 2)) + b"".join(
                register.to_bytes(2, "big") for register in result
            )
            return rtu_frame(frame_payload)
        if function == 0x10:
            if (
                not payload
                or not 1 <= value <= MAX_WRITE_REGISTER_COUNT
                or payload[0] != value * 2
                or len(payload) - 1 != payload[0]
            ):
                print(
                    f"WRITE_MANY unit={unit_id} {address} x{value} -> exception "
                    f"0x{ILLEGAL_DATA_VALUE:02X}",
                    flush=True,
                )
                return _exception_frame(unit_id, function, ILLEGAL_DATA_VALUE)
            raw_data = payload[1:]
            values = [
                int.from_bytes(raw_data[offset : offset + 2], "big")
                for offset in range(0, len(raw_data), 2)
            ]
            try:
                self.model.write_many(unit_id, address, values)
            except ModbusException as err:
                print(
                    f"WRITE_MANY unit={unit_id} {address} x{value} -> exception 0x{err.code:02X}",
                    flush=True,
                )
                return _exception_frame(unit_id, function, err.code)
            print(f"WRITE_MANY unit={unit_id} {address} x{value} = {values}", flush=True)
            return rtu_frame(bytes((unit_id, function)) + request_echo(address, value))
        error = self.model.write(unit_id, address, value)
        if error is not None:
            print(
                f"WRITE unit={unit_id} {address} = {value} -> exception 0x{error:02X}",
                flush=True,
            )
            return _exception_frame(unit_id, function, error)
        print(f"WRITE unit={unit_id} {address} = {value}", flush=True)
        return rtu_frame(bytes((unit_id, function)) + request_echo(address, value))

    async def _handle_control(
        self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        with self._track_task():
            self._writers.add(writer)
            try:
                while line := await reader.readline():
                    output = self.execute(line.decode(errors="replace"))
                    writer.write((output + "\n").encode())
                    await writer.drain()
            except ConnectionError, OSError, ValueError:
                pass
            finally:
                self._writers.discard(writer)
                await _close_writer(writer)

    # -- Runtime commands -------------------------------------------------

    def execute(self, line: str) -> str:
        """Run one runtime command and return its output."""

        words = line.split()
        if not words or words[0].startswith("#"):
            return ""
        command, args = words[0].lower(), words[1:]
        handler = self._COMMANDS.get(command)
        if handler is None:
            return f"error: unknown command {command!r}; type 'help' for the list"
        try:
            return handler(self, args)
        except ValueError as err:
            return f"error: {err}"

    def _cmd_help(self, _args: list[str]) -> str:
        return HELP

    def _cmd_status(self, args: list[str]) -> str:
        _expect(args, 0, 0, "status")
        unit_delays = ", ".join(
            f"{address}: {delay * 1000:.0f} ms"
            for address, delay in sorted(self.unit_delays.items())
        )
        faults = ", ".join(
            f"{'*' if fault.address is None else fault.address} {fault.action} x{fault.remaining}"
            for fault in self._faults
        )
        transport = (
            f"transport: delay {self.response_delay * 1000:.0f} ms"
            f"{f' (units {unit_delays})' if unit_delays else ''}, "
            f"drop rate {self.drop_rate:g}, corrupt rate {self.corrupt_rate:g}, "
            f"scripted faults [{faults}], requests {self.requests}, writes {self.writes}"
        )
        return f"{self.model.describe()}\n{transport}"

    def _cmd_pair(self, args: list[str]) -> str:
        _expect(args, 2, 2, "pair ADDR PROFILE")
        address = _int(args[0], "address")
        self.model.pair(address, args[1])
        return f"unit {address} paired as {args[1]}; the gateway lists {self.model.paired}"

    def _cmd_unpair(self, args: list[str]) -> str:
        _expect(args, 1, 1, "unpair ADDR")
        address = _int(args[0], "address")
        self.model.unpair(address)
        return f"unit {address} unpaired; the gateway lists {self.model.paired}"

    def _cmd_silent(self, args: list[str]) -> str:
        _expect(args, 2, 2, "silent ADDR on|off")
        address = _int(args[0], "address")
        silent = _on_off(args[1])
        self.model.set_silent(address, silent)
        return f"unit {address} {'drops' if silent else 'answers'} requests"

    def _cmd_set(self, args: list[str]) -> str:
        _expect(args, 3, 3, "set ADDR REG VALUE")
        address, register, value = (_int(arg, "number") for arg in args)
        self.model.set_register(address, register, value)
        return f"address {address} register {register} = {value}"

    def _cmd_get(self, args: list[str]) -> str:
        _expect(args, 2, 3, "get ADDR REG [COUNT]")
        address, register = _int(args[0], "address"), _int(args[1], "register")
        count = _int(args[2], "count") if len(args) == 3 else 1
        if not 1 <= count <= MAX_REGISTER_COUNT:
            raise ValueError(f"the count must be between 1 and {MAX_REGISTER_COUNT}")
        return f"{register}: {self.model.peek(address, register, count)}"

    def _cmd_refuse(self, args: list[str], refused: bool = True) -> str:
        _expect(args, 2, 2, f"{'refuse' if refused else 'allow'} ADDR REG[-REG]")
        address = _int(args[0], "address")
        self.model.refuse(address, parse_register_range(args[1]), refused)
        return f"address {address} {'refuses' if refused else 'allows'} {args[1]}"

    def _cmd_allow(self, args: list[str]) -> str:
        return self._cmd_refuse(args, refused=False)

    def _cmd_flag(self, args: list[str]) -> str:
        _expect(args, 3, 3, "flag ADDR error|filter|frost on|off")
        address = _int(args[0], "address")
        flag = args[1].lower()
        active = _on_off(args[2])
        self.model.set_flag(address, flag, active)
        return f"unit {address} {flag} {'on' if active else 'off'}"

    def _cmd_app(self, args: list[str]) -> str:
        _expect(args, 2, 3, "app ADDR off|low|medium|high|intensive|SUPPLY [EXTRACT]")
        address = _int(args[0], "address")
        self.model.app_change(address, args[1].lower(), args[2] if len(args) == 3 else None)
        return f"unit {address} changed as from the app"

    def _cmd_reboot(self, args: list[str]) -> str:
        _expect(args, 0, 1, "reboot [WARMUP_S]")
        self.model.reboot(_float(args[0], "warm-up") if args else None)
        return f"gateway restarted; warm-up {self.model.warmup_remaining:.0f} s"

    def _cmd_warmup(self, args: list[str]) -> str:
        _expect(args, 1, 1, "warmup SECONDS")
        self.model.start_warmup(_float(args[0], "warm-up"))
        return f"warm-up {self.model.warmup_remaining:.0f} s"

    def _cmd_clock(self, args: list[str]) -> str:
        _expect(args, 1, 1, "clock OFFSET_S")
        self.model.clock_offset = _int(args[0], "offset")
        return f"gateway clock offset {self.model.clock_offset} s"

    def _cmd_settle(self, args: list[str]) -> str:
        _expect(args, 1, 1, "settle MS")
        self.model.settle_seconds = _validate_delay(_float(args[0], "settle time") / 1000)
        return f"settle {self.model.settle_seconds * 1000:.0f} ms"

    def _cmd_delay(self, args: list[str]) -> str:
        _expect(args, 1, 2, "delay MS | delay ADDR MS")
        if len(args) == 1:
            self.set_delay(_float(args[0], "delay") / 1000)
            return f"reply delay {self.response_delay * 1000:.0f} ms"
        address = _int(args[0], "address")
        self.set_delay(_float(args[1], "delay") / 1000, address)
        return f"extra reply delay for address {address}: {args[1]} ms"

    def _cmd_drop_rate(self, args: list[str]) -> str:
        _expect(args, 1, 1, "drop-rate P")
        self.drop_rate = _validate_rate(_float(args[0], "rate"), "drop rate")
        return f"drop rate {self.drop_rate:g}"

    def _cmd_corrupt_rate(self, args: list[str]) -> str:
        _expect(args, 1, 1, "corrupt-rate P")
        self.corrupt_rate = _validate_rate(_float(args[0], "rate"), "corrupt rate")
        return f"corrupt rate {self.corrupt_rate:g}"

    def _cmd_fault(self, args: list[str]) -> str:
        if len(args) == 1 and args[0].lower() == "clear":
            self.clear_faults()
            return "scripted faults cleared"
        _expect(args, 2, 3, "fault ADDR|* ACTION [COUNT] | fault clear")
        address = None if args[0] == "*" else _int(args[0], "address")
        count = _int(args[2], "count") if len(args) == 3 else 1
        self.inject_fault(args[1], address, count)
        return f"next {count} repl{'y' if count == 1 else 'ies'} to {args[0]}: {args[1]}"

    def _cmd_dump(self, args: list[str]) -> str:
        _expect(args, 1, 1, "dump FILE")
        try:
            write_register_map(self, args[0])
        except OSError as err:
            raise ValueError(f"cannot write {args[0]}: {err}") from err
        return f"register map written to {args[0]}"

    _COMMANDS: ClassVar[dict[str, Callable[[RtuTcpMockGateway, list[str]], str]]] = {
        "help": _cmd_help,
        "status": _cmd_status,
        "pair": _cmd_pair,
        "unpair": _cmd_unpair,
        "silent": _cmd_silent,
        "set": _cmd_set,
        "get": _cmd_get,
        "refuse": _cmd_refuse,
        "allow": _cmd_allow,
        "flag": _cmd_flag,
        "app": _cmd_app,
        "reboot": _cmd_reboot,
        "warmup": _cmd_warmup,
        "clock": _cmd_clock,
        "settle": _cmd_settle,
        "delay": _cmd_delay,
        "drop-rate": _cmd_drop_rate,
        "corrupt-rate": _cmd_corrupt_rate,
        "fault": _cmd_fault,
        "dump": _cmd_dump,
    }


def _connect_host(host: str) -> str:
    """Map a wildcard listen address to loopback so a local client can connect."""

    stripped = host.strip()
    if stripped in ("", "0.0.0.0"):
        return "127.0.0.1"
    if stripped in ("::", "[::]"):
        return "::1"
    return host


class MbapRtuTcpMockBridge(_AsyncTcpServerBase):
    """Translate Modbus TCP/MBAP requests to a raw RTU-over-TCP mock gateway.

    By default a missing RTU reply leaves the MBAP request unanswered. With
    ``bridge_exceptions`` the bridge answers like most real MBAP-to-RTU
    bridges instead: ``0x0B`` when the RTU reply is missing or invalid, and
    ``0x0A`` when it cannot reach the RTU side at all. Without an explicit
    ``backend_timeout``, it waits 6 s for the RTU reply, or 1 s with
    ``bridge_exceptions``.
    """

    _server_name: ClassVar[str] = "MBAP bridge"
    _client_label: ClassVar[str] = "MBAP client"

    def __init__(
        self,
        backend_host: str,
        backend_port: int,
        *,
        backend_timeout: float | None = None,
        single_client: bool = False,
        bridge_exceptions: bool = False,
        gateway: RtuTcpMockGateway | None = None,
    ) -> None:
        if isinstance(backend_port, bool) or not 1 <= backend_port <= 65535:
            raise ValueError("backend TCP port must be between 1 and 65535")
        if backend_timeout is None:
            backend_timeout = (
                DEFAULT_MBAP_BRIDGE_EXCEPTION_TIMEOUT
                if bridge_exceptions
                else DEFAULT_MBAP_RESPONSE_TIMEOUT
            )
        _validate_positive_timeout(backend_timeout)
        super().__init__(single_client=single_client)
        self.backend_host = _connect_host(backend_host)
        self.backend_port = backend_port
        self.backend_timeout = backend_timeout
        self.bridge_exceptions = bridge_exceptions
        self._gateway = gateway
        self._late_replies = 0
        self._backend_just_closed = False

    def inject_late_reply(self, count: int = 1) -> None:
        """Hold the next MBAP response and send it before the following response."""

        if isinstance(count, bool) or count < 1:
            raise ValueError("the late reply count must be at least 1")
        self._late_replies += count

    async def _send_mbap_response(
        self,
        writer: asyncio.StreamWriter,
        response: bytes,
        *,
        hold_late: bool,
        late_response: bytes | None,
    ) -> bytes | None:
        if hold_late or self._late_replies:
            if not hold_late:
                self._late_replies -= 1
            if late_response is not None:
                writer.write(late_response)
                await writer.drain()
            return response
        if late_response is not None:
            writer.write(late_response)
        writer.write(response)
        await writer.drain()
        return None

    async def _close_backend(self, backend: _StreamPair | None) -> None:
        if backend is None:
            return
        _, backend_writer = backend
        self._writers.discard(backend_writer)
        # The exchange is over, so a failed close must not replace its result.
        await _close_writer(backend_writer)
        if self._server is not None and self._gateway is not None and self._gateway.single_client:
            try:
                async with asyncio.timeout(
                    min(self.backend_timeout, _GATEWAY_IDLE_WAIT_MAX_SECONDS)
                ):
                    await self._gateway.wait_until_idle()
            except TimeoutError:
                self._backend_just_closed = True
            else:
                self._backend_just_closed = False
        else:
            self._backend_just_closed = True

    def _timeout_result(self, function: int) -> tuple[_StreamPair | None, bytes | None]:
        if not self.bridge_exceptions:
            return None, None
        return None, _exception_pdu(function, EXCEPTION_FAULTS["gateway-target"])

    async def _exchange_backend(
        self,
        backend: _StreamPair | None,
        req_unit_id: int,
        req_pdu: bytes,
    ) -> tuple[_StreamPair | None, bytes | None]:
        loop = asyncio.get_running_loop()
        deadline = loop.time() + self.backend_timeout
        retry_rejected = backend is None and self._backend_just_closed
        if backend is None:
            self._backend_just_closed = False
        retries_left = _BACKEND_RECONNECT_MAX_ATTEMPTS - 1 if retry_rejected else 0

        while True:
            if backend is None:
                try:
                    backend = await self._open_backend()
                except OSError:
                    if not self.bridge_exceptions:
                        raise
                    return None, _exception_pdu(req_pdu[0], EXCEPTION_FAULTS["gateway-path"])
                self._writers.add(backend[1])
            try:
                response_pdu = await asyncio.wait_for(
                    self._exchange_on(backend[0], backend[1], req_unit_id, req_pdu),
                    timeout=max(0.0, deadline - loop.time()),
                )
                self._backend_just_closed = False
                return backend, response_pdu
            except asyncio.CancelledError:
                await self._close_backend(backend)
                raise
            except TimeoutError:
                await self._close_backend(backend)
                return self._timeout_result(req_pdu[0])
            except (OSError, asyncio.IncompleteReadError) as err:
                await self._close_backend(backend)
                backend = None
                remaining = deadline - loop.time()
                if retries_left > 0 and remaining > 0 and _is_rejected_connect_error(err):
                    retries_left -= 1
                    await asyncio.sleep(min(_BACKEND_RECONNECT_RETRY_DELAY, remaining))
                    continue
                if not self.bridge_exceptions:
                    raise
                return None, _exception_pdu(req_pdu[0], EXCEPTION_FAULTS["gateway-target"])

    async def _handle_client(
        self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        async with self._client_session(writer) as peer:
            if peer is None:
                return
            late_response: bytes | None = None
            backend: _StreamPair | None = None
            try:
                while True:
                    try:
                        header = await reader.readexactly(7)
                    except asyncio.IncompleteReadError as err:
                        if err.partial:
                            print(f"Truncated MBAP header from {peer}; closing client.", flush=True)
                        return
                    transaction_id = header[:2]
                    protocol_id = int.from_bytes(header[2:4], "big")
                    length = int.from_bytes(header[4:6], "big")
                    unit_id = header[6]
                    if protocol_id != 0 or not 2 <= length <= 254:
                        print(f"Closing malformed MBAP client {peer}.", flush=True)
                        return
                    pdu = await reader.readexactly(length - 1)
                    if pdu[0] in (3, 6):
                        if len(pdu) != 5:
                            raise ValueError(
                                "mock MBAP bridge supports 5-byte 0x03 and 0x06 requests"
                            )
                    elif pdu[0] == 0x10:
                        if len(pdu) < 6 or len(pdu) != 6 + pdu[5]:
                            raise ValueError("malformed 0x10 request PDU in MBAP frame")
                    else:
                        raise ValueError("mock MBAP bridge supports 0x03, 0x06, and 0x10 requests")
                    hold_late = self._gateway is not None and self._gateway.take_late_fault(unit_id)
                    backend, response_pdu = await self._exchange_backend(backend, unit_id, pdu)
                    if response_pdu is None:
                        continue
                    response = (
                        transaction_id
                        + b"\x00\x00"
                        + (len(response_pdu) + 1).to_bytes(2, "big")
                        + bytes((unit_id,))
                        + response_pdu
                    )
                    late_response = await self._send_mbap_response(
                        writer, response, hold_late=hold_late, late_response=late_response
                    )
            except (ConnectionError, OSError, ValueError, asyncio.IncompleteReadError) as err:
                print(f"MBAP bridge request from {peer} failed: {err}", flush=True)
            finally:
                await self._close_backend(backend)

    async def _open_backend(self) -> _StreamPair:
        return await asyncio.open_connection(self.backend_host, self.backend_port)

    async def _exchange_on(
        self,
        reader: asyncio.StreamReader,
        writer: asyncio.StreamWriter,
        unit_id: int,
        pdu: bytes,
    ) -> bytes:
        writer.write(rtu_frame(bytes((unit_id,)) + pdu))
        await writer.drain()
        response = await self._read_rtu_response(reader, unit_id, pdu[0])
        return response[1:-2]

    async def _read_rtu_response(
        self, reader: asyncio.StreamReader, unit_id: int, request_function: int
    ) -> bytes:
        response = await reader.readexactly(2)
        response_unit, response_function = response
        if response_unit != unit_id:
            raise _InvalidRtuResponseError("RTU response has the wrong unit address")
        if response_function == request_function | 0x80:
            response += await reader.readexactly(3)
        elif response_function != request_function:
            raise _InvalidRtuResponseError("RTU response has an unexpected function code")
        elif response_function == 3:
            byte_count = await reader.readexactly(1)
            response += byte_count + await reader.readexactly(byte_count[0] + 2)
        else:
            response += await reader.readexactly(6)
        if rtu_frame(response[:-2]) != response:
            raise _InvalidRtuResponseError("RTU response has an invalid CRC")
        return response


def _expect(args: list[str], minimum: int, maximum: int, usage: str) -> None:
    if not minimum <= len(args) <= maximum:
        raise ValueError(f"usage: {usage}")


def _int(text: str, name: str) -> int:
    try:
        return int(text)
    except ValueError as err:
        raise ValueError(f"invalid {name} {text!r}") from err


def _float(text: str, name: str) -> float:
    try:
        value = float(text)
    except ValueError as err:
        raise ValueError(f"invalid {name} {text!r}") from err
    if not math.isfinite(value):
        raise ValueError(f"invalid {name} {text!r}")
    return value


def _on_off(text: str) -> bool:
    if text.lower() not in ("on", "off"):
        raise ValueError(f"expected on or off, not {text!r}")
    return text.lower() == "on"


def _bound_port(server: asyncio.Server) -> int:
    if not server.sockets:
        raise RuntimeError("mock gateway has no listening socket")
    return int(server.sockets[0].getsockname()[1])


def write_register_map(gateway: RtuTcpMockGateway, path: str | Path) -> None:
    Path(path).write_text(
        json.dumps(gateway.model.to_register_map(), indent=2) + "\n", encoding="utf-8"
    )


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Run a stateful RTU-over-TCP mock and optional Modbus TCP/MBAP bridge "
            "for the Meltem integration."
        ),
        epilog="Type 'help' on standard input or the control port for the runtime commands.",
    )
    parser.add_argument("--host", default=DEFAULT_HOST, help="Bind address (default: loopback).")
    parser.add_argument(
        "--port", type=int, default=DEFAULT_PORT, help="TCP port to listen on (default: 5020)."
    )
    parser.add_argument(
        "--mbap-port",
        type=int,
        help="Also serve Modbus TCP/MBAP through a simulated RTU bridge on this TCP port.",
    )
    parser.add_argument(
        "--mbap-response-timeout",
        type=float,
        metavar="SECONDS",
        help=(
            "Seconds the simulated MBAP bridge waits for the RTU reply "
            f"(default: {DEFAULT_MBAP_RESPONSE_TIMEOUT:g}, or "
            f"{DEFAULT_MBAP_BRIDGE_EXCEPTION_TIMEOUT:g} with --mbap-bridge-exceptions)."
        ),
    )
    parser.add_argument(
        "--mbap-bridge-exceptions",
        action="store_true",
        help=(
            "Let the simulated MBAP bridge answer 0x0B for a missing or invalid RTU reply "
            "and 0x0A for an unreachable RTU side, instead of staying silent."
        ),
    )
    parser.add_argument(
        "--units",
        type=_parse_cli_units,
        default=parse_units(DEFAULT_UNITS),
        help=(
            f"Comma-separated address:profile pairs, or 'none'/'' for an empty gateway "
            f"(default: {DEFAULT_UNITS})."
        ),
    )
    parser.add_argument(
        "--no-units",
        action="store_true",
        help=(
            "Report zero configured units so the setup flow enters empty-gateway onboarding; "
            "requests to unit addresses then time out."
        ),
    )
    parser.add_argument(
        "--silent-unit",
        type=int,
        action="append",
        default=[],
        metavar="ADDRESS",
        help="Drop requests to this configured unit; repeat for more than one.",
    )
    parser.add_argument(
        "--response-delay-ms",
        type=float,
        default=0,
        help="Delay every Modbus response by this many milliseconds.",
    )
    parser.add_argument(
        "--unit-delay",
        type=parse_unit_delay,
        action="append",
        default=[],
        metavar="ADDR:MS",
        help="Additionally delay the replies of one unit; repeat for more.",
    )
    parser.add_argument(
        "--single-client",
        action="store_true",
        help="Reject another RTU or MBAP connection while a client is connected.",
    )
    parser.add_argument(
        "--warmup-seconds",
        type=float,
        default=0,
        help="Answer the sensor, status, and airflow blocks with Acknowledge for this long.",
    )
    parser.add_argument(
        "--settle-ms",
        type=float,
        default=0,
        help="Delay the status map and airflow after each committed write.",
    )
    parser.add_argument(
        "--refuse",
        type=parse_refusal,
        action="append",
        default=[],
        metavar="ADDR:REG[-REG]",
        help="Answer these registers with Illegal Data Address; repeat for more.",
    )
    parser.add_argument(
        "--refuse-tag",
        type=parse_refused_tags,
        action="append",
        default=[],
        metavar="ADDR:TAG[,TAG...]",
        help=(
            "Answer reads and writes for these device-setting tags with Illegal Data Address "
            "(0x02); repeat for more."
        ),
    )
    parser.add_argument(
        "--schedule-file",
        metavar="FILE",
        help=(
            "Seed weekly schedules from a JSON object mapping unit address strings (e.g. '2') "
            "to lists of {day_of_week, hour, minute, mode, supply_airflow?, extract_airflow?}."
        ),
    )
    parser.add_argument(
        "--drop-rate",
        type=float,
        default=0,
        help="Share of replies to drop, between 0 and 1.",
    )
    parser.add_argument(
        "--corrupt-rate",
        type=float,
        default=0,
        help="Share of replies to send with a broken CRC, between 0 and 1.",
    )
    parser.add_argument("--seed", type=int, help="Seed for the drop and corrupt rates.")
    parser.add_argument(
        "--register-map",
        action="append",
        default=[],
        metavar="FILE",
        help="Apply a register map or capture_setting_family capture; repeat for more.",
    )
    parser.add_argument(
        "--dump-register-map",
        metavar="FILE",
        help="Write the resulting registers as a register map and exit.",
    )
    parser.add_argument(
        "--control-port",
        type=int,
        help="Also accept runtime commands on this TCP port (0 picks a free one).",
    )
    parser.add_argument(
        "--mock-tz-offset",
        type=int,
        default=GATEWAY_DEFAULT_TZ_OFFSET,
        help=(
            f"Initial gateway timezone offset in signed minutes "
            f"({GATEWAY_MIN_TZ_OFFSET}..{GATEWAY_MAX_TZ_OFFSET}, "
            f"default: {GATEWAY_DEFAULT_TZ_OFFSET})."
        ),
    )
    parser.add_argument(
        "--mock-dst-type",
        type=int,
        default=GATEWAY_DEFAULT_DST_TYPE,
        choices=sorted(GATEWAY_ALLOWED_DST_TYPES),
        help=f"Initial gateway DST mode: 0 (off) or 4 (EU DST) (default: {GATEWAY_DEFAULT_DST_TYPE}).",
    )
    parser.add_argument(
        "--mock-no-ntp",
        action="store_true",
        help="Report UTC_TIME = 0 on the gateway to emulate missing NTP sync.",
    )
    parser.add_argument(
        "--mock-pair-outcome",
        default="success",
        choices=sorted(MOCK_PAIR_OUTCOMES),
        help="Simulated outcome for local Modbus pairing sessions (default: success).",
    )
    parser.add_argument(
        "--mock-pair-delay",
        type=float,
        default=DEFAULT_MOCK_PAIR_DELAY,
        help=f"Seconds a local pairing session stays in progress (default: {DEFAULT_MOCK_PAIR_DELAY:g}).",
    )
    parser.add_argument(
        "--mock-pair-profile",
        default=DEFAULT_MOCK_PAIR_PROFILE,
        help=f"Default profile assigned to newly paired units (default: {DEFAULT_MOCK_PAIR_PROFILE}).",
    )
    args = parser.parse_args(argv)
    for name in ("port", "mbap_port", "control_port"):
        value = getattr(args, name)
        if value is not None and not 0 <= value <= 65535:
            parser.error(f"--{name.replace('_', '-')} must be between 0 and 65535")
    for name in ("response_delay_ms", "warmup_seconds", "settle_ms", "mock_pair_delay"):
        value = getattr(args, name)
        if not math.isfinite(value) or value < 0:
            parser.error(f"--{name.replace('_', '-')} must be finite and non-negative")
    if not GATEWAY_MIN_TZ_OFFSET <= args.mock_tz_offset <= GATEWAY_MAX_TZ_OFFSET:
        parser.error(
            f"--mock-tz-offset must be between {GATEWAY_MIN_TZ_OFFSET} and {GATEWAY_MAX_TZ_OFFSET}"
        )
    try:
        validate_profile(args.mock_pair_profile)
    except ValueError as err:
        parser.error(f"--mock-pair-profile: {err}")
    for name in ("drop_rate", "corrupt_rate"):
        value = getattr(args, name)
        if not math.isfinite(value) or not 0 <= value <= 1:
            parser.error(f"--{name.replace('_', '-')} must be between 0 and 1")
    if args.mbap_response_timeout is not None and (
        not math.isfinite(args.mbap_response_timeout) or args.mbap_response_timeout <= 0
    ):
        parser.error("--mbap-response-timeout must be a finite positive number")
    if args.mbap_port is None and (
        args.mbap_response_timeout is not None or args.mbap_bridge_exceptions
    ):
        parser.error("--mbap-response-timeout and --mbap-bridge-exceptions need --mbap-port")
    return args


def build_gateway(args: argparse.Namespace) -> RtuTcpMockGateway:
    """Build the gateway from parsed arguments; raises ``ValueError`` on bad input."""

    refused_tags: dict[int, list[int]] = {}
    for address, tags in args.refuse_tag:
        refused_tags.setdefault(address, []).extend(tags)
    schedules = load_schedule_file(args.schedule_file) if args.schedule_file else None
    return RtuTcpMockGateway(
        args.units,
        no_units=args.no_units,
        silent_units=args.silent_unit,
        response_delay=args.response_delay_ms / 1000,
        single_client=args.single_client,
        warmup_seconds=args.warmup_seconds,
        settle_seconds=args.settle_ms / 1000,
        refused=args.refuse,
        refused_tags=refused_tags or None,
        schedules=schedules,
        unit_delays={address: delay / 1000 for address, delay in args.unit_delay},
        drop_rate=args.drop_rate,
        corrupt_rate=args.corrupt_rate,
        seed=args.seed,
        register_maps=[load_register_map(path) for path in args.register_map],
        tz_offset=args.mock_tz_offset,
        dst_type=args.mock_dst_type,
        no_ntp=args.mock_no_ntp,
        pair_outcome=args.mock_pair_outcome,
        pair_delay=args.mock_pair_delay,
        pair_profile=args.mock_pair_profile,
    )


def _run_command(gateway: RtuTcpMockGateway, line: str) -> None:
    if output := gateway.execute(line):
        print(output, flush=True)


def _read_stdin_commands(
    loop: asyncio.AbstractEventLoop, gateway: RtuTcpMockGateway
) -> threading.Thread | None:
    stream = sys.stdin
    if stream is None:
        return None

    def read() -> None:
        try:
            for line in stream:
                try:
                    loop.call_soon_threadsafe(_run_command, gateway, line)
                except RuntimeError:
                    return
        except OSError, ValueError:
            return

    thread = threading.Thread(target=read, name="mock-gateway-commands", daemon=True)
    thread.start()
    return thread


async def _serve(args: argparse.Namespace, gateway: RtuTcpMockGateway) -> None:
    port = await gateway.start(args.host, args.port)
    bridge: MbapRtuTcpMockBridge | None = None
    try:
        print(f"Mock Meltem gateway listening on {args.host}:{port}", flush=True)
        paired = gateway.model.paired
        print(
            "Reported units: "
            + (
                ", ".join(f"{address}={gateway.model.units[address]}" for address in paired)
                if paired
                else "none"
            ),
            flush=True,
        )
        if args.mbap_port is not None:
            bridge = MbapRtuTcpMockBridge(
                args.host,
                port,
                backend_timeout=args.mbap_response_timeout,
                single_client=args.single_client,
                bridge_exceptions=args.mbap_bridge_exceptions,
                gateway=gateway,
            )
            mbap_port = await bridge.start(args.host, args.mbap_port)
            print(
                f"Simulated Modbus TCP/MBAP bridge listening on {args.host}:{mbap_port}", flush=True
            )
        if args.control_port is not None:
            control_port = await gateway.start_control(args.host, args.control_port)
            print(f"Runtime commands on {args.host}:{control_port}", flush=True)
        _read_stdin_commands(asyncio.get_running_loop(), gateway)
        print("Type 'help' for runtime commands. Press Ctrl+C to stop.", flush=True)
        await gateway.serve_forever()
    finally:
        if bridge is not None:
            await bridge.close()
        await gateway.close()


def main(argv: Sequence[str] | None = None) -> None:
    args = parse_args(argv)
    try:
        gateway = build_gateway(args)
    except ValueError as err:
        raise SystemExit(f"Could not start mock gateway: {err}") from err
    if args.dump_register_map:
        try:
            write_register_map(gateway, args.dump_register_map)
        except OSError as err:
            raise SystemExit(f"Could not write {args.dump_register_map}: {err}") from err
        print(f"Register map written to {args.dump_register_map}", flush=True)
        return
    try:
        asyncio.run(_serve(args, gateway))
    except KeyboardInterrupt:
        print("Mock Meltem gateway stopped.", flush=True)
    except OSError as err:
        raise SystemExit(f"Could not start mock gateway: {err}") from err


if __name__ == "__main__":
    main()
