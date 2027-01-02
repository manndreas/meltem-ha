"""Tests for the deterministic Home Assistant screenshot capture tool."""

from __future__ import annotations

import asyncio
import pickle
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest

from tools import capture_screenshots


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

        @asynccontextmanager
        async def _unused_pw() -> AsyncIterator[object]:
            yield object()

        with (
            patch.object(capture_screenshots, "RtuTcpMockGateway", return_value=fake_gateway),
            patch.object(
                capture_screenshots,
                "find_available_port",
                side_effect=lambda _host, port: port,
            ),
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
                async_playwright_fn=_unused_pw,
            )
        fake_gateway.start.assert_awaited_once()
        fake_gateway.close.assert_awaited_once()

        # 2) Drive failure with ProcessLookupError on terminate() still logs tail and closes gateway.
        fake_gateway_2 = MagicMock()
        fake_gateway_2.start = AsyncMock(return_value=capture_screenshots.MOCK_GATEWAY_PORT + 1)
        fake_gateway_2.close = AsyncMock()

        fake_proc = MagicMock()
        fake_proc.returncode = None
        fake_proc.terminate.side_effect = ProcessLookupError
        fake_proc.wait = AsyncMock(return_value=1)

        async def _fail_session(**kwargs: object) -> None:
            (tmp_path / "capture-hass.log").write_text("boom-log-line\n", encoding="utf-8")
            assert kwargs["hass_proc"] is fake_proc
            assert kwargs["base_url"] == f"http://127.0.0.1:{capture_screenshots.HA_PORT + 1}"
            assert kwargs["gateway_port"] == capture_screenshots.MOCK_GATEWAY_PORT + 1
            raise RuntimeError("session exploded")

        with (
            patch.object(capture_screenshots, "RtuTcpMockGateway", return_value=fake_gateway_2),
            patch.object(
                capture_screenshots,
                "find_available_port",
                side_effect=lambda _host, port: port + 1,
            ),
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
                async_playwright_fn=_unused_pw,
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

    def test_fixture_presets_build_valid_mock_gateway_register_maps(self) -> None:
        from custom_components.meltem_ventilation.const import (
            MODE_HUMIDITY_CONTROL_VALUE,
            MODE_MANUAL,
            MODE_SENSOR_CONTROL,
            MODE_UNBALANCED,
            PRESET_MODE_CODE_INTENSIVE,
            REGISTER_CO2_EXTRACT_AIR,
            REGISTER_CO2_SUPPLY_AIR,
            REGISTER_CURRENT_LEVEL,
            REGISTER_DAYS_UNTIL_FILTER_CHANGE,
            REGISTER_EXHAUST_AIR_TEMPERATURE,
            REGISTER_EXTERNAL_INPUT_LEVEL,
            REGISTER_EXTRACT_AIR_FLOW,
            REGISTER_EXTRACT_AIR_TARGET_LEVEL,
            REGISTER_EXTRACT_MODE_STATUS,
            REGISTER_FILTER_CHANGE_DUE,
            REGISTER_FROST_PROTECTION_ACTIVE,
            REGISTER_HUMIDITY_EXTRACT_AIR,
            REGISTER_MODE_STATUS,
            REGISTER_PRESET_MODE,
            REGISTER_PRESET_VALUE,
            REGISTER_SUPPLY_AIR_FLOW,
            REGISTER_SUPPLY_MODE_STATUS,
            REGISTER_VOC_EXTRACT_AIR,
            REGISTER_VOC_SUPPLY_AIR,
        )
        from tools._mock_model import NO_HUMIDITY_VALUE, NO_SENSOR_VALUE, MockGatewayModel
        from tools._screenshots import fixtures

        assert fixtures.FIXTURE_PRESET_NAMES == ("default", "minimal", "full", "states")

        # Every preset register map (both steady-state and initial_setup) must load cleanly.
        for name in fixtures.FIXTURE_PRESET_NAMES:
            preset = fixtures.get_fixture_preset(name)
            for initial_setup in (False, True):
                reg_map = fixtures.build_fixture_register_map(name, initial_setup=initial_setup)
                assert reg_map["format"] == 1
                model = MockGatewayModel(preset.unit_profiles)
                model.apply_register_map(reg_map)
                expected_paired = (
                    sorted(preset.unit_profiles)
                    if initial_setup
                    else [unit.slave for unit in preset.units if unit.paired]
                )
                assert model.paired == expected_paired

        # Default preset preserves the exact original README/docs demo register map.
        default_map = fixtures.build_fixture_register_map("default")
        assert default_map == capture_screenshots._build_demo_register_map()
        assert {s: u["profile"] for s, u in default_map["units"].items()} == {
            "2": "ii_fc",
            "3": "ii_f",
            "4": "s_f",
        }
        assert default_map["units"]["2"]["registers"][str(REGISTER_CO2_EXTRACT_AIR)] == 685
        assert default_map["units"]["2"]["registers"][str(REGISTER_SUPPLY_AIR_FLOW)] == 40
        assert default_map["units"]["2"]["registers"][str(REGISTER_DAYS_UNTIL_FILTER_CHANGE)] == 142
        assert default_map["units"]["3"]["registers"][str(REGISTER_SUPPLY_AIR_FLOW)] == 25
        assert default_map["units"]["3"]["registers"][str(REGISTER_DAYS_UNTIL_FILTER_CHANGE)] == 88
        assert default_map["units"]["4"]["registers"][str(REGISTER_MODE_STATUS)] == (
            MODE_SENSOR_CONTROL
        )
        assert default_map["units"]["4"]["registers"][str(REGISTER_SUPPLY_MODE_STATUS)] == (
            MODE_HUMIDITY_CONTROL_VALUE
        )
        assert default_map["units"]["4"]["registers"][str(REGISTER_DAYS_UNTIL_FILTER_CHANGE)] == 22

        # Minimal preset: single base M-WRG-S without sensors, house card, or cross-vent.
        minimal_preset = fixtures.get_fixture_preset("minimal")
        assert minimal_preset.unit_profiles == {2: "s_plain"}
        assert not minimal_preset.has_house_card
        assert not minimal_preset.has_cross_ventilation
        assert not minimal_preset.has_climate_view
        assert not minimal_preset.has_room_subview
        minimal_regs = fixtures.build_fixture_register_map("minimal")["units"]["2"]["registers"]
        assert str(REGISTER_EXHAUST_AIR_TEMPERATURE) in minimal_regs
        assert minimal_regs[str(REGISTER_HUMIDITY_EXTRACT_AIR)] == NO_HUMIDITY_VALUE
        assert minimal_regs[str(REGISTER_CO2_EXTRACT_AIR)] == NO_SENSOR_VALUE
        assert minimal_regs[str(REGISTER_VOC_SUPPLY_AIR)] == NO_SENSOR_VALUE

        # Full preset: 5 units, 4 climate units (crosses matrix threshold), VOC + 230 V + thermal.
        full_preset = fixtures.get_fixture_preset("full")
        assert full_preset.unit_profiles == {
            2: "ii_fc_voc",
            3: "ii_fc",
            4: "ii_f",
            5: "s_f",
            6: "ii_plain",
        }
        assert len(full_preset.climate_units) == 4
        assert full_preset.has_climate_matrix
        assert "gateway_heat_recovery_power" in full_preset.gateway_optional_entities
        assert "external_input_level" in full_preset.primary_unit.optional_entities
        assert "heat_recovery_energy" in full_preset.primary_unit.optional_entities
        full_map = fixtures.build_fixture_register_map("full")
        living_full_regs = full_map["units"]["2"]["registers"]
        assert living_full_regs[str(REGISTER_VOC_SUPPLY_AIR)] == 315
        assert living_full_regs[str(REGISTER_VOC_EXTRACT_AIR)] == 345
        assert living_full_regs[str(REGISTER_CO2_SUPPLY_AIR)] == 430
        assert living_full_regs[str(REGISTER_EXTERNAL_INPUT_LEVEL)] == 60
        hallway_regs = full_map["units"]["6"]["registers"]
        assert hallway_regs[str(REGISTER_HUMIDITY_EXTRACT_AIR)] == NO_HUMIDITY_VALUE

        # States preset: mismatch + intensive (slave 2), frost + split (slave 3), offline + filter (slave 4).
        states_map = fixtures.build_fixture_register_map("states")
        states_living = states_map["units"]["2"]["registers"]
        assert states_map["units"]["2"]["paired"] is True
        assert states_living[str(REGISTER_CURRENT_LEVEL)] == 140
        assert states_living[str(REGISTER_SUPPLY_AIR_FLOW)] == 52
        assert states_living[str(REGISTER_MODE_STATUS)] == MODE_MANUAL
        assert states_living[str(REGISTER_SUPPLY_MODE_STATUS)] == PRESET_MODE_CODE_INTENSIVE
        assert states_living[str(REGISTER_PRESET_MODE)] == MODE_MANUAL
        assert states_living[str(REGISTER_PRESET_VALUE)] == PRESET_MODE_CODE_INTENSIVE
        states_bedroom = states_map["units"]["3"]["registers"]
        assert states_bedroom[str(REGISTER_FROST_PROTECTION_ACTIVE)] == 1
        assert states_bedroom[str(REGISTER_MODE_STATUS)] == MODE_UNBALANCED
        assert states_bedroom[str(REGISTER_SUPPLY_MODE_STATUS)] == 100
        assert states_bedroom[str(REGISTER_EXTRACT_MODE_STATUS)] == 50
        assert states_bedroom[str(REGISTER_SUPPLY_AIR_FLOW)] == 38
        assert states_bedroom[str(REGISTER_EXTRACT_AIR_FLOW)] == 25
        assert states_bedroom[str(REGISTER_EXTRACT_AIR_TARGET_LEVEL)] == 50
        assert states_map["units"]["4"]["paired"] is False
        states_bath = states_map["units"]["4"]["registers"]
        assert states_bath[str(REGISTER_FILTER_CHANGE_DUE)] == 1
        assert states_bath[str(REGISTER_DAYS_UNTIL_FILTER_CHANGE)] == 0

        # Initial-setup variant keeps slave 4 paired and slave 2 at base manual target for discovery.
        states_init = fixtures.build_fixture_register_map("states", initial_setup=True)
        assert states_init["units"]["4"]["paired"] is True
        assert states_init["units"]["2"]["registers"][str(REGISTER_SUPPLY_MODE_STATUS)] == 140

        with pytest.raises(ValueError, match="Unknown fixture preset"):
            fixtures.get_fixture_preset("unknown-preset")

        with pytest.raises(ValueError, match="Unknown profile"):
            fixtures.FixtureUnitSpec(
                key="bad",
                slave=2,
                profile="no_such_profile",
                display_name="Bad",
                area_name="Bad",
                area_icon="mdi:fan",
                registers={},
            )

        with pytest.raises(ValueError, match="Slave address must be 2..16"):
            fixtures.FixtureUnitSpec(
                key="bad",
                slave=1,
                profile="s_plain",
                display_name="Bad",
                area_name="Bad",
                area_icon="mdi:fan",
                registers={},
            )

        with pytest.raises(ValueError, match="must define at least one unit"):
            fixtures.FixturePreset(name="empty", description="empty", units=())

        unit_a = fixtures.get_fixture_preset("minimal").units[0]
        with pytest.raises(ValueError, match="duplicate slave addresses"):
            fixtures.FixturePreset(name="dup", description="dup", units=(unit_a, unit_a))

        with pytest.raises(ValueError, match="Primary unit slave 9 not found"):
            fixtures.FixturePreset(
                name="bad-primary", description="bad", units=(unit_a,), primary_unit_slave=9
            )

    def test_responsive_breakpoints_validation_and_filtering(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        assert capture_screenshots.RESPONSIVE_BREAKPOINTS == (
            ("mobile-360", 360),
            ("mobile-390", 390),
            ("mobile-412", 412),
            ("tablet-768", 768),
            ("tablet-1024", 1024),
            ("desktop-1280", 1280),
        )
        assert capture_screenshots._resolve_breakpoints(None) == (
            capture_screenshots.RESPONSIVE_BREAKPOINTS
        )
        assert capture_screenshots._resolve_breakpoints(
            "mobile-360, tablet-768, mobile-412, mobile-360"
        ) == (
            ("mobile-360", 360),
            ("tablet-768", 768),
            ("mobile-412", 412),
        )
        with pytest.raises(ValueError, match="must specify at least one breakpoint"):
            capture_screenshots._resolve_breakpoints(" , ")
        with pytest.raises(ValueError, match="Unknown --breakpoints"):
            capture_screenshots._resolve_breakpoints("mobile-360,ultra-4k")

        assert capture_screenshots.main(["--breakpoints", "mobile-360"]) == 2
        assert "--breakpoints requires --responsive-dir" in capsys.readouterr().err

        assert (
            capture_screenshots.main(
                ["--responsive-dir", str(tmp_path / "resp"), "--breakpoints", "ultra-4k"]
            )
            == 2
        )
        assert "Unknown --breakpoints" in capsys.readouterr().err

    def test_fixture_output_safety_guardrail_and_responsive_only_cli(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        import importlib.util

        # Responsive captures must NEVER write into docs/images/screenshots/, even for default.
        assert (
            capture_screenshots.main(["--responsive-dir", str(capture_screenshots.SCREENSHOT_DIR)])
            == 2
        )
        assert "Cannot write responsive screenshots into" in capsys.readouterr().err

        # Non-default fixtures must NEVER write into docs/images/screenshots/.
        for fixture_name in ("minimal", "full", "states"):
            assert capture_screenshots.main(["--fixture", fixture_name]) == 2
            assert "cannot write into" in capsys.readouterr().err

            assert (
                capture_screenshots.main(
                    [
                        "--fixture",
                        fixture_name,
                        "--out-dir",
                        str(capture_screenshots.SCREENSHOT_DIR),
                    ]
                )
                == 2
            )
            assert "cannot write into" in capsys.readouterr().err

            assert (
                capture_screenshots.main(
                    [
                        "--fixture",
                        fixture_name,
                        "--out-dir",
                        str(capture_screenshots.SCREENSHOT_DIR / "nested"),
                    ]
                )
                == 2
            )
            assert "cannot write into" in capsys.readouterr().err

            assert (
                capture_screenshots.main(
                    [
                        "--fixture",
                        fixture_name,
                        "--responsive-only",
                        "--responsive-dir",
                        str(capture_screenshots.SCREENSHOT_DIR),
                    ]
                )
                == 2
            )
            assert "Cannot write responsive screenshots into" in capsys.readouterr().err

        # Symlink and samefile (case-insensitive FS) bypasses are blocked.
        protected = tmp_path / "protected"
        protected.mkdir()
        if sys.platform != "win32":
            link_to_protected = tmp_path / "alias"
            link_to_protected.symlink_to(protected)
            assert capture_screenshots._is_within_screenshot_dir(link_to_protected, protected)
            assert capture_screenshots._is_within_screenshot_dir(
                link_to_protected / "child", protected
            )

        # Simulate a case-insensitive filesystem where lexical paths differ in case
        # while os.path.samefile identifies the same inode.
        import os

        variant_parent = tmp_path / "OTHER_CASE"
        variant_parent.mkdir()
        real_samefile = os.path.samefile

        def _fake_samefile(a: object, b: object) -> bool:
            if Path(str(a)) == variant_parent.resolve() and Path(str(b)) == protected.resolve():
                return True
            return bool(real_samefile(Path(str(a)), Path(str(b))))

        with patch("tools.capture_screenshots.os.path.samefile", side_effect=_fake_samefile):
            assert capture_screenshots._is_within_screenshot_dir(variant_parent, protected)
            assert capture_screenshots._is_within_screenshot_dir(
                variant_parent / "sub" / "nested", protected
            )

        # Contradictory CLI combinations fail fast.
        assert capture_screenshots.main(["--responsive-only"]) == 2
        assert "--responsive-only requires --responsive-dir" in capsys.readouterr().err

        assert (
            capture_screenshots.main(
                [
                    "--responsive-only",
                    "--responsive-dir",
                    str(tmp_path / "resp"),
                    "--out-dir",
                    str(tmp_path / "out"),
                ]
            )
            == 2
        )
        assert "--responsive-only cannot be combined with --out-dir" in capsys.readouterr().err

        assert (
            capture_screenshots.main(
                [
                    "--responsive-only",
                    "--responsive-dir",
                    str(tmp_path / "resp"),
                    "--only",
                    "device-unit",
                ]
            )
            == 2
        )
        assert "--responsive-only cannot be combined with --only" in capsys.readouterr().err

        # --out-dir pointing to a regular file fails fast.
        regular_file = tmp_path / "not-a-dir.txt"
        regular_file.write_text("x", encoding="utf-8")
        assert capture_screenshots.main(["--out-dir", str(regular_file)]) == 2
        assert "--out-dir is not a directory" in capsys.readouterr().err

        # Allowed: non-default fixture with --responsive-only --responsive-dir outside docs/.
        debug_dir = tmp_path / "screenshots-debug" / "full"
        captured_calls: list[dict[str, object]] = []

        async def _fake_run_demo_session(**kwargs: object) -> None:
            captured_calls.append(kwargs)

        with (
            patch.object(importlib.util, "find_spec", return_value=object()),
            patch.object(
                capture_screenshots, "_run_demo_session", side_effect=_fake_run_demo_session
            ),
        ):
            rc = capture_screenshots.main(
                [
                    "--fixture",
                    "full",
                    "--responsive-only",
                    "--responsive-dir",
                    str(debug_dir),
                    "--breakpoints",
                    "mobile-360,tablet-1024,desktop-1280",
                    "--theme",
                    "dark",
                ]
            )
        assert rc == 0
        assert len(captured_calls) == 1
        assert captured_calls[0]["out_dir"] is None
        assert captured_calls[0]["responsive_dir"] == debug_dir.resolve()
        assert captured_calls[0]["selected"] == set()
        assert captured_calls[0]["breakpoints"] == (
            ("mobile-360", 360),
            ("tablet-1024", 1024),
            ("desktop-1280", 1280),
        )
        preset_arg = captured_calls[0]["preset"]
        assert isinstance(preset_arg, capture_screenshots.FixturePreset)
        assert preset_arg.name == "full"

        # Allowed: non-default fixture with explicit --out-dir outside docs/.
        custom_out = tmp_path / "custom-minimal"
        captured_calls.clear()
        with (
            patch.object(importlib.util, "find_spec", return_value=object()),
            patch.object(
                capture_screenshots, "_run_demo_session", side_effect=_fake_run_demo_session
            ),
        ):
            rc2 = capture_screenshots.main(
                ["--fixture", "minimal", "--out-dir", str(custom_out), "--only", "dashboard-*"]
            )
        assert rc2 == 0
        assert captured_calls[0]["out_dir"] == custom_out.resolve()
        assert captured_calls[0]["responsive_dir"] is None

    def test_adaptive_responsive_views_and_fixture_history_curves(self) -> None:
        from tools._screenshots import fixtures, seeding

        meta: capture_screenshots._DemoMetadata = {
            "gatewayId": "gw-1",
            "unitBySlave": {
                "2": "dev-2",
                "3": "dev-3",
                "4": "dev-4",
                "5": "dev-5",
                "6": "dev-6",
            },
            "byDevice": {
                "gw-1": {
                    "gateway_supply_air_flow": "sensor.gw_supply",
                    "gateway_extract_air_flow": "sensor.gw_extract",
                    "gateway_airflow_delta": "sensor.gw_delta",
                    "gateway_heat_recovery_power": "sensor.gw_hrv_power",
                    "gateway_heat_loss_power": "sensor.gw_loss_power",
                },
                "dev-2": {
                    "extract_air_temperature": "sensor.living_extract",
                    "exhaust_temperature": "sensor.living_exhaust",
                    "supply_air_flow": "sensor.living_supply_flow",
                    "extract_air_flow": "sensor.living_extract_flow",
                    "co2_supply_air": "sensor.living_co2_supply",
                    "voc_supply_air": "sensor.living_voc_supply",
                    "voc_extract_air": "sensor.living_voc_extract",
                    "heat_recovery_power": "sensor.living_hrv_power",
                },
                "dev-3": {
                    "extract_air_temperature": "sensor.bed_extract",
                    "co2_extract_air": "sensor.bed_co2",
                    "supply_air_flow": "sensor.bed_supply_flow",
                    "extract_air_flow": "sensor.bed_extract_flow",
                },
                "dev-4": {
                    "extract_air_temperature": "sensor.office_extract",
                    "supply_air_flow": "sensor.office_supply_flow",
                    "extract_air_flow": "sensor.office_extract_flow",
                },
                "dev-5": {
                    "extract_air_temperature": "sensor.bath_extract",
                    "supply_air_flow": "sensor.bath_supply_flow",
                    "extract_air_flow": "sensor.bath_extract_flow",
                },
                "dev-6": {
                    "exhaust_temperature": "sensor.hall_exhaust",
                    "supply_air_flow": "sensor.hall_supply_flow",
                    "extract_air_flow": "sensor.hall_extract_flow",
                },
            },
            "livingPath": "room-slave-2",
        }

        default_views = capture_screenshots._responsive_views_for_preset(
            fixtures.get_fixture_preset("default"), meta
        )
        assert [v.slug for v in default_views] == [
            "overview",
            "room",
            "cross-vent",
            "climate",
            "maintenance",
            "settings",
        ]
        assert default_views[0].required_tags == (
            "meltem-house-control-card",
            "meltem-room-card",
        )
        assert default_views[1].required_tags == (
            "meltem-room-card",
            "meltem-heat-recovery-card",
            "meltem-climate-chart-card",
        )
        assert default_views[2].required_tags == (
            "meltem-cross-ventilation-card",
            "meltem-climate-chart-card",
        )
        assert default_views[3].required_tags == (
            "meltem-climate-chart-card",
            "meltem-heat-recovery-card",
        )
        assert default_views[4].required_tags == (
            "meltem-filter-maintenance-card",
            "meltem-system-health-card",
        )
        assert default_views[5].rel_url == "/meltem-ventilation/settings"
        assert default_views[5].required_tags == ("meltem-integration-settings-card",)

        # Single-unit minimal preset skips room, cross-vent, and climate cleanly,
        # mounting room + chart on overview and settings in the settings workspace.
        minimal_views = capture_screenshots._responsive_views_for_preset(
            fixtures.get_fixture_preset("minimal"), meta
        )
        assert [v.slug for v in minimal_views] == ["overview", "maintenance", "settings"]
        assert minimal_views[0].required_tags == (
            "meltem-room-card",
            "meltem-climate-chart-card",
        )
        assert minimal_views[2].required_tags == ("meltem-integration-settings-card",)

        # Full preset requires climate matrix card alongside chart and HRV cards on climate view.
        full_preset = fixtures.get_fixture_preset("full")
        full_views = capture_screenshots._responsive_views_for_preset(full_preset, meta)
        assert [v.slug for v in full_views] == [
            "overview",
            "room",
            "cross-vent",
            "climate",
            "maintenance",
            "settings",
        ]
        assert full_views[3].required_tags == (
            "meltem-climate-chart-card",
            "meltem-climate-matrix-card",
            "meltem-heat-recovery-card",
        )

        # Multi-unit all-plain custom preset still mounts unit-settings and schedule on room detail
        # while omitting HRV cards on room/climate views.
        plain_a = fixtures.get_fixture_preset("minimal").units[0]
        plain_b = fixtures.FixtureUnitSpec(
            key="hallway",
            slave=3,
            profile="ii_plain",
            display_name="Hallway",
            area_name="Hallway",
            area_icon="mdi:door",
            registers={},
        )
        all_plain = fixtures.FixturePreset(
            name="plain-multi", description="plain", units=(plain_a, plain_b)
        )
        all_plain_views = capture_screenshots._responsive_views_for_preset(all_plain, meta)
        assert all_plain_views[1].required_tags == (
            "meltem-room-card",
            "meltem-climate-chart-card",
        )
        assert all_plain_views[3].required_tags == ("meltem-climate-chart-card",)
        assert all_plain_views[5].slug == "settings"

        # Multi-unit history curves on full preset include VOC, supply CO2, thermal power, and 5-unit totals.
        full_curves = seeding.build_fixture_history_curves(full_preset, meta, 49)
        assert full_curves["sensor.living_voc_supply"](48) == 315
        assert full_curves["sensor.living_voc_extract"](48) == 345
        assert full_curves["sensor.living_co2_supply"](48) == 430
        assert full_curves["sensor.hall_exhaust"](48) == 10.4
        assert full_curves["sensor.gw_supply"](48) == 40 + 25 + 35 + 30 + 20
        assert full_curves["sensor.gw_extract"](48) == 40 + 25 + 35 + 35 + 20
        assert full_curves["sensor.gw_delta"](48) == -5
        assert full_curves["sensor.gw_hrv_power"](48) > 0

        # Minimal preset required entity counts do not wait on humidity/CO2/HRV or
        # disabled-by-default config entities, only enabled primary and filter entities.
        minimal_preset = fixtures.get_fixture_preset("minimal")
        assert dict(seeding._required_initial_entity_counts(minimal_preset)) == {
            "exhaust_temperature": 1,
            "total_supply_air_flow": 1,
            "weekly_schedule": 1,
            "sensor_control": 1,
        }
        assert dict(seeding._required_post_config_entity_counts(minimal_preset)) == {
            "days_until_filter_change": 1,
        }
        # Full preset waits for enabled filter, external-input, and gateway thermal power entities.
        full_post_counts = dict(seeding._required_post_config_entity_counts(full_preset))
        assert full_post_counts == {
            "days_until_filter_change": 5,
            "external_control_input_level": 1,
            "total_heat_recovery_power": 1,
        }

    async def test_apply_post_setup_fixture_states_transitions_states_preset(self) -> None:
        from unittest.mock import MagicMock

        from custom_components.meltem_ventilation.const import (
            PRESET_MODE_CODE_INTENSIVE,
            REGISTER_SUPPLY_MODE_STATUS,
        )
        from tools._screenshots import fixtures, seeding
        from tools.mock_gateway import RtuTcpMockGateway

        states_preset = fixtures.get_fixture_preset("states")
        gateway = RtuTcpMockGateway(
            states_preset.unit_profiles,
            register_maps=[fixtures.build_fixture_register_map("states", initial_setup=True)],
        )
        assert gateway.model.paired == [2, 3, 4]
        assert gateway.model.peek(2, REGISTER_SUPPLY_MODE_STATUS)[0] == 140

        fake_client = MagicMock()
        fake_client.http_json = AsyncMock(
            return_value=[
                {"entity_id": "switch.living_intensive", "state": "on"},
                {"entity_id": "binary_sensor.bathroom_reachable", "state": "off"},
            ]
        )
        meta: capture_screenshots._DemoMetadata = {
            "gatewayId": "gw-1",
            "unitBySlave": {"2": "dev-2", "3": "dev-3", "4": "dev-4"},
            "byDevice": {
                "dev-2": {"intensive": "switch.living_intensive"},
                "dev-4": {"connectivity": "binary_sensor.bathroom_reachable"},
            },
            "livingPath": "room-slave-2",
        }

        await seeding._apply_post_setup_fixture_states(
            gateway, fake_client, states_preset, meta, timeout_s=5.0
        )
        assert gateway.model.peek(2, REGISTER_SUPPLY_MODE_STATUS)[0] == PRESET_MODE_CODE_INTENSIVE
        assert gateway.model.paired == [2, 3]
        assert not gateway.model.answers(4)

        # Default preset has no post-setup transitions and does not poll HA states.
        fake_client.http_json.reset_mock()
        await seeding._apply_post_setup_fixture_states(
            gateway, fake_client, fixtures.get_fixture_preset("default"), meta, timeout_s=5.0
        )
        fake_client.http_json.assert_not_awaited()

    def test_modular_imaging_workers_picklable_and_facade_reexports(self) -> None:
        from tools import _screenshots
        from tools._screenshots import fixtures, imaging, seeding

        assert capture_screenshots._encode_webp_and_audit_worker is (
            imaging._encode_webp_and_audit_worker
        )
        assert capture_screenshots._reoptimize_webp_and_audit_worker is (
            imaging._reoptimize_webp_and_audit_worker
        )
        assert pickle.loads(pickle.dumps(imaging._encode_webp_and_audit_worker)) is (
            imaging._encode_webp_and_audit_worker
        )
        assert pickle.loads(pickle.dumps(imaging._reoptimize_webp_and_audit_worker)) is (
            imaging._reoptimize_webp_and_audit_worker
        )

        # Verify key symbols remain re-exported identically across facade and package.
        assert capture_screenshots.FixturePreset is fixtures.FixturePreset
        assert capture_screenshots.FixtureUnitSpec is fixtures.FixtureUnitSpec
        assert capture_screenshots.build_fixture_register_map is fixtures.build_fixture_register_map
        assert capture_screenshots._build_demo_register_map is fixtures._build_demo_register_map
        assert capture_screenshots._DemoClient is seeding._DemoClient
        assert capture_screenshots._seed_recorder_history is seeding._seed_recorder_history
        assert capture_screenshots._audit_dark_rgb is imaging._audit_dark_rgb
        assert _screenshots.build_fixture_register_map is fixtures.build_fixture_register_map
        assert _screenshots._encode_webp_and_audit_worker is imaging._encode_webp_and_audit_worker
        with pytest.raises(AttributeError):
            _ = getattr(_screenshots, "does_not_exist_attr")

    def test_seeded_config_binds_loopback_host(self, tmp_path: Path) -> None:
        """Verify ephemeral demo Home Assistant binds explicitly to 127.0.0.1."""
        from tools._screenshots import seeding

        capture_screenshots._prepare_demo_dir(tmp_path)
        config_text = (tmp_path / "configuration.yaml").read_text(encoding="utf-8")
        assert "server_host: 127.0.0.1" in config_text
        assert f"server_port: {seeding.HA_PORT}" in config_text

        alt_dir = tmp_path / "alt"
        alt_dir.mkdir()
        capture_screenshots._prepare_demo_dir(alt_dir, ha_port=18125)
        alt_text = (alt_dir / "configuration.yaml").read_text(encoding="utf-8")
        assert "server_port: 18125" in alt_text

    def test_find_available_port_skips_occupied_port(self) -> None:
        """find_available_port prefers the default and advances when a port is already bound."""

        busy_ports = {18124, 18125}

        class _FakeSocket:
            def __enter__(self) -> _FakeSocket:
                return self

            def __exit__(self, *_exc: object) -> None:
                return None

            def bind(self, addr: tuple[str, int]) -> None:
                if addr[1] in busy_ports:
                    raise OSError("Address already in use")

        with patch("tools._screenshots.seeding.socket.socket", return_value=_FakeSocket()):
            assert capture_screenshots.find_available_port("127.0.0.1", 18124) == 18126
            assert capture_screenshots.find_available_port("127.0.0.1", 18130) == 18130
            with pytest.raises(OSError, match="No free TCP port"):
                capture_screenshots.find_available_port("127.0.0.1", 18124, max_probes=2)
        with pytest.raises(ValueError, match="1\\.\\.65535"):
            capture_screenshots.find_available_port("127.0.0.1", 0)

    def test_validate_base_url_enforces_loopback_http_origin(self) -> None:
        """Verify _validate_base_url accepts loopback HTTP(S) origins and rejects unsafe URLs."""
        assert capture_screenshots._validate_base_url("http://127.0.0.1:18124") == (
            "http://127.0.0.1:18124"
        )
        assert capture_screenshots._validate_base_url("http://127.0.0.1:18124/") == (
            "http://127.0.0.1:18124"
        )
        assert capture_screenshots._validate_base_url("https://localhost:8123") == (
            "https://localhost:8123"
        )
        assert capture_screenshots._validate_base_url("http://[::1]:18124/") == (
            "http://[::1]:18124"
        )

        for bad_url, match in (
            ("file:///etc/passwd", "Unsupported base URL scheme"),
            ("ftp://127.0.0.1:18124", "Unsupported base URL scheme"),
            ("http://user:pass@127.0.0.1:18124", "must not embed credentials"),
            ("http://127.0.0.1:18124/api", "must not include path, query, or fragment"),
            ("http://127.0.0.1:18124?foo=bar", "must not include path, query, or fragment"),
            ("http://127.0.0.1:18124#frag", "must not include path, query, or fragment"),
            ("http://example.com:8123", "Refusing non-loopback demo host"),
            ("http://0.0.0.0:18124", "Refusing non-loopback demo host"),
            ("http://127.0.0.1:0", "Invalid port"),
            ("http://127.0.0.1:18124\r\n", "disallowed control characters"),
        ):
            with pytest.raises(ValueError, match=match):
                capture_screenshots._validate_base_url(bad_url)

        with pytest.raises(ValueError):
            capture_screenshots._validate_base_url("http://127.0.0.1:99999")

    async def test_redact_secrets_and_demo_client_error_scrubbing(self) -> None:
        """Verify secret scrubbing across Bearer headers, key/value pairs, and client errors."""
        from unittest.mock import MagicMock

        raw = (
            'Authorization: Bearer eyJ-secret-jwt, "access_token": "tok_abc", '
            "refresh_token=ref_xyz, auth_code=code_999, password=demo-password-123, "
            'token=raw_tok, "token_type": "Bearer", custom=my-explicit-secret'
        )
        redacted = capture_screenshots._redact_secrets(raw, ("my-explicit-secret",))
        assert "eyJ-secret-jwt" not in redacted
        assert "tok_abc" not in redacted
        assert "ref_xyz" not in redacted
        assert "code_999" not in redacted
        assert "demo-password-123" not in redacted
        assert "raw_tok" not in redacted
        assert "my-explicit-secret" not in redacted
        assert "Bearer [REDACTED]" in redacted
        assert '"token_type": "Bearer"' in redacted

        # _DemoClient validates base_url and redacts secrets in HTTP error responses.
        with pytest.raises(ValueError, match="Refusing non-loopback demo host"):
            capture_screenshots._DemoClient(session=MagicMock(), base_url="http://192.168.1.5:8123")

        fake_resp = MagicMock()
        fake_resp.status = 500
        fake_resp.text = AsyncMock(
            return_value='denied Bearer super-secret-jwt {"access_token":"tok123"} explicit-tok'
        )

        @asynccontextmanager
        async def _fake_request(*_args: object, **_kwargs: object) -> AsyncIterator[object]:
            yield fake_resp

        fake_session = MagicMock()
        fake_session.request = _fake_request
        client = capture_screenshots._DemoClient(session=fake_session, token="explicit-tok")
        with pytest.raises(RuntimeError) as exc_info:
            await client.http_json("GET", "/api/states")
        err_msg = str(exc_info.value)
        assert "HTTP 500 on GET /api/states" in err_msg
        assert "super-secret-jwt" not in err_msg
        assert "tok123" not in err_msg
        assert "explicit-tok" not in err_msg
        assert "[REDACTED]" in err_msg

    def test_log_tail_rejects_symlinks_bounds_read_to_64kib_and_redacts(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        """Verify symlink rejection (O_NOFOLLOW), 64 KiB tail cap, and redaction on log tail."""
        # Non-regular path (directory) is ignored safely.
        dir_log = tmp_path / "dir.log"
        dir_log.mkdir()
        capture_screenshots._print_hass_log_tail(dir_log, lines=10)
        assert capsys.readouterr().err == ""

        # Symlink target must never be read or overwritten.
        if sys.platform != "win32":
            secret_target = tmp_path / "outside-secret.log"
            secret_target.write_text("sensitive-outside-line\n", encoding="utf-8")
            linked_log = tmp_path / "linked.log"
            linked_log.symlink_to(secret_target)

            capture_screenshots._print_hass_log_tail(linked_log, lines=10)
            assert capsys.readouterr().err == ""

            with pytest.raises(ValueError, match="Refusing to follow symlink"):
                capture_screenshots._open_log_file_safely(linked_log)
            assert secret_target.read_text(encoding="utf-8") == "sensitive-outside-line\n"

        # Log exceeding 64 KiB reads only the trailing 64 KiB window and redacts secrets.
        large_log = tmp_path / "giant.log"
        early_marker = "EARLY-SENTINEL-OUTSIDE-WINDOW"
        padding = "x" * 70_000
        tail_lines = (
            f"{early_marker}\n"
            f"{padding}\n"
            "tail-auth Bearer jwt-leak-token-123\n"
            'tail-kv "password": "demo-password-123"\n'
            "tail-final-ok\n"
        )
        large_log.write_text(tail_lines, encoding="utf-8")
        assert large_log.stat().st_size > 64 * 1024

        # Verify default 80-line positional/keyword signature and bounded read.
        capture_screenshots._print_hass_log_tail(large_log)
        err = capsys.readouterr().err
        assert "--- Last 80 lines of giant.log ---" in err
        assert early_marker not in err
        assert "jwt-leak-token-123" not in err
        assert "demo-password-123" not in err
        assert "tail-auth Bearer [REDACTED]" in err
        assert 'tail-kv "password": "[REDACTED]"' in err
        assert "tail-final-ok" in err

    def test_fixture_device_config_seeding_applies_tags_and_schedules(self) -> None:
        from tools._screenshots import fixtures
        from tools.mock_gateway import RtuTcpMockGateway

        assert "dashboard-settings" in capture_screenshots.ALL_SHOT_NAMES
        assert capture_screenshots._resolve_selected_shots(["dashboard-settings"]) == {
            "dashboard-settings"
        }
        assert capture_screenshots.apply_fixture_device_config is (
            fixtures.apply_fixture_device_config
        )

        # Every preset seeds valid NVM tags and weekly schedules with Friday->Saturday carry-over.
        for name in fixtures.FIXTURE_PRESET_NAMES:
            preset = fixtures.get_fixture_preset(name)
            gateway = RtuTcpMockGateway(
                preset.unit_profiles,
                register_maps=[fixtures.build_fixture_register_map(name, initial_setup=True)],
            )
            fixtures.apply_fixture_device_config(gateway, preset)
            for unit in preset.units:
                points = gateway.model.schedule_points(unit.slave)
                assert len(points) >= 6, f"{name} slave {unit.slave} should have weekly points"
                days = {pt.day_of_week for pt in points}
                assert 4 in days and 5 in days, (
                    f"{name} slave {unit.slave} should seed Friday->Saturday carry-over"
                )
                for tag_id, expected_raw in unit.tag_overrides.items():
                    assert gateway.model.tag_value(unit.slave, tag_id) == expected_raw

        # Default preset exposes realistic cross-room differences (presets, intensive, buzzer).
        default_preset = fixtures.get_fixture_preset("default")
        default_gw = RtuTcpMockGateway(default_preset.unit_profiles)
        fixtures.apply_fixture_device_config(default_gw, default_preset)
        assert default_gw.model.tag_value(2, 14) == 30
        assert default_gw.model.tag_value(3, 14) == 20
        assert default_gw.model.tag_value(3, 76) == 0
        assert default_gw.model.tag_value(4, 12) == 30

    async def test_sync_demo_device_settings_awaits_service_and_hub_completion(self) -> None:
        from unittest.mock import MagicMock

        from tools._screenshots import fixtures, seeding

        preset = fixtures.get_fixture_preset("default")
        unit_by_slave = {"2": "dev-2", "3": "dev-3", "4": "dev-4"}

        fake_client = MagicMock()
        fake_client.http_json = AsyncMock(return_value={})
        fake_client.ws_command = AsyncMock(
            side_effect=[
                # First poll: schedule not synced yet -> polls again.
                {
                    "success": True,
                    "result": {
                        "found": True,
                        "units": [
                            {
                                "schedule_synced": True,
                                "synced_tag_count": 26,
                                "total_tag_count": 26,
                            },
                            {
                                "schedule_synced": True,
                                "synced_tag_count": 26,
                                "total_tag_count": 26,
                            },
                            {
                                "schedule_synced": False,
                                "synced_tag_count": 23,
                                "total_tag_count": 23,
                            },
                        ],
                    },
                },
                # Second poll: all 3 units fully synced.
                {
                    "success": True,
                    "result": {
                        "found": True,
                        "units": [
                            {
                                "schedule_synced": True,
                                "synced_tag_count": 26,
                                "total_tag_count": 26,
                            },
                            {
                                "schedule_synced": True,
                                "synced_tag_count": 26,
                                "total_tag_count": 26,
                            },
                            {
                                "schedule_synced": True,
                                "synced_tag_count": 23,
                                "total_tag_count": 23,
                            },
                        ],
                    },
                },
            ]
        )

        with patch.object(asyncio, "sleep", AsyncMock()):
            await seeding._sync_demo_device_settings(
                fake_client, preset, unit_by_slave=unit_by_slave, timeout_s=5.0
            )

        assert fake_client.http_json.await_count == 3
        for idx, dev_id in enumerate(("dev-2", "dev-3", "dev-4")):
            assert fake_client.http_json.await_args_list[idx].args == (
                "POST",
                "/api/services/meltem_ventilation/sync_device_settings",
                {"unit": dev_id, "include_schedule": True},
            )
            assert fake_client.http_json.await_args_list[idx].kwargs == {"timeout_s": 120.0}
        assert fake_client.ws_command.await_count == 2
        assert fake_client.ws_command.await_args_list[0].args == (
            {"type": "meltem_ventilation/device_config_hub", "language": "en"},
        )

        # Timeout when hub never reports synced units (prevents cold-cache blanks).
        cold_client = MagicMock()
        cold_client.http_json = AsyncMock(return_value={})
        cold_client.ws_command = AsyncMock(
            return_value={"success": True, "result": {"found": True, "units": []}}
        )
        with pytest.raises(TimeoutError, match="device settings and schedules to finish syncing"):
            await seeding._sync_demo_device_settings(
                cold_client,
                fixtures.get_fixture_preset("minimal"),
                unit_by_slave={"2": "dev-2"},
                timeout_s=0.05,
            )

    async def test_prepare_settings_view_expands_first_room_idempotently(self) -> None:
        from unittest.mock import MagicMock

        class _FakeNode:
            def __init__(self, *, present: bool, visible: bool, expanded: str | None) -> None:
                self._present = present
                self._visible = visible
                self._expanded = expanded
                self.click = AsyncMock()
                self.wait_for = AsyncMock()

            async def count(self) -> int:
                return 1 if self._present else 0

            async def is_visible(self) -> bool:
                return self._visible

            async def get_attribute(self, _name: str) -> str | None:
                return self._expanded

        room_btn = _FakeNode(present=True, visible=True, expanded="false")
        section_node = _FakeNode(present=True, visible=True, expanded=None)

        def _locator(selector: str) -> MagicMock:
            loc = MagicMock()
            if ".ig-ws-room-btn" in selector:
                loc.first = room_btn
            else:
                loc.first = section_node
            return loc

        fake_page = MagicMock()
        fake_page.locator.side_effect = _locator
        blur_mock = AsyncMock()

        with patch.object(capture_screenshots, "_blur_and_reset_pointer", blur_mock):
            await capture_screenshots._prepare_settings_view(fake_page)
            room_btn.click.assert_awaited_once()
            section_node.wait_for.assert_awaited_once_with(state="visible", timeout=15000)
            blur_mock.assert_awaited_once_with(fake_page)

            # Idempotent when first room is already expanded.
            room_btn._expanded = "true"
            room_btn.click.reset_mock()
            blur_mock.reset_mock()
            await capture_screenshots._prepare_settings_view(fake_page)
            room_btn.click.assert_not_awaited()
            blur_mock.assert_not_awaited()

    async def test_demo_client_ws_command_reconnects_after_idle_transport_reset(self) -> None:
        from unittest.mock import MagicMock

        import aiohttp

        stale_ws = MagicMock()
        stale_ws.closed = False
        stale_ws.send_json = AsyncMock(
            side_effect=aiohttp.ClientConnectionResetError("Cannot write to closing transport")
        )
        stale_ws.close = AsyncMock()

        fresh_ws = MagicMock()
        fresh_ws.closed = False
        fresh_ws.receive_json = AsyncMock(
            side_effect=[
                {"type": "auth_required"},
                {"type": "auth_ok"},
                {"id": 1, "success": True, "result": {"ok": True}},
            ]
        )
        fresh_ws.send_json = AsyncMock()
        fresh_ws.close = AsyncMock()

        fake_session = MagicMock()
        fake_session.ws_connect = AsyncMock(return_value=fresh_ws)

        client = capture_screenshots._DemoClient(session=fake_session, token="tok")
        client._ws = stale_ws
        client._ws_id = 4

        msg = await client.ws_command({"type": "meltem_ventilation/device_config_hub"})
        assert msg["result"] == {"ok": True}
        stale_ws.close.assert_awaited_once()
        fake_session.ws_connect.assert_awaited_once()
        fresh_ws.send_json.assert_any_await(
            {"id": 1, "type": "meltem_ventilation/device_config_hub"}
        )
