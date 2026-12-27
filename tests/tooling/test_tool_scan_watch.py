"""Tests for the register window scan and change watch tools."""

from __future__ import annotations

import asyncio
import sys
from argparse import ArgumentTypeError
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import cast
from unittest.mock import patch

import pytest
from modbus_connection import (
    IllegalDataAddressError,
    ModbusConnectionError,
    ModbusTimeoutError,
)
from modbus_connection.mock import MockModbusConnection

from tools import (
    _link,
    scan_register_windows,
    watch_register_changes,
)

from ._tool_helpers import fake_open_link as _fake_open_link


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
