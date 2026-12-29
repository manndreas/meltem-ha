"""Offline tests for the HA API client and restart polling in tools/_ha_deploy/ha_api.py."""

from __future__ import annotations

import http.client
import json
import ssl
import urllib.error
import urllib.request
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from tools._ha_deploy import ha_api, models

from ._deploy_helpers import FakeClock, FakeHttpResponse, http_error, scrub_deploy_env


@pytest.fixture(autouse=True)
def _isolate_deploy_env(monkeypatch: pytest.MonkeyPatch) -> None:
    scrub_deploy_env(monkeypatch)


class TestHaApiRestartAndLogs:
    """Tests for HaApiClient, restart waiting, and log filtering."""

    def test_filter_domain_log_lines_handles_loader_notice_info_critical_and_tracebacks(
        self,
    ) -> None:
        log = "\n".join(
            [
                "s6-rc: preamble line before any HA timestamp mentioning meltem_ventilation",
                "2026-12-24 23:00:00.500 DEBUG (MainThread) [custom_components.meltem_ventilation] "
                "Debug poll details",
                "2026-12-24 23:00:01.100 WARNING (SyncWorker_0) [homeassistant.loader] "
                "We found a custom integration meltem_ventilation which has not been tested by Home Assistant.",
                "2026-12-24 23:00:02.000 INFO (MainThread) [custom_components.meltem_ventilation] "
                "Poll complete value_errors=0 read_error=None",
                "2026-12-24 23:00:03.000 WARNING (MainThread) [custom_components.meltem_ventilation.coordinator] "
                "Gateway read timed out",
                "2026-12-24 23:00:04.000 ERROR (MainThread) [homeassistant.core] "
                "Error doing job: Task exception was never retrieved",
                "Traceback (most recent call last):",
                '  File "/config/custom_components/meltem_ventilation/coordinator.py", line 42, in _poll',
                "RuntimeError: boom",
                "2026-12-24 23:00:05.000 CRITICAL (MainThread) [custom_components.meltem_ventilation] "
                "Unrecoverable state",
            ]
        )
        lines = ha_api.filter_domain_log_lines(log, "meltem_ventilation")
        assert len(lines) == 3
        assert "Gateway read timed out" in lines[0]
        assert "Error doing job" in lines[1]
        assert "coordinator.py" in lines[1]
        assert "Unrecoverable state" in lines[2]

        # Journal / `ha core logs` lines with ANSI escapes and timezone offsets are also parsed.
        journal_log = "\n".join(
            [
                "\x1b[33m2026-12-25 03:12:06.671+01:00 WARNING (SyncWorker_0) [homeassistant.loader] "
                "We found a custom integration meltem_ventilation which has not been tested by Home Assistant.\x1b[0m",
                "\x1b[33m2026-12-25 03:13:06.925+01:00 WARNING (MainThread) [custom_components.meltem_ventilation] "
                "Unable to connect to the Meltem gateway\x1b[0m",
                "2026-12-25T03:13:10.000Z ERROR (MainThread) [custom_components.meltem_ventilation] Fatal read error",
            ]
        )
        journal_lines = ha_api.filter_domain_log_lines(journal_log, "meltem_ventilation")
        assert len(journal_lines) == 2
        assert "Unable to connect" in journal_lines[0]
        assert "\x1b[" not in journal_lines[0]
        assert "Fatal read error" in journal_lines[1]

    def test_get_domain_error_lines_returns_none_on_404_and_410_but_raises_on_500(self) -> None:
        cfg = models.HaApiConfig(origin="https://ha.local:8123", token="tok_123")
        api = ha_api.HaApiClient(cfg)
        api._opener = MagicMock()

        api._opener.open.return_value = FakeHttpResponse(
            200,
            "2026-12-25 03:13:06.925+01:00 WARNING (MainThread) [custom_components.meltem_ventilation] Warn\n",
        )
        assert api.get_domain_error_lines("meltem_ventilation") == [
            "2026-12-25 03:13:06.925+01:00 WARNING (MainThread) [custom_components.meltem_ventilation] Warn"
        ]

        api._opener.open.side_effect = http_error(
            "https://ha.local:8123/api/error_log", 404, "Not Found"
        )
        assert api.get_domain_error_lines("meltem_ventilation") is None

        api._opener.open.side_effect = http_error(
            "https://ha.local:8123/api/error_log", 410, "Gone"
        )
        assert api.get_domain_error_lines("meltem_ventilation") is None

        api._opener.open.side_effect = http_error(
            "https://ha.local:8123/api/error_log", 500, "Server Error", b"internal boom"
        )
        with pytest.raises(models.DeployRuntimeError, match="HTTP 500.*internal boom"):
            api.get_domain_error_lines("meltem_ventilation")

    def test_ha_api_client_restart_states_tls_truncation_and_error_handling(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        captured_contexts: list[ssl.SSLContext] = []
        orig_build_opener = ha_api._build_ha_opener

        def _capture_opener(context: ssl.SSLContext) -> urllib.request.OpenerDirector:
            captured_contexts.append(context)
            return orig_build_opener(context)

        with patch("tools._ha_deploy.ha_api._build_ha_opener", side_effect=_capture_opener):
            ha_api.HaApiClient(
                models.HaApiConfig(
                    origin="https://ha.local:8123", token="tok_123", verify_tls=False
                )
            )
        assert len(captured_contexts) == 1
        assert captured_contexts[0].verify_mode == ssl.CERT_NONE
        assert captured_contexts[0].check_hostname is False

        cfg = models.HaApiConfig(origin="https://ha.local:8123", token="tok_123")
        api = ha_api.HaApiClient(cfg)
        handler_names = {type(h).__name__ for h in getattr(api._opener, "handlers", ())}
        assert "FileHandler" not in handler_names
        assert "FTPHandler" not in handler_names

        responses: list[tuple[int, str] | Exception] = [
            (200, json.dumps({"message": "API running."})),
            (200, json.dumps({"message": "unexpected"})),
            (
                200,
                json.dumps(
                    {
                        "version": "2026.12.3",
                        "location_name": "Home",
                        "state": "RUNNING",
                        "components": ["meltem_ventilation", "modbus"],
                    }
                ),
            ),
            (200, json.dumps({"result": "valid", "errors": None})),
            (200, json.dumps([])),  # trigger_restart -> HTTP 200 -> False
            http.client.RemoteDisconnected("Remote end closed connection without response"),
            http_error("https://ha.local:8123/api/services/homeassistant/restart", 502, "Bad GW"),
            http_error("https://ha.local:8123/api/services/homeassistant/restart", 401, "Unauth"),
            # wait_for_ha_restart: RUNNING -> STOPPING -> down -> STARTING -> RUNNING
            (200, json.dumps({"version": "2026.12.3", "state": "RUNNING", "components": []})),
            (200, json.dumps({"version": "2026.12.3", "state": "STOPPING", "components": []})),
            urllib.error.URLError("Connection refused"),
            (200, json.dumps({"version": "2026.12.3", "state": "STARTING", "components": []})),
            (
                200,
                json.dumps(
                    {
                        "version": "2026.12.3",
                        "location_name": "Home",
                        "state": "RUNNING",
                        "components": ["meltem_ventilation"],
                    }
                ),
            ),
            ssl.SSLError("WRONG_VERSION_NUMBER"),
            (200, "not-json"),
            (200, "[]"),
        ]

        def _fake_open(req: urllib.request.Request, timeout: float = 20.0) -> FakeHttpResponse:
            del timeout
            assert req.headers["Authorization"] == "Bearer tok_123"
            nxt = responses.pop(0)
            if isinstance(nxt, Exception):
                raise nxt
            return FakeHttpResponse(nxt[0], nxt[1])

        api._opener = MagicMock()
        api._opener.open.side_effect = _fake_open

        assert api.check_api_root() == "API running."
        with pytest.raises(models.DeployRuntimeError, match="unexpected payload"):
            api.check_api_root()

        info = api.get_instance_info()
        assert info.version == "2026.12.3"
        assert api.check_config() == (True, None)
        assert api.trigger_restart() is False
        assert api.trigger_restart() is True
        assert api.trigger_restart() is True
        with pytest.raises(models.DeployRuntimeError, match="HTTP 401"):
            api.trigger_restart()

        clock = FakeClock()
        restarted = ha_api.wait_for_ha_restart(
            api,
            timeout_seconds=30.0,
            poll_interval=2.0,
            sleep_fn=clock.sleep,
            monotonic_fn=clock.monotonic,
        )
        assert restarted.state == "RUNNING"
        assert "meltem_ventilation" in restarted.components
        assert clock.sleeps == [0.5, 0.5, 2.0, 2.0, 2.0]

        with pytest.raises(models.DeployRuntimeError, match="HA_SCHEME=http"):
            api.check_api_root()
        with pytest.raises(models.DeployRuntimeError, match="non-JSON"):
            api.check_config()
        with pytest.raises(models.DeployRuntimeError, match="non-object"):
            api.check_config()
        assert not responses

        # Oversized API responses are capped cleanly at _MAX_HA_RESPONSE_BYTES.
        monkeypatch.setattr(ha_api, "_MAX_HA_RESPONSE_BYTES", 16)
        api._opener.open.side_effect = None
        api._opener.open.return_value = FakeHttpResponse(200, "x" * 64)
        status, body = api._request("GET", "/api/error_log")
        assert status == 200
        assert len(body) == 16

        # Unreadable HTTPError body falls back to empty detail cleanly.
        broken_fp = MagicMock()
        broken_fp.read.side_effect = OSError("broken pipe")
        broken_err = urllib.error.HTTPError(
            "https://ha.local:8123/api/", 500, "Err", http.client.HTTPMessage(), broken_fp
        )
        assert ha_api._safe_read_http_error(broken_err) == ""

    def test_wait_for_ha_restart_never_leaves_running_raises(self) -> None:
        api = MagicMock(spec=ha_api.HaApiClient)
        api.get_instance_info.return_value = models.HaInstanceInfo(
            version="2026.12.3", location_name="Home", state="RUNNING", components=frozenset()
        )
        clock = FakeClock()
        with pytest.raises(models.DeployRuntimeError, match="never left RUNNING"):
            ha_api.wait_for_ha_restart(
                api,
                timeout_seconds=3.0,
                poll_interval=1.0,
                sleep_fn=clock.sleep,
                monotonic_fn=clock.monotonic,
            )

        # If shutdown already occurred but HA stays unreachable, report come-back-online timeout.
        api.get_instance_info.side_effect = models.DeployRuntimeError("Connection refused")
        clock2 = FakeClock()
        with pytest.raises(models.DeployRuntimeError, match="come back online"):
            ha_api.wait_for_ha_restart(
                api,
                timeout_seconds=3.0,
                poll_interval=1.0,
                saw_down=True,
                sleep_fn=clock2.sleep,
                monotonic_fn=clock2.monotonic,
            )

    def test_no_redirect_handler_blocks_token_leak(self) -> None:
        handler = ha_api.NoRedirectHandler()
        req = urllib.request.Request("https://ha.local:8123/api/")
        with pytest.raises(models.DeployRuntimeError, match="unexpected redirect"):
            handler.redirect_request(req, None, 302, "Found", {}, "https://evil.invalid/")

    @pytest.mark.parametrize("code", [301, 302, 303, 307, 308])
    @pytest.mark.parametrize(
        "location",
        [
            "https://evil.invalid/steal",
            "http://ha.local:8123/downgrade",
            "file:///etc/passwd",
            "http://[::1",
            None,
        ],
    )
    def test_no_redirect_handler_blocks_all_redirect_codes_and_closes_response(
        self, code: int, location: str | None
    ) -> None:
        opener = ha_api._build_ha_opener(ssl.create_default_context())
        req = urllib.request.Request(
            "https://ha.local:8123/api/", headers={"Authorization": "Bearer secret_tok_123"}
        )
        fp = MagicMock()
        headers = http.client.HTTPMessage()
        if location is not None:
            headers["Location"] = location
        with pytest.raises(
            models.DeployRuntimeError, match=rf"unexpected redirect \({code}\)"
        ) as exc_info:
            opener.error("http", req, fp, code, "Redirect", headers)
        assert "secret_tok_123" not in str(exc_info.value)
        fp.close.assert_called_once()

    def test_ha_api_client_tls_context_enforces_min_version_and_wraps_ca_errors(
        self, tmp_path: Path
    ) -> None:
        captured: list[ssl.SSLContext] = []
        orig_build = ha_api._build_ha_opener

        def _capture(ctx: ssl.SSLContext) -> urllib.request.OpenerDirector:
            captured.append(ctx)
            return orig_build(ctx)

        with patch("tools._ha_deploy.ha_api._build_ha_opener", side_effect=_capture):
            client = ha_api.HaApiClient(
                models.HaApiConfig(origin="https://ha.local:8123", token="super_secret_tok")
            )
        assert len(captured) == 1
        assert captured[0].minimum_version == ssl.TLSVersion.TLSv1_2
        assert captured[0].verify_mode == ssl.CERT_REQUIRED
        assert captured[0].check_hostname is True
        assert "ha.local:8123" in repr(client)
        assert "super_secret_tok" not in repr(client)

        bad_ca = tmp_path / "corrupt.pem"
        bad_ca.write_text("not a valid certificate\n", encoding="utf-8")
        with pytest.raises(models.DeployRuntimeError, match="Failed to initialize TLS context"):
            ha_api.HaApiClient(
                models.HaApiConfig(
                    origin="https://ha.local:8123",
                    token="super_secret_tok",
                    ca_bundle=str(bad_ca),
                )
            )
        with pytest.raises(models.DeployRuntimeError, match="Failed to initialize TLS context"):
            ha_api.HaApiClient(
                models.HaApiConfig(
                    origin="https://ha.local:8123",
                    token="super_secret_tok",
                    ca_bundle=str(tmp_path / "missing.pem"),
                )
            )

    def test_ha_api_client_redacts_secrets_sanitizes_errors_and_validates_inputs(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        token = "tok_secret_9876543210+abc/def="
        api = ha_api.HaApiClient(models.HaApiConfig(origin="https://ha.local:8123", token=token))
        api._opener = MagicMock()

        # Secret echoed near the 200-char boundary is redacted BEFORE truncation, ANSI/newlines
        # are scrubbed, and the underlying HTTPError stream is always closed.
        echo_body = (
            b"\x1b[31m"
            + b"x" * 185
            + f"\nBearer {token} and urlencoded tok_secret_9876543210%2Babc%2Fdef%3D".encode()
        )
        fp = MagicMock()
        fp.read.return_value = echo_body
        err = urllib.error.HTTPError(
            "https://ha.local:8123/api/", 500, "Server Error", http.client.HTTPMessage(), fp
        )
        api._opener.open.side_effect = err
        with pytest.raises(models.DeployRuntimeError) as exc_info:
            api.check_api_root()
        msg = str(exc_info.value)
        assert "tok_secret_9876543210" not in msg
        assert "%2Babc" not in msg
        assert "***" in msg
        assert "\x1b[" not in msg
        assert "\n" not in msg
        fp.close.assert_called_once()

        # Errors during close() on a broken error stream are suppressed cleanly.
        broken_close_fp = MagicMock()
        broken_close_fp.read.side_effect = OSError("read boom")
        broken_close_fp.close.side_effect = OSError("close boom")
        broken_close_err = urllib.error.HTTPError(
            "https://ha.local:8123/api/",
            500,
            "Server Error",
            http.client.HTTPMessage(),
            broken_close_fp,
        )
        assert ha_api._safe_read_http_error(broken_close_err) == ""
        broken_close_fp.close.assert_called_once()

        # Transport errors echoing the token also redact it cleanly.
        api._opener.open.side_effect = urllib.error.URLError(f"proxy rejected Bearer {token}")
        with pytest.raises(models.DeployRuntimeError) as url_exc:
            api.check_api_root()
        assert token not in str(url_exc.value)
        assert "***" in str(url_exc.value)

        # Invalid paths and non-positive/non-finite timeouts are rejected before opening a socket.
        api._opener.open.reset_mock()
        api._opener.open.side_effect = None
        for bad_path in ("", "api/", "//evil.invalid/api/", "/api/\r\nX-Test: 1", "/api/ bad"):
            with pytest.raises(models.DeployConfigError, match="Invalid Home Assistant API path"):
                api._request("GET", bad_path)
        for bad_timeout in (0.0, -5.0, float("nan"), float("inf"), float("-inf"), True):
            with pytest.raises(models.DeployConfigError, match="finite positive"):
                api._request("GET", "/api/", timeout=bad_timeout)
        api._opener.open.assert_not_called()

        # Oversized JSON payloads fail explicitly instead of silently truncating to broken JSON.
        monkeypatch.setattr(ha_api, "_MAX_HA_RESPONSE_BYTES", 16)
        api._opener.open.return_value = FakeHttpResponse(200, json.dumps({"message": "x" * 64}))
        with pytest.raises(models.DeployRuntimeError, match="exceeded maximum size"):
            api.check_api_root()

    def test_ha_api_client_json_parsing_and_shutdown_classification_edge_cases(self) -> None:
        api = ha_api.HaApiClient(
            models.HaApiConfig(origin="https://ha.local:8123", token="tok_123")
        )
        api._opener = MagicMock()

        # UTF-8 BOM, null fields, and non-string components do not turn into literal "None".
        api._opener.open.return_value = FakeHttpResponse(
            200,
            "\ufeff"
            + json.dumps(
                {
                    "version": None,
                    "location_name": None,
                    "state": None,
                    "components": ["meltem_ventilation", None, 42, {"bad": True}],
                }
            ),
        )
        info = api.get_instance_info()
        assert info == models.HaInstanceInfo(
            version="",
            location_name="",
            state="",
            components=frozenset({"meltem_ventilation"}),
        )

        # check_config validates result values and strips whitespace-only errors.
        api._opener.open.return_value = FakeHttpResponse(
            200, json.dumps({"result": "valid", "errors": "   "})
        )
        assert api.check_config() == (True, None)

        api._opener.open.return_value = FakeHttpResponse(
            200, json.dumps({"result": "invalid", "errors": "  Invalid YAML\n"})
        )
        assert api.check_config() == (False, "Invalid YAML")

        api._opener.open.return_value = FakeHttpResponse(
            200, json.dumps({"result": "invalid", "errors": ["err1"]})
        )
        assert api.check_config() == (False, "['err1']")

        api._opener.open.return_value = FakeHttpResponse(200, json.dumps({"result": "unknown"}))
        with pytest.raises(models.DeployRuntimeError, match="unexpected payload"):
            api.check_config()

        # trigger_restart must NOT treat 401/500 bodies containing "eof"/"broken pipe" as shutdown.
        api._opener.open.side_effect = http_error(
            "https://ha.local:8123/api/services/homeassistant/restart",
            401,
            "Unauthorized",
            b"unexpected eof in token",
        )
        with pytest.raises(models.DeployRuntimeError, match="HTTP 401"):
            api.trigger_restart()

        api._opener.open.side_effect = http_error(
            "https://ha.local:8123/api/services/homeassistant/restart",
            500,
            "Server Error",
            b"broken pipe while validating",
        )
        with pytest.raises(models.DeployRuntimeError, match="HTTP 500"):
            api.trigger_restart()

        # Typed disconnect causes (even with empty/localized messages), SSL EOF strings,
        # and 503/504 return True; unrelated transport errors still re-raise.
        for shutdown_err in (
            http.client.RemoteDisconnected(""),
            urllib.error.URLError(ConnectionResetError(54, "Verbindung zurückgesetzt")),
            ssl.SSLError("EOF occurred in violation of protocol"),
            http_error(
                "https://ha.local:8123/api/services/homeassistant/restart",
                503,
                "Service Unavailable",
            ),
            http_error(
                "https://ha.local:8123/api/services/homeassistant/restart",
                504,
                "Gateway Timeout",
            ),
        ):
            api._opener.open.side_effect = shutdown_err
            assert api.trigger_restart() is True

        api._opener.open.side_effect = urllib.error.URLError("connection refused")
        with pytest.raises(models.DeployRuntimeError, match="connection refused"):
            api.trigger_restart()

    def test_filter_domain_log_lines_edge_cases(self) -> None:
        log = "\n".join(
            [
                "\ufeff\x1b[33m\x1b]8;;https://example.com\x072026-12-25 03:13:06.925+01:00 "
                "WARNING (MainThread) [custom_components.meltem_ventilation] BOM warning\x1b[0m",
                "2026-12-25 03:13:06.999 WARNING (MainThread) [homeassistant.components.other] "
                "Unrelated integration warning",
                "2026-12-25 03:13:07.000 ERROR (MainThread) [homeassistant.loader] "
                "We found a custom integration meltem_ventilation which has not been tested",
            ]
        )
        # Empty or whitespace-only domain never matches unrelated records.
        assert ha_api.filter_domain_log_lines(log, "") == []
        assert ha_api.filter_domain_log_lines(log, "   ") == []

        # Leading BOM + OSC escapes are stripped and only WARNING loader notices are suppressed.
        matched = ha_api.filter_domain_log_lines(log, "  Meltem_Ventilation ")
        assert len(matched) == 2
        assert "BOM warning" in matched[0]
        assert "\ufeff" not in matched[0]
        assert "\x1b" not in matched[0]
        assert "ERROR (MainThread) [homeassistant.loader]" in matched[1]

    def test_wait_for_ha_restart_validates_params_clamps_deadline_and_formats_timeout(self) -> None:
        api = MagicMock(spec=ha_api.HaApiClient)
        clock = FakeClock()

        for bad_val in (0.0, -1.0, float("nan"), float("inf"), float("-inf"), True):
            with pytest.raises(models.DeployConfigError, match="timeout_seconds"):
                ha_api.wait_for_ha_restart(
                    api,
                    timeout_seconds=bad_val,
                    sleep_fn=clock.sleep,
                    monotonic_fn=clock.monotonic,
                )
            with pytest.raises(models.DeployConfigError, match="poll_interval"):
                ha_api.wait_for_ha_restart(
                    api,
                    timeout_seconds=5.0,
                    poll_interval=bad_val,
                    sleep_fn=clock.sleep,
                    monotonic_fn=clock.monotonic,
                )
        assert clock.sleeps == []
        api.get_instance_info.assert_not_called()

        # Sleep duration is clamped to the remaining deadline so total sleep never overshoots.
        api.get_instance_info.side_effect = models.DeployRuntimeError("Connection refused")
        clamp_clock = FakeClock()
        with pytest.raises(models.DeployRuntimeError, match="Timed out after 2.5s"):
            ha_api.wait_for_ha_restart(
                api,
                timeout_seconds=2.5,
                poll_interval=2.0,
                saw_down=True,
                sleep_fn=clamp_clock.sleep,
                monotonic_fn=clamp_clock.monotonic,
            )
        assert clamp_clock.sleeps == [2.0, 0.5]
        assert clamp_clock.now == 2.5
        probe_timeouts = [call.kwargs["timeout"] for call in api.get_instance_info.call_args_list]
        assert all(0 < t <= 2.5 for t in probe_timeouts)

        # Sub-second timeout formats cleanly (0.5s, not 0s).
        api.get_instance_info.reset_mock()
        api.get_instance_info.side_effect = None
        api.get_instance_info.return_value = models.HaInstanceInfo(
            version="2026.12.3", location_name="Home", state="RUNNING", components=frozenset()
        )
        short_clock = FakeClock()
        with pytest.raises(models.DeployRuntimeError, match="Timed out after 0.5s"):
            ha_api.wait_for_ha_restart(
                api,
                timeout_seconds=0.5,
                poll_interval=2.0,
                sleep_fn=short_clock.sleep,
                monotonic_fn=short_clock.monotonic,
            )
        assert short_clock.sleeps == [0.5]

    def test_ha_api_scrubs_osc_csi_bearer_headers_and_rejects_bad_methods_or_paths(self) -> None:
        api = ha_api.HaApiClient(
            models.HaApiConfig(origin="https://ha.local:8123", token="tok_own_123")
        )
        api._opener = MagicMock()

        # Scrubs arbitrary Bearer/Authorization credentials and OSC/CSI escapes from HTTP errors.
        api._opener.open.side_effect = http_error(
            "https://ha.local:8123/api/",
            401,
            "Unauthorized",
            b"\x1b]0;title\x07Authorization: Bearer other_proxy_secret_xyz \x1b[31mfailed\x1b[0m",
        )
        with pytest.raises(models.DeployRuntimeError) as exc_info:
            api.check_api_root()
        msg = str(exc_info.value)
        assert "other_proxy_secret_xyz" not in msg
        assert "Authorization: Bearer ***" in msg
        assert "\x1b" not in msg
        assert "\x07" not in msg

        # check_config and get_domain_error_lines redact token & strip ANSI escapes.
        api._opener.open.side_effect = None
        api._opener.open.return_value = FakeHttpResponse(
            200,
            json.dumps(
                {
                    "result": "invalid",
                    "errors": "\x1b[31mToken tok_own_123 rejected (Bearer third_party_tok)\x1b[0m",
                }
            ),
        )
        valid, errors = api.check_config()
        assert valid is False
        assert errors is not None
        assert "tok_own_123" not in errors
        assert "third_party_tok" not in errors
        assert "\x1b" not in errors

        api._opener.open.return_value = FakeHttpResponse(
            200,
            "2026-12-25 03:13:06.925+01:00 ERROR (MainThread) [custom_components.meltem_ventilation] "
            "Header Bearer third_party_tok and tok_own_123 leaked\n",
        )
        lines = api.get_domain_error_lines("meltem_ventilation")
        assert lines is not None and len(lines) == 1
        assert "tok_own_123" not in lines[0]
        assert "third_party_tok" not in lines[0]

        # Reject invalid HTTP methods and traversal/query API paths before network I/O.
        api._opener.open.reset_mock()
        with pytest.raises(models.DeployConfigError, match="Invalid HTTP method"):
            api._request("get", "/api/")
        for bad_path in ("/api/../secret", "/api/config?x=1", "/api/config#frag", r"/api\bad"):
            with pytest.raises(models.DeployConfigError, match="Invalid Home Assistant API path"):
                api._request("GET", bad_path)
        api._opener.open.assert_not_called()
