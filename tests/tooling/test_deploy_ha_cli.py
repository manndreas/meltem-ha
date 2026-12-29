"""Offline tests for the deploy CLI (tools/deploy_ha.py and tools/_ha_deploy/cli.py)."""

from __future__ import annotations

import json
import re
import shlex
import subprocess
import sys
import urllib.request
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock, patch

import pytest

from tools import deploy_ha
from tools._ha_deploy import cli, ha_api, models, sources, transports

from ._deploy_helpers import (
    build_release_zip,
    make_blueprints_tree,
    make_integration_tree,
    make_isolated_spec,
    scrub_deploy_env,
)


@pytest.fixture(autouse=True)
def _isolate_deploy_env(monkeypatch: pytest.MonkeyPatch) -> None:
    scrub_deploy_env(monkeypatch)


class TestCliMainAndRestartVerification:
    """Tests for CLI main() flows, apply confirmation, and post-deploy restart verification."""

    def test_perform_restart_and_verify_api_paths(self, capsys: pytest.CaptureFixture[str]) -> None:
        transport = MagicMock()
        api = MagicMock(spec=ha_api.HaApiClient)

        # Invalid config aborts restart before triggering HA restart.
        api.check_config.return_value = (False, "Invalid YAML")
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
            )
            == 1
        )
        assert "Invalid YAML" in capsys.readouterr().err
        api.trigger_restart.assert_not_called()

        api.check_config.return_value = (True, None)
        api.trigger_restart.return_value = False
        api.get_domain_error_lines.return_value = ["WARNING meltem_ventilation sample"]
        with patch(
            "tools._ha_deploy.cli.wait_for_ha_restart",
            return_value=models.HaInstanceInfo(
                "2026.12.3", "Home", "RUNNING", frozenset({"meltem_ventilation"})
            ),
        ):
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )
            out = capsys.readouterr().out
            assert (
                "Found 1 warning/error log line(s) for meltem_ventilation (via /api/error_log)"
                in out
            )
            assert "WARNING meltem_ventilation sample" in out

            # When /api/error_log returns 404 (None), fall back to `ha core logs` via transport.
            api.get_domain_error_lines.return_value = None
            transport.run_ha_cli.return_value = (
                0,
                "\x1b[33m2026-12-25 03:13:06.925+01:00 WARNING (MainThread) "
                "[custom_components.meltem_ventilation] Gateway busy\x1b[0m\n",
                "",
            )
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )
            transport.run_ha_cli.assert_called_with(
                ["core", "logs"], timeout=models.SSH_TIMEOUT_SECONDS
            )
            out = capsys.readouterr().out
            assert "(via ha core logs)" in out
            assert "Gateway busy" in out

            # Clean `ha core logs` fallback reports clean status.
            transport.run_ha_cli.return_value = (0, "", "")
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )
            out = capsys.readouterr().out
            assert "Error log check clean" in out
            assert "(via ha core logs)" in out

            # When both /api/error_log and `ha core logs` are unavailable or raise, skip cleanly.
            transport.run_ha_cli.return_value = None
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )
            assert "Post-restart log check skipped" in capsys.readouterr().out

            transport.run_ha_cli.side_effect = models.DeployRuntimeError("ssh failed")
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )
            assert "Post-restart log check skipped" in capsys.readouterr().out
            transport.run_ha_cli.side_effect = None

        # Unloaded existing integration warns; fresh install prints setup next-step guidance.
        api.get_domain_error_lines.return_value = []
        with patch(
            "tools._ha_deploy.cli.wait_for_ha_restart",
            return_value=models.HaInstanceInfo("2026.12.3", "Home", "RUNNING", frozenset()),
        ):
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )
            assert "not listed among loaded components" in capsys.readouterr().out

            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=False, timeout_seconds=60.0
                )
                == 0
            )
            assert "Next step: Add 'Meltem Modbus'" in capsys.readouterr().out

    def test_perform_restart_and_verify_ha_cli_fallback(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        transport = MagicMock()

        transport.run_ha_cli.return_value = (1, "", "bad config")
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=60.0
            )
            == 1
        )
        assert "bad config" in capsys.readouterr().err
        assert transport.run_ha_cli.call_count == 1

        transport.run_ha_cli.reset_mock()
        transport.run_ha_cli.side_effect = [(0, "ok", ""), (1, "", "restart failed")]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=60.0
            )
            == 1
        )
        assert "restart failed" in capsys.readouterr().err

        transport.run_ha_cli.reset_mock()
        transport.run_ha_cli.side_effect = [(0, "ok", ""), (0, "restarted", "")]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=200.0
            )
            == 0
        )
        assert [c.args[0] for c in transport.run_ha_cli.call_args_list] == [
            ["core", "check"],
            ["core", "restart"],
        ]
        assert transport.run_ha_cli.call_args.kwargs["timeout"] == 200.0
        assert "Triggered 'ha core restart'" in capsys.readouterr().out

        transport.run_ha_cli.side_effect = None
        transport.run_ha_cli.return_value = None
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=False, timeout_seconds=60.0
            )
            == 0
        )
        assert "Restart Home Assistant manually" in capsys.readouterr().out

    def test_confirm_apply_yes_tty_eof_and_abort(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", MagicMock(isatty=lambda: False))
        assert (
            cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=True)
            is True
        )
        with pytest.raises(models.DeployConfigError, match="interactive terminal"):
            cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=False)

        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", MagicMock(isatty=lambda: True))
        with patch("builtins.input", return_value="y"):
            assert (
                cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=True, yes=False)
                is True
            )
        with patch("builtins.input", side_effect=EOFError):
            assert (
                cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=False)
                is False
            )

    @pytest.mark.parametrize(
        ("argv", "match"),
        [
            (["--yes"], "--yes requires --apply"),
            (["--restart"], "--restart requires --apply"),
            (["--force"], "--force requires --apply"),
            (["--offline", "--apply"], "--offline cannot be combined"),
            (["--release-source", "git"], "--release-source requires --release"),
            (["--release", "--rollback", "foo.tar.gz"], "cannot be used together"),
            (["--build", "--release"], "--build only applies"),
            (["--build", "--skip-build-check"], "cannot be combined"),
            (["--timeout", "0"], "finite positive"),
            (["--timeout", "-1"], "finite positive"),
            (["--timeout", "nan"], "finite positive"),
            (["--timeout", "inf"], "finite positive"),
            (["--timeout=-inf"], "finite positive"),
            (["--timeout", "86401"], "must not exceed 86400"),
            (["--env-file", ""], "non-empty file path"),
            (["--env-file", "   "], "non-empty file path"),
            (["--env-file", "bad\x00.env"], "NUL byte"),
            (["--rollback", ""], "non-empty file path"),
            (["--rollback", "   "], "non-empty file path"),
            (["--rollback", "bad\x00.tar.gz"], "NUL byte"),
            (["--config-dir", ""], "non-empty path"),
            (["--config-dir", "   "], "non-empty path"),
            (["--config-dir", "/bad\x00dir"], "NUL byte"),
            (["--release", ""], "non-empty release tag"),
            (["--release", "   "], "non-empty release tag"),
            (["--release", "v6.0.2\x00"], "NUL byte"),
        ],
    )
    def test_main_rejects_invalid_flag_combinations(
        self, argv: list[str], match: str, capsys: pytest.CaptureFixture[str]
    ) -> None:
        assert deploy_ha.main(argv) == 2
        err = capsys.readouterr().err
        assert "CONFIG ERROR:" in err
        assert match in err

    def test_main_isolated_spec_dry_run_downgrade_apply_force_decline_and_interrupt(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        extra = {f"extra_{idx:02d}.py": f"v = {idx}\n" for idx in range(12)}
        spec = make_isolated_spec(tmp_path, version="6.0.2", extra_files=extra)
        ha_config = tmp_path / "ha_cfg"
        ha_config.mkdir()

        assert cli.main(spec, ["--offline"]) == 0
        assert "Offline dry run OK:" in capsys.readouterr().out

        # Seed a newer version on target to test DOWNGRADE warning and >10 file diff truncation.
        make_integration_tree(
            ha_config / "custom_components" / "meltem_ventilation", version="6.1.0"
        )
        assert (
            cli.main(
                spec,
                ["--transport", "local", "--config-dir", str(ha_config), "--no-api"],
            )
            == 0
        )
        dry_out = capsys.readouterr().out
        assert "Action      : DOWNGRADE" in dry_out
        assert "WARNING: Downgrading" in dry_out
        assert "... and 3 more" in dry_out

        # Declining confirmation aborts cleanly with exit code 1.
        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", MagicMock(isatty=lambda: True))
        with patch("builtins.input", return_value="n"):
            assert (
                cli.main(
                    spec,
                    ["--transport", "local", "--config-dir", str(ha_config), "--no-api", "--apply"],
                )
                == 1
            )
        assert "Aborted." in capsys.readouterr().out

        # Apply updates target and creates a pre-deploy backup inside spec.backup_dir.
        assert (
            cli.main(
                spec,
                [
                    "--transport",
                    "local",
                    "--config-dir",
                    str(ha_config),
                    "--no-api",
                    "--apply",
                    "--yes",
                ],
            )
            == 0
        )
        backups = list(spec.backup_dir.glob("meltem_ventilation-v6.1.0-*.tar.gz"))
        assert len(backups) == 1
        capsys.readouterr()

        # Re-running --apply without --force reports UP-TO-DATE and skips redeploy.
        assert (
            cli.main(
                spec,
                [
                    "--transport",
                    "local",
                    "--config-dir",
                    str(ha_config),
                    "--no-api",
                    "--apply",
                    "--yes",
                ],
            )
            == 0
        )
        assert "Target is already up to date" in capsys.readouterr().out

        # Re-running with --force --no-backup uses REDEPLOY label and skips creating a second backup.
        assert (
            cli.main(
                spec,
                [
                    "--transport",
                    "local",
                    "--config-dir",
                    str(ha_config),
                    "--no-api",
                    "--apply",
                    "--force",
                    "--no-backup",
                    "--yes",
                ],
            )
            == 0
        )
        assert "REDEPLOY" in capsys.readouterr().out
        assert len(list(spec.backup_dir.glob("*.tar.gz"))) == 1

        # --rollback restores v6.1.0 from the saved backup archive end-to-end.
        assert (
            cli.main(
                spec,
                [
                    "--transport",
                    "local",
                    "--config-dir",
                    str(ha_config),
                    "--no-api",
                    "--rollback",
                    str(backups[0]),
                    "--no-backup",
                    "--apply",
                    "--yes",
                ],
            )
            == 0
        )
        assert (
            transports.LocalTransport(str(ha_config)).inspect_remote("meltem_ventilation").version
            == "6.1.0"
        )
        capsys.readouterr()

        # --build without configured frontend_build_cmd raises clean exit code 2.
        assert cli.main(spec, ["--offline", "--build"]) == 2
        assert "CONFIG ERROR:" in capsys.readouterr().err

        # DeployRuntimeError returns exit code 1 with ERROR: on stderr.
        with patch(
            "tools._ha_deploy.cli._prepare_source_payload",
            side_effect=models.DeployRuntimeError("transport boom"),
        ):
            assert cli.main(spec, ["--offline"]) == 1
        assert "ERROR: transport boom" in capsys.readouterr().err

        # KeyboardInterrupt returns exit code 130 cleanly.
        with patch("tools._ha_deploy.cli._prepare_source_payload", side_effect=KeyboardInterrupt):
            assert cli.main(spec, ["--offline"]) == 130

    def test_main_api_preflight_min_ha_warning_restart_and_release_dispatch(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        spec = make_isolated_spec(tmp_path, version="6.0.2", min_ha_version="2026.12.3")
        ha_config = tmp_path / "ha_cfg"
        ha_config.mkdir()
        env_file = tmp_path / "custom.env"
        env_file.write_text(
            f"DEPLOY_TRANSPORT=local\n"
            f"HA_CONFIG_DIR={ha_config}\n"
            f"HA_URL=https://ha.local:8123\n"
            f"HA_TOKEN=tok_abc\n"
            f"HA_VERIFY_TLS=false\n",
            encoding="utf-8",
        )

        fake_api = MagicMock(spec=ha_api.HaApiClient)
        fake_api.check_api_root.return_value = "API running."
        fake_api.get_instance_info.return_value = models.HaInstanceInfo(
            version="2026.4.0",
            location_name="Lab",
            state="RUNNING",
            components=frozenset(),
        )
        with (
            patch("tools._ha_deploy.cli.HaApiClient", return_value=fake_api),
            patch(
                "tools._ha_deploy.cli.perform_restart_and_verify", return_value=0
            ) as mock_restart,
        ):
            rc = cli.main(
                spec,
                ["--env-file", str(env_file), "--apply", "--yes", "--restart"],
            )
        assert rc == 0
        out = capsys.readouterr().out
        assert "WARNING: HA_VERIFY_TLS=false" in out
        assert "HA Instance : Lab v2026.4.0 (RUNNING, integration not loaded)" in out
        assert "older than minimum supported v2026.12.3" in out
        fake_api.check_api_root.assert_called_once()
        mock_restart.assert_called_once()

        # --release dispatches to GitHub by default and Git when --release-source git is passed.
        dummy_payload = sources.prepare_local_payload(spec, skip_build_check=True)
        with patch(
            "tools._ha_deploy.cli.prepare_github_release_payload", return_value=dummy_payload
        ) as mock_gh:
            assert cli.main(spec, ["--offline", "--release", "v6.0.2"]) == 0
            mock_gh.assert_called_once()
        with patch(
            "tools._ha_deploy.cli.prepare_git_release_payload", return_value=dummy_payload
        ) as mock_git:
            assert cli.main(spec, ["--offline", "--release", "--release-source", "git"]) == 0
            mock_git.assert_called_once()

    def test_direct_script_invocation_help(self) -> None:
        script_path = models.REPO_ROOT / "tools" / "deploy_ha.py"
        proc = subprocess.run(
            [sys.executable, str(script_path), "--help"],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
        assert proc.returncode == 0
        assert "Meltem Modbus" in proc.stdout

    def test_cli_exports_transport_dispatch_and_formatting_helpers(self, tmp_path: Path) -> None:
        assert set(cli.__all__) == {
            "DeployAction",
            "EffectiveDeployAction",
            "classify_action",
            "confirm_apply",
            "main",
            "perform_restart_and_verify",
        }

        local_cfg = models.DeployConfig(
            transport="local", config_dir=str(tmp_path), ssh=None, ha_api=None
        )
        assert isinstance(cli._create_transport(local_cfg), transports.LocalTransport)

        ssh_cfg = models.DeployConfig(
            transport="ssh",
            config_dir="/config",
            ssh=models.SshConfig(host="ha.local", port=22, user="root", config_dir="/config"),
            ha_api=None,
        )
        assert isinstance(cli._create_transport(ssh_cfg), transports.SshTransport)

        assert cli._format_archive_size(0) == "0 B"
        assert cli._format_archive_size(512) == "512 B"
        assert cli._format_archive_size(1024) == "1 KiB"
        assert cli._format_archive_size(3500) == "3 KiB"

        outside = tmp_path / "outside.tar.gz"
        repo = tmp_path / "repo"
        inside = repo / "tmp" / "backup.tar.gz"
        assert cli._format_display_path(inside, repo) == str(Path("tmp") / "backup.tar.gz")
        assert cli._format_display_path(outside, repo) == str(outside)

        assert cli._sanitize_backup_version(None) == "unknown"
        assert cli._sanitize_backup_version("...") == "unknown"
        assert cli._sanitize_backup_version("../../etc/passwd") == "etc_passwd"
        assert cli._sanitize_backup_version("6.1.0-rc.1") == "6.1.0-rc.1"
        long_ver = "1." + ("0" * 100)
        sanitized_long = cli._sanitize_backup_version(long_ver)
        assert len(sanitized_long) == cli._MAX_BACKUP_VERSION_LEN

    def test_confirm_apply_handles_missing_and_closed_stdin_and_answers(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", None)
        assert (
            cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=True)
            is True
        )
        with pytest.raises(models.DeployConfigError, match="interactive terminal"):
            cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=False)

        closed_stdin = MagicMock()
        closed_stdin.isatty.side_effect = ValueError("I/O operation on closed file")
        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", closed_stdin)
        with pytest.raises(models.DeployConfigError, match="interactive terminal"):
            cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=False)

        broken_stdin = MagicMock()
        broken_stdin.isatty.side_effect = OSError("bad fd")
        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", broken_stdin)
        with pytest.raises(models.DeployConfigError, match="interactive terminal"):
            cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=False)

        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", MagicMock(isatty=lambda: True))
        with patch("builtins.input", return_value=" YES ") as mock_input:
            assert (
                cli.confirm_apply(
                    "UPDATE\nFAKE",
                    "meltem_ventilation",
                    "\x1b[31m6.0.2\x1b[0m",
                    restart=False,
                    yes=False,
                )
                is True
            )
            prompt = mock_input.call_args.args[0]
            assert "\n" not in prompt
            assert "\x1b[" not in prompt
        with patch("builtins.input", return_value="maybe"):
            assert (
                cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=False)
                is False
            )

    def test_perform_restart_and_verify_validates_timeout_sanitizes_and_handles_edge_cases(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        transport = MagicMock()
        api = MagicMock(spec=ha_api.HaApiClient)

        for bad_timeout in (0.0, -5.0, float("nan"), float("inf"), float("-inf"), True, 86_401.0):
            with pytest.raises(models.DeployConfigError, match="timeout_seconds"):
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC,
                    api,
                    transport,
                    was_installed=True,
                    timeout_seconds=bad_timeout,
                )
        api.check_config.assert_not_called()
        transport.run_ha_cli.assert_not_called()

        # Invalid config with None / whitespace errors prints clean message (never literal "None").
        api.check_config.return_value = (False, None)
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=10.0
            )
            == 1
        )
        err = capsys.readouterr().err
        assert "no error details returned" in err
        assert "\nNone" not in err

        # Config check errors redact secrets and strip ANSI escapes.
        api.check_config.return_value = (False, "\x1b[31mBad token tok_secret_99\x1b[0m\r\n")
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC,
                api,
                transport,
                was_installed=True,
                timeout_seconds=10.0,
                secrets=("tok_secret_99",),
            )
            == 1
        )
        err = capsys.readouterr().err
        assert "tok_secret_99" not in err
        assert "\x1b[" not in err
        assert "Bad token ***" in err

        # Fractional timeout formats as 0.5s, missing version/state prints cleanly,
        # and >15 warning lines print omission summary while redacting secrets.
        api.check_config.return_value = (True, None)
        api.trigger_restart.return_value = True
        api.get_domain_error_lines.return_value = [
            f"2026-12-25 03:00:{idx:02d} WARNING meltem_ventilation tok_secret_99 line-{idx}"
            for idx in range(18)
        ]
        with patch(
            "tools._ha_deploy.cli.wait_for_ha_restart",
            return_value=models.HaInstanceInfo("", "Home", "", frozenset({"meltem_ventilation"})),
        ):
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC,
                    api,
                    transport,
                    was_installed=True,
                    timeout_seconds=0.5,
                    secrets=("tok_secret_99",),
                )
                == 0
            )
        out = capsys.readouterr().out
        assert "(timeout 0.5s)" in out
        assert "Home Assistant is back online (state=unknown)." in out
        assert "3 earlier line(s) omitted; showing last 15" in out
        assert "tok_secret_99" not in out
        assert "*** line-17" in out
        assert "line-2" not in out

        # Non-zero `ha core logs` fallback skips cleanly without raising.
        api.get_domain_error_lines.return_value = None
        transport.run_ha_cli.return_value = (1, "", "supervisor unavailable")
        with patch(
            "tools._ha_deploy.cli.wait_for_ha_restart",
            return_value=models.HaInstanceInfo(
                "2026.12.3", "Home", "RUNNING", frozenset({"meltem_ventilation"})
            ),
        ):
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=30.0
                )
                == 0
            )
        assert "Post-restart log check skipped" in capsys.readouterr().out

        # HA CLI fallback: whitespace-only stderr falls back to stdout, empty output prints rc,
        # missing CLI during restart reports clearly, and secrets/ANSI are sanitized.
        transport.run_ha_cli.side_effect = [
            (1, "\x1b[31mstdout error tok_secret_99\x1b[0m", "  \n")
        ]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC,
                None,
                transport,
                was_installed=True,
                timeout_seconds=30.0,
                secrets=("tok_secret_99",),
            )
            == 1
        )
        err = capsys.readouterr().err
        assert "stdout error ***" in err
        assert "tok_secret_99" not in err
        assert "\x1b[" not in err

        transport.run_ha_cli.side_effect = [(2, "", "   ")]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=30.0
            )
            == 1
        )
        assert "(exit code 2)" in capsys.readouterr().err

        transport.run_ha_cli.side_effect = [(0, "ok", ""), None]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=30.0
            )
            == 1
        )
        assert "'ha' CLI is no longer available" in capsys.readouterr().err

        transport.run_ha_cli.side_effect = [(0, "ok", ""), (3, "   ", "")]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=30.0
            )
            == 1
        )
        assert "(exit code 3)" in capsys.readouterr().err

        transport.run_ha_cli.side_effect = [(0, "ok", ""), (1, "restart stdout detail", " \t\n")]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=30.0
            )
            == 1
        )
        assert "restart stdout detail" in capsys.readouterr().err

    def test_main_redacts_secrets_sanitizes_plan_and_handles_backup_and_staging_failures(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        spec = make_isolated_spec(tmp_path, version="6.0.2", min_ha_version="2026.12.3")
        ha_config = tmp_path / "ha_cfg"
        ha_config.mkdir()

        # Secrets from .env / shell / SSH config (including URL-encoded variants) never leak.
        env_file = tmp_path / "secrets.env"
        env_file.write_text(
            "DEPLOY_TRANSPORT=ssh\n"
            "SSH_HOST=ha.local\n"
            "SSH_PASSWORD=ssh_pw+secret/1\n"
            "HA_URL=https://ha.local:8123\n"
            "HA_TOKEN=ha_tok_secret_42\n"
            "GITHUB_TOKEN=ghp_secret_77\n",
            encoding="utf-8",
        )
        monkeypatch.setenv("GH_TOKEN", "gh_env_secret_88")

        with patch(
            "tools._ha_deploy.cli._prepare_source_payload",
            side_effect=models.DeployRuntimeError(
                "failed with ha_tok_secret_42, ssh_pw+secret/1, ssh_pw%2Bsecret%2F1, "
                "ghp_secret_77, gh_env_secret_88"
            ),
        ):
            assert cli.main(spec, ["--env-file", str(env_file)]) == 1
        err = capsys.readouterr().err
        for leaked in (
            "ha_tok_secret_42",
            "ssh_pw+secret/1",
            "ssh_pw%2Bsecret%2F1",
            "ghp_secret_77",
            "gh_env_secret_88",
        ):
            assert leaked not in err
        assert err.count("***") == 5

        # Whitespace-only SSH_PASSWORD does not corrupt spacing in error messages.
        monkeypatch.setenv("SSH_PASSWORD", "   ")
        with patch(
            "tools._ha_deploy.cli._prepare_source_payload",
            side_effect=models.DeployConfigError("bad config with   spaces"),
        ):
            assert cli.main(spec, ["--offline"]) == 2
        assert "bad config with   spaces" in capsys.readouterr().err
        monkeypatch.delenv("SSH_PASSWORD")

        # Plan summary sanitizes remote control/ANSI text and skips min-HA warning when satisfied.
        remote_target = make_integration_tree(
            ha_config / "custom_components" / "meltem_ventilation",
            version="6.0.1",
        )
        (remote_target / "manifest.json").write_text(
            json.dumps(
                {
                    "domain": "meltem_ventilation",
                    "name": "Meltem Modbus",
                    "version": "6.0.1\x1b[31m\nAction      : FAKE",
                }
            )
            + "\n",
            encoding="utf-8",
        )
        env_local = tmp_path / "local.env"
        env_local.write_text(
            f"DEPLOY_TRANSPORT=local\n"
            f"HA_CONFIG_DIR={ha_config}\n"
            f"HA_URL=https://ha.local:8123\n"
            f"HA_TOKEN=tok_local_123\n",
            encoding="utf-8",
        )
        fake_api = MagicMock(spec=ha_api.HaApiClient)
        fake_api.check_api_root.return_value = "API running."
        fake_api.get_instance_info.return_value = models.HaInstanceInfo(
            version="2026.12.3",
            location_name="\x1b[32mMy Home\x1b[0m",
            state="RUNNING",
            components=frozenset({"meltem_ventilation"}),
        )
        with patch("tools._ha_deploy.cli.HaApiClient", return_value=fake_api):
            assert cli.main(spec, ["--env-file", str(env_local)]) == 0
        plan_out = capsys.readouterr().out
        assert "HA Instance : My Home v2026.12.3 (RUNNING, integration loaded)" in plan_out
        assert "older than minimum supported" not in plan_out
        assert "\x1b[" not in plan_out
        assert "\nAction      : FAKE" not in plan_out

        # Unexpandable ~ rollback path returns exit code 2 cleanly.
        with patch.object(Path, "expanduser", side_effect=RuntimeError("no home")):
            assert cli.main(spec, ["--offline", "--rollback", "~missing/backup.tar.gz"]) == 2
        assert "Could not expand --rollback" in capsys.readouterr().err

        # Offline dry run with >=1 KiB payload formats size in KiB.
        big_spec = make_isolated_spec(
            tmp_path / "big",
            version="6.0.2",
            extra_files={"data.bin": "".join(f"{i:04x}" for i in range(4000))},
        )
        assert cli.main(big_spec, ["--offline"]) == 0
        assert "KiB compressed)." in capsys.readouterr().out

        # Missing manifest.json and packaging OSError produce clean config/runtime errors.
        payload = sources.prepare_local_payload(spec, skip_build_check=True)
        bad_payload = models.SourcePayload(
            source_kind="local",
            source_label="Local",
            version="6.0.2",
            domain="meltem_ventilation",
            root_dir=payload.root_dir,
            files={"__init__.py": payload.files["__init__.py"]},
        )
        with pytest.raises(models.DeployConfigError, match="missing manifest.json"):
            cli._build_archive_bytes(bad_payload)
        with (
            patch("tools._ha_deploy.cli.build_clean_tar_gz", side_effect=OSError("disk full")),
            pytest.raises(models.DeployRuntimeError, match="Failed to package"),
        ):
            cli._build_archive_bytes(payload)

        # Backup path uses random hex suffixes and retries on file or dangling-symlink collisions.
        from datetime import UTC, datetime

        fixed_now = datetime(2026, 12, 26, 15, 0, 0, tzinfo=UTC)

        class _FixedDatetime:
            @staticmethod
            def now(tz: Any = None) -> datetime:
                del tz
                return fixed_now

        with patch("tools._ha_deploy.cli.datetime", _FixedDatetime):
            first_backup = cli._build_backup_path(spec, "6.0.1")
            second_backup = cli._build_backup_path(spec, "6.0.1")
            assert first_backup != second_backup
            assert re.fullmatch(
                r"meltem_ventilation-v6\.0\.1-20261226T150000Z-[0-9a-f]{8}\.tar\.gz",
                first_backup.name,
            )
            assert re.fullmatch(
                r"meltem_ventilation-v6\.0\.1-20261226T150000Z-[0-9a-f]{8}\.tar\.gz",
                second_backup.name,
            )

        spec.backup_dir.mkdir(parents=True, exist_ok=True)
        existing_bk = spec.backup_dir / "meltem_ventilation-v6.0.1-20261226T150000Z-11111111.tar.gz"
        existing_bk.write_bytes(b"existing")
        dangling_bk = spec.backup_dir / "meltem_ventilation-v6.0.1-20261226T150000Z-22222222.tar.gz"
        dangling_bk.symlink_to(tmp_path / "does-not-exist")
        with (
            patch("tools._ha_deploy.cli.datetime", _FixedDatetime),
            patch(
                "tools._ha_deploy.cli.secrets.token_hex",
                side_effect=["11111111", "22222222", "abcdef01"],
            ),
        ):
            chosen_backup = cli._build_backup_path(spec, "6.0.1")
            assert (
                chosen_backup.name == "meltem_ventilation-v6.0.1-20261226T150000Z-abcdef01.tar.gz"
            )

        with (
            patch("tools._ha_deploy.cli.datetime", _FixedDatetime),
            patch("tools._ha_deploy.cli.secrets.token_hex", return_value="11111111"),
            pytest.raises(models.DeployRuntimeError, match="Could not allocate a unique backup"),
        ):
            cli._build_backup_path(spec, "6.0.1")

        # Symlinked backup directory is rejected before creating backup archives.
        sym_repo = tmp_path / "sym_bk_repo"
        sym_spec = make_isolated_spec(sym_repo, version="6.0.2")
        sym_spec.backup_dir.parent.mkdir(parents=True, exist_ok=True)
        sym_spec.backup_dir.symlink_to(tmp_path)
        with pytest.raises(models.DeployRuntimeError, match="symlink backup directory"):
            cli._build_backup_path(sym_spec, "6.0.1")

        with (
            patch.object(Path, "exists", side_effect=OSError("permission denied")),
            pytest.raises(models.DeployRuntimeError, match="Unable to access backup directory"),
        ):
            cli._build_backup_path(spec, "6.0.1")

        # Disappeared remote dir during backup warns and proceeds without recovery hint on error.
        with (
            patch.object(transports.LocalTransport, "backup_remote", return_value=False),
            patch.object(
                transports.LocalTransport,
                "deploy_archive",
                side_effect=models.DeployRuntimeError("swap failed"),
            ),
        ):
            assert (
                cli.main(
                    spec,
                    [
                        "--transport",
                        "local",
                        "--config-dir",
                        str(ha_config),
                        "--no-api",
                        "--apply",
                        "--yes",
                    ],
                )
                == 1
            )
        captured = capsys.readouterr()
        assert "Remote directory disappeared before backup" in captured.out
        assert "Pre-deploy backup is saved" not in captured.err

        # Deploy failure, restart rc=1, and restart exception print backup recovery hint to stderr.
        with patch.object(
            transports.LocalTransport,
            "deploy_archive",
            side_effect=models.DeployRuntimeError("swap boom"),
        ):
            assert (
                cli.main(
                    spec,
                    [
                        "--transport",
                        "local",
                        "--config-dir",
                        str(ha_config),
                        "--no-api",
                        "--apply",
                        "--yes",
                    ],
                )
                == 1
            )
        err = capsys.readouterr().err
        assert "Pre-deploy backup is saved at" in err
        assert "--rollback" in err
        assert "ERROR: swap boom" in err

        with patch("tools._ha_deploy.cli.perform_restart_and_verify", return_value=1):
            assert (
                cli.main(
                    spec,
                    [
                        "--transport",
                        "local",
                        "--config-dir",
                        str(ha_config),
                        "--no-api",
                        "--apply",
                        "--yes",
                        "--restart",
                    ],
                )
                == 1
            )
        assert "Pre-deploy backup is saved at" in capsys.readouterr().err

        with patch(
            "tools._ha_deploy.cli.perform_restart_and_verify",
            side_effect=models.DeployRuntimeError("restart timeout"),
        ):
            assert (
                cli.main(
                    spec,
                    [
                        "--transport",
                        "local",
                        "--config-dir",
                        str(ha_config),
                        "--no-api",
                        "--apply",
                        "--yes",
                        "--force",
                        "--restart",
                    ],
                )
                == 1
            )
        err = capsys.readouterr().err
        assert "Pre-deploy backup is saved at" in err
        assert "ERROR: restart timeout" in err

        # TemporaryDirectory creation and cleanup OSErrors are handled gracefully.
        with patch(
            "tools._ha_deploy.cli.tempfile.TemporaryDirectory",
            side_effect=OSError("no tmp space"),
        ):
            assert cli.main(spec, ["--offline"]) == 1
        assert "Failed to create temporary staging directory" in capsys.readouterr().err

        real_tmp = tmp_path / "manual_tmp"
        real_tmp.mkdir()
        fake_tmp_dir = MagicMock()
        fake_tmp_dir.name = str(real_tmp)
        fake_tmp_dir.cleanup.side_effect = OSError("locked")
        with patch("tools._ha_deploy.cli.tempfile.TemporaryDirectory", return_value=fake_tmp_dir):
            assert cli.main(spec, ["--offline"]) == 0
        assert "Could not remove temporary staging directory" in capsys.readouterr().err

    def test_blueprints_cli_local_release_and_ssh_end_to_end(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        # Reject --blueprints when spec disables blueprints, with --rollback, or bare str argv.
        spec_no_bp = make_isolated_spec(
            tmp_path / "no_bp", version="6.0.2", blueprints_relpath=None
        )
        assert cli.main(spec_no_bp, ["--offline", "--blueprints"]) == 2
        assert "does not configure blueprints" in capsys.readouterr().err

        spec = make_isolated_spec(tmp_path / "bp_repo", version="6.0.2", with_blueprints=True)
        assert cli.main(spec, ["--offline", "--blueprints", "--rollback", "bk.tar.gz"]) == 2
        assert "--blueprints cannot be combined with --rollback" in capsys.readouterr().err

        assert cli.main(spec, "--offline") == 2
        assert "not a single string" in capsys.readouterr().err

        # Offline dry run with --blueprints validates blueprints packaging too.
        assert cli.main(spec, ["--offline", "--blueprints"]) == 0
        assert "+ 2 blueprint(s)" in capsys.readouterr().out

        # Local transport: dry-run, fresh apply, blueprint-only SYNC BLUEPRINTS, and backup.
        ha_config = tmp_path / "ha_bp_local"
        ha_config.mkdir()
        assert (
            cli.main(
                spec,
                [
                    "--transport",
                    "local",
                    "--config-dir",
                    str(ha_config),
                    "--no-api",
                    "--blueprints",
                ],
            )
            == 0
        )
        dry_out = capsys.readouterr().out
        assert "Action      : INSTALL" in dry_out
        assert (
            "Blueprints  : blueprints/automation/meltem_ventilation (not installed) — +2 added"
            in dry_out
        )

        assert (
            cli.main(
                spec,
                [
                    "--transport",
                    "local",
                    "--config-dir",
                    str(ha_config),
                    "--no-api",
                    "--blueprints",
                    "--apply",
                    "--yes",
                ],
            )
            == 0
        )
        apply_out = capsys.readouterr().out
        assert "Successfully synced blueprints (blueprints/automation/meltem_ventilation)." in (
            apply_out
        )
        bp_target = ha_config / "blueprints" / "automation" / "meltem_ventilation"
        assert (bp_target / "away_mode.yaml").is_file()
        assert (bp_target / "window_open_pause.yaml").is_file()

        # Modify only a blueprint on target: classifies as SYNC BLUEPRINTS and skips integration deploy.
        (bp_target / "away_mode.yaml").write_text("blueprint:\n  name: Old\n", encoding="utf-8")
        assert (
            cli.main(
                spec,
                [
                    "--transport",
                    "local",
                    "--config-dir",
                    str(ha_config),
                    "--no-api",
                    "--blueprints",
                ],
            )
            == 0
        )
        assert "Action      : SYNC BLUEPRINTS" in capsys.readouterr().out

        with patch.object(
            transports.LocalTransport,
            "deploy_archive",
            side_effect=AssertionError("integration should not be redeployed"),
        ):
            assert (
                cli.main(
                    spec,
                    [
                        "--transport",
                        "local",
                        "--config-dir",
                        str(ha_config),
                        "--no-api",
                        "--blueprints",
                        "--apply",
                        "--yes",
                    ],
                )
                == 0
            )
        sync_out = capsys.readouterr().out
        assert "Backing up current remote blueprints" in sync_out
        bp_backups = list(spec.backup_dir.glob("meltem_ventilation-blueprints-*.tar.gz"))
        assert len(bp_backups) == 1
        assert re.fullmatch(
            r"meltem_ventilation-blueprints-\d{8}T\d{6}Z-[0-9a-f]{8}\.tar\.gz",
            bp_backups[0].name,
        )
        assert "Away Mode 6.0.2" in (bp_target / "away_mode.yaml").read_text(encoding="utf-8")

        # --release --blueprints deploys integration and blueprints from a GitHub release ZIP.
        rel_zip = build_release_zip(
            tmp_path / "rel_bp.zip", version="6.1.0", include_blueprints=True
        )
        rel_bytes = rel_zip.read_bytes()

        def _fake_gh_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            if "/releases/tags/v6.1.0" in req.full_url:
                return json.dumps(
                    {
                        "tag_name": "v6.1.0",
                        "assets": [
                            {
                                "name": "meltem-ha-v6.1.0.zip",
                                "browser_download_url": "https://github.com/manndreas/meltem-ha/releases/download/v6.1.0/meltem-ha-v6.1.0.zip",
                            }
                        ],
                    }
                ).encode("utf-8")
            return rel_bytes

        ha_rel = tmp_path / "ha_bp_release"
        ha_rel.mkdir()
        orig_prepare_gh = sources.prepare_github_release_payload

        def _patched_prepare_gh(
            s: models.DeploySpec,
            tag: str,
            temp_dir: Path,
            **kwargs: Any,
        ) -> models.SourcePayload:
            return orig_prepare_gh(
                s,
                tag,
                temp_dir,
                cache_dir=tmp_path / "rel_cache",
                opener=_fake_gh_opener,
                include_blueprints=bool(kwargs.get("include_blueprints", False)),
            )

        with patch(
            "tools._ha_deploy.cli.prepare_github_release_payload", side_effect=_patched_prepare_gh
        ):
            assert (
                cli.main(
                    spec,
                    [
                        "--transport",
                        "local",
                        "--config-dir",
                        str(ha_rel),
                        "--no-api",
                        "--release",
                        "v6.1.0",
                        "--blueprints",
                        "--apply",
                        "--yes",
                    ],
                )
                == 0
            )
        capsys.readouterr()
        assert (
            transports.LocalTransport(str(ha_rel)).inspect_remote("meltem_ventilation").version
            == "6.1.0"
        )
        assert "Away Mode 6.1.0" in (
            ha_rel / "blueprints" / "automation" / "meltem_ventilation" / "away_mode.yaml"
        ).read_text(encoding="utf-8")

        # SSH transport with --blueprints executes POSIX scripts cleanly against /bin/sh.
        ha_ssh = tmp_path / "ha_bp_ssh"
        ha_ssh.mkdir()
        ssh_env = tmp_path / "ssh_bp.env"
        ssh_env.write_text(
            f"DEPLOY_TRANSPORT=ssh\nSSH_HOST=ha.local\nHA_CONFIG_DIR={ha_ssh}\n",
            encoding="utf-8",
        )

        def _local_sh_ssh(
            self: transports.SshTransport,
            remote_command: str,
            *,
            stdin_bytes: bytes | None = None,
            timeout: float = 120.0,
        ) -> subprocess.CompletedProcess[bytes]:
            del self, timeout
            parts = shlex.split(remote_command)
            assert parts[:2] == ["sh", "-c"]
            return subprocess.run(
                ["/bin/sh", "-c", parts[2]], input=stdin_bytes, capture_output=True, check=False
            )

        with patch.object(transports.SshTransport, "_run_ssh", _local_sh_ssh):
            assert (
                cli.main(
                    spec,
                    [
                        "--env-file",
                        str(ssh_env),
                        "--no-api",
                        "--blueprints",
                        "--apply",
                        "--yes",
                    ],
                )
                == 0
            )
        capsys.readouterr()
        assert (
            ha_ssh / "blueprints" / "automation" / "meltem_ventilation" / "away_mode.yaml"
        ).is_file()

        # Blueprint deploy failure after backup prints blueprint backup hint on stderr.
        make_blueprints_tree(ha_config, version="5.0.0")
        with patch.object(
            transports.LocalTransport,
            "deploy_subdir_archive",
            side_effect=models.DeployRuntimeError("bp swap boom"),
        ):
            assert (
                cli.main(
                    spec,
                    [
                        "--transport",
                        "local",
                        "--config-dir",
                        str(ha_config),
                        "--no-api",
                        "--blueprints",
                        "--apply",
                        "--yes",
                    ],
                )
                == 1
            )
        bp_err = capsys.readouterr().err
        assert "Pre-deploy blueprints backup is saved at" in bp_err
        assert "ERROR: bp swap boom" in bp_err

    def test_cleartext_http_warning_warns_non_loopback_and_allows_loopback(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        # Non-loopback cleartext http:// origins emit a warning without leaking HA_TOKEN.
        for remote_origin in (
            "http://192.168.1.20:8123",
            "http://homeassistant.local:8123",
            "http://[fd00::1]:8123",
        ):
            cli._warn_api_transport_security(
                models.HaApiConfig(origin=remote_origin, token="tok_secret_cleartext")
            )
            out = capsys.readouterr().out
            assert f"unencrypted http:// ({remote_origin})" in out
            assert "HA_TOKEN will be sent in cleartext" in out
            assert "tok_secret_cleartext" not in out

        # Loopback http:// origins (e.g. local HA or SSH tunnel) stay silent.
        for loopback_origin in (
            "http://127.0.0.1:8123",
            "http://127.0.0.2:8123",
            "http://localhost:8123",
            "http://ha.localhost:8123",
            "http://[::1]:8123",
            "http://[::ffff:127.0.0.1]:8123",
        ):
            cli._warn_api_transport_security(
                models.HaApiConfig(
                    origin=loopback_origin, token="tok_secret_loopback", verify_tls=False
                )
            )
            assert capsys.readouterr().out == ""

        assert cli._is_loopback_origin("http://[::bad") is False
        assert cli._is_loopback_origin("http://") is False

        # HTTPS warns only when HA_VERIFY_TLS=false.
        cli._warn_api_transport_security(
            models.HaApiConfig(origin="https://ha.local:8123", token="tok_tls", verify_tls=False)
        )
        assert (
            "HA_VERIFY_TLS=false disables TLS certificate verification." in capsys.readouterr().out
        )

        cli._warn_api_transport_security(
            models.HaApiConfig(origin="https://ha.local:8123", token="tok_tls", verify_tls=True)
        )
        assert capsys.readouterr().out == ""

        # End-to-end CLI emits cleartext warning for non-loopback http:// HA_URL.
        spec = make_isolated_spec(tmp_path, version="6.0.2")
        ha_config = tmp_path / "ha_cfg"
        ha_config.mkdir()
        env_file = tmp_path / "http.env"
        env_file.write_text(
            f"DEPLOY_TRANSPORT=local\n"
            f"HA_CONFIG_DIR={ha_config}\n"
            f"HA_URL=http://192.168.1.50:8123\n"
            f"HA_TOKEN=tok_http_123\n",
            encoding="utf-8",
        )
        fake_api = MagicMock(spec=ha_api.HaApiClient)
        fake_api.check_api_root.return_value = "API running."
        fake_api.get_instance_info.return_value = models.HaInstanceInfo(
            version="2026.12.3",
            location_name="Home",
            state="RUNNING",
            components=frozenset(),
        )
        with patch("tools._ha_deploy.cli.HaApiClient", return_value=fake_api):
            assert cli.main(spec, ["--env-file", str(env_file)]) == 0
        out_e2e = capsys.readouterr().out
        assert "unencrypted http:// (http://192.168.1.50:8123)" in out_e2e
        assert "tok_http_123" not in out_e2e
