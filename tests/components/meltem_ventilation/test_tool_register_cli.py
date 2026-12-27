"""Tests for raw register CLI, write, capture, scan, and watch tools."""

from __future__ import annotations

import asyncio
import json
import sys
from argparse import ArgumentTypeError, Namespace
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from datetime import datetime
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

from custom_components.meltem_ventilation.const import (
    REGISTER_APPLY,
    REGISTER_CURRENT_LEVEL,
    REGISTER_MODE,
    REGISTER_MODE_STATUS,
)
from tools import (
    _link,
    capture_setting_family,
    raw_requests,
    scan_register_windows,
    watch_register_changes,
    write_registers,
)

from ._tool_helpers import fake_open_link as _fake_open_link

_MANUAL_80_SEQUENCE = ((REGISTER_MODE, 3), (REGISTER_CURRENT_LEVEL, 80), (REGISTER_APPLY, 0))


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
