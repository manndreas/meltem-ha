"""Tests for the RTU-over-TCP mock gateway and its simulated MBAP bridge."""

from __future__ import annotations

import argparse
import asyncio
import builtins
import contextlib
import io
import json
import math
import subprocess
import sys
from collections.abc import AsyncIterator, Callable, Coroutine, Mapping
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant import config_entries
from homeassistant.components.modbus import async_get_temporary_unit
from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import Event, EventStateChangedData, HomeAssistant, callback
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.helpers.json import ExtendedJSONEncoder
from modbus_connection import (
    AcknowledgeError,
    GatewayTargetError,
    IllegalDataAddressError,
    ModbusUnit,
)
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_MAX_REQUESTS_PER_SECOND,
    CONF_MODBUS_TCP_PORT,
    CONF_NETWORK_PORT,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    DOMAIN,
    FIXED_TIMEOUT,
    MODE_MANUAL,
    PROFILE_METADATA,
    REGISTER_CO2_EXTRACT_AIR,
    REGISTER_CO2_STARTING_POINT,
    REGISTER_CO2_SUPPLY_AIR,
    REGISTER_CURRENT_LEVEL,
    REGISTER_EXTERNAL_INPUT_LEVEL,
    REGISTER_EXTERNAL_INPUT_ON_DELAY,
    REGISTER_EXTERNAL_INPUT_RUN_ON,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_EXTRACT_AIR_TEMPERATURE,
    REGISTER_FROST_PROTECTION_ACTIVE,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_STARTING_POINT,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_MODE_STATUS,
    REGISTER_PRODUCT_ID,
    REGISTER_RF_LAST_SEEN_AGE,
    REGISTER_VOC_EXTRACT_AIR,
    REGISTER_VOC_SUPPLY_AIR,
    SUBENTRY_TYPE_UNIT,
)
from custom_components.meltem_ventilation.device import TransportPolicy
from custom_components.meltem_ventilation.diagnostics import (
    async_get_config_entry_diagnostics,
)
from custom_components.meltem_ventilation.gateway_connection import (
    ModbusTcpGatewayConnection,
    NetworkGatewayConnection,
    RtuTcpGatewayConnection,
)
from custom_components.meltem_ventilation.identifiers import room_entity_unique_id
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    detect_slave_details,
    discover_gateway_nodes,
    read_gateway_node_count,
)
from custom_components.meltem_ventilation.models import RoomConfig
from custom_components.meltem_ventilation.units import unit_subentry_data
from tests._paths import REPO_ROOT
from tools.mock_gateway import (
    DEFAULT_MBAP_BRIDGE_EXCEPTION_TIMEOUT,
    DEFAULT_MBAP_RESPONSE_TIMEOUT,
    DEFAULT_UNITS,
    NO_HUMIDITY_VALUE,
    NO_SENSOR_VALUE,
    MbapRtuTcpMockBridge,
    RtuTcpMockGateway,
    _bound_port,
    _read_stdin_commands,
    _run_command,
    _serve,
    build_gateway,
    main,
    parse_args,
    parse_units,
    request_echo,
    rtu_frame,
)

_MOCK_READY = "Mock Meltem gateway listening on 127.0.0.1:"
_MBAP_READY = "Simulated Modbus TCP/MBAP bridge listening on 127.0.0.1:"
_HUMIDITY_PDU = b"\x03\x02\x000"
_AIRFLOW_REPLY = rtu_frame(bytes((2, 3, 4)) + (40).to_bytes(2, "big") * 2)

type _MockLink = tuple[RtuTcpMockGateway, asyncio.StreamReader, asyncio.StreamWriter]


@pytest.fixture(autouse=True)
def _fast_loopback_modbus_timing(monkeypatch: pytest.MonkeyPatch) -> None:
    """Disable production bus-pacing sleeps in loopback mock-gateway smoke tests.

    Production timing values are covered by dedicated unit tests in
    ``test_transport.py``, ``test_modbus_client_runtime.py``, and
    ``test_coordinator_writes.py``.
    """
    import custom_components.meltem_ventilation as integration_init
    from custom_components.meltem_ventilation import flow_helpers as flow_helpers_mod
    from custom_components.meltem_ventilation import modbus_client as modbus_client_mod
    from custom_components.meltem_ventilation import modbus_helpers as modbus_helpers_mod
    from custom_components.meltem_ventilation import write_controller as write_controller_mod

    orig_prepare_unit = modbus_helpers_mod.prepare_unit

    def _fast_prepare_unit(
        unit: ModbusUnit,
        unit_id: int,
        policy: TransportPolicy,
        *,
        message_spacing: float = 0.0,
        timeout: float = FIXED_TIMEOUT,
    ) -> ModbusUnit:
        del message_spacing
        return orig_prepare_unit(unit, unit_id, policy, message_spacing=0.0, timeout=timeout)

    monkeypatch.setattr(integration_init, "DEFAULT_MAX_REQUESTS_PER_SECOND", 1000.0)
    monkeypatch.setattr(write_controller_mod, "WRITE_SETTLE_SECONDS", 0.0)
    monkeypatch.setattr(modbus_helpers_mod, "prepare_unit", _fast_prepare_unit)
    monkeypatch.setattr(modbus_client_mod, "prepare_unit", _fast_prepare_unit)
    monkeypatch.setattr(flow_helpers_mod, "prepare_unit", _fast_prepare_unit)


# ---------------------------------------------------------------------------
#  Protocol and lifecycle helpers
# ---------------------------------------------------------------------------


def _created_entry(result: Mapping[str, object]) -> config_entries.ConfigEntry:
    entry = result.get("result")
    assert isinstance(entry, config_entries.ConfigEntry)
    return entry


def _read_frame(unit_id: int, address: int, count: int) -> bytes:
    return rtu_frame(bytes((unit_id, 3)) + request_echo(address, count))


def _write_frame(unit_id: int, address: int, value: int) -> bytes:
    return rtu_frame(bytes((unit_id, 6)) + request_echo(address, value))


def _mbap_request(transaction_id: int, unit_id: int, pdu: bytes) -> bytes:
    return (
        transaction_id.to_bytes(2, "big")
        + b"\x00\x00"
        + (len(pdu) + 1).to_bytes(2, "big")
        + bytes((unit_id,))
        + pdu
    )


def _mbap_read_request(transaction_id: int, unit_id: int, address: int, count: int = 1) -> bytes:
    return _mbap_request(transaction_id, unit_id, bytes((3,)) + request_echo(address, count))


def _mbap_write_request(transaction_id: int, unit_id: int, address: int, value: int) -> bytes:
    return _mbap_request(transaction_id, unit_id, bytes((6,)) + request_echo(address, value))


async def _read_mbap_response(reader: asyncio.StreamReader) -> tuple[int, bytes]:
    header = await reader.readexactly(7)
    pdu = await reader.readexactly(int.from_bytes(header[4:6], "big") - 1)
    return int.from_bytes(header[:2], "big"), pdu


async def _send(writer: asyncio.StreamWriter, frame: bytes) -> None:
    writer.write(frame)
    await writer.drain()


async def _assert_no_reply(reader: asyncio.StreamReader) -> None:
    with pytest.raises(TimeoutError):
        await asyncio.wait_for(reader.read(1), 0.2)


@asynccontextmanager
async def _running_gateway(
    gateway: RtuTcpMockGateway, *, host: str = "127.0.0.1", port: int = 0
) -> AsyncIterator[int]:
    bound_port = await gateway.start(host, port)
    try:
        yield bound_port
    finally:
        await gateway.close()


@asynccontextmanager
async def _running_mbap_bridge(
    bridge: MbapRtuTcpMockBridge, *, host: str = "127.0.0.1", port: int = 0
) -> AsyncIterator[int]:
    bound_port = await bridge.start(host, port)
    try:
        yield bound_port
    finally:
        await bridge.close()


@asynccontextmanager
async def _tcp_client(
    port: int, *, host: str = "127.0.0.1"
) -> AsyncIterator[tuple[asyncio.StreamReader, asyncio.StreamWriter]]:
    reader, writer = await asyncio.open_connection(host, port)
    try:
        yield reader, writer
    finally:
        writer.close()
        with contextlib.suppress(OSError):
            await writer.wait_closed()


@pytest.fixture(name="mock_link")
async def mock_link_fixture(socket_enabled: None) -> AsyncIterator[_MockLink]:
    gateway = RtuTcpMockGateway({2: "ii_plain"})
    async with (
        _running_gateway(gateway) as port,
        _tcp_client(port) as (reader, writer),
    ):
        yield gateway, reader, writer


async def _read_cli_line(process: asyncio.subprocess.Process, needle: str) -> str:
    """Read lines from ``process.stdout`` until one contains ``needle``."""
    assert process.stdout is not None
    seen: list[str] = []
    while True:
        raw = await process.stdout.readline()
        if not raw:
            raise AssertionError(f"CLI gateway exited before emitting {needle!r}; output={seen!r}")
        line = raw.decode(errors="replace").strip()
        seen.append(line)
        if needle in line:
            return line


async def _read_cli_port(process: asyncio.subprocess.Process, prefix: str) -> int:
    line = await _read_cli_line(process, prefix)
    assert line.startswith(prefix), line
    return int(line.removeprefix(prefix))


async def _stop_cli_gateway(process: asyncio.subprocess.Process) -> bytes:
    if process.returncode is None:
        process.terminate()
    try:
        output, _ = await asyncio.wait_for(process.communicate(), 5)
    except TimeoutError:
        process.kill()
        output, _ = await asyncio.wait_for(process.communicate(), 5)
    return output or b""


async def _start_cli_gateway(
    *options: str, port: int = 0
) -> tuple[asyncio.subprocess.Process, int]:
    process = await asyncio.create_subprocess_exec(
        sys.executable,
        "-m",
        "tools.mock_gateway",
        "--port",
        str(port),
        *options,
        cwd=REPO_ROOT,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )
    try:
        async with asyncio.timeout(30):
            bound_port = await _read_cli_port(process, _MOCK_READY)
        return process, bound_port
    except BaseException:
        await _stop_cli_gateway(process)
        raise


async def _unload_meltem_entries(hass: HomeAssistant) -> None:
    for entry in hass.config_entries.async_entries(DOMAIN):
        if entry.state is ConfigEntryState.LOADED:
            await hass.config_entries.async_unload(entry.entry_id)


async def _wait_for_entities(hass: HomeAssistant, entity_ids: tuple[str, ...]) -> None:
    def _all_available() -> bool:
        return all(
            (state := hass.states.get(entity_id)) is not None
            and state.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN)
            for entity_id in entity_ids
        )

    ready = asyncio.Event()

    @callback
    def _on_state_change(_event: Event[EventStateChangedData]) -> None:
        if _all_available():
            ready.set()

    unsub = async_track_state_change_event(hass, entity_ids, _on_state_change)
    try:
        await hass.async_block_till_done()
        if _all_available():
            return
        try:
            await asyncio.wait_for(ready.wait(), timeout=6.0)
        except TimeoutError:
            states = {entity_id: hass.states.get(entity_id) for entity_id in entity_ids}
            raise AssertionError(
                f"Smoke-test entities did not become available: {states}"
            ) from None
        await hass.async_block_till_done()
    finally:
        unsub()


async def _assert_client_discovery_and_write(
    hass: HomeAssistant, connection: NetworkGatewayConnection
) -> None:
    async with AsyncExitStack() as stack:
        units = {
            slave: await stack.enter_async_context(
                async_get_temporary_unit(hass, connection.modbus_params(), slave)
            )
            for slave in (1, 2, 3)
        }
        client = MeltemModbusClient(
            units.__getitem__,
            port=connection.unique_id,
            timeout=connection.timeout,
        )
        try:
            await client.async_validate_gateway()
            assert await read_gateway_node_count(client.unit_for(1)) == 2
            assert await discover_gateway_nodes(
                client.unit_for(1), connection.unique_id, start=2, end=16
            ) == [2, 3]
            assert (await detect_slave_details(client.unit_for(2))).profile == "fc_voc"
            assert (await detect_slave_details(client.unit_for(3))).profile == "f"

            room = RoomConfig(key="slave_2", name="Unit 2", profile="ii_fc_voc", slave=2)
            state = await client.read_room_state(room)
            assert state.software_version == 2326
            assert state.rf_signal_strength == -43
            await client.write_level(room, 50)
            assert await client.unit_for(2).read_holding_registers(REGISTER_MODE_STATUS, 3) == [
                MODE_MANUAL,
                100,
                100,
            ]
        finally:
            client.shutdown()


# ---------------------------------------------------------------------------
#  Argument parsing and initial register state
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "value",
    ["", "2", "1:ii_plain", "2:unknown", "2:ii_f,2:ii_fc"],
)
def test_parse_units_rejects_invalid_addresses_and_profiles(value: str) -> None:
    with pytest.raises(argparse.ArgumentTypeError):
        parse_units(value)


def test_parse_units_reads_the_documented_default() -> None:
    assert parse_units(DEFAULT_UNITS) == {2: "ii_fc_voc", 3: "ii_f"}


@pytest.mark.parametrize(
    ("profile", "product_id"),
    [
        ("s_plain", 116819),
        ("s_f", 116819),
        ("s_fc", 116819),
        ("ii_plain", 116852),
        ("ii_f", 116852),
        ("ii_fc", 116852),
        ("ii_fc_voc", 116852),
    ],
)
def test_mock_product_id_matches_simulated_series(profile: str, product_id: int) -> None:
    gateway = RtuTcpMockGateway({2: profile})
    registers = gateway.registers[2]
    assert registers[REGISTER_PRODUCT_ID] | registers[REGISTER_PRODUCT_ID + 1] << 16 == product_id


@pytest.mark.parametrize("profile", sorted(PROFILE_METADATA))
def test_mock_sensor_registers_report_the_hardware_placeholders(profile: str) -> None:
    capabilities = PROFILE_METADATA[profile].capabilities
    registers = RtuTcpMockGateway({2: profile}).registers[2]

    # Units without a sensor reported these placeholders on hardware (docs/dev/MELTEM.md).
    if "humidity" not in capabilities:
        assert registers[REGISTER_HUMIDITY_EXTRACT_AIR] == NO_HUMIDITY_VALUE
        assert registers[REGISTER_HUMIDITY_SUPPLY_AIR] == NO_HUMIDITY_VALUE
    if "co2" not in capabilities:
        assert registers[REGISTER_CO2_EXTRACT_AIR] == NO_SENSOR_VALUE
    if "voc" not in capabilities:
        for register in (
            REGISTER_VOC_EXTRACT_AIR,
            REGISTER_CO2_SUPPLY_AIR,
            REGISTER_VOC_SUPPLY_AIR,
        ):
            assert registers[register] == NO_SENSOR_VALUE


def test_mock_external_input_registers_hold_valid_defaults() -> None:
    registers = RtuTcpMockGateway({2: "ii_f"}).registers[2]

    # The integration rejects a level outside 10..100, so a zero would fail every read.
    assert registers[REGISTER_EXTERNAL_INPUT_LEVEL] == 60
    assert registers[REGISTER_EXTERNAL_INPUT_ON_DELAY] == 1
    assert registers[REGISTER_EXTERNAL_INPUT_RUN_ON] == 15


# ---------------------------------------------------------------------------
#  RTU-over-TCP gateway and MBAP bridge behavior
# ---------------------------------------------------------------------------


async def test_mock_gateway_serves_discovery_profiles_and_committed_writes(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    gateway = RtuTcpMockGateway(parse_units(DEFAULT_UNITS))
    async with _running_gateway(gateway) as port:
        await _assert_client_discovery_and_write(hass, RtuTcpGatewayConnection("127.0.0.1", port))
    assert gateway.writes == 3


async def test_mock_gateway_serves_mbap_through_simulated_bridge(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_fc_voc", 3: "ii_f"})
    async with _running_gateway(gateway) as rtu_port:
        bridge = MbapRtuTcpMockBridge("127.0.0.1", rtu_port)
        async with _running_mbap_bridge(bridge) as mbap_port:
            await _assert_client_discovery_and_write(
                hass, ModbusTcpGatewayConnection("127.0.0.1", mbap_port)
            )
    assert gateway.writes == 3


async def test_mbap_bridge_preserves_transaction_id_of_a_late_reply(
    socket_enabled: None,
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"})
    async with _running_gateway(gateway) as rtu_port:
        bridge = MbapRtuTcpMockBridge("0.0.0.0", rtu_port)
        bridge.inject_late_reply(2)
        async with (
            _running_mbap_bridge(bridge) as mbap_port,
            _tcp_client(mbap_port) as (reader, writer),
        ):
            await _send(writer, _mbap_read_request(1, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
            with pytest.raises(TimeoutError):
                await asyncio.wait_for(_read_mbap_response(reader), 0.05)

            await _send(writer, _mbap_read_request(2, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
            assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (1, _HUMIDITY_PDU)
            with pytest.raises(TimeoutError):
                await asyncio.wait_for(_read_mbap_response(reader), 0.05)

            await _send(writer, _mbap_read_request(3, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
            assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (2, _HUMIDITY_PDU)
            assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (3, _HUMIDITY_PDU)


@pytest.mark.parametrize(
    ("bridge_exceptions", "expected"),
    [(False, None), (True, b"\x83\x0b")],
)
async def test_mbap_bridge_answers_a_silent_unit_only_with_bridge_exceptions(
    socket_enabled: None, bridge_exceptions: bool, expected: bytes | None
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"}, silent_units=[2])
    async with _running_gateway(gateway) as rtu_port:
        bridge = MbapRtuTcpMockBridge(
            "127.0.0.1", rtu_port, backend_timeout=0.1, bridge_exceptions=bridge_exceptions
        )
        async with (
            _running_mbap_bridge(bridge) as mbap_port,
            _tcp_client(mbap_port) as (reader, writer),
        ):
            await _send(writer, _mbap_read_request(7, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
            if expected is None:
                with pytest.raises(TimeoutError):
                    await asyncio.wait_for(_read_mbap_response(reader), 0.5)
            else:
                assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (7, expected)


@pytest.mark.parametrize("fault", ["bad-crc", "wrong-function", "wrong-unit"])
async def test_mbap_bridge_exceptions_report_an_invalid_rtu_reply(
    socket_enabled: None, fault: str
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"})
    async with _running_gateway(gateway) as rtu_port:
        bridge = MbapRtuTcpMockBridge("127.0.0.1", rtu_port, bridge_exceptions=True)
        gateway.inject_fault(fault, 2)
        async with (
            _running_mbap_bridge(bridge) as mbap_port,
            _tcp_client(mbap_port) as (reader, writer),
        ):
            for transaction_id in (1, 2):
                await _send(
                    writer, _mbap_read_request(transaction_id, 2, REGISTER_HUMIDITY_EXTRACT_AIR)
                )
            assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (1, b"\x83\x0b")
            # The client connection stays open, and the next reply is valid again.
            assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (2, _HUMIDITY_PDU)


@pytest.mark.parametrize("fault", ["bad-crc", "wrong-function", "wrong-unit"])
async def test_mbap_bridge_closes_client_on_invalid_rtu_reply_without_bridge_exceptions(
    socket_enabled: None, fault: str
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"})
    async with _running_gateway(gateway) as rtu_port:
        bridge = MbapRtuTcpMockBridge("127.0.0.1", rtu_port, bridge_exceptions=False)
        gateway.inject_fault(fault, 2)
        async with _running_mbap_bridge(bridge) as mbap_port:
            async with _tcp_client(mbap_port) as (reader, writer):
                await _send(writer, _mbap_read_request(1, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
                assert await asyncio.wait_for(reader.read(), 2) == b""

            # A subsequent client still succeeds on the same bridge.
            async with _tcp_client(mbap_port) as (reader, writer):
                await _send(writer, _mbap_read_request(2, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
                assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (2, _HUMIDITY_PDU)


@pytest.mark.parametrize(
    ("bridge_exceptions", "expected"),
    [(False, None), (True, b"\x83\x0a")],
)
async def test_mbap_bridge_handles_an_unreachable_rtu_side(
    socket_enabled: None, bridge_exceptions: bool, expected: bytes | None
) -> None:
    bridge = MbapRtuTcpMockBridge("127.0.0.1", 5020, bridge_exceptions=bridge_exceptions)
    async with (
        _running_mbap_bridge(bridge) as mbap_port,
        _tcp_client(mbap_port) as (reader, writer),
    ):
        with patch.object(
            bridge, "_open_backend", side_effect=ConnectionRefusedError("RTU side is down")
        ):
            await _send(writer, _mbap_read_request(3, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
            if expected is None:
                assert await asyncio.wait_for(reader.read(), 2) == b""
            else:
                assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (3, expected)


@pytest.mark.parametrize(
    ("bridge_exceptions", "expected"),
    [(False, None), (True, b"\x83\x0b")],
)
async def test_mbap_bridge_handles_an_rtu_side_that_drops_the_connection(
    socket_enabled: None, bridge_exceptions: bool, expected: bytes | None
) -> None:
    async def drop_connection(_reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        writer.close()

    backend = await asyncio.start_server(drop_connection, "127.0.0.1", 0)
    try:
        backend_port = backend.sockets[0].getsockname()[1]
        bridge = MbapRtuTcpMockBridge(
            "127.0.0.1", backend_port, bridge_exceptions=bridge_exceptions
        )
        async with (
            _running_mbap_bridge(bridge) as mbap_port,
            _tcp_client(mbap_port) as (reader, writer),
        ):
            await _send(writer, _mbap_read_request(4, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
            if expected is None:
                # Without bridge exceptions, the bridge closes the client connection.
                assert await asyncio.wait_for(reader.read(), 2) == b""
            else:
                assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (4, expected)
    finally:
        backend.close()
        await backend.wait_closed()


async def test_mbap_bridge_forwards_rtu_exceptions_and_writes(socket_enabled: None) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"}, refused=[(2, (41007, 41007))])
    async with _running_gateway(gateway) as rtu_port:
        bridge = MbapRtuTcpMockBridge("127.0.0.1", rtu_port)
        async with (
            _running_mbap_bridge(bridge) as mbap_port,
            _tcp_client(mbap_port) as (reader, writer),
        ):
            # Refused read forwards RTU Illegal Data Address (0x83 0x02).
            await _send(writer, _mbap_read_request(1, 2, 41007))
            assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (1, b"\x83\x02")

            # Write to the read-only gateway address forwards 0x86 0x02.
            await _send(writer, _mbap_write_request(2, 1, REGISTER_GATEWAY_NUMBER_OF_NODES, 3))
            assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (2, b"\x86\x02")
            assert gateway.writes == 0

            # Valid single-register write applies and echoes through the bridge.
            await _send(writer, _mbap_write_request(3, 2, REGISTER_HUMIDITY_STARTING_POINT, 62))
            assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (
                3,
                bytes((6,)) + request_echo(REGISTER_HUMIDITY_STARTING_POINT, 62),
            )
            assert gateway.model.peek(2, REGISTER_HUMIDITY_STARTING_POINT) == [62]
            assert gateway.writes == 1


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param(b"\x00\x01\x00\x01\x00\x06\x02", id="nonzero-protocol-id"),
        pytest.param(b"\x00\x01\x00\x00\x00\x01\x02", id="length-too-small"),
        pytest.param(b"\x00\x01\x00\x00\x00\xff\x02", id="length-too-large"),
        pytest.param(
            _mbap_request(1, 2, bytes((4,)) + request_echo(REGISTER_HUMIDITY_EXTRACT_AIR, 1)),
            id="unsupported-function",
        ),
        pytest.param(_mbap_request(1, 2, b"\x03\xa0\x2e\x00"), id="wrong-pdu-length"),
    ],
)
async def test_mbap_bridge_closes_malformed_requests(socket_enabled: None, payload: bytes) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"})
    async with _running_gateway(gateway) as rtu_port:
        bridge = MbapRtuTcpMockBridge("127.0.0.1", rtu_port)
        async with _running_mbap_bridge(bridge) as mbap_port:
            async with _tcp_client(mbap_port) as (reader, writer):
                await _send(writer, payload)
                assert await asyncio.wait_for(reader.read(), 2) == b""

            # A valid client can still connect and read afterward.
            async with _tcp_client(mbap_port) as (reader, writer):
                await _send(writer, _mbap_read_request(2, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
                assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (2, _HUMIDITY_PDU)


@pytest.mark.parametrize(
    ("bridge_exceptions", "timeout"),
    [
        (False, DEFAULT_MBAP_RESPONSE_TIMEOUT),
        (True, DEFAULT_MBAP_BRIDGE_EXCEPTION_TIMEOUT),
    ],
)
def test_mbap_bridge_response_timeout_follows_bridge_exceptions(
    bridge_exceptions: bool, timeout: float
) -> None:
    bridge = MbapRtuTcpMockBridge("127.0.0.1", 5020, bridge_exceptions=bridge_exceptions)

    assert bridge.backend_timeout == timeout
    assert MbapRtuTcpMockBridge("127.0.0.1", 5020, backend_timeout=2.5).backend_timeout == 2.5


def test_mbap_bridge_rejects_invalid_options() -> None:
    for invalid_port in (0, 65536, True):
        with pytest.raises(ValueError, match="port"):
            MbapRtuTcpMockBridge("127.0.0.1", invalid_port)
    for invalid_timeout in (0, -1, math.nan, math.inf, -math.inf, True):
        with pytest.raises(ValueError, match="timeout"):
            MbapRtuTcpMockBridge("127.0.0.1", 5020, backend_timeout=invalid_timeout)

    bridge = MbapRtuTcpMockBridge("127.0.0.1", 5020)
    with pytest.raises(ValueError, match="late reply count"):
        bridge.inject_late_reply(0)
    with pytest.raises(ValueError, match="late reply count"):
        bridge.inject_late_reply(True)


async def test_mbap_bridge_connects_on_wildcard_host_and_forwards_gateway_late_fault(
    socket_enabled: None,
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"})
    async with _running_gateway(gateway, host="0.0.0.0") as rtu_port:
        bridge = MbapRtuTcpMockBridge("0.0.0.0", rtu_port, gateway=gateway)
        gateway.inject_fault("late", 2)
        async with (
            _running_mbap_bridge(bridge, host="0.0.0.0") as mbap_port,
            _tcp_client(mbap_port) as (reader, writer),
        ):
            await _send(writer, _mbap_read_request(11, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
            with pytest.raises(TimeoutError):
                await asyncio.wait_for(_read_mbap_response(reader), 0.05)

            await _send(writer, _mbap_read_request(12, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
            assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (11, _HUMIDITY_PDU)
            assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (12, _HUMIDITY_PDU)


async def test_mbap_bridge_enforces_single_client(socket_enabled: None) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"})
    async with _running_gateway(gateway) as rtu_port:
        bridge = MbapRtuTcpMockBridge("127.0.0.1", rtu_port, single_client=True)
        async with (
            _running_mbap_bridge(bridge) as mbap_port,
            _tcp_client(mbap_port) as (first_reader, first_writer),
        ):
            # Exchange one request first so the server definitely accepted the first client.
            await _send(first_writer, _mbap_read_request(1, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
            assert await asyncio.wait_for(_read_mbap_response(first_reader), 2) == (
                1,
                _HUMIDITY_PDU,
            )

            async with _tcp_client(mbap_port) as (second_reader, _second_writer):
                assert await asyncio.wait_for(second_reader.read(), 2) == b""

            # Rejecting the second client leaves the active session usable.
            await _send(first_writer, _mbap_read_request(2, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
            assert await asyncio.wait_for(_read_mbap_response(first_reader), 2) == (
                2,
                _HUMIDITY_PDU,
            )


async def test_mbap_bridge_single_client_serves_consecutive_requests_without_race(
    socket_enabled: None,
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"}, single_client=True)
    async with _running_gateway(gateway) as rtu_port:
        bridge = MbapRtuTcpMockBridge("127.0.0.1", rtu_port, single_client=True)
        async with (
            _running_mbap_bridge(bridge) as mbap_port,
            _tcp_client(mbap_port) as (reader, writer),
        ):
            for tx_id in range(1, 11):
                await _send(writer, _mbap_read_request(tx_id, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
                assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (
                    tx_id,
                    _HUMIDITY_PDU,
                )

            async with _tcp_client(mbap_port) as (second_reader, _second_writer):
                assert await asyncio.wait_for(second_reader.read(), 2) == b""

            await _send(writer, _mbap_read_request(11, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
            assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (11, _HUMIDITY_PDU)


@pytest.mark.parametrize("pass_gateway", [True, False], ids=["in-process-gateway", "standalone"])
@pytest.mark.parametrize("fault", ["bad-crc", "wrong-unit", "wrong-function", "timeout"])
async def test_mbap_bridge_single_client_reconnects_cleanly_after_rtu_error(
    socket_enabled: None, pass_gateway: bool, fault: str
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"}, single_client=True)
    async with _running_gateway(gateway) as rtu_port:
        bridge = MbapRtuTcpMockBridge(
            "127.0.0.1",
            rtu_port,
            backend_timeout=0.25 if fault == "timeout" else 2.0,
            single_client=True,
            bridge_exceptions=True,
            gateway=gateway if pass_gateway else None,
        )
        async with (
            _running_mbap_bridge(bridge) as mbap_port,
            _tcp_client(mbap_port) as (reader, writer),
        ):
            # Repeat several cycles of pipelined requests to expose any single-client race.
            for cycle in range(3):
                tx_err = cycle * 2 + 1
                tx_ok = cycle * 2 + 2
                gateway.inject_fault(fault, 2)
                await _send(
                    writer,
                    _mbap_read_request(tx_err, 2, REGISTER_HUMIDITY_EXTRACT_AIR)
                    + _mbap_read_request(tx_ok, 2, REGISTER_HUMIDITY_EXTRACT_AIR),
                )
                assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (
                    tx_err,
                    b"\x83\x0b",
                )
                assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (
                    tx_ok,
                    _HUMIDITY_PDU,
                )


@pytest.mark.parametrize("rejection", ["eof", "reset"])
async def test_mbap_bridge_single_client_retries_rejected_reconnect_without_gateway_handle(
    socket_enabled: None, rejection: str
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"})
    async with _running_gateway(gateway) as rtu_port:
        bridge = MbapRtuTcpMockBridge("127.0.0.1", rtu_port, bridge_exceptions=True)
        real_open = bridge._open_backend
        attempts = 0

        async def _flaky_open() -> tuple[asyncio.StreamReader, asyncio.StreamWriter]:
            nonlocal attempts
            attempts += 1
            if attempts == 2:
                # Simulate a single-client RTU server closing or resetting the reconnect.
                reader = asyncio.StreamReader()
                reader.feed_eof()
                writer = MagicMock(spec=asyncio.StreamWriter)
                writer.drain = AsyncMock(
                    side_effect=ConnectionResetError("reset") if rejection == "reset" else None
                )
                writer.wait_closed = AsyncMock()
                return reader, writer
            return await real_open()

        gateway.inject_fault("bad-crc", 2)
        async with (
            _running_mbap_bridge(bridge) as mbap_port,
            _tcp_client(mbap_port) as (reader, writer),
        ):
            with patch.object(bridge, "_open_backend", side_effect=_flaky_open):
                await _send(writer, _mbap_read_request(1, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
                assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (1, b"\x83\x0b")

                await _send(writer, _mbap_read_request(2, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
                assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (
                    2,
                    _HUMIDITY_PDU,
                )
        assert attempts == 3


@pytest.mark.parametrize(
    "release_before_retry",
    [True, False],
    ids=["idle-before-retry", "frees-on-rejected-retry"],
)
async def test_mbap_bridge_single_client_recovers_when_gateway_idle_wait_times_out(
    socket_enabled: None, release_before_retry: bool
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"}, single_client=True)
    handler_entered = asyncio.Event()
    release_handler = asyncio.Event()
    rejected_reconnect = asyncio.Event()
    real_handle_client = gateway._handle_client
    real_send_reply = gateway._send_reply

    async def _observe_single_client_rejection(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        was_busy = gateway._active_clients > 0
        await real_handle_client(reader, writer)
        if was_busy:
            rejected_reconnect.set()
            release_handler.set()

    async def _hold_first_reply(
        writer: asyncio.StreamWriter,
        response: bytes,
        *,
        fault: str | None,
        late_reply: bytes | None,
    ) -> bytes | None:
        if not handler_entered.is_set():
            handler_entered.set()
            await release_handler.wait()
        return await real_send_reply(writer, response, fault=fault, late_reply=late_reply)

    with (
        patch.object(gateway, "_handle_client", side_effect=_observe_single_client_rejection),
        patch.object(gateway, "_send_reply", side_effect=_hold_first_reply),
    ):
        async with _running_gateway(gateway) as rtu_port:
            bridge = MbapRtuTcpMockBridge(
                "127.0.0.1",
                rtu_port,
                backend_timeout=2.0,
                single_client=True,
                bridge_exceptions=True,
                gateway=gateway,
            )
            real_read_rtu_response = bridge._read_rtu_response
            timed_out_first = False

            async def _timeout_first_exchange_once_gateway_blocked(
                reader: asyncio.StreamReader, unit_id: int, request_function: int
            ) -> bytes:
                nonlocal timed_out_first
                if not timed_out_first:
                    timed_out_first = True
                    await handler_entered.wait()
                    # Shorten backend_timeout only for the imminent _close_backend
                    # idle-wait check, which deterministically times out while the
                    # gateway handler stays blocked on release_handler.
                    bridge.backend_timeout = 0.02
                    raise TimeoutError
                return await real_read_rtu_response(reader, unit_id, request_function)

            with patch.object(
                bridge,
                "_read_rtu_response",
                side_effect=_timeout_first_exchange_once_gateway_blocked,
            ):
                async with (
                    _running_mbap_bridge(bridge) as mbap_port,
                    _tcp_client(mbap_port) as (reader, writer),
                ):
                    try:
                        await _send(writer, _mbap_read_request(1, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
                        assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (
                            1,
                            b"\x83\x0b",
                        )
                        assert handler_entered.is_set()
                        assert not gateway._idle.is_set()
                        assert bridge._backend_just_closed is True

                        if release_before_retry:
                            release_handler.set()
                            await asyncio.wait_for(gateway.wait_until_idle(), 2)

                        # Restore a generous timeout so recovery never races CPU contention.
                        bridge.backend_timeout = 2.0
                        await _send(writer, _mbap_read_request(2, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
                        assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (
                            2,
                            _HUMIDITY_PDU,
                        )
                        assert rejected_reconnect.is_set() is (not release_before_retry)
                        assert bridge._backend_just_closed is False
                    finally:
                        release_handler.set()


async def test_mbap_bridge_closes_fresh_backend_when_exchange_is_cancelled() -> None:
    bridge = MbapRtuTcpMockBridge("127.0.0.1", 5020)
    fake_reader = asyncio.StreamReader()
    fake_writer = MagicMock(spec=asyncio.StreamWriter)
    fake_writer.drain = AsyncMock()
    fake_writer.wait_closed = AsyncMock()

    with (
        patch.object(bridge, "_open_backend", AsyncMock(return_value=(fake_reader, fake_writer))),
        patch.object(bridge, "_exchange_on", AsyncMock(side_effect=asyncio.CancelledError)),
        pytest.raises(asyncio.CancelledError),
    ):
        await bridge._exchange_backend(
            None, 2, bytes((3,)) + request_echo(REGISTER_HUMIDITY_EXTRACT_AIR, 1)
        )

    fake_writer.close.assert_called_once()
    fake_writer.wait_closed.assert_awaited_once()
    assert fake_writer not in bridge._writers


@pytest.mark.parametrize(
    "truncated",
    [
        pytest.param(b"\x00\x01\x00", id="partial-header"),
        pytest.param(b"\x00\x01\x00\x00\x00\x06\x02\x03\xa0", id="partial-pdu"),
    ],
)
async def test_mbap_bridge_handles_truncated_requests_without_unhandled_task_error(
    socket_enabled: None, truncated: bytes
) -> None:
    loop = asyncio.get_running_loop()
    unhandled: list[dict[str, Any]] = []
    previous_handler = loop.get_exception_handler()
    loop.set_exception_handler(lambda _loop, ctx: unhandled.append(ctx))
    try:
        gateway = RtuTcpMockGateway({2: "ii_f"})
        async with _running_gateway(gateway) as rtu_port:
            bridge = MbapRtuTcpMockBridge("127.0.0.1", rtu_port)
            async with _running_mbap_bridge(bridge) as mbap_port:
                async with _tcp_client(mbap_port) as (reader, writer):
                    await _send(writer, truncated)
                    writer.write_eof()
                    assert await asyncio.wait_for(reader.read(), 2) == b""

                async with _tcp_client(mbap_port) as (reader, writer):
                    await _send(writer, _mbap_read_request(1, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
                    assert await asyncio.wait_for(_read_mbap_response(reader), 2) == (
                        1,
                        _HUMIDITY_PDU,
                    )
        await asyncio.sleep(0)
        assert unhandled == []
    finally:
        loop.set_exception_handler(previous_handler)


@pytest.mark.parametrize(
    ("host", "backend_host"),
    [
        ("", "127.0.0.1"),
        ("0.0.0.0", "127.0.0.1"),
        ("::", "::1"),
        ("[::]", "::1"),
        ("127.0.0.1", "127.0.0.1"),
        ("::1", "::1"),
        ("192.0.2.1", "192.0.2.1"),
        ("localhost", "localhost"),
    ],
)
def test_mbap_bridge_reaches_a_wildcard_backend_through_loopback(
    host: str, backend_host: str
) -> None:
    assert MbapRtuTcpMockBridge(host, 5020).backend_host == backend_host


async def test_rtu_gateway_enforces_single_client(socket_enabled: None) -> None:
    gateway = RtuTcpMockGateway({2: "ii_plain"}, single_client=True)
    async with (
        _running_gateway(gateway) as port,
        _tcp_client(port) as (first_reader, first_writer),
    ):
        await _send(first_writer, _read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2))
        assert await asyncio.wait_for(first_reader.readexactly(len(_AIRFLOW_REPLY)), 2) == (
            _AIRFLOW_REPLY
        )

        async with _tcp_client(port) as (second_reader, _second_writer):
            assert await asyncio.wait_for(second_reader.read(), 2) == b""

        await _send(first_writer, _read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2))
        assert await asyncio.wait_for(first_reader.readexactly(len(_AIRFLOW_REPLY)), 2) == (
            _AIRFLOW_REPLY
        )


@pytest.mark.parametrize(
    "bad_frame",
    [
        pytest.param(
            rtu_frame(bytes((2, 4)) + request_echo(REGISTER_EXTRACT_AIR_FLOW, 2)),
            id="unsupported-function",
        ),
        pytest.param(
            _read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2)[:-1]
            + bytes((_read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2)[-1] ^ 0xFF,)),
            id="invalid-crc",
        ),
    ],
)
async def test_rtu_gateway_closes_client_on_unsupported_function_or_bad_crc(
    socket_enabled: None, bad_frame: bytes
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_plain"})
    async with _running_gateway(gateway) as port:
        async with _tcp_client(port) as (reader, writer):
            await _send(writer, bad_frame)
            assert await asyncio.wait_for(reader.read(), 2) == b""

        # Subsequent clients continue to be served normally.
        async with _tcp_client(port) as (reader, writer):
            await _send(writer, _read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2))
            assert await asyncio.wait_for(reader.readexactly(len(_AIRFLOW_REPLY)), 2) == (
                _AIRFLOW_REPLY
            )


@pytest.mark.parametrize(
    "truncated",
    [
        pytest.param(b"\x02", id="1-byte"),
        pytest.param(b"\x02\x03", id="2-bytes"),
        pytest.param(b"\x02\x03\xa0\x2e", id="4-bytes"),
        pytest.param(b"\x02\x03\xa0\x2e\x00\x01\x00", id="7-bytes"),
    ],
)
async def test_rtu_gateway_handles_truncated_requests_without_unhandled_task_error(
    socket_enabled: None, truncated: bytes, capsys: pytest.CaptureFixture[str]
) -> None:
    loop = asyncio.get_running_loop()
    unhandled: list[dict[str, Any]] = []
    previous_handler = loop.get_exception_handler()
    loop.set_exception_handler(lambda _loop, ctx: unhandled.append(ctx))
    try:
        gateway = RtuTcpMockGateway({2: "ii_plain"})
        async with _running_gateway(gateway) as port:
            async with _tcp_client(port) as (reader, writer):
                await _send(writer, truncated)
                writer.write_eof()
                assert await asyncio.wait_for(reader.read(), 2) == b""

            # Subsequent clients continue to be served normally.
            async with _tcp_client(port) as (reader, writer):
                await _send(writer, _read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2))
                assert await asyncio.wait_for(reader.readexactly(len(_AIRFLOW_REPLY)), 2) == (
                    _AIRFLOW_REPLY
                )
        await asyncio.sleep(0)
        assert unhandled == []
        assert "Truncated RTU request" in capsys.readouterr().out
    finally:
        loop.set_exception_handler(previous_handler)


async def test_rtu_gateway_flushes_drop_and_exception_log_prints(socket_enabled: None) -> None:
    gateway = RtuTcpMockGateway(
        {2: "ii_f"},
        refused=[(2, (REGISTER_HUMIDITY_STARTING_POINT, REGISTER_HUMIDITY_STARTING_POINT))],
    )
    recorded_prints: list[tuple[str, bool]] = []
    real_print = builtins.print

    def _spy_print(*args: object, **kwargs: Any) -> None:
        recorded_prints.append((" ".join(str(arg) for arg in args), bool(kwargs.get("flush"))))
        real_print(*args, **kwargs)

    with patch("builtins.print", side_effect=_spy_print):
        async with (
            _running_gateway(gateway) as port,
            _tcp_client(port) as (reader, writer),
        ):
            # Trigger DROP (unpaired unit), READ exception (refused), WRITE exception (refused).
            await _send(writer, _read_frame(9, REGISTER_PRODUCT_ID, 2))
            await _send(writer, _read_frame(2, REGISTER_HUMIDITY_STARTING_POINT, 1))
            assert await asyncio.wait_for(reader.readexactly(5), 2) == rtu_frame(
                bytes((2, 0x83, 0x02))
            )
            await _send(writer, _write_frame(2, REGISTER_HUMIDITY_STARTING_POINT, 60))
            assert await asyncio.wait_for(reader.readexactly(5), 2) == rtu_frame(
                bytes((2, 0x86, 0x02))
            )

    for prefix in ("DROP unit=9", "READ unit=2", "WRITE unit=2"):
        matches = [flushed for text, flushed in recorded_prints if text.startswith(prefix)]
        assert matches, f"Expected log line starting with {prefix!r}"
        assert all(matches), f"Expected flush=True on {prefix!r} log prints"


async def test_client_session_and_control_suppress_oserror_on_wait_closed() -> None:
    gateway = RtuTcpMockGateway({2: "ii_plain"}, single_client=True)

    writer1 = MagicMock(spec=asyncio.StreamWriter)
    writer1.get_extra_info.return_value = ("127.0.0.1", 11111)
    writer1.wait_closed = AsyncMock(side_effect=ConnectionResetError("peer reset"))

    writer2 = MagicMock(spec=asyncio.StreamWriter)
    writer2.get_extra_info.return_value = ("127.0.0.1", 22222)
    writer2.wait_closed = AsyncMock(side_effect=BrokenPipeError("broken pipe"))

    async with gateway._client_session(writer1) as peer1:
        assert peer1 == ("127.0.0.1", 11111)
        async with gateway._client_session(writer2) as peer2:
            assert peer2 is None
    assert gateway._active_clients == 0
    await asyncio.wait_for(gateway.wait_until_idle(), 1)

    # _handle_client also catches OSError during drain without leaking exceptions.
    failing_reader = asyncio.StreamReader()
    failing_reader.feed_data(_read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2))
    failing_reader.feed_eof()
    failing_writer = MagicMock(spec=asyncio.StreamWriter)
    failing_writer.get_extra_info.return_value = None
    failing_writer.drain = AsyncMock(side_effect=ConnectionResetError("reset during drain"))
    failing_writer.wait_closed = AsyncMock(side_effect=OSError("already closed"))
    await gateway._handle_client(failing_reader, failing_writer)
    assert gateway._active_clients == 0

    # _handle_control suppresses OSError on both drain/readline and wait_closed, plus ValueError.
    for reader_err in (ConnectionResetError("reset"), ValueError("Separator is not found")):
        ctrl_reader = MagicMock(spec=asyncio.StreamReader)
        ctrl_reader.readline = AsyncMock(side_effect=reader_err)
        ctrl_writer = MagicMock(spec=asyncio.StreamWriter)
        ctrl_writer.wait_closed = AsyncMock(side_effect=BrokenPipeError("broken pipe"))
        await gateway._handle_control(ctrl_reader, ctrl_writer)
        assert ctrl_writer not in gateway._writers


async def test_close_returns_promptly_while_reply_delay_is_in_flight(
    socket_enabled: None,
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_plain"}, response_delay=30.0)
    delay_started = asyncio.Event()
    real_sleep = asyncio.sleep

    async def _observe_delay(seconds: float) -> None:
        if seconds >= 30.0:
            delay_started.set()
        await real_sleep(seconds)

    with patch("tools.mock_gateway.asyncio.sleep", side_effect=_observe_delay):
        async with _running_gateway(gateway) as port:
            async with _tcp_client(port) as (reader, writer):
                await _send(writer, _read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2))
                await asyncio.wait_for(delay_started.wait(), 2.0)
                await asyncio.wait_for(gateway.close(), 1.0)
                assert await asyncio.wait_for(reader.read(), 1.0) == b""


async def test_serve_forever_and_bound_port_guard(socket_enabled: None) -> None:
    gateway = RtuTcpMockGateway({2: "ii_plain"})
    async with _running_gateway(gateway):
        assert gateway._server is not None
        serving = asyncio.Event()
        real_serve_forever = gateway._server.serve_forever

        async def _observe_serve_forever() -> None:
            serving.set()
            await real_serve_forever()

        with patch.object(gateway._server, "serve_forever", side_effect=_observe_serve_forever):
            task = asyncio.create_task(gateway.serve_forever())
            await asyncio.wait_for(serving.wait(), 2.0)
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task

    fake_server = MagicMock(spec=asyncio.Server)
    fake_server.sockets = ()
    with pytest.raises(RuntimeError, match="no listening socket"):
        _bound_port(fake_server)


async def test_rtu_gateway_returns_exception_for_refused_write(socket_enabled: None) -> None:
    gateway = RtuTcpMockGateway(
        {2: "ii_f"},
        refused=[(2, (REGISTER_HUMIDITY_STARTING_POINT, REGISTER_HUMIDITY_STARTING_POINT))],
    )
    async with (
        _running_gateway(gateway) as port,
        _tcp_client(port) as (reader, writer),
    ):
        await _send(writer, _write_frame(1, REGISTER_GATEWAY_NUMBER_OF_NODES, 3))
        assert await asyncio.wait_for(reader.readexactly(5), 2) == rtu_frame(bytes((1, 0x86, 0x02)))

        await _send(writer, _write_frame(2, REGISTER_HUMIDITY_STARTING_POINT, 60))
        assert await asyncio.wait_for(reader.readexactly(5), 2) == rtu_frame(bytes((2, 0x86, 0x02)))
        assert gateway.model.peek(2, REGISTER_HUMIDITY_STARTING_POINT) == [55]
        assert gateway.writes == 0


async def test_server_lifecycle_guards_reject_duplicate_start_and_idle_serve(
    socket_enabled: None,
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_plain"})
    with pytest.raises(RuntimeError, match="not running"):
        await gateway.serve_forever()

    async with _running_gateway(gateway) as rtu_port:
        with pytest.raises(RuntimeError, match="already running"):
            await gateway.start()

        bridge = MbapRtuTcpMockBridge("127.0.0.1", rtu_port)
        with pytest.raises(RuntimeError, match="not running"):
            await bridge.serve_forever()

        async with _running_mbap_bridge(bridge):
            with pytest.raises(RuntimeError, match="already running"):
                await bridge.start()


async def test_mock_without_units_returns_a_valid_empty_discovery(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    gateway = RtuTcpMockGateway(parse_units(DEFAULT_UNITS), no_units=True)
    async with _running_gateway(gateway) as port:
        connection = RtuTcpGatewayConnection("127.0.0.1", port)
        async with async_get_temporary_unit(hass, connection.modbus_params(), 1) as gateway_unit:
            assert await read_gateway_node_count(gateway_unit) == 0
            assert (
                await discover_gateway_nodes(gateway_unit, connection.unique_id, start=2, end=16)
                == []
            )


@pytest.mark.parametrize(
    ("units", "no_units", "silent_address"),
    [
        pytest.param({2: "ii_plain"}, False, 9, id="unknown-address"),
        pytest.param({2: "ii_plain", 3: "ii_f"}, True, 3, id="no-units"),
    ],
)
async def test_unpaired_addresses_time_out_like_the_gateway(
    socket_enabled: None, units: dict[int, str], no_units: bool, silent_address: int
) -> None:
    gateway = RtuTcpMockGateway(units, no_units=no_units)
    async with (
        _running_gateway(gateway) as port,
        _tcp_client(port) as (reader, writer),
    ):
        await _send(writer, _read_frame(silent_address, REGISTER_PRODUCT_ID, 2))
        await _assert_no_reply(reader)

        # The gateway itself still answers on the same connection.
        await _send(writer, _read_frame(1, REGISTER_GATEWAY_NUMBER_OF_NODES, 1))
        response = await asyncio.wait_for(reader.readexactly(7), 2)
        assert response[:5] == bytes((1, 3, 2, 0, 0 if no_units else len(units)))


async def test_close_returns_while_a_client_is_connected(socket_enabled: None) -> None:
    gateway = RtuTcpMockGateway({2: "ii_plain"})
    async with (
        _running_gateway(gateway) as port,
        _tcp_client(port) as (reader, writer),
    ):
        await _send(writer, _read_frame(1, REGISTER_GATEWAY_NUMBER_OF_NODES, 1))
        await asyncio.wait_for(reader.readexactly(7), 2)

        await asyncio.wait_for(gateway.close(), 2)

        assert await asyncio.wait_for(reader.read(), 2) == b""


# ---------------------------------------------------------------------------
#  Fault injection, warm-up, runtime commands, and control port
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("action", "expected"),
    [
        ("bad-crc", _AIRFLOW_REPLY[:-1] + bytes((_AIRFLOW_REPLY[-1] ^ 0xFF,))),
        ("short", _AIRFLOW_REPLY[:-2]),
        ("wrong-unit", rtu_frame(bytes((3,)) + _AIRFLOW_REPLY[1:-2])),
        ("wrong-function", rtu_frame(bytes((2, 4)) + _AIRFLOW_REPLY[2:-2])),
        ("wrong-length", rtu_frame(bytes((2, 3, 6)) + _AIRFLOW_REPLY[3:-2] + b"\0\0")),
        # Write-only faults leave a read reply alone.
        ("wrong-address", _AIRFLOW_REPLY),
        ("fragmented", _AIRFLOW_REPLY),
        ("illegal-address", rtu_frame(bytes((2, 0x83, 0x02)))),
        ("ack", rtu_frame(bytes((2, 0x83, 0x05)))),
        ("busy", rtu_frame(bytes((2, 0x83, 0x06)))),
        ("gateway-path", rtu_frame(bytes((2, 0x83, 0x0A)))),
        ("gateway-target", rtu_frame(bytes((2, 0x83, 0x0B)))),
    ],
)
async def test_scripted_faults_shape_only_the_next_reply(
    mock_link: _MockLink, action: str, expected: bytes
) -> None:
    gateway, reader, writer = mock_link
    assert gateway.execute(f"fault 2 {action}") == f"next 1 reply to 2: {action}"

    await _send(writer, _read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2))
    assert await asyncio.wait_for(reader.readexactly(len(expected)), 2) == expected

    await _send(writer, _read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2))
    assert await asyncio.wait_for(reader.readexactly(len(_AIRFLOW_REPLY)), 2) == _AIRFLOW_REPLY


async def test_scripted_faults_respect_unit_scope_and_repeat_count(socket_enabled: None) -> None:
    gateway = RtuTcpMockGateway({2: "ii_plain", 3: "ii_f"})
    assert gateway.execute("fault 2 ack 2") == "next 2 replies to 2: ack"

    async with (
        _running_gateway(gateway) as port,
        _tcp_client(port) as (reader, writer),
    ):
        # Unit 3 is unaffected by a fault queued for unit 2.
        await _send(writer, _read_frame(3, REGISTER_HUMIDITY_EXTRACT_AIR, 1))
        assert await asyncio.wait_for(reader.readexactly(7), 2) == rtu_frame(
            bytes((3, 3, 2, 0, 48))
        )

        # Unit 2 receives the scripted ack twice, then recovers.
        expected_ack = rtu_frame(bytes((2, 0x83, 0x05)))
        for _ in range(2):
            await _send(writer, _read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2))
            assert await asyncio.wait_for(reader.readexactly(5), 2) == expected_ack

        await _send(writer, _read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2))
        assert await asyncio.wait_for(reader.readexactly(len(_AIRFLOW_REPLY)), 2) == _AIRFLOW_REPLY


def test_take_late_fault_honors_unit_availability_scope_and_ordering() -> None:
    gateway = RtuTcpMockGateway({2: "ii_plain", 3: "ii_f"}, silent_units=[3])

    # Silent and unpaired units never consume a queued late fault.
    gateway.inject_fault("late", count=1)
    assert not gateway.take_late_fault(3)
    assert not gateway.take_late_fault(9)
    assert gateway.take_late_fault(2)
    assert not gateway.take_late_fault(2)

    # A leading non-late fault for the same address blocks a queued late fault behind it.
    gateway.inject_fault("ack", 2)
    gateway.inject_fault("late", 2)
    assert not gateway.take_late_fault(2)

    # A fault for another unit does not block unit 2, and count > 1 decrements cleanly.
    gateway.clear_faults()
    gateway.inject_fault("ack", 3)
    gateway.inject_fault("late", 2, count=2)
    assert gateway.take_late_fault(2)
    assert gateway.take_late_fault(2)
    assert not gateway.take_late_fault(2)


@pytest.mark.parametrize(
    ("action", "echo"),
    [
        ("wrong-address", request_echo(REGISTER_HUMIDITY_STARTING_POINT + 1, 50)),
        ("wrong-value", request_echo(REGISTER_HUMIDITY_STARTING_POINT, 51)),
        # Read-only faults leave a write echo alone.
        ("wrong-length", request_echo(REGISTER_HUMIDITY_STARTING_POINT, 50)),
    ],
)
async def test_write_echo_faults(mock_link: _MockLink, action: str, echo: bytes) -> None:
    gateway, reader, writer = mock_link
    gateway.inject_fault(action, 2)

    await _send(writer, _write_frame(2, REGISTER_HUMIDITY_STARTING_POINT, 50))

    assert await asyncio.wait_for(reader.readexactly(8), 2) == rtu_frame(bytes((2, 6)) + echo)
    assert gateway.model.peek(2, REGISTER_HUMIDITY_STARTING_POINT) == [50]


async def test_timeouts_lost_replies_and_late_replies(mock_link: _MockLink) -> None:
    gateway, reader, writer = mock_link
    write = _write_frame(2, REGISTER_HUMIDITY_STARTING_POINT, 50)

    # A lost request never reaches the unit.
    gateway.inject_fault("timeout", 2)
    await _send(writer, write)
    await _assert_no_reply(reader)
    assert gateway.model.peek(2, REGISTER_HUMIDITY_STARTING_POINT) == [55]

    # A lost reply leaves the write applied.
    gateway.inject_fault("lost-reply")
    await _send(writer, write)
    await _assert_no_reply(reader)
    assert gateway.model.peek(2, REGISTER_HUMIDITY_STARTING_POINT) == [50]

    gateway.inject_fault("late", 2)
    await _send(writer, _read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2))
    await _assert_no_reply(reader)
    await _send(writer, _read_frame(2, REGISTER_RF_LAST_SEEN_AGE, 1))
    reply = rtu_frame(bytes((2, 3, 2, 0, 0)))
    assert (
        await asyncio.wait_for(reader.readexactly(len(_AIRFLOW_REPLY) + len(reply)), 2)
        == _AIRFLOW_REPLY + reply
    )

    # Consecutive late faults flush and drain the previously held reply before holding the next.
    gateway.inject_fault("late", 2, count=2)
    await _send(writer, _read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2))
    await _assert_no_reply(reader)
    await _send(writer, _read_frame(2, REGISTER_RF_LAST_SEEN_AGE, 1))
    assert await asyncio.wait_for(reader.readexactly(len(_AIRFLOW_REPLY)), 2) == _AIRFLOW_REPLY
    await _assert_no_reply(reader)
    await _send(writer, _read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2))
    assert (
        await asyncio.wait_for(reader.readexactly(len(reply) + len(_AIRFLOW_REPLY)), 2)
        == reply + _AIRFLOW_REPLY
    )

    mock_writer = MagicMock(spec=asyncio.StreamWriter)
    mock_writer.drain = AsyncMock()
    held = await gateway._send_reply(mock_writer, reply, fault="late", late_reply=_AIRFLOW_REPLY)
    assert held == reply
    mock_writer.write.assert_called_once_with(_AIRFLOW_REPLY)
    mock_writer.drain.assert_awaited_once()


async def test_rates_and_unit_delays(mock_link: _MockLink) -> None:
    gateway, reader, writer = mock_link
    request = _read_frame(2, REGISTER_EXTRACT_AIR_FLOW, 2)

    gateway.execute("drop-rate 1")
    await _send(writer, request)
    await _assert_no_reply(reader)

    gateway.execute("drop-rate 0")
    gateway.execute("corrupt-rate 1")
    await _send(writer, request)
    reply = await asyncio.wait_for(reader.readexactly(len(_AIRFLOW_REPLY)), 2)
    assert reply[:-2] == _AIRFLOW_REPLY[:-2]
    assert rtu_frame(reply[:-2]) != reply

    gateway.execute("corrupt-rate 0")
    gateway.execute("delay 2 300")
    loop = asyncio.get_running_loop()
    started = loop.time()
    await _send(writer, request)
    assert await asyncio.wait_for(reader.readexactly(len(_AIRFLOW_REPLY)), 2) == _AIRFLOW_REPLY
    assert loop.time() - started >= 0.25

    gateway.execute("delay 2 0")
    assert gateway.unit_delays == {}


async def test_real_client_sees_warmup_refusals_and_locked_set_registers(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"}, warmup_seconds=60, refused=[(2, (41007, 41007))])
    async with _running_gateway(gateway) as port:
        connection = RtuTcpGatewayConnection("127.0.0.1", port)
        async with async_get_temporary_unit(hass, connection.modbus_params(), 2) as unit:
            with pytest.raises(AcknowledgeError):
                await unit.read_holding_registers(REGISTER_EXTRACT_AIR_TEMPERATURE, 6)
            # The merged air-quality block of a -F unit fails as a whole (HW-10).
            with pytest.raises(IllegalDataAddressError):
                await unit.read_holding_registers(REGISTER_HUMIDITY_EXTRACT_AIR, 6)
            with pytest.raises(AcknowledgeError):
                await unit.read_holding_registers(REGISTER_CURRENT_LEVEL, 1)

            gateway.execute("warmup 0")
            assert len(await unit.read_holding_registers(REGISTER_EXTRACT_AIR_TEMPERATURE, 6)) == 6


async def test_control_port_runs_runtime_commands(socket_enabled: None) -> None:
    gateway = RtuTcpMockGateway(parse_units(DEFAULT_UNITS))
    async with _running_gateway(gateway):
        port = await gateway.start_control()
        async with _tcp_client(port) as (reader, writer):
            await _send(writer, b"pair 4 ii_f\nget 1 43901 4\n")
            assert b"unit 4 paired" in await asyncio.wait_for(reader.readline(), 2)
            assert await asyncio.wait_for(reader.readline(), 2) == b"43901: [3, 2, 3, 4]\n"
            with pytest.raises(RuntimeError):
                await gateway.start_control()


def test_runtime_commands_change_the_simulation(tmp_path: Path) -> None:
    gateway = RtuTcpMockGateway(parse_units(DEFAULT_UNITS))
    dump = tmp_path / "map.json"

    for command, expected in (
        ("help", "pair ADDR PROFILE"),
        ("bogus", "error: unknown command 'bogus'"),
        ("pair 4 ii_f", "unit 4 paired as ii_f; the gateway lists [2, 3, 4]"),
        ("unpair 3", "the gateway lists [2, 4]"),
        ("silent 4 on", "unit 4 drops requests"),
        ("silent 4 maybe", "error: expected on or off"),
        ("set 2 41006 55", "address 2 register 41006 = 55"),
        ("set 2 x 1", "error: invalid number 'x'"),
        ("get 2 41006 2", "41006: [55, 720]"),
        ("get 2 41006 200", "error: the count must be between 1 and 125"),
        ("refuse 2 41007-41008", "address 2 refuses 41007-41008"),
        ("allow 2 41008", "address 2 allows 41008"),
        ("flag 2 FROST ON", "unit 2 frost on"),
        ("app 2 high", "unit 2 changed as from the app"),
        ("app 2", "error: usage: app ADDR"),
        ("reboot 5", "gateway restarted; warm-up 5 s"),
        ("reboot nan", "error: invalid warm-up 'nan'"),
        ("warmup 0", "warm-up 0 s"),
        ("warmup nope", "error: invalid warm-up 'nope'"),
        ("warmup inf", "error: invalid warm-up 'inf'"),
        ("clock -60", "gateway clock offset -60 s"),
        ("settle 1500", "settle 1500 ms"),
        ("settle nan", "error: invalid settle time 'nan'"),
        ("delay 2 300", "extra reply delay for address 2: 300 ms"),
        ("delay 50", "reply delay 50 ms"),
        ("delay x", "error: invalid delay 'x'"),
        ("delay nan", "error: invalid delay 'nan'"),
        ("delay 2 inf", "error: invalid delay 'inf'"),
        ("delay 9 10", "error: no unit 9 is configured"),
        ("drop-rate 2", "error: the drop rate must be between 0 and 1"),
        ("drop-rate nan", "error: invalid rate 'nan'"),
        ("corrupt-rate 0.5", "corrupt rate 0.5"),
        ("corrupt-rate inf", "error: invalid rate 'inf'"),
        ("fault * timeout 2", "next 2 replies to *: timeout"),
        ("fault 9 ack", "error: no unit 9 is configured"),
        ("fault 2 nope", "error: unknown fault 'nope'"),
        ("status", "units 2: 300 ms"),
        ("status", "scripted faults [* timeout x2]"),
        ("fault CLEAR", "scripted faults cleared"),
        (f"dump {dump}", "register map written"),
        (f"dump {tmp_path}", "error: cannot write"),
    ):
        output = gateway.execute(command)
        assert expected in output, (command, output)
    assert gateway.execute("") == gateway.execute("# comment") == ""

    model = gateway.model
    assert model.paired == [2, 4]
    assert model.silent == {4}
    assert model.refused(2) == {41007}
    assert model.peek(2, REGISTER_FROST_PROTECTION_ACTIVE) == [1]
    assert model.peek(2, REGISTER_MODE_STATUS, 3) == [MODE_MANUAL, 230, 230]
    assert model.clock_offset == -60
    assert model.settle_seconds == 1.5
    assert (gateway.response_delay, gateway.unit_delays) == (0.05, {2: 0.3})
    assert gateway.corrupt_rate == 0.5
    assert json.loads(dump.read_text(encoding="utf-8"))["units"]["4"]["profile"] == "ii_f"

    assert gateway.execute("delay 2 0") == "extra reply delay for address 2: 0 ms"
    assert gateway.unit_delays == {}


@pytest.mark.parametrize(
    "factory",
    [
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, response_delay=-1), id="response-delay"
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, response_delay=math.nan),
            id="nan-response-delay",
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, response_delay=math.inf),
            id="inf-response-delay",
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, response_delay=True),
            id="bool-response-delay",
        ),
        pytest.param(lambda: RtuTcpMockGateway({2: "ii_plain"}, drop_rate=2), id="drop-rate"),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, drop_rate=math.nan), id="nan-drop-rate"
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, drop_rate=True), id="bool-drop-rate"
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, corrupt_rate=-0.1), id="corrupt-rate"
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, corrupt_rate=math.inf),
            id="inf-corrupt-rate",
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, unit_delays={2: -1}),
            id="negative-unit-delay",
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, unit_delays={2: math.nan}),
            id="nan-unit-delay",
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, unit_delays={2: math.inf}),
            id="inf-unit-delay",
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, unit_delays={9: 1}),
            id="unknown-unit-delay",
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, settle_seconds=-1), id="settle-seconds"
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, settle_seconds=math.nan),
            id="nan-settle-seconds",
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, warmup_seconds=math.inf),
            id="inf-warmup-seconds",
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, silent_units=[9]), id="unknown-silent-unit"
        ),
        pytest.param(
            lambda: RtuTcpMockGateway({2: "ii_plain"}, refused=[(9, (41007, 41007))]),
            id="unknown-refused-unit",
        ),
    ],
)
def test_invalid_gateway_options_are_rejected(factory: Callable[[], RtuTcpMockGateway]) -> None:
    with pytest.raises(ValueError):
        factory()


def test_invalid_scripted_faults_are_rejected() -> None:
    gateway = RtuTcpMockGateway({2: "ii_plain"})

    with pytest.raises(ValueError):
        gateway.inject_fault("timeout", 2, count=0)
    with pytest.raises(ValueError):
        gateway.inject_fault("timeout", 2, count=True)
    with pytest.raises(ValueError):
        gateway.inject_fault("timeout", 9)
    with pytest.raises(ValueError):
        gateway.inject_fault("explode")


@pytest.mark.parametrize(
    "argv",
    [
        ["--port", "-1"],
        ["--port", "70000"],
        ["--drop-rate", "2"],
        ["--drop-rate", "nan"],
        ["--drop-rate", "inf"],
        ["--corrupt-rate", "-1"],
        ["--corrupt-rate", "nan"],
        ["--settle-ms", "-1"],
        ["--settle-ms", "nan"],
        ["--settle-ms", "inf"],
        ["--warmup-seconds", "-5"],
        ["--warmup-seconds", "nan"],
        ["--warmup-seconds", "inf"],
        ["--response-delay-ms", "-1"],
        ["--response-delay-ms", "nan"],
        ["--response-delay-ms", "inf"],
        ["--refuse", "2:x"],
        ["--refuse", "2"],
        ["--unit-delay", "2:-1"],
        ["--unit-delay", "2:nan"],
        ["--unit-delay", "2:inf"],
        ["--unit-delay", "x:1"],
        ["--unit-delay", "2:a"],
        ["--mbap-port", "-1"],
        ["--mbap-port", "70000"],
        ["--mbap-port", "0", "--mbap-response-timeout", "0"],
        ["--mbap-port", "0", "--mbap-response-timeout", "nan"],
        ["--mbap-port", "0", "--mbap-response-timeout", "inf"],
        ["--mbap-response-timeout", "1"],
        ["--mbap-bridge-exceptions"],
        ["--control-port", "-1"],
        ["--control-port", "70000"],
        ["--units", "2:nope"],
    ],
)
def test_parse_args_rejects_invalid_options(argv: list[str]) -> None:
    with pytest.raises(SystemExit):
        parse_args(argv)


# ---------------------------------------------------------------------------
#  CLI lifecycle, MBAP config flow, and end-to-end Home Assistant smoke tests
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("host", ["0.0.0.0", "::"])
async def test_cli_binds_both_listeners_to_the_requested_host(host: str) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"})
    args = parse_args(
        [
            "--host",
            host,
            "--port",
            "0",
            "--mbap-port",
            "0",
            "--mbap-response-timeout",
            "0.5",
            "--control-port",
            "0",
        ]
    )
    with (
        patch.object(gateway, "start", return_value=5020) as start,
        patch.object(gateway, "start_control", return_value=5021) as start_control,
        patch.object(gateway, "serve_forever"),
        patch.object(gateway, "close"),
        patch("tools.mock_gateway._read_stdin_commands"),
        patch("tools.mock_gateway.MbapRtuTcpMockBridge", autospec=True) as bridge,
    ):
        bridge.return_value.start.return_value = 1502
        await _serve(args, gateway)

        start.assert_awaited_once_with(host, 0)
        start_control.assert_awaited_once_with(host, 0)
        # The bridge itself maps a wildcard backend host to loopback.
        assert bridge.call_args.args == (host, 5020)
        assert bridge.call_args.kwargs["backend_timeout"] == 0.5
        bridge.return_value.start.assert_awaited_once_with(host, 0)


async def test_serve_defaults_and_stdin_command_reader(
    capsys: pytest.CaptureFixture[str],
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"}, no_units=True)
    args = parse_args(["--port", "0", "--no-units"])
    with (
        patch.object(gateway, "start", return_value=5020),
        patch.object(gateway, "serve_forever"),
        patch.object(gateway, "close") as close_gateway,
        patch("tools.mock_gateway._read_stdin_commands"),
    ):
        await _serve(args, gateway)
    close_gateway.assert_awaited_once()
    assert "Reported units: none" in capsys.readouterr().out

    _run_command(gateway, "# comment")
    assert capsys.readouterr().out == ""
    _run_command(gateway, "pair 4 ii_f")
    assert "unit 4 paired" in capsys.readouterr().out

    loop = asyncio.get_running_loop()
    with patch("tools.mock_gateway.sys.stdin", None):
        assert _read_stdin_commands(loop, gateway) is None

    with patch("tools.mock_gateway.sys.stdin", io.StringIO("pair 5 ii_plain\n")):
        thread = _read_stdin_commands(loop, gateway)
        assert thread is not None
        await asyncio.to_thread(thread.join, 2.0)
        assert not thread.is_alive()
        callbacks_drained = asyncio.Event()
        loop.call_soon(callbacks_drained.set)
        await asyncio.wait_for(callbacks_drained.wait(), 2.0)
    assert 5 in gateway.model.paired

    closed_loop = MagicMock(spec=asyncio.AbstractEventLoop)
    closed_loop.call_soon_threadsafe.side_effect = RuntimeError("Event loop is closed")
    with patch("tools.mock_gateway.sys.stdin", io.StringIO("status\n")):
        thread = _read_stdin_commands(closed_loop, gateway)
        assert thread is not None
        await asyncio.to_thread(thread.join, 2.0)
        assert not thread.is_alive()
    closed_loop.call_soon_threadsafe.assert_called_once()

    class _BrokenStream:
        def __iter__(self) -> _BrokenStream:
            return self

        def __next__(self) -> str:
            raise OSError("bad file descriptor")

    with patch("tools.mock_gateway.sys.stdin", _BrokenStream()):
        thread = _read_stdin_commands(loop, gateway)
        assert thread is not None
        await asyncio.to_thread(thread.join, 2.0)
        assert not thread.is_alive()


def test_main_handles_errors_and_keyboard_interrupt(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    with pytest.raises(SystemExit, match="Could not start mock gateway"):
        main(["--silent-unit", "9"])

    with pytest.raises(SystemExit, match="Could not write"):
        main(["--dump-register-map", str(tmp_path)])

    dump_file = tmp_path / "out.json"
    main(["--units", "2:ii_f", "--dump-register-map", str(dump_file)])
    assert "Register map written" in capsys.readouterr().out
    assert json.loads(dump_file.read_text(encoding="utf-8"))["format"] == 1

    def _raise_keyboard_interrupt(coro: Coroutine[object, None, object]) -> None:
        coro.close()
        raise KeyboardInterrupt

    with patch("tools.mock_gateway.asyncio.run", side_effect=_raise_keyboard_interrupt):
        main(["--port", "0"])
    assert "Mock Meltem gateway stopped." in capsys.readouterr().out

    def _raise_os_error(coro: Coroutine[object, None, object]) -> None:
        coro.close()
        raise OSError("address already in use")

    with (
        patch("tools.mock_gateway.asyncio.run", side_effect=_raise_os_error),
        pytest.raises(SystemExit, match="Could not start mock gateway: address already in use"),
    ):
        main(["--port", "0"])


async def test_cli_starts_mbap_bridge_for_the_existing_mock(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    process, _ = await _start_cli_gateway("--units", "2:ii_f", "--mbap-port", "0")
    try:
        async with asyncio.timeout(5):
            mbap_port = await _read_cli_port(process, _MBAP_READY)
        connection = ModbusTcpGatewayConnection("127.0.0.1", mbap_port)
        async with async_get_temporary_unit(hass, connection.modbus_params(), 1) as gateway_unit:
            assert await read_gateway_node_count(gateway_unit) == 1
    finally:
        await _stop_cli_gateway(process)


async def test_cli_applies_single_client_limit_to_mbap_bridge(
    socket_enabled: None,
) -> None:
    process, _ = await _start_cli_gateway(
        "--units", "2:ii_f", "--single-client", "--mbap-port", "0"
    )
    try:
        async with asyncio.timeout(5):
            mbap_port = await _read_cli_port(process, _MBAP_READY)
        async with _tcp_client(mbap_port) as (first_reader, first_writer):
            # Confirm the bridge accepted the first client before opening a second one.
            await _send(first_writer, _mbap_read_request(1, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
            assert await asyncio.wait_for(_read_mbap_response(first_reader), 2) == (
                1,
                _HUMIDITY_PDU,
            )

            async with _tcp_client(mbap_port) as (second_reader, _second_writer):
                assert await asyncio.wait_for(second_reader.read(), 2) == b""

            await _send(first_writer, _mbap_read_request(2, 2, REGISTER_HUMIDITY_EXTRACT_AIR))
            assert await asyncio.wait_for(_read_mbap_response(first_reader), 2) == (
                2,
                _HUMIDITY_PDU,
            )
    finally:
        await _stop_cli_gateway(process)


async def test_cli_passes_bridge_exceptions_to_the_mbap_bridge(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    process, _ = await _start_cli_gateway(
        "--units",
        "2:ii_f",
        "--silent-unit",
        "2",
        "--mbap-port",
        "0",
        "--mbap-bridge-exceptions",
    )
    try:
        async with asyncio.timeout(5):
            mbap_port = await _read_cli_port(process, _MBAP_READY)
        connection = ModbusTcpGatewayConnection("127.0.0.1", mbap_port)
        async with async_get_temporary_unit(hass, connection.modbus_params(), 2) as unit:
            # With its default 1 s response timeout, the bridge answers for the
            # silent unit before the 5 s network timeout.
            with pytest.raises(GatewayTargetError):
                await asyncio.wait_for(
                    unit.read_holding_registers(REGISTER_HUMIDITY_EXTRACT_AIR, 1), 4
                )
    finally:
        await _stop_cli_gateway(process)


async def test_mbap_config_flow_sets_up_real_integration_against_simulated_bridge(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    gateway = RtuTcpMockGateway({2: "ii_f"})
    async with _running_gateway(gateway) as rtu_port:
        bridge = MbapRtuTcpMockBridge("127.0.0.1", rtu_port)
        async with _running_mbap_bridge(bridge) as mbap_port:
            try:
                flow = await hass.config_entries.flow.async_init(
                    DOMAIN, context={"source": config_entries.SOURCE_USER}
                )
                flow = await hass.config_entries.flow.async_configure(
                    flow["flow_id"],
                    {
                        CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                        CONF_HOST: "127.0.0.1",
                        CONF_MODBUS_TCP_PORT: mbap_port,
                    },
                )
                assert flow.get("step_id") == "profiles"
                flow = await hass.config_entries.flow.async_configure(
                    flow["flow_id"], {"slave_2": "ii_f"}
                )
                entry = _created_entry(flow)
                await hass.async_block_till_done()

                assert entry.state is ConfigEntryState.LOADED
                assert entry.data == {
                    CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                    CONF_HOST: "127.0.0.1",
                    CONF_NETWORK_PORT: mbap_port,
                }
                registry = er.async_get(hass)
                fan_entity_id = registry.async_get_entity_id(
                    "fan",
                    DOMAIN,
                    room_entity_unique_id(entry.entry_id, "slave_2", "supply_level"),
                )
                temperature_entity_id = registry.async_get_entity_id(
                    "sensor",
                    DOMAIN,
                    room_entity_unique_id(entry.entry_id, "slave_2", "extract_air_temperature"),
                )
                assert fan_entity_id is not None
                assert temperature_entity_id is not None
                await _wait_for_entities(hass, (fan_entity_id, temperature_entity_id))
                await hass.services.async_call(
                    "fan",
                    "set_percentage",
                    {"entity_id": fan_entity_id, "percentage": 50},
                    blocking=True,
                )
                assert gateway.writes >= 3

                diagnostics = await async_get_config_entry_diagnostics(hass, entry)
                assert diagnostics["entry"]["data"][CONF_HOST] != "127.0.0.1"
                assert "127.0.0.1" not in json.dumps(diagnostics, cls=ExtendedJSONEncoder)
            finally:
                await _unload_meltem_entries(hass)


async def test_end_to_end_setup_entities_diagnostics_options_and_reconfigure(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    gateway_process, port = await _start_cli_gateway("--single-client")
    loop = asyncio.get_running_loop()
    getaddrinfo = loop.getaddrinfo
    try:
        flow = await hass.config_entries.flow.async_init(
            DOMAIN, context={"source": config_entries.SOURCE_USER}
        )
        flow = await hass.config_entries.flow.async_configure(
            flow["flow_id"],
            {
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "127.0.0.1",
                CONF_NETWORK_PORT: port,
            },
        )
        assert flow.get("step_id") == "profiles"
        placeholders = flow.get("description_placeholders")
        assert placeholders is not None
        assert placeholders["slave_2_details"].startswith(": M-WRG-II")
        flow = await hass.config_entries.flow.async_configure(
            flow["flow_id"], {"slave_2": "ii_fc_voc"}
        )
        entry = _created_entry(flow)
        await hass.async_block_till_done()
        assert entry.state is ConfigEntryState.LOADED
        device = dr.async_get(hass).async_get_device_by_identifier(
            (DOMAIN, "slave_2"), entry.entry_id
        )
        assert device is not None
        assert device.name == "Meltem M-WRG-II (R00A002)"
        assert (device.model, device.model_id, device.hw_version) == (
            "M-WRG-II (O/VOC-AUL)",
            "VMD-22RPS44",
            "116852",
        )

        registry = er.async_get(hass)
        entities = er.async_entries_for_config_entry(registry, entry.entry_id)
        assert {entity.domain for entity in entities} >= {
            "sensor",
            "binary_sensor",
            "fan",
            "number",
            "select",
            "switch",
        }

        fan_entity_id = registry.async_get_entity_id(
            "fan",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_2", "supply_level"),
        )
        extract_entity_id = registry.async_get_entity_id(
            "fan",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_2", "extract_level"),
        )
        number_entity_id = registry.async_get_entity_id(
            "number",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_2", "co2_starting_point"),
        )
        assert fan_entity_id is not None
        assert extract_entity_id is not None
        assert number_entity_id is not None
        await _wait_for_entities(hass, (fan_entity_id, extract_entity_id, number_entity_id))
        await hass.services.async_call(
            "fan",
            "set_percentage",
            {"entity_id": fan_entity_id, "percentage": 50},
            blocking=True,
        )
        await hass.services.async_call(
            "fan",
            "set_percentage",
            {"entity_id": extract_entity_id, "percentage": 50},
            blocking=True,
        )
        await hass.services.async_call(
            "number",
            "set_value",
            {"entity_id": number_entity_id, "value": 850},
            blocking=True,
        )

        diagnostics = await async_get_config_entry_diagnostics(hass, entry)
        assert diagnostics["entry"]["data"][CONF_HOST] != "127.0.0.1"
        diagnostic_json = json.dumps(diagnostics, cls=ExtendedJSONEncoder)
        assert "127.0.0.1" not in diagnostic_json
        assert "R00A002" not in diagnostic_json

        options = await hass.config_entries.options.async_init(entry.entry_id)
        options = await hass.config_entries.options.async_configure(
            options["flow_id"], {"next_step_id": "edit_request_rate"}
        )
        options = await hass.config_entries.options.async_configure(
            options["flow_id"], {CONF_MAX_REQUESTS_PER_SECOND: 5.0}
        )
        assert entry.options[CONF_MAX_REQUESTS_PER_SECOND] == 5.0

        async def resolve_localhost(
            host: bytes | str | None,
            target_port: bytes | str | int | None,
            *,
            family: int = 0,
            type: int = 0,
            proto: int = 0,
            flags: int = 0,
        ) -> object:
            return await getaddrinfo(
                "127.0.0.1" if host == "localhost" else host,
                target_port,
                family=family,
                type=type,
                proto=proto,
                flags=flags,
            )

        with (
            patch.object(loop, "getaddrinfo", side_effect=resolve_localhost),
            patch.object(hass.config_entries, "async_schedule_reload"),
        ):
            reconfigure = await hass.config_entries.flow.async_init(
                DOMAIN,
                context={
                    "source": config_entries.SOURCE_RECONFIGURE,
                    "entry_id": entry.entry_id,
                },
            )
            reconfigure = await hass.config_entries.flow.async_configure(
                reconfigure["flow_id"],
                {
                    CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                    CONF_HOST: "localhost",
                    CONF_NETWORK_PORT: port,
                },
            )
        assert reconfigure.get("type") is FlowResultType.ABORT
        assert reconfigure.get("reason") == "reconfigure_successful"
        assert entry.data[CONF_HOST] == "localhost"
    finally:
        await _unload_meltem_entries(hass)
        gateway_output = await _stop_cli_gateway(gateway_process)
    assert b"WRITE unit=2 41120 = 3" in gateway_output
    assert b"WRITE unit=2 41121 = 100" in gateway_output
    assert b"WRITE unit=2 41132 = 0" in gateway_output
    assert f"WRITE unit=2 {REGISTER_CO2_STARTING_POINT} = 850".encode() in gateway_output


async def test_add_unit_flow_reloads_from_the_live_cli_mock(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    gateway_process, port = await _start_cli_gateway("--single-client")
    connection = RtuTcpGatewayConnection("127.0.0.1", port)
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem Gateway M-WRG-GW",
        data=connection.as_data(),
        unique_id=connection.unique_id,
        subentries_data=[
            unit_subentry_data(
                {
                    "key": "slave_2",
                    "name": "Unit 1",
                    "slave": 2,
                    "profile": "ii_fc_voc",
                }
            )
        ],
        version=2,
        minor_version=1,
        source="user",
    )
    entry.add_to_hass(hass)
    try:
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        add_unit = await hass.config_entries.subentries.async_init(
            (entry.entry_id, SUBENTRY_TYPE_UNIT),
            context={"source": config_entries.SOURCE_USER},
        )
        assert add_unit.get("step_id") == "profile"
        unit_placeholders = add_unit.get("description_placeholders")
        assert unit_placeholders is not None
        assert unit_placeholders["slave"] == "3"
        add_unit = await hass.config_entries.subentries.async_configure(
            add_unit["flow_id"], {"profile": "ii_f"}
        )
        assert add_unit.get("type") is FlowResultType.CREATE_ENTRY
        await hass.async_block_till_done()
        assert entry.state is ConfigEntryState.LOADED
        assert len(entry.subentries) == 2
        assert er.async_get(hass).async_get_entity_id(
            "fan",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_3", "supply_level"),
        )
    finally:
        if entry.state is ConfigEntryState.LOADED:
            await hass.config_entries.async_unload(entry.entry_id)
        gateway_output = await _stop_cli_gateway(gateway_process)
    assert b"READ unit=3" in gateway_output


async def test_no_units_setup_error_can_retry_against_a_live_cli_mock(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    empty_gateway: asyncio.subprocess.Process | None = None
    working_gateway: asyncio.subprocess.Process | None = None
    try:
        empty_gateway, empty_port = await _start_cli_gateway("--no-units")
        flow = await hass.config_entries.flow.async_init(
            DOMAIN, context={"source": config_entries.SOURCE_USER}
        )
        flow = await hass.config_entries.flow.async_configure(
            flow["flow_id"],
            {
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "127.0.0.1",
                CONF_NETWORK_PORT: empty_port,
            },
        )
        assert flow.get("step_id") == "user"
        assert flow.get("errors") == {"base": "no_devices_found"}

        await _stop_cli_gateway(empty_gateway)
        empty_gateway = None
        working_gateway, working_port = await _start_cli_gateway()
        flow = await hass.config_entries.flow.async_configure(
            flow["flow_id"],
            {
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "127.0.0.1",
                CONF_NETWORK_PORT: working_port,
            },
        )
        assert flow.get("step_id") == "profiles"
        flow = await hass.config_entries.flow.async_configure(
            flow["flow_id"], {"slave_2": "ii_fc_voc", "slave_3": "ii_f"}
        )
        entry = _created_entry(flow)
        await hass.async_block_till_done()
        assert entry.state is ConfigEntryState.LOADED
    finally:
        await _unload_meltem_entries(hass)
        if empty_gateway is not None:
            await _stop_cli_gateway(empty_gateway)
        if working_gateway is not None:
            await _stop_cli_gateway(working_gateway)


def test_mock_gateway_cli_help() -> None:
    result = subprocess.run(
        [sys.executable, "-m", "tools.mock_gateway", "--help"],
        cwd=REPO_ROOT,
        capture_output=True,
        check=True,
        text=True,
    )
    assert "RTU-over-TCP mock" in result.stdout


async def test_cli_reads_runtime_commands_from_stdin(socket_enabled: None) -> None:
    process, port = await _start_cli_gateway("--units", "2:ii_plain")
    try:
        assert process.stdin is not None
        process.stdin.write(b"pair 4 ii_f\n")
        await process.stdin.drain()

        async with asyncio.timeout(15):
            await _read_cli_line(process, "unit 4 paired")
        async with _tcp_client(port) as (reader, writer):
            await _send(writer, _read_frame(1, REGISTER_GATEWAY_NUMBER_OF_NODES, 3))
            reply = await asyncio.wait_for(reader.readexactly(11), 2)
            assert reply[3:9] == bytes((0, 2, 0, 2, 0, 4))
    finally:
        await _stop_cli_gateway(process)


def test_cli_dumps_and_applies_register_maps(tmp_path: Path) -> None:
    dump = tmp_path / "map.json"
    result = subprocess.run(
        [
            sys.executable,
            "-m",
            "tools.mock_gateway",
            "--units",
            "2:ii_f",
            "--refuse",
            "2:41007",
            "--dump-register-map",
            str(dump),
        ],
        cwd=REPO_ROOT,
        capture_output=True,
        check=True,
        text=True,
    )
    assert "Register map written" in result.stdout
    assert json.loads(dump.read_text(encoding="utf-8"))["units"]["2"]["registers"]["41007"] is None

    gateway = build_gateway(
        parse_args(["--units", "3:ii_plain", "--register-map", str(dump), "--unit-delay", "2:250"])
    )
    assert gateway.model.units == {2: "ii_f", 3: "ii_plain"}
    assert gateway.model.refused(2) == {41007}
    assert gateway.unit_delays == {2: 0.25}

    missing = subprocess.run(
        [sys.executable, "-m", "tools.mock_gateway", "--register-map", str(tmp_path / "x.json")],
        cwd=REPO_ROOT,
        capture_output=True,
        check=False,
        text=True,
    )
    assert missing.returncode != 0
    assert "Could not start mock gateway: cannot read register map" in missing.stderr
