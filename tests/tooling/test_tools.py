"""Tests for ``tools/_link.py`` gateway link helpers and setup-block guards."""

from __future__ import annotations

import asyncio
from argparse import ArgumentTypeError
from collections.abc import Callable
from typing import cast
from unittest.mock import AsyncMock, patch

import pytest
from modbus_connection import (
    IllegalDataAddressError,
    ModbusConnectionError,
    ModbusTimeoutError,
)
from modbus_connection.mock import MockModbusConnection
from modbus_connection.tmodbus import TmodbusUnit

from custom_components.meltem_ventilation.const import (
    DEFAULT_GATEWAY_DEVICE_ID,
    DEFAULT_MODBUS_TCP_PORT,
    DEFAULT_NETWORK_PORT,
    DEFAULT_PORT,
    FIXED_TIMEOUT,
    NETWORK_TIMEOUT,
    REGISTER_GATEWAY_NODE_ADDRESS_1,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REQUEST_GAP_SECONDS,
)
from custom_components.meltem_ventilation.gateway_connection import (
    ModbusTcpGatewayConnection,
    RtuTcpGatewayConnection,
    SerialGatewayConnection,
)
from tools import _link
from tools import benchmark_integration_like as bil

from ._tool_helpers import raise_error as _raise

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


def test_tools_package_is_importable_with_shared_core_modules() -> None:
    """Verify ``tools`` is a proper package exposing its shared stdlib core modules."""

    import tools
    from tools import _atomic_io, _codegen

    assert tools.__file__ is not None
    assert tools.__file__.endswith("tools/__init__.py")
    assert callable(_atomic_io.write_text_atomic)
    assert callable(_codegen.run_codegen_cli)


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
