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
