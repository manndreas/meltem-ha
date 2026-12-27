"""Tests for the gateway and developer tools that do not need a live gateway."""

from __future__ import annotations

import asyncio
import csv
import json
import pickle
import subprocess
import sys
from argparse import ArgumentTypeError, Namespace
from collections import Counter
from collections.abc import AsyncIterator, Callable, Iterator
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import cast
from unittest.mock import AsyncMock, patch

import pytest
from modbus_connection import (
    IllegalDataAddressError,
    IllegalDataValueError,
    ModbusConnectionError,
    ModbusTimeoutError,
)
from modbus_connection.mock import MockModbusConnection, WriteEvent
from modbus_connection.tmodbus import ModbusConnection, TmodbusUnit

from custom_components.meltem_ventilation.const import (
    DEFAULT_GATEWAY_DEVICE_ID,
    DEFAULT_MAX_REQUESTS_PER_SECOND,
    DEFAULT_MODBUS_TCP_PORT,
    DEFAULT_NETWORK_PORT,
    DEFAULT_PORT,
    FIXED_TIMEOUT,
    NETWORK_TIMEOUT,
    REGISTER_APPLY,
    REGISTER_CURRENT_LEVEL,
    REGISTER_GATEWAY_NODE_ADDRESS_1,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REGISTER_MODE,
    REGISTER_MODE_STATUS,
    REQUEST_GAP_SECONDS,
)
from custom_components.meltem_ventilation.gateway_connection import (
    ModbusTcpGatewayConnection,
    RtuTcpGatewayConnection,
    SerialGatewayConnection,
)
from custom_components.meltem_ventilation.modbus_helpers import (
    supported_entity_keys_for_profile,
)
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    ReadJobOutcome,
    RoomConfig,
    RoomRead,
    RoomState,
)
from tools import (
    _integration,
    _link,
    benchmark_gateway,
    capture_screenshots,
    capture_setting_family,
    check_changed,
    count_requests,
    generate_ws_types,
    raw_requests,
    scan_register_windows,
    ship_pr,
    sync_translations,
    watch_register_changes,
    write_registers,
)
from tools import benchmark_integration_like as bil

_REPO_ROOT = Path(__file__).resolve().parents[3]
_MANUAL_80_SEQUENCE = ((REGISTER_MODE, 3), (REGISTER_CURRENT_LEVEL, 80), (REGISTER_APPLY, 0))
_TMODBUS_NON_IO_ATTRS = frozenset(
    {
        "connected",
        "disconnect",
        "on_connection_lost",
        "require_connect_delay",
        "require_timeout",
        "set_message_spacing",
    }
)


def _benchmark_connection(link: MockModbusConnection) -> ModbusConnection:
    return cast(ModbusConnection, link)


def _raise(error: BaseException) -> None:
    raise error


def _fake_open_link(
    link: MockModbusConnection,
    *,
    opened_ports: list[str] | None = None,
) -> Callable[..., AbstractAsyncContextManager[MockModbusConnection]]:
    @asynccontextmanager
    async def _open(port: str, **_kwargs: object) -> AsyncIterator[MockModbusConnection]:
        if opened_ports is not None:
            opened_ports.append(port)
        yield link

    return _open


def test_link_settings_match_the_integration() -> None:
    """The tools keep their own copy, so it must not drift from the integration."""

    serial = SerialGatewayConnection("/dev/ttyX").modbus_params()
    assert _link.serial_params("/dev/ttyX") == serial
    assert _link.serial_params(" /dev/ttyX\n") == serial
    assert _link.link_params("/dev/ttyX") == (serial, FIXED_TIMEOUT)
    assert _link.link_params(" /dev/ttyX ") == (serial, FIXED_TIMEOUT)
    assert _link.link_params("socket://192.168.1.50") == (
        RtuTcpGatewayConnection("192.168.1.50", DEFAULT_NETWORK_PORT).modbus_params(),
        NETWORK_TIMEOUT,
    )
    assert _link.link_params("rtu-over-tcp://[fd00::1]:55020") == (
        RtuTcpGatewayConnection("fd00::1", 55020).modbus_params(),
        NETWORK_TIMEOUT,
    )
    assert _link.link_params("rtu-over-tcp://2001:0DB8::0001") == (
        RtuTcpGatewayConnection("2001:0DB8::0001", DEFAULT_NETWORK_PORT).modbus_params(),
        NETWORK_TIMEOUT,
    )
    assert _link.link_params("rtu-over-tcp://[FE80::1%en0]:55020") == (
        RtuTcpGatewayConnection("FE80::1%en0", 55020).modbus_params(),
        NETWORK_TIMEOUT,
    )
    assert _link.link_params("socket://büro.local") == (
        RtuTcpGatewayConnection("büro.local", DEFAULT_NETWORK_PORT).modbus_params(),
        NETWORK_TIMEOUT,
    )
    assert _link.link_params("tcp://192.168.1.50") == (
        ModbusTcpGatewayConnection("192.168.1.50", DEFAULT_MODBUS_TCP_PORT).modbus_params(),
        NETWORK_TIMEOUT,
    )
    assert _link.link_params("modbus-tcp://192.168.1.50:1502") == (
        ModbusTcpGatewayConnection("192.168.1.50", 1502).modbus_params(),
        NETWORK_TIMEOUT,
    )
    assert _link.link_params(" TCP://Example.Local:1502 ") == (
        ModbusTcpGatewayConnection("Example.Local", 1502).modbus_params(),
        NETWORK_TIMEOUT,
    )
    assert _link.link_params("tcp://2001:0DB8::0001") == (
        ModbusTcpGatewayConnection("2001:0DB8::0001", DEFAULT_MODBUS_TCP_PORT).modbus_params(),
        NETWORK_TIMEOUT,
    )
    assert _link.TIMEOUT == FIXED_TIMEOUT
    assert _link.NETWORK_TIMEOUT == NETWORK_TIMEOUT
    assert _link.REQUEST_GAP_SECONDS == REQUEST_GAP_SECONDS
    assert _link.DEFAULT_PORT == DEFAULT_PORT
    assert _link.DEFAULT_NETWORK_PORT == DEFAULT_NETWORK_PORT
    assert _link.DEFAULT_MODBUS_TCP_PORT == DEFAULT_MODBUS_TCP_PORT
    assert _link.GATEWAY_DEVICE_ID == DEFAULT_GATEWAY_DEVICE_ID
    assert _link.REGISTER_GATEWAY_NUMBER_OF_NODES == REGISTER_GATEWAY_NUMBER_OF_NODES
    assert _link.REGISTER_GATEWAY_NODE_ADDRESS_1 == REGISTER_GATEWAY_NODE_ADDRESS_1


@pytest.mark.parametrize(
    "bad_serial",
    [
        "",
        "   ",
        "socket://bridge:5020",
        "/dev/ttyACM0\x00",
        "/dev/ttyACM0\nfake",
        "/dev/ttyACM0\tfake",
    ],
)
def test_serial_params_rejects_invalid_device_paths(bad_serial: str) -> None:
    with pytest.raises(ValueError, match="non-empty device path"):
        _link.serial_params(bad_serial)


def test_params_reject_non_string_ports() -> None:
    with pytest.raises(ValueError, match="must be a string"):
        _link.serial_params(cast(str, 123))
    with pytest.raises(ValueError, match="must be a string"):
        _link.link_params(cast(str, None))


@pytest.mark.parametrize(
    "bad_endpoint",
    [
        "",
        "   ",
        "/dev/ttyACM0\x00",
        "udp://192.168.1.50:502",
        "://192.168.1.50",
        "socket://",
        "socket://   ",
        "tcp:// 192.168.1.50",
        "tcp://[fd00::1",
        "tcp://[fd00::1]bad",
        "tcp://[192.168.1.50]:502",
        "tcp://[example.com]:502",
        "tcp://[ fd00::1 ]:502",
        "tcp://:502",
        "tcp://host:1:2",
        "socket://host:1:2",
        "tcp://192.168.1.50:502:503",
        "tcp://fe80::1%bad@host",
        "tcp://fe80::1%en0:502",
        "tcp://host:abc",
        "tcp://host:0",
        "tcp://host:70000",
        "tcp://host:+502",
        "tcp://host:5_02",
        "tcp://host:٥٠٢",
        "tcp://host :502",
        "tcp://host: 502",
        "tcp://192.168.1.999",
        "tcp://bridge/path",
        f"tcp://{'a' * 64}.local",
    ],
)
async def test_invalid_network_endpoint_raises_link_open_error(bad_endpoint: str) -> None:
    with pytest.raises(_link.LinkOpenError, match="invalid gateway connection"):
        async with _link.open_link(bad_endpoint):
            pass
    with pytest.raises(_link.LinkOpenError, match="invalid gateway connection"):
        bil.open_connection(bad_endpoint)


class TestGatewaySetupBlockGuardAndLinkHelpers:
    """No tool may read the gateway setup block, write bus config, or silently swallow link loss."""

    def test_guarded_unit_overrides_all_public_modbus_io_methods(self) -> None:
        """Any new Modbus RPC added to TmodbusUnit must be guarded explicitly."""

        public_tmodbus = {name for name in dir(TmodbusUnit) if not name.startswith("_")}
        unguarded = public_tmodbus - set(_link.GuardedUnit.__dict__) - _TMODBUS_NON_IO_ATTRS
        assert unguarded == set()

    @pytest.mark.parametrize(
        ("address", "count"),
        [(41030, 1), (41098, 1), (41034, 57), (41000, 31), (41090, 20), (41000, 120)],
    )
    def test_gateway_reads_touching_the_block_are_refused(self, address: int, count: int) -> None:
        with pytest.raises(_link.ForbiddenReadError):
            _link.check_read_allowed(_link.GATEWAY_DEVICE_ID, address, count)

    @pytest.mark.parametrize(
        ("unit_id", "address", "count"),
        [
            (1, 41012, 3),
            (1, 41019, 2),
            (1, 41000, 30),
            (1, 41099, 1),
            (2, 41030, 4),
            (4, 41000, 34),
        ],
    )
    def test_other_reads_are_allowed(self, unit_id: int, address: int, count: int) -> None:
        _link.check_read_allowed(unit_id, address, count)

    @pytest.mark.parametrize(
        ("address", "count"),
        [(41020, 0), (41020, -1), (-1, 1), (65535, 2)],
    )
    def test_read_and_write_guards_reject_non_positive_and_out_of_range_bounds(
        self, address: int, count: int
    ) -> None:
        with pytest.raises(_link.ForbiddenReadError):
            _link.check_read_allowed(2, address, count)
        with pytest.raises(_link.ForbiddenWriteError):
            _link.check_write_allowed(2, address, count)

    async def test_guarded_unit_refuses_before_sending(self) -> None:
        connection = _link.GuardedModbusConnection(_link.serial_params("/dev/ttyX"))
        gateway = connection.for_unit(_link.GATEWAY_DEVICE_ID)
        with (
            patch.object(
                TmodbusUnit, "read_holding_registers", AsyncMock(return_value=[0])
            ) as hold,
            patch.object(TmodbusUnit, "read_input_registers", AsyncMock(return_value=[0])) as inp,
        ):
            with pytest.raises(_link.ForbiddenReadError):
                await gateway.read_holding_registers(41034, 57)
            with pytest.raises(_link.ForbiddenReadError):
                await gateway.read_input_registers(41030, 4)
            assert await gateway.read_holding_registers(41012, 3) == [0]
            assert await connection.for_unit(2).read_input_registers(41030, 4) == [0]

        hold.assert_awaited_once_with(41012, 3)
        inp.assert_awaited_once_with(41030, 4)

    def test_tools_open_guarded_connections(self) -> None:
        assert isinstance(bil.open_connection("/dev/ttyX"), _link.GuardedModbusConnection)

    @pytest.mark.parametrize(
        ("unit_id", "address", "count"),
        [
            (0, 41120, 1),
            (1, 41030, 1),
            (1, 43901, 1),
            (2, 30000, 1),
            (2, 30002, 1),
            (2, 29999, 2),
        ],
    )
    def test_forbidden_writes_and_broadcast_are_refused(
        self, unit_id: int, address: int, count: int
    ) -> None:
        with pytest.raises(_link.ForbiddenWriteError):
            _link.check_write_allowed(unit_id, address, count)
        if unit_id == 0:
            with pytest.raises(_link.ForbiddenReadError):
                _link.check_read_allowed(unit_id, address, count)

    async def test_guarded_unit_refuses_forbidden_writes_and_allows_unit_mode_writes(
        self,
    ) -> None:
        connection = _link.GuardedModbusConnection(_link.serial_params("/dev/ttyX"))
        gateway = connection.for_unit(_link.GATEWAY_DEVICE_ID)
        unit = connection.for_unit(2)
        with (
            patch.object(TmodbusUnit, "write_register", AsyncMock()) as write_single,
            patch.object(TmodbusUnit, "write_registers", AsyncMock()) as write_multi,
        ):
            with pytest.raises(_link.ForbiddenWriteError):
                await gateway.write_register(41030, 0)
            with pytest.raises(_link.ForbiddenWriteError):
                await unit.write_register(30000, 0)
            with pytest.raises(_link.ForbiddenWriteError):
                await unit.write_registers(30002, [5])
            with pytest.raises(_link.ForbiddenWriteError):
                await unit.write_registers(41120, [])
            await unit.write_register(41120, 3)
            await unit.write_registers(41120, [3, 80])

        write_single.assert_awaited_once_with(41120, 3)
        write_multi.assert_awaited_once_with(41120, [3, 80])

    async def test_guarded_unit_blocks_extra_mutating_methods_and_unsafe_diagnostics(self) -> None:
        connection = _link.GuardedModbusConnection(_link.serial_params("/dev/ttyX"))
        broadcast = connection.for_unit(0)
        gateway = connection.for_unit(_link.GATEWAY_DEVICE_ID)
        unit = connection.for_unit(2)
        with (
            patch.object(TmodbusUnit, "mask_write_register", AsyncMock()) as mask_write,
            patch.object(
                TmodbusUnit, "read_write_registers", AsyncMock(return_value=[1])
            ) as rw_regs,
            patch.object(TmodbusUnit, "write_coil", AsyncMock()) as write_coil,
            patch.object(TmodbusUnit, "write_coils", AsyncMock()) as write_coils,
            patch.object(TmodbusUnit, "write_file_record", AsyncMock()) as write_file,
            patch.object(TmodbusUnit, "diagnostics", AsyncMock(return_value=0x1234)) as diag,
            patch.object(TmodbusUnit, "report_server_id", AsyncMock(return_value=b"ok")),
            patch.object(
                TmodbusUnit, "read_device_identification", AsyncMock(return_value={0: b"x"})
            ),
        ):
            with pytest.raises(_link.ForbiddenWriteError):
                await unit.mask_write_register(30000, 0xFFFF, 0)
            with pytest.raises(_link.ForbiddenWriteError):
                await gateway.mask_write_register(41120, 0xFFFF, 0)
            with pytest.raises(_link.ForbiddenReadError):
                await gateway.read_write_registers(41030, 1, 41120, [1])
            with pytest.raises(_link.ForbiddenWriteError):
                await unit.read_write_registers(41020, 1, 30002, [5])
            with pytest.raises(_link.ForbiddenWriteError):
                await gateway.write_coil(0, True)
            with pytest.raises(_link.ForbiddenWriteError):
                await broadcast.write_coils(0, [True])
            with pytest.raises(_link.ForbiddenWriteError):
                await gateway.write_file_record(1, 0, [1])
            with pytest.raises(_link.ForbiddenWriteError, match="sub-function 4"):
                await unit.diagnostics(4, 0)
            with pytest.raises(_link.ForbiddenReadError, match="broadcast"):
                await broadcast.diagnostics(0, 0x1234)
            with pytest.raises(_link.ForbiddenReadError, match="broadcast"):
                await broadcast.report_server_id()
            with pytest.raises(_link.ForbiddenReadError, match="broadcast"):
                await broadcast.read_device_identification()

            assert await unit.diagnostics(0, 0x1234) == 0x1234
            await unit.mask_write_register(41120, 0xFFFF, 0)
            assert await unit.read_write_registers(41020, 1, 41120, [3]) == [1]
            await unit.write_coil(1, True)
            await unit.write_coils(1, [True])
            await unit.write_file_record(1, 0, [1])

        diag.assert_awaited_once_with(0, 0x1234)
        mask_write.assert_awaited_once_with(41120, 0xFFFF, 0)
        rw_regs.assert_awaited_once_with(41020, 1, 41120, [3])
        write_coil.assert_awaited_once_with(1, True)
        write_coils.assert_awaited_once_with(1, [True])
        write_file.assert_awaited_once_with(1, 0, [1])

    @pytest.mark.parametrize("unit_id", [-1, 248, True, False])
    def test_invalid_modbus_unit_ids_are_rejected(self, unit_id: int) -> None:
        with pytest.raises(_link.ForbiddenReadError, match="1..247"):
            _link.check_read_allowed(unit_id, 41020, 1)
        with pytest.raises(_link.ForbiddenWriteError, match="1..247"):
            _link.check_write_allowed(unit_id, 41120, 1)

    async def test_guards_reject_bool_register_arguments_and_diagnostics_subfunction(self) -> None:
        with pytest.raises(_link.ForbiddenReadError):
            _link.check_read_allowed(2, False, 1)
        with pytest.raises(_link.ForbiddenReadError):
            _link.check_read_allowed(2, 41020, True)
        with pytest.raises(_link.ForbiddenWriteError):
            _link.check_write_allowed(2, False, 1)
        with pytest.raises(_link.ForbiddenWriteError):
            _link.check_write_allowed(2, 41120, True)

        connection = _link.GuardedModbusConnection(_link.serial_params("/dev/ttyX"))
        with pytest.raises(_link.ForbiddenWriteError, match="sub-function False"):
            await connection.for_unit(2).diagnostics(False, 0)

    async def test_discover_units_handles_zero_nodes_and_filters_invalid_entries(self) -> None:
        link = MockModbusConnection()
        gateway = link.for_unit(1)
        gateway.holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 0
        # Stale address left in slot 1 must not be read when node_count == 0.
        gateway.holding[REGISTER_GATEWAY_NODE_ADDRESS_1] = 7

        assert await _link.discover_units(gateway) == []
        assert [(e.address, e.count) for e in gateway.read_events] == [
            (REGISTER_GATEWAY_NUMBER_OF_NODES, 1)
        ]

        gateway.holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 7
        gateway.holding[REGISTER_GATEWAY_NODE_ADDRESS_1] = [0, 1, 4, 2, 4, 247, 248]
        assert await _link.discover_units(gateway) == [4, 2, 247]
        with patch.object(asyncio, "sleep", AsyncMock()) as sleep_mock:
            assert await _link.discover_units(gateway, gap=0.05) == [4, 2, 247]
        assert sleep_mock.await_count == 2

        for bad_gap in (-0.1, float("nan"), float("inf"), True):
            with pytest.raises(ValueError, match="gap"):
                await _link.discover_units(gateway, gap=bad_gap)

    async def test_read_or_none_returns_values_swallows_modbus_errors_and_propagates_link_loss(
        self,
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding[41020] = [30, 35]

        assert await _link.read_or_none(unit, 41020, 2) == [30, 35]

        unit.fail_read(41020, IllegalDataAddressError())
        assert await _link.read_or_none(unit, 41020, 2) is None

        unit.fail_read(41020, ModbusTimeoutError("silent"))
        assert await _link.read_or_none(unit, 41020, 2) is None

        unit.fail_read(41020, ModbusConnectionError("port closed"))
        with pytest.raises(ModbusConnectionError, match="port closed"):
            await _link.read_or_none(unit, 41020, 2)

    async def test_open_link_wraps_connect_errors_and_closes_on_exit(self) -> None:
        for connect_error in (
            ModbusConnectionError("busy"),
            ModbusTimeoutError("connect timed out"),
        ):
            with (
                patch.object(
                    _link.GuardedModbusConnection,
                    "connect",
                    AsyncMock(side_effect=connect_error),
                ),
                patch.object(_link.GuardedModbusConnection, "close", AsyncMock()) as close,
                pytest.raises(_link.LinkOpenError, match="could not open gateway connection"),
            ):
                async with _link.open_link("/dev/ttyX"):
                    pass
            close.assert_awaited_once()

        with (
            patch.object(
                _link.GuardedModbusConnection,
                "connect",
                AsyncMock(side_effect=asyncio.CancelledError()),
            ),
            patch.object(_link.GuardedModbusConnection, "close", AsyncMock()) as close,
            pytest.raises(asyncio.CancelledError),
        ):
            async with _link.open_link("/dev/ttyX"):
                pass
        close.assert_awaited_once()

        with (
            patch.object(_link.GuardedModbusConnection, "connect", AsyncMock()) as connect,
            patch.object(
                _link.GuardedModbusConnection,
                "close",
                AsyncMock(side_effect=ModbusConnectionError("port gone")),
            ) as close,
            pytest.raises(RuntimeError, match="boom"),
        ):
            async with _link.open_link("/dev/ttyX", message_spacing=None):
                raise RuntimeError("boom")

        connect.assert_awaited_once()
        close.assert_awaited_once()

        for bad_spacing in (-0.1, float("nan"), float("inf"), True):
            with pytest.raises(ValueError, match="message_spacing"):
                async with _link.open_link("/dev/ttyX", message_spacing=bad_spacing):
                    pass

    @pytest.mark.parametrize(
        ("text", "expected"),
        [
            ("2", [2]),
            ("2, 3", [2, 3]),
            (" 1 , 247 ", [1, 247]),
        ],
    )
    def test_parse_addresses_accepts_valid_lists(self, text: str, expected: list[int]) -> None:
        assert _link.parse_addresses(text) == expected

    @pytest.mark.parametrize(
        "bad",
        [
            "",
            "   ",
            ",",
            ",,,",
            " , , ",
            "2,",
            ",2",
            "2,,3",
            "0",
            "248",
            "-1",
            "+2",
            "1_0",
            "٢",
            "²",
            "2, 0",
            "2, 248",
            "abc",
        ],
    )
    def test_parse_addresses_rejects_empty_and_out_of_bounds_inputs(self, bad: str) -> None:
        with pytest.raises(ArgumentTypeError):
            _link.parse_addresses(bad)

    def test_parse_addresses_rejects_non_string_values(self) -> None:
        with pytest.raises(ArgumentTypeError):
            _link.parse_addresses(cast(str, True))

    def test_tool_parser_validates_slave_bounds(self) -> None:
        parser = _link.tool_parser("demo", slave=True)
        assert parser.parse_args(["--slave", "1"]).slave == 1
        assert parser.parse_args(["--slave", "247"]).slave == 247
        for bad_slave in ("0", "248", "-1", "+2", "1_0", "٢"):
            with pytest.raises(SystemExit):
                parser.parse_args(["--slave", bad_slave])

    @pytest.mark.parametrize(
        ("text", "expected"),
        [
            ("41100:3", (41100, 41102)),
            ("42000-42009", (42000, 42009)),
            ("0:1", (0, 0)),
            ("65535-65535", (65535, 65535)),
            (" 41100:3 ", (41100, 41102)),
        ],
    )
    def test_parse_register_range_accepts_valid_ranges(
        self, text: str, expected: tuple[int, int]
    ) -> None:
        assert _link.parse_register_range(text) == expected

    @pytest.mark.parametrize(
        "bad",
        [
            "",
            "x:1",
            "x-1",
            "1:0",
            "10-5",
            "-1:2",
            "+1:2",
            "1:+2",
            "41_100:3",
            "١٠:٢",
            "١٠-٢٠",
            "41100 : 3",
            "65530:10",
            "0-70000",
            "41100",
        ],
    )
    def test_parse_register_range_validates_bounds(self, bad: str) -> None:
        with pytest.raises(ArgumentTypeError):
            _link.parse_register_range(bad)

    def test_print_summary_formats_max_p95_and_failure_exit_codes(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        short_samples = [_link.Sample(True, 10.0), _link.Sample(True, 30.0)]
        assert _link.print_summary(short_samples) == 0
        out = capsys.readouterr().out
        assert "total requests: 2" in out
        assert "max latency:    30.0 ms" in out
        assert "p95 latency:" not in out

        long_samples = [_link.Sample(True, float(ms)) for ms in range(1, 21)]
        assert _link.print_summary(long_samples) == 0
        out = capsys.readouterr().out
        assert "p95 latency:" in out
        assert "max latency:" not in out

        assert _link.print_summary([_link.Sample(False, 5.0, "timeout")]) == 1
        out = capsys.readouterr().out
        assert "failed:         1" in out
        assert "avg latency:" not in out

    @pytest.mark.parametrize(
        ("trigger", "expected_code", "expected_text", "lost_link_errors"),
        [
            (
                lambda: _link.check_read_allowed(_link.GATEWAY_DEVICE_ID, 41030, 1),
                1,
                "refusing to read 41030..41030 on the gateway",
                (),
            ),
            (
                lambda: _link.check_write_allowed(2, 30002),
                1,
                "30000..30002",
                (),
            ),
            (
                lambda: _raise(ModbusConnectionError("reset by peer")),
                2,
                "lost the gateway connection",
                (),
            ),
            (
                lambda: _raise(bil.MeltemConnectionError("usb unplugged")),
                2,
                "lost the gateway connection",
                (bil.MeltemConnectionError,),
            ),
            (
                lambda: _raise(_link.LinkOpenError("port busy")),
                2,
                "ERROR: port busy",
                (),
            ),
            (
                lambda: _raise(IllegalDataAddressError()),
                1,
                "ERROR: IllegalDataAddressError:",
                (),
            ),
            (
                lambda: _raise(KeyboardInterrupt()),
                0,
                "",
                (),
            ),
        ],
        ids=(
            "forbidden-read",
            "forbidden-write",
            "connection-error",
            "custom-lost-link",
            "link-open-error",
            "modbus-error",
            "keyboard-interrupt",
        ),
    )
    def test_run_maps_errors_to_expected_exit_codes(
        self,
        capsys: pytest.CaptureFixture[str],
        trigger: Callable[[], object],
        expected_code: int,
        expected_text: str,
        lost_link_errors: tuple[type[Exception], ...],
    ) -> None:
        async def failing_main() -> int:
            trigger()
            return 0

        with pytest.raises(SystemExit) as exit_info:
            _link.run(failing_main, lost_link_errors=lost_link_errors)

        assert exit_info.value.code == expected_code
        out = capsys.readouterr().out
        if expected_text:
            assert expected_text in out
        else:
            assert out == ""


class TestBenchmarkGateway:
    def test_register_profile_scan_includes_mode_status_and_single_reads(self) -> None:
        assert {(address, count) for address, count, _label in benchmark_gateway.PROFILE_SPECS} >= {
            (41100, 3),
            (41100, 1),
            (41101, 1),
            (41102, 1),
        }

    async def test_reads_and_profile_propagate_connection_loss(self) -> None:
        link = MockModbusConnection()
        link.for_unit(1).holding.update({REGISTER_GATEWAY_NUMBER_OF_NODES: 1, 43902: [2]})
        link.for_unit(2).fail_requests(ModbusConnectionError("disconnected"))

        with pytest.raises(ModbusConnectionError):
            await benchmark_gateway.read_block(link.for_unit(2), 41020, 2)

        with (
            patch.object(benchmark_gateway, "open_link", _fake_open_link(link)),
            patch.object(
                sys,
                "argv",
                ["benchmark_gateway", "--scenario", "profile", "--cycles", "1", "--gap", "0"],
            ),
            pytest.raises(ModbusConnectionError),
        ):
            await benchmark_gateway.main()

        link.for_unit(2).fail_requests(None)
        link.for_unit(2).fail_read(41020, ModbusTimeoutError(""))
        empty_err_sample = await benchmark_gateway.read_block(link.for_unit(2), 41020, 2)
        assert not empty_err_sample.ok
        assert empty_err_sample.detail == "ModbusTimeoutError"

        link.for_unit(2).fail_read(41020, IllegalDataAddressError())
        with (
            patch.object(benchmark_gateway, "open_link", _fake_open_link(link)),
            patch.object(
                sys,
                "argv",
                ["benchmark_gateway", "--scenario", "profile", "--cycles", "1", "--gap", "0"],
            ),
        ):
            assert await benchmark_gateway.main() == 1

    async def test_scenarios_and_profile_distinguish_ok_exception_and_timeout(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding[41020] = [30, 35]

        with (
            patch.object(benchmark_gateway, "open_link", _fake_open_link(link)),
            patch.object(
                sys,
                "argv",
                [
                    "benchmark_gateway",
                    "--units",
                    "2",
                    "--scenario",
                    "airflow_block",
                    "--cycles",
                    "1",
                    "--gap",
                    "0",
                ],
            ),
        ):
            assert await benchmark_gateway.main() == 0

        out = capsys.readouterr().out
        assert "flows_block" in out
        assert "failed:         0" in out

        assert await benchmark_gateway.run_profile_scenario(link, units=[2], cycles=1, gap=0) == 0
        ok_profile_out = capsys.readouterr().out
        assert "flows_41020_41021        total=1   failures=0   err=0   exc=0" in ok_profile_out

        unit.fail_read(41020, IllegalDataAddressError())
        unit.fail_read(41100, ModbusTimeoutError("no reply"))
        with (
            patch.object(benchmark_gateway, "open_link", _fake_open_link(link)),
            patch.object(
                sys,
                "argv",
                [
                    "benchmark_gateway",
                    "--units",
                    "2",
                    "--scenario",
                    "profile",
                    "--cycles",
                    "1",
                    "--gap",
                    "0",
                ],
            ),
        ):
            assert await benchmark_gateway.main() == 1

        profile_out = capsys.readouterr().out
        assert "flows_41020_41021        ERR " in profile_out
        assert "mode_status_41100_41102  EXC " in profile_out
        summary_section = profile_out.split("summary:\n", 1)[1]
        assert "flows_41020_41021        total=1   failures=1   err=1   exc=0" in summary_section
        assert (
            "mode_status_41100_41102  total=1   failures=1   err=0   exc=1   "
            "avg_ms=   n/a max_ms=   n/a" in summary_section
        )
        flows_summary_line = next(
            line for line in summary_section.splitlines() if "flows_41020_41021" in line
        )
        assert "avg_ms=   n/a" not in flows_summary_line
        assert "max_ms=   n/a" not in flows_summary_line

    async def test_main_handles_empty_discovery_and_forwards_gateway_id_and_spacing(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        link = MockModbusConnection()
        link.for_unit(5).holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 0
        open_calls: list[tuple[str, object]] = []

        @asynccontextmanager
        async def _recording_open(
            port: str, *, message_spacing: float | None = None
        ) -> AsyncIterator[MockModbusConnection]:
            open_calls.append((port, message_spacing))
            yield link

        with (
            patch.object(benchmark_gateway, "open_link", _recording_open),
            patch.object(
                sys,
                "argv",
                [
                    "benchmark_gateway",
                    "--port",
                    "/dev/ttyTest",
                    "--gateway-id",
                    "5",
                    "--gap",
                    "0",
                ],
            ),
        ):
            assert await benchmark_gateway.main() == 2

        assert open_calls == [("/dev/ttyTest", None)]
        assert "ERROR: no units discovered on gateway 5" in capsys.readouterr().out
        assert [(e.address, e.count) for e in link.for_unit(5).read_events] == [
            (REGISTER_GATEWAY_NUMBER_OF_NODES, 1)
        ]

    async def test_pacing_sleeps_only_between_requests_and_prints_before_sleep(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        link = MockModbusConnection()
        link.for_unit(2).holding[41020] = [10, 20]
        seen_before_first_sleep: list[str] = []

        async def _capture_sleep(delay: float) -> None:
            if not seen_before_first_sleep:
                seen_before_first_sleep.append(capsys.readouterr().out)

        with patch.object(asyncio, "sleep", AsyncMock(side_effect=_capture_sleep)) as sleep_mock:
            samples = await benchmark_gateway.run_scenario(
                link,
                units=[2],
                scenario="airflow_single",
                cycles=2,
                gap=0.25,
            )

        assert len(samples) == 4
        # 4 requests -> 3 inter-request pauses, no trailing sleep after the final request.
        assert [call.args for call in sleep_mock.await_args_list] == [(0.25,), (0.25,), (0.25,)]
        assert "extract_flow" in seen_before_first_sleep[0]

        with patch.object(asyncio, "sleep", AsyncMock()) as zero_sleep:
            await benchmark_gateway.run_scenario(
                link, units=[2], scenario="airflow_block", cycles=2, gap=0.0
            )
            await benchmark_gateway.run_profile_scenario(link, units=[2], cycles=1, gap=0.0)
        zero_sleep.assert_not_awaited()

        with patch.object(asyncio, "sleep", AsyncMock()) as profile_sleep:
            assert (
                await benchmark_gateway.run_profile_scenario(link, units=[2], cycles=1, gap=0.1)
                == 0
            )
        assert profile_sleep.await_count == len(benchmark_gateway.PROFILE_SPECS) - 1

    async def test_runners_reject_invalid_runtime_parameters(self) -> None:
        link = MockModbusConnection()

        with pytest.raises(ValueError, match="units must not be empty"):
            await benchmark_gateway.run_scenario(
                link, units=[], scenario="airflow_block", cycles=1, gap=0
            )
        with pytest.raises(ValueError, match="units must not be empty"):
            await benchmark_gateway.run_profile_scenario(link, units=[], cycles=1, gap=0)

        for bad_unit in (0, 248, True):
            with pytest.raises(ValueError, match="1..247"):
                await benchmark_gateway.run_scenario(
                    link, units=[bad_unit], scenario="airflow_block", cycles=1, gap=0
                )
            with pytest.raises(ValueError, match="1..247"):
                await benchmark_gateway.run_profile_scenario(
                    link, units=[bad_unit], cycles=1, gap=0
                )

        for bad_cycles in (0, -1, True):
            with pytest.raises(ValueError, match="cycles"):
                await benchmark_gateway.run_scenario(
                    link, units=[2], scenario="airflow_block", cycles=bad_cycles, gap=0
                )
            with pytest.raises(ValueError, match="cycles"):
                await benchmark_gateway.run_profile_scenario(
                    link, units=[2], cycles=bad_cycles, gap=0
                )

        for bad_gap in (-0.1, float("nan"), float("inf"), True):
            with pytest.raises(ValueError, match="gap"):
                await benchmark_gateway.run_scenario(
                    link, units=[2], scenario="airflow_block", cycles=1, gap=bad_gap
                )
            with pytest.raises(ValueError, match="gap"):
                await benchmark_gateway.run_profile_scenario(link, units=[2], cycles=1, gap=bad_gap)

    def test_parse_gateway_id_units_and_cli_bounds(self) -> None:
        assert benchmark_gateway.parse_gateway_id("1") == 1
        assert benchmark_gateway.parse_gateway_id(" 247 ") == 247
        for bad_gateway_id in (
            "",
            "   ",
            "0",
            "248",
            "-1",
            "+1",
            "1_0",
            "٢",
            "²",
            "1,2",
            "abc",
        ):
            with pytest.raises(ArgumentTypeError):
                benchmark_gateway.parse_gateway_id(bad_gateway_id)
        with pytest.raises(ArgumentTypeError):
            benchmark_gateway.parse_gateway_id(cast(str, None))

        for auto_value in ("auto", " auto ", "AUTO", " Auto "):
            assert benchmark_gateway.parse_units(auto_value) is None
        assert benchmark_gateway.parse_units("2, 3") == [2, 3]
        assert benchmark_gateway.parse_units(" 2 , 247 ") == [2, 247]
        for bad_units in ("", "   ", "0", "248", "2,,3", "1_0", "٢"):
            with pytest.raises(ArgumentTypeError):
                benchmark_gateway.parse_units(bad_units)
        with pytest.raises(ArgumentTypeError):
            benchmark_gateway.parse_units(cast(str, True))

        defaults = benchmark_gateway.parse_args([])
        assert defaults.gateway_id == 1
        assert defaults.scenario == "airflow_single"
        assert defaults.cycles == 3
        assert defaults.gap == 0.3
        assert defaults.units is None

        parsed = benchmark_gateway.parse_args(
            ["--gateway-id", "247", "--cycles", "5", "--gap", "1e-2", "--units", " auto "]
        )
        assert parsed.gateway_id == 247
        assert parsed.cycles == 5
        assert parsed.gap == 0.01
        assert parsed.units is None

        for bad_args in (
            ["--gateway-id", "0"],
            ["--gateway-id", "248"],
            ["--gateway-id", "-1"],
            ["--gateway-id", "+1"],
            ["--gateway-id", "1_0"],
            ["--gateway-id", "٢"],
            ["--cycles", "0"],
            ["--cycles", "-1"],
            ["--cycles", "+2"],
            ["--cycles", "1_0"],
            ["--cycles", "٣"],
            ["--cycles", "1.5"],
            ["--gap", "-0.1"],
            ["--gap", "-0.0"],
            ["--gap", "+0.1"],
            ["--gap", "nan"],
            ["--gap", "NaN"],
            ["--gap", "inf"],
            ["--gap", "-inf"],
            ["--gap", "Infinity"],
            ["--gap", "1e999"],
            ["--gap", "1_0"],
            ["--gap", "٢"],
            ["--gap", "abc"],
            ["--units", ""],
            ["--units", "0"],
            ["--units", "248"],
        ):
            with (
                patch.object(sys, "argv", ["benchmark_gateway", *bad_args]),
                pytest.raises(SystemExit) as exit_info,
            ):
                benchmark_gateway.parse_args()
            assert exit_info.value.code == 2


class TestCheckChangedAndHygiene:
    def test_classify_changes_handles_non_pr_empty_global_and_scoped_paths(self) -> None:
        all_true = {
            "ha_meta": True,
            "python": True,
            "frontend": True,
            "frontend_browser": True,
            "docs": True,
        }
        assert check_changed.classify_changes([], event_name="pull_request") == all_true
        assert check_changed.classify_changes(["README.md"], event_name="push") == all_true
        for global_path in (
            ".github/workflows/ci.yml",
            "pyproject.toml",
            "uv.lock",
            "package.json",
            "package-lock.json",
            "Makefile",
            "tools/check_changed.py",
        ):
            assert check_changed.classify_changes([global_path]) == all_true, global_path

        docs_only = check_changed.classify_changes(["docs/DIAGNOSTICS.md"])
        assert docs_only == {
            "ha_meta": False,
            "python": False,
            "frontend": False,
            "frontend_browser": False,
            "docs": True,
        }
        assert check_changed.classify_changes([".markdownlint-cli2.jsonc"]) == docs_only
        assert check_changed.classify_changes(["./docs/SETUP.md"]) == docs_only

        assert check_changed.classify_changes(["README.md"]) == {
            "ha_meta": True,
            "python": False,
            "frontend": False,
            "frontend_browser": False,
            "docs": True,
        }
        assert check_changed.classify_changes(["CHANGELOG.md"]) == {
            "ha_meta": False,
            "python": True,
            "frontend": False,
            "frontend_browser": False,
            "docs": True,
        }
        assert check_changed.classify_changes(["hacs.json"]) == {
            "ha_meta": True,
            "python": True,
            "frontend": False,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes(
            ["custom_components\\meltem_ventilation\\fan.py"]
        ) == {
            "ha_meta": True,
            "python": True,
            "frontend": False,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes([".github/workflows/release.yml"]) == {
            "ha_meta": False,
            "python": True,
            "frontend": False,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes(["tools/generate_ws_types.py"]) == {
            "ha_meta": False,
            "python": True,
            "frontend": True,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes(["tools/sync_translations.py"]) == {
            "ha_meta": False,
            "python": True,
            "frontend": True,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes(["biome.json"]) == {
            "ha_meta": False,
            "python": False,
            "frontend": True,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes(["vitest.config.ts"]) == {
            "ha_meta": False,
            "python": False,
            "frontend": True,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes(["scripts/helper.mjs"]) == {
            "ha_meta": False,
            "python": False,
            "frontend": True,
            "frontend_browser": False,
            "docs": False,
        }

        assert check_changed.select_targets(
            ["docs/DIAGNOSTICS.md"], include_browser=True, quiet=True
        ) == ["hygiene", "docs-lint"]
        assert check_changed.select_targets(["LICENSE"], include_browser=True, quiet=True) == [
            "hygiene"
        ]
        assert check_changed.select_targets(["Makefile"], include_browser=False, quiet=True) == [
            "check-ai"
        ]
        assert check_changed.select_targets(["Makefile"], include_browser=False, quiet=False) == [
            "check"
        ]
        assert check_changed.select_targets(["Makefile"], include_browser=True, quiet=False) == [
            "check-full"
        ]
        assert check_changed.select_targets([], include_browser=True, quiet=True) == []
        assert check_changed.select_targets(
            ["tests/components/meltem_ventilation/test_tools.py"],
            include_browser=True,
            quiet=True,
        ) == ["hygiene", "lint", "mypy", "test"]
        assert check_changed.select_targets(
            ["frontend/src/cards/room/room-card.ts"], include_browser=False, quiet=True
        ) == ["hygiene", "i18n-check", "js-check"]
        assert check_changed.select_targets(
            ["frontend/src/cards/room/room-card.ts"], include_browser=True, quiet=True
        ) == ["hygiene", "i18n-check", "js-check", "test-browser"]
        assert check_changed.select_targets(
            ["custom_components/meltem_ventilation/locale/de.json", "docs/DASHBOARD.md"],
            include_browser=True,
            quiet=True,
        ) == [
            "hygiene",
            "lint",
            "mypy",
            "i18n-check",
            "js-check",
            "docs-lint",
            "test",
            "test-browser",
        ]

        unit_test_scope = check_changed.classify_changes(["frontend/tests/unit/room.test.ts"])
        assert unit_test_scope["frontend"] is True
        assert unit_test_scope["frontend_browser"] is False

        helper_scope = check_changed.classify_changes(["frontend/tests/helpers/hass.ts"])
        assert helper_scope["frontend"] is True
        assert helper_scope["frontend_browser"] is True

        browser_cfg_scope = check_changed.classify_changes(["vitest.browser.config.ts"])
        assert browser_cfg_scope["frontend"] is True
        assert browser_cfg_scope["frontend_browser"] is True

        tsconfig_scope = check_changed.classify_changes(["tsconfig.json"])
        assert tsconfig_scope["frontend"] is True
        assert tsconfig_scope["frontend_browser"] is True

        schema_scope = check_changed.classify_changes(
            ["custom_components/meltem_ventilation/frontend/schemas.py"]
        )
        assert schema_scope == {
            "ha_meta": True,
            "python": True,
            "frontend": True,
            "frontend_browser": True,
            "docs": False,
        }

    def test_stale_screenshot_files_respects_screenshot_updates(self) -> None:
        ui_file = "frontend/src/cards/room/room-card.ts"
        widget_file = "custom_components/meltem_ventilation/frontend/widgets_overview.py"
        multi_word_widget = "custom_components/meltem_ventilation/frontend/widgets_air_quality.py"
        assert check_changed.stale_screenshot_files([ui_file, "README.md"]) == [ui_file]
        assert check_changed.stale_screenshot_files([widget_file, multi_word_widget]) == [
            widget_file,
            multi_word_widget,
        ]
        assert check_changed.stale_screenshot_files(["./frontend\\src\\index.ts"]) == [
            "frontend/src/index.ts"
        ]
        assert (
            check_changed.stale_screenshot_files(
                [ui_file, widget_file, "docs/images/screenshots/dashboard-room-light.webp"]
            )
            == []
        )

    def test_collect_changed_and_pr_files_handle_renames_nul_paths_and_errors(
        self, tmp_path: Path
    ) -> None:
        seen_cmds: list[list[str]] = []

        def fake_run(cmd: list[str], **_kwargs: object) -> subprocess.CompletedProcess[str]:
            seen_cmds.append(cmd)
            if cmd[:2] == ["git", "merge-base"]:
                return subprocess.CompletedProcess(cmd, 0, stdout="deadbeef\n", stderr="")
            if (
                cmd[:5] == ["git", "diff", "--name-only", "--no-renames", "-z"]
                and cmd[5] == "deadbeef"
            ):
                # Rename across scopes emits both old and new paths unquoted under --no-renames -z.
                return subprocess.CompletedProcess(
                    cmd,
                    0,
                    stdout="custom_components/meltem_ventilation/old.py\x00docs/moved.txt\x00",
                    stderr="",
                )
            if cmd[:5] == ["git", "diff", "--name-only", "--no-renames", "-z"] and cmd[5] == "HEAD":
                return subprocess.CompletedProcess(
                    cmd, 0, stdout="docs/büro guide.md\x00docs/moved.txt\x00", stderr=""
                )
            if (
                cmd[:5] == ["git", "diff", "--name-only", "--no-renames", "-z"]
                and cmd[5] == "--cached"
            ):
                return subprocess.CompletedProcess(
                    cmd, 0, stdout="tools/staged_only.py\x00", stderr=""
                )
            if cmd[:4] == ["git", "ls-files", "-z", "--others"]:
                return subprocess.CompletedProcess(
                    cmd, 0, stdout="frontend/src/new card.ts\x00", stderr=""
                )
            raise AssertionError(f"Unexpected command: {cmd}")

        with patch.object(subprocess, "run", side_effect=fake_run):
            changed = check_changed.collect_changed_files("main", repo_root=tmp_path)

        assert changed == [
            "custom_components/meltem_ventilation/old.py",
            "docs/büro guide.md",
            "docs/moved.txt",
            "frontend/src/new card.ts",
            "tools/staged_only.py",
        ]
        assert seen_cmds == [
            ["git", "merge-base", "HEAD", "main"],
            ["git", "diff", "--name-only", "--no-renames", "-z", "deadbeef", "HEAD", "--"],
            ["git", "diff", "--name-only", "--no-renames", "-z", "HEAD", "--"],
            ["git", "diff", "--name-only", "--no-renames", "-z", "--cached", "HEAD", "--"],
            ["git", "ls-files", "-z", "--others", "--exclude-standard"],
        ]

        assert check_changed.collect_pr_files("", "bbb") == []
        assert check_changed.collect_pr_files("aaa", "   ") == []
        pr_proc = subprocess.CompletedProcess(
            ["git", "diff"], 0, stdout="b.py\x00docs/büro.md\x00b.py\x00", stderr=""
        )
        with patch.object(subprocess, "run", return_value=pr_proc) as run_mock:
            assert check_changed.collect_pr_files("aaa", "bbb", repo_root=tmp_path) == [
                "b.py",
                "docs/büro.md",
            ]
        assert run_mock.call_args.args[0] == [
            "git",
            "diff",
            "--name-only",
            "--no-renames",
            "-z",
            "aaa...bbb",
            "--",
        ]

        for bad_ref in ("", "   ", "--all", "main --stat", "bad\nref"):
            with pytest.raises(ValueError):
                check_changed.collect_changed_files(bad_ref, repo_root=tmp_path)
        with pytest.raises(ValueError, match="base SHA"):
            check_changed.collect_pr_files("--evil", "bbb", repo_root=tmp_path)
        with pytest.raises(ValueError, match="head SHA"):
            check_changed.collect_pr_files("aaa", "-evil", repo_root=tmp_path)

        failed_mb = subprocess.CompletedProcess(
            ["git", "merge-base"], 128, stdout="", stderr="fatal: Not a valid object name nope\n"
        )
        with (
            patch.object(subprocess, "run", return_value=failed_mb),
            pytest.raises(
                check_changed.GitCommandError, match="Not a valid object name nope"
            ) as err,
        ):
            check_changed.collect_changed_files("nope", repo_root=tmp_path)
        assert err.value.returncode == 1

        empty_mb = subprocess.CompletedProcess(["git", "merge-base"], 0, stdout="\n", stderr="")
        with (
            patch.object(subprocess, "run", return_value=empty_mb),
            pytest.raises(check_changed.GitCommandError, match="returned empty output"),
        ):
            check_changed.collect_changed_files("main", repo_root=tmp_path)

        with (
            patch.object(subprocess, "run", side_effect=FileNotFoundError("git")),
            pytest.raises(check_changed.GitCommandError, match="not found: git") as missing_err,
        ):
            check_changed.collect_changed_files("main", repo_root=tmp_path)
        assert missing_err.value.returncode == 127

        with (
            patch.object(subprocess, "run", side_effect=OSError("io error")),
            pytest.raises(check_changed.GitCommandError, match="Failed to execute git: io error"),
        ):
            check_changed.collect_pr_files("aaa", "bbb", repo_root=tmp_path)

    def test_cli_github_outputs_and_screenshot_staleness(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        gh_out = tmp_path / "github_output.txt"
        gh_summary = tmp_path / "github_summary.md"
        monkeypatch.setenv("GITHUB_OUTPUT", str(gh_out))
        monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(gh_summary))

        with patch.object(
            check_changed,
            "collect_pr_files",
            return_value=["frontend/src/cards/room/room-card.ts"],
        ):
            assert (
                check_changed.main(
                    [
                        "--github-outputs",
                        "--event-name",
                        "pull_request",
                        "--base-sha",
                        "aaa",
                        "--head-sha",
                        "bbb",
                    ]
                )
                == 0
            )
            assert (
                check_changed.main(
                    [
                        "--screenshot-staleness",
                        "--event-name",
                        "pull_request",
                        "--base-sha",
                        "aaa",
                        "--head-sha",
                        "bbb",
                    ]
                )
                == 0
            )

        outputs = dict(line.split("=", 1) for line in gh_out.read_text().splitlines())
        assert outputs == {
            "ha_meta": "false",
            "python": "false",
            "frontend": "true",
            "frontend_browser": "true",
            "docs": "false",
        }
        assert "Screenshots May Be Stale" in gh_summary.read_text()

        # Non-UI PR writes clean screenshot summary; non-PR event emits all-true without git calls.
        gh_summary.write_text("", encoding="utf-8")
        with patch.object(check_changed, "collect_changed_files", return_value=["docs/SETUP.md"]):
            assert (
                check_changed.main(["--screenshot-staleness", "--event-name", "pull_request"]) == 0
            )
        assert "no unreflected UI/locale changes" in gh_summary.read_text()

        gh_out.write_text("", encoding="utf-8")
        with patch.object(subprocess, "run", side_effect=AssertionError("git must not run")):
            assert check_changed.main(["--github-outputs", "--event-name", "push"]) == 0
            assert check_changed.main(["--screenshot-staleness", "--event-name", "push"]) == 0
        push_outputs = dict(line.split("=", 1) for line in gh_out.read_text().splitlines())
        assert all(val == "true" for val in push_outputs.values())

        # Half-specified PR SHAs fail cleanly with usage exit code 2.
        capsys.readouterr()
        assert (
            check_changed.main(
                ["--github-outputs", "--event-name", "pull_request", "--base-sha", "aaa"]
            )
            == 2
        )
        assert "--base-sha and --head-sha" in capsys.readouterr().err

        # Unwritable GITHUB_OUTPUT path returns exit code 1 cleanly.
        monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path))
        assert check_changed.main(["--github-outputs", "--event-name", "push"]) == 1
        assert "ERROR:" in capsys.readouterr().err

        # Unset GITHUB_OUTPUT and GITHUB_STEP_SUMMARY still succeed and print to stdout.
        monkeypatch.delenv("GITHUB_OUTPUT", raising=False)
        monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)
        with patch.object(check_changed, "collect_changed_files", return_value=["docs/SETUP.md"]):
            assert check_changed.main(["--github-outputs", "--event-name", "pull_request"]) == 0
            assert (
                check_changed.main(["--screenshot-staleness", "--event-name", "pull_request"]) == 0
            )
        assert "docs=true" in capsys.readouterr().out

    def test_cli_dry_run_make_execution_and_error_exit_codes(
        self, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        monkeypatch.delenv("QUIET", raising=False)

        with patch.object(check_changed, "check_hygiene", return_value=[]):
            assert check_changed.main(["--hygiene"]) == 0
        with patch.object(check_changed, "check_hygiene", return_value=["bad bit"]):
            assert check_changed.main(["--hygiene"]) == 1
        assert "ERROR: bad bit" in capsys.readouterr().err

        # Mutually exclusive mode flags are rejected by argparse.
        with pytest.raises(SystemExit) as exit_info:
            check_changed.main(["--hygiene", "--github-outputs"])
        assert exit_info.value.code == 2

        # No changed files exits cleanly without invoking make.
        with (
            patch.object(check_changed, "collect_changed_files", return_value=[]),
            patch.object(subprocess, "run", side_effect=AssertionError("make must not run")),
        ):
            assert check_changed.main(["--base", "main"]) == 0
        assert "nothing to check" in capsys.readouterr().out

        # --dry-run prints planned command and files without executing make.
        with (
            patch.object(
                check_changed,
                "collect_changed_files",
                return_value=["frontend/src/cards/room/room-card.ts"],
            ),
            patch.object(subprocess, "run", side_effect=AssertionError("make must not run")),
        ):
            assert check_changed.main(["--dry-run", "--browser", "--quiet"]) == 0
        dry_out = capsys.readouterr().out
        assert "[dry-run]" in dry_out
        assert "QUIET=1 make hygiene i18n-check js-check test-browser" in dry_out
        assert "frontend/src/cards/room/room-card.ts" in dry_out

        # Non-quiet run does not inject QUIET into make's environment.
        with (
            patch.object(check_changed, "collect_changed_files", return_value=["Makefile"]),
            patch.object(
                subprocess, "run", return_value=subprocess.CompletedProcess(["make"], 0)
            ) as non_quiet_mock,
        ):
            assert check_changed.main([]) == 0
        assert non_quiet_mock.call_args.args[0] == ["make", "check"]
        assert "QUIET" not in non_quiet_mock.call_args.kwargs["env"]

        # Quiet run propagates QUIET=1 from environment and returns make's exit code.
        monkeypatch.setenv("QUIET", "1")
        with (
            patch.object(check_changed, "collect_changed_files", return_value=["Makefile"]),
            patch.object(
                subprocess, "run", return_value=subprocess.CompletedProcess(["make"], 2)
            ) as run_mock,
        ):
            assert check_changed.main([]) == 2
        assert run_mock.call_args.args[0] == ["make", "check-ai"]
        assert run_mock.call_args.kwargs["env"]["QUIET"] == "1"

        # Missing make and OSError map to clean exit codes.
        with (
            patch.object(check_changed, "collect_changed_files", return_value=["docs/SETUP.md"]),
            patch.object(subprocess, "run", side_effect=FileNotFoundError("make")),
        ):
            assert check_changed.main([]) == 127
        assert "Required command not found: make" in capsys.readouterr().err

        with (
            patch.object(check_changed, "collect_changed_files", return_value=["docs/SETUP.md"]),
            patch.object(subprocess, "run", side_effect=OSError("exec denied")),
        ):
            assert check_changed.main([]) == 1
        assert "Failed to execute make: exec denied" in capsys.readouterr().err

        # Invalid --base and git subprocess errors exit cleanly with non-zero codes.
        assert check_changed.main(["--base=--evil"]) == 2
        assert "must not start with '-'" in capsys.readouterr().err

        with patch.object(
            check_changed,
            "collect_changed_files",
            side_effect=check_changed.GitCommandError(
                "Required command not found: git", returncode=127
            ),
        ):
            assert check_changed.main([]) == 127
        assert "Required command not found: git" in capsys.readouterr().err

    def test_check_hygiene_reports_missing_codeql_and_bad_executable_bit(
        self, tmp_path: Path
    ) -> None:
        bad_file = tmp_path / "notes für büro.txt"
        bad_file.write_text("plain text\n", encoding="utf-8")
        entries = [
            "100644 deadbeef 0\tREADME.md",
            f"100755 deadbeef 0\t{bad_file.name}",
        ]
        for idx in range(11):
            extra = tmp_path / f"extra_{idx:02d}.txt"
            extra.write_text("plain\n", encoding="utf-8")
            entries.append(f"100755 deadbeef 0\t{extra.name}")

        ls_proc = subprocess.CompletedProcess(
            ["git", "ls-files", "-s", "-z"],
            0,
            stdout="\x00".join(entries) + "\x00",
            stderr="",
        )
        with patch.object(subprocess, "run", return_value=ls_proc) as run_mock:
            errors = check_changed.check_hygiene(tmp_path)
        assert run_mock.call_args.args[0] == ["git", "ls-files", "-s", "-z"]
        assert any("CodeQL" in err for err in errors)
        assert any("notes für büro.txt" in err and "(+2 more)" in err for err in errors)

        # Unreadable executable file reports a readable hygiene error rather than crashing.
        unreadable_ls = subprocess.CompletedProcess(
            ["git", "ls-files", "-s", "-z"],
            0,
            stdout=f"100755 deadbeef 0\t{bad_file.name}\x00",
            stderr="",
        )
        with (
            patch.object(subprocess, "run", return_value=unreadable_ls),
            patch.object(Path, "open", side_effect=OSError("permission denied")),
        ):
            errors = check_changed.check_hygiene(tmp_path)
        assert any("unreadable: permission denied" in err for err in errors)

    def test_check_hygiene_ignores_unstaged_deleted_executable_and_handles_git_error(
        self, tmp_path: Path
    ) -> None:
        wf_dir = tmp_path / ".github" / "workflows"
        wf_dir.mkdir(parents=True)
        (wf_dir / "codeql.yml").write_text(
            "steps:\n  - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7\n",
            encoding="utf-8",
        )
        valid_script = tmp_path / "run.sh"
        valid_script.write_bytes(b"#!/bin/sh\necho ok\n\xff\xfe")

        # Unstaged deleted 100755 path and malformed record must not crash.
        ls_deleted = subprocess.CompletedProcess(
            ["git", "ls-files", "-s", "-z"],
            0,
            stdout=(
                "100755 deadbeef 0\tdeleted_script.sh\x00"
                "100755 cafebabe 0\trun.sh\x00"
                "malformed_without_tab\x00"
            ),
            stderr="",
        )
        with patch.object(subprocess, "run", return_value=ls_deleted):
            assert check_changed.check_hygiene(tmp_path) == []

        # Non-zero git ls-files exit code returns a clean hygiene error with stderr detail.
        ls_failed = subprocess.CompletedProcess(
            ["git", "ls-files", "-s", "-z"],
            128,
            stdout="",
            stderr="fatal: not a git repository\n",
        )
        with patch.object(subprocess, "run", return_value=ls_failed):
            errors = check_changed.check_hygiene(tmp_path)
        assert errors == ["git ls-files -s -z failed (exit code 128): fatal: not a git repository"]

        # Missing git executable returns a clean hygiene error rather than raising.
        with patch.object(subprocess, "run", side_effect=FileNotFoundError("git")):
            errors = check_changed.check_hygiene(tmp_path)
        assert errors == ["Required command not found: git"]

    def test_check_hygiene_flags_unpinned_workflow_actions_and_accepts_sha_pins(
        self, tmp_path: Path
    ) -> None:
        wf_dir = tmp_path / ".github" / "workflows"
        wf_dir.mkdir(parents=True)
        (wf_dir / "codeql.yml").write_text(
            "steps:\n"
            "  - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7\n"
            "  - uses: ./.github/actions/local\n",
            encoding="utf-8",
        )
        empty_ls = subprocess.CompletedProcess(
            ["git", "ls-files", "-s", "-z"], 0, stdout="", stderr=""
        )
        with patch.object(subprocess, "run", return_value=empty_ls):
            assert check_changed.check_hygiene(tmp_path) == []

        (wf_dir / "ci.yml").write_text(
            "steps:\n  - uses: 'actions/checkout@v4'\n",
            encoding="utf-8",
        )
        (wf_dir / "broken.yaml").write_bytes(b"\xff\xfe")
        with patch.object(subprocess, "run", return_value=empty_ls):
            errors = check_changed.check_hygiene(tmp_path)
        assert any("actions/checkout@v4" in err for err in errors)
        assert any("broken.yaml (unreadable:" in err for err in errors)


class TestCaptureScreenshots:
    def test_demo_curves_hit_expected_endpoints(self) -> None:
        living = {
            "extract_air_temperature": "sensor.living_extract",
            "supply_air_temperature": "sensor.living_supply",
            "outdoor_air_temperature": "sensor.living_outdoor",
            "exhaust_temperature": "sensor.living_exhaust",
            "heat_recovery_efficiency": "sensor.living_hrv",
            "humidity_extract_air": "sensor.living_rh",
            "supply_air_flow": "sensor.living_supply_flow",
            "extract_air_flow": "sensor.living_extract_flow",
            "co2_extract_air": "sensor.living_co2",
            "airflow_balance": "sensor.living_balance",
        }
        bedroom = {
            "extract_air_temperature": "sensor.bed_extract",
            "supply_air_flow": "sensor.bed_supply_flow",
            "extract_air_flow": "sensor.bed_extract_flow",
        }
        bathroom = {
            "extract_air_temperature": "sensor.bath_extract",
            "humidity_extract_air": "sensor.bath_rh",
            "supply_air_flow": "sensor.bath_supply_flow",
            "extract_air_flow": "sensor.bath_extract_flow",
        }
        gateway = {
            "gateway_supply_air_flow": "sensor.gw_supply",
            "gateway_extract_air_flow": "sensor.gw_extract",
            "gateway_airflow_delta": "sensor.gw_delta",
        }
        curves = capture_screenshots._build_demo_history_curves(
            living, gateway, 49, bedroom_entities=bedroom, bathroom_entities=bathroom
        )
        expected_final: dict[str, float | int] = {
            "sensor.living_extract": 21.8,
            "sensor.living_supply": 19.6,
            "sensor.living_outdoor": 7.4,
            "sensor.living_exhaust": 9.8,
            "sensor.living_hrv": 84.7,
            "sensor.living_rh": 48,
            "sensor.living_supply_flow": 40,
            "sensor.living_extract_flow": 40,
            "sensor.living_co2": 685,
            "sensor.living_balance": 0,
            "sensor.bed_extract": 19.4,
            "sensor.bed_supply_flow": 25,
            "sensor.bed_extract_flow": 25,
            "sensor.bath_extract": 22.6,
            "sensor.bath_rh": 66,
            "sensor.bath_supply_flow": 30,
            "sensor.bath_extract_flow": 35,
            "sensor.gw_supply": 95,
            "sensor.gw_extract": 100,
            "sensor.gw_delta": -5,
        }
        assert set(curves) == set(expected_final)
        for entity_id, expected in expected_final.items():
            assert curves[entity_id](48) == expected
            # Intermediate samples stay numeric across the 24h window.
            assert isinstance(curves[entity_id](0), (int, float))
            assert isinstance(curves[entity_id](24), (int, float))
        assert curves["sensor.gw_supply"](0) == (
            curves["sensor.living_supply_flow"](0)
            + curves["sensor.bed_supply_flow"](0)
            + curves["sensor.bath_supply_flow"](0)
        )
        assert curves["sensor.gw_delta"](0) == (
            curves["sensor.gw_supply"](0) - curves["sensor.gw_extract"](0)
        )

    def test_dark_audit_pickling_and_crash_log_tail(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        """Verify dark-mode bottom-margin audit, picklable WebP workers, and crash log tail."""

        class _FakeRgb:
            def __init__(self, width: int, height: int, empty_rows: int) -> None:
                self.size = (width, height)
                fg_row = b"\xff\xff\xff" * width
                bg_row = b"\x11\x11\x11" * width
                self._raw = fg_row * (height - empty_rows) + bg_row * empty_rows

            def tobytes(self) -> bytes:
                return self._raw

        assert (
            capture_screenshots._audit_dark_rgb("overview-light.webp", _FakeRgb(40, 200, 100))
            is None
        )
        assert capture_screenshots._audit_dark_rgb("empty-dark.webp", _FakeRgb(0, 0, 0)) is None
        assert capture_screenshots._audit_dark_rgb("overview-dark.webp", _FakeRgb(40, 200, 95)) == (
            "overview-dark.webp",
            40,
            200,
            95,
        )
        assert capture_screenshots._audit_dark_rgb("room-dark.webp", _FakeRgb(40, 200, 12)) == (
            "room-dark.webp",
            40,
            200,
            12,
        )

        capture_screenshots._report_optimization_and_audit(
            [
                (10_000, 4_000, ("overview-dark.webp", 1200, 900, 95)),
                (8_000, 3_000, ("room-dark.webp", 1200, 700, 18)),
            ],
            lossless=True,
        )
        out = capsys.readouterr().out
        assert "Screenshot framing audit (dark mode):" in out
        assert "overview-dark.webp" in out and "[WARN: >80px blank bottom]" in out
        assert "room-dark.webp" in out

        # Top-level ProcessPoolExecutor workers must remain picklable.
        assert pickle.loads(pickle.dumps(capture_screenshots._encode_webp_and_audit_worker)) is (
            capture_screenshots._encode_webp_and_audit_worker
        )
        assert pickle.loads(
            pickle.dumps(capture_screenshots._reoptimize_webp_and_audit_worker)
        ) is (capture_screenshots._reoptimize_webp_and_audit_worker)

        capture_screenshots._print_hass_log_tail(tmp_path / "missing.log", lines=50)
        assert capsys.readouterr().err == ""

        log_path = tmp_path / "capture-hass.log"
        log_path.write_text(
            "\n".join(f"line-{idx}" for idx in range(1, 71)) + "\n", encoding="utf-8"
        )
        capture_screenshots._print_hass_log_tail(log_path, lines=0)
        assert capsys.readouterr().err == ""

        capture_screenshots._print_hass_log_tail(log_path, lines=50)
        err = capsys.readouterr().err
        assert "--- Last 50 lines of capture-hass.log ---" in err
        assert "line-20\n" not in err
        assert "line-21" in err
        assert "line-70" in err

    def test_resolve_selected_shots_and_demo_register_map(self) -> None:
        all_shots = set(capture_screenshots.ALL_SHOT_NAMES)
        assert capture_screenshots._resolve_selected_shots([]) == all_shots
        assert capture_screenshots._resolve_selected_shots([" , "]) == all_shots
        assert capture_screenshots._resolve_selected_shots(["device-*,climate"]) == {
            "device-unit",
            "device-gateway",
            "dashboard-climate",
        }
        with pytest.raises(ValueError, match="matched no screenshots"):
            capture_screenshots._resolve_selected_shots(["nonexistent-view"])

        reg_map = capture_screenshots._build_demo_register_map()
        assert reg_map["format"] == 1
        assert {slave: info["profile"] for slave, info in reg_map["units"].items()} == {
            "2": "ii_fc",
            "3": "ii_f",
            "4": "s_f",
        }

    def test_demo_curves_single_step_and_invalid_steps(self) -> None:
        assert capture_screenshots._demo_outdoor_temp(0, 1) == 7.4

        curves = capture_screenshots._build_demo_history_curves(
            {
                "extract_air_temperature": "sensor.living_extract",
                "supply_air_temperature": "sensor.living_supply",
                "outdoor_air_temperature": "sensor.living_outdoor",
                "exhaust_temperature": "sensor.living_exhaust",
                "heat_recovery_efficiency": "sensor.living_hrv",
                "humidity_extract_air": "sensor.living_rh",
                "supply_air_flow": "sensor.living_supply_flow",
                "extract_air_flow": "sensor.living_extract_flow",
                "co2_extract_air": "sensor.living_co2",
                "airflow_balance": "sensor.living_balance",
            },
            {
                "gateway_supply_air_flow": "sensor.gw_supply",
                "gateway_extract_air_flow": "sensor.gw_extract",
                "gateway_airflow_delta": "sensor.gw_delta",
            },
            1,
            bedroom_entities={"humidity_extract_air": "sensor.bed_rh"},
            bathroom_entities={"humidity_extract_air": "sensor.bath_rh"},
        )
        assert curves["sensor.living_outdoor"](0) == 7.4
        assert curves["sensor.living_extract"](0) == 21.8
        assert curves["sensor.living_supply"](0) == 19.6
        assert curves["sensor.living_hrv"](0) == 84.7
        assert curves["sensor.living_rh"](0) == 48
        assert curves["sensor.living_co2"](0) == 685
        assert curves["sensor.bed_rh"](0) == 51
        assert curves["sensor.bath_rh"](0) == 66
        assert curves["sensor.gw_supply"](0) == 95
        assert curves["sensor.gw_extract"](0) == 100
        assert curves["sensor.gw_delta"](0) == -5

        with pytest.raises(ValueError, match="steps must be >= 1"):
            capture_screenshots._build_demo_history_curves({}, None, 0)

    def test_seed_recorder_history_retries_operational_error_and_handles_edge_cases(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        import contextlib
        import sqlite3
        import time

        missing_db = tmp_path / "missing.db"
        capture_screenshots._seed_recorder_history(
            missing_db, {"extract_air_temperature": "sensor.living_extract"}
        )
        assert not missing_db.exists()

        db_path = tmp_path / "home-assistant_v2.db"
        with contextlib.closing(sqlite3.connect(str(db_path))):
            pass

        # Empty curves return early without querying Recorder tables.
        capture_screenshots._seed_recorder_history(db_path, {})

        # Retry sqlite3.OperationalError until states_meta and states are initialized.
        sleep_calls = 0

        def _create_schema_on_retry(_seconds: float) -> None:
            nonlocal sleep_calls
            sleep_calls += 1
            if sleep_calls == 1:
                with contextlib.closing(sqlite3.connect(str(db_path))) as conn:
                    with conn:
                        conn.execute(
                            "CREATE TABLE states_meta "
                            "(metadata_id INTEGER PRIMARY KEY, entity_id TEXT)"
                        )
                        conn.execute(
                            "CREATE TABLE states ("
                            "state_id INTEGER PRIMARY KEY AUTOINCREMENT, "
                            "state TEXT, last_changed_ts REAL, last_reported_ts REAL, "
                            "last_updated_ts REAL, attributes_id INTEGER, "
                            "origin_idx INTEGER, metadata_id INTEGER)"
                        )
                        conn.execute(
                            "INSERT INTO states_meta (metadata_id, entity_id) VALUES (7, ?)",
                            ("sensor.living_extract",),
                        )
                        conn.execute(
                            "INSERT INTO states "
                            "(state, last_changed_ts, last_reported_ts, last_updated_ts, "
                            "attributes_id, origin_idx, metadata_id) "
                            "VALUES ('21.8', 1.0, 1.0, 1.0, 42, 0, 7)"
                        )

        with patch.object(time, "sleep", side_effect=_create_schema_on_retry):
            capture_screenshots._seed_recorder_history(
                db_path,
                {"extract_air_temperature": "sensor.living_extract"},
                timeout_s=5.0,
                poll_interval_s=0.01,
            )

        assert sleep_calls == 1
        assert "Seeded 24h Recorder history for 1/1 entities." in capsys.readouterr().out
        with contextlib.closing(sqlite3.connect(str(db_path))) as conn:
            rows = conn.execute(
                "SELECT state, attributes_id FROM states WHERE metadata_id = 7 ORDER BY state_id"
            ).fetchall()
        # 1 pre-existing row + 7 anchor rows + 48 curve steps = 56 rows.
        assert len(rows) == 56
        assert rows[-1] == ("21.8", 42)

        # Persistent OperationalError raises once the timeout expires.
        empty_db = tmp_path / "empty.db"
        with contextlib.closing(sqlite3.connect(str(empty_db))):
            pass
        with pytest.raises(sqlite3.OperationalError, match="states_meta"):
            capture_screenshots._seed_recorder_history(
                empty_db,
                {"extract_air_temperature": "sensor.living_extract"},
                timeout_s=0.02,
                poll_interval_s=0.005,
            )

    async def test_run_demo_session_closes_gateway_and_stops_subprocess_on_failure(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        from unittest.mock import MagicMock

        # 1) Error after gateway.start() and before subprocess launch must still close gateway.
        fake_gateway = MagicMock()
        fake_gateway.start = AsyncMock(return_value=capture_screenshots.MOCK_GATEWAY_PORT)
        fake_gateway.close = AsyncMock()

        with (
            patch.object(capture_screenshots, "RtuTcpMockGateway", return_value=fake_gateway),
            patch.object(
                asyncio,
                "create_subprocess_exec",
                AsyncMock(side_effect=OSError("spawn failed")),
            ),
            pytest.raises(OSError, match="spawn failed"),
        ):
            await capture_screenshots._run_demo_session(
                demo_dir=tmp_path,
                selected={"device-unit"},
                themes=(("dark", True),),
                lossless=True,
                responsive_dir=None,
                t_total_start=0.0,
                async_playwright_fn=object(),
            )
        fake_gateway.start.assert_awaited_once()
        fake_gateway.close.assert_awaited_once()

        # 2) Drive failure with ProcessLookupError on terminate() still logs tail and closes gateway.
        fake_gateway_2 = MagicMock()
        fake_gateway_2.start = AsyncMock(return_value=capture_screenshots.MOCK_GATEWAY_PORT)
        fake_gateway_2.close = AsyncMock()

        fake_proc = MagicMock()
        fake_proc.returncode = None
        fake_proc.terminate.side_effect = ProcessLookupError
        fake_proc.wait = AsyncMock(return_value=1)

        async def _fail_session(**kwargs: object) -> None:
            (tmp_path / "capture-hass.log").write_text("boom-log-line\n", encoding="utf-8")
            assert kwargs["hass_proc"] is fake_proc
            raise RuntimeError("session exploded")

        with (
            patch.object(capture_screenshots, "RtuTcpMockGateway", return_value=fake_gateway_2),
            patch.object(
                asyncio,
                "create_subprocess_exec",
                AsyncMock(return_value=fake_proc),
            ),
            patch.object(capture_screenshots, "_drive_browser_session", side_effect=_fail_session),
            pytest.raises(RuntimeError, match="session exploded"),
        ):
            await capture_screenshots._run_demo_session(
                demo_dir=tmp_path,
                selected={"device-unit"},
                themes=(("dark", True),),
                lossless=True,
                responsive_dir=None,
                t_total_start=0.0,
                async_playwright_fn=object(),
            )
        assert "boom-log-line" in capsys.readouterr().err
        fake_gateway_2.close.assert_awaited_once()

        # 3) _stop_subprocess no-ops on exited procs and escalates to kill() on timeout.
        exited_proc = MagicMock(returncode=0)
        await capture_screenshots._stop_subprocess(exited_proc)
        exited_proc.terminate.assert_not_called()

        stubborn_proc = MagicMock(returncode=None)
        stubborn_proc.wait = AsyncMock(side_effect=[TimeoutError, 0])
        await capture_screenshots._stop_subprocess(stubborn_proc)
        stubborn_proc.terminate.assert_called_once()
        stubborn_proc.kill.assert_called_once()

    async def test_wait_for_ha_fails_fast_when_subprocess_exits(self) -> None:
        from unittest.mock import MagicMock

        session = MagicMock()
        client = capture_screenshots._DemoClient(session=session)
        exited_proc = MagicMock(returncode=1)

        with pytest.raises(RuntimeError, match="exited early with code 1"):
            await capture_screenshots._wait_for_ha(client, timeout_s=30.0, proc=exited_proc)
        session.request.assert_not_called()

    def test_main_checks_homeassistant_spec_and_validates_cli_flags(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        import importlib.util

        # Missing homeassistant package returns exit code 1 with a clear stderr message.
        with patch.object(importlib.util, "find_spec", return_value=None):
            assert capture_screenshots.main(["--only", "device-unit"]) == 1
        assert "homeassistant is not installed" in capsys.readouterr().err

        # Present homeassistant spec succeeds even when no `hass` binary exists next to python.
        fake_python = tmp_path / "no-hass-bin" / "python"
        fake_python.parent.mkdir()
        fake_python.write_text("", encoding="utf-8")
        captured_calls: list[dict[str, object]] = []

        async def _fake_run_demo_session(**kwargs: object) -> None:
            captured_calls.append(kwargs)

        with (
            patch.object(sys, "executable", str(fake_python)),
            patch.object(importlib.util, "find_spec", return_value=object()),
            patch.object(
                capture_screenshots, "_run_demo_session", side_effect=_fake_run_demo_session
            ),
        ):
            assert capture_screenshots.main(["--only", "device-unit", "--theme", "dark"]) == 0
        assert len(captured_calls) == 1
        assert captured_calls[0]["selected"] == {"device-unit"}
        assert captured_calls[0]["themes"] == (("dark", True),)

        # Invalid --only filter returns exit code 2 without a traceback.
        assert capture_screenshots.main(["--only", "does-not-exist"]) == 2
        assert "matched no screenshots" in capsys.readouterr().err

        # --responsive-dir pointing to a regular file returns exit code 2.
        not_a_dir = tmp_path / "file.txt"
        not_a_dir.write_text("x", encoding="utf-8")
        assert capture_screenshots.main(["--responsive-dir", str(not_a_dir)]) == 2
        assert "--responsive-dir is not a directory" in capsys.readouterr().err

        # Malformed --run-demo-hass invocation returns exit code 2.
        assert capture_screenshots.main(["--run-demo-hass", str(tmp_path)]) == 2
        assert "--run-demo-hass requires" in capsys.readouterr().err

    async def test_playwright_and_ws_resource_cleanup_on_errors(self) -> None:
        from unittest.mock import MagicMock

        # _create_theme_context closes context if _inject_auth fails.
        fake_ctx = MagicMock()
        fake_ctx.close = AsyncMock()
        fake_browser = MagicMock()
        fake_browser.new_context = AsyncMock(return_value=fake_ctx)
        with (
            patch.object(
                capture_screenshots,
                "_inject_auth",
                AsyncMock(side_effect=RuntimeError("inject failed")),
            ),
            pytest.raises(RuntimeError, match="inject failed"),
        ):
            await capture_screenshots._create_theme_context(fake_browser, {}, dark=True)
        fake_ctx.close.assert_awaited_once()

        # _open_demo_page closes page if setting fixed clock fails.
        fake_page = MagicMock()
        fake_page.clock.set_fixed_time = AsyncMock(side_effect=RuntimeError("clock failed"))
        fake_page.close = AsyncMock()
        fake_ctx_page = MagicMock()
        fake_ctx_page.new_page = AsyncMock(return_value=fake_page)
        with pytest.raises(RuntimeError, match="clock failed"):
            async with capture_screenshots._open_demo_page(fake_ctx_page):
                pass
        fake_page.close.assert_awaited_once()

        # _drive_browser_session closes already-created contexts and browser if a later one fails.
        first_ctx = MagicMock()
        first_ctx.close = AsyncMock()
        session_browser = MagicMock()
        session_browser.close = AsyncMock()

        @asynccontextmanager
        async def _fake_pw() -> AsyncIterator[object]:
            yield object()

        with (
            patch.object(capture_screenshots, "_wait_for_ha", AsyncMock()),
            patch.object(
                capture_screenshots,
                "_complete_onboarding",
                AsyncMock(return_value={"access_token": "tok", "refresh_token": "ref"}),
            ),
            patch.object(
                capture_screenshots,
                "_launch_browser",
                AsyncMock(return_value=session_browser),
            ),
            patch.object(
                capture_screenshots,
                "_create_theme_context",
                AsyncMock(side_effect=[first_ctx, RuntimeError("dark context failed")]),
            ),
            pytest.raises(RuntimeError, match="dark context failed"),
        ):
            await capture_screenshots._drive_browser_session(
                demo_dir=Path("/nonexistent"),
                selected={"device-unit"},
                themes=(("light", False), ("dark", True)),
                lossless=True,
                responsive_dir=None,
                t_total_start=0.0,
                async_playwright_fn=_fake_pw,
            )
        first_ctx.close.assert_awaited_once()
        session_browser.close.assert_awaited_once()

        # _DemoClient.ws_command closes WS on auth failure and keeps WS open on command error.
        bad_ws = MagicMock(closed=False)
        bad_ws.receive_json = AsyncMock(return_value={"type": "unexpected"})
        bad_ws.close = AsyncMock()
        bad_session = MagicMock()
        bad_session.ws_connect = AsyncMock(return_value=bad_ws)
        client = capture_screenshots._DemoClient(session=bad_session, token="tok")
        with pytest.raises(RuntimeError, match="Unexpected WS hello"):
            await client.ws_command({"type": "ping"})
        bad_ws.close.assert_awaited_once()
        assert client._ws is None

        ok_ws = MagicMock(closed=False)
        ok_ws.send_json = AsyncMock()
        ok_ws.receive_json = AsyncMock(
            side_effect=[
                {"type": "auth_required"},
                {"type": "auth_ok"},
                {"id": 1, "success": False, "error": {"code": "no_pending"}},
                RuntimeError("socket lost"),
            ]
        )
        ok_ws.close = AsyncMock()
        ok_session = MagicMock()
        ok_session.ws_connect = AsyncMock(return_value=ok_ws)
        client2 = capture_screenshots._DemoClient(session=ok_session, token="tok")
        with pytest.raises(RuntimeError, match="WS command failed"):
            await client2.ws_command({"type": "http/config/promote"})
        # Protocol error leaves the healthy connection open for reuse.
        ok_ws.close.assert_not_awaited()
        assert client2._ws is ok_ws
        # Transport error closes and drops the broken connection.
        with pytest.raises(RuntimeError, match="socket lost"):
            await client2.ws_command({"type": "ping"})
        ok_ws.close.assert_awaited_once()
        assert client2._ws is None

    def test_webp_workers_write_atomically(self, tmp_path: Path) -> None:
        import io

        from PIL import Image

        buf = io.BytesIO()
        img = Image.new("RGB", (40, 20), color=(0x11, 0x11, 0x11))
        for x in range(40):
            for y in range(5):
                img.putpixel((x, y), (0xFF, 0xFF, 0xFF))
        img.save(buf, format="PNG")
        img.close()

        out_path = tmp_path / "sample-dark.webp"
        before, after, audit = capture_screenshots._encode_webp_and_audit_worker(
            buf.getvalue(), str(out_path), lossless=True
        )
        assert before == len(buf.getvalue())
        assert after == out_path.stat().st_size
        assert audit == ("sample-dark.webp", 40, 20, 15)
        assert not list(tmp_path.glob("*.tmp"))

        reopt_before, reopt_after, reopt_audit = (
            capture_screenshots._reoptimize_webp_and_audit_worker(str(out_path), lossless=True)
        )
        assert reopt_before == after
        assert reopt_after <= reopt_before
        assert reopt_audit == ("sample-dark.webp", 40, 20, 15)
        assert not list(tmp_path.glob("*.tmp"))


class TestIntegrationLikeBenchmark:
    @pytest.fixture(name="link")
    def link_fixture(self) -> MockModbusConnection:
        link = MockModbusConnection()
        link.for_unit(1).holding.update({43901: 2, 43902: [2, 3]})
        humidity_unit = link.for_unit(2)
        humidity_unit.holding.update(
            {
                40002: [1, 0],
                41006: 45,
                41008: 32767,
                41011: 50,
                41012: 32767,
                41020: [30, 30],
                41100: [3, 60, 0],
            }
        )
        humidity_unit.fail_read(41007, IllegalDataAddressError())
        humidity_unit.fail_read(41013, IllegalDataAddressError())
        link.for_unit(3).fail_requests(ModbusTimeoutError("silent"))
        return link

    @pytest.fixture(name="room")
    def room_fixture(self) -> RoomConfig:
        return RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)

    @pytest.fixture(name="experiment_args")
    def experiment_args_fixture(self) -> Namespace:
        return Namespace(
            mode="write_observe",
            room_index=1,
            delta=5,
            settle_seconds=0,
            poll_interval=0,
            max_polls=1,
            idle_seconds=0,
            observe_seconds=1,
            sample_interval=1,
            target=35,
            restore_target=30,
        )

    @pytest.mark.parametrize("profiles", [None, {2: "s_fc", 3: "s_plain"}])
    async def test_discovery_derives_entity_keys_from_the_selected_profile(
        self,
        link: MockModbusConnection,
        profiles: dict[int, str] | None,
    ) -> None:
        rooms = await bil.discover_rooms(_benchmark_connection(link), "mock-port", profiles)

        assert [room.slave for room in rooms] == [2, 3]
        assert [room.profile for room in rooms] == (
            ["ii_f", "ii_plain"] if profiles is None else ["s_fc", "s_plain"]
        )
        for room in rooms:
            assert room.supported_entity_keys == frozenset(
                supported_entity_keys_for_profile(room.profile)
            )

    @pytest.mark.parametrize("slave", [2, 3])
    async def test_cycle_counts_swallowed_timeouts_as_failures(
        self,
        link: MockModbusConnection,
        room: RoomConfig,
        slave: int,
    ) -> None:
        client = bil.MeltemModbusClient(link.for_unit, port="mock-port")

        samples = await bil.run_cycles(
            client, [replace(room, slave=slave)], 1, {"airflow": bil.AIRFLOW_PLAN}
        )

        assert len(samples) == 1
        assert samples[0].ok is (slave == 2)
        if slave == 3:
            assert "flow: silent" in samples[0].detail
            assert len(link.for_unit(3).read_events) == 1
        else:
            assert samples[0].detail == ""

    async def test_cycle_counts_partial_mode_failures_as_failures(
        self,
        link: MockModbusConnection,
        room: RoomConfig,
    ) -> None:
        link.for_unit(2).fail_read(REGISTER_MODE_STATUS, IllegalDataAddressError())
        client = bil.MeltemModbusClient(link.for_unit, port="mock-port")

        samples = await bil.run_cycles(client, [room], 1, {"airflow": bil.AIRFLOW_PLAN})

        assert samples[0].ok is False
        assert "flow_control:" in samples[0].detail

    @pytest.mark.parametrize("group", ["intensive", "temperature"])
    async def test_cycle_does_not_count_old_errors_from_skipped_groups(
        self,
        link: MockModbusConnection,
        room: RoomConfig,
        group: str,
    ) -> None:
        client = bil.MeltemModbusClient(link.for_unit, port="mock-port")
        state = RoomState(target_level=30).with_read_health(
            group,
            ReadHealth(
                last_attempt=datetime.now(UTC) - timedelta(minutes=1),
                consecutive_failures=3,
                last_error="old error",
            ),
        )
        read = RoomRead(state, ReadJobOutcome(attempted_groups=frozenset({"flow"})))
        with patch.object(client, "read_room", new=AsyncMock(return_value=read)):
            samples = await bil.run_cycles(client, [room], 1, {"airflow": bil.AIRFLOW_PLAN})

        assert samples[0].ok is True
        assert samples[0].detail == ""

    async def test_cycle_propagates_connection_loss(
        self,
        link: MockModbusConnection,
        room: RoomConfig,
    ) -> None:
        client = bil.MeltemModbusClient(link.for_unit, port="mock-port")
        with (
            patch.object(
                client, "read_room", new=AsyncMock(side_effect=bil.MeltemConnectionError("lost"))
            ),
            pytest.raises(bil.MeltemConnectionError, match="lost"),
        ):
            await bil.run_cycles(client, [room], 1, {"airflow": bil.AIRFLOW_PLAN})

    @pytest.mark.parametrize("mode", bil.SINGLE_ROOM_MODES)
    async def test_write_experiments_restore_after_success(
        self,
        link: MockModbusConnection,
        room: RoomConfig,
        experiment_args: Namespace,
        mode: str,
    ) -> None:
        experiment_args.mode = mode
        client = bil.MeltemModbusClient(link.for_unit, port="mock-port")
        baseline = RoomState(target_level=30)
        with (
            patch.object(
                client,
                "read_room_state",
                new=AsyncMock(side_effect=[baseline, RoomState(target_level=35), baseline]),
            ),
            patch.object(bil, "_timed_write", new=AsyncMock(wraps=bil._timed_write)) as write,
            patch.object(bil, "_observe", new=AsyncMock()),
            patch.object(asyncio, "sleep", new=AsyncMock()),
        ):
            await bil.run_mode(experiment_args, client, [room])

        assert [call.args[2:4] for call in write.call_args_list] == [(35, "write"), (30, "restore")]

    @pytest.mark.parametrize("mode", bil.SINGLE_ROOM_MODES)
    @pytest.mark.parametrize(
        ("error_type", "message"),
        [(RuntimeError, "observation failed"), (asyncio.CancelledError, "cancelled")],
    )
    async def test_write_experiments_restore_after_failure_or_cancellation(
        self,
        link: MockModbusConnection,
        room: RoomConfig,
        experiment_args: Namespace,
        mode: str,
        error_type: type[BaseException],
        message: str,
    ) -> None:
        experiment_args.mode = mode
        error = error_type(message)
        client = bil.MeltemModbusClient(link.for_unit, port="mock-port")
        baseline = RoomState(target_level=30)
        with (
            patch.object(
                client, "read_room_state", new=AsyncMock(side_effect=[baseline, error, baseline])
            ),
            patch.object(bil, "_timed_write", new=AsyncMock(wraps=bil._timed_write)) as write,
            patch.object(bil, "_observe", new=AsyncMock(side_effect=error)),
            patch.object(asyncio, "sleep", new=AsyncMock()),
            pytest.raises(error_type, match=message),
        ):
            await bil.run_mode(experiment_args, client, [room])

        assert [call.args[2:4] for call in write.call_args_list] == [(35, "write"), (30, "restore")]

    @pytest.mark.parametrize("mode", bil.SINGLE_ROOM_MODES)
    async def test_write_experiments_restore_after_the_initial_write_fails(
        self,
        link: MockModbusConnection,
        room: RoomConfig,
        experiment_args: Namespace,
        mode: str,
    ) -> None:
        experiment_args.mode = mode
        client = bil.MeltemModbusClient(link.for_unit, port="mock-port")
        with (
            patch.object(
                client, "read_room_state", new=AsyncMock(return_value=RoomState(target_level=30))
            ),
            patch.object(
                bil,
                "_timed_write",
                new=AsyncMock(side_effect=[bil.MeltemConnectionError("write failed"), None]),
            ) as write,
            patch.object(asyncio, "sleep", new=AsyncMock()),
            pytest.raises(bil.MeltemConnectionError, match="write failed"),
        ):
            await bil.run_mode(experiment_args, client, [room])

        assert [call.args[2:4] for call in write.call_args_list] == [(35, "write"), (30, "restore")]

    @pytest.mark.parametrize("phase_failed", [False, True])
    async def test_restore_errors_are_reported_without_masking_the_original_failure(
        self,
        link: MockModbusConnection,
        room: RoomConfig,
        experiment_args: Namespace,
        capsys: pytest.CaptureFixture[str],
        phase_failed: bool,
    ) -> None:
        client = bil.MeltemModbusClient(link.for_unit, port="mock-port")
        original_error = RuntimeError("observation failed") if phase_failed else None
        with (
            patch.object(
                bil,
                "_timed_write",
                new=AsyncMock(side_effect=[None, RuntimeError("restore failed")]),
            ),
            patch.object(bil, "_observe", new=AsyncMock(side_effect=original_error)),
            patch.object(asyncio, "sleep", new=AsyncMock()),
            pytest.raises(
                RuntimeError, match="observation failed" if phase_failed else "restore failed"
            ),
        ):
            await bil.run_mode(experiment_args, client, [room])

        assert "ERROR: restoring airflow of slave 2 failed: RuntimeError: restore failed" in (
            capsys.readouterr().out
        )

    def test_defaults_follow_the_integration(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(sys, "argv", ["benchmark_integration_like"])

        args = bil.parse_args()

        assert args.gap == REQUEST_GAP_SECONDS
        assert args.rate == DEFAULT_MAX_REQUESTS_PER_SECOND

    @pytest.mark.parametrize(
        "bad_args",
        [
            ["--mode", "write_refresh"],
            ["--gap", "-0.1"],
            ["--rate", "-1"],
            ["--cycles", "0"],
            ["--max-polls", "0"],
            ["--sample-interval", "0"],
            ["--idle-seconds", "-1"],
        ],
    )
    def test_parse_args_rejects_invalid_options(
        self, monkeypatch: pytest.MonkeyPatch, bad_args: list[str]
    ) -> None:
        monkeypatch.setattr(sys, "argv", ["benchmark_integration_like", *bad_args])
        with pytest.raises(SystemExit):
            bil.parse_args()

    def test_parse_profile_validates_format_and_known_profiles(self) -> None:
        assert bil.parse_profile("2=ii_plain") == (2, "ii_plain")
        assert bil.parse_profile("3=s_plain") == (3, "s_plain")
        assert bil.parse_profile("247=ii_fc_voc") == (247, "ii_fc_voc")
        for bad in (
            "3",
            "abc=s_plain",
            "3=unknown_profile",
            "3=",
            "3=s_plain=extra",
            "=ii_plain",
            "-2=ii_plain",
            "+2=ii_plain",
            "²=ii_plain",
            "٣=ii_plain",
            f"{'9' * 5000}=ii_plain",
        ):
            with pytest.raises(ArgumentTypeError):
                bil.parse_profile(bad)
        for out_of_range in ("0=ii_plain", "1=ii_plain", "248=ii_plain"):
            with pytest.raises(ArgumentTypeError, match="between 2 and 247"):
                bil.parse_profile(out_of_range)

    @pytest.mark.parametrize(
        "port",
        ["/dev/ttyACM0", "tcp://192.168.1.50:502", "socket://192.168.1.50:5020"],
    )
    async def test_discover_rooms_wraps_open_and_probe_connection_errors(
        self,
        link: MockModbusConnection,
        port: str,
    ) -> None:
        with (
            patch.object(
                _integration,
                "discover_gateway_nodes",
                new=AsyncMock(side_effect=bil.MeltemConnectionError("refused")),
            ),
            pytest.raises(
                _link.LinkOpenError,
                match=f"could not open gateway connection on {port}",
            ) as open_err,
        ):
            await _integration.discover_rooms(_benchmark_connection(link), port)
        assert "serial connection" not in str(open_err.value)

        with (
            patch.object(_integration, "discover_gateway_nodes", new=AsyncMock(return_value=[2])),
            patch.object(
                _integration,
                "detect_slave_details",
                new=AsyncMock(side_effect=bil.MeltemConnectionError("socket closed")),
            ),
            pytest.raises(
                _link.LinkOpenError,
                match=f"lost gateway connection on {port} while probing slave 2",
            ),
        ):
            await _integration.discover_rooms(_benchmark_connection(link), port)

    async def test_discover_rooms_rejects_invalid_gap_and_profile_overrides(
        self, link: MockModbusConnection
    ) -> None:
        for bad_gap in (-0.1, float("nan"), float("inf")):
            with pytest.raises(ValueError, match="gap must be a finite number >= 0"):
                await _integration.discover_rooms(
                    _benchmark_connection(link), "mock-port", gap=bad_gap
                )
        for bad_slave in (0, 1, 248):
            with pytest.raises(ValueError, match="between 2 and 247"):
                await _integration.discover_rooms(
                    _benchmark_connection(link), "mock-port", {bad_slave: "ii_plain"}
                )
        with pytest.raises(ValueError, match="unknown profile"):
            await _integration.discover_rooms(
                _benchmark_connection(link), "mock-port", {2: "unknown_profile"}
            )
        assert link.for_unit(1).read_events == []

    def test_print_rooms_and_package_stub_preserve_existing_package(
        self,
        capsys: pytest.CaptureFixture[str],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        _integration.print_rooms([])
        assert capsys.readouterr().out == "rooms:\n  (none)\n"

        _integration.print_rooms(
            (
                RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2),
                RoomConfig(
                    key="unit_2",
                    name="Unit 2",
                    profile="ii_f",
                    slave=3,
                    preview="ID 1 | humidity",
                ),
            )
        )
        assert capsys.readouterr().out == (
            "rooms:\n  1: slave 2 ii_plain\n  2: slave 3 ii_f (ID 1 | humidity)\n"
        )

        existing = sys.modules[_integration.PACKAGE]
        monkeypatch.setattr(existing, "__path__", ["/sentinel"])
        _integration._install_package_stub()
        assert sys.modules[_integration.PACKAGE] is existing
        assert list(existing.__path__) == ["/sentinel"]

    @pytest.mark.parametrize(
        ("rooms", "room_index", "expected_error"),
        [
            ([], 1, "no rooms discovered on the gateway"),
            (
                [RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)],
                2,
                "--room-index must be between 1 and 1",
            ),
        ],
        ids=("no-rooms", "index-out-of-range"),
    )
    async def test_main_rejects_invalid_room_index_and_closes_connection(
        self,
        capsys: pytest.CaptureFixture[str],
        rooms: list[RoomConfig],
        room_index: int,
        expected_error: str,
    ) -> None:
        connection = MockModbusConnection()
        with (
            patch.object(
                sys,
                "argv",
                [
                    "benchmark_integration_like",
                    "--mode",
                    "write_refresh",
                    "--room-index",
                    str(room_index),
                ],
            ),
            patch.object(bil, "open_connection", return_value=connection),
            patch.object(connection, "close", new=AsyncMock()) as close,
            patch.object(bil, "discover_rooms", new=AsyncMock(return_value=rooms)),
        ):
            assert await bil.main() == 2

        assert expected_error in capsys.readouterr().out
        close.assert_awaited_once()

    @pytest.mark.parametrize(
        ("state", "expected"),
        [
            (RoomState(target_level=0, supply_air_flow=12), 0),
            (RoomState(target_level=40, supply_air_flow=38), 40),
            (RoomState(supply_air_flow=38), 38),
        ],
        ids=("off-target", "target", "measured-only"),
    )
    def test_airflow_keeps_a_target_of_zero(self, state: RoomState, expected: int) -> None:
        assert bil._airflow(state) == expected

    async def test_raw_snapshots_share_the_client_read_quarantine(
        self, link: MockModbusConnection, room: RoomConfig
    ) -> None:
        client = bil.MeltemModbusClient(link.for_unit, port="mock-port")
        unit = link.for_unit(room.slave)
        unit.fail_read(REGISTER_MODE_STATUS, ModbusTimeoutError("late reply pending"))
        await client.read_room(room, RoomState(), bil.AIRFLOW_PLAN)
        reads_before = len(unit.read_events)

        snapshot = await _link.read_or_none(client.unit_for(room.slave), 41020, 2)

        # A raw read must not pick up the late reply of the unanswered request.
        assert snapshot is None
        assert len(unit.read_events) == reads_before

    def test_parse_args_validates_numeric_bounds_and_non_finite_values(self) -> None:
        parsed = bil.parse_args(
            [
                "--mode",
                "write_observe",
                "--room-index",
                "1",
                "--gap",
                "1e-2",
                "--rate",
                "0",
                "--delta",
                "-20",
                "--settle-seconds",
                "0",
                "--poll-interval",
                ".5",
                "--max-polls",
                "3",
                "--idle-seconds",
                "0",
                "--observe-seconds",
                "0",
                "--sample-interval",
                "0.5",
                "--target",
                "0",
                "--restore-target",
                "0",
            ]
        )
        assert parsed.room_index == 1
        assert parsed.gap == 0.01
        assert parsed.rate == 0.0
        assert parsed.delta == -20
        assert parsed.poll_interval == 0.5
        assert parsed.target == 0
        assert parsed.restore_target == 0

        assert bil.parse_args(["--delta", "+4"]).delta == 4
        assert bil.parse_args(["--delta", "-0"]).delta == 0

        float_flags = (
            "--gap",
            "--rate",
            "--settle-seconds",
            "--poll-interval",
            "--idle-seconds",
            "--observe-seconds",
            "--sample-interval",
        )
        for flag in float_flags:
            for bad_float in (
                "nan",
                "NaN",
                "inf",
                "+inf",
                "-inf",
                "Infinity",
                "1e999",
                "-0.0",
                "-0.1",
                "+0.1",
                "1_0",
                "٢",
                "abc",
                "",
            ):
                with pytest.raises(SystemExit) as exit_info:
                    bil.parse_args([f"{flag}={bad_float}"])
                assert exit_info.value.code == 2

        for bad_args in (
            ["--sample-interval", "0"],
            ["--sample-interval", "1e-999"],
            ["--rate", "1e-320"],
            ["--observe-seconds", "1e308", "--sample-interval", "1e-10"],
            ["--room-index", "0"],
            ["--room-index", "-1"],
            ["--room-index", "+1"],
            ["--room-index", "1_0"],
            ["--cycles", "-1"],
            ["--cycles", "+2"],
            ["--cycles", "1_0"],
            ["--cycles", "٢"],
            ["--cycles", "9" * 5000],
            ["--max-polls", "-1"],
            ["--max-polls", "1.5"],
            ["--target", "-1"],
            ["--target", "+10"],
            ["--target", "1_0"],
            ["--restore-target", "-1"],
            ["--restore-target", "9" * 5000],
            ["--delta", "1.5"],
            ["--delta", "1_0"],
            ["--delta", "-1_0"],
            ["--delta", "٢"],
            ["--delta", "--4"],
            ["--delta", "9" * 5000],
        ):
            with pytest.raises(SystemExit) as exit_info:
                bil.parse_args(bad_args)
            assert exit_info.value.code == 2

        for parser_fn in (
            bil._parse_positive_int,
            bil._parse_non_negative_int,
            bil._parse_signed_int,
            bil._parse_non_negative_float,
            bil._parse_positive_float,
        ):
            with pytest.raises(ArgumentTypeError):
                parser_fn(cast(str, None))

    @pytest.mark.parametrize(
        "fatal_error",
        [
            ModbusConnectionError("port gone"),
            _link.ForbiddenReadError("setup block"),
            _link.ForbiddenWriteError("bus config"),
        ],
    )
    async def test_cycle_propagates_fatal_errors_formats_empty_error_and_validates_inputs(
        self,
        link: MockModbusConnection,
        room: RoomConfig,
        fatal_error: Exception,
    ) -> None:
        client = bil.MeltemModbusClient(link.for_unit, port="mock-port")
        with (
            patch.object(client, "read_room", new=AsyncMock(side_effect=fatal_error)),
            pytest.raises(type(fatal_error)),
        ):
            await bil.run_cycles(client, [room], 1, {"airflow": bil.AIRFLOW_PLAN})

        with patch.object(client, "read_room", new=AsyncMock(side_effect=RuntimeError())):
            samples = await bil.run_cycles(client, [room], 1, {"airflow": bil.AIRFLOW_PLAN})
        assert len(samples) == 1
        assert samples[0].ok is False
        assert samples[0].detail == "RuntimeError"

        with pytest.raises(ValueError, match="rooms must not be empty"):
            await bil.run_cycles(client, [], 1, {"airflow": bil.AIRFLOW_PLAN})
        with pytest.raises(ValueError, match="plans must not be empty"):
            await bil.run_cycles(client, [room], 1, {})
        for bad_cycles in (0, -1, True):
            with pytest.raises(ValueError, match="cycles"):
                await bil.run_cycles(client, [room], bad_cycles, {"airflow": bil.AIRFLOW_PLAN})

    async def test_run_mode_validates_mode_and_room_index_and_runs_cycle_modes(
        self,
        link: MockModbusConnection,
        room: RoomConfig,
        experiment_args: Namespace,
    ) -> None:
        client = bil.MeltemModbusClient(link.for_unit, port="mock-port")

        written: list[WriteEvent] = []
        link.for_unit(room.slave).on_write(written.append)

        bad_mode_args = Namespace(**{**vars(experiment_args), "mode": "typo"})
        with pytest.raises(ValueError, match="Unknown mode 'typo'"):
            await bil.run_mode(bad_mode_args, client, [room])

        with pytest.raises(ValueError, match="rooms must not be empty"):
            await bil.run_mode(experiment_args, client, [])

        for bad_index in (0, -1, 2, None, True):
            bad_idx_args = Namespace(**{**vars(experiment_args), "room_index": bad_index})
            with pytest.raises(ValueError, match="room_index"):
                await bil.run_mode(bad_idx_args, client, [room])

        # Ensure nothing was written to the unit during rejected calls.
        assert written == []

        for cycle_mode in ("full", "scheduler"):
            cycle_args = Namespace(mode=cycle_mode, cycles=1)
            samples = await bil.run_mode(cycle_args, client, [room])
            expected_count = 1 if cycle_mode == "full" else len(bil.SCHEDULER_PLANS)
            assert len(samples) == expected_count

    async def test_write_refresh_ignores_stale_baseline_clamps_target_and_skips_trailing_sleep(
        self,
        link: MockModbusConnection,
    ) -> None:
        s_room = RoomConfig(key="unit_1", name="Unit 1", profile="s_plain", slave=2)
        client = bil.MeltemModbusClient(link.for_unit, port="mock-port")
        seen_previous_states: list[RoomState | None] = []

        async def _fake_read_room_state(
            _room: RoomConfig,
            previous_state: RoomState | None = None,
            _plan: object = None,
        ) -> RoomState:
            seen_previous_states.append(previous_state)
            call_num = len(seen_previous_states)
            if call_num == 1:
                return RoomState(target_level=90)
            if call_num == 2:
                return RoomState(target_level=97)
            # Simulate read timeout / empty readback during post_restore.
            return RoomState() if previous_state is None else previous_state

        with (
            patch.object(client, "read_room_state", side_effect=_fake_read_room_state),
            patch.object(bil, "_timed_write", new=AsyncMock()) as write_mock,
            patch.object(asyncio, "sleep", new=AsyncMock()) as sleep_mock,
            pytest.raises(RuntimeError, match="post_restore did not reach expected airflow 90"),
        ):
            await bil.run_write_refresh(
                client,
                s_room,
                delta=10,
                settle_seconds=0.0,
                poll_interval=0.5,
                max_polls=2,
            )

        # Target was clamped to M-WRG-S max (97), not 100.
        assert [call.args[2:4] for call in write_mock.call_args_list] == [
            (97, "write"),
            (90, "restore"),
        ]
        # Every post-write / post-restore poll started from a fresh empty RoomState.
        assert all(state == RoomState() for state in seen_previous_states)
        # settle_seconds=0 was skipped; post_restore failed on attempts 1 and 2, sleeping once.
        assert [call.args for call in sleep_mock.await_args_list] == [(0.5,)]

        # Positive settle_seconds sleeps once per write phase.
        with (
            patch.object(
                client,
                "read_room_state",
                new=AsyncMock(
                    side_effect=[
                        RoomState(target_level=30),
                        RoomState(target_level=35),
                        RoomState(target_level=30),
                    ]
                ),
            ),
            patch.object(bil, "_timed_write", new=AsyncMock()),
            patch.object(asyncio, "sleep", new=AsyncMock()) as settle_sleep,
        ):
            await bil.run_write_refresh(
                client, s_room, delta=5, settle_seconds=1.5, poll_interval=0.5, max_polls=1
            )
        assert [call.args for call in settle_sleep.await_args_list] == [(1.5,), (1.5,)]

        # Unreadable baseline fails cleanly before writing.
        with (
            patch.object(client, "read_room_state", new=AsyncMock(return_value=RoomState())),
            pytest.raises(RuntimeError, match="Could not determine baseline airflow"),
        ):
            await bil.run_write_refresh(
                client, s_room, delta=5, settle_seconds=0.0, poll_interval=0.0, max_polls=1
            )

        # Invalid runtime parameters fail before touching the gateway.
        reads_before = len(link.for_unit(s_room.slave).read_events)
        bad_refresh_cases: tuple[tuple[int, float, float, int], ...] = (
            (cast(int, True), 0.0, 0.0, 1),
            (4, float("nan"), 0.0, 1),
            (4, 0.0, float("inf"), 1),
            (4, 0.0, 0.0, 0),
        )
        for bad_delta, bad_settle, bad_poll, bad_max_polls in bad_refresh_cases:
            with pytest.raises(ValueError):
                await bil.run_write_refresh(
                    client, s_room, bad_delta, bad_settle, bad_poll, bad_max_polls
                )
        assert len(link.for_unit(s_room.slave).read_events) == reads_before

    async def test_observe_and_write_modes_validate_params_and_handle_empty_or_none_reads(
        self,
        link: MockModbusConnection,
        room: RoomConfig,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        class _EmptyReader:
            async def read_holding_registers(self, _address: int, _count: int) -> list[int]:
                return []

            async def read_input_registers(self, _address: int, _count: int) -> list[int]:
                return []

        assert await bil._read_single(_EmptyReader(), 41120) is None

        samples: list[_link.Sample] = []
        values = iter(([30, 30], None))
        with patch.object(asyncio, "sleep", new=AsyncMock()) as sleep_mock:
            await bil._observe(samples, 2, AsyncMock(side_effect=lambda: next(values)), 2.0, 1.0)
        assert [sample.ok for sample in samples] == [True, False]
        assert sleep_mock.await_count == 2
        observe_out = capsys.readouterr().out
        assert "observe_1" in observe_out and "OK" in observe_out
        assert "observe_2" in observe_out and "ERR" in observe_out

        for bad_obs, bad_int in (
            (float("nan"), 1.0),
            (float("inf"), 1.0),
            (-1.0, 1.0),
            (1.0, 0.0),
            (1.0, float("nan")),
            (1.0, float("inf")),
            (1e308, 1e-10),
        ):
            with pytest.raises(ValueError):
                await bil._observe([], 2, AsyncMock(return_value=1), bad_obs, bad_int)

        client = bil.MeltemModbusClient(link.for_unit, port="mock-port")
        # run_write_idle_check skips zero-second idle sleep and rejects invalid params before I/O.
        with (
            patch.object(
                client, "read_room_state", new=AsyncMock(return_value=RoomState(target_level=95))
            ),
            patch.object(bil, "_timed_write", new=AsyncMock()) as idle_write,
            patch.object(asyncio, "sleep", new=AsyncMock()) as idle_sleep,
        ):
            await bil.run_write_idle_check(client, room, delta=10, idle_seconds=0.0)
        assert [call.args[2:4] for call in idle_write.call_args_list] == [
            (100, "write"),
            (95, "restore"),
        ]
        # Only the restore settle sleep ran, not the 0s idle wait.
        assert [call.args for call in idle_sleep.await_args_list] == [(5.0,)]

        # Positive idle_seconds sleeps before read_after_idle and before read_after_restore.
        with (
            patch.object(
                client, "read_room_state", new=AsyncMock(return_value=RoomState(target_level=30))
            ),
            patch.object(bil, "_timed_write", new=AsyncMock()),
            patch.object(asyncio, "sleep", new=AsyncMock()) as nonzero_idle_sleep,
        ):
            await bil.run_write_idle_check(client, room, delta=5, idle_seconds=12.0)
        assert [call.args for call in nonzero_idle_sleep.await_args_list] == [(12.0,), (5.0,)]

        with pytest.raises(ValueError, match="idle_seconds"):
            await bil.run_write_idle_check(client, room, delta=5, idle_seconds=float("inf"))

        # run_write_observe rejects invalid params before I/O and errors on unreadable flow block.
        with pytest.raises(ValueError, match="observe_seconds"):
            await bil.run_write_observe(
                client, room, delta=5, observe_seconds=float("nan"), sample_interval=1.0
            )
        link.for_unit(room.slave).fail_read(41020, IllegalDataAddressError())
        with pytest.raises(RuntimeError, match="Could not determine baseline airflow"):
            await bil.run_write_observe(
                client, room, delta=5, observe_seconds=1.0, sample_interval=1.0
            )

        # run_airflow_long_observe rejects negative targets and marks None flow read as failed.
        with pytest.raises(ValueError, match="target"):
            await bil.run_airflow_long_observe(client, room, -1, 1.0, 1.0, 30)
        with pytest.raises(ValueError, match="restore_target"):
            await bil.run_airflow_long_observe(client, room, 10, 1.0, 1.0, -1)
        with (
            patch.object(bil, "_timed_write", new=AsyncMock()),
            patch.object(asyncio, "sleep", new=AsyncMock()),
        ):
            long_samples = await bil.run_airflow_long_observe(client, room, 10, 1.0, 1.0, 30)
        assert len(long_samples) == 1
        assert long_samples[0].ok is False

    async def test_main_runs_end_to_end_rejects_empty_rooms_and_suppresses_close_error(
        self,
        link: MockModbusConnection,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        # Empty discovery fails with exit code 2 in cycle modes too, without resolving link params.
        empty_conn = MockModbusConnection()
        with (
            patch.object(bil, "open_connection", return_value=empty_conn),
            patch.object(empty_conn, "close", new=AsyncMock()) as close_empty,
            patch.object(bil, "discover_rooms", new=AsyncMock(return_value=[])),
            patch.object(bil, "resolve_link_params") as resolve_mock,
        ):
            assert await bil.main(["--mode", "scheduler", "--cycles", "1"]) == 2
        assert "ERROR: no rooms discovered on the gateway" in capsys.readouterr().out
        close_empty.assert_awaited_once()
        resolve_mock.assert_not_called()

        # Successful scheduler run prints header without trailing req/s on unlimited rate.
        room = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
        with (
            patch.object(bil, "open_connection", return_value=link),
            patch.object(link, "close", new=AsyncMock()) as close_ok,
            patch.object(bil, "discover_rooms", new=AsyncMock(return_value=[room])),
            patch.object(bil, "resolve_link_params", wraps=bil.resolve_link_params) as resolve_spy,
        ):
            assert (
                await bil.main(
                    ["--mode", "scheduler", "--cycles", "1", "--gap", "0", "--rate", "0"]
                )
                == 0
            )
        out = capsys.readouterr().out
        assert "mode: scheduler" in out
        assert "rate: unlimited\n" in out
        assert "cycles: 1\n" in out
        assert "timeout: 0.8s\n" in out
        close_ok.assert_awaited_once()
        resolve_spy.assert_called_once_with(_link.DEFAULT_PORT)

        # Single-room mode omits unused cycles header and suppresses close errors on failure.
        with (
            patch.object(bil, "open_connection", return_value=link),
            patch.object(
                link, "close", new=AsyncMock(side_effect=ModbusConnectionError("port gone"))
            ) as close_fail,
            patch.object(bil, "discover_rooms", new=AsyncMock(return_value=[room])),
            patch.object(bil, "run_mode", new=AsyncMock(side_effect=RuntimeError("boom"))),
            pytest.raises(RuntimeError, match="boom"),
        ):
            await bil.main(["--mode", "write_observe", "--room-index", "1"])
        single_out = capsys.readouterr().out
        assert "mode: write_observe" in single_out
        assert "cycles:" not in single_out
        close_fail.assert_awaited_once()


def test_benchmark_runs_without_home_assistant() -> None:
    """The tool brings its own Home Assistant stub; pytest always has the real one loaded."""

    result = subprocess.run(
        [
            sys.executable,
            "-c",
            "import sys, runpy; sys.argv = ['benchmark_integration_like', '--help'];"
            "sys.modules['homeassistant'] = None;"
            "runpy.run_module('tools.benchmark_integration_like', run_name='__main__')",
        ],
        cwd=_REPO_ROOT,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )

    assert result.returncode == 0, result.stderr
    assert "--rate" in result.stdout


class TestRawRequests:
    @pytest.mark.parametrize(
        "failed_addresses",
        [(), (REGISTER_MODE_STATUS,), (41020,), (REGISTER_MODE_STATUS, 41020)],
        ids=("success", "first-fails", "second-fails", "all-fail"),
    )
    async def test_exit_code_reports_any_failed_request(
        self, failed_addresses: tuple[int, ...], capsys: pytest.CaptureFixture[str]
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding.update({REGISTER_MODE_STATUS: [3, 60, 0], 41020: [30, 30]})
        for address in failed_addresses:
            unit.fail_read(
                address,
                ModbusTimeoutError("timeout")
                if address == REGISTER_MODE_STATUS
                else IllegalDataAddressError(),
            )

        with (
            patch.object(raw_requests, "open_link", _fake_open_link(link)),
            patch.object(
                sys,
                "argv",
                [
                    "raw_requests",
                    "--slave",
                    "2",
                    "--read",
                    f"{REGISTER_MODE_STATUS}:3",
                    "--read",
                    "41020:2",
                    "--rounds",
                    "2",
                ],
            ),
        ):
            assert await raw_requests.main() == (1 if failed_addresses else 0)

        output = capsys.readouterr().out
        summary = output.split("summary:\n", 1)[1]
        for line, address in zip(summary.splitlines(), (REGISTER_MODE_STATUS, 41020), strict=True):
            assert f"ok={0 if address in failed_addresses else 2}/2" in line
        if REGISTER_MODE_STATUS in failed_addresses:
            assert "ModbusTimeoutError=2" in summary
        if 41020 in failed_addresses:
            assert "IllegalDataAddressError=2" in summary

    async def test_duplicate_reads_keep_separate_tallies_and_propagate_link_loss(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        link = MockModbusConnection()
        link.for_unit(2).holding[41020] = [30, 30]

        with (
            patch.object(raw_requests, "open_link", _fake_open_link(link)),
            patch.object(
                sys,
                "argv",
                ["raw_requests", "--slave", "2", "--read", "41020:2", "--read", "41020:2"],
            ),
        ):
            assert await raw_requests.main() == 0

        summary_lines = capsys.readouterr().out.split("summary:\n", 1)[1].splitlines()
        assert len(summary_lines) == 2
        assert all("ok=1/1" in line for line in summary_lines)

        link.for_unit(2).fail_read(41020, ModbusConnectionError("gone"))
        with (
            patch.object(raw_requests, "open_link", _fake_open_link(link)),
            patch.object(sys, "argv", ["raw_requests", "--slave", "2", "--read", "41020:2"]),
            pytest.raises(ModbusConnectionError),
        ):
            await raw_requests.main()

    async def test_input_registers_optional_functions_defaults_and_cli_bounds(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.input[41020] = [11, 22]
        unit.holding[42000] = [55, 20, 70]
        unit.set_response("diagnostics", 0x1234)
        unit.set_response("report_server_id", b"meltem")
        unit.set_response("read_device_identification", {0: b"Meltem"})

        with (
            patch.object(raw_requests, "open_link", _fake_open_link(link)),
            patch.object(
                sys,
                "argv",
                [
                    "raw_requests",
                    "--slave",
                    "2",
                    "--read",
                    "input:41020:2",
                    "--read",
                    "42000-42002",
                    "--diagnostics",
                    "--server-id",
                    "--device-id",
                ],
            ),
        ):
            assert await raw_requests.main() == 0

        out = capsys.readouterr().out
        assert "in 41020 x2" in out and "[11, 22]" in out
        assert "42000 x3" in out and "[55, 20, 70]" in out
        assert "diag 0x1234" in out and "4660 (0x1234)" in out
        assert "server id" in out and "b'meltem'" in out
        assert "device id" in out and "b'Meltem'" in out

        default_reqs = raw_requests.build_requests(
            Namespace(reads=[], diagnostics=False, server_id=False, device_id=False)
        )
        assert len(default_reqs) == len(raw_requests.DEFAULT_READS)
        assert len(
            raw_requests.build_requests(
                Namespace(reads=None, diagnostics=False, server_id=False, device_id=False)
            )
        ) == len(raw_requests.DEFAULT_READS)

        for bad_args in (["--rounds", "0"], ["--interval", "-0.1"]):
            with (
                patch.object(sys, "argv", ["raw_requests", "--slave", "2", *bad_args]),
                pytest.raises(SystemExit),
            ):
                raw_requests.parse_args()

    @pytest.mark.parametrize(
        ("spec", "expected_label", "expected_span"),
        [
            ("41020:2", "41020 x2", (41020, 2)),
            (" 41020:2 ", "41020 x2", (41020, 2)),
            ("41000-41124", "41000 x125", (41000, 125)),
            ("input:41020:2", "in 41020 x2", (41020, 2)),
            (" input:41020:2 ", "in 41020 x2", (41020, 2)),
            ("INPUT:41020-41021", "in 41020 x2", (41020, 2)),
            ("0:125", "0 x125", (0, 125)),
            ("65535:1", "65535 x1", (65535, 1)),
        ],
    )
    def test_parse_read_accepts_valid_specs(
        self, spec: str, expected_label: str, expected_span: tuple[int, int]
    ) -> None:
        request = raw_requests.parse_read(spec)
        assert request.label == expected_label
        assert request.read_span == expected_span

    @pytest.mark.parametrize(
        "bad_spec",
        [
            "",
            "input:",
            "input: 41020:2",
            "input:\t41020:2",
            "41000:126",
            "41000-41125",
            "input:41000:126",
            "41000:0",
            "41020-41010",
            "65535:2",
            "١٠:٢",
            "41_020:2",
            "-1:2",
            "+1:2",
        ],
    )
    def test_parse_read_rejects_invalid_and_oversized_specs(self, bad_spec: str) -> None:
        with pytest.raises(ArgumentTypeError):
            raw_requests.parse_read(bad_spec)

    def test_parsers_reject_non_string_values(self) -> None:
        with pytest.raises(ArgumentTypeError):
            raw_requests.parse_read(cast(str, 123))
        with pytest.raises(ArgumentTypeError):
            raw_requests.parse_rounds(cast(str, 2))
        with pytest.raises(ArgumentTypeError):
            raw_requests.parse_interval(cast(str, 1.0))

    @pytest.mark.parametrize(
        ("argv", "expected_rounds", "expected_interval"),
        [
            (["--slave", "2"], 1, 0.0),
            (["--slave", "2", "--rounds", " 5 ", "--interval", "0"], 5, 0.0),
            (["--slave", "2", "--interval", "0.5"], 1, 0.5),
            (["--slave", "2", "--interval", ".5"], 1, 0.5),
            (["--slave", "2", "--interval", " 2.5 "], 1, 2.5),
            (["--slave", "2", "--interval", "1e-1"], 1, 0.1),
            (["--slave", "2", "--interval", "1e2"], 1, 100.0),
        ],
    )
    def test_parse_args_accepts_valid_rounds_and_intervals(
        self, argv: list[str], expected_rounds: int, expected_interval: float
    ) -> None:
        args = raw_requests.parse_args(argv)
        assert args.rounds == expected_rounds
        assert args.interval == expected_interval

    @pytest.mark.parametrize(
        "bad_args",
        [
            ["--rounds", "0"],
            ["--rounds", "-1"],
            ["--rounds", "+2"],
            ["--rounds", "1_0"],
            ["--rounds", "٢"],
            ["--rounds", "²"],
            ["--rounds", "1.5"],
            ["--rounds", "abc"],
            ["--rounds", ""],
            ["--interval", "-0.1"],
            ["--interval=-0.0"],
            ["--interval=-0"],
            ["--interval", "+1"],
            ["--interval", "nan"],
            ["--interval", "NaN"],
            ["--interval", "inf"],
            ["--interval", "+inf"],
            ["--interval=-inf"],
            ["--interval", "Infinity"],
            ["--interval", "1e309"],
            ["--interval", "1_0"],
            ["--interval", "1_0.5"],
            ["--interval", "١.٥"],
            ["--interval", "٢"],
            ["--interval", "abc"],
            ["--interval", ""],
            ["--interval", "   "],
            ["--read", "41000:126"],
        ],
    )
    def test_parse_args_rejects_invalid_numeric_and_read_flags(self, bad_args: list[str]) -> None:
        with pytest.raises(SystemExit):
            raw_requests.parse_args(["--slave", "2", *bad_args])

    @pytest.mark.parametrize("bad_slave", ["0", "248", "-1", "+2", "1_0", "٢"])
    def test_parse_args_rejects_invalid_slave_addresses(self, bad_slave: str) -> None:
        with pytest.raises(SystemExit):
            raw_requests.parse_args(["--slave", bad_slave])

    @pytest.mark.parametrize(
        "read_args",
        [
            ["--read", "43901:1", "--read", "41030:10"],
            ["--read", "input:41050:4"],
        ],
        ids=("holding-after-allowed", "input-in-setup-block"),
    )
    async def test_forbidden_gateway_read_aborts_before_opening_link(
        self, read_args: list[str]
    ) -> None:
        link = MockModbusConnection()
        opened_ports: list[str] = []
        with (
            patch.object(
                raw_requests,
                "open_link",
                _fake_open_link(link, opened_ports=opened_ports),
            ),
            pytest.raises(_link.ForbiddenReadError, match="41030..41098"),
        ):
            await raw_requests.main(["--slave", "1", *read_args])
        assert opened_ports == []
        assert link.for_unit(1).read_events == []

    async def test_interval_sleep_skipped_when_zero_and_used_between_rounds(self) -> None:
        link = MockModbusConnection()
        link.for_unit(2).holding[41020] = [30, 30]

        with (
            patch.object(raw_requests, "open_link", _fake_open_link(link)),
            patch.object(raw_requests, "sleep_interval", AsyncMock()) as sleep_mock,
        ):
            assert (
                await raw_requests.main(["--slave", "2", "--read", "41020:2", "--rounds", "3"]) == 0
            )
        sleep_mock.assert_not_awaited()

        with (
            patch.object(raw_requests, "open_link", _fake_open_link(link)),
            patch.object(raw_requests, "sleep_interval", AsyncMock()) as sleep_mock,
        ):
            assert (
                await raw_requests.main(
                    ["--slave", "2", "--read", "41020:2", "--rounds", "3", "--interval", "1.5"]
                )
                == 0
            )
        assert sleep_mock.await_count == 2
        assert all(call.args[1] == 1.5 for call in sleep_mock.await_args_list)

    async def test_formatting_empty_error_bool_result_and_sorted_summary_errors(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        assert raw_requests._format_result(True) == "True"
        assert raw_requests._format_result(False) == "False"
        assert raw_requests._format_result(0x1234) == "4660 (0x1234)"
        assert raw_requests._format_error(ModbusTimeoutError()) == "ModbusTimeoutError"
        assert raw_requests._format_error(ModbusTimeoutError("slow")) == "ModbusTimeoutError: slow"

        link = MockModbusConnection()
        unit = link.for_unit(2)
        errors_iter = iter((ModbusTimeoutError(), IllegalDataAddressError()))

        async def _flaky_read(address: int, count: int) -> list[int]:
            del address, count
            raise next(errors_iter)

        with (
            patch.object(raw_requests, "open_link", _fake_open_link(link)),
            patch.object(unit, "read_holding_registers", side_effect=_flaky_read),
        ):
            assert (
                await raw_requests.main(["--slave", "2", "--read", "41020:2", "--rounds", "2"]) == 1
            )

        out = capsys.readouterr().out
        lines = out.splitlines()
        assert any(line.endswith("ModbusTimeoutError") for line in lines)
        assert not any("ModbusTimeoutError: " in line for line in lines)
        summary = out.split("summary:\n", 1)[1]
        assert "IllegalDataAddressError=1 ModbusTimeoutError=1" in summary


class TestWriteRegisters:
    @pytest.fixture(name="opened_ports")
    def opened_ports_fixture(self) -> list[str]:
        return []

    @pytest.fixture(name="link")
    def link_fixture(self, opened_ports: list[str]) -> Iterator[MockModbusConnection]:
        link = MockModbusConnection()
        with patch.object(
            write_registers,
            "open_link",
            _fake_open_link(link, opened_ports=opened_ports),
        ):
            yield link

    async def _run(self, *args: str) -> int:
        argv = ["write_registers", "--slave", "2"]
        for address, value in _MANUAL_80_SEQUENCE:
            argv += ["--write", f"{address}={value}"]
        with patch.object(sys, "argv", [*argv, *args]):
            return await write_registers.main()

    async def test_all_writes_succeed_returns_zero(
        self,
        link: MockModbusConnection,
        opened_ports: list[str],
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        written: list[WriteEvent] = []
        link.for_unit(2).on_write(written.append)

        assert await self._run() == 0
        assert opened_ports == [_link.DEFAULT_PORT]
        assert [(event.address, event.values) for event in written] == [
            (REGISTER_MODE, [3]),
            (REGISTER_CURRENT_LEVEL, [80]),
            (REGISTER_APPLY, [0]),
        ]
        out = capsys.readouterr().out
        assert f"write {REGISTER_MODE}=3 -> ok\n" in out
        assert f"write {REGISTER_CURRENT_LEVEL}=80 -> ok\n" in out
        assert f"write {REGISTER_APPLY}=0 -> ok\n" in out

    async def test_a_failed_write_stops_before_the_apply(
        self, link: MockModbusConnection, capsys: pytest.CaptureFixture[str]
    ) -> None:
        unit = link.for_unit(2)
        unit.fail_write(REGISTER_CURRENT_LEVEL, IllegalDataValueError())
        written: list[WriteEvent] = []
        unit.on_write(written.append)

        assert await self._run() == 1
        assert [event.address for event in written] == [REGISTER_MODE]
        out = capsys.readouterr().out
        assert f"write {REGISTER_CURRENT_LEVEL}=80 -> IllegalDataValueError:" in out
        assert "stopped; 1 later write(s) not sent\n" in out

    async def test_last_failed_write_omits_zero_skipped_and_formats_empty_error(
        self, link: MockModbusConnection, capsys: pytest.CaptureFixture[str]
    ) -> None:
        unit = link.for_unit(2)
        unit.fail_write(REGISTER_APPLY, ModbusTimeoutError())
        written: list[WriteEvent] = []
        unit.on_write(written.append)

        assert await self._run() == 1
        assert [event.address for event in written] == [REGISTER_MODE, REGISTER_CURRENT_LEVEL]
        out = capsys.readouterr().out
        assert f"write {REGISTER_APPLY}=0 -> ModbusTimeoutError\n" in out
        assert "stopped;" not in out

    async def test_keep_going_sends_the_rest_but_still_fails(
        self, link: MockModbusConnection, capsys: pytest.CaptureFixture[str]
    ) -> None:
        unit = link.for_unit(2)
        unit.fail_write(REGISTER_CURRENT_LEVEL, IllegalDataValueError())
        written: list[WriteEvent] = []
        unit.on_write(written.append)

        assert await self._run("--keep-going") == 1
        assert [event.address for event in written] == [REGISTER_MODE, REGISTER_APPLY]
        out = capsys.readouterr().out
        assert "stopped;" not in out
        assert f"write {REGISTER_APPLY}=0 -> ok\n" in out

    @pytest.mark.parametrize(
        ("slave", "writes", "expected_match"),
        [
            ("1", [f"{REGISTER_MODE}=3"], "gateway"),
            ("1", ["41030=0"], "gateway"),
            ("2", [f"{REGISTER_MODE}=3", "30000=1"], "30000..30002"),
            ("2", ["30002=5"], "30000..30002"),
        ],
    )
    async def test_forbidden_writes_abort_before_opening_link(
        self,
        link: MockModbusConnection,
        opened_ports: list[str],
        slave: str,
        writes: list[str],
        expected_match: str,
    ) -> None:
        written: list[WriteEvent] = []
        link.for_unit(int(slave)).on_write(written.append)
        argv = ["--slave", slave]
        for item in writes:
            argv += ["--write", item]
        with pytest.raises(_link.ForbiddenWriteError, match=expected_match):
            await write_registers.main(argv)
        assert opened_ports == []
        assert written == []

    async def test_lost_link_raises_modbus_connection_error(
        self, link: MockModbusConnection
    ) -> None:
        link.for_unit(2).fail_write(REGISTER_MODE, ModbusConnectionError("port gone"))
        with pytest.raises(ModbusConnectionError):
            await self._run("--keep-going")

    async def test_parse_args_accepts_explicit_port_and_rejects_bad_cli_options(
        self, link: MockModbusConnection, opened_ports: list[str]
    ) -> None:
        args = write_registers.parse_args(
            ["--port", "tcp://192.168.1.50:502", "--slave", "2", "--write", "41120=3"]
        )
        assert args.port == "tcp://192.168.1.50:502"
        assert args.slave == 2
        assert args.write == [(41120, 3)]
        assert args.keep_going is False

        assert (
            await write_registers.main(
                ["--port", "tcp://192.168.1.50:502", "--slave", "2", "--write", "41120=3"]
            )
            == 0
        )
        assert opened_ports == ["tcp://192.168.1.50:502"]

        for bad_argv in (
            ["--slave", "2"],
            ["--write", "41120=3"],
            ["--slave", "0", "--write", "41120=3"],
            ["--slave", "248", "--write", "41120=3"],
            ["--slave", "-1", "--write", "41120=3"],
            ["--slave", "+2", "--write", "41120=3"],
            ["--slave", "1_0", "--write", "41120=3"],
            ["--slave", "٢", "--write", "41120=3"],
        ):
            with pytest.raises(SystemExit) as exit_info:
                write_registers.parse_args(bad_argv)
            assert exit_info.value.code == 2

    def test_validate_writes_rejects_empty_and_invalid_values(self) -> None:
        with pytest.raises(ValueError, match="at least one"):
            write_registers.validate_writes(2, [])
        for bad_value in (-1, 65536, True, False):
            with pytest.raises(ValueError, match="register value"):
                write_registers.validate_writes(2, [(41120, bad_value)])
        with pytest.raises(_link.ForbiddenWriteError, match="broadcast"):
            write_registers.validate_writes(0, [(41120, 3)])

    @pytest.mark.parametrize(
        ("text", "expected"),
        [
            ("41120=3", (41120, 3)),
            (" 41120=3 ", (41120, 3)),
            ("0=0", (0, 0)),
            ("65535=65535", (65535, 65535)),
        ],
    )
    def test_parse_write_accepts_valid_pairs(self, text: str, expected: tuple[int, int]) -> None:
        assert write_registers.parse_write(text) == expected

    @pytest.mark.parametrize(
        "bad",
        [
            "",
            "   ",
            "41120",
            "=3",
            "41120=",
            "=",
            "41120=3=4",
            "abc=1",
            "41120=abc",
            "-1=0",
            "41120=-1",
            "+41120=3",
            "41120=+3",
            "41_120=3",
            "41120=3_0",
            "٤١١٢٠=3",
            "41120=٣",
            "41120=²",
            "²=1",
            "41120 = 3",
            "41120= 3",
            "41120 =3",
            "0xA0A0=3",
            "41120=0x03",
            "65536=0",
            "70000=0",
            "41120=65536",
            "41120=70000",
            f"{'9' * 5000}=0",
            f"41120={'9' * 5000}",
        ],
    )
    def test_parse_write_rejects_invalid_or_out_of_range_values(self, bad: str) -> None:
        with pytest.raises(ArgumentTypeError):
            write_registers.parse_write(bad)

    def test_parse_write_rejects_non_string_values(self) -> None:
        with pytest.raises(ArgumentTypeError):
            write_registers.parse_write(cast(str, None))
        with pytest.raises(ArgumentTypeError):
            write_registers.parse_write(cast(str, 123))


class TestCountRequests:
    async def test_isolates_counts_and_ignores_stale_group_errors(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        assert count_requests.CountingUnit.counts == Counter()
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding.update({41020: [30, 30], REGISTER_MODE_STATUS: [3, 60, 0]})
        counts: Counter[int] = Counter()
        client = count_requests.counting_client(
            _benchmark_connection(link), "/dev/ttyX", counts=counts
        )
        room = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)

        # Real read increments only the caller-supplied counter, never the class global.
        await count_requests.run_job(
            client, room, RoomState(), "airflow", show_state=False, writer=None, counts=counts
        )
        assert counts == Counter({2: 2})
        assert count_requests.CountingUnit.counts == Counter()
        live_out = capsys.readouterr().out
        assert " 2 req " in live_out and "  ok\n" in live_out

        # Non-callable attributes starting with read_/write_ are passed through unwrapped.
        counting_unit = count_requests.CountingUnit(unit, 2, counts=counts)
        assert counting_unit.read_events is unit.read_events
        await counting_unit.write_register(41120, 3)
        assert counts == Counter({2: 3})

        # Invalid endpoints raise LinkOpenError instead of raw ValueError.
        for bad_port in ("", "udp://192.168.1.50:502", "tcp://host:0"):
            with pytest.raises(_link.LinkOpenError, match="invalid gateway connection"):
                count_requests.counting_client(_benchmark_connection(link), bad_port, counts=counts)

        # Stale errors on unattempted groups are not reported as failures of this job.
        stale_state = RoomState(target_level=30).with_read_health(
            "flow_control",
            ReadHealth(
                last_attempt=datetime.now(UTC) - timedelta(minutes=1),
                consecutive_failures=2,
                last_error="old error",
            ),
        )
        read = RoomRead(stale_state, ReadJobOutcome(attempted_groups=frozenset({"flow"})))
        with patch.object(client, "read_room", new=AsyncMock(return_value=read)):
            await count_requests.run_job(
                client, room, stale_state, "airflow", show_state=False, writer=None, counts=counts
            )
        stale_out = capsys.readouterr().out
        assert "  ok\n" in stale_out
        assert "old error" not in stale_out

        # Per-room non-connection errors with empty messages omit trailing ': ',
        # while empty states print '(no values)' without trailing spaces.
        with patch.object(client, "read_room", new=AsyncMock(side_effect=RuntimeError())):
            returned = await count_requests.run_job(
                client, room, RoomState(), "airflow", show_state=True, writer=None, counts=counts
            )
        assert returned == RoomState()
        err_out = capsys.readouterr().out
        assert "  RuntimeError\n" in err_out
        assert "RuntimeError: " not in err_out
        assert "    (no values)\n" in err_out

        # Link-loss and safety-guard errors are never swallowed by run_job.
        for fatal_err in (
            _integration.MeltemConnectionError("lost"),
            ModbusConnectionError("port dropped"),
            _link.ForbiddenReadError("gateway setup block"),
            _link.ForbiddenWriteError("bus config"),
        ):
            with (
                patch.object(client, "read_room", new=AsyncMock(side_effect=fatal_err)),
                pytest.raises(type(fatal_err)),
            ):
                await count_requests.run_job(
                    client,
                    room,
                    RoomState(),
                    "airflow",
                    show_state=False,
                    writer=None,
                    counts=counts,
                )
        assert count_requests.CountingUnit.counts == Counter()

    def test_parse_plan_and_cli_bounds(self) -> None:
        assert count_requests.parse_plan("airflow") == count_requests.ScheduledPlan("airflow", 1)
        assert count_requests.parse_plan(" temperatures/6 ") == count_requests.ScheduledPlan(
            "temperatures", 6
        )
        assert count_requests.parse_plan("full/1") == count_requests.ScheduledPlan("full", 1)
        for bad in (
            "",
            "   ",
            "unknown",
            "airflow/",
            "airflow/0",
            "airflow/abc",
            "airflow/-1",
            "airflow/+1",
            "airflow/1_0",
            "airflow/²",
            "airflow/٣",
            "airflow/ 2",
            "airflow /2",
            "airflow/2/3",
            f"airflow/{'9' * 5000}",
        ):
            with pytest.raises(ArgumentTypeError):
                count_requests.parse_plan(bad)

        with pytest.raises(ArgumentTypeError):
            count_requests.parse_plan(cast(str, None))
        with pytest.raises(ArgumentTypeError):
            count_requests.parse_room_slave(cast(str, 2))
        with pytest.raises(ArgumentTypeError):
            count_requests.parse_positive_int(cast(str, 1))
        with pytest.raises(ArgumentTypeError):
            count_requests.parse_interval(cast(str, 1.0))
        with pytest.raises(ArgumentTypeError):
            count_requests.parse_csv_path(cast(str, None))

        with pytest.raises(ValueError, match="unknown plan"):
            count_requests.ScheduledPlan("bogus", 1)
        for bad_every in (0, -1, True):
            with pytest.raises(ValueError, match="plan interval"):
                count_requests.ScheduledPlan("airflow", bad_every)

        parsed = count_requests.parse_args(
            [
                "--plan",
                "airflow",
                "--plan",
                "slow/360",
                "--rounds",
                " 5 ",
                "--interval",
                "0.5",
                "--slaves",
                "2, 247",
                "--ghost",
                " 15 ",
                "--diagnostics-every",
                "2",
                "--csv",
                "counts.csv",
            ]
        )
        assert parsed.plans == [
            count_requests.ScheduledPlan("airflow", 1),
            count_requests.ScheduledPlan("slow", 360),
        ]
        assert parsed.rounds == 5
        assert parsed.interval == 0.5
        assert parsed.slaves == [2, 247]
        assert parsed.ghost == 15
        assert parsed.diagnostics_every == 2
        assert parsed.csv == Path("counts.csv")
        assert count_requests.parse_args(["--interval", "0"]).interval == 0.0
        assert count_requests.parse_args(["--interval", ".5"]).interval == 0.5
        assert count_requests.parse_args(["--interval", "1e-1"]).interval == 0.1

        for bad_args in (
            ["--plan", "airflow/"],
            ["--plan", "airflow/²"],
            ["--plan", "airflow/٣"],
            ["--rounds", "0"],
            ["--rounds", "-1"],
            ["--rounds", "+2"],
            ["--rounds", "1_0"],
            ["--rounds", "²"],
            ["--rounds", "٣"],
            ["--rounds", "1.5"],
            ["--rounds", "9" * 5000],
            ["--interval", "-1"],
            ["--interval=-0.0"],
            ["--interval", "+1"],
            ["--interval", "nan"],
            ["--interval", "NaN"],
            ["--interval", "inf"],
            ["--interval", "+inf"],
            ["--interval=-inf"],
            ["--interval", "Infinity"],
            ["--interval", "1e309"],
            ["--interval", "1_0"],
            ["--interval", "١.٥"],
            ["--interval", "abc"],
            ["--interval", ""],
            ["--diagnostics-every", "0"],
            ["--diagnostics-every", "-1"],
            ["--diagnostics-every", "+1"],
            ["--diagnostics-every", "1_0"],
            ["--diagnostics-every", "٣"],
            ["--ghost", "0"],
            ["--ghost", "1"],
            ["--ghost", "248"],
            ["--ghost", "-1"],
            ["--ghost", "+2"],
            ["--ghost", "1_0"],
            ["--ghost", "²"],
            ["--ghost", "٩"],
            ["--ghost", "abc"],
            ["--ghost", "9" * 5000],
            ["--slaves", ""],
            ["--slaves", "0"],
            ["--slaves", "1"],
            ["--slaves", "2,1"],
            ["--slaves", "248"],
            ["--slaves", "2,,3"],
            ["--slaves", "٢"],
            ["--csv", ""],
            ["--csv", "   "],
        ):
            with (
                patch.object(sys, "argv", ["count_requests", *bad_args]),
                pytest.raises(SystemExit) as exit_info,
            ):
                count_requests.parse_args()
            assert exit_info.value.code == 2

    async def test_poll_schedules_plans_ghost_show_state_and_writes_csv(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        link = MockModbusConnection()
        link.for_unit(1).holding.update({REGISTER_GATEWAY_NUMBER_OF_NODES: 1, 43902: [2]})
        unit2 = link.for_unit(2)
        unit2.holding.update(
            {
                40002: [1, 0],
                41016: [0, 0, 0],
                41020: [30, 30],
                REGISTER_MODE_STATUS: [3, 60, 0],
            }
        )
        link.for_unit(9).fail_requests(ModbusTimeoutError("ghost silent"))
        csv_path = tmp_path / "counts.csv"

        with (
            patch.object(_integration, "open_connection", return_value=link),
            patch.object(count_requests, "sleep_interval", new=AsyncMock()) as sleep_mock,
            patch.object(
                sys,
                "argv",
                [
                    "count_requests",
                    "--plan",
                    "airflow",
                    "--plan",
                    "status/2",
                    "--rounds",
                    "2",
                    "--interval",
                    "5",
                    "--ghost",
                    "9",
                    "--show-state",
                    "--csv",
                    str(csv_path),
                ],
            ),
        ):
            assert await count_requests.main() == 0

        sleep_mock.assert_awaited_once()
        out = capsys.readouterr().out
        assert "supply_air_flow=30" in out
        assert "ghost silent" in out
        assert "    (no values)" in out
        assert all(line == line.rstrip() for line in out.splitlines())

        with csv_path.open(encoding="utf-8", newline="") as handle:
            rows = list(csv.reader(handle))
        assert tuple(rows[0]) == count_requests.CSV_HEADER
        # Round 1 runs airflow + status for slaves 2 and 9; round 2 runs airflow only.
        assert [(row[1], row[2]) for row in rows[1:]] == [
            ("2", "airflow"),
            ("9", "airflow"),
            ("2", "status"),
            ("9", "status"),
            ("2", "airflow"),
            ("9", "airflow"),
        ]
        assert rows[1][3] == "ok"
        assert int(rows[1][4]) > 0

        # Appending a second run does not duplicate CSV_HEADER and skips sleep when --interval 0.
        second_link = MockModbusConnection()
        second_link.for_unit(1).holding.update({REGISTER_GATEWAY_NUMBER_OF_NODES: 1, 43902: [2]})
        second_link.for_unit(2).holding.update(
            {40002: [1, 0], 41020: [30, 30], REGISTER_MODE_STATUS: [3, 60, 0]}
        )
        with (
            patch.object(_integration, "open_connection", return_value=second_link),
            patch.object(count_requests, "sleep_interval", new=AsyncMock()) as zero_sleep,
        ):
            assert (
                await count_requests.main(
                    [
                        "--slaves",
                        "2",
                        "--rounds",
                        "2",
                        "--interval",
                        "0",
                        "--diagnostics-every",
                        "2",
                        "--csv",
                        str(csv_path),
                    ]
                )
                == 0
            )
        zero_sleep.assert_not_awaited()
        second_out = capsys.readouterr().out
        assert second_out.count("transport:") == 1
        with csv_path.open(encoding="utf-8", newline="") as handle:
            appended_rows = list(csv.reader(handle))
        assert [row for row in appended_rows if tuple(row) == count_requests.CSV_HEADER] == [
            list(count_requests.CSV_HEADER)
        ]
        assert len(appended_rows) == 1 + 6 + 2

        # Running without --csv completes normally and creates no files.
        third_link = MockModbusConnection()
        third_link.for_unit(1).holding.update({REGISTER_GATEWAY_NUMBER_OF_NODES: 1, 43902: [2]})
        third_link.for_unit(2).holding.update(
            {40002: [1, 0], 41020: [30, 30], REGISTER_MODE_STATUS: [3, 60, 0]}
        )
        with patch.object(_integration, "open_connection", return_value=third_link):
            assert await count_requests.main(["--rounds", "1", "--interval", "0"]) == 0

    async def test_defers_csv_until_connection_discovery_and_room_selection_succeed(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        def _populated_link() -> MockModbusConnection:
            mock_link = MockModbusConnection()
            mock_link.for_unit(1).holding.update({REGISTER_GATEWAY_NUMBER_OF_NODES: 1, 43902: [2]})
            mock_link.for_unit(2).holding[40002] = [1, 0]
            return mock_link

        # Bad endpoint fails before creating the CSV file.
        bad_port_csv = tmp_path / "bad_port.csv"
        with pytest.raises(_link.LinkOpenError, match="invalid gateway connection"):
            await count_requests.main(["--port", "udp://192.168.1.50", "--csv", str(bad_port_csv)])
        assert not bad_port_csv.exists()

        # Failed discovery closes the link and never creates the CSV file.
        failing_link = MockModbusConnection()
        failing_csv = tmp_path / "discovery_failed.csv"
        with (
            patch.object(_integration, "open_connection", return_value=failing_link),
            patch.object(failing_link, "close", new=AsyncMock()) as close_mock,
            patch.object(
                _integration,
                "discover_rooms",
                new=AsyncMock(side_effect=_link.LinkOpenError("gateway offline")),
            ),
            pytest.raises(_link.LinkOpenError, match="gateway offline"),
        ):
            await count_requests.main(["--csv", str(failing_csv)])
        close_mock.assert_awaited_once()
        assert not failing_csv.exists()

        # Empty discovery, unmatched --slaves, and duplicate --ghost all return 2 without CSV.
        empty_link = MockModbusConnection()
        empty_link.for_unit(1).holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 0
        no_rooms_csv = tmp_path / "no_rooms.csv"
        with (
            patch.object(_integration, "open_connection", return_value=empty_link),
            patch.object(empty_link, "close", new=AsyncMock()) as empty_close,
        ):
            assert await count_requests.main(["--csv", str(no_rooms_csv)]) == 2
        empty_close.assert_awaited_once()
        assert "ERROR: no rooms discovered on the gateway" in capsys.readouterr().out
        assert not no_rooms_csv.exists()

        unmatched_csv = tmp_path / "unmatched.csv"
        with patch.object(_integration, "open_connection", return_value=_populated_link()):
            assert await count_requests.main(["--slaves", "5", "--csv", str(unmatched_csv)]) == 2
        assert (
            "ERROR: none of the requested --slaves were discovered on the gateway"
            in capsys.readouterr().out
        )
        assert not unmatched_csv.exists()

        dup_ghost_csv = tmp_path / "dup_ghost.csv"
        with patch.object(_integration, "open_connection", return_value=_populated_link()):
            assert await count_requests.main(["--ghost", "2", "--csv", str(dup_ghost_csv)]) == 2
        assert "ERROR: --ghost slave 2 is already in the polled rooms" in capsys.readouterr().out
        assert not dup_ghost_csv.exists()

        # Unwritable CSV path (e.g. an existing directory) returns exit code 2 cleanly.
        dir_link = _populated_link()
        with (
            patch.object(_integration, "open_connection", return_value=dir_link),
            patch.object(dir_link, "close", new=AsyncMock()) as dir_close,
        ):
            assert await count_requests.main(["--csv", str(tmp_path)]) == 2
        dir_close.assert_awaited_once()
        assert "ERROR: could not write CSV file" in capsys.readouterr().out

    async def test_flushes_csv_and_suppresses_close_error_on_mid_poll_link_loss(
        self, tmp_path: Path
    ) -> None:
        link = MockModbusConnection()
        link.for_unit(1).holding.update({REGISTER_GATEWAY_NUMBER_OF_NODES: 1, 43902: [2]})
        link.for_unit(2).holding.update(
            {40002: [1, 0], 41020: [30, 30], REGISTER_MODE_STATUS: [3, 60, 0]}
        )
        csv_path = tmp_path / "partial.csv"
        flushed_rows: list[int] = []

        # Drop the link on round 2 after round 1 wrote and flushed its row.
        real_read_room = _integration.MeltemModbusClient.read_room
        call_count = 0

        async def _drop_on_second(
            self: _integration.MeltemModbusClient,
            room: RoomConfig,
            previous: RoomState,
            plan: _integration.RefreshPlan,
        ) -> RoomRead:
            nonlocal call_count
            call_count += 1
            if call_count == 2:
                with csv_path.open(encoding="utf-8", newline="") as handle:
                    flushed_rows.append(len(list(csv.reader(handle))))
                raise _integration.MeltemConnectionError("usb unplugged")
            return await real_read_room(self, room, previous, plan)

        with (
            patch.object(_integration, "open_connection", return_value=link),
            patch.object(
                link, "close", new=AsyncMock(side_effect=ModbusConnectionError("already closed"))
            ) as close_mock,
            patch.object(_integration.MeltemModbusClient, "read_room", new=_drop_on_second),
            pytest.raises(_integration.MeltemConnectionError, match="usb unplugged"),
        ):
            await count_requests.main(["--rounds", "2", "--interval", "0", "--csv", str(csv_path)])

        close_mock.assert_awaited_once()
        # Header + round-1 row were flushed to disk *before* round 2 even failed.
        assert flushed_rows == [2]
        with csv_path.open(encoding="utf-8", newline="") as handle:
            rows = list(csv.reader(handle))
        assert len(rows) == 2
        assert tuple(rows[0]) == count_requests.CSV_HEADER
        assert rows[1][1:4] == ["2", "airflow", "ok"]

        # Direct poll() calls (without pre-discovered rooms) still discover and run cleanly.
        direct_link = MockModbusConnection()
        direct_link.for_unit(1).holding.update({REGISTER_GATEWAY_NUMBER_OF_NODES: 1, 43902: [2]})
        direct_link.for_unit(2).holding.update(
            {40002: [1, 0], 41020: [30, 30], REGISTER_MODE_STATUS: [3, 60, 0]}
        )
        direct_args = count_requests.parse_args(["--rounds", "1", "--interval", "0"])
        captured_rows: list[tuple[object, ...]] = []

        class _ListWriter:
            def writerow(self, row: object, /) -> None:
                captured_rows.append(tuple(cast(list[object], row)))

        await count_requests.poll(direct_args, _benchmark_connection(direct_link), _ListWriter())
        assert len(captured_rows) == 1
        assert captured_rows[0][1:4] == (2, "airflow", "ok")


class TestCaptureSettingFamily:
    def test_cli_validation_ranges_and_preflight_guards(self) -> None:
        parsed_family = capture_setting_family.parse_args(
            ["--slave", " 1 ", "--family", "HUMIDITY", "--label", " baseline "]
        )
        assert parsed_family.slave == 1
        assert parsed_family.family == "humidity"
        assert parsed_family.label == "baseline"
        assert parsed_family.output_dir == capture_setting_family.DEFAULT_OUTPUT_DIR

        parsed_ranges = capture_setting_family.parse_args(
            [
                "--slave",
                "247",
                "--range",
                "42000:2",
                "--range",
                "41120-41124",
                "--label",
                "multi",
            ]
        )
        assert parsed_ranges.slave == 247
        assert parsed_ranges.ranges == [
            capture_setting_family.RegisterRange(42000, 42001, "range_42000_42001"),
            capture_setting_family.RegisterRange(41120, 41124, "range_41120_41124"),
        ]

        assert capture_setting_family.parse_args(["--list-families"]).list_families is True

        for bad_slave in ("0", "248", "-1", "+2", "1_0", "٢", "abc", "2.0", "9" * 5000):
            with pytest.raises(ArgumentTypeError):
                capture_setting_family.parse_slave(bad_slave)
        with pytest.raises(ArgumentTypeError):
            capture_setting_family.parse_slave(cast(str, 2))
        with pytest.raises(ArgumentTypeError):
            capture_setting_family.parse_custom_range(f"{'9' * 5000}:1")
        with pytest.raises(ArgumentTypeError):
            capture_setting_family.parse_custom_range(cast(str, 42000))
        with pytest.raises(ArgumentTypeError):
            capture_setting_family.parse_label(cast(str, None))

        for bad_args in (
            [],
            ["--slave", "2", "--label", "x"],
            ["--slave", "2", "--family", "humidity"],
            ["--label", "x", "--family", "humidity"],
            ["--slave", "0", "--label", "x", "--family", "humidity"],
            ["--slave", "248", "--label", "x", "--family", "humidity"],
            ["--slave", "+2", "--label", "x", "--family", "humidity"],
            ["--slave", "1_0", "--label", "x", "--family", "humidity"],
            ["--slave", "٢", "--label", "x", "--family", "humidity"],
            ["--slave", "2", "--label", "", "--family", "humidity"],
            ["--slave", "2", "--label", "   ", "--family", "humidity"],
            ["--slave", "2", "--label", "bad\x00lbl", "--family", "humidity"],
            ["--slave", "2", "--label", "x", "--family", "humidity", "--output-dir", ""],
            ["--slave", "2", "--label", "x", "--family", "humidity", "--output-dir", "   "],
            ["--slave", "2", "--label", "x", "--family", "humidity", "--output-dir", "a\x00b"],
            ["--slave", "2", "--label", "x", "--family", "humidity", "--compare-to", ""],
            ["--slave", "2", "--label", "x", "--family", "humidity", "--compare-to", "a\x00b"],
            ["--slave", "2", "--label", "x", "--family", "humidity", "--range", "42000:2"],
            [
                "--slave",
                "2",
                "--label",
                "x",
                "--family",
                "humidity",
                "--compare-to",
                "a.json",
                "--compare-latest",
            ],
        ):
            with (
                patch.object(sys, "argv", ["capture_setting_family", *bad_args]),
                pytest.raises(SystemExit),
            ):
                capture_setting_family.parse_args()

        for bad_range in (
            (10, 5, "reversed"),
            (-1, 5, "neg"),
            (0, 65536, "high"),
            (True, 5, "bool-start"),
            (0, False, "bool-end"),
            (0, 1, "   "),
        ):
            with pytest.raises(ValueError):
                capture_setting_family.RegisterRange(*bad_range)

        with pytest.raises(ValueError, match="at least one register range"):
            capture_setting_family.validate_capture(
                2, capture_setting_family.FamilySpec("empty", "none", ())
            )
        gateway_blocked = capture_setting_family.FamilySpec(
            "custom",
            "Ad-hoc",
            (capture_setting_family.RegisterRange(41000, 41050, "overlap"),),
        )
        with pytest.raises(_link.ForbiddenReadError):
            capture_setting_family.validate_capture(_link.GATEWAY_DEVICE_ID, gateway_blocked)
        capture_setting_family.validate_capture(2, gateway_blocked)
        capture_setting_family.validate_capture(
            _link.GATEWAY_DEVICE_ID, capture_setting_family.FAMILY_SPECS["keypad"]
        )

    async def test_sanitizes_labels_and_defers_mkdir(self, tmp_path: Path) -> None:
        ts = datetime(2026, 4, 1, 12, 30, 45)
        path = capture_setting_family.build_output_path(
            tmp_path, family="humidity", slave=2, label="../low/60 %%", timestamp=ts
        )
        assert path.parent == tmp_path
        assert "/" not in path.name
        assert ".." not in path.name
        assert path.name == "humidity-slave2-20260401-123045-low_60.json"

        traversal = capture_setting_family.build_output_path(
            tmp_path, family="../bad", slave=2, label="a/../b...c", timestamp=ts
        )
        assert traversal.parent == tmp_path
        assert ".." not in traversal.name
        assert traversal.name == "bad-slave2-20260401-123045-a_b_c.json"

        fallback = capture_setting_family.build_output_path(
            tmp_path, family="humidity", slave=2, label="---...", timestamp=ts
        )
        assert fallback.name == "humidity-slave2-20260401-123045-capture.json"

        long_path = capture_setting_family.build_output_path(
            tmp_path, family="humidity", slave=2, label="x" * 200, timestamp=ts
        )
        assert len(long_path.name) < 150

        for bad_slave in (0, 248, True):
            with pytest.raises(ValueError, match="slave address"):
                capture_setting_family.build_output_path(
                    tmp_path, family="humidity", slave=bad_slave, label="base", timestamp=ts
                )

        family = capture_setting_family.FAMILY_SPECS["humidity"]
        payload = capture_setting_family.build_payload(
            Namespace(slave=2, port=" /dev/ttyACM0 ", label=" base "),
            family,
            {"42000": 55, "42001": None},
            timestamp=ts,
        )
        assert payload["values"] == {"42000": 55}
        metadata = cast(dict[str, object], payload["metadata"])
        assert metadata["timestamp"] == "2026-04-01T12:30:45"
        assert metadata["port"] == "/dev/ttyACM0"
        assert metadata["label"] == "base"
        assert capture_setting_family.print_diff({"42000": 55}, {"42000": 55, "42001": 60}) == 1

        out_dir = tmp_path / "never-created"

        @asynccontextmanager
        async def _failing_open(_port: str) -> AsyncIterator[MockModbusConnection]:
            raise _link.LinkOpenError("busy")
            yield  # pragma: no cover

        with (
            patch.object(capture_setting_family, "open_link", _failing_open),
            patch.object(
                sys,
                "argv",
                [
                    "capture_setting_family",
                    "--slave",
                    "2",
                    "--family",
                    "humidity",
                    "--label",
                    "base",
                    "--output-dir",
                    str(out_dir),
                ],
            ),
            pytest.raises(_link.LinkOpenError),
        ):
            await capture_setting_family.main()
        assert not out_dir.exists()

    async def test_preflight_checks_reject_before_opening_link(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        opened_ports: list[str] = []
        link = MockModbusConnection()
        out_dir = tmp_path / "never-created"

        # Gateway setup block read on slave 1 must fail before opening the link.
        with (
            patch.object(
                capture_setting_family,
                "open_link",
                _fake_open_link(link, opened_ports=opened_ports),
            ),
            pytest.raises(_link.ForbiddenReadError, match="41030..41098"),
        ):
            await capture_setting_family.main(
                [
                    "--slave",
                    "1",
                    "--range",
                    "41000-41050",
                    "--label",
                    "gw",
                    "--output-dir",
                    str(out_dir),
                ]
            )
        assert opened_ports == []
        assert not out_dir.exists()

        # Existing file (or parent file) as --output-dir fails before opening the link.
        existing_file = tmp_path / "not-a-dir"
        existing_file.write_text("file", encoding="utf-8")
        for bad_out_dir in (existing_file, existing_file / "nested"):
            with patch.object(
                capture_setting_family,
                "open_link",
                _fake_open_link(link, opened_ports=opened_ports),
            ):
                assert (
                    await capture_setting_family.main(
                        [
                            "--slave",
                            "2",
                            "--range",
                            "42000:2",
                            "--label",
                            "x",
                            "--output-dir",
                            str(bad_out_dir),
                        ]
                    )
                    == 1
                )
            assert "not a directory" in capsys.readouterr().out
            assert opened_ports == []

        # Missing, directory, or malformed --compare-to fails with exit code 3 before opening link.
        bad_json = tmp_path / "corrupt.json"
        bad_json.write_text("{broken", encoding="utf-8")
        compare_dir = tmp_path / "compare-dir"
        compare_dir.mkdir()
        for bad_compare in (tmp_path / "does-not-exist.json", compare_dir, bad_json):
            with patch.object(
                capture_setting_family,
                "open_link",
                _fake_open_link(link, opened_ports=opened_ports),
            ):
                assert (
                    await capture_setting_family.main(
                        [
                            "--slave",
                            "2",
                            "--range",
                            "42000:2",
                            "--label",
                            "x",
                            "--output-dir",
                            str(out_dir),
                            "--compare-to",
                            str(bad_compare),
                        ]
                    )
                    == 3
                )
            assert "ERROR:" in capsys.readouterr().out
            assert opened_ports == []
            assert not out_dir.exists()

    async def test_read_range_falls_back_on_chunk_error_short_reply_and_chunks_large_spans(
        self,
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding.update({42000: 55, 42002: 70})
        # Refuse register 42001 so the 3-register chunk fails and single-register fallback runs.
        unit.fail_read(42001, IllegalDataAddressError())

        values = await capture_setting_family.read_range(
            unit, capture_setting_family.RegisterRange(42000, 42002, "humidity")
        )
        assert values == {42000: 55, 42001: None, 42002: 70}

        # A refused single-register range stays None without issuing a redundant retry.
        unit.read_events.clear()
        single_refused = await capture_setting_family.read_range(
            unit, capture_setting_family.RegisterRange(42001, 42001, "single")
        )
        assert single_refused == {42001: None}
        assert len(unit.read_events) == 1

        # Short chunk reply falls back to single reads instead of crashing in zip(strict=True).
        class _ShortReplyReader:
            def __init__(self) -> None:
                self.calls: list[tuple[int, int]] = []

            async def read_holding_registers(self, address: int, count: int) -> list[int]:
                self.calls.append((address, count))
                if count > 1:
                    return [55]  # shorter than requested
                if address == 42000:
                    return [55]
                if address == 42001:
                    return []  # malformed empty single reply
                return [70, 71]  # malformed oversized single reply

            async def read_input_registers(self, address: int, count: int) -> list[int]:
                raise AssertionError("not used")

        short_reader = _ShortReplyReader()
        short_values = await capture_setting_family.read_range(
            short_reader, capture_setting_family.RegisterRange(42000, 42002, "short")
        )
        assert short_values == {42000: 55, 42001: None, 42002: None}
        assert short_reader.calls == [(42000, 3), (42000, 1), (42001, 1), (42002, 1)]

        # Ranges exceeding MAX_REGISTERS_PER_READ are chunked cleanly and snapshot keys sort numerically.
        big_link = MockModbusConnection()
        big_unit = big_link.for_unit(2)
        big_unit.holding[40000] = list(range(125))
        big_unit.holding[9000] = 7
        big_family = capture_setting_family.FamilySpec(
            "custom",
            "big",
            (
                capture_setting_family.RegisterRange(40000, 40124, "big"),
                capture_setting_family.RegisterRange(9000, 9000, "low"),
            ),
        )
        snap = await capture_setting_family.capture_snapshot(big_unit, big_family)
        assert list(snap)[:3] == ["9000", "40000", "40001"]
        assert snap["9000"] == 7
        assert snap["40124"] == 124
        assert [(e.address, e.count) for e in big_unit.read_events] == [
            (40000, 120),
            (40120, 5),
            (9000, 1),
        ]

        # Link loss still propagates out of read_range.
        big_unit.fail_requests(ModbusConnectionError("port closed"))
        with pytest.raises(ModbusConnectionError, match="port closed"):
            await capture_setting_family.read_range(
                big_unit, capture_setting_family.RegisterRange(40000, 40001, "lost")
            )

    def test_atomic_write_cleanup_same_second_collisions_and_find_latest_capture(
        self, tmp_path: Path
    ) -> None:
        target = tmp_path / "sub" / "snap.json"
        capture_setting_family.write_json_atomic(target, {"values": {"42000": 55}})
        raw = target.read_text(encoding="utf-8")
        assert raw.endswith("\n")
        assert json.loads(raw) == {"values": {"42000": 55}}

        # If atomic replace fails, original file stays intact and temp file is removed.
        with (
            patch.object(Path, "replace", side_effect=OSError("disk full")),
            pytest.raises(OSError, match="disk full"),
        ):
            capture_setting_family.write_json_atomic(target, {"values": {"42000": 99}})
        assert json.loads(target.read_text(encoding="utf-8")) == {"values": {"42000": 55}}
        assert list(target.parent.glob("*.tmp")) == []

        # find_latest_capture ignores missing dirs, directories, non-matching slaves, and excluded paths,
        # and orders timestamp + numeric collision suffix properly.
        assert (
            capture_setting_family.find_latest_capture(
                tmp_path / "missing", family="custom", slave=2
            )
            is None
        )
        cap_dir = tmp_path / "captures"
        cap_dir.mkdir()
        (cap_dir / "custom-slave2-20260401-120000-dir.json").mkdir()
        (cap_dir / ".custom-slave2-20260401-120000-temp.json.tmp").write_text(
            "{}", encoding="utf-8"
        )
        (cap_dir / "custom-slave20-20260402-120000-other.json").write_text("{}", encoding="utf-8")
        base = cap_dir / "custom-slave2-20260401-120000-step.json"
        seq2 = cap_dir / "custom-slave2-20260401-120000_02-step.json"
        seq10 = cap_dir / "custom-slave2-20260401-120000_10-step.json"
        for file_path in (base, seq2, seq10):
            file_path.write_text("{}", encoding="utf-8")

        assert (
            capture_setting_family.find_latest_capture(
                cap_dir, family="custom", slave=2, exclude=cap_dir / "." / seq10.name
            )
            == seq2
        )
        assert (
            capture_setting_family.find_latest_capture(cap_dir, family="custom", slave=2) == seq10
        )

        # Same-second collision resolution allocates _02, then _03 without overwriting.
        ts = datetime(2026, 4, 1, 12, 0, 0)
        unique_dir = tmp_path / "unique"
        unique_dir.mkdir()
        first = unique_dir / "humidity-slave2-20260401-120000-step.json"
        first.write_text("{}", encoding="utf-8")
        second = capture_setting_family._resolve_unique_output_path(
            unique_dir, family="humidity", slave=2, label="step", timestamp=ts
        )
        assert second == unique_dir / "humidity-slave2-20260401-120000_02-step.json"
        second.write_text("{}", encoding="utf-8")
        third = capture_setting_family._resolve_unique_output_path(
            unique_dir, family="humidity", slave=2, label="step", timestamp=ts
        )
        assert third == unique_dir / "humidity-slave2-20260401-120000_03-step.json"

    def test_load_values_and_print_diff_edge_cases(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        structured = tmp_path / "structured.json"
        structured.write_text(
            json.dumps({"metadata": {"slave": 2}, "values": {"42000": 50, "42001": None}}),
            encoding="utf-8",
        )
        plain = tmp_path / "plain.json"
        plain.write_text(json.dumps({"42000": 55}), encoding="utf-8")
        empty_structured = tmp_path / "empty.json"
        empty_structured.write_text(json.dumps({"metadata": {}, "values": {}}), encoding="utf-8")

        assert capture_setting_family.load_values(structured) == {"42000": 50, "42001": None}
        assert capture_setting_family.load_values(plain) == {"42000": 55}
        assert capture_setting_family.load_values(empty_structured) == {}

        for name, content, match in (
            ("list.json", json.dumps([1, 2]), "unsupported snapshot format"),
            ("missing_values.json", json.dumps({"metadata": {"slave": 2}}), "unsupported snapshot"),
            ("bad_values.json", json.dumps({"metadata": {}, "values": [1]}), "unsupported"),
            ("bad_json.json", "{broken", "invalid JSON"),
            ("bad_key.json", json.dumps({"not_a_reg": 1}), "invalid register address"),
            ("high_key.json", json.dumps({"70000": 1}), "invalid register address"),
            ("dup_key.json", json.dumps({"042000": 1, "42000": 2}), "duplicate register address"),
            ("bool_val.json", json.dumps({"42000": True}), "invalid register value"),
            ("str_val.json", json.dumps({"42000": "55"}), "invalid register value"),
            ("neg_val.json", json.dumps({"42000": -1}), "invalid register value"),
            ("high_val.json", json.dumps({"42000": 65536}), "invalid register value"),
        ):
            bad_file = tmp_path / name
            bad_file.write_text(content, encoding="utf-8")
            with pytest.raises(ValueError, match=match):
                capture_setting_family.load_values(bad_file)

        bad_utf8 = tmp_path / "bad_utf8.json"
        bad_utf8.write_bytes(b"\xff\xfe")
        with pytest.raises(ValueError, match="not valid UTF-8"):
            capture_setting_family.load_values(bad_utf8)

        assert capture_setting_family.print_diff({"42000": 55}, {"42000": 55}) == 0
        assert capsys.readouterr().out.strip() == "no changes"

        changed = capture_setting_family.print_diff(
            {"42000": 55, "9000": 1}, {"42000": None, "9000": 2, "extra": 3}
        )
        assert changed == 3
        lines = capsys.readouterr().out.strip().splitlines()
        assert lines == ["9000: 1 -> 2", "42000: 55 -> None", "extra: None -> 3"]

    async def test_main_workflows_and_exit_codes(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with patch.object(sys, "argv", ["capture_setting_family", "--list-families"]):
            assert await capture_setting_family.main() == 0
        list_out = capsys.readouterr().out
        assert "humidity:" in list_out
        assert "42000..42002 (3)" in list_out

        # Capture with --compare-latest when no earlier file exists prints a clear note.
        out_dir = tmp_path / "captures"
        link = MockModbusConnection()
        link.for_unit(2).holding[42000] = [50, 20]
        with patch.object(capture_setting_family, "open_link", _fake_open_link(link)):
            assert (
                await capture_setting_family.main(
                    [
                        "--slave",
                        "2",
                        "--range",
                        "42000:2",
                        "--range",
                        "42000-42001",
                        "--label",
                        "before",
                        "--output-dir",
                        str(out_dir),
                        "--compare-latest",
                    ]
                )
                == 0
            )
        first_out = capsys.readouterr().out
        assert "(2/2 registers)" in first_out
        assert "no earlier custom capture for slave 2" in first_out
        saved_files = sorted(out_dir.glob("custom-slave2-*.json"))
        assert len(saved_files) == 1
        # Duplicate --range arguments were deduplicated before reading.
        assert [(e.address, e.count) for e in link.for_unit(2).read_events] == [(42000, 2)]

        # Second capture compares against the first capture (even within the same second).
        link.for_unit(2).holding[42000] = [60, 20]
        with patch.object(capture_setting_family, "open_link", _fake_open_link(link)):
            assert (
                await capture_setting_family.main(
                    [
                        "--slave",
                        "2",
                        "--range",
                        "42000:2",
                        "--label",
                        "after",
                        "--output-dir",
                        str(out_dir),
                        "--compare-latest",
                    ]
                )
                == 0
            )
        diff_out = capsys.readouterr().out
        assert "42000: 50 -> 60" in diff_out
        assert "42001:" not in diff_out

        # Explicit --compare-to diffs cleanly against a specific prior snapshot.
        with patch.object(capture_setting_family, "open_link", _fake_open_link(link)):
            assert (
                await capture_setting_family.main(
                    [
                        "--slave",
                        "2",
                        "--range",
                        "42000:2",
                        "--label",
                        "explicit",
                        "--output-dir",
                        str(out_dir),
                        "--compare-to",
                        str(saved_files[0]),
                    ]
                )
                == 0
            )
        assert "42000: 50 -> 60" in capsys.readouterr().out

        # Corrupt latest snapshot returns exit code 3 cleanly after saving the new capture.
        corrupt_dir = tmp_path / "corrupt-latest"
        corrupt_dir.mkdir()
        (corrupt_dir / "custom-slave2-20260101-000000-broken.json").write_text(
            "{broken", encoding="utf-8"
        )
        with patch.object(capture_setting_family, "open_link", _fake_open_link(link)):
            assert (
                await capture_setting_family.main(
                    [
                        "--slave",
                        "2",
                        "--range",
                        "42000:2",
                        "--label",
                        "fresh",
                        "--output-dir",
                        str(corrupt_dir),
                        "--compare-latest",
                    ]
                )
                == 3
            )
        assert "could not load compare snapshot" in capsys.readouterr().out

        # Named family capture without comparison writes valid JSON with matching metadata.
        family_dir = tmp_path / "family-only"
        family_link = MockModbusConnection()
        family_link.for_unit(2).holding[42000] = [55, 65, 75]
        with patch.object(capture_setting_family, "open_link", _fake_open_link(family_link)):
            assert (
                await capture_setting_family.main(
                    [
                        "--slave",
                        "2",
                        "--family",
                        "humidity",
                        "--label",
                        "baseline",
                        "--output-dir",
                        str(family_dir),
                    ]
                )
                == 0
            )
        family_out = capsys.readouterr().out
        assert "captured humidity snapshot to" in family_out
        assert "diff against" not in family_out
        family_files = list(family_dir.glob("humidity-slave2-*.json"))
        assert len(family_files) == 1
        saved_payload = json.loads(family_files[0].read_text(encoding="utf-8"))
        assert saved_payload["metadata"]["family"] == "humidity"
        assert saved_payload["values"]["42000"] == 55

        # Write I/O error returns exit code 1 cleanly without traceback.
        with (
            patch.object(capture_setting_family, "open_link", _fake_open_link(link)),
            patch.object(
                capture_setting_family,
                "write_json_atomic",
                side_effect=OSError("read-only filesystem"),
            ),
        ):
            assert (
                await capture_setting_family.main(
                    [
                        "--slave",
                        "2",
                        "--range",
                        "42000:2",
                        "--label",
                        "ro",
                        "--output-dir",
                        str(out_dir),
                    ]
                )
                == 1
            )
        assert "could not write snapshot" in capsys.readouterr().out


class TestScanAndWatchTools:
    async def test_scan_register_windows_statuses_main_and_cli_guards(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding[41020] = [30, 35]
        unit.input[41020] = [12, 13]

        ok_holding = await scan_register_windows.read_window(
            unit, start=41020, end=41021, function_name="holding"
        )
        assert ok_holding.status == "ok"
        assert ok_holding.sample == (30, 35)
        assert ok_holding.detail == ""
        formatted_ok = scan_register_windows.format_result(ok_holding)
        assert "holding 41020..41021 ok" in formatted_ok
        assert "detail=" not in formatted_ok

        ok_input = await scan_register_windows.read_window(
            unit, start=41020, end=41021, function_name="input"
        )
        assert ok_input.status == "ok"
        assert ok_input.sample == (12, 13)

        unit.fail_read(41020, ModbusTimeoutError("silent"))
        timed_out = await scan_register_windows.read_window(
            unit, start=41020, end=41021, function_name="holding"
        )
        assert timed_out.status == "none"
        assert timed_out.detail == ""

        unit.fail_read(41020, IllegalDataAddressError())
        errored = await scan_register_windows.read_window(
            unit, start=41020, end=41021, function_name="holding"
        )
        assert errored.status == "error"
        assert errored.detail == "IllegalDataAddressError"
        assert "detail=IllegalDataAddressError" in scan_register_windows.format_result(errored)

        unit.fail_read(41020, ModbusConnectionError("port dropped"))
        with pytest.raises(ModbusConnectionError, match="port dropped"):
            await scan_register_windows.read_window(
                unit, start=41020, end=41021, function_name="holding"
            )

        class _StubReader:
            def __init__(self, reply: list[int]) -> None:
                self._reply = reply
                self.calls = 0

            async def read_holding_registers(self, _address: int, _count: int) -> list[int]:
                self.calls += 1
                return list(self._reply)

            async def read_input_registers(self, _address: int, _count: int) -> list[int]:
                self.calls += 1
                return list(self._reply)

        partial = await scan_register_windows.read_window(
            _StubReader([9]), start=41020, end=41021, function_name="holding"
        )
        assert partial.status == "partial"
        empty = await scan_register_windows.read_window(
            _StubReader([]), start=41020, end=41021, function_name="holding"
        )
        assert empty.status == "empty"
        truncated = await scan_register_windows.read_window(
            _StubReader(list(range(10))), start=41020, end=41029, function_name="holding"
        )
        assert truncated.status == "ok"
        assert truncated.values_seen == 10
        assert truncated.sample == (0, 1, 2, 3, 4, 5)

        # Direct read_window() calls validate bounds and function before touching the reader.
        guard_reader = _StubReader([1])
        bad_windows: tuple[tuple[int, int, scan_register_windows.FunctionName], ...] = (
            (-1, 0, "holding"),
            (0, 65536, "holding"),
            (10, 5, "holding"),
            (0, _link.MAX_REGISTERS_PER_READ, "holding"),
            (cast(int, True), 1, "holding"),
            (0, cast(int, False), "holding"),
            (0, 0, cast(scan_register_windows.FunctionName, "coil")),
        )
        for bad_start, bad_end, bad_fn in bad_windows:
            with pytest.raises(ValueError):
                await scan_register_windows.read_window(
                    guard_reader,
                    start=bad_start,
                    end=bad_end,
                    function_name=bad_fn,
                )
        assert guard_reader.calls == 0

        # End-to-end main() filtering with --only-ok, default filter, and --show-ok.
        unit.fail_read(41020, None)
        unit.fail_read(41022, IllegalDataAddressError())
        with (
            patch.object(scan_register_windows, "open_link", _fake_open_link(link)),
            patch.object(
                sys,
                "argv",
                [
                    "scan_register_windows",
                    "--slave",
                    "2",
                    "--start",
                    "41020",
                    "--end",
                    "41023",
                    "--window",
                    "2",
                    "--function",
                    "holding",
                    "--only-ok",
                ],
            ),
        ):
            assert await scan_register_windows.main() == 0
        out = capsys.readouterr().out
        assert "41020..41021 ok" in out
        assert "41022..41023" not in out
        assert "ok=1" in out and "error=1" in out
        assert all(line == line.rstrip() for line in out.splitlines())

        with patch.object(scan_register_windows, "open_link", _fake_open_link(link)):
            assert (
                await scan_register_windows.main(
                    [
                        "--slave",
                        "2",
                        "--start",
                        "41020",
                        "--end",
                        "41023",
                        "--window",
                        "2",
                        "--function",
                        " HOLDING ",
                    ]
                )
                == 0
            )
        default_out = capsys.readouterr().out
        assert "41020..41021 ok" not in default_out
        assert "41022..41023 error" in default_out
        assert "detail=IllegalDataAddressError" in default_out

        with patch.object(scan_register_windows, "open_link", _fake_open_link(link)):
            assert (
                await scan_register_windows.main(
                    [
                        "--slave",
                        "2",
                        "--start",
                        "41020",
                        "--end",
                        "41023",
                        "--window",
                        "2",
                        "--function",
                        "both",
                        "--show-ok",
                    ]
                )
                == 0
            )
        show_ok_out = capsys.readouterr().out
        assert "holding 41020..41021 ok" in show_ok_out
        assert "input   41020..41021 ok" in show_ok_out
        assert "holding 41022..41023 error" in show_ok_out

        with pytest.raises(ValueError, match="mutually exclusive"):
            scan_register_windows.should_print_result(ok_holding, show_ok=True, only_ok=True)

        parsed_defaults = scan_register_windows.parse_args(
            ["--slave", "2", "--start", "0", "--end", "65535"]
        )
        assert parsed_defaults.start == 0
        assert parsed_defaults.end == 65535
        assert parsed_defaults.window == _link.MAX_REGISTERS_PER_READ
        assert parsed_defaults.step == _link.MAX_REGISTERS_PER_READ
        assert parsed_defaults.function == "both"

        for bad_args in (
            ["--slave", "0", "--start", "0", "--end", "5"],
            ["--slave", "248", "--start", "0", "--end", "5"],
            ["--slave", "2_0", "--start", "0", "--end", "5"],
            ["--slave", "+2", "--start", "0", "--end", "5"],
            ["--slave", "2", "--start", "-1", "--end", "5"],
            ["--slave", "2", "--start", "65536", "--end", "65536"],
            ["--slave", "2", "--start", "0", "--end", "65536"],
            ["--slave", "2", "--start", "10", "--end", "5"],
            ["--slave", "2", "--start", "41_020", "--end", "41025"],
            ["--slave", "2", "--start", "+1", "--end", "5"],
            ["--slave", "2", "--start", "nan", "--end", "5"],
            ["--slave", "2", "--start", "inf", "--end", "5"],
            ["--slave", "2", "--start", "1.5", "--end", "5"],
            ["--slave", "2", "--start", "٤١٠٢٠", "--end", "41025"],
            ["--slave", "2", "--start", "9" * 5000, "--end", "5"],
            ["--slave", "2", "--start", "0", "--end", "5", "--window", "0"],
            ["--slave", "2", "--start", "0", "--end", "5", "--window", "-1"],
            ["--slave", "2", "--start", "0", "--end", "5", "--window", "121"],
            ["--slave", "2", "--start", "0", "--end", "5", "--window", "1_0"],
            ["--slave", "2", "--start", "0", "--end", "5", "--window", "nan"],
            ["--slave", "2", "--start", "0", "--end", "5", "--step", "0"],
            ["--slave", "2", "--start", "0", "--end", "5", "--step", "-2"],
            ["--slave", "2", "--start", "0", "--end", "5", "--step", "1_0"],
            ["--slave", "2", "--start", "0", "--end", "5", "--step", "inf"],
            ["--slave", "2", "--start", "0", "--end", "5", "--function", "coils"],
            ["--slave", "2", "--start", "0", "--end", "5", "--show-ok", "--only-ok"],
        ):
            with (
                patch.object(sys, "argv", ["scan_register_windows", *bad_args]),
                pytest.raises(SystemExit),
            ):
                scan_register_windows.parse_args()

    async def test_scan_register_windows_plan_windows_and_gateway_setup_preflight(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        assert scan_register_windows.plan_windows(41020, 41024, window=2, step=2) == (
            (41020, 41021),
            (41022, 41023),
            (41024, 41024),
        )
        assert scan_register_windows.plan_windows(65534, 65535, window=120, step=120) == (
            (65534, 65535),
        )
        assert scan_register_windows.plan_windows(41000, 41110, window=10, step=100) == (
            (41000, 41009),
            (41100, 41109),
        )

        for bad_plan in (
            (-1, 5, 1, 1),
            (0, 65536, 1, 1),
            (10, 5, 1, 1),
            (0, 5, 0, 1),
            (0, 5, _link.MAX_REGISTERS_PER_READ + 1, 1),
            (0, 5, 1, 0),
            (0, 5, 1, -1),
            (cast(int, True), 5, 1, 1),
            (0, 5, cast(int, True), 1),
            (0, 5, 1, cast(int, False)),
        ):
            start, end, window, step = bad_plan
            with pytest.raises(ValueError):
                scan_register_windows.plan_windows(start, end, window=window, step=step)

        # Scanning the gateway across 41030..41098 must fail before opening the link.
        link = MockModbusConnection()
        opened_ports: list[str] = []
        with (
            patch.object(
                scan_register_windows,
                "open_link",
                _fake_open_link(link, opened_ports=opened_ports),
            ),
            pytest.raises(_link.ForbiddenReadError, match="41030..41098"),
        ):
            await scan_register_windows.main(
                [
                    "--slave",
                    str(_link.GATEWAY_DEVICE_ID),
                    "--start",
                    "41000",
                    "--end",
                    "41040",
                    "--window",
                    "10",
                ]
            )
        assert opened_ports == []
        assert capsys.readouterr().out == ""

        # Strided gateway windows that skip 41030..41098 are allowed.
        gateway = link.for_unit(_link.GATEWAY_DEVICE_ID)
        gateway.holding[41000] = [1] * 10
        gateway.holding[41100] = [2] * 10
        with patch.object(
            scan_register_windows,
            "open_link",
            _fake_open_link(link, opened_ports=opened_ports),
        ):
            assert (
                await scan_register_windows.main(
                    [
                        "--slave",
                        str(_link.GATEWAY_DEVICE_ID),
                        "--start",
                        "41000",
                        "--end",
                        "41110",
                        "--window",
                        "10",
                        "--step",
                        "100",
                        "--function",
                        "holding",
                        "--only-ok",
                    ]
                )
                == 0
            )
        assert opened_ports == [_link.DEFAULT_PORT]
        out = capsys.readouterr().out
        assert "41000..41009 ok" in out
        assert "41100..41109 ok" in out

    async def test_watch_register_changes_ranges_and_change_detection_loop(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        # Default watched ranges must not overlap.
        seen: set[int] = set()
        for reg_range in watch_register_changes.DEFAULT_RANGES:
            addrs = set(range(reg_range.start, reg_range.end + 1))
            assert seen.isdisjoint(addrs)
            seen.update(addrs)

        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding[41120] = [3, 60, 0]
        iterations = 0
        closed = False

        @asynccontextmanager
        async def _tracking_open_link(_port: str) -> AsyncIterator[MockModbusConnection]:
            nonlocal closed
            try:
                yield link
            finally:
                closed = True

        async def _step_sleep(_seconds: float) -> None:
            nonlocal iterations
            iterations += 1
            if iterations == 1:
                # Round 2 sees identical values -> nothing printed.
                return
            if iterations == 2:
                # Round 3 sees a changed value -> printed with per-register diff.
                unit.holding[41120] = [3, 80, 0]
                return
            if iterations == 3:
                # Round 4 sees a read timeout -> printed as unavailable with detail.
                unit.fail_read(41120, ModbusTimeoutError("silent"))
                return
            if iterations == 4:
                # Round 5 sees the same timeout class with a different message -> suppressed.
                unit.fail_read(41120, ModbusTimeoutError("still silent"))
                return
            if iterations == 5:
                # Round 6 sees a different Modbus exception -> printed.
                unit.fail_read(41120, IllegalDataAddressError())
                return
            if iterations == 6:
                # Round 7 recovers to unchanged values -> printed with (recovered).
                unit.fail_read(41120, None)
                return
            if iterations == 7:
                # Round 8 drops again, then Round 9 recovers to changed values.
                unit.fail_read(41120, ModbusTimeoutError("blip"))
                return
            if iterations == 8:
                unit.fail_read(41120, None)
                unit.holding[41120] = [4, 80, 50]
                return
            raise asyncio.CancelledError

        with (
            patch.object(watch_register_changes, "open_link", _tracking_open_link),
            patch.object(asyncio, "sleep", side_effect=_step_sleep),
            patch.object(
                sys,
                "argv",
                ["watch_register_changes", "--slave", "2", "--range", "41120:3", "--interval", "0"],
            ),
            pytest.raises(asyncio.CancelledError),
        ):
            await watch_register_changes.main()

        assert closed is True
        change_lines = [
            line for line in capsys.readouterr().out.splitlines() if "41120..41122" in line
        ]
        # Header once + 7 distinct transitions (repeated timeout suppressed).
        assert len(change_lines) == 8
        assert "[3, 60, 0]" in change_lines[1]
        assert "->" not in change_lines[1]
        assert "[3, 80, 0]  (41121: 60->80)" in change_lines[2]
        assert "unavailable (ModbusTimeoutError: silent)" in change_lines[3]
        assert "unavailable (IllegalDataAddressError:" in change_lines[4]
        assert "[3, 80, 0]  (recovered)" in change_lines[5]
        assert "unavailable (ModbusTimeoutError: blip)" in change_lines[6]
        assert "[4, 80, 50]  (41120: 3->4, 41122: 0->50)" in change_lines[7]

    def test_watch_register_changes_cli_and_range_validation(self) -> None:
        parsed_colon = watch_register_changes.parse_range("41120:3")
        assert parsed_colon == watch_register_changes.RegisterRange(41120, 3)
        assert parsed_colon.end == 41122
        assert parsed_colon.label == "41120..41122"

        parsed_dash = watch_register_changes.parse_range("42000-42002")
        assert parsed_dash == watch_register_changes.RegisterRange(42000, 3)
        assert watch_register_changes.parse_range("0:120") == watch_register_changes.RegisterRange(
            0, 120
        )
        assert watch_register_changes.parse_range(
            "65535:1"
        ) == watch_register_changes.RegisterRange(65535, 1)

        for bad_range in ("0:121", "41000-41120", "41000:0", "41010-41000", "65535:2", "41000"):
            with pytest.raises(ArgumentTypeError):
                watch_register_changes.parse_range(bad_range)

        for bad_start, bad_count in (
            (-1, 1),
            (0, 0),
            (0, -1),
            (0, _link.MAX_REGISTERS_PER_READ + 1),
            (65535, 2),
            (True, 1),
            (10, True),
        ):
            with pytest.raises(ValueError):
                watch_register_changes.RegisterRange(bad_start, bad_count)

        assert watch_register_changes.parse_interval("0") == 0.0
        neg_zero = watch_register_changes.parse_interval("-0.0")
        assert neg_zero == 0.0 and str(neg_zero) == "0.0"
        assert watch_register_changes.parse_interval("2.5") == 2.5

        for bad_interval in ("-1", "-0.001", "nan", "NaN", "inf", "+inf", "-inf", "1e309", "abc"):
            with pytest.raises(ArgumentTypeError):
                watch_register_changes.parse_interval(bad_interval)

        for bad_args in (
            ["--slave", "2", "--interval", "-1"],
            ["--slave", "2", "--interval", "nan"],
            ["--slave", "2", "--interval", "inf"],
            ["--slave", "2", "--interval", "-inf"],
            ["--slave", "0"],
            ["--slave", "248"],
            ["--slave", "-1"],
            ["--slave", "abc"],
            ["--slave", "2", "--range", "41000:121"],
            ["--slave", "2", "--range", "41000-41120"],
        ):
            with pytest.raises(SystemExit):
                watch_register_changes.parse_args(bad_args)

        assert watch_register_changes.resolve_ranges(None) == watch_register_changes.DEFAULT_RANGES
        assert watch_register_changes.resolve_ranges([]) == watch_register_changes.DEFAULT_RANGES
        assert watch_register_changes.resolve_ranges(
            [
                watch_register_changes.RegisterRange(41120, 3),
                watch_register_changes.RegisterRange(41020, 2),
                watch_register_changes.RegisterRange(41120, 3),
            ]
        ) == (
            watch_register_changes.RegisterRange(41120, 3),
            watch_register_changes.RegisterRange(41020, 2),
        )

    async def test_watch_register_changes_read_errors_short_replies_and_formatting(self) -> None:
        from modbus_connection import ModbusExceptionError

        reg_range = watch_register_changes.RegisterRange(41120, 3)

        class _MutableStubReader:
            def __init__(self, reply: list[int] | Exception) -> None:
                self.reply = reply

            async def read_holding_registers(self, _address: int, _count: int) -> list[int]:
                if isinstance(self.reply, Exception):
                    raise self.reply
                return self.reply

            async def read_input_registers(self, _address: int, _count: int) -> list[int]:
                return []

        backing = [3, 60, 0]
        reader = _MutableStubReader(backing)
        reading = await watch_register_changes.read_range(reader, reg_range)
        backing[1] = 99
        assert reading.values == (3, 60, 0)
        assert reading.state_key == (3, 60, 0)

        for bad_reply, expected_count in (([], 0), ([3], 1), ([3, 60, 0, 1], 4)):
            short = await watch_register_changes.read_range(
                _MutableStubReader(bad_reply), reg_range
            )
            assert short.values is None
            assert short.state_key == f"unexpected_length:{expected_count}"
            assert short.error_detail == f"unexpected register count {expected_count}/3"

        bare_timeout = await watch_register_changes.read_range(
            _MutableStubReader(ModbusTimeoutError()), reg_range
        )
        assert bare_timeout.values is None
        assert bare_timeout.state_key == "ModbusTimeoutError"
        assert bare_timeout.error_detail == "ModbusTimeoutError"

        code_9 = await watch_register_changes.read_range(
            _MutableStubReader(ModbusExceptionError(9)), reg_range
        )
        code_10 = await watch_register_changes.read_range(
            _MutableStubReader(ModbusExceptionError(10)), reg_range
        )
        assert code_9.state_key == "ModbusExceptionError:9"
        assert code_10.state_key == "ModbusExceptionError:10"
        assert code_9.state_key != code_10.state_key

        with pytest.raises(ModbusConnectionError, match="port dropped"):
            await watch_register_changes.read_range(
                _MutableStubReader(ModbusConnectionError("port dropped")), reg_range
            )

        assert (
            watch_register_changes.format_change(
                reg_range,
                watch_register_changes.RangeReading(values=None),
                previous_reading=None,
                last_values=None,
                stamp="12:00:00",
            )
            == "12:00:00  41120..41122     unavailable"
        )
        # First valid reading after an initial error has no diff or (recovered) suffix.
        ok_reading = watch_register_changes.RangeReading(values=(3, 60, 0))
        assert (
            watch_register_changes.format_change(
                reg_range,
                ok_reading,
                previous_reading=bare_timeout,
                last_values=None,
                stamp="12:00:01",
            )
            == "12:00:01  41120..41122     [3, 60, 0]"
        )
        # Unchanged values without a prior error also emit no suffix.
        assert (
            watch_register_changes.format_change(
                reg_range,
                ok_reading,
                previous_reading=ok_reading,
                last_values=(3, 60, 0),
                stamp="12:00:02",
            )
            == "12:00:02  41120..41122     [3, 60, 0]"
        )

    async def test_watch_register_changes_prechecks_pacing_dedup_and_cleanup(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        import time

        # Forbidden gateway ranges fail before opening the link.
        opened = False

        @asynccontextmanager
        async def _never_open(_port: str) -> AsyncIterator[MockModbusConnection]:
            nonlocal opened
            opened = True
            yield MockModbusConnection()

        with (
            patch.object(watch_register_changes, "open_link", _never_open),
            pytest.raises(_link.ForbiddenReadError, match="41030"),
        ):
            await watch_register_changes.main(["--slave", "1", "--range", "41030:2"])
        assert opened is False

        # Duplicate ranges are deduplicated and sleep_interval subtracts round duration.
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding[41120] = [3, 60, 0]
        read_calls = 0
        clock = 100.0
        original_read = unit.read_holding_registers

        async def _counting_read(address: int, count: int) -> list[int]:
            nonlocal read_calls, clock
            read_calls += 1
            # Round 1 takes 0.4s (< 2.0s -> sleeps 1.6s); Round 2 takes 2.5s (> 2.0s -> sleeps 0.0s).
            clock += 0.4 if read_calls == 1 else 2.5
            return await original_read(address, count)

        sleeps: list[float] = []

        async def _record_sleep(seconds: float) -> None:
            sleeps.append(seconds)
            if len(sleeps) >= 2:
                raise asyncio.CancelledError

        with (
            patch.object(unit, "read_holding_registers", side_effect=_counting_read),
            patch.object(watch_register_changes, "open_link", _fake_open_link(link)),
            patch.object(time, "monotonic", side_effect=lambda: clock),
            patch.object(asyncio, "sleep", side_effect=_record_sleep),
            pytest.raises(asyncio.CancelledError),
        ):
            await watch_register_changes.main(
                [
                    "--slave",
                    "2",
                    "--range",
                    "41120:3",
                    "--range",
                    "41120-41122",
                    "--interval",
                    "2.0",
                ]
            )

        assert read_calls == 2  # 1 deduplicated read per round across 2 rounds.
        assert sleeps == pytest.approx([1.6, 0.0])
        out = capsys.readouterr().out
        assert out.count("  41120..41122\n") == 1

        # Lost connection and KeyboardInterrupt both propagate and close the link cleanly.
        for error, expected_type in (
            (ModbusConnectionError("usb unplugged"), ModbusConnectionError),
            (KeyboardInterrupt(), KeyboardInterrupt),
        ):
            cleanup_link = MockModbusConnection()
            cleanup_unit = cleanup_link.for_unit(2)
            cleanup_unit.holding[41120] = [3, 60, 0]
            closed = False

            @asynccontextmanager
            async def _cleanup_open_link(
                _port: str,
                *,
                _link: MockModbusConnection = cleanup_link,
            ) -> AsyncIterator[MockModbusConnection]:
                nonlocal closed
                try:
                    yield _link
                finally:
                    closed = True

            async def _interrupt_read(
                _address: int,
                _count: int,
                *,
                _err: BaseException = error,
            ) -> list[int]:
                raise _err

            with (
                patch.object(cleanup_unit, "read_holding_registers", side_effect=_interrupt_read),
                patch.object(watch_register_changes, "open_link", _cleanup_open_link),
                pytest.raises(expected_type),
            ):
                await watch_register_changes.main(["--slave", "2", "--range", "41120:3"])
            assert closed is True


class TestFrontendCodegenTools:
    def test_ws_types_and_translations_scripts_are_in_sync(self) -> None:
        assert generate_ws_types.main(["--check"]) == 0
        assert sync_translations.main(["--check"]) == 0

    def test_generate_ws_types_rejects_unsupported_ast_and_detects_drift(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        bad_schema = tmp_path / "schemas.py"
        bad_schema.write_text(
            "from typing import TypedDict\n\nclass Bad(TypedDict):\n    x: set[str]\n",
            encoding="utf-8",
        )
        with pytest.raises(ValueError, match="Unsupported schema annotation AST"):
            generate_ws_types.generate_ts_source(bad_schema)

        out_file = tmp_path / "ws_types.ts"
        monkeypatch.setattr(generate_ws_types, "REPO_ROOT", tmp_path)
        monkeypatch.setattr(generate_ws_types, "OUTPUT_PATH", out_file)

        # Missing output file fails --check cleanly.
        assert generate_ws_types.main(["--check"]) == 1
        assert "out of sync" in capsys.readouterr().out

        out_file.write_text("// stale\n", encoding="utf-8")
        assert generate_ws_types.main(["--check"]) == 1
        assert "out of sync" in capsys.readouterr().out

        assert generate_ws_types.main([]) == 0
        assert out_file.read_text(encoding="utf-8") == generate_ws_types.generate_ts_source()
        assert generate_ws_types.main(["--check"]) == 0

    def test_generate_ws_types_supports_qualifiers_tuples_inheritance_and_rejects_external_types(
        self, tmp_path: Path
    ) -> None:
        rich_schema = tmp_path / "rich_schemas.py"
        rich_schema.write_text(
            "from collections.abc import Mapping\n"
            "from typing import Any, Literal, NotRequired, ReadOnly, Required, TypedDict\n\n"
            'type Tag = Literal["a", "b", 1, True, None]\n\n'
            "class Base(TypedDict):\n"
            "    id: ReadOnly[str]\n\n"
            "class Child(Base, total=False):\n"
            "    req: Required[Tag]\n"
            "    opt_ro: ReadOnly[NotRequired[int | None]]\n"
            "    flags: list[bool]\n"
            "    nullable_items: list[str | None]\n"
            "    pair: tuple[int, str]\n"
            "    nums: tuple[int, ...]\n"
            "    opt_nums: tuple[int | None, ...]\n"
            "    counts: dict[str, int]\n"
            "    meta: Mapping[str, float]\n"
            "    raw: Any\n",
            encoding="utf-8",
        )
        rendered = generate_ws_types.generate_ts_source(rich_schema)
        assert 'export type Tag = "a" | "b" | 1 | true | null;' in rendered
        assert "export interface Base {\n  readonly id: string;\n}" in rendered
        assert "export interface Child extends Base {" in rendered
        assert "  req: Tag;" in rendered
        assert "  readonly opt_ro?: number | null;" in rendered
        assert "  flags?: boolean[];" in rendered
        assert "  nullable_items?: Array<string | null>;" in rendered
        assert "  pair?: readonly [number, string];" in rendered
        assert "  nums?: readonly number[];" in rendered
        assert "  opt_nums?: ReadonlyArray<number | null>;" in rendered
        assert "  counts?: Record<string, number>;" in rendered
        assert "  meta?: Readonly<Record<string, number>>;" in rendered
        assert "  raw?: unknown;" in rendered

        external_schema = tmp_path / "external_schemas.py"
        external_schema.write_text(
            "from typing import TypedDict\n\n"
            "class BadExternal(TypedDict):\n"
            "    status: WriteStatus\n",
            encoding="utf-8",
        )
        with pytest.raises(ValueError, match="Unknown or non-local schema type 'WriteStatus'"):
            generate_ws_types.generate_ts_source(external_schema)

        bad_total = tmp_path / "bad_total.py"
        bad_total.write_text(
            "from typing import TypedDict\n\nclass BadTotal(TypedDict, total=1):\n    x: int\n",
            encoding="utf-8",
        )
        with pytest.raises(ValueError, match="Unsupported TypedDict total="):
            generate_ws_types.generate_ts_source(bad_total)

    def test_generate_ws_types_supports_forward_refs_nested_unions_literals_and_qualified_typing(
        self, tmp_path: Path
    ) -> None:
        schema = tmp_path / "advanced_schemas.py"
        schema.write_text(
            "import collections.abc\n"
            "import typing\n"
            "from typing import Literal, Optional, TypedDict, Union\n\n"
            'type Escaped = Literal[\'quote"here\', "back\\\\slash", "line\\nbreak", '
            '"sep\\u2028", -1, +2, 0, False, None]\n'
            'type NestedLit = Literal[Literal["x"], "y"]\n'
            'type MaybeLeaf = "Leaf | None"\n\n'
            "class Empty(typing.TypedDict):\n"
            "    ...\n\n"
            "class PassEmpty(TypedDict):\n"
            "    pass\n\n"
            "class PartialBase(TypedDict, total=False):\n"
            "    optional_flag: bool\n\n"
            "class Node(PartialBase):\n"
            '    leaf: "Leaf"\n'
            '    leaves: list["Leaf"]\n'
            '    qualified: "typing.ReadOnly[typing.NotRequired[Leaf]]"\n'
            "    children: list[Node]\n"
            "    opt_name: Optional[str]\n"
            '    qualified_opt_lit: typing.Optional[typing.Literal["ok"]]\n'
            "    mixed: Union[int, str, None]\n"
            "    nested_union_items: list[Union[str, int]]\n"
            "    seq: collections.abc.Sequence[str | None]\n"
            "    mapping: collections.abc.Mapping[str, typing.Any]\n"
            "    empty_tuple: tuple[()]\n"
            "    neg_list: list[Literal[-1]]\n"
            "    neg_tuple: tuple[Literal[-1], ...]\n\n"
            "class Leaf(TypedDict):\n"
            "    value: int\n",
            encoding="utf-8",
        )
        rendered = generate_ws_types.generate_ts_source(schema)
        assert (
            'export type Escaped = "quote\\"here" | "back\\\\slash" | "line\\nbreak" '
            '| "sep\\u2028" | -1 | 2 | 0 | false | null;'
        ) in rendered
        assert 'export type NestedLit = "x" | "y";' in rendered
        assert "export type MaybeLeaf = Leaf | null;" in rendered
        assert "export interface Empty {\n}" in rendered
        assert "export interface PassEmpty {\n}" in rendered
        assert "export interface PartialBase {\n  optional_flag?: boolean;\n}" in rendered
        assert "export interface Node extends PartialBase {" in rendered
        assert "  leaf: Leaf;" in rendered
        assert "  leaves: Leaf[];" in rendered
        assert "  readonly qualified?: Leaf;" in rendered
        assert "  children: Node[];" in rendered
        assert "  opt_name: string | null;" in rendered
        assert '  qualified_opt_lit: "ok" | null;' in rendered
        assert "  mixed: number | string | null;" in rendered
        assert "  nested_union_items: Array<string | number>;" in rendered
        assert "  seq: ReadonlyArray<string | null>;" in rendered
        assert "  mapping: Readonly<Record<string, unknown>>;" in rendered
        assert "  empty_tuple: readonly [];" in rendered
        assert "  neg_list: Array<-1>;" in rendered
        assert "  neg_tuple: ReadonlyArray<-1>;" in rendered
        assert "export interface Leaf {\n  value: number;\n}" in rendered

    @pytest.mark.parametrize(
        ("source", "error_pattern"),
        [
            (
                "from typing import NotRequired, Required, TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: Required[NotRequired[int]]\n",
                "Conflicting Required/NotRequired qualifiers",
            ),
            (
                "from typing import NotRequired, TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: NotRequired[int] | None\n",
                "Field qualifier 'NotRequired' is only valid at the top level",
            ),
            (
                "from typing import ReadOnly\ntype Bad = ReadOnly[str]\n",
                "Field qualifier 'ReadOnly' is only valid at the top level",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict):\n    x: 42\n",
                "Unsupported schema annotation AST",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict):\n    x: \"'a'\"\n",
                "Unsupported string literal outside Literal",
            ),
            (
                'from typing import TypedDict\nclass Bad(TypedDict):\n    x: "int |"\n',
                "Invalid forward-reference annotation",
            ),
            (
                "from typing import Literal\ntype Bad = Literal[()]\n",
                r"Literal\[\.\.\.\] requires at least one argument",
            ),
            (
                "from typing import Literal\ntype Bad = Literal[int]\n",
                "Unsupported Literal argument AST",
            ),
            (
                "from typing import Literal\ntype Bad = Literal[1.5]\n",
                "Unsupported Literal argument AST",
            ),
            (
                "from typing import Literal\ntype Bad = Literal[-True]\n",
                "Unsupported Literal argument AST",
            ),
            (
                "from typing import Optional, TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: Optional[int, str]\n",
                r"Optional\[\.\.\.\] expects a single type argument",
            ),
            (
                "from typing import Union\ntype Bad = Union[()]\n",
                r"Union\[\.\.\.\] requires at least one type argument",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict, totla=False):\n    x: int\n",
                "Unsupported TypedDict keyword argument 'totla'",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict, ExternalBase):\n    x: int\n",
                "Unsupported TypedDict base on Bad",
            ),
            (
                "from typing import TypedDict\nclass Loop(TypedDict, Loop):\n    x: int\n",
                "cannot inherit from itself",
            ),
            (
                "import typing\n"
                "from typing import TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: typing.Unknown[int]\n",
                "Unsupported schema annotation AST",
            ),
            (
                "import collections.abc\n"
                "from typing import TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: collections.abc.Callable[[int], int]\n",
                "Unsupported schema annotation AST",
            ),
            (
                "import other\n"
                "from typing import TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: other.Thing\n",
                "Unsupported schema annotation AST",
            ),
            (
                "import other\n"
                "from typing import TypedDict\n"
                "class Bad(TypedDict):\n"
                "    x: other.Box[int]\n",
                "Unsupported schema annotation AST",
            ),
            (
                "type Box[T] = list[T]\n",
                "Generic type aliases are not supported",
            ),
            (
                "from typing import TypedDict\nclass Box[T](TypedDict):\n    x: T\n",
                "Generic TypedDict classes are not supported",
            ),
            (
                "type Dup = str\ntype Dup = int\n",
                "Duplicate schema type declaration: 'Dup'",
            ),
            (
                "from typing import TypedDict\ntype Dup = str\nclass Dup(TypedDict):\n    x: int\n",
                "Duplicate schema type declaration: 'Dup'",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict):\n    x: int\n    x: str\n",
                "Duplicate field 'x' in TypedDict Bad",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict):\n    x: int = 1\n",
                "must not have a default value",
            ),
            (
                "from typing import TypedDict\nclass Bad(TypedDict):\n    x = int\n",
                "Unsupported statement in TypedDict Bad",
            ),
        ],
    )
    def test_generate_ws_types_rejects_invalid_schema_constructs(
        self, tmp_path: Path, source: str, error_pattern: str
    ) -> None:
        bad_schema = tmp_path / "bad_schema.py"
        bad_schema.write_text(source, encoding="utf-8")
        with pytest.raises(ValueError, match=error_pattern):
            generate_ws_types.generate_ts_source(bad_schema)

    def test_generate_ws_types_cli_handles_io_errors_non_utf8_and_atomic_writes(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        schema = tmp_path / "schemas.py"
        schema.write_text(
            "from typing import TypedDict\n\nclass Ping(TypedDict):\n    ok: bool\n",
            encoding="utf-8",
        )
        # Keep OUTPUT_PATH outside REPO_ROOT to verify _display_path fallback.
        repo_dir = tmp_path / "repo"
        repo_dir.mkdir()
        out_dir = tmp_path / "external_out"
        out_file = out_dir / "ws_types.ts"

        monkeypatch.setattr(generate_ws_types, "REPO_ROOT", repo_dir)
        monkeypatch.setattr(generate_ws_types, "SCHEMAS_PATH", schema)
        monkeypatch.setattr(generate_ws_types, "OUTPUT_PATH", out_file)

        # Dynamic SCHEMAS_PATH lookup works for both generate_ts_source() and main().
        expected = generate_ws_types.generate_ts_source()
        assert "export interface Ping {\n  ok: boolean;\n}" in expected
        assert generate_ws_types.main([]) == 0
        raw_bytes = out_file.read_bytes()
        assert b"\r\n" not in raw_bytes
        assert raw_bytes.decode("utf-8") == expected
        assert generate_ws_types.main(["--check"]) == 0
        capsys.readouterr()

        # Non-UTF-8 output fails --check with a clean stderr diagnostic.
        out_file.write_bytes(b"\xff\xfe\x00")
        assert generate_ws_types.main(["--check"]) == 1
        assert "not valid UTF-8" in capsys.readouterr().err

        # Atomic write preserves existing file and cleans up temporary sibling on failure.
        out_file.write_text("// previous valid content\n", encoding="utf-8")

        def _failing_replace(self: Path, target: Path) -> Path:
            raise OSError("simulated replace failure")

        with patch.object(Path, "replace", _failing_replace):
            assert generate_ws_types.main([]) == 1
        assert "Could not write" in capsys.readouterr().err
        assert out_file.read_text(encoding="utf-8") == "// previous valid content\n"
        assert list(out_dir.iterdir()) == [out_file]

        # Directory as OUTPUT_PATH fails cleanly in both --check and write modes.
        dir_output = tmp_path / "dir_output"
        dir_output.mkdir()
        monkeypatch.setattr(generate_ws_types, "OUTPUT_PATH", dir_output)
        assert generate_ws_types.main(["--check"]) == 1
        assert "Could not read" in capsys.readouterr().err
        assert generate_ws_types.main([]) == 1
        assert "Could not write" in capsys.readouterr().err

        # Missing, non-UTF-8, and syntactically invalid SCHEMAS_PATH fail cleanly with exit 1.
        monkeypatch.setattr(generate_ws_types, "OUTPUT_PATH", out_file)
        monkeypatch.setattr(generate_ws_types, "SCHEMAS_PATH", tmp_path / "missing.py")
        assert generate_ws_types.main(["--check"]) == 1
        assert "Failed to generate types" in capsys.readouterr().err

        bad_utf8_schema = tmp_path / "non_utf8.py"
        bad_utf8_schema.write_bytes(b"\x80\x81\x82")
        monkeypatch.setattr(generate_ws_types, "SCHEMAS_PATH", bad_utf8_schema)
        assert generate_ws_types.main(["--check"]) == 1
        assert "Failed to generate types" in capsys.readouterr().err

        syntax_err_schema = tmp_path / "broken.py"
        syntax_err_schema.write_text("class Broken(:\n", encoding="utf-8")
        monkeypatch.setattr(generate_ws_types, "SCHEMAS_PATH", syntax_err_schema)
        assert generate_ws_types.main([]) == 1
        assert "Failed to generate types" in capsys.readouterr().err

    def test_sync_translations_reports_parity_hassfest_and_out_of_sync_errors(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        base = tmp_path / "en.json"
        bad_root = tmp_path / "bad_root.json"
        bad_tree = tmp_path / "de.json"
        nested_mismatch = tmp_path / "fr.json"
        base.write_text(
            json.dumps(
                {
                    "title": "Hello {name}",
                    "subtitle": "Keep me",
                    "items": ["{count} rooms", {"nested": "{x}"}],
                    "flag": True,
                }
            ),
            encoding="utf-8",
        )
        bad_root.write_text(json.dumps(["not", "an", "object"]), encoding="utf-8")
        bad_tree.write_text(
            json.dumps(
                {
                    "title": "Hallo '{wrong}'",
                    "items": ["only-one"],
                    "flag": "wrong-type",
                    "extra": "x",
                }
            ),
            encoding="utf-8",
        )
        nested_mismatch.write_text(
            json.dumps(
                {
                    "title": "Bonjour {name}",
                    "subtitle": "Garde-moi",
                    "items": ["{count} pieces", {"nested": "{y}"}],
                    "flag": True,
                }
            ),
            encoding="utf-8",
        )

        root_errors = sync_translations.validate_json_tree_parity(bad_root, [base])
        assert any("root must be a JSON object" in err for err in root_errors)

        parity_errors = sync_translations.validate_json_tree_parity(
            base, [bad_root, bad_tree, nested_mismatch]
        )
        assert any("root must be a JSON object" in err for err in parity_errors)
        assert any("missing 1 keys" in err for err in parity_errors)
        assert any("extra 1 keys" in err for err in parity_errors)
        assert any("placeholder mismatch" in err for err in parity_errors)
        assert any("list length mismatch" in err for err in parity_errors)
        assert any("type mismatch" in err for err in parity_errors)
        assert any("items[1].nested" in err for err in parity_errors)

        hassfest_errors = sync_translations.validate_hassfest_strings([bad_tree])
        assert any("quoted placeholder forbidden by Hassfest" in err for err in hassfest_errors)

        # Non-flat card i18n section raises ValueError during generation.
        locale_dir = tmp_path / "locale"
        locale_dir.mkdir()
        (locale_dir / "en.json").write_text(
            json.dumps({"common_ui": {"nested": {"bad": "value"}}}), encoding="utf-8"
        )
        monkeypatch.setattr(sync_translations, "LOCALE_DIR", locale_dir)
        with pytest.raises(ValueError, match="must be a flat string map"):
            sync_translations.generate_card_i18n_sources()

        # --check fails when EN translation, card i18n, or locale codes drift.
        translations_dir = tmp_path / "translations"
        translations_dir.mkdir()
        strings_path = tmp_path / "strings.json"
        strings_path.write_text(json.dumps({"a": "ok"}), encoding="utf-8")
        en_trans = translations_dir / "en.json"
        en_trans.write_text(json.dumps({"a": "stale"}), encoding="utf-8")
        (translations_dir / "de.json").write_text(json.dumps({"a": "ok"}), encoding="utf-8")
        monkeypatch.setattr(sync_translations, "STRINGS_PATH", strings_path)
        monkeypatch.setattr(sync_translations, "EN_TRANSLATION_PATH", en_trans)
        monkeypatch.setattr(sync_translations, "TRANSLATIONS_DIR", translations_dir)
        monkeypatch.setattr(sync_translations, "sync_card_i18n", lambda *, check_only=False: False)
        assert sync_translations.main(["--check"]) == 1
        err_out = capsys.readouterr().err
        assert "translations/en.json is out of sync" in err_out
        assert "frontend/src/generated/i18n/*.ts is out of sync" in err_out
        assert "Locale code mismatch" in err_out

    def test_sync_card_i18n_generates_detects_drift_and_prunes_stale_modules(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        locale_dir = tmp_path / "locale"
        locale_dir.mkdir()
        out_dir = tmp_path / "generated_i18n"
        en_catalog = {
            section: {"label": f"EN {section}"}
            for section, *_ in sync_translations.CARD_I18N_SECTIONS
        }
        de_catalog = {
            section: {"label": f"DE {section}"}
            for section, *_ in sync_translations.CARD_I18N_SECTIONS
        }
        (locale_dir / "en.json").write_text(json.dumps(en_catalog), encoding="utf-8")
        (locale_dir / "de.json").write_text(json.dumps(de_catalog), encoding="utf-8")

        monkeypatch.setattr(sync_translations, "LOCALE_DIR", locale_dir)
        monkeypatch.setattr(sync_translations, "CARD_I18N_OUTPUT_DIR", out_dir)

        # Initial check sees missing output files without writing them.
        assert sync_translations.sync_card_i18n(check_only=True) is False
        assert not out_dir.exists()

        # Sync writes all expected card modules and becomes clean on re-check.
        assert sync_translations.sync_card_i18n(check_only=False) is False
        assert sync_translations.sync_card_i18n(check_only=True) is True
        expected_stems = {f"{stem}.ts" for _, stem, _, _ in sync_translations.CARD_I18N_SECTIONS}
        assert {p.name for p in out_dir.glob("*.ts")} == expected_stems
        common_ts = (out_dir / "common.ts").read_text(encoding="utf-8")
        assert 'export type CardLocale = "en" | "de";' in common_ts

        # Stale generated .ts module triggers check failure without deleting, then is pruned on sync.
        stale_file = out_dir / "obsolete.ts"
        stale_file.write_text("// obsolete\n", encoding="utf-8")
        assert sync_translations.sync_card_i18n(check_only=True) is False
        assert stale_file.exists()
        assert sync_translations.sync_card_i18n(check_only=False) is False
        assert not stale_file.exists()
        assert sync_translations.sync_card_i18n(check_only=True) is True

    def test_sync_translations_validates_hassfest_keys(self, tmp_path: Path) -> None:
        valid_path = tmp_path / "valid.json"
        valid_path.write_text(
            json.dumps(
                {
                    "a": "ok",
                    "entity_name": {"foo-bar_2": "value"},
                    "items": [{"nested_key": "ok"}],
                }
            ),
            encoding="utf-8",
        )
        assert sync_translations.validate_hassfest_strings([valid_path]) == []

        invalid_path = tmp_path / "invalid.json"
        invalid_path.write_text(
            json.dumps(
                {
                    "BadUpper": "x",
                    "_leading": "y",
                    "nested": {"bad space": "z"},
                    "items": [{"trailing_": "w"}],
                }
            ),
            encoding="utf-8",
        )
        errors = sync_translations.validate_hassfest_strings([invalid_path])
        assert len(errors) == 4
        assert any("BadUpper" in err for err in errors)
        assert any("_leading" in err for err in errors)
        assert any("bad space" in err for err in errors)
        assert any("trailing_" in err for err in errors)

    def test_sync_translations_validates_hassfest_lists_values_and_json_errors(
        self, tmp_path: Path
    ) -> None:
        list_issues = tmp_path / "list_issues.json"
        list_issues.write_text(
            json.dumps(
                {
                    "ok_possessive": '"{unit}\'s filter"',
                    "ok_escaped": "Literal '{{x}}'",
                    "items": [
                        "Hello '{name}'",
                        {"nested_msg": 'See "{count}"'},
                        [["'{deep}'"]],
                        "   ",
                        42,
                        "Unclosed {placeholder",
                    ],
                }
            ),
            encoding="utf-8",
        )
        errors = sync_translations.validate_hassfest_strings([list_issues])
        assert any("items[0]" in err and "quoted placeholder" in err for err in errors)
        assert any("items[1].nested_msg" in err and "quoted placeholder" in err for err in errors)
        assert any("items[2][0][0]" in err and "quoted placeholder" in err for err in errors)
        assert any("items[3]" in err and "must not be empty" in err for err in errors)
        assert any("items[4]" in err and "must be a string, got int" in err for err in errors)
        assert any("items[5]" in err and "invalid placeholder syntax" in err for err in errors)
        assert not any("ok_possessive" in err for err in errors)
        assert not any("ok_escaped" in err for err in errors)

        dup_path = tmp_path / "dup.json"
        dup_path.write_text('{"a": "one", "a": "two"}', encoding="utf-8")
        null_root = tmp_path / "null_root.json"
        null_root.write_text("null", encoding="utf-8")
        bad_json = tmp_path / "bad.json"
        bad_json.write_text("{broken", encoding="utf-8")
        bad_utf8 = tmp_path / "bad_utf8.json"
        bad_utf8.write_bytes(b"\xff\xfe\x00")
        missing_path = tmp_path / "missing.json"

        load_errors = sync_translations.validate_hassfest_strings(
            [dup_path, null_root, bad_json, bad_utf8, missing_path]
        )
        assert any("duplicate JSON key 'a'" in err for err in load_errors)
        assert any("null_root.json: root must be a JSON object" in err for err in load_errors)
        assert any("bad.json: invalid JSON" in err for err in load_errors)
        assert any("bad_utf8.json: unable to read file" in err for err in load_errors)
        assert any("missing.json: file not found" in err for err in load_errors)

    def test_sync_translations_checks_duplicates_empty_dicts_dotted_keys_and_placeholders(
        self, tmp_path: Path
    ) -> None:
        base = tmp_path / "en.json"
        base.write_text(
            json.dumps(
                {
                    "empty_sec": {},
                    "a.b": "dotted",
                    "section": {"leaf": "ok"},
                    "escaped": "Literal {{name}}",
                    "plain": "Hello",
                    "broken_base": "Bad {unclosed",
                }
            ),
            encoding="utf-8",
        )
        target = tmp_path / "de.json"
        target.write_text(
            json.dumps(
                {
                    "extra_empty": {},
                    "a": {"b": "nested"},
                    "section": "not-a-dict",
                    "escaped": "Live {name}",
                    "plain": "Hallo {bad-key}",
                    "broken_base": "Also {bad",
                }
            ),
            encoding="utf-8",
        )
        dup_target = tmp_path / "fr.json"
        dup_target.write_text('{"dup": "1", "dup": "2"}', encoding="utf-8")
        missing_target = tmp_path / "es.json"

        errors = sync_translations.validate_json_tree_parity(
            base, [base, target, dup_target, missing_target]
        )
        assert any("en.json [broken_base]: invalid placeholder syntax" in err for err in errors)
        assert any("de.json: missing 2 keys (first: a.b)" in err for err in errors)
        assert any("de.json: extra 2 keys (first: a)" in err for err in errors)
        assert any(
            "de.json [section]: type mismatch expected=dict got=str" in err for err in errors
        )
        assert any("de.json [escaped]: placeholder mismatch" in err for err in errors)
        assert any("de.json [plain]: placeholder mismatch" in err for err in errors)
        assert any("de.json [broken_base]: invalid placeholder syntax" in err for err in errors)
        assert any("fr.json: duplicate JSON key 'dup'" in err for err in errors)
        assert any("es.json: file not found" in err for err in errors)

        # Matching escaped literal braces pass cleanly; format-spec / conversion mismatches fail.
        esc_en = tmp_path / "esc_en.json"
        esc_de = tmp_path / "esc_de.json"
        esc_en.write_text(
            json.dumps({"msg": "Literal {{name}} and {val:.1f} {tag!r}"}), encoding="utf-8"
        )
        esc_de.write_text(
            json.dumps({"msg": "Wörtlich {{name}} und {val:.1f} {tag!r}"}), encoding="utf-8"
        )
        assert sync_translations.validate_json_tree_parity(esc_en, [esc_de]) == []
        esc_de.write_text(
            json.dumps({"msg": "Wörtlich {{name}} und {val:.2f} {tag}"}), encoding="utf-8"
        )
        fmt_errors = sync_translations.validate_json_tree_parity(esc_en, [esc_de])
        assert any("placeholder mismatch" in err for err in fmt_errors)

        # Missing base file returns a clean error without raising.
        assert sync_translations.validate_json_tree_parity(tmp_path / "nope.json", [target]) == [
            "nope.json: file not found"
        ]

    def test_sync_card_i18n_handles_missing_en_escaping_and_corrupt_outputs(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        locale_dir = tmp_path / "locale"
        locale_dir.mkdir()
        out_dir = tmp_path / "generated_i18n"
        monkeypatch.setattr(sync_translations, "LOCALE_DIR", locale_dir)
        monkeypatch.setattr(sync_translations, "CARD_I18N_OUTPUT_DIR", out_dir)

        # Missing locale/en.json raises descriptive ValueError instead of raw KeyError.
        (locale_dir / "de.json").write_text(json.dumps({"common_ui": {"a": "b"}}), encoding="utf-8")
        with pytest.raises(ValueError, match="Missing required English locale file"):
            sync_translations.generate_card_i18n_sources()

        # Duplicate JSON key inside locale catalog raises ValueError.
        (locale_dir / "en.json").write_text(
            '{"common_ui": {"a": "1", "a": "2"}}',
            encoding="utf-8",
        )
        with pytest.raises(ValueError, match="duplicate JSON key 'a'"):
            sync_translations.generate_card_i18n_sources()

        # Case-folded duplicate locale filenames raise ValueError instead of silently overwriting.
        with (
            patch.object(
                Path,
                "glob",
                return_value=[locale_dir / "de.json", locale_dir / "DE.json"],
            ),
            pytest.raises(ValueError, match="Duplicate locale code 'de'"),
        ):
            sync_translations.generate_card_i18n_sources()

        # Mismatched card section keys between EN and DE raise ValueError.
        en_catalog = {
            section.section_key: {"label": f"EN {section.section_key}"}
            for section in sync_translations.CARD_I18N_SECTIONS
        }
        de_catalog = {
            section.section_key: {"label": f"DE {section.section_key}"}
            for section in sync_translations.CARD_I18N_SECTIONS
        }
        de_catalog["common_ui"] = {"other": "DE"}
        (locale_dir / "en.json").write_text(json.dumps(en_catalog), encoding="utf-8")
        (locale_dir / "de.json").write_text(json.dumps(de_catalog), encoding="utf-8")
        with pytest.raises(ValueError, match="keys do not match locale/en.json"):
            sync_translations.generate_card_i18n_sources()

        # U+2028 / U+2029 line/paragraph separators are escaped safely in TS output.
        en_catalog["common_ui"]["label"] = 'Quote "x" \\ line\u2028sep\u2029end (m³/h)'
        de_catalog["common_ui"] = {"label": "Anführung „x“ \u2028\u2029 (m³/h)"}
        (locale_dir / "en.json").write_text(json.dumps(en_catalog), encoding="utf-8")
        (locale_dir / "de.json").write_text(json.dumps(de_catalog), encoding="utf-8")
        sources = sync_translations.generate_card_i18n_sources()
        assert "\u2028" not in sources["common.ts"]
        assert "\u2029" not in sources["common.ts"]
        assert "\\u2028" in sources["common.ts"]
        assert "\\u2029" in sources["common.ts"]
        assert "m³/h" in sources["common.ts"]

        # Corrupt non-UTF-8 output file is reported out of sync in --check and fixed on sync.
        out_dir.mkdir(parents=True)
        (out_dir / "common.ts").write_bytes(b"\xff\xfe\x00invalid")
        assert sync_translations.sync_card_i18n(check_only=True) is False
        assert (out_dir / "common.ts").read_bytes() == b"\xff\xfe\x00invalid"
        assert sync_translations.sync_card_i18n(check_only=False) is False
        assert sync_translations.sync_card_i18n(check_only=True) is True

    def test_sync_translations_main_validates_before_card_sync_and_handles_errors_cleanly(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        strings_path = tmp_path / "strings.json"
        translations_dir = tmp_path / "translations"
        locale_dir = tmp_path / "locale"
        out_dir = tmp_path / "generated_i18n"
        translations_dir.mkdir()
        locale_dir.mkdir()
        en_trans = translations_dir / "en.json"

        monkeypatch.setattr(sync_translations, "STRINGS_PATH", strings_path)
        monkeypatch.setattr(sync_translations, "EN_TRANSLATION_PATH", en_trans)
        monkeypatch.setattr(sync_translations, "TRANSLATIONS_DIR", translations_dir)
        monkeypatch.setattr(sync_translations, "LOCALE_DIR", locale_dir)
        monkeypatch.setattr(sync_translations, "CARD_I18N_OUTPUT_DIR", out_dir)

        # Missing strings.json and locale/en.json return exit code 1 with clean stderr messages.
        assert sync_translations.main(["--check"]) == 1
        err_missing = capsys.readouterr().err
        assert "strings.json: file not found" in err_missing
        assert "en.json: file not found" in err_missing
        assert not en_trans.exists()
        assert not out_dir.exists()

        # Valid strings/translations paired with a non-flat card section exits 1 cleanly (no crash).
        strings_path.write_text(json.dumps({"title": "Hello {name}"}), encoding="utf-8")
        en_trans.write_text(json.dumps({"title": "Hello {name}"}), encoding="utf-8")
        (translations_dir / "de.json").write_text(
            json.dumps({"title": "Hallo {name}"}), encoding="utf-8"
        )
        non_flat_locale = {"common_ui": {"nested": {"bad": "value"}}}
        (locale_dir / "en.json").write_text(json.dumps(non_flat_locale), encoding="utf-8")
        (locale_dir / "de.json").write_text(json.dumps(non_flat_locale), encoding="utf-8")
        out_dir.mkdir()
        sentinel_ts = out_dir / "common.ts"
        sentinel_ts.write_text("// existing\n", encoding="utf-8")

        assert sync_translations.main([]) == 1
        assert "must be a flat string map" in capsys.readouterr().err
        assert sentinel_ts.read_text(encoding="utf-8") == "// existing\n"

        # Locale parity error prevents sync_card_i18n from overwriting or pruning generated files.
        en_catalog = {
            section.section_key: {"label": f"EN {section.section_key}"}
            for section in sync_translations.CARD_I18N_SECTIONS
        }
        de_catalog = {
            section.section_key: {"label": f"DE {section.section_key}"}
            for section in sync_translations.CARD_I18N_SECTIONS
        }
        de_catalog["room_card"] = {}
        (locale_dir / "en.json").write_text(json.dumps(en_catalog), encoding="utf-8")
        (locale_dir / "de.json").write_text(json.dumps(de_catalog), encoding="utf-8")
        stale_ts = out_dir / "obsolete.ts"
        stale_ts.write_text("// keep until valid\n", encoding="utf-8")

        assert sync_translations.main([]) == 1
        assert "missing 1 keys" in capsys.readouterr().err
        assert sentinel_ts.read_text(encoding="utf-8") == "// existing\n"
        assert stale_ts.exists()

        # Once locale parity is restored, --check detects drift without mutating, and sync fixes it.
        de_catalog["room_card"] = {"label": "DE room_card"}
        (locale_dir / "de.json").write_text(json.dumps(de_catalog), encoding="utf-8")
        en_trans.unlink()

        assert sync_translations.main(["--check"]) == 1
        check_err = capsys.readouterr().err
        assert "translations/en.json is out of sync" in check_err
        assert "frontend/src/generated/i18n/*.ts is out of sync" in check_err
        assert not en_trans.exists()
        assert stale_ts.exists()

        assert sync_translations.main([]) == 0
        assert "i18n sync & parity check OK" in capsys.readouterr().out
        assert en_trans.read_text(encoding="utf-8") == strings_path.read_text(encoding="utf-8")
        assert not stale_ts.exists()
        assert sync_translations.main(["--check"]) == 0

        # OSError during EN translation sync exits 1 cleanly instead of raising.
        monkeypatch.setattr(
            sync_translations,
            "sync_english_translation",
            lambda *, check_only=False: _raise(OSError("disk full")),
        )
        assert sync_translations.main([]) == 1
        assert "unable to sync file: disk full" in capsys.readouterr().err


class TestShipPrTool:
    @pytest.mark.parametrize("branch", ["main", "master", "HEAD"])
    def test_refuses_default_or_detached_branch(
        self, branch: str, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with patch.object(ship_pr, "_current_branch", return_value=branch):
            assert ship_pr.main([]) == 2
        err = capsys.readouterr().err
        assert f"Refusing to ship from '{branch}'" in err
        if branch == "HEAD":
            assert "detached HEAD" in err

    def test_refuses_origin_default_branch(self, capsys: pytest.CaptureFixture[str]) -> None:
        with (
            patch.object(ship_pr, "_current_branch", return_value="develop"),
            patch.object(ship_pr, "_origin_default_branch", return_value="develop"),
        ):
            assert ship_pr.main(["--skip-check"]) == 2
        assert "Refusing to ship from 'develop'" in capsys.readouterr().err

    def test_refuses_dirty_tree_without_commit_flag(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=True),
            patch.object(ship_pr, "_run") as mock_run,
        ):
            assert ship_pr.main(["--skip-check"]) == 2
            assert "uncommitted changes" in capsys.readouterr().err
            assert ship_pr.main(["--sync"]) == 2
            assert "uncommitted changes" in capsys.readouterr().err
            assert ship_pr.main(["--dry-run"]) == 2
            captured = capsys.readouterr()
            assert captured.out == ""
            assert "uncommitted changes" in captured.err
            assert ship_pr._commit_if_requested(None, dry_run=True) == 2
            assert "uncommitted changes" in capsys.readouterr().err
            mock_run.assert_not_called()

    def test_refuses_dirty_tree_introduced_by_sync_or_checks(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        cmds: list[list[str]] = []

        def fake_run(
            cmd: list[str], *, env: dict[str, str] | None = None, dry_run: bool = False
        ) -> int:
            cmds.append(cmd)
            return 0

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", side_effect=[False, True]),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main(["--sync"]) == 2
        assert cmds == [["make", "sync"]]
        assert "uncommitted changes" in capsys.readouterr().err

        cmds.clear()
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value="https://example.invalid/pr/1"),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main(["--sync", "--no-auto-merge"]) == 0
        assert cmds == [
            ["make", "sync"],
            ["make", "check-ai"],
            ["git", "push", "-u", "origin", "feat/demo"],
        ]

        cmds.clear()
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", side_effect=[False, True]),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main([]) == 2
        assert cmds == [["make", "check-ai"]]
        assert "uncommitted changes" in capsys.readouterr().err

    def test_validates_cli_flags_and_empty_arguments(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with patch.object(ship_pr, "_current_branch") as mock_branch:
            assert ship_pr.main(["--commit", ""]) == 2
            assert "--commit message must not be empty" in capsys.readouterr().err
            assert ship_pr.main(["--commit", "   "]) == 2
            assert "--commit message must not be empty" in capsys.readouterr().err
            assert ship_pr.main(["--title", ""]) == 2
            assert "--title must not be empty" in capsys.readouterr().err
            assert ship_pr.main(["--title", "   "]) == 2
            assert "--title must not be empty" in capsys.readouterr().err
            mock_branch.assert_not_called()

        with pytest.raises(SystemExit) as exc_info:
            ship_pr.main(["--full", "--skip-check"])
        assert exc_info.value.code == 2

    def test_dry_run_sync_full_commit_and_custom_pr_flags(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=True),
        ):
            rc = ship_pr.main(
                [
                    "--sync",
                    "--full",
                    "--commit",
                    "feat: demo",
                    "--title",
                    "Demo PR",
                    "--body",
                    "Body text",
                    "--no-auto-merge",
                    "--dry-run",
                ]
            )
        assert rc == 0
        out = capsys.readouterr().out
        assert "[dry-run] make sync" in out
        assert "[dry-run] make check-full" in out
        assert "[dry-run] git add -A" in out
        assert "[dry-run] git commit -m 'feat: demo'" in out
        assert "[dry-run] git push -u origin feat/demo" in out
        assert "[dry-run] gh pr create --title 'Demo PR' --body 'Body text'" in out
        assert "gh pr merge" not in out

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
        ):
            assert ship_pr.main(["--body", "Only body", "--dry-run"]) == 0
        out = capsys.readouterr().out
        assert "[dry-run] gh pr create --fill --body 'Only body'" in out
        assert "[dry-run] gh pr merge --auto --squash" in out

    def test_reuses_and_updates_existing_open_pr(self, capsys: pytest.CaptureFixture[str]) -> None:
        cmds: list[list[str]] = []

        def fake_run(
            cmd: list[str], *, env: dict[str, str] | None = None, dry_run: bool = False
        ) -> int:
            cmds.append(cmd)
            return 0

        pr_url = "https://example.invalid/pr/1"
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=pr_url),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main([]) == 0
        assert cmds == [
            ["make", "check-ai"],
            ["git", "push", "-u", "origin", "feat/demo"],
            ["gh", "pr", "merge", "--auto", "--squash"],
        ]
        assert f"Using existing open PR: {pr_url}" in capsys.readouterr().out

        cmds.clear()
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=pr_url),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main(["--skip-check", "--body", "Updated body"]) == 0
        assert cmds == [
            ["git", "push", "-u", "origin", "feat/demo"],
            ["gh", "pr", "edit", pr_url, "--body", "Updated body"],
            ["gh", "pr", "merge", "--auto", "--squash"],
        ]

        cmds.clear()
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=pr_url),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main(["--skip-check", "--title", "Only updated title"]) == 0
        assert cmds == [
            ["git", "push", "-u", "origin", "feat/demo"],
            ["gh", "pr", "edit", pr_url, "--title", "Only updated title"],
            ["gh", "pr", "merge", "--auto", "--squash"],
        ]

        cmds.clear()
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=pr_url),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main(["--skip-check", "--title", "New title", "--body", ""]) == 0
        assert cmds == [
            ["git", "push", "-u", "origin", "feat/demo"],
            ["gh", "pr", "edit", pr_url, "--title", "New title", "--body", ""],
            ["gh", "pr", "merge", "--auto", "--squash"],
        ]

        cmds.clear()

        def fail_edit(
            cmd: list[str], *, env: dict[str, str] | None = None, dry_run: bool = False
        ) -> int:
            cmds.append(cmd)
            return 4 if cmd[:3] == ["gh", "pr", "edit"] else 0

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=pr_url),
            patch.object(ship_pr, "_run", side_effect=fail_edit),
        ):
            assert ship_pr.main(["--skip-check", "--body", "Updated"]) == 4
        assert cmds == [
            ["git", "push", "-u", "origin", "feat/demo"],
            ["gh", "pr", "edit", pr_url, "--body", "Updated"],
        ]

    def test_creates_new_pr_with_fill_title_body_and_skips_clean_commit(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        cmds: list[list[str]] = []

        def fake_run(
            cmd: list[str], *, env: dict[str, str] | None = None, dry_run: bool = False
        ) -> int:
            cmds.append(cmd)
            return 0

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/new"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=None),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main(["--skip-check", "--commit", "feat: clean"]) == 0
            assert "Working tree is clean; skipping commit." in capsys.readouterr().out
            assert cmds == [
                ["git", "push", "-u", "origin", "feat/new"],
                ["gh", "pr", "create", "--fill"],
                ["gh", "pr", "merge", "--auto", "--squash"],
            ]

            cmds.clear()
            assert ship_pr.main(["--skip-check", "--title", "Only title", "--no-auto-merge"]) == 0
            assert cmds == [
                ["git", "push", "-u", "origin", "feat/new"],
                ["gh", "pr", "create", "--fill", "--title", "Only title"],
            ]

            cmds.clear()
            assert ship_pr.main(["--skip-check", "--body", "Only body", "--no-auto-merge"]) == 0
            assert cmds == [
                ["git", "push", "-u", "origin", "feat/new"],
                ["gh", "pr", "create", "--fill", "--body", "Only body"],
            ]

            cmds.clear()
            assert ship_pr.main(["--skip-check", "--body", "", "--no-auto-merge"]) == 0
            assert cmds == [
                ["git", "push", "-u", "origin", "feat/new"],
                ["gh", "pr", "create", "--fill", "--body", ""],
            ]

            cmds.clear()
            assert (
                ship_pr.main(
                    ["--skip-check", "--title", "Explicit", "--body", "", "--no-auto-merge"]
                )
                == 0
            )
            assert cmds == [
                ["git", "push", "-u", "origin", "feat/new"],
                ["gh", "pr", "create", "--title", "Explicit", "--body", ""],
            ]

    def test_propagates_step_exit_codes_and_make_env(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.delenv("QUIET", raising=False)
        assert ship_pr._build_make_env()["QUIET"] == "1"
        monkeypatch.setenv("QUIET", "")
        assert ship_pr._build_make_env()["QUIET"] == "1"
        monkeypatch.setenv("QUIET", "0")
        assert ship_pr._build_make_env()["QUIET"] == "0"

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=None),
        ):
            with patch.object(ship_pr, "_run", return_value=2):
                assert ship_pr.main(["--sync"]) == 2
                assert ship_pr.main([]) == 2
            with patch.object(ship_pr, "_run", return_value=128):
                assert ship_pr.main(["--skip-check"]) == 128

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=True),
            patch.object(ship_pr, "_run", return_value=128),
        ):
            assert ship_pr.main(["--skip-check", "--commit", "feat: add fails"]) == 128

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=None),
            patch.object(ship_pr, "_run", side_effect=[0, 4]),
        ):
            assert ship_pr.main(["--skip-check"]) == 4

    def test_git_and_gh_helpers_parse_branch_status_and_pr_state(self) -> None:
        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, "feat/topic\n", ""),
        ):
            assert ship_pr._current_branch() == "feat/topic"

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, "", ""),
        ):
            assert ship_pr._current_branch() == "HEAD"

        with (
            patch.object(
                ship_pr,
                "_capture",
                return_value=subprocess.CompletedProcess([], 128, "", "not a git repo\n"),
            ),
            pytest.raises(RuntimeError, match="not a git repo"),
        ):
            ship_pr._current_branch()

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, "origin/main\n", ""),
        ):
            assert ship_pr._origin_default_branch() == "main"

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, "origin/release/v2\n", ""),
        ):
            assert ship_pr._origin_default_branch() == "release/v2"

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, "origin/\n", ""),
        ):
            assert ship_pr._origin_default_branch() is None

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, "trunk\n", ""),
        ):
            assert ship_pr._origin_default_branch() == "trunk"

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 1, "", ""),
        ):
            assert ship_pr._origin_default_branch() is None

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, "", ""),
        ):
            assert ship_pr._working_tree_dirty() is False

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, " M tools/ship_pr.py\n", ""),
        ):
            assert ship_pr._working_tree_dirty() is True

        with (
            patch.object(
                ship_pr,
                "_capture",
                return_value=subprocess.CompletedProcess([], 128, "", "bad index\n"),
            ),
            pytest.raises(RuntimeError, match="bad index"),
        ):
            ship_pr._working_tree_dirty()

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess(
                [], 0, json.dumps({"state": "OPEN", "url": "https://example.invalid/pr/42"}), ""
            ),
        ):
            assert ship_pr._existing_pr_url() == "https://example.invalid/pr/42"

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess(
                [], 0, json.dumps({"state": "OPEN", "url": ""}), ""
            ),
        ):
            assert ship_pr._existing_pr_url() is None

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess(
                [], 0, json.dumps({"state": "MERGED", "url": "https://example.invalid/pr/42"}), ""
            ),
        ):
            assert ship_pr._existing_pr_url() is None

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 1, "", "no pull requests found"),
        ):
            assert ship_pr._existing_pr_url() is None

        with (
            patch.object(
                ship_pr,
                "_capture",
                return_value=subprocess.CompletedProcess([], 0, "not json", ""),
            ),
            pytest.raises(RuntimeError, match="Failed to parse JSON"),
        ):
            ship_pr._existing_pr_url()

        with (
            patch.object(
                ship_pr,
                "_capture",
                return_value=subprocess.CompletedProcess([], 0, "[]", ""),
            ),
            pytest.raises(RuntimeError, match="Unexpected non-object JSON"),
        ):
            ship_pr._existing_pr_url()

    def test_handles_missing_commands_and_runtime_errors_cleanly(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with patch.object(subprocess, "run", side_effect=FileNotFoundError("gh")):
            assert ship_pr._run(["gh", "pr", "create"]) == 127
        assert "Required command not found: gh" in capsys.readouterr().err

        with patch.object(subprocess, "run", side_effect=OSError("permission denied")):
            assert ship_pr._run(["make", "check-ai"]) == 1
        assert "Failed to execute make: permission denied" in capsys.readouterr().err

        with patch.object(subprocess, "run", side_effect=FileNotFoundError("git")):
            assert ship_pr.main([]) == 127
        assert "Required command not found: git" in capsys.readouterr().err

        with (
            patch.object(subprocess, "run", side_effect=OSError("io error")),
            pytest.raises(RuntimeError, match="Failed to execute git: io error"),
        ):
            ship_pr._capture(["git", "status"])

        with patch.object(ship_pr, "_current_branch", side_effect=RuntimeError("not a git repo")):
            assert ship_pr.main([]) == 1
        assert "ERROR: not a git repo" in capsys.readouterr().err


class TestGenerateBrandAssets:
    def test_svg_builders_match_tracked_svgs_and_validate_xml(self) -> None:
        from tools import generate_brand_assets as gba

        expected_svgs = {
            "logo-icon.svg": gba.build_icon_svg(512),
            "logo-banner.svg": gba.build_banner_svg(dark=False),
            "logo-banner-dark.svg": gba.build_banner_svg(dark=True),
        }
        for filename, svg in expected_svgs.items():
            gba.validate_svg(svg, filename)
            tracked = (gba.BRAND_SVG_DIR / filename).read_text(encoding="utf-8")
            assert svg == tracked, f"Generated {filename} drifted from tracked SVG"

        assert gba.main(["--check", "--svg-only"]) == 0

        for bad_size in (0, -16, cast(int, True)):
            with pytest.raises(ValueError, match="size"):
                gba.build_icon_svg(bad_size)

        for bad_prefix in ("", "1abc", "bad id", 'bad"quote', "a<b"):
            with pytest.raises(ValueError, match="prefix"):
                gba.build_turbine_inner(bad_prefix)
            with pytest.raises(ValueError, match="pid"):
                gba.build_bento_tiles(bad_prefix, gba.LIGHT_PALETTE)

        with pytest.raises(ValueError, match="not valid SVG XML"):
            gba.validate_svg("<svg><unclosed></svg>", "broken.svg")
        with pytest.raises(ValueError, match="unexpected root element"):
            gba.validate_svg("<html/>", "wrong.svg")
        with pytest.raises(ValueError, match="duplicate SVG id"):
            gba.validate_svg(
                '<svg xmlns="http://www.w3.org/2000/svg"><g id="dup"/><g id="dup"/></svg>',
                "dup.svg",
            )
        with pytest.raises(ValueError, match="undefined SVG id"):
            gba.validate_svg(
                '<svg xmlns="http://www.w3.org/2000/svg">'
                '<rect fill="url(#missing)" width="10" height="10"/></svg>',
                "missing-ref.svg",
            )

    def test_scale_validation_and_cli_parsing(self) -> None:
        from tools import generate_brand_assets as gba

        assert gba.banner_png_dimensions(1.0) == (2096, 384)
        assert gba.banner_png_dimensions(2.0) == (4192, 768)
        assert gba.banner_png_dimensions(0.5) == (1048, 192)
        assert gba.parse_scale("1.5") == 1.5
        assert gba.parse_scale(" 2 ") == 2.0

        for bad_scale in (
            0,
            -1.0,
            float("nan"),
            float("inf"),
            float("-inf"),
            0.001,
            gba.MAX_BANNER_SCALE + 0.5,
            cast(float, True),
        ):
            with pytest.raises(ValueError, match="scale"):
                gba.banner_png_dimensions(bad_scale)

        for bad_raw in ("", "abc", "0", "-2", "nan", "inf", "0.001", "9", cast(str, None)):
            with pytest.raises(ArgumentTypeError):
                gba.parse_scale(bad_raw)

        with pytest.raises(SystemExit) as exit_info:
            gba.main(["--scale", "0"])
        assert exit_info.value.code == 2

    def test_render_svg_to_image_and_zero_padding_validation(self) -> None:
        import io

        from PIL import Image

        from tools import generate_brand_assets as gba

        def _png_bytes(width: int, height: int, *, fill: tuple[int, int, int, int]) -> bytes:
            buf = io.BytesIO()
            with Image.new("RGBA", (width, height), fill) as im:
                im.save(buf, format="PNG")
            return buf.getvalue()

        valid_png = _png_bytes(16, 12, fill=(10, 20, 30, 255))
        with patch.object(
            subprocess,
            "run",
            return_value=subprocess.CompletedProcess(["rsvg-convert"], 0, valid_png, b""),
        ) as run_mock:
            with gba.render_svg_to_image("<svg/>", width=16, height=12) as rendered:
                assert rendered.mode == "RGBA"
                assert rendered.size == (16, 12)
                gba.assert_zero_padding(rendered, "ok.png")
        assert run_mock.call_args.args[0] == ["rsvg-convert", "-f", "png", "-w", "16", "-h", "12"]

        for bad_dim in (0, -4, cast(int, True)):
            with pytest.raises(ValueError, match="width"):
                gba.render_svg_to_image("<svg/>", width=bad_dim)
            with pytest.raises(ValueError, match="height"):
                gba.render_svg_to_image("<svg/>", height=bad_dim)
        for bad_timeout in (0, -1, float("nan"), float("inf"), cast(float, True)):
            with pytest.raises(ValueError, match="timeout"):
                gba.render_svg_to_image("<svg/>", timeout=bad_timeout)

        with (
            patch.object(subprocess, "run", side_effect=FileNotFoundError("rsvg-convert")),
            pytest.raises(gba._CommandError, match="librsvg") as missing_err,
        ):
            gba.render_svg_to_image("<svg/>")
        assert missing_err.value.returncode == 127

        with (
            patch.object(
                subprocess, "run", side_effect=subprocess.TimeoutExpired(["rsvg-convert"], 1.0)
            ),
            pytest.raises(gba._CommandError, match="timed out"),
        ):
            gba.render_svg_to_image("<svg/>", timeout=1.0)

        with (
            patch.object(subprocess, "run", side_effect=OSError("exec format error")),
            pytest.raises(gba._CommandError, match="exec format error"),
        ):
            gba.render_svg_to_image("<svg/>")

        with (
            patch.object(
                subprocess,
                "run",
                return_value=subprocess.CompletedProcess(["rsvg-convert"], 2, b"", b"bad svg\n"),
            ),
            pytest.raises(gba._CommandError, match="exit code 2: bad svg"),
        ):
            gba.render_svg_to_image("<svg/>")

        with (
            patch.object(
                subprocess,
                "run",
                return_value=subprocess.CompletedProcess(["rsvg-convert"], 0, b"", b""),
            ),
            pytest.raises(RuntimeError, match="empty PNG output"),
        ):
            gba.render_svg_to_image("<svg/>")

        with (
            patch.object(
                subprocess,
                "run",
                return_value=subprocess.CompletedProcess(["rsvg-convert"], 0, b"not-a-png", b""),
            ),
            pytest.raises(RuntimeError, match="Failed to decode PNG output"),
        ):
            gba.render_svg_to_image("<svg/>")

        with (
            patch.object(
                subprocess,
                "run",
                return_value=subprocess.CompletedProcess(["rsvg-convert"], 0, valid_png, b""),
            ),
            pytest.raises(RuntimeError, match="produced 16x12 image, expected 32x12"),
        ):
            gba.render_svg_to_image("<svg/>", width=32, height=12)

        with Image.new("RGBA", (10, 10), (255, 0, 0, 0)) as padded:
            padded.putpixel((5, 5), (0, 0, 0, 255))
            with pytest.raises(RuntimeError, match="unexpected transparent margin"):
                gba.assert_zero_padding(padded, "padded.png")

        with Image.new("RGBA", (10, 10), (0, 0, 0, 0)) as blank:
            with pytest.raises(RuntimeError, match="unexpected transparent margin"):
                gba.assert_zero_padding(blank, "blank.png")

        with Image.new("RGB", (10, 10), (0, 0, 0)) as rgb_im:
            with pytest.raises(ValueError, match="must be RGBA"):
                gba.assert_zero_padding(rgb_im, "rgb.png")

    def test_generate_check_atomic_cleanup_and_cli_exit_codes(
        self,
        tmp_path: Path,
        monkeypatch: pytest.MonkeyPatch,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        import io
        import os

        from PIL import Image

        from tools import generate_brand_assets as gba

        rendered_sizes: list[tuple[int, int]] = []

        def _fake_rsvg(
            cmd: list[str], *, input: bytes, capture_output: bool, check: bool, timeout: float
        ) -> subprocess.CompletedProcess[bytes]:
            assert cmd[:3] == ["rsvg-convert", "-f", "png"]
            assert input.startswith(b"<svg ")
            assert capture_output is True and check is False and timeout > 0
            w = int(cmd[cmd.index("-w") + 1])
            h = int(cmd[cmd.index("-h") + 1])
            rendered_sizes.append((w, h))
            buf = io.BytesIO()
            with Image.new("RGBA", (w, h), (18, 28, 38, 255)) as im:
                im.save(buf, format="PNG")
            return subprocess.CompletedProcess(cmd, 0, buf.getvalue(), b"")

        docs_dir = tmp_path / "docs" / "images"
        ha_dir = tmp_path / "ha" / "brand"
        svg_dir = docs_dir / "brand"

        with patch.object(subprocess, "run", side_effect=_fake_rsvg):
            written = gba.generate_all(docs_images_dir=docs_dir, ha_brand_dir=ha_dir)
            assert len(written) == 9
            assert rendered_sizes == [
                (256, 256),
                (512, 512),
                (1048, 192),
                (2096, 384),
                (1048, 192),
                (2096, 384),
            ]
            assert (ha_dir / "icon.png").read_bytes() == (ha_dir / "logo.png").read_bytes()
            assert (ha_dir / "icon@2x.png").read_bytes() == (ha_dir / "logo@2x.png").read_bytes()
            assert (svg_dir / "logo-icon.svg").is_file()
            assert gba.check_assets(docs_images_dir=docs_dir, ha_brand_dir=ha_dir) == []

            # Scale 0.5 renders 1x banner once per theme instead of duplicating 1x verification.
            rendered_sizes.clear()
            gba.generate_all(scale=0.5, docs_images_dir=docs_dir, ha_brand_dir=ha_dir)
            assert rendered_sizes == [(256, 256), (512, 512), (1048, 192), (1048, 192)]

            # Mutating and deleting assets causes check_assets to report them without writing.
            (ha_dir / "logo.png").write_bytes(b"corrupted")
            (svg_dir / "logo-banner.svg").unlink()
            stale = gba.check_assets(scale=0.5, docs_images_dir=docs_dir, ha_brand_dir=ha_dir)
            assert stale == [ha_dir / "logo.png", svg_dir / "logo-banner.svg"]
            assert not (svg_dir / "logo-banner.svg").exists()

        # Non-macOS warning is emitted for PNG renders, but skipped for --svg-only.
        capsys.readouterr()
        monkeypatch.setattr(sys, "platform", "linux")
        svg_only_dir = tmp_path / "svg_only"
        with patch.object(subprocess, "run", side_effect=AssertionError("rsvg should not run")):
            svg_written = gba.generate_all(brand_svg_dir=svg_only_dir, svg_only=True)
        assert len(svg_written) == 3
        assert capsys.readouterr().err == ""

        with patch.object(subprocess, "run", side_effect=_fake_rsvg):
            gba.render_all_assets(docs_images_dir=docs_dir, ha_brand_dir=ha_dir)
        assert "Avenir Next" in capsys.readouterr().err

        # A mid-render failure must leave target directories untouched.
        untouched_docs = tmp_path / "untouched_docs"
        untouched_ha = tmp_path / "untouched_ha"
        with (
            patch.object(
                subprocess,
                "run",
                return_value=subprocess.CompletedProcess(["rsvg-convert"], 1, b"", b"boom"),
            ),
            pytest.raises(gba._CommandError, match="boom"),
        ):
            gba.generate_all(docs_images_dir=untouched_docs, ha_brand_dir=untouched_ha)
        assert not untouched_docs.exists()
        assert not untouched_ha.exists()

        # Failed atomic rename cleans up the temporary file cleanly.
        atomic_target = tmp_path / "atomic" / "out.svg"
        with (
            patch.object(os, "replace", side_effect=OSError("disk full")),
            pytest.raises(OSError, match="disk full"),
        ):
            gba._write_bytes_atomic(atomic_target, b"<svg/>")
        assert list(atomic_target.parent.iterdir()) == []

        # CLI main() exit codes when pointed at isolated tmp_path directories.
        monkeypatch.setattr(gba, "DOCS_IMAGES_DIR", docs_dir)
        monkeypatch.setattr(gba, "BRAND_SVG_DIR", svg_dir)
        monkeypatch.setattr(gba, "HA_BRAND_DIR", ha_dir)
        with patch.object(subprocess, "run", side_effect=_fake_rsvg):
            assert gba.main([]) == 0
            assert gba.main(["--check"]) == 0
            (docs_dir / "logo-banner-dark.png").write_bytes(b"stale")
            assert gba.main(["--check"]) == 1
        assert "is out of sync" in capsys.readouterr().err

        with patch.object(subprocess, "run", side_effect=FileNotFoundError("rsvg-convert")):
            assert gba.main([]) == 127
        assert "rsvg-convert" in capsys.readouterr().err

        with patch.object(gba, "generate_all", side_effect=RuntimeError("unexpected failure")):
            assert gba.main([]) == 1
        assert "ERROR: unexpected failure" in capsys.readouterr().err

    def test_real_rsvg_convert_renders_clean_assets_to_tmp_path(self, tmp_path: Path) -> None:
        import shutil

        from tools import generate_brand_assets as gba

        if shutil.which("rsvg-convert") is None:
            pytest.skip("rsvg-convert is not installed in this environment")

        docs_dir = tmp_path / "docs" / "images"
        ha_dir = tmp_path / "ha" / "brand"
        written = gba.generate_all(docs_images_dir=docs_dir, ha_brand_dir=ha_dir)
        assert len(written) == 9
        assert gba.check_assets(docs_images_dir=docs_dir, ha_brand_dir=ha_dir) == []

        for name in ("logo-icon.svg", "logo-banner.svg", "logo-banner-dark.svg"):
            assert (docs_dir / "brand" / name).read_bytes() == (
                gba.BRAND_SVG_DIR / name
            ).read_bytes()

        if sys.platform == "darwin":
            for name in ("icon.png", "icon@2x.png", "logo.png", "logo@2x.png"):
                assert (ha_dir / name).read_bytes() == (gba.HA_BRAND_DIR / name).read_bytes()
            for name in ("logo-banner.png", "logo-banner-dark.png"):
                assert (docs_dir / name).read_bytes() == (gba.DOCS_IMAGES_DIR / name).read_bytes()
