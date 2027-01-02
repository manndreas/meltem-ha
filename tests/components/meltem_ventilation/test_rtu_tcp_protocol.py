"""Exercise the Home Assistant RTU transport against a local TCP bridge."""

from __future__ import annotations

import asyncio
import time
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from contextlib import AsyncExitStack, asynccontextmanager, contextmanager, suppress
from dataclasses import dataclass, field
from typing import Any
from unittest.mock import patch

import pytest
from homeassistant.components.modbus import async_get_temporary_unit
from homeassistant.components.modbus.connection import async_get_connection_info
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from modbus_connection import (
    IllegalDataAddressError,
    ModbusConnectionError,
    ModbusDesyncError,
    ModbusProtocolError,
    ModbusTimeoutError,
    ModbusUnit,
)
from pytest_homeassistant.common import MockConfigEntry
from tmodbus.transport.async_rtu import ModbusRtuProtocol

from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_NETWORK_PORT,
    CONNECTION_RTU_OVER_TCP,
    DOMAIN,
    FIXED_TIMEOUT,
    MODE_MANUAL,
    REGISTER_APPLY,
    REGISTER_CURRENT_LEVEL,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REGISTER_MODE,
    TRANSPORT_RETRY_DELAY_SECONDS,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.device import TransportPolicy
from custom_components.meltem_ventilation.flow_helpers import temporary_units
from custom_components.meltem_ventilation.gateway_connection import RtuTcpGatewayConnection
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    MeltemReadQuarantinedError,
    new_transport_policy,
    prepare_unit,
    read_gateway_node_count,
)
from custom_components.meltem_ventilation.models import MeltemRuntimeData, RoomConfig
from tools.mock_gateway import request_echo as _request_echo
from tools.mock_gateway import rtu_frame as _frame

type _RtuRequest = tuple[int, int, int, int]
type _BridgeHandler = Callable[
    [asyncio.StreamReader, asyncio.StreamWriter, _TcpBridge], Awaitable[None]
]


def _read_reply(unit_id: int, *values: int) -> bytes:
    """Build a CRC-framed FC03 response for one or more 16-bit registers."""

    payload = b"".join(value.to_bytes(2, "big") for value in values)
    return _frame(bytes((unit_id, 3, len(payload))) + payload)


def _exception_reply(unit_id: int, function: int, code: int) -> bytes:
    """Build a CRC-framed Modbus exception response."""

    return _frame(bytes((unit_id, function | 0x80, code)))


def _malformed_reply(unit_id: int, fault: str) -> bytes | None:
    """Build one scripted malformed RTU reply, or ``None`` for silence."""

    normal = _read_reply(unit_id, 1)
    if fault == "bad_crc":
        return normal[:-1] + bytes((normal[-1] ^ 0xFF,))
    if fault == "short":
        return normal[:-2]
    if fault == "wrong_unit":
        return _frame(bytes((unit_id + 1,)) + normal[1:-2])
    if fault == "wrong_function":
        return _frame(bytes((unit_id, 4)) + normal[2:-2])
    if fault == "wrong_length":
        return _read_reply(unit_id, 1, 2)
    if fault == "timeout":
        return None
    raise AssertionError(f"Unhandled fault: {fault}")


@dataclass(slots=True)
class _TcpBridge:
    """State and request-framing helper for a local loopback TCP bridge."""

    port: int
    connections: int = 0
    errors: list[str] = field(default_factory=list)

    async def read_request(self, reader: asyncio.StreamReader) -> _RtuRequest | None:
        """Read and CRC-verify one 8-byte RTU request frame."""

        request = await reader.readexactly(8)
        if _frame(request[:-2]) != request:
            self.errors.append(f"Invalid request CRC: {request.hex()}")
            return None
        return (
            request[0],
            request[1],
            int.from_bytes(request[2:4], "big"),
            int.from_bytes(request[4:6], "big"),
        )


@asynccontextmanager
async def _tcp_bridge(handler: _BridgeHandler) -> AsyncIterator[_TcpBridge]:
    """Run a loopback TCP server and guarantee all client sockets close on exit."""

    writers: set[asyncio.StreamWriter] = set()
    state = _TcpBridge(port=0)

    async def _handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        state.connections += 1
        writers.add(writer)
        try:
            await handler(reader, writer, state)
        except asyncio.IncompleteReadError as err:
            if err.partial:
                state.errors.append(f"Truncated request frame: {err.partial.hex()}")
        except ConnectionError:
            pass
        finally:
            writers.discard(writer)
            writer.close()
            with suppress(OSError):
                await writer.wait_closed()

    server = await asyncio.start_server(_handle, "127.0.0.1", 0)
    assert server.sockets
    state.port = server.sockets[0].getsockname()[1]
    try:
        yield state
    finally:
        server.close()
        active_writers = tuple(writers)
        for writer in active_writers:
            writer.close()
        if active_writers:
            await asyncio.gather(
                *(writer.wait_closed() for writer in active_writers),
                return_exceptions=True,
            )
        await server.wait_closed()
    assert not state.errors


@asynccontextmanager
async def _rtu_client(
    hass: HomeAssistant,
    connection: RtuTcpGatewayConnection,
    *slaves: int,
    request_timeout: float = 0.2,
    message_spacing: float = 0.01,
) -> AsyncIterator[tuple[MeltemModbusClient, dict[int, ModbusUnit]]]:
    """Acquire temporary HA RTU-over-TCP units and wrap them in a ``MeltemModbusClient``."""

    unit_ids = slaves or (1,)
    units: dict[int, ModbusUnit] = {}
    async with AsyncExitStack() as stack:
        for slave in unit_ids:
            units[slave] = await stack.enter_async_context(
                async_get_temporary_unit(hass, connection.modbus_params(), slave)
            )
        client = MeltemModbusClient(
            units.__getitem__,
            port=connection.unique_id,
            timeout=request_timeout,
            message_spacing=message_spacing,
        )
        try:
            yield client, units
        finally:
            client.shutdown()
    assert not async_get_connection_info(hass)


@contextmanager
def _patch_loopback_hostname(loop: asyncio.AbstractEventLoop, hostname: str) -> Iterator[list[str]]:
    """Resolve ``hostname`` to loopback while recording every lookup host."""

    getaddrinfo = loop.getaddrinfo
    resolved_hosts: list[str] = []

    async def resolve(host: Any, *args: Any, **kwargs: Any) -> Any:
        if isinstance(host, str):
            resolved_hosts.append(host)
        target = "127.0.0.1" if host == hostname else host
        return await getaddrinfo(target, *args, **kwargs)

    with patch.object(loop, "getaddrinfo", side_effect=resolve):
        yield resolved_hosts


async def test_real_rtu_tcp_client_reuses_connection_and_obeys_pacing(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    requests: list[bytes] = []
    received_at: list[float] = []
    replied_at: list[float] = []
    closed = asyncio.Event()

    async def handle(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter, bridge: _TcpBridge
    ) -> None:
        try:
            while data := await reader.read(256):
                received_at.append(time.monotonic())
                frame = bytearray(data)
                while True:
                    try:
                        chunk = await asyncio.wait_for(reader.read(256), 0.04)
                    except TimeoutError:
                        break
                    if not chunk:
                        return
                    frame.extend(chunk)
                request = bytes(frame)
                requests.append(request)
                if len(request) != 8 or _frame(request[:-2]) != request or request[1] != 3:
                    bridge.errors.append(request.hex())
                    return
                address = int.from_bytes(request[2:4], "big")
                count = int.from_bytes(request[4:6], "big")
                values = tuple(address + offset for offset in range(count))
                replied_at.append(time.monotonic())
                writer.write(_read_reply(request[0], *values))
                await writer.drain()
        finally:
            closed.set()

    async with _tcp_bridge(handle) as bridge:
        connection = RtuTcpGatewayConnection("127.0.0.1", bridge.port)
        policy = new_transport_policy(timeout=connection.timeout)
        policy.update_request_rate(4)
        try:
            async with async_get_temporary_unit(hass, connection.modbus_params(), 1) as raw:
                unit = prepare_unit(raw, 1, policy, timeout=connection.timeout)
                assert await unit.read_holding_registers(100, 1) == [100]
                assert await unit.read_holding_registers(200, 1) == [200]
                assert await unit.read_holding_registers(300, 1) == [300]
            await asyncio.wait_for(closed.wait(), 2)
        finally:
            policy.shutdown()

    assert not async_get_connection_info(hass)
    assert bridge.connections == 1
    assert [int.from_bytes(request[2:4], "big") for request in requests] == [100, 200, 300]
    assert len(received_at) == 3
    assert len(replied_at) == 3
    # Steady-state start-to-start cadence obeys max_requests_per_second (4 req/s => 0.25 s);
    # request 1 also pays the initial TCP connect before its frame reaches the bridge.
    assert received_at[2] - received_at[1] >= 0.24
    assert received_at[2] - received_at[0] >= 0.45
    assert all(
        next_received - prev_replied >= 0.09
        for prev_replied, next_received in zip(replied_at[:-1], received_at[1:], strict=True)
    )


@pytest.mark.parametrize("setup", [True, False])
async def test_network_allows_slow_tcp_connection(
    hass: HomeAssistant, socket_enabled: None, setup: bool
) -> None:
    requests: list[_RtuRequest] = []

    async def handle(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter, bridge: _TcpBridge
    ) -> None:
        request = await bridge.read_request(reader)
        if request is None:
            return
        requests.append(request)
        writer.write(_read_reply(request[0], 1))
        await writer.drain()
        await reader.read()

    loop = asyncio.get_running_loop()
    create_connection = loop.create_connection

    async def slow_connect(*args: Any, **kwargs: Any) -> Any:
        # Exceed serial FIXED_TIMEOUT (0.8 s) to prove NETWORK_TIMEOUT is applied.
        await asyncio.sleep(FIXED_TIMEOUT + 0.1)
        return await create_connection(*args, **kwargs)

    async with _tcp_bridge(handle) as bridge:
        connection = RtuTcpGatewayConnection("localhost.", bridge.port)
        with (
            patch.object(loop, "create_connection", side_effect=slow_connect),
            _patch_loopback_hostname(loop, "localhost.") as resolved_hosts,
        ):
            if setup:
                async with temporary_units(hass, connection) as units:
                    assert await read_gateway_node_count(await units(1)) == 1
            else:
                async with _rtu_client(hass, connection, 1, request_timeout=connection.timeout) as (
                    client,
                    _units,
                ):
                    await client.async_validate_gateway()

    assert not async_get_connection_info(hass)
    assert bridge.connections == 1
    assert resolved_hosts == ["localhost."]
    assert requests == [(1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1)]


@pytest.mark.parametrize("valid_target", [True, False])
async def test_reconfigure_single_client_bridge_and_restore_on_failure(
    hass: HomeAssistant, socket_enabled: None, valid_target: bool
) -> None:
    active = False
    disconnected = asyncio.Event()
    disconnected.set()
    accepted = 0
    rejected = 0

    async def handle_single_client(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter, bridge: _TcpBridge
    ) -> None:
        nonlocal active, accepted, rejected
        if active:
            # Allow an already-sent client FIN to finish closing on the shared event loop
            # while still rejecting a connection that is genuinely held open.
            with suppress(TimeoutError):
                await asyncio.wait_for(disconnected.wait(), 0.05)
            if active:
                rejected += 1
                return
        active = True
        disconnected.clear()
        accepted += 1
        try:
            while (request := await bridge.read_request(reader)) is not None:
                writer.write(_read_reply(request[0], 1))
                await writer.drain()
        finally:
            active = False
            disconnected.set()

    async def handle_reject(
        _reader: asyncio.StreamReader, _writer: asyncio.StreamWriter, _bridge: _TcpBridge
    ) -> None:
        return

    async with (
        _tcp_bridge(handle_single_client) as server,
        _tcp_bridge(handle_reject) as rejected_server,
    ):
        current = RtuTcpGatewayConnection("127.0.0.1", server.port)
        entry = MockConfigEntry(
            domain=DOMAIN,
            title="Meltem",
            data=current.as_data(),
            unique_id=current.unique_id,
            version=2,
            minor_version=2,
            source="user",
        )
        entry.add_to_hass(hass)
        entry.mock_state(hass, ConfigEntryState.LOADED)
        loop = asyncio.get_running_loop()

        try:
            async with (
                async_get_temporary_unit(hass, current.modbus_params(), 1) as raw,
                async_get_temporary_unit(hass, current.modbus_params(), 1) as other_consumer,
            ):
                client = MeltemModbusClient(
                    lambda _slave: raw, port=current.unique_id, timeout=current.timeout
                )
                coordinator = MeltemDataUpdateCoordinator(
                    hass, config_entry=entry, client=client, rooms=[], max_requests_per_second=4
                )
                entry.runtime_data = MeltemRuntimeData(coordinator=coordinator)
                try:
                    await client.async_validate_gateway()
                    assert other_consumer.connected
                    with (
                        patch.object(hass.config_entries, "async_schedule_reload"),
                        _patch_loopback_hostname(loop, "localhost") as resolved_hosts,
                    ):
                        result = await entry.start_reconfigure_flow(hass)
                        result = await hass.config_entries.flow.async_configure(
                            result["flow_id"],
                            {
                                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                                CONF_HOST: "localhost",
                                CONF_NETWORK_PORT: (
                                    server.port if valid_target else rejected_server.port
                                ),
                            },
                        )
                    assert resolved_hosts == ["localhost"]
                    if valid_target:
                        assert result.get("type") is FlowResultType.ABORT
                        assert result.get("reason") == "reconfigure_successful"
                        assert entry.data[CONF_HOST] == "localhost"
                        assert not other_consumer.connected
                        assert rejected_server.connections == 0
                    else:
                        assert result.get("type") is FlowResultType.FORM
                        assert result.get("errors") == {"base": "cannot_connect"}
                        assert entry.data == current.as_data()
                        assert not other_consumer.connected
                        assert rejected_server.connections >= 1
                        assert await read_gateway_node_count(other_consumer) == 1
                        await client.async_validate_gateway()
                finally:
                    await coordinator.async_shutdown()
                    client.shutdown()
        finally:
            entry.mock_state(hass, ConfigEntryState.NOT_LOADED)

    assert not async_get_connection_info(hass)
    assert accepted == 2
    assert rejected == 0


async def test_rtu_tcp_reassembles_fragmented_response_and_reuses_link(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    requests: list[_RtuRequest] = []
    received_chunks: list[bytes] = []
    chunk_received = asyncio.Event()
    original_data_received = ModbusRtuProtocol.data_received

    def _observe_data_received(protocol: ModbusRtuProtocol, data: bytes) -> None:
        received_chunks.append(data)
        chunk_received.set()
        original_data_received(protocol, data)

    async def handle(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter, bridge: _TcpBridge
    ) -> None:
        while (request := await bridge.read_request(reader)) is not None:
            requests.append(request)
            response = _read_reply(request[0], 7)
            if len(requests) == 1:
                for chunk in (response[:2], response[2:5], response[5:]):
                    chunk_received.clear()
                    writer.write(chunk)
                    await writer.drain()
                    await asyncio.wait_for(chunk_received.wait(), 2)
            else:
                writer.write(response)
                await writer.drain()

    with patch.object(ModbusRtuProtocol, "data_received", _observe_data_received):
        async with _tcp_bridge(handle) as bridge:
            connection = RtuTcpGatewayConnection("127.0.0.1", bridge.port)
            async with _rtu_client(hass, connection, 1) as (client, _units):
                assert await client.async_read_gateway_node_count() == 7
                assert await client.async_read_gateway_node_count() == 7

    first_response = _read_reply(1, 7)
    assert received_chunks[:3] == [first_response[:2], first_response[2:5], first_response[5:]]
    assert bridge.connections == 1
    assert requests == [
        (1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1),
        (1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1),
    ]


@pytest.mark.parametrize(
    ("fault", "expected_cause", "expected_connections"),
    [
        ("bad_crc", ModbusProtocolError, 1),
        ("short", ModbusTimeoutError, 1),
        ("wrong_unit", ModbusTimeoutError, 1),
        ("wrong_function", ModbusDesyncError, 2),
        ("wrong_length", ModbusProtocolError, 1),
        ("timeout", ModbusTimeoutError, 1),
    ],
)
async def test_rtu_tcp_quarantines_malformed_or_unanswered_read_without_retry(
    hass: HomeAssistant,
    socket_enabled: None,
    fault: str,
    expected_cause: type[Exception],
    expected_connections: int,
) -> None:
    requests: list[_RtuRequest] = []

    async def handle(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter, bridge: _TcpBridge
    ) -> None:
        while (request := await bridge.read_request(reader)) is not None:
            requests.append(request)
            if request[0] == 1:
                reply = _malformed_reply(1, fault)
                if reply is not None:
                    writer.write(reply)
                    await writer.drain()
                continue
            writer.write(_read_reply(request[0], 42))
            await writer.drain()

    async with _tcp_bridge(handle) as bridge:
        connection = RtuTcpGatewayConnection("127.0.0.1", bridge.port)
        async with _rtu_client(hass, connection, 1, 2, request_timeout=0.15) as (client, _units):
            with pytest.raises(MeltemModbusError) as err:
                await client.async_read_gateway_node_count()
            assert not isinstance(err.value, MeltemConnectionError)
            assert isinstance(err.value.__cause__, expected_cause)
            assert client.read_quarantined(1)
            assert requests == [(1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1)]

            with pytest.raises(MeltemReadQuarantinedError):
                await client.async_read_gateway_node_count()
            assert len(requests) == 1

            # Quarantining unit 1 does not block reads for another unit on the link.
            assert await client.unit_for(2).read_holding_registers(41020, 1) == [42]

    assert bridge.connections == expected_connections
    assert requests == [
        (1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1),
        (2, 3, 41020, 1),
    ]


@pytest.mark.parametrize("gateway_exception_code", [0x0A, 0x0B])
async def test_rtu_tcp_exception_handling_and_gateway_target_retry(
    hass: HomeAssistant, socket_enabled: None, gateway_exception_code: int
) -> None:
    requests: list[_RtuRequest] = []

    async def handle(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter, bridge: _TcpBridge
    ) -> None:
        while (request := await bridge.read_request(reader)) is not None:
            requests.append(request)
            attempt = len(requests)
            if attempt == 1:
                writer.write(_exception_reply(request[0], request[1], 0x02))
            elif attempt == 2:
                writer.write(_exception_reply(request[0], request[1], gateway_exception_code))
            else:
                writer.write(_read_reply(request[0], 3))
            await writer.drain()

    async with _tcp_bridge(handle) as bridge:
        connection = RtuTcpGatewayConnection("127.0.0.1", bridge.port)
        async with _rtu_client(hass, connection, 1) as (client, _units):
            with pytest.raises(MeltemModbusError) as err:
                await client.async_read_gateway_node_count()
            assert not isinstance(err.value, MeltemConnectionError)
            assert isinstance(err.value.__cause__, IllegalDataAddressError)
            assert not client.read_quarantined(1)
            assert len(requests) == 1

            # Gateway path/target exceptions are retried once on the same TCP link.
            assert await client.async_read_gateway_node_count() == 3

    assert bridge.connections == 1
    assert requests == [(1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1)] * 3


@pytest.mark.parametrize(
    ("failure", "expected_cause"),
    [
        ("connect_timeout", ModbusTimeoutError),
        ("connection_refused", ModbusConnectionError),
    ],
)
async def test_rtu_tcp_connect_failure_and_timeout_are_connection_errors(
    hass: HomeAssistant,
    socket_enabled: None,
    failure: str,
    expected_cause: type[Exception],
) -> None:
    loop = asyncio.get_running_loop()
    attempts = 0

    async def fail_connect(*_args: Any, **_kwargs: Any) -> Any:
        nonlocal attempts
        attempts += 1
        if failure == "connect_timeout":
            await loop.create_future()
        raise ConnectionRefusedError("connection refused")

    connection = RtuTcpGatewayConnection("127.0.0.1", 5020)
    async with _rtu_client(hass, connection, 1, request_timeout=0.15) as (client, units):
        with (
            patch.object(loop, "create_connection", side_effect=fail_connect),
            pytest.raises(MeltemConnectionError) as err,
        ):
            await client.async_validate_gateway()
        assert isinstance(err.value.__cause__, expected_cause)
        assert not units[1].connected
    assert attempts == 1


async def test_rtu_tcp_reconnects_after_idle_and_mid_read_disconnect(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    requests: list[tuple[int, _RtuRequest]] = []
    close_idle = asyncio.Event()

    async def handle(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter, bridge: _TcpBridge
    ) -> None:
        conn_id = bridge.connections
        while (request := await bridge.read_request(reader)) is not None:
            requests.append((conn_id, request))
            if conn_id == 1:
                writer.write(_read_reply(request[0], 1))
                await writer.drain()
                # Wait until the first read completes, then close the idle socket.
                await close_idle.wait()
                return
            if conn_id == 2 and request[0] == 1 and len(requests) == 3:
                # Drop the TCP connection mid-read without replying.
                return
            writer.write(_read_reply(request[0], conn_id))
            await writer.drain()

    async with _tcp_bridge(handle) as bridge:
        connection = RtuTcpGatewayConnection("127.0.0.1", bridge.port)
        async with _rtu_client(hass, connection, 1, 2) as (client, units):
            lost = asyncio.Event()
            unsub = units[1].on_connection_lost(lost.set)
            try:
                assert await client.async_read_gateway_node_count() == 1
                assert units[1].connected
                close_idle.set()
                await asyncio.wait_for(lost.wait(), 2)
                assert not units[1].connected

                # An idle disconnect reconnects transparently on the next read.
                assert await client.async_read_gateway_node_count() == 2
                assert units[1].connected

                # A mid-read disconnect surfaces as MeltemConnectionError and quarantines unit 1.
                with pytest.raises(MeltemConnectionError) as err:
                    await client.async_read_gateway_node_count()
                assert isinstance(err.value.__cause__, ModbusConnectionError)
                assert client.read_quarantined(1)
                with pytest.raises(MeltemReadQuarantinedError):
                    await client.async_read_gateway_node_count()

                # Another unit on the same client reconnects cleanly.
                assert await client.unit_for(2).read_holding_registers(41020, 1) == [3]
            finally:
                unsub()

    assert bridge.connections == 3
    assert requests == [
        (1, (1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1)),
        (2, (1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1)),
        (2, (1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1)),
        (3, (2, 3, 41020, 1)),
    ]


async def test_rtu_tcp_retries_and_reconnects_on_mid_write_disconnect(
    hass: HomeAssistant, socket_enabled: None, sleeps: list[float]
) -> None:
    requests: list[tuple[int, _RtuRequest]] = []

    async def handle(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter, bridge: _TcpBridge
    ) -> None:
        conn_id = bridge.connections
        while (request := await bridge.read_request(reader)) is not None:
            requests.append((conn_id, request))
            if conn_id == 1:
                # Drop the TCP connection on the first FC06 write before replying.
                return
            writer.write(
                _frame(bytes((request[0], request[1])) + _request_echo(request[2], request[3]))
            )
            await writer.drain()

    async with _tcp_bridge(handle) as bridge:
        connection = RtuTcpGatewayConnection("127.0.0.1", bridge.port)
        room = RoomConfig(key="unit_2", name="Unit 2", profile="ii_plain", slave=2)
        async with _rtu_client(hass, connection, 2) as (client, _units):
            await client.write_level(room, 50)

    assert sleeps == [TRANSPORT_RETRY_DELAY_SECONDS]
    assert bridge.connections == 2
    assert requests == [
        (1, (2, 6, REGISTER_MODE, MODE_MANUAL)),
        (2, (2, 6, REGISTER_MODE, MODE_MANUAL)),
        (2, (2, 6, REGISTER_CURRENT_LEVEL, 100)),
        (2, (2, 6, REGISTER_APPLY, 0)),
    ]


async def test_rtu_tcp_recycles_silent_link_after_consecutive_timeouts(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    requests: list[tuple[int, _RtuRequest]] = []
    first_closed = asyncio.Event()

    async def handle(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter, bridge: _TcpBridge
    ) -> None:
        conn_id = bridge.connections
        try:
            while (request := await bridge.read_request(reader)) is not None:
                requests.append((conn_id, request))
                if conn_id == 1:
                    continue
                writer.write(_read_reply(request[0], 99))
                await writer.drain()
        finally:
            if conn_id == 1:
                first_closed.set()

    async with _tcp_bridge(handle) as bridge:
        connection = RtuTcpGatewayConnection("127.0.0.1", bridge.port)
        policy = TransportPolicy(
            disconnect_after_timeouts=3,
            link_quiet_seconds=0,
            connection_retry_delay=0,
        )
        try:
            async with AsyncExitStack() as stack:
                units = {
                    slave: prepare_unit(
                        await stack.enter_async_context(
                            async_get_temporary_unit(hass, connection.modbus_params(), slave)
                        ),
                        slave,
                        policy,
                        message_spacing=0.01,
                        timeout=0.15,
                    )
                    for slave in (2, 3, 4, 5)
                }
                for slave in (2, 3, 4):
                    with pytest.raises(ModbusTimeoutError):
                        await units[slave].read_holding_registers(41020, 1)

                assert policy.diagnostics()["link_recycles"] == 1
                await asyncio.wait_for(first_closed.wait(), 2)
                assert await units[5].read_holding_registers(41020, 1) == [99]
        finally:
            policy.shutdown()

    assert not async_get_connection_info(hass)
    assert bridge.connections == 2
    assert requests == [
        (1, (2, 3, 41020, 1)),
        (1, (3, 3, 41020, 1)),
        (1, (4, 3, 41020, 1)),
        (2, (5, 3, 41020, 1)),
    ]
