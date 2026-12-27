"""Tests for the raw register request tool (tools/raw_requests.py)."""

from __future__ import annotations

import sys
from argparse import ArgumentTypeError, Namespace
from typing import cast
from unittest.mock import AsyncMock, patch

import pytest
from modbus_connection import (
    IllegalDataAddressError,
    ModbusConnectionError,
    ModbusTimeoutError,
)
from modbus_connection.mock import MockModbusConnection

from custom_components.meltem_ventilation.const import (
    REGISTER_MODE_STATUS,
)
from tools import (
    _link,
    raw_requests,
)

from ._tool_helpers import fake_open_link as _fake_open_link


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
