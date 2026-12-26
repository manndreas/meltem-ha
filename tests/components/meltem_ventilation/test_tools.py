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
    assert _link.link_params("/dev/ttyX") == (serial, FIXED_TIMEOUT)
    assert _link.link_params("socket://192.168.1.50") == (
        RtuTcpGatewayConnection("192.168.1.50", DEFAULT_NETWORK_PORT).modbus_params(),
        NETWORK_TIMEOUT,
    )
    assert _link.link_params("rtu-over-tcp://[fd00::1]:55020") == (
        RtuTcpGatewayConnection("fd00::1", 55020).modbus_params(),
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
    "bad_endpoint",
    [
        "socket://",
        "tcp://[fd00::1",
        "tcp://[fd00::1]bad",
        "tcp://:502",
        "tcp://host:abc",
        "tcp://host:0",
        "tcp://host:70000",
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

    @pytest.mark.parametrize("unit_id", [-1, 248])
    def test_invalid_modbus_unit_ids_are_rejected(self, unit_id: int) -> None:
        with pytest.raises(_link.ForbiddenReadError, match="1..247"):
            _link.check_read_allowed(unit_id, 41020, 1)
        with pytest.raises(_link.ForbiddenWriteError, match="1..247"):
            _link.check_write_allowed(unit_id, 41120, 1)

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

        gateway.holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 6
        gateway.holding[REGISTER_GATEWAY_NODE_ADDRESS_1] = [0, 1, 4, 2, 4, 250]
        assert await _link.discover_units(gateway) == [4, 2]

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
        with (
            patch.object(
                _link.GuardedModbusConnection,
                "connect",
                AsyncMock(side_effect=ModbusConnectionError("busy")),
            ),
            pytest.raises(_link.LinkOpenError, match="could not open gateway connection"),
        ):
            async with _link.open_link("/dev/ttyX"):
                pass

        with (
            patch.object(_link.GuardedModbusConnection, "connect", AsyncMock()) as connect,
            patch.object(_link.GuardedModbusConnection, "close", AsyncMock()) as close,
            pytest.raises(RuntimeError, match="boom"),
        ):
            async with _link.open_link("/dev/ttyX"):
                raise RuntimeError("boom")

        connect.assert_awaited_once()
        close.assert_awaited_once()

    @pytest.mark.parametrize(
        ("text", "expected"),
        [
            ("41100:3", (41100, 41102)),
            ("42000-42009", (42000, 42009)),
            ("0:1", (0, 0)),
            ("65535-65535", (65535, 65535)),
        ],
    )
    def test_parse_register_range_accepts_valid_ranges(
        self, text: str, expected: tuple[int, int]
    ) -> None:
        assert _link.parse_register_range(text) == expected

    @pytest.mark.parametrize("bad", ["x:1", "1:0", "10-5", "-1:2", "65530:10", "0-70000", "41100"])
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

    def test_parse_units_and_cli_bounds(self) -> None:
        assert benchmark_gateway.parse_units("auto") is None
        assert benchmark_gateway.parse_units("2, 3") == [2, 3]

        for bad_args in (["--cycles", "0"], ["--gap", "-0.1"]):
            with (
                patch.object(sys, "argv", ["benchmark_gateway", *bad_args]),
                pytest.raises(SystemExit),
            ):
                benchmark_gateway.parse_args()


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
        assert check_changed.classify_changes(["Makefile"]) == all_true
        assert check_changed.classify_changes(["tools/check_changed.py"]) == all_true

        docs_only = check_changed.classify_changes(["docs/DIAGNOSTICS.md"])
        assert docs_only == {
            "ha_meta": False,
            "python": False,
            "frontend": False,
            "frontend_browser": False,
            "docs": True,
        }
        assert check_changed.select_targets(
            ["docs/DIAGNOSTICS.md"], include_browser=True, quiet=True
        ) == ["hygiene", "docs-lint"]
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

        unit_test_scope = check_changed.classify_changes(["frontend/tests/unit/room.test.ts"])
        assert unit_test_scope["frontend"] is True
        assert unit_test_scope["frontend_browser"] is False

        helper_scope = check_changed.classify_changes(["frontend/tests/helpers/hass.ts"])
        assert helper_scope["frontend"] is True
        assert helper_scope["frontend_browser"] is True

        browser_cfg_scope = check_changed.classify_changes(["vitest.browser.config.ts"])
        assert browser_cfg_scope["frontend"] is True
        assert browser_cfg_scope["frontend_browser"] is True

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
        assert check_changed.stale_screenshot_files([ui_file, "README.md"]) == [ui_file]
        assert check_changed.stale_screenshot_files([widget_file]) == [widget_file]
        assert (
            check_changed.stale_screenshot_files(
                [ui_file, widget_file, "docs/images/screenshots/dashboard-room-light.webp"]
            )
            == []
        )

    def test_cli_github_outputs_and_screenshot_staleness(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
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

    def test_collect_pr_files_and_cli_hygiene_exit_codes(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        assert check_changed.collect_pr_files("", "bbb") == []
        with patch.object(check_changed, "_git_lines", return_value=["b.py", "a.py", "b.py"]):
            assert check_changed.collect_pr_files("aaa", "bbb") == ["a.py", "b.py"]

        with patch.object(check_changed, "check_hygiene", return_value=[]):
            assert check_changed.main(["--hygiene"]) == 0
        with patch.object(check_changed, "check_hygiene", return_value=["bad bit"]):
            assert check_changed.main(["--hygiene"]) == 1
        assert "ERROR: bad bit" in capsys.readouterr().err

    def test_check_hygiene_reports_missing_codeql_and_bad_executable_bit(
        self, tmp_path: Path
    ) -> None:
        bad_file = tmp_path / "notes.txt"
        bad_file.write_text("plain text\n", encoding="utf-8")
        ls_proc = subprocess.CompletedProcess(
            ["git", "ls-files", "-s"], 0, stdout="100755 deadbeef 0\tnotes.txt\n", stderr=""
        )
        with patch.object(subprocess, "run", return_value=ls_proc):
            errors = check_changed.check_hygiene(tmp_path)
        assert any("CodeQL" in err for err in errors)
        assert any("notes.txt" in err for err in errors)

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
        valid_script.write_text("#!/bin/sh\necho ok\n", encoding="utf-8")

        # Tracked 100755 path deleted in the working tree (unstaged) must not crash with FileNotFoundError.
        ls_deleted = subprocess.CompletedProcess(
            ["git", "ls-files", "-s"],
            0,
            stdout="100755 deadbeef 0\tdeleted_script.sh\n100755 cafebabe 0\trun.sh\n",
            stderr="",
        )
        with patch.object(subprocess, "run", return_value=ls_deleted):
            assert check_changed.check_hygiene(tmp_path) == []

        # Non-zero git ls-files exit code returns a clean hygiene error.
        ls_failed = subprocess.CompletedProcess(
            ["git", "ls-files", "-s"], 128, stdout="", stderr="fatal: not a git repository\n"
        )
        with patch.object(subprocess, "run", return_value=ls_failed):
            errors = check_changed.check_hygiene(tmp_path)
        assert errors == ["git ls-files -s failed with exit code 128"]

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
        empty_ls = subprocess.CompletedProcess(["git", "ls-files", "-s"], 0, stdout="", stderr="")
        with patch.object(subprocess, "run", return_value=empty_ls):
            assert check_changed.check_hygiene(tmp_path) == []

        (wf_dir / "ci.yml").write_text(
            "steps:\n  - uses: actions/checkout@v4\n",
            encoding="utf-8",
        )
        with patch.object(subprocess, "run", return_value=empty_ls):
            errors = check_changed.check_hygiene(tmp_path)
        assert any("actions/checkout@v4" in err for err in errors)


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
        assert bil.parse_profile("3=s_plain") == (3, "s_plain")
        for bad in ("3", "abc=s_plain", "3=unknown_profile", "=ii_plain"):
            with pytest.raises(ArgumentTypeError):
                bil.parse_profile(bad)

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

        for bad_args in (["--rounds", "0"], ["--interval", "-0.1"]):
            with (
                patch.object(sys, "argv", ["raw_requests", "--slave", "2", *bad_args]),
                pytest.raises(SystemExit),
            ):
                raw_requests.parse_args()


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
        self, link: MockModbusConnection, capsys: pytest.CaptureFixture[str]
    ) -> None:
        written: list[WriteEvent] = []
        link.for_unit(2).on_write(written.append)

        assert await self._run() == 0
        assert [(event.address, event.values) for event in written] == [
            (REGISTER_MODE, [3]),
            (REGISTER_CURRENT_LEVEL, [80]),
            (REGISTER_APPLY, [0]),
        ]
        assert f"write {REGISTER_APPLY}=0 -> ok" in capsys.readouterr().out

    async def test_a_failed_write_stops_before_the_apply(self, link: MockModbusConnection) -> None:
        unit = link.for_unit(2)
        unit.fail_write(REGISTER_CURRENT_LEVEL, IllegalDataValueError())
        written: list[WriteEvent] = []
        unit.on_write(written.append)

        assert await self._run() == 1
        assert [event.address for event in written] == [REGISTER_MODE]

    async def test_keep_going_sends_the_rest_but_still_fails(
        self, link: MockModbusConnection
    ) -> None:
        unit = link.for_unit(2)
        unit.fail_write(REGISTER_CURRENT_LEVEL, IllegalDataValueError())
        written: list[WriteEvent] = []
        unit.on_write(written.append)

        assert await self._run("--keep-going") == 1
        assert [event.address for event in written] == [REGISTER_MODE, REGISTER_APPLY]

    async def test_forbidden_later_write_aborts_before_opening_link(
        self, link: MockModbusConnection, opened_ports: list[str]
    ) -> None:
        written: list[WriteEvent] = []
        link.for_unit(2).on_write(written.append)
        argv = [
            "write_registers",
            "--slave",
            "2",
            "--write",
            f"{REGISTER_MODE}=3",
            "--write",
            "30000=1",
        ]
        with (
            patch.object(sys, "argv", argv),
            pytest.raises(_link.ForbiddenWriteError, match="30000..30002"),
        ):
            await write_registers.main()
        assert opened_ports == []
        assert written == []

    async def test_lost_link_raises_modbus_connection_error(
        self, link: MockModbusConnection
    ) -> None:
        link.for_unit(2).fail_write(REGISTER_MODE, ModbusConnectionError("port gone"))
        with pytest.raises(ModbusConnectionError):
            await self._run("--keep-going")

    @pytest.mark.parametrize(
        ("text", "expected"),
        [("41120=3", (41120, 3)), ("0=0", (0, 0)), ("65535=65535", (65535, 65535))],
    )
    def test_parse_write_accepts_valid_pairs(self, text: str, expected: tuple[int, int]) -> None:
        assert write_registers.parse_write(text) == expected

    @pytest.mark.parametrize(
        "bad", ["41120", "abc=1", "-1=0", "70000=0", "41120=-1", "41120=70000"]
    )
    def test_parse_write_rejects_invalid_or_out_of_range_values(self, bad: str) -> None:
        with pytest.raises(ArgumentTypeError):
            write_registers.parse_write(bad)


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
        assert count_requests.CountingUnit.counts == Counter()

    def test_parse_plan_and_cli_bounds(self) -> None:
        assert count_requests.parse_plan("airflow") == count_requests.ScheduledPlan("airflow", 1)
        assert count_requests.parse_plan("temperatures/6") == count_requests.ScheduledPlan(
            "temperatures", 6
        )
        for bad in ("unknown", "airflow/0", "airflow/abc", "airflow/-1"):
            with pytest.raises(ArgumentTypeError):
                count_requests.parse_plan(bad)

        for bad_args in (
            ["--rounds", "0"],
            ["--interval", "-1"],
            ["--diagnostics-every", "0"],
        ):
            with (
                patch.object(sys, "argv", ["count_requests", *bad_args]),
                pytest.raises(SystemExit),
            ):
                count_requests.parse_args()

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


class TestCaptureSettingFamily:
    async def test_sanitizes_labels_and_defers_mkdir(self, tmp_path: Path) -> None:
        path = capture_setting_family.build_output_path(
            tmp_path, family="humidity", slave=2, label="../low/60 %%"
        )
        assert path.parent == tmp_path
        assert "/" not in path.name
        assert ".." not in path.name

        family = capture_setting_family.FAMILY_SPECS["humidity"]
        payload = capture_setting_family.build_payload(
            Namespace(slave=2, port="/dev/ttyACM0", label="base"),
            family,
            {"42000": 55, "42001": None},
        )
        assert payload["values"] == {"42000": 55}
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

    async def test_read_range_falls_back_to_single_reads_on_chunk_error(self) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding.update({42000: 55, 42002: 70})
        # Refuse register 42001 so the 3-register chunk fails and single-register fallback runs.
        unit.fail_read(42001, IllegalDataAddressError())

        values = await capture_setting_family.read_range(
            unit, capture_setting_family.RegisterRange(42000, 42002, "humidity")
        )
        assert values == {42000: 55, 42001: None, 42002: 70}

    async def test_load_values_list_families_capture_compare_and_cli_validation(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        structured = tmp_path / "structured.json"
        structured.write_text(json.dumps({"values": {"42000": 50}}), encoding="utf-8")
        plain = tmp_path / "plain.json"
        plain.write_text(json.dumps({"42000": 55}), encoding="utf-8")
        bad = tmp_path / "bad.json"
        bad.write_text(json.dumps([1, 2]), encoding="utf-8")

        assert capture_setting_family.load_values(structured) == {"42000": 50}
        assert capture_setting_family.load_values(plain) == {"42000": 55}
        with pytest.raises(ValueError, match="unsupported snapshot format"):
            capture_setting_family.load_values(bad)

        with patch.object(sys, "argv", ["capture_setting_family", "--list-families"]):
            assert await capture_setting_family.main() == 0
        assert "humidity:" in capsys.readouterr().out

        # Capture custom range, compare against an earlier snapshot, and handle missing --compare-to.
        out_dir = tmp_path / "captures"
        out_dir.mkdir()
        prior = out_dir / "custom-slave2-20260101-000000-before.json"
        prior.write_text(json.dumps({"values": {"42000": 50, "42001": 20}}), encoding="utf-8")

        link = MockModbusConnection()
        link.for_unit(2).holding[42000] = [60, 20]
        with (
            patch.object(capture_setting_family, "open_link", _fake_open_link(link)),
            patch.object(
                sys,
                "argv",
                [
                    "capture_setting_family",
                    "--slave",
                    "2",
                    "--range",
                    "42000:2",
                    "--label",
                    "after",
                    "--output-dir",
                    str(out_dir),
                    "--compare-latest",
                ],
            ),
        ):
            assert await capture_setting_family.main() == 0
        out = capsys.readouterr().out
        assert "42000: 50 -> 60" in out
        assert "42001:" not in out

        with (
            patch.object(capture_setting_family, "open_link", _fake_open_link(link)),
            patch.object(
                sys,
                "argv",
                [
                    "capture_setting_family",
                    "--slave",
                    "2",
                    "--range",
                    "42000:2",
                    "--label",
                    "missing-cmp",
                    "--output-dir",
                    str(out_dir),
                    "--compare-to",
                    str(tmp_path / "does-not-exist.json"),
                ],
            ),
        ):
            assert await capture_setting_family.main() == 3

        for bad_args in (
            ["--slave", "2", "--label", "x"],
            ["--slave", "2", "--label", "x", "--family", "humidity", "--range", "42000:2"],
        ):
            with (
                patch.object(sys, "argv", ["capture_setting_family", *bad_args]),
                pytest.raises(SystemExit),
            ):
                capture_setting_family.parse_args()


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
        assert "holding 41020..41021 ok" in scan_register_windows.format_result(ok_holding)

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

        unit.fail_read(41020, IllegalDataAddressError())
        errored = await scan_register_windows.read_window(
            unit, start=41020, end=41021, function_name="holding"
        )
        assert errored.status == "error"

        unit.fail_read(41020, ModbusConnectionError("port dropped"))
        with pytest.raises(ModbusConnectionError, match="port dropped"):
            await scan_register_windows.read_window(
                unit, start=41020, end=41021, function_name="holding"
            )

        class _StubReader:
            def __init__(self, reply: list[int]) -> None:
                self._reply = reply

            async def read_holding_registers(self, _address: int, _count: int) -> list[int]:
                return list(self._reply)

            async def read_input_registers(self, _address: int, _count: int) -> list[int]:
                return list(self._reply)

        partial = await scan_register_windows.read_window(
            _StubReader([9]), start=41020, end=41021, function_name="holding"
        )
        assert partial.status == "partial"
        empty = await scan_register_windows.read_window(
            _StubReader([]), start=41020, end=41021, function_name="holding"
        )
        assert empty.status == "empty"

        # End-to-end main() filtering with --only-ok.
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

        for bad_args in (
            ["--start", "-1", "--end", "5"],
            ["--start", "10", "--end", "5"],
            ["--start", "0", "--end", "5", "--window", "0"],
            ["--start", "0", "--end", "5", "--window", "121"],
            ["--start", "0", "--end", "5", "--step", "0"],
        ):
            with (
                patch.object(sys, "argv", ["scan_register_windows", "--slave", "2", *bad_args]),
                pytest.raises(SystemExit),
            ):
                scan_register_windows.parse_args()

    async def test_watch_register_changes_ranges_and_change_detection_loop(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        # Default watched ranges must not overlap.
        seen: set[int] = set()
        for reg_range in watch_register_changes.DEFAULT_RANGES:
            addrs = set(range(reg_range.start, reg_range.start + reg_range.count))
            assert seen.isdisjoint(addrs)
            seen.update(addrs)

        assert watch_register_changes.parse_range(
            "41120:3"
        ) == watch_register_changes.RegisterRange(41120, 3)
        parsed = watch_register_changes.parse_range("42000-42002")
        assert parsed == watch_register_changes.RegisterRange(42000, 3)
        assert parsed.label == "42000..42002"

        with (
            patch.object(
                sys, "argv", ["watch_register_changes", "--slave", "2", "--interval", "-1"]
            ),
            pytest.raises(SystemExit),
        ):
            watch_register_changes.parse_args()

        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding[41120] = [3, 60, 0]
        iterations = 0

        async def _step_sleep(_seconds: float) -> None:
            nonlocal iterations
            iterations += 1
            if iterations == 1:
                # Round 2 sees identical values -> nothing printed.
                return
            if iterations == 2:
                # Round 3 sees a changed value -> printed.
                unit.holding[41120] = [3, 80, 0]
                return
            if iterations == 3:
                # Round 4 sees a read timeout -> printed as unavailable.
                unit.fail_read(41120, ModbusTimeoutError("silent"))
                return
            raise asyncio.CancelledError

        with (
            patch.object(watch_register_changes, "open_link", _fake_open_link(link)),
            patch.object(asyncio, "sleep", side_effect=_step_sleep),
            patch.object(
                sys,
                "argv",
                ["watch_register_changes", "--slave", "2", "--range", "41120:3", "--interval", "0"],
            ),
            pytest.raises(asyncio.CancelledError),
        ):
            await watch_register_changes.main()

        change_lines = [
            line for line in capsys.readouterr().out.splitlines() if "41120..41122" in line
        ]
        # Header lists the range once, followed by 3 distinct states (initial, updated, unavailable).
        assert len(change_lines) == 4
        assert "[3, 60, 0]" in change_lines[1]
        assert "[3, 80, 0]" in change_lines[2]
        assert "unavailable" in change_lines[3]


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


class TestShipPrTool:
    @pytest.mark.parametrize("branch", ["main", "master", "HEAD"])
    def test_refuses_default_or_detached_branch(
        self, branch: str, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with patch.object(ship_pr, "_current_branch", return_value=branch):
            assert ship_pr.main([]) == 2
        assert f"Refusing to ship from '{branch}'" in capsys.readouterr().err

    def test_refuses_dirty_tree_without_commit_flag(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=True),
        ):
            assert ship_pr.main(["--skip-check"]) == 2
        assert "uncommitted changes" in capsys.readouterr().err

    def test_dry_run_sync_full_commit_and_custom_pr_flags(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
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
        assert "[dry-run] git commit -m feat: demo" in out
        assert "[dry-run] git push -u origin feat/demo" in out
        assert "[dry-run] gh pr create --title Demo PR --body Body text" in out
        assert "gh pr merge" not in out

    def test_reuses_existing_open_pr_and_propagates_step_failures(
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
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value="https://example.invalid/pr/1"),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main([]) == 0
        assert ["make", "check-ai"] in cmds
        assert ["git", "push", "-u", "origin", "feat/demo"] in cmds
        assert ["gh", "pr", "merge", "--auto", "--squash"] in cmds
        assert not any(cmd[:3] == ["gh", "pr", "create"] for cmd in cmds)
        assert "Using existing open PR: https://example.invalid/pr/1" in capsys.readouterr().out

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_run", return_value=1),
        ):
            assert ship_pr.main(["--skip-check"]) == 1

    def test_creates_new_pr_with_fill_or_title_and_skips_clean_commit(self) -> None:
        cmds: list[list[str]] = []

        def fake_run(
            cmd: list[str], *, env: dict[str, str] | None = None, dry_run: bool = False
        ) -> int:
            cmds.append(cmd)
            return 0

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/new"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=None),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main(["--skip-check", "--commit", "feat: clean"]) == 0

        assert cmds == [
            ["git", "push", "-u", "origin", "feat/new"],
            ["gh", "pr", "create", "--fill"],
            ["gh", "pr", "merge", "--auto", "--squash"],
        ]

        cmds.clear()
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/new"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=None),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main(["--skip-check", "--title", "Only title", "--no-auto-merge"]) == 0

        assert cmds == [
            ["git", "push", "-u", "origin", "feat/new"],
            ["gh", "pr", "create", "--title", "Only title", "--body", ""],
        ]

    def test_git_and_gh_helpers_parse_branch_and_pr_state(self) -> None:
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
            return_value=subprocess.CompletedProcess(
                [], 0, json.dumps({"state": "OPEN", "url": "https://example.invalid/pr/42"}), ""
            ),
        ):
            assert ship_pr._existing_pr_url() == "https://example.invalid/pr/42"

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
