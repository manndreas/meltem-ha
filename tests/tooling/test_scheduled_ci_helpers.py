"""Unit tests for tools/scheduled_ci_helpers.py and scheduled GitHub Actions workflows."""

from __future__ import annotations

import json
import re
import subprocess
import tomllib
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest
import yaml

from tools import check_changed, scheduled_ci_helpers

_REPO_ROOT = scheduled_ci_helpers.REPO_ROOT
_SAMPLE_SHA = "a1b2c3d4e5" * 4
_WORKFLOW_PATHS = (
    _REPO_ROOT / ".github" / "workflows" / "ha-compat.yml",
    _REPO_ROOT / ".github" / "workflows" / "link-check.yml",
)
_PINNED_SHA_RE = re.compile(r"^[^@]+@[0-9a-f]{40}$")


def _make_pyproject(tmp_path: Path, ha_version: str = "2026.12.3") -> Path:
    path = tmp_path / "pyproject.toml"
    path.write_text(
        "[dependency-groups]\n"
        "dev = [\n"
        f'    "homeassistant=={ha_version}",\n'
        '    "pytest-homeassistant @ https://example.invalid/ha.tar.gz",\n'
        '    "habluetooth==7.2.1",\n'
        '    "modbus-connection[tmodbus]==4.12.8",\n'
        '    "tmodbus==1.1.0",\n'
        '    "pymodbus==3.13.1",\n'
        '    "ruff==0.17.8",\n'
        '    "mypy==2.5.0",\n'
        '    "pytest-cov==7.1.0",\n'
        "]\n",
        encoding="utf-8",
    )
    return path


class _FakeGHRunner:
    """Deterministic fake for subprocess.run invocations of the gh CLI."""

    def __init__(
        self,
        open_issues: list[dict[str, object]] | None = None,
        created_url: str = "https://github.com/manndreas/meltem-ha/issues/42\n",
    ) -> None:
        self.open_issues = open_issues if open_issues is not None else []
        self.created_url = created_url
        self.calls: list[list[str]] = []
        self.written_bodies: list[str] = []

    def __call__(
        self,
        cmd: Sequence[str],
        **_kwargs: Any,
    ) -> subprocess.CompletedProcess[str]:
        argv = list(cmd)
        self.calls.append(argv)
        if "--body-file" in argv:
            idx = argv.index("--body-file")
            body_path = Path(argv[idx + 1])
            self.written_bodies.append(body_path.read_text(encoding="utf-8"))

        if argv[:3] == ["gh", "issue", "list"]:
            return subprocess.CompletedProcess(argv, 0, json.dumps(self.open_issues), "")
        if argv[:3] == ["gh", "issue", "create"]:
            return subprocess.CompletedProcess(argv, 0, self.created_url, "")
        if argv[:3] in (
            ["gh", "issue", "edit"],
            ["gh", "issue", "comment"],
            ["gh", "issue", "close"],
        ):
            return subprocess.CompletedProcess(argv, 0, "", "")
        raise AssertionError(f"Unexpected gh invocation: {argv}")


class TestResolveHATarget:
    """Tests for resolving Home Assistant beta and dev compatibility targets."""

    def test_resolve_beta_prefers_newer_prerelease_and_ignores_dev_and_yanked(
        self, tmp_path: Path
    ) -> None:
        pyproject = _make_pyproject(tmp_path, ha_version="2026.12.3")
        pypi_payload = {
            "releases": {
                "2026.12.3": [{"filename": "ha-2026.12.3.whl", "yanked": False}],
                "2026.12.4": [{"filename": "ha-2026.12.4.whl", "yanked": False}],
                "2027.1.0b0": [{"filename": "ha-2027.1.0b0.whl", "yanked": False}],
                "2027.1.0b2": [{"filename": "ha-2027.1.0b2.whl", "yanked": False}],
                "2027.1.0b3": [{"filename": "ha-2027.1.0b3.whl", "yanked": True}],
                "2027.2.0.dev0": [{"filename": "ha-2027.2.0.dev0.whl", "yanked": False}],
                "2027.3.0b0": [],
            }
        }

        target = scheduled_ci_helpers.resolve_ha_target(
            "beta",
            pyproject_path=pyproject,
            fetch_json=lambda _url, _hdrs: pypi_payload,
        )
        assert target.channel == "beta"
        assert target.version == "2027.1.0b2"
        assert target.pinned_version == "2026.12.3"
        assert target.ha_spec == "homeassistant==2027.1.0b2"
        assert (
            target.pytest_ha_spec == "pytest-homeassistant @ "
            "https://github.com/home-assistant/core/archive/refs/tags/2027.1.0b2.tar.gz"
            "#subdirectory=packages/pytest-homeassistant"
        )
        assert target.marker_key == "beta-2027.1.0b2"
        assert target.is_newer_than_pin is True

    def test_resolve_beta_picks_newer_stable_when_no_prerelease(self, tmp_path: Path) -> None:
        pyproject = _make_pyproject(tmp_path, ha_version="2026.12.3")
        pypi_payload = {
            "releases": {
                "2026.12.3": [{"yanked": False}],
                "2026.12.4": [{"yanked": False}],
            }
        }
        target = scheduled_ci_helpers.resolve_ha_target(
            "beta",
            pyproject_path=pyproject,
            fetch_json=lambda _url, _hdrs: pypi_payload,
        )
        assert target.version == "2026.12.4"
        assert target.is_newer_than_pin is True

    def test_resolve_beta_falls_back_when_none_newer(self, tmp_path: Path) -> None:
        pyproject = _make_pyproject(tmp_path, ha_version="2026.12.3")
        pypi_payload = {
            "releases": {
                "2026.12.2": [{"yanked": False}],
                "2026.12.3": [{"yanked": False}],
            }
        }
        target = scheduled_ci_helpers.resolve_ha_target(
            "beta",
            pyproject_path=pyproject,
            fetch_json=lambda _url, _hdrs: pypi_payload,
        )
        assert target.version == "2026.12.3"
        assert target.is_newer_than_pin is False
        outputs = target.to_outputs(prefix="beta_")
        assert outputs["beta_is_newer_than_pin"] == "false"
        assert outputs["beta_marker_key"] == "beta-2026.12.3"

    def test_resolve_dev_uses_commit_sha_and_optional_token(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        pyproject = _make_pyproject(tmp_path, ha_version="2026.12.3")
        monkeypatch.setenv("GH_TOKEN", "test-token-value")
        seen_headers: dict[str, str] = {}

        def _fake_fetch(_url: str, headers: Mapping[str, str]) -> object:
            seen_headers.update(headers)
            return {"sha": _SAMPLE_SHA}

        target = scheduled_ci_helpers.resolve_ha_target(
            "dev",
            pyproject_path=pyproject,
            fetch_json=_fake_fetch,
        )
        assert seen_headers["Authorization"] == "Bearer test-token-value"
        assert target.channel == "dev"
        assert target.version == f"dev-{_SAMPLE_SHA[:7]}"
        assert target.commit_sha == _SAMPLE_SHA
        assert target.marker_key == "dev"
        assert target.ha_spec == (
            f"homeassistant @ https://github.com/home-assistant/core/archive/{_SAMPLE_SHA}.tar.gz"
        )
        assert target.pytest_ha_spec == (
            "pytest-homeassistant @ "
            f"https://github.com/home-assistant/core/archive/{_SAMPLE_SHA}.tar.gz"
            "#subdirectory=packages/pytest-homeassistant"
        )

    def test_resolve_ha_target_error_handling(self, tmp_path: Path) -> None:
        pyproject = _make_pyproject(tmp_path)

        with pytest.raises(scheduled_ci_helpers.ScheduledCIError, match="Unsupported channel"):
            scheduled_ci_helpers.resolve_ha_target("nightly", pyproject_path=pyproject)

        with pytest.raises(scheduled_ci_helpers.ScheduledCIError, match="No usable Home Assistant"):
            scheduled_ci_helpers.resolve_ha_target(
                "beta",
                pyproject_path=pyproject,
                fetch_json=lambda _u, _h: {"releases": {"2027.1.0.dev0": [{"yanked": False}]}},
            )

        with pytest.raises(
            scheduled_ci_helpers.ScheduledCIError, match="Missing or invalid commit"
        ):
            scheduled_ci_helpers.resolve_ha_target(
                "dev",
                pyproject_path=pyproject,
                fetch_json=lambda _u, _h: {"sha": "not-a-sha"},
            )

    def test_resolve_channels_and_pep440_ordering(self) -> None:
        assert scheduled_ci_helpers.resolve_channels("schedule", "") == (True, False)
        assert scheduled_ci_helpers.resolve_channels("workflow_dispatch", "beta") == (True, False)
        assert scheduled_ci_helpers.resolve_channels("workflow_dispatch", "dev") == (False, True)
        assert scheduled_ci_helpers.resolve_channels("workflow_dispatch", "both") == (True, True)
        with pytest.raises(scheduled_ci_helpers.ScheduledCIError, match="Invalid dispatch channel"):
            scheduled_ci_helpers.resolve_channels("workflow_dispatch", "invalid")

        ordered = [
            "2026.12.3",
            "2026.12.4",
            "2027.1.0.dev0",
            "2027.1.0a1",
            "2027.1.0b0",
            "2027.1.0b10",
            "2027.1.0rc1",
            "2027.1.0",
            "2027.1.0.post1",
            "2027.1.1",
        ]
        keys = [scheduled_ci_helpers.parse_pep440_key(v) for v in ordered]
        assert all(k is not None for k in keys)
        assert keys == sorted(keys)  # type: ignore[type-var]
        assert scheduled_ci_helpers.parse_pep440_key("2027.1.0.dev0", allow_dev=False) is None
        assert scheduled_ci_helpers.parse_pep440_key("not-a-version") is None


class TestCompatExtraDepsAndExcerpts:
    """Tests for extracting extra dev deps and encoding bounded failure excerpts."""

    def test_extract_compat_extra_deps_from_repo_pyproject(self) -> None:
        deps = scheduled_ci_helpers.extract_compat_extra_deps()
        assert any(dep.startswith("modbus-connection[tmodbus]==") for dep in deps)
        assert any(dep.startswith("pytest-cov==") for dep in deps)
        excluded = ("homeassistant", "pytest-homeassistant", "habluetooth", "ruff", "mypy")
        for dep in deps:
            assert not any(dep.lower().startswith(name) for name in excluded)

    def test_encode_and_decode_excerpt_strips_ansi_and_bounds_size(self, tmp_path: Path) -> None:
        log_file = tmp_path / "pytest.log"
        lines = [f"\x1b[31mFAILED line {idx:03d}: {'x' * 90}\x1b[0m" for idx in range(120)]
        log_file.write_text("\n".join(lines), encoding="utf-8")

        encoded = scheduled_ci_helpers.encode_excerpt_file(log_file)
        assert "\n" not in encoded
        decoded = scheduled_ci_helpers.decode_excerpt_b64(encoded)
        assert "\x1b[" not in decoded
        assert "line 119" in decoded
        assert "line 000" not in decoded
        assert len(decoded.encode("utf-8")) <= scheduled_ci_helpers.MAX_EXCERPT_BYTES
        assert len(decoded.splitlines()) <= scheduled_ci_helpers.MAX_EXCERPT_LINES

        assert scheduled_ci_helpers.encode_excerpt_file(tmp_path / "missing.log") == ""
        assert scheduled_ci_helpers.decode_excerpt_b64("") == ""
        with pytest.raises(scheduled_ci_helpers.ScheduledCIError, match="Failed to decode"):
            scheduled_ci_helpers.decode_excerpt_b64("%%%not-base64%%%")


class TestReportHACompat:
    """Tests for HA compatibility issue creation, deduplication, and recovery closing."""

    def test_creates_issue_on_failure_without_labels(self, tmp_path: Path) -> None:
        runner = _FakeGHRunner(open_issues=[])
        summary_file = tmp_path / "summary.md"
        oversized_excerpt = "E   AssertionError: boom ```fence```\n" * 600

        action = scheduled_ci_helpers.report_ha_compat(
            channel="beta",
            version="2027.1.0b1",
            pinned_version="2026.12.3",
            marker_key="beta-2027.1.0b1",
            run_url="https://github.com/manndreas/meltem-ha/actions/runs/999",
            job_results={"pytest": "failure", "hassfest": "success", "frontend_browser": "success"},
            repo="manndreas/meltem-ha",
            excerpt=oversized_excerpt,
            summary_path=summary_file,
            runner=runner,
        )
        assert action.action == "created"
        assert action.issue_number == 42
        assert any(call[:3] == ["gh", "issue", "create"] for call in runner.calls)
        assert all("--label" not in call for call in runner.calls)
        assert len(runner.written_bodies) == 1
        body = runner.written_bodies[0]
        assert "<!-- meltem-ha-ci:ha-compat:beta-2027.1.0b1 -->" in body
        assert len(body) <= scheduled_ci_helpers.MAX_ISSUE_BODY_CHARS
        assert "````text" in body
        assert (
            "Home Assistant `beta` compatibility (`2027.1.0b1`): Failed"
            in summary_file.read_text(encoding="utf-8")
        )

    def test_updates_existing_open_issue_without_duplicate(self) -> None:
        marker = "<!-- meltem-ha-ci:ha-compat:dev -->"
        runner = _FakeGHRunner(
            open_issues=[
                {"number": 7, "title": "Unrelated issue", "body": "Nothing here"},
                {"number": 19, "title": "Home Assistant dev compatibility failure", "body": marker},
            ]
        )
        action = scheduled_ci_helpers.report_ha_compat(
            channel="dev",
            version="dev-a1b2c3d",
            pinned_version="2026.12.3",
            marker_key="dev",
            run_url="https://github.com/manndreas/meltem-ha/actions/runs/1000",
            job_results={"pytest": "failure", "hassfest": "success", "frontend_browser": "success"},
            repo="manndreas/meltem-ha",
            runner=runner,
        )
        assert action.action == "updated"
        assert action.issue_number == 19
        assert any(call[:4] == ["gh", "issue", "edit", "19"] for call in runner.calls)
        assert not any(call[:3] == ["gh", "issue", "create"] for call in runner.calls)
        assert all("--label" not in call for call in runner.calls)

    def test_closes_open_issue_on_recovery_and_noops_when_none_open(self) -> None:
        marker = "<!-- meltem-ha-ci:ha-compat:beta-2027.1.0b1 -->"
        runner = _FakeGHRunner(
            open_issues=[{"number": 23, "title": "HA beta failure", "body": f"{marker}\ndetails"}]
        )
        action = scheduled_ci_helpers.report_ha_compat(
            channel="beta",
            version="2027.1.0b1",
            pinned_version="2026.12.3",
            marker_key="beta-2027.1.0b1",
            run_url="https://github.com/manndreas/meltem-ha/actions/runs/1001",
            job_results={"pytest": "success", "hassfest": "success", "frontend_browser": "success"},
            repo="manndreas/meltem-ha",
            runner=runner,
        )
        assert action.action == "closed"
        assert action.issue_number == 23
        assert any(call[:4] == ["gh", "issue", "comment", "23"] for call in runner.calls)
        assert any(
            call[:4] == ["gh", "issue", "close", "23"] and "--reason" in call
            for call in runner.calls
        )

        empty_runner = _FakeGHRunner(open_issues=[])
        noop = scheduled_ci_helpers.report_ha_compat(
            channel="beta",
            version="2027.1.0b1",
            pinned_version="2026.12.3",
            marker_key="beta-2027.1.0b1",
            run_url="https://github.com/manndreas/meltem-ha/actions/runs/1002",
            job_results={"pytest": "success", "hassfest": "success", "frontend_browser": "success"},
            repo="manndreas/meltem-ha",
            runner=empty_runner,
        )
        assert noop.action == "noop"
        assert len(empty_runner.calls) == 1  # only gh issue list

    def test_dry_run_skips_gh_calls(self, tmp_path: Path) -> None:
        runner = _FakeGHRunner()
        summary = tmp_path / "summary.md"
        action = scheduled_ci_helpers.report_ha_compat(
            channel="beta",
            version="2027.1.0b1",
            pinned_version="2026.12.3",
            marker_key="beta-2027.1.0b1",
            run_url="",
            job_results={"pytest": "failure", "hassfest": "success", "frontend_browser": "success"},
            repo="manndreas/meltem-ha",
            summary_path=summary,
            dry_run=True,
            runner=runner,
        )
        assert action.action == "noop"
        assert runner.calls == []
        assert summary.is_file()


class TestReportLinkCheck:
    """Tests for parsing lychee JSON output and reconciling the link-check tracking issue."""

    def test_parse_lychee_report_and_pack_roundtrip_with_truncation(self, tmp_path: Path) -> None:
        report_path = tmp_path / "lychee.json"
        broken_entries = [
            {
                "url": f"https://www.meltem.com/doc-{idx:03d}.pdf",
                "status": {"code": 404, "text": "Not Found"},
            }
            for idx in range(115)
        ]
        payload = {
            "total": 200,
            "successful": 80,
            "excludes": 5,
            "errors": 115,
            "error_map": {
                "docs/dev/reference/README.md": broken_entries,
                "README.md": [{"url": "https://example.invalid/dead", "status": "Timeout"}],
            },
        }
        report_path.write_text(json.dumps(payload), encoding="utf-8")

        report = scheduled_ci_helpers.parse_lychee_report(report_path, max_links=100)
        assert report.total == 200
        assert report.successful == 80
        assert report.excluded == 5
        assert report.broken_count == 116
        assert report.truncated_count == 16
        assert report.parse_error == ""
        assert report.broken_by_file[0][0] == "README.md"
        assert report.broken_by_file[0][1][0].status == "Timeout"
        assert report.broken_by_file[1][0] == "docs/dev/reference/README.md"
        assert len(report.broken_by_file[1][1]) == 99

        packed = scheduled_ci_helpers.pack_link_report(report)
        assert "\n" not in packed
        unpacked = scheduled_ci_helpers.unpack_link_report(packed)
        assert unpacked == report

    def test_parse_lychee_fail_map_and_malformed_inputs(self, tmp_path: Path) -> None:
        legacy_path = tmp_path / "legacy.json"
        legacy_path.write_text(
            json.dumps(
                {
                    "total": 10,
                    "successful": 9,
                    "failures": 1,
                    "fail_map": {
                        "README.md": [
                            {"url": "https://example.invalid/404", "status": {"code": 404}}
                        ]
                    },
                }
            ),
            encoding="utf-8",
        )
        legacy = scheduled_ci_helpers.parse_lychee_report(legacy_path)
        assert legacy.broken_count == 1
        assert legacy.broken_by_file[0][1][0].status == "HTTP 404"

        missing = scheduled_ci_helpers.parse_lychee_report(tmp_path / "missing.json")
        assert "not found" in missing.parse_error

        bad_json = tmp_path / "bad.json"
        bad_json.write_text("{not-json", encoding="utf-8")
        bad = scheduled_ci_helpers.parse_lychee_report(bad_json)
        assert "Invalid JSON" in bad.parse_error

        unpacked_bad = scheduled_ci_helpers.unpack_link_report("not-valid-b64!")
        assert "Failed to decode" in unpacked_bad.parse_error

    def test_report_link_check_upserts_on_broken_and_closes_on_clean_pass(
        self, tmp_path: Path
    ) -> None:
        broken_report = scheduled_ci_helpers.LinkCheckReport(
            total=50,
            successful=48,
            excluded=0,
            broken_count=2,
            broken_by_file=(
                (
                    "docs/dev/reference/README.md",
                    (
                        scheduled_ci_helpers.BrokenLink(
                            url="https://www.meltem.com/missing.pdf", status="HTTP 404 - Not Found"
                        ),
                    ),
                ),
            ),
            truncated_count=1,
        )
        runner = _FakeGHRunner(open_issues=[])
        summary_file = tmp_path / "link-summary.md"
        created = scheduled_ci_helpers.report_link_check(
            broken_report,
            check_result="success",
            run_url="https://github.com/manndreas/meltem-ha/actions/runs/555",
            repo="manndreas/meltem-ha",
            summary_path=summary_file,
            runner=runner,
        )
        assert created.action == "created"
        assert all("--label" not in call for call in runner.calls)
        body = runner.written_bodies[0]
        assert scheduled_ci_helpers.LINK_CHECK_MARKER in body
        assert "#### `docs/dev/reference/README.md`" in body
        assert "...and 1 more broken link(s)" in body

        # Clean pass with open tracking issue closes it.
        clean_report = scheduled_ci_helpers.LinkCheckReport(
            total=50, successful=50, excluded=0, broken_count=0, broken_by_file=()
        )
        open_runner = _FakeGHRunner(
            open_issues=[
                {
                    "number": 31,
                    "title": "Documentation link check found 2 broken link(s)",
                    "body": scheduled_ci_helpers.LINK_CHECK_MARKER,
                }
            ]
        )
        closed = scheduled_ci_helpers.report_link_check(
            clean_report,
            check_result="success",
            run_url="https://github.com/manndreas/meltem-ha/actions/runs/556",
            repo="manndreas/meltem-ha",
            runner=open_runner,
        )
        assert closed.action == "closed"
        assert closed.issue_number == 31

        # Clean report counts MUST NOT close an open issue when the check job itself failed.
        failed_job_runner = _FakeGHRunner(
            open_issues=[
                {
                    "number": 31,
                    "title": "Documentation link check found 2 broken link(s)",
                    "body": scheduled_ci_helpers.LINK_CHECK_MARKER,
                }
            ]
        )
        updated = scheduled_ci_helpers.report_link_check(
            clean_report,
            check_result="failure",
            run_url="https://github.com/manndreas/meltem-ha/actions/runs/557",
            repo="manndreas/meltem-ha",
            runner=failed_job_runner,
        )
        assert updated.action == "updated"
        assert not any(call[:3] == ["gh", "issue", "close"] for call in failed_job_runner.calls)


class TestCLISubcommands:
    """End-to-end CLI dispatch tests with mocked network/gh calls."""

    def test_cli_subcommands_roundtrip(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        gh_out = tmp_path / "gh_out.txt"
        assert (
            scheduled_ci_helpers.main(
                [
                    "resolve-channels",
                    "--event-name",
                    "workflow_dispatch",
                    "--input-channel",
                    "both",
                    "--github-output",
                    str(gh_out),
                ]
            )
            == 0
        )
        assert "run_beta=true\nrun_dev=true\n" == gh_out.read_text(encoding="utf-8")

        assert scheduled_ci_helpers.main(["compat-extra-deps"]) == 0
        deps_out = capsys.readouterr().out
        assert "pytest-cov==" in deps_out

        fake_target = scheduled_ci_helpers.HATarget(
            channel="beta",
            version="2027.1.0b0",
            pinned_version="2026.12.3",
            ha_spec="homeassistant==2027.1.0b0",
            pytest_ha_spec="pytest-homeassistant @ https://example.invalid/ha.tar.gz",
            marker_key="beta-2027.1.0b0",
            is_newer_than_pin=True,
        )
        target_out = tmp_path / "target_out.txt"
        with patch.object(scheduled_ci_helpers, "resolve_ha_target", return_value=fake_target):
            assert (
                scheduled_ci_helpers.main(
                    [
                        "resolve-ha-target",
                        "--channel",
                        "beta",
                        "--prefix",
                        "beta_",
                        "--github-output",
                        str(target_out),
                    ]
                )
                == 0
            )
        assert "beta_version=2027.1.0b0" in target_out.read_text(encoding="utf-8")

        log_path = tmp_path / "fail.log"
        log_path.write_text("FAILED test_foo\n", encoding="utf-8")
        exc_out = tmp_path / "exc_out.txt"
        assert (
            scheduled_ci_helpers.main(
                [
                    "encode-excerpt",
                    "--log-file",
                    str(log_path),
                    "--github-output",
                    str(exc_out),
                ]
            )
            == 0
        )
        assert "failure_excerpt_b64=" in exc_out.read_text(encoding="utf-8")

        summary_path = tmp_path / "ha_summary.md"
        assert (
            scheduled_ci_helpers.main(
                [
                    "report-ha-compat",
                    "--channel",
                    "beta",
                    "--version",
                    "2027.1.0b0",
                    "--pinned-version",
                    "2026.12.3",
                    "--marker-key",
                    "beta-2027.1.0b0",
                    "--pytest-result",
                    "failure",
                    "--hassfest-result",
                    "success",
                    "--frontend-browser-result",
                    "success",
                    "--log-file",
                    str(log_path),
                    "--repo",
                    "manndreas/meltem-ha",
                    "--summary-file",
                    str(summary_path),
                    "--dry-run",
                ]
            )
            == 0
        )
        assert summary_path.is_file()

        lychee_file = tmp_path / "lychee-report.json"
        lychee_file.write_text(
            json.dumps({"total": 5, "successful": 5, "errors": 0, "error_map": {}}),
            encoding="utf-8",
        )
        pack_out = tmp_path / "pack_out.txt"
        assert (
            scheduled_ci_helpers.main(
                [
                    "pack-link-report",
                    "--report-file",
                    str(lychee_file),
                    "--github-output",
                    str(pack_out),
                ]
            )
            == 0
        )
        pack_lines = dict(
            line.split("=", 1) for line in pack_out.read_text(encoding="utf-8").splitlines()
        )
        assert pack_lines["broken_count"] == "0"

        link_summary = tmp_path / "link_summary.md"
        assert (
            scheduled_ci_helpers.main(
                [
                    "report-link-check",
                    "--report-b64",
                    pack_lines["report_b64"],
                    "--check-result",
                    "success",
                    "--repo",
                    "manndreas/meltem-ha",
                    "--summary-file",
                    str(link_summary),
                    "--dry-run",
                ]
            )
            == 0
        )
        assert "Passed" in link_summary.read_text(encoding="utf-8")

        # Invalid repo fails cleanly with exit code 1 and error annotation.
        capsys.readouterr()
        assert (
            scheduled_ci_helpers.main(
                [
                    "report-link-check",
                    "--report-file",
                    str(lychee_file),
                    "--repo",
                    "../bad",
                    "--dry-run",
                ]
            )
            == 1
        )
        assert "::error::Invalid GitHub repository" in capsys.readouterr().out


class TestWorkflowAndLycheeConfig:
    """Structural security and hygiene tests for scheduled workflows and .lychee.toml."""

    def test_repo_hygiene_passes_with_scheduled_workflows(self) -> None:
        assert check_changed.check_hygiene() == []

    @pytest.mark.parametrize("workflow_path", _WORKFLOW_PATHS, ids=lambda p: p.name)
    def test_workflow_security_and_structure(self, workflow_path: Path) -> None:
        raw = yaml.safe_load(workflow_path.read_text(encoding="utf-8"))
        assert isinstance(raw, dict)

        # Top-level least-privilege permissions and bash shell default.
        assert raw.get("permissions") == {}
        assert raw.get("defaults", {}).get("run", {}).get("shell") == "bash"

        # Non-blocking triggers ONLY: schedule + workflow_dispatch, never push or pull_request.
        triggers = raw.get("on", raw.get(True))
        assert isinstance(triggers, dict)
        assert set(triggers.keys()) == {"schedule", "workflow_dispatch"}
        assert "push" not in triggers
        assert "pull_request" not in triggers

        jobs = raw.get("jobs")
        assert isinstance(jobs, dict) and jobs

        for job_name, job in jobs.items():
            assert isinstance(job, dict), f"Job {job_name!r} is not a mapping"
            assert isinstance(job.get("timeout-minutes"), int), (
                f"{workflow_path.name}:{job_name} missing timeout-minutes"
            )
            perms = job.get("permissions")
            assert isinstance(perms, dict), f"{workflow_path.name}:{job_name} missing permissions"
            has_issues_write = perms.get("issues") == "write"
            if has_issues_write:
                assert job_name.startswith("report"), (
                    f"Only report jobs may request issues: write ({workflow_path.name}:{job_name})"
                )

            steps = job.get("steps")
            assert isinstance(steps, list) and steps
            for step in steps:
                assert isinstance(step, dict)
                uses = step.get("uses")
                if isinstance(uses, str):
                    assert _PINNED_SHA_RE.fullmatch(uses), (
                        f"Unpinned action in {workflow_path.name}:{job_name}: {uses}"
                    )
                    if uses.startswith("actions/checkout@"):
                        assert step.get("with", {}).get("persist-credentials") is False, (
                            f"Missing persist-credentials: false in {workflow_path.name}:{job_name}"
                        )
                    if uses.startswith(("lycheeverse/lychee-action@", "home-assistant/actions/")):
                        assert not has_issues_write, (
                            f"Third-party action {uses} must not run in job with issues: write"
                        )

                run_script = step.get("run")
                if isinstance(run_script, str):
                    assert "${{" not in run_script, (
                        f"Direct GitHub expression interpolation in run: block "
                        f"({workflow_path.name}:{job_name})"
                    )

    def test_lychee_toml_valid_and_regexes_compile(self) -> None:
        config_path = _REPO_ROOT / ".lychee.toml"
        data = tomllib.loads(config_path.read_text(encoding="utf-8"))
        assert data["timeout"] >= 10
        assert data["max_retries"] >= 1
        assert data["include_fragments"] is False
        assert data["scheme"] == ["https", "http"]
        excludes = data["exclude"]
        assert isinstance(excludes, list) and excludes
        for pattern in excludes:
            assert isinstance(pattern, str)
            re.compile(pattern)
