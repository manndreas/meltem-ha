"""Tests for gateway benchmark and request-counting tools."""

from __future__ import annotations

import asyncio
import csv
import subprocess
import sys
from argparse import ArgumentTypeError, Namespace
from collections import Counter
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import cast
from unittest.mock import AsyncMock, patch

import pytest
from modbus_connection import (
    IllegalDataAddressError,
    ModbusConnectionError,
    ModbusTimeoutError,
)
from modbus_connection.mock import MockModbusConnection, WriteEvent
from modbus_connection.tmodbus import ModbusConnection

from custom_components.meltem_ventilation.const import (
    DEFAULT_MAX_REQUESTS_PER_SECOND,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REGISTER_MODE_STATUS,
    REQUEST_GAP_SECONDS,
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
from tests._paths import REPO_ROOT
from tools import _integration, _link, benchmark_gateway, count_requests
from tools import benchmark_integration_like as bil

from ._tool_helpers import fake_open_link as _fake_open_link


def _benchmark_connection(link: MockModbusConnection) -> ModbusConnection:
    return cast(ModbusConnection, link)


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
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )

    assert result.returncode == 0, result.stderr
    assert "--rate" in result.stdout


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
            *,
            disabled_entities: frozenset[str] = frozenset(),
        ) -> RoomRead:
            nonlocal call_count
            call_count += 1
            if call_count == 2:
                with csv_path.open(encoding="utf-8", newline="") as handle:
                    flushed_rows.append(len(list(csv.reader(handle))))
                raise _integration.MeltemConnectionError("usb unplugged")
            return await real_read_room(
                self, room, previous, plan, disabled_entities=disabled_entities
            )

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
