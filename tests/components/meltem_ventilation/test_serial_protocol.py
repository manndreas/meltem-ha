"""Exercise the real tmodbus RTU client against a local pseudo-terminal."""

from __future__ import annotations

import asyncio
import os
import sys
import time
from collections import deque
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager, suppress
from dataclasses import replace
from types import SimpleNamespace
from typing import Final, Literal

import pytest
from homeassistant.components.modbus.connection import async_get_connection_info
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from modbus_connection import (
    IllegalDataAddressError,
    ModbusConnection,
    ModbusDesyncError,
    ModbusProtocolError,
    ModbusTimeoutError,
)
from modbus_connection.tmodbus import TmodbusConnection
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    CONF_MAX_REQUESTS_PER_SECOND,
    CONF_PORT,
    DOMAIN,
    MODE_MANUAL,
    MODE_UNBALANCED,
    REGISTER_APPLY,
    REGISTER_CURRENT_LEVEL,
    REGISTER_DAYS_UNTIL_FILTER_CHANGE,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_EXTRACT_AIR_TARGET_LEVEL,
    REGISTER_GATEWAY_NODE_ADDRESS_1,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REGISTER_MODE,
    REGISTER_MODE_STATUS,
    REGISTER_PRESET_MODE,
    REGISTER_PRESET_VALUE,
    TRANSPORT_READ_RECOVERY_SECONDS,
)
from custom_components.meltem_ventilation.device.transport import RequestOutcome
from custom_components.meltem_ventilation.gateway_connection import SerialGatewayConnection
from custom_components.meltem_ventilation.identifiers import room_entity_unique_id
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    MeltemReadQuarantinedError,
)
from custom_components.meltem_ventilation.models import RefreshPlan, RoomConfig, RoomState
from custom_components.meltem_ventilation.units import unit_subentry_data
from tools._mock_model import MockGatewayModel
from tools.mock_gateway import request_echo as _request_echo
from tools.mock_gateway import rtu_frame as _frame

from .common import TEST_UNIT_1, allow_next_read, skip_startup

pytestmark = pytest.mark.skipif(sys.platform == "win32", reason="Pseudo-terminals require POSIX")

type _RtuRequest = tuple[int, int, int, int]
type _GatewayAction = Literal[
    "normal",
    "timeout",
    "exception",
    "gateway_path",
    "gateway_target",
    "lost_write_response",
    "bad_crc",
    "short",
    "wrong_unit",
    "wrong_function",
    "wrong_length",
    "wrong_write_address",
    "wrong_write_value",
    "fragmented",
    "delayed",
    "late",
]

_UNIT_2: Final = RoomConfig(key="unit_2", name="Unit 2", profile="ii_plain", slave=3)
_EXCEPTION_ACTIONS: Final[dict[_GatewayAction, int]] = {
    "exception": 0x02,
    "gateway_path": 0x0A,
    "gateway_target": 0x0B,
}


def _read_reply(unit_id: int, *values: int) -> bytes:
    """Build a CRC-framed FC03 response for one or more 16-bit registers."""

    payload = b"".join(value.to_bytes(2, "big") for value in values)
    return _frame(bytes((unit_id, 3, len(payload))) + payload)


def _exception_reply(unit_id: int, function: int, code: int) -> bytes:
    """Build a CRC-framed Modbus exception response."""

    return _frame(bytes((unit_id, function | 0x80, code)))


def _corrupt_frame(
    response: bytes,
    *,
    unit: int,
    address: int,
    value: int,
    action: _GatewayAction,
) -> bytes | None:
    """Apply a wire-level corruption fault to ``response``, or return ``None`` if not a frame fault."""

    if action == "bad_crc":
        return response[:-1] + bytes((response[-1] ^ 0xFF,))
    if action == "short":
        return response[:-2]
    if action == "wrong_unit":
        return _frame(bytes(((unit % 247) + 1,)) + response[1:-2])
    if action == "wrong_function":
        return _frame(response[:1] + bytes((4,)) + response[2:-2])
    if action == "wrong_length":
        return _frame(response[:2] + bytes((response[2] + 2,)) + response[3:-2] + b"\x00\x01")
    if action == "wrong_write_address":
        return _frame(response[:2] + _request_echo((address + 1) & 0xFFFF, value))
    if action == "wrong_write_value":
        return _frame(response[:2] + _request_echo(address, (value + 1) & 0xFFFF))
    return None


def _connection(device: str) -> ModbusConnection:
    # A PTY carries bytes but cannot model UART parity; the production 8E1
    # settings are asserted separately in test_gateway_connection.
    params = replace(SerialGatewayConnection(device).modbus_params(), parity="N")
    return TmodbusConnection(params)


def _open_pty() -> tuple[int, int, str]:
    """Open a POSIX PTY pair with a non-blocking master and return ``(master, slave, device)``."""

    if sys.platform == "win32":
        raise RuntimeError("Pseudo-terminals require POSIX")
    master, slave = os.openpty()
    try:
        os.set_blocking(master, False)
        device = os.ttyname(slave)
    except BaseException:
        try:
            os.close(master)
        finally:
            os.close(slave)
        raise
    return master, slave, device


class _RtuGateway:
    """In-process Modbus RTU responder attached to a POSIX pseudo-terminal."""

    def __init__(self) -> None:
        self.master, self.slave, self.device = _open_pty()
        self._closed = False
        try:
            self.loop = asyncio.get_running_loop()
            self.loop.add_reader(self.master, self._read)
        except BaseException:
            self._close_fds()
            raise
        self.buffer = bytearray()
        self.requests: list[_RtuRequest] = []
        self.actions: deque[_GatewayAction] = deque()
        self.write_actions: deque[_GatewayAction] = deque()
        self.late_response: bytes | None = None
        self.errors: list[str] = []
        self.pending: set[asyncio.TimerHandle] = set()
        self.registers: dict[int, dict[int, int]] = {
            1: {REGISTER_GATEWAY_NUMBER_OF_NODES: 1, REGISTER_GATEWAY_NODE_ADDRESS_1: 2},
            2: {
                REGISTER_MODE: 0,
                REGISTER_CURRENT_LEVEL: 0,
                REGISTER_EXTRACT_AIR_TARGET_LEVEL: 0,
                REGISTER_PRESET_MODE: 0,
                REGISTER_PRESET_VALUE: 0,
                REGISTER_APPLY: 0,
            },
            3: {
                REGISTER_MODE: 0,
                REGISTER_CURRENT_LEVEL: 0,
                REGISTER_EXTRACT_AIR_TARGET_LEVEL: 0,
                REGISTER_PRESET_MODE: 0,
                REGISTER_PRESET_VALUE: 0,
                REGISTER_APPLY: 0,
            },
        }

    def _close_fds(self) -> None:
        self._closed = True
        try:
            os.close(self.master)
        finally:
            os.close(self.slave)

    def _write(self, data: bytes) -> None:
        if self._closed:
            return
        view = memoryview(data)
        while view:
            written = os.write(self.master, view)
            if written <= 0:
                self.errors.append("Short write to PTY master")
                return
            view = view[written:]

    def _schedule_write(self, delay: float, data: bytes) -> None:
        def _send() -> None:
            self.pending.discard(handle)
            self._write(data)

        handle = self.loop.call_later(delay, _send)
        self.pending.add(handle)

    async def flush_late_response(self, *, repeat: int = 1) -> None:
        """Write a held late response onto the PTY and yield to the event loop."""

        assert self.late_response is not None
        payload = self.late_response * repeat
        self.late_response = None
        self._write(payload)
        await asyncio.sleep(0)

    def _build_response(
        self,
        request: bytes,
        *,
        unit: int,
        function: int,
        address: int,
        value: int,
        action: _GatewayAction,
    ) -> bytes | None:
        registers = self.registers.get(unit, {})
        if (exception_code := _EXCEPTION_ACTIONS.get(action)) is not None:
            return _exception_reply(unit, function, exception_code)
        if function == 3:
            addresses = range(address, address + value)
            if not all(register in registers for register in addresses):
                return _exception_reply(unit, function, 0x02)
            return _read_reply(unit, *(registers[register] for register in addresses))
        if function == 6:
            if address not in registers:
                return _exception_reply(unit, function, 0x02)
            registers[address] = value
            if action == "lost_write_response":
                return None
            return request
        self.errors.append(f"Unexpected function: {function}")
        return None

    def _dispatch_action(
        self,
        response: bytes,
        *,
        unit: int,
        address: int,
        value: int,
        action: _GatewayAction,
    ) -> None:
        if (
            corrupted := _corrupt_frame(
                response, unit=unit, address=address, value=value, action=action
            )
        ) is not None:
            self._write(corrupted)
            return
        if action == "fragmented":
            self._write(response[:3])
            self._schedule_write(0.02, response[3:])
            return
        if action == "delayed":
            self._schedule_write(0.05, response)
            return
        if action == "late":
            if self.late_response is not None:
                self.errors.append("Overwrote an unconsumed late response")
            self.late_response = response
            return
        if action == "normal" or action in _EXCEPTION_ACTIONS:
            self._write(response)
            return
        self.errors.append(f"Unexpected action: {action}")

    def _read(self) -> None:
        if self._closed:
            return
        try:
            data = os.read(self.master, 4096)
        except BlockingIOError:
            return
        if not data:
            return
        self.buffer.extend(data)
        while len(self.buffer) >= 8:
            request = bytes(self.buffer[:8])
            del self.buffer[:8]
            if _frame(request[:-2]) != request:
                self.errors.append(f"Invalid request CRC: {request.hex()}")
                continue
            unit, function = request[:2]
            address = int.from_bytes(request[2:4], "big")
            value = int.from_bytes(request[4:6], "big")
            self.requests.append((unit, function, address, value))
            if function == 6 and self.write_actions:
                action: _GatewayAction = self.write_actions.popleft()
            else:
                action = self.actions.popleft() if self.actions else "normal"
            if action == "timeout":
                continue
            response = self._build_response(
                request,
                unit=unit,
                function=function,
                address=address,
                value=value,
                action=action,
            )
            if response is not None:
                self._dispatch_action(
                    response, unit=unit, address=address, value=value, action=action
                )

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        for handle in tuple(self.pending):
            handle.cancel()
        self.pending.clear()
        with suppress(RuntimeError):
            self.loop.remove_reader(self.master)
        self._close_fds()


@pytest.fixture
async def serial_gateway() -> AsyncIterator[_RtuGateway]:
    gateway = _RtuGateway()
    try:
        yield gateway
    finally:
        gateway.close()
    assert not gateway.errors
    assert not gateway.buffer
    assert gateway.late_response is None


@asynccontextmanager
async def _serial_client(
    gateway: _RtuGateway,
    *,
    on_request: Callable[[RequestOutcome], None] | None = None,
) -> AsyncIterator[tuple[MeltemModbusClient, ModbusConnection]]:
    """Open a real ``tmodbus`` RTU client against ``gateway`` and close it on exit."""

    connection = _connection(gateway.device)
    client = MeltemModbusClient(
        connection.for_unit,
        port=gateway.device,
        on_request=on_request,
    )
    try:
        yield client, connection
    finally:
        try:
            client.shutdown()
        finally:
            await connection.close()


def _supply_fan_entity_id(hass: HomeAssistant, entry: MockConfigEntry) -> str:
    entity_id = er.async_get(hass).async_get_entity_id(
        Platform.FAN,
        DOMAIN,
        room_entity_unique_id(entry.entry_id, TEST_UNIT_1.key, "supply_level"),
    )
    assert entity_id is not None
    return entity_id


def _assert_contiguous_writes(
    requests: list[_RtuRequest], expected_writes: list[_RtuRequest]
) -> None:
    writes = [request for request in requests if request[1] == 6]
    assert writes == expected_writes
    first_write = requests.index(writes[0])
    assert requests[first_write : first_write + len(writes)] == writes


async def test_real_serial_client_reads_writes_and_reconnects(serial_gateway: _RtuGateway) -> None:
    serial_gateway.actions.append("delayed")
    async with _serial_client(serial_gateway) as (client, connection):
        unit = connection.for_unit(2)
        await client.async_validate_gateway()
        assert unit.connected
        await client.write_level(TEST_UNIT_1, 50)
        assert await unit.read_holding_registers(REGISTER_CURRENT_LEVEL, 1) == [100]
        await connection.disconnect()
        assert not unit.connected
        await client.async_validate_gateway()
        assert unit.connected

    assert serial_gateway.requests == [
        (1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1),
        (2, 6, REGISTER_MODE, MODE_MANUAL),
        (2, 6, REGISTER_CURRENT_LEVEL, 100),
        (2, 6, REGISTER_APPLY, 0),
        (2, 3, REGISTER_CURRENT_LEVEL, 1),
        (1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1),
    ]


@pytest.mark.parametrize(
    ("fault", "expected_cause"),
    [
        ("timeout", ModbusTimeoutError),
        ("bad_crc", ModbusProtocolError),
        ("short", ModbusTimeoutError),
        ("wrong_unit", ModbusTimeoutError),
        ("wrong_function", ModbusDesyncError),
        ("wrong_length", ModbusProtocolError),
    ],
)
async def test_real_serial_client_quarantines_malformed_or_unanswered_read_without_retry(
    serial_gateway: _RtuGateway,
    fault: _GatewayAction,
    expected_cause: type[Exception],
) -> None:
    serial_gateway.actions.extend((fault, "normal"))
    async with _serial_client(serial_gateway) as (client, _connection):
        with pytest.raises(MeltemModbusError) as err:
            await client.async_validate_gateway()
        assert not isinstance(err.value, MeltemConnectionError)
        assert isinstance(err.value.__cause__, expected_cause)
        assert client.read_quarantined(1)
        assert serial_gateway.requests == [(1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1)]

        with pytest.raises(MeltemReadQuarantinedError):
            await client.async_validate_gateway()
        assert serial_gateway.requests == [(1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1)]

        # Quarantining unit 1 does not block reads for another unit on the same serial link.
        assert await client.read_balanced_target_readback(TEST_UNIT_1) == 0

    assert serial_gateway.requests == [
        (1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1),
        (2, 3, REGISTER_CURRENT_LEVEL, 1),
    ]


async def test_real_serial_client_does_not_retry_a_delayed_read(
    serial_gateway: _RtuGateway,
) -> None:
    outcomes: list[RequestOutcome] = []
    serial_gateway.actions.append("late")
    async with _serial_client(serial_gateway, on_request=outcomes.append) as (client, _connection):
        with pytest.raises(MeltemModbusError) as err:
            await client.async_validate_gateway()
        assert not isinstance(err.value, MeltemConnectionError)
        assert isinstance(err.value.__cause__, ModbusTimeoutError)
        assert client.read_quarantined(1)
        await serial_gateway.flush_late_response()
        with pytest.raises(MeltemReadQuarantinedError):
            await client.async_validate_gateway()

    assert outcomes == ["no_answer"]
    assert serial_gateway.requests == [(1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1)]


async def test_real_serial_client_retries_a_write_applied_before_its_reply_was_lost(
    serial_gateway: _RtuGateway,
) -> None:
    serial_gateway.actions.extend(("normal", "normal", "lost_write_response", "normal"))
    async with _serial_client(serial_gateway) as (client, _connection):
        await client.write_level(TEST_UNIT_1, 50)
        assert not client.read_quarantined(2)

    assert serial_gateway.requests == [
        (2, 6, REGISTER_MODE, MODE_MANUAL),
        (2, 6, REGISTER_CURRENT_LEVEL, 100),
        (2, 6, REGISTER_APPLY, 0),
        (2, 6, REGISTER_APPLY, 0),
    ]
    assert serial_gateway.registers[2][REGISTER_MODE] == MODE_MANUAL
    assert serial_gateway.registers[2][REGISTER_CURRENT_LEVEL] == 100
    assert serial_gateway.registers[2][REGISTER_APPLY] == 0


@pytest.mark.parametrize("response", ["wrong_write_address", "wrong_write_value"])
@pytest.mark.parametrize("bad_replies", [1, 2])
async def test_real_serial_client_rejects_write_echo_mismatches(
    serial_gateway: _RtuGateway, response: _GatewayAction, bad_replies: int
) -> None:
    serial_gateway.actions.extend(("normal", response, response if bad_replies == 2 else "normal"))
    async with _serial_client(serial_gateway) as (client, _connection):
        if bad_replies == 1:
            await client.write_level(TEST_UNIT_1, 50)
        else:
            with pytest.raises(MeltemModbusError) as err:
                await client.write_level(TEST_UNIT_1, 50)
            assert not isinstance(err.value, MeltemConnectionError)
            assert isinstance(err.value.__cause__, ModbusProtocolError)
        assert serial_gateway.requests == [
            (2, 6, REGISTER_MODE, MODE_MANUAL),
            (2, 6, REGISTER_CURRENT_LEVEL, 100),
            (2, 6, REGISTER_CURRENT_LEVEL, 100),
            *([(2, 6, REGISTER_APPLY, 0)] if bad_replies == 1 else []),
        ]
        await client.write_level(TEST_UNIT_1, 40)
        assert serial_gateway.requests[-3:] == [
            (2, 6, REGISTER_MODE, MODE_MANUAL),
            (2, 6, REGISTER_CURRENT_LEVEL, 80),
            (2, 6, REGISTER_APPLY, 0),
        ]

    assert serial_gateway.registers[2][REGISTER_CURRENT_LEVEL] == 80


@pytest.mark.parametrize("gateway_exception", ["gateway_path", "gateway_target"])
async def test_real_serial_client_exception_handling_and_gateway_target_retry(
    serial_gateway: _RtuGateway, gateway_exception: _GatewayAction
) -> None:
    serial_gateway.actions.extend(("exception", gateway_exception, "normal"))
    async with _serial_client(serial_gateway) as (client, _connection):
        with pytest.raises(MeltemModbusError) as err:
            await client.async_validate_gateway()
        assert not isinstance(err.value, MeltemConnectionError)
        assert isinstance(err.value.__cause__, IllegalDataAddressError)
        assert not client.read_quarantined(1)
        assert serial_gateway.requests == [(1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1)]

        # Gateway path/target exceptions are retried once on the same serial link.
        assert await client.async_read_gateway_node_count() == 1

    assert serial_gateway.requests == [(1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1)] * 3


async def test_real_serial_client_reads_isolated_units_and_rejects_unknown_registers(
    serial_gateway: _RtuGateway,
) -> None:
    serial_gateway.registers[2][REGISTER_CURRENT_LEVEL] = 60
    serial_gateway.registers[3][REGISTER_CURRENT_LEVEL] = 90
    async with _serial_client(serial_gateway) as (client, connection):
        assert await client.read_balanced_target_readback(TEST_UNIT_1) == 30
        assert await client.read_balanced_target_readback(_UNIT_2) == 45
        await client.write_level(TEST_UNIT_1, 50)
        assert await client.read_balanced_target_readback(TEST_UNIT_1) == 50
        assert await client.read_balanced_target_readback(_UNIT_2) == 45
        with pytest.raises(IllegalDataAddressError):
            await connection.for_unit(2).read_holding_registers(49999, 1)

    assert serial_gateway.requests == [
        (2, 3, REGISTER_CURRENT_LEVEL, 1),
        (3, 3, REGISTER_CURRENT_LEVEL, 1),
        (2, 6, REGISTER_MODE, MODE_MANUAL),
        (2, 6, REGISTER_CURRENT_LEVEL, 100),
        (2, 6, REGISTER_APPLY, 0),
        (2, 3, REGISTER_CURRENT_LEVEL, 1),
        (3, 3, REGISTER_CURRENT_LEVEL, 1),
        (2, 3, 49999, 1),
    ]


async def test_real_serial_client_accepts_a_fragmented_response(
    serial_gateway: _RtuGateway,
) -> None:
    serial_gateway.actions.append("fragmented")
    async with _serial_client(serial_gateway) as (client, _connection):
        assert await client.async_read_gateway_node_count() == 1

    assert serial_gateway.requests == [(1, 3, REGISTER_GATEWAY_NUMBER_OF_NODES, 1)]


async def test_late_reply_from_another_unit_cannot_be_used_as_the_next_units_value(
    serial_gateway: _RtuGateway,
) -> None:
    serial_gateway.registers[2][REGISTER_CURRENT_LEVEL] = 60
    serial_gateway.registers[3][REGISTER_CURRENT_LEVEL] = 90
    serial_gateway.actions.extend(("late", "normal"))
    async with _serial_client(serial_gateway) as (client, _connection):
        with pytest.raises(MeltemModbusError):
            await client.read_balanced_target_readback(TEST_UNIT_1)
        assert client.read_quarantined(2)
        await serial_gateway.flush_late_response()
        assert await client.read_balanced_target_readback(_UNIT_2) == 45
        assert not client.read_quarantined(3)

    assert serial_gateway.requests == [
        (2, 3, REGISTER_CURRENT_LEVEL, 1),
        (3, 3, REGISTER_CURRENT_LEVEL, 1),
    ]


@pytest.mark.parametrize("reply_count", [1, 2])
async def test_late_replies_cannot_be_used_for_a_quarantined_unit(
    serial_gateway: _RtuGateway, reply_count: int
) -> None:
    serial_gateway.registers[2][REGISTER_CURRENT_LEVEL] = 60
    serial_gateway.registers[2][REGISTER_DAYS_UNTIL_FILTER_CHANGE] = 90
    serial_gateway.registers[3][REGISTER_CURRENT_LEVEL] = 100
    serial_gateway.actions.append("late")
    async with _serial_client(serial_gateway) as (client, _connection):
        with pytest.raises(MeltemModbusError):
            await client.read_balanced_target_readback(TEST_UNIT_1)
        await serial_gateway.flush_late_response(repeat=reply_count)
        reads_before = list(serial_gateway.requests)
        state, outcome = await client.read_room(
            TEST_UNIT_1,
            RoomState(days_until_filter_change=25),
            RefreshPlan.only(refresh_filter=True),
        )
        assert serial_gateway.requests == reads_before
        assert await client.read_balanced_target_readback(_UNIT_2) == 50
        assert serial_gateway.requests == [*reads_before, (3, 3, REGISTER_CURRENT_LEVEL, 1)]

    assert state.days_until_filter_change == 25
    assert not outcome.attempted_groups
    assert not outcome.recorded_groups
    assert state.read_health_for("filter").last_successful_read is None


@pytest.mark.parametrize("reply_count", [1, 2])
async def test_late_replies_arriving_in_the_recovery_pause_are_discarded_afterwards(
    serial_gateway: _RtuGateway, monkeypatch: pytest.MonkeyPatch, reply_count: int
) -> None:
    clock = SimpleNamespace(now=time.monotonic())
    monkeypatch.setattr(
        "custom_components.meltem_ventilation.device.transport.time",
        SimpleNamespace(monotonic=lambda: clock.now),
    )
    serial_gateway.registers[2][REGISTER_CURRENT_LEVEL] = 60
    serial_gateway.registers[2][REGISTER_DAYS_UNTIL_FILTER_CHANGE] = 90
    room = replace(TEST_UNIT_1, supported_entity_keys=frozenset({"days_until_filter_change"}))
    serial_gateway.actions.append("late")
    filter_days = RefreshPlan.only(refresh_filter=True)
    async with _serial_client(serial_gateway) as (client, _connection):
        with pytest.raises(MeltemModbusError):
            await client.read_balanced_target_readback(room)
        assert client.read_quarantined(2)
        # Inside the pause the unit is not asked again, so no request is open
        # that the late replies could be taken for.
        paused = await client.read_room_state(
            room, RoomState(days_until_filter_change=25), filter_days
        )
        assert paused.days_until_filter_change == 25
        assert serial_gateway.requests == [(2, 3, REGISTER_CURRENT_LEVEL, 1)]

        await serial_gateway.flush_late_response(repeat=reply_count)
        clock.now += TRANSPORT_READ_RECOVERY_SECONDS
        # The replies that arrived meanwhile are dropped before the next request.
        state = await client.read_room_state(
            room, RoomState(days_until_filter_change=25), filter_days
        )
        assert state.days_until_filter_change == 90
        assert state.read_health_for("filter").last_error is None
        assert not client.read_quarantined(2)
        assert serial_gateway.requests == [
            (2, 3, REGISTER_CURRENT_LEVEL, 1),
            (2, 3, REGISTER_DAYS_UNTIL_FILTER_CHANGE, 1),
        ]


@pytest.fixture
async def serial_hass_entry(
    hass: HomeAssistant, serial_gateway: _RtuGateway
) -> AsyncIterator[MockConfigEntry]:
    # Seed a full ii_plain register image so background startup polls (status,
    # filter, temps, gateway telemetry) never trigger spurious Modbus exception
    # 0x02 failures and mark the room unavailable under heavy parallel load.
    seeded = MockGatewayModel({2: "ii_plain"}).registers
    serial_gateway.registers[1].update(seeded[1])
    registers = serial_gateway.registers[2]
    registers.update(seeded[2])
    registers.update(
        {
            REGISTER_EXTRACT_AIR_FLOW: 30,
            REGISTER_EXTRACT_AIR_FLOW + 1: 30,
            REGISTER_MODE_STATUS: MODE_MANUAL,
            REGISTER_MODE_STATUS + 1: 60,
            REGISTER_MODE_STATUS + 2: 0,
        }
    )
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        data={CONF_PORT: serial_gateway.device},
        options={CONF_MAX_REQUESTS_PER_SECOND: 1000.0},
        subentries_data=[
            unit_subentry_data(
                {"key": "unit_1", "name": "Unit 1", "profile": "ii_plain", "slave": 2}
            )
        ],
        version=2,
        minor_version=2,
        source="user",
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    try:
        await hass.async_block_till_done(wait_background_tasks=True)
        yield entry
    finally:
        assert await hass.config_entries.async_unload(entry.entry_id)
        assert not async_get_connection_info(hass)


async def test_home_assistant_fan_service_reaches_the_real_serial_client(
    hass: HomeAssistant, serial_gateway: _RtuGateway, serial_hass_entry: MockConfigEntry
) -> None:
    supply_id = _supply_fan_entity_id(hass, serial_hass_entry)
    initial = hass.states.get(supply_id)
    assert initial is not None
    assert initial.attributes["percentage"] == 30

    before_write = len(serial_gateway.requests)
    await hass.services.async_call(
        "fan",
        "set_percentage",
        {"entity_id": supply_id, "percentage": 60},
        blocking=True,
    )
    state = hass.states.get(supply_id)
    assert state is not None
    assert state.attributes["percentage"] == 60
    assert state.attributes["level_source"] == "pending"
    _assert_contiguous_writes(
        serial_gateway.requests[before_write:],
        [
            # The first mode write after startup zeroes unknown intensive registers.
            (2, 6, REGISTER_PRESET_MODE, 0),
            (2, 6, REGISTER_PRESET_VALUE, 0),
            (2, 6, REGISTER_MODE, MODE_UNBALANCED),
            (2, 6, REGISTER_CURRENT_LEVEL, 120),
            (2, 6, REGISTER_EXTRACT_AIR_TARGET_LEVEL, 60),
            (2, 6, REGISTER_APPLY, 0),
        ],
    )

    registers = serial_gateway.registers[2]
    registers.update(
        {
            REGISTER_EXTRACT_AIR_FLOW: 30,
            REGISTER_EXTRACT_AIR_FLOW + 1: 60,
            REGISTER_MODE_STATUS: MODE_UNBALANCED,
            REGISTER_MODE_STATUS + 1: 120,
            REGISTER_MODE_STATUS + 2: 60,
        }
    )
    coordinator = serial_hass_entry.runtime_data.coordinator
    skip_startup(coordinator)
    for job in coordinator.poll_jobs:
        job.next_due = 0.0 if job.key == "flow" else float("inf")
    allow_next_read(coordinator)
    await coordinator.async_refresh()
    await hass.async_block_till_done()
    state = hass.states.get(supply_id)
    assert state is not None
    assert state.attributes["percentage"] == 60
    assert state.attributes["level_source"] == "target"


async def test_home_assistant_fan_service_reports_and_recovers_from_rtu_write_rejection(
    hass: HomeAssistant, serial_gateway: _RtuGateway, serial_hass_entry: MockConfigEntry
) -> None:
    supply_id = _supply_fan_entity_id(hass, serial_hass_entry)
    serial_gateway.write_actions.extend(("normal", "exception"))
    before_write = len(serial_gateway.requests)
    with pytest.raises(HomeAssistantError):
        await hass.services.async_call(
            "fan",
            "set_percentage",
            {"entity_id": supply_id, "percentage": 60},
            blocking=True,
        )
    _assert_contiguous_writes(
        serial_gateway.requests[before_write:],
        [
            # The first mode write after startup zeroes unknown intensive registers.
            (2, 6, REGISTER_PRESET_MODE, 0),
            (2, 6, REGISTER_PRESET_VALUE, 0),
        ],
    )
    state = hass.states.get(supply_id)
    assert state is not None
    assert state.attributes["percentage"] == 30

    before_retry = len(serial_gateway.requests)
    await hass.services.async_call(
        "fan",
        "set_percentage",
        {"entity_id": supply_id, "percentage": 60},
        blocking=True,
    )
    _assert_contiguous_writes(
        serial_gateway.requests[before_retry:],
        [
            # The rejected write did not clear them, so the retry zeroes them again.
            (2, 6, REGISTER_PRESET_MODE, 0),
            (2, 6, REGISTER_PRESET_VALUE, 0),
            (2, 6, REGISTER_MODE, MODE_UNBALANCED),
            (2, 6, REGISTER_CURRENT_LEVEL, 120),
            (2, 6, REGISTER_EXTRACT_AIR_TARGET_LEVEL, 60),
            (2, 6, REGISTER_APPLY, 0),
        ],
    )
    state = hass.states.get(supply_id)
    assert state is not None
    assert state.attributes["percentage"] == 60
    assert state.attributes["level_source"] == "pending"
    assert serial_gateway.registers[2][REGISTER_MODE] == MODE_UNBALANCED
    assert serial_gateway.registers[2][REGISTER_CURRENT_LEVEL] == 120
    assert serial_gateway.registers[2][REGISTER_EXTRACT_AIR_TARGET_LEVEL] == 60
    assert serial_gateway.registers[2][REGISTER_APPLY] == 0
