"""Tests for the register write tool (tools/write_registers.py)."""

from __future__ import annotations

import sys
from argparse import ArgumentTypeError
from collections.abc import Iterator
from typing import cast
from unittest.mock import patch

import pytest
from modbus_connection import (
    IllegalDataValueError,
    ModbusConnectionError,
    ModbusTimeoutError,
)
from modbus_connection.mock import MockModbusConnection, WriteEvent

from custom_components.meltem_ventilation.const import (
    REGISTER_APPLY,
    REGISTER_CURRENT_LEVEL,
    REGISTER_MODE,
)
from tools import (
    _link,
    write_registers,
)

from ._tool_helpers import fake_open_link as _fake_open_link

_MANUAL_80_SEQUENCE = ((REGISTER_MODE, 3), (REGISTER_CURRENT_LEVEL, 80), (REGISTER_APPLY, 0))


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
