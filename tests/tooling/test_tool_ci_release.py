"""Unit tests for tools/ci_helpers.py and tools/release_helpers.py."""

from __future__ import annotations

import io
import json
import os
import stat
import subprocess
import zipfile
from pathlib import Path
from unittest.mock import patch

import pytest
import yaml

from tools import ci_helpers, release_helpers

_SAMPLE_SHA = "a" * 40
_OTHER_SHA = "b" * 40


def _make_release_repo(root: Path, *, version: str = "6.0.2") -> Path:
    """Create a minimal valid repository tree for release archive tests."""
    comp = root / "custom_components" / "meltem_ventilation"
    comp.mkdir(parents=True)
    (comp / "manifest.json").write_text(
        json.dumps(
            {
                "domain": "meltem_ventilation",
                "name": "Meltem Modbus",
                "version": version,
            }
        ),
        encoding="utf-8",
    )
    (comp / "__init__.py").write_text('"""Meltem."""\n', encoding="utf-8")
    blueprints = root / "blueprints" / "automation" / "meltem_ventilation"
    blueprints.mkdir(parents=True)
    (blueprints / "away_mode.yaml").write_text(
        "blueprint:\n  name: Away mode\n  domain: automation\n",
        encoding="utf-8",
    )
    (root / "CHANGELOG.md").write_text(
        "# Changelog\n\n"
        f"## [{version}] - 2026-12-27\n\n"
        "### Fixed\n\n"
        "- Fixed a bug.\n\n"
        "## [6.0.1] - 2026-12-01\n\n"
        "- Older release.\n\n"
        f"[{version}]: https://example.invalid/compare/v6.0.1...v{version}\n",
        encoding="utf-8",
    )
    (root / "LICENSE").write_text("MIT\n", encoding="utf-8")
    (root / "README.md").write_text("# Meltem\n", encoding="utf-8")
    (root / "hacs.json").write_text('{"name": "Meltem Modbus"}\n', encoding="utf-8")
    return root


def _make_zip_bytes(
    entries: dict[str, bytes],
    *,
    date_time: tuple[int, int, int, int, int, int] = (2026, 12, 27, 11, 34, 42),
    modes: dict[str, int] | None = None,
) -> bytes:
    """Build an in-memory ZIP archive with optional per-entry POSIX mode overrides."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for arcname, payload in entries.items():
            info = zipfile.ZipInfo(arcname, date_time=date_time)
            mode = (modes or {}).get(arcname, stat.S_IFREG | 0o644)
            info.external_attr = mode << 16
            zf.writestr(info, payload)
    return buf.getvalue()


class TestCIHelpers:
    """Tests for tools/ci_helpers.py."""

    def test_resolve_ruff_spec_reads_repo_and_handles_errors(self, tmp_path: Path) -> None:
        assert ci_helpers.resolve_ruff_spec().startswith("ruff==")

        missing = tmp_path / "missing.toml"
        with pytest.raises(ci_helpers.CIHelperError, match="Failed to read"):
            ci_helpers.resolve_ruff_spec(missing)

        bad_toml = tmp_path / "bad.toml"
        bad_toml.write_text("not = [valid", encoding="utf-8")
        with pytest.raises(ci_helpers.CIHelperError, match="Failed to parse"):
            ci_helpers.resolve_ruff_spec(bad_toml)

        no_groups = tmp_path / "no_groups.toml"
        no_groups.write_text("[project]\nname = 'x'\n", encoding="utf-8")
        with pytest.raises(ci_helpers.CIHelperError, match="Missing \\[dependency-groups\\]"):
            ci_helpers.resolve_ruff_spec(no_groups)

        no_dev = tmp_path / "no_dev.toml"
        no_dev.write_text("[dependency-groups]\nother = ['ruff==1.0.0']\n", encoding="utf-8")
        with pytest.raises(ci_helpers.CIHelperError, match="Missing \\[dependency-groups\\]\\.dev"):
            ci_helpers.resolve_ruff_spec(no_dev)

        no_ruff = tmp_path / "no_ruff.toml"
        no_ruff.write_text("[dependency-groups]\ndev = ['pytest==9.0.0']\n", encoding="utf-8")
        with pytest.raises(ci_helpers.CIHelperError, match="No pinned 'ruff==...'"):
            ci_helpers.resolve_ruff_spec(no_ruff)

        dup_ruff = tmp_path / "dup_ruff.toml"
        dup_ruff.write_text(
            "[dependency-groups]\ndev = ['ruff==0.1.0', 'ruff==0.2.0']\n", encoding="utf-8"
        )
        with pytest.raises(ci_helpers.CIHelperError, match="Multiple 'ruff==...'"):
            ci_helpers.resolve_ruff_spec(dup_ruff)

        bad_pin = tmp_path / "bad_pin.toml"
        bad_pin.write_text("[dependency-groups]\ndev = ['ruff==0.1.0; rm -rf']\n", encoding="utf-8")
        with pytest.raises(ci_helpers.CIHelperError, match="Invalid ruff version pin"):
            ci_helpers.resolve_ruff_spec(bad_pin)

    def test_resolve_playwright_version_reads_repo_and_handles_errors(self, tmp_path: Path) -> None:
        version = ci_helpers.resolve_playwright_version()
        assert ci_helpers._PLAYWRIGHT_VERSION_RE.fullmatch(version)

        with pytest.raises(ci_helpers.CIHelperError, match="Failed to read"):
            ci_helpers.resolve_playwright_version(tmp_path / "missing.json")

        bad_json = tmp_path / "bad.json"
        bad_json.write_text("{", encoding="utf-8")
        with pytest.raises(ci_helpers.CIHelperError, match="Failed to parse"):
            ci_helpers.resolve_playwright_version(bad_json)

        non_obj = tmp_path / "list.json"
        non_obj.write_text("[]", encoding="utf-8")
        with pytest.raises(ci_helpers.CIHelperError, match="non-object JSON"):
            ci_helpers.resolve_playwright_version(non_obj)

        no_pkgs = tmp_path / "no_pkgs.json"
        no_pkgs.write_text("{}", encoding="utf-8")
        with pytest.raises(ci_helpers.CIHelperError, match="Missing 'packages'"):
            ci_helpers.resolve_playwright_version(no_pkgs)

        no_pw = tmp_path / "no_pw.json"
        no_pw.write_text('{"packages": {}}', encoding="utf-8")
        with pytest.raises(ci_helpers.CIHelperError, match="Missing 'node_modules/playwright'"):
            ci_helpers.resolve_playwright_version(no_pw)

        bad_ver = tmp_path / "bad_ver.json"
        bad_ver.write_text(
            '{"packages": {"node_modules/playwright": {"version": "1.0 bad"}}}', encoding="utf-8"
        )
        with pytest.raises(ci_helpers.CIHelperError, match="Missing or invalid Playwright version"):
            ci_helpers.resolve_playwright_version(bad_ver)

    def test_emit_github_outputs_writes_file_and_rejects_newlines(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        out_file = tmp_path / "gh_out.txt"
        ci_helpers.emit_github_outputs({"version": "1.66.1"}, out_file)
        assert out_file.read_text(encoding="utf-8") == "version=1.66.1\n"
        assert "version=1.66.1" in capsys.readouterr().out

        with pytest.raises(ci_helpers.CIHelperError, match="Invalid newline"):
            ci_helpers.emit_github_outputs({"version": "1.0\ninjected=1"}, out_file)

        with pytest.raises(ci_helpers.CIHelperError, match="Failed to write GITHUB_OUTPUT"):
            ci_helpers.emit_github_outputs({"version": "1.0"}, tmp_path / "missing_dir" / "out")

    def test_evaluate_gate_success_and_failure_matrix(self) -> None:
        all_ok = {
            "changes": {
                "result": "success",
                "outputs": {
                    "ha_meta": "true",
                    "python": "true",
                    "docs_only_py": "false",
                    "frontend": "true",
                    "frontend_browser": "true",
                    "docs": "true",
                },
            },
            "hassfest": {"result": "success"},
            "marketplace": {"result": "success"},
            "ruff": {"result": "success"},
            "frontend-js": {"result": "success"},
            "frontend-browser": {"result": "success"},
            "pytest": {"result": "success"},
        }
        ev = ci_helpers.evaluate_gate(json.dumps(all_ok))
        assert ev.ok
        assert "changes: success" in ev.status_lines

        # Private repo skips marketplace even when ha_meta=true.
        private_ok = json.loads(json.dumps(all_ok))
        private_ok["marketplace"] = {"result": "skipped"}
        assert ci_helpers.evaluate_gate(json.dumps(private_ok), repo_private=True).ok
        assert not ci_helpers.evaluate_gate(json.dumps(private_ok), repo_private=False).ok

        # Docs-only PR requires both frontend-js (markdownlint) and pytest (docs link/ADR suite)
        # while permitting skipping ruff, hassfest, marketplace, and frontend-browser.
        docs_only = {
            "changes": {
                "result": "success",
                "outputs": {
                    "ha_meta": "false",
                    "python": "false",
                    "docs_only_py": "true",
                    "frontend": "false",
                    "frontend_browser": "false",
                    "docs": "true",
                },
            },
            "hassfest": {"result": "skipped"},
            "marketplace": {"result": "skipped"},
            "ruff": {"result": "skipped"},
            "frontend-js": {"result": "success"},
            "frontend-browser": {"result": "skipped"},
            "pytest": {"result": "success"},
        }
        assert ci_helpers.evaluate_gate(json.dumps(docs_only)).ok

        docs_skip_pytest = json.loads(json.dumps(docs_only))
        docs_skip_pytest["pytest"] = {"result": "skipped"}
        ev_skip_pytest = ci_helpers.evaluate_gate(json.dumps(docs_skip_pytest))
        assert not ev_skip_pytest.ok
        assert any("pytest" in err for err in ev_skip_pytest.errors)

        docs_only["frontend-js"] = {"result": "skipped"}
        ev_skip = ci_helpers.evaluate_gate(json.dumps(docs_only))
        assert not ev_skip.ok
        assert any("frontend-js" in err for err in ev_skip.errors)

        # Config-only docs change (e.g. .markdownlint-cli2.jsonc) permits skipping pytest.
        lint_cfg_only = {
            "changes": {
                "result": "success",
                "outputs": {
                    "ha_meta": "false",
                    "python": "false",
                    "docs_only_py": "false",
                    "frontend": "false",
                    "frontend_browser": "false",
                    "docs": "true",
                },
            },
            "hassfest": {"result": "skipped"},
            "marketplace": {"result": "skipped"},
            "ruff": {"result": "skipped"},
            "frontend-js": {"result": "success"},
            "frontend-browser": {"result": "skipped"},
            "pytest": {"result": "skipped"},
        }
        assert ci_helpers.evaluate_gate(json.dumps(lint_cfg_only)).ok

        # Invalid scope value or missing required job fails gate.
        bad_scope = json.loads(json.dumps(all_ok))
        bad_scope["changes"]["outputs"]["python"] = "maybe"
        del bad_scope["hassfest"]
        ev_bad = ci_helpers.evaluate_gate(json.dumps(bad_scope))
        assert not ev_bad.ok
        assert any("python" in err for err in ev_bad.errors)
        assert any("hassfest" in err for err in ev_bad.errors)

        # Failed job fails gate even when scope is false.
        failed_job = json.loads(json.dumps(all_ok))
        failed_job["pytest"] = {"result": "failure"}
        ev_fail = ci_helpers.evaluate_gate(json.dumps(failed_job))
        assert not ev_fail.ok
        assert any("unexpected result 'failure'" in err for err in ev_fail.errors)

        # Failed changes job fails gate cleanly.
        failed_changes = {"changes": {"result": "failure"}}
        ev_chg = ci_helpers.evaluate_gate(json.dumps(failed_changes))
        assert not ev_chg.ok

        # Malformed payloads raise or report errors.
        with pytest.raises(ci_helpers.CIHelperError, match="NEEDS_JSON is required"):
            ci_helpers.evaluate_gate("   ")
        with pytest.raises(ci_helpers.CIHelperError, match="Failed to parse"):
            ci_helpers.evaluate_gate("{bad")
        with pytest.raises(ci_helpers.CIHelperError, match="JSON object"):
            ci_helpers.evaluate_gate("[]")
        with pytest.raises(ci_helpers.CIHelperError, match="Missing or malformed 'changes'"):
            ci_helpers.evaluate_gate("{}")

        malformed_entry = {"changes": {"result": "success", "outputs": "nope"}, "ruff": "bad"}
        ev_mal = ci_helpers.evaluate_gate(json.dumps(malformed_entry))
        assert not ev_mal.ok
        assert any("Malformed job entry 'ruff'" in err for err in ev_mal.errors)
        assert any("Malformed 'changes.outputs'" in err for err in ev_mal.errors)

    def test_evaluate_gate_enforces_expected_jobs_completeness_and_workflow_sync(self) -> None:
        all_false_needs = {
            "changes": {
                "result": "success",
                "outputs": {
                    "ha_meta": "false",
                    "python": "false",
                    "docs_only_py": "false",
                    "frontend": "false",
                    "frontend_browser": "false",
                    "docs": "false",
                },
            },
            "hassfest": {"result": "skipped"},
            "marketplace": {"result": "skipped"},
            "ruff": {"result": "skipped"},
            "frontend-js": {"result": "skipped"},
            "frontend-browser": {"result": "skipped"},
            "pytest": {"result": "skipped"},
        }
        assert ci_helpers.evaluate_gate(json.dumps(all_false_needs)).ok

        # Omitting a job must fail even when every scope output is false.
        missing_pytest = dict(all_false_needs)
        del missing_pytest["pytest"]
        ev_missing = ci_helpers.evaluate_gate(json.dumps(missing_pytest))
        assert not ev_missing.ok
        assert any(
            "Missing expected job(s)" in err and "pytest" in err for err in ev_missing.errors
        )

        # Misspelling or adding an unlisted job must also fail.
        misspelled = dict(missing_pytest)
        misspelled["pytests"] = {"result": "skipped"}
        ev_misspelled = ci_helpers.evaluate_gate(json.dumps(misspelled))
        assert not ev_misspelled.ok
        assert any(
            "Missing expected job(s)" in err and "pytest" in err for err in ev_misspelled.errors
        )
        assert any("Unexpected job(s)" in err and "pytests" in err for err in ev_misspelled.errors)

        # Verify ci.yml ci-gate.needs and changes.outputs stay in lockstep with ci_helpers.
        ci_workflow = yaml.safe_load(
            (ci_helpers.REPO_ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
        )
        ci_gate_needs = ci_workflow["jobs"]["ci-gate"]["needs"]
        assert tuple(ci_gate_needs) == ci_helpers.EXPECTED_JOBS
        changes_outputs = ci_workflow["jobs"]["changes"]["outputs"]
        assert tuple(changes_outputs) == ci_helpers._EXPECTED_SCOPES

    def test_cli_main_subcommands(
        self,
        tmp_path: Path,
        monkeypatch: pytest.MonkeyPatch,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        assert ci_helpers.main(["ruff-spec"]) == 0
        assert capsys.readouterr().out.strip().startswith("ruff==")

        gh_out = tmp_path / "out.txt"
        assert ci_helpers.main(["playwright-version", "--github-output", str(gh_out)]) == 0
        assert gh_out.read_text(encoding="utf-8").startswith("version=")
        capsys.readouterr()

        needs = {
            "changes": {
                "result": "success",
                "outputs": {
                    "ha_meta": "false",
                    "python": "false",
                    "docs_only_py": "false",
                    "frontend": "false",
                    "frontend_browser": "false",
                    "docs": "false",
                },
            },
            "hassfest": {"result": "skipped"},
            "marketplace": {"result": "skipped"},
            "ruff": {"result": "skipped"},
            "frontend-js": {"result": "skipped"},
            "frontend-browser": {"result": "skipped"},
            "pytest": {"result": "skipped"},
        }
        monkeypatch.setenv("NEEDS_JSON", json.dumps(needs))
        monkeypatch.setenv("REPO_PRIVATE", "false")
        assert ci_helpers.main(["verify-gate"]) == 0
        assert "changes: success" in capsys.readouterr().out

        monkeypatch.setenv("REPO_PRIVATE", "not-a-bool")
        assert ci_helpers.main(["verify-gate"]) == 1
        assert "::error::Invalid REPO_PRIVATE" in capsys.readouterr().out


class TestReleaseHelpers:
    """Tests for tools/release_helpers.py."""

    def test_resolve_release_metadata_events_and_validation(self) -> None:
        stable = release_helpers.resolve_release_metadata(event_name="push", ref_name="v6.0.2")
        assert stable.tag_name == "v6.0.2"
        assert stable.zip_name == "meltem-ha-v6.0.2.zip"
        assert stable.prerelease is False
        assert stable.to_outputs() == {
            "tag_name": "v6.0.2",
            "zip_name": "meltem-ha-v6.0.2.zip",
            "prerelease": "false",
        }

        rc = release_helpers.resolve_release_metadata(
            event_name="workflow_dispatch", input_tag="v6.1.0-rc.1"
        )
        assert rc.prerelease is True
        assert rc.zip_name == "meltem-ha-v6.1.0-rc.1.zip"

        rel = release_helpers.resolve_release_metadata(event_name="release", release_tag="v6.0.3")
        assert rel.tag_name == "v6.0.3"

        explicit = release_helpers.resolve_release_metadata(tag="v7.0.0-beta.2")
        assert explicit.prerelease is True

        for valid, is_pre in (
            ("v0.0.0", False),
            ("v6.0.2", False),
            ("v6.1.0-rc.1", True),
            ("v7.0.0-beta.0", True),
            ("v1.0.0-alpha-1.0a", True),
            ("v1.0.0-1-rc", True),
        ):
            meta = release_helpers.resolve_release_metadata(tag=valid)
            assert meta.tag_name == valid
            assert meta.prerelease is is_pre

        for invalid in (
            "",
            "6.0.2",
            "v6.0",
            "v01.2.3",
            "v1.02.3",
            "v1.2.03",
            "v1.2.3.4",
            "v1.2.3.rc1",
            "v1.2.3-01",
            "v1.2.3-",
            "v1.2.3--rc",
            "v1.2.3-rc-",
            "v1.2.3-rc..1",
            "v1.2.3-.rc",
            "v1.2.3-rc.",
            "v6.0.2+meta",
            "v6.0.2/bad",
            "v1.0.0-" + "a" * 130,
        ):
            with pytest.raises(release_helpers.ReleaseError, match="Invalid release tag"):
                release_helpers.resolve_release_metadata(tag=invalid)

    def test_check_manifest_version_validation(self, tmp_path: Path) -> None:
        repo = _make_release_repo(tmp_path, version="6.1.0")
        manifest = repo / release_helpers.MANIFEST_REL_PATH
        hacs = repo / release_helpers.HACS_REL_PATH
        assert release_helpers.check_manifest_version("v6.1.0", manifest_path=manifest) == "6.1.0"

        with pytest.raises(release_helpers.ReleaseError, match="disagree"):
            release_helpers.check_manifest_version("v6.1.1", manifest_path=manifest)

        # hacs.json name mismatch, missing name, and missing file must fail.
        hacs.write_text(json.dumps({"name": "Different Name"}), encoding="utf-8")
        with pytest.raises(release_helpers.ReleaseError, match="hacs.json name"):
            release_helpers.check_manifest_version("v6.1.0", manifest_path=manifest)

        hacs.write_text(json.dumps({}), encoding="utf-8")
        with pytest.raises(release_helpers.ReleaseError, match="hacs.json name"):
            release_helpers.check_manifest_version("v6.1.0", manifest_path=manifest)

        hacs.write_text(json.dumps({"name": "Meltem Modbus"}), encoding="utf-8")
        explicit_bad_hacs = tmp_path / "alt_hacs.json"
        explicit_bad_hacs.write_text(json.dumps({"name": "Wrong"}), encoding="utf-8")
        with pytest.raises(release_helpers.ReleaseError, match="hacs.json name"):
            release_helpers.check_manifest_version(
                "v6.1.0",
                manifest_path=manifest,
                hacs_path=explicit_bad_hacs,
            )

        manifest.write_text(
            json.dumps({"domain": "meltem_ventilation", "version": "6.1.0"}), encoding="utf-8"
        )
        with pytest.raises(
            release_helpers.ReleaseError, match="Missing or invalid manifest.json name"
        ):
            release_helpers.check_manifest_version("v6.1.0", manifest_path=manifest)

        manifest.write_text(
            json.dumps({"domain": "other_domain", "name": "Meltem Modbus", "version": "6.1.0"}),
            encoding="utf-8",
        )
        with pytest.raises(release_helpers.ReleaseError, match="Unexpected manifest.json domain"):
            release_helpers.check_manifest_version("v6.1.0", manifest_path=manifest)

        manifest.write_text(
            json.dumps(
                {"domain": "meltem_ventilation", "name": "Meltem Modbus", "version": "01.2.3"}
            ),
            encoding="utf-8",
        )
        with pytest.raises(
            release_helpers.ReleaseError, match="Missing or invalid manifest.json version"
        ):
            release_helpers.read_manifest_version(manifest)

        manifest.write_text("[]", encoding="utf-8")
        with pytest.raises(release_helpers.ReleaseError, match="non-object JSON"):
            release_helpers.read_manifest_version(manifest)

    def test_classify_ci_runs_and_wait_for_ci(self) -> None:
        # Fork PR run must never satisfy the main push/workflow_dispatch gate.
        fork_only = {
            "workflow_runs": [
                {
                    "event": "pull_request",
                    "head_branch": "main",
                    "status": "completed",
                    "conclusion": "success",
                },
                {
                    "event": "push",
                    "head_branch": "feature",
                    "status": "completed",
                    "conclusion": "success",
                },
            ]
        }
        assert release_helpers.classify_ci_runs(fork_only) == "missing"

        # Pending then success polls once and returns cleanly.
        responses: list[object] = [
            {
                "workflow_runs": [
                    {
                        "event": "push",
                        "head_branch": "main",
                        "status": "in_progress",
                        "conclusion": None,
                    }
                ]
            },
            {
                "workflow_runs": [
                    {
                        "event": "workflow_dispatch",
                        "head_branch": "main",
                        "status": "completed",
                        "conclusion": "success",
                    }
                ]
            },
        ]
        slept: list[float] = []
        release_helpers.wait_for_ci(
            "manndreas/meltem-ha",
            _SAMPLE_SHA,
            max_wait_seconds=60,
            poll_interval_seconds=10,
            api_call=lambda _ep: responses.pop(0),
            sleep=slept.append,
        )
        assert slept == [10]

        # Timeout on permanently pending run raises ReleaseError.
        pending_payload = {
            "workflow_runs": [
                {"event": "push", "head_branch": "main", "status": "queued", "conclusion": None}
            ]
        }
        with pytest.raises(release_helpers.ReleaseError, match="still running"):
            release_helpers.wait_for_ci(
                "manndreas/meltem-ha",
                _SAMPLE_SHA,
                max_wait_seconds=15,
                poll_interval_seconds=10,
                api_call=lambda _ep: pending_payload,
                sleep=lambda _s: None,
            )

        # Failed run raises ReleaseError.
        failed_payload = {
            "workflow_runs": [
                {
                    "event": "push",
                    "head_branch": "main",
                    "status": "completed",
                    "conclusion": "failure",
                }
            ]
        }
        with pytest.raises(release_helpers.ReleaseError, match="without a successful run"):
            release_helpers.wait_for_ci(
                "manndreas/meltem-ha",
                _SAMPLE_SHA,
                api_call=lambda _ep: failed_payload,
            )

        missing_slept: list[float] = []
        with pytest.raises(release_helpers.ReleaseError, match="No push/workflow_dispatch"):
            release_helpers.wait_for_ci(
                "manndreas/meltem-ha",
                _SAMPLE_SHA,
                api_call=lambda _ep: fork_only,
                sleep=missing_slept.append,
            )
        assert missing_slept == [15, 15]

        # Grace window retries when CI run appears shortly after a simultaneous branch+tag push.
        delayed_responses: list[object] = [
            [{"workflow_runs": []}],
            [
                {"workflow_runs": []},
                {
                    "workflow_runs": [
                        {
                            "event": "push",
                            "head_branch": "main",
                            "status": "completed",
                            "conclusion": "success",
                        }
                    ]
                },
            ],
        ]
        grace_slept: list[float] = []
        release_helpers.wait_for_ci(
            "manndreas/meltem-ha",
            _SAMPLE_SHA,
            missing_grace_seconds=30,
            api_call=lambda _ep: delayed_responses.pop(0),
            sleep=grace_slept.append,
        )
        assert grace_slept == [15]

        # Zero grace window fails immediately without sleeping; max_wait clamps grace.
        zero_slept: list[float] = []
        with pytest.raises(release_helpers.ReleaseError, match="No push/workflow_dispatch"):
            release_helpers.wait_for_ci(
                "manndreas/meltem-ha",
                _SAMPLE_SHA,
                missing_grace_seconds=0,
                api_call=lambda _ep: fork_only,
                sleep=zero_slept.append,
            )
        assert zero_slept == []

        clamped_slept: list[float] = []
        with pytest.raises(release_helpers.ReleaseError, match="No push/workflow_dispatch"):
            release_helpers.wait_for_ci(
                "manndreas/meltem-ha",
                _SAMPLE_SHA,
                max_wait_seconds=10,
                missing_grace_seconds=30,
                api_call=lambda _ep: fork_only,
                sleep=clamped_slept.append,
            )
        assert clamped_slept == [10]

        with pytest.raises(release_helpers.ReleaseError, match="--missing-grace-seconds"):
            release_helpers.wait_for_ci(
                "manndreas/meltem-ha",
                _SAMPLE_SHA,
                missing_grace_seconds=-1,
                api_call=lambda _ep: {},
            )

        with pytest.raises(release_helpers.ReleaseError, match="Invalid GitHub repository"):
            release_helpers.wait_for_ci("../bad", _SAMPLE_SHA, api_call=lambda _ep: {})

        with pytest.raises(release_helpers.ReleaseError, match="Unexpected commit SHA"):
            release_helpers.wait_for_ci("manndreas/meltem-ha", "short", api_call=lambda _ep: {})

    def test_gh_api_uses_paginate_slurp_and_flattens_multipage_responses(self) -> None:
        fake_proc = subprocess.CompletedProcess(
            ["gh"],
            0,
            stdout=json.dumps([{"workflow_runs": []}, {"workflow_runs": []}]),
            stderr="",
        )
        with patch("tools.release_helpers.subprocess.run", return_value=fake_proc) as run_mock:
            parsed = release_helpers._gh_api("repos/manndreas/meltem-ha/actions/runs")

        cmd = run_mock.call_args.args[0]
        assert cmd == [
            "gh",
            "api",
            "--method",
            "GET",
            "--paginate",
            "--slurp",
            "repos/manndreas/meltem-ha/actions/runs",
        ]
        assert parsed == [{"workflow_runs": []}, {"workflow_runs": []}]

        # Multi-page slurped workflow_runs flattens across pages.
        multipage_ci = [
            {
                "workflow_runs": [
                    {
                        "event": "push",
                        "head_branch": "main",
                        "status": "completed",
                        "conclusion": "failure",
                    }
                ]
            },
            {
                "workflow_runs": [
                    {
                        "event": "push",
                        "head_branch": "main",
                        "status": "completed",
                        "conclusion": "success",
                    }
                ]
            },
        ]
        assert release_helpers.classify_ci_runs(multipage_ci) == "success"
        assert release_helpers.classify_ci_runs([]) == "missing"

        with pytest.raises(release_helpers.ReleaseError, match="non-object page"):
            release_helpers.classify_ci_runs(["not-a-page"])

        # Multi-page slurped matching-refs and slurped annotated tag objects flatten cleanly.
        tag_sha = "d" * 40

        def _slurped_tag_api(endpoint: str) -> object:
            if "matching-refs" in endpoint:
                return [
                    [
                        {
                            "ref": "refs/tags/v6.0.3-rc.1",
                            "object": {"type": "commit", "sha": _OTHER_SHA},
                        }
                    ],
                    [{"ref": "refs/tags/v6.0.3", "object": {"type": "tag", "sha": tag_sha}}],
                ]
            if endpoint.endswith(f"/git/tags/{tag_sha}"):
                return [{"object": {"type": "commit", "sha": _SAMPLE_SHA}}]
            raise AssertionError(f"Unexpected endpoint: {endpoint}")

        assert (
            release_helpers.verify_tag_commit(
                "manndreas/meltem-ha",
                "v6.0.3",
                _SAMPLE_SHA,
                api_call=_slurped_tag_api,
            )
            is True
        )

        # Empty slurped matching-refs list-of-lists indicates a non-existent tag.
        assert (
            release_helpers.verify_tag_commit(
                "manndreas/meltem-ha",
                "v6.0.3",
                _SAMPLE_SHA,
                api_call=lambda _ep: [[]],
            )
            is False
        )

        # Malformed slurped pages raise ReleaseError.
        with pytest.raises(release_helpers.ReleaseError, match="Malformed paginated"):
            release_helpers.verify_tag_commit(
                "manndreas/meltem-ha",
                "v6.0.3",
                _SAMPLE_SHA,
                api_call=lambda _ep: [[], {"ref": "refs/tags/v6.0.3"}],
            )

        with patch(
            "tools.release_helpers.subprocess.run",
            side_effect=FileNotFoundError("gh"),
        ):
            with pytest.raises(
                release_helpers.ReleaseError, match="Required command not found: gh"
            ):
                release_helpers._gh_api("repos/manndreas/meltem-ha/tags")

        with patch(
            "tools.release_helpers.subprocess.run",
            return_value=subprocess.CompletedProcess(["gh"], 1, "", "HTTP 403\n"),
        ):
            with pytest.raises(release_helpers.ReleaseError, match="HTTP 403"):
                release_helpers._gh_api("repos/manndreas/meltem-ha/tags")

        with patch(
            "tools.release_helpers.subprocess.run",
            return_value=subprocess.CompletedProcess(["gh"], 0, "not-json", ""),
        ):
            with pytest.raises(release_helpers.ReleaseError, match="Invalid JSON"):
                release_helpers._gh_api("repos/manndreas/meltem-ha/tags")

    def test_verify_tag_commit_lightweight_annotated_missing_and_mismatch(self) -> None:
        # Missing tag -> False (will be created).
        assert (
            release_helpers.verify_tag_commit(
                "manndreas/meltem-ha",
                "v6.0.3",
                _SAMPLE_SHA,
                api_call=lambda _ep: [
                    {"ref": "refs/tags/v6.0.30", "object": {"type": "commit", "sha": _OTHER_SHA}}
                ],
            )
            is False
        )

        # Annotated tag unwrapped to matching commit -> True.
        tag_sha = "c" * 40

        def _annotated_api(endpoint: str) -> object:
            if "matching-refs" in endpoint:
                return [{"ref": "refs/tags/v6.0.3", "object": {"type": "tag", "sha": tag_sha}}]
            if endpoint.endswith(f"/git/tags/{tag_sha}"):
                return {"object": {"type": "commit", "sha": _SAMPLE_SHA}}
            raise AssertionError(f"Unexpected endpoint: {endpoint}")

        assert (
            release_helpers.verify_tag_commit(
                "manndreas/meltem-ha", "v6.0.3", _SAMPLE_SHA, api_call=_annotated_api
            )
            is True
        )

        # Tag pointing to another commit raises ReleaseError.
        with pytest.raises(release_helpers.ReleaseError, match="already points to"):
            release_helpers.verify_tag_commit(
                "manndreas/meltem-ha",
                "v6.0.3",
                _SAMPLE_SHA,
                api_call=lambda _ep: [
                    {"ref": "refs/tags/v6.0.3", "object": {"type": "commit", "sha": _OTHER_SHA}}
                ],
            )

        # Non-commit object raises ReleaseError.
        with pytest.raises(release_helpers.ReleaseError, match="non-commit object"):
            release_helpers.verify_tag_commit(
                "manndreas/meltem-ha",
                "v6.0.3",
                _SAMPLE_SHA,
                api_call=lambda _ep: [
                    {"ref": "refs/tags/v6.0.3", "object": {"type": "tree", "sha": _SAMPLE_SHA}}
                ],
            )

    def test_build_archive_deterministic_filters_and_refuses_symlinks(self, tmp_path: Path) -> None:
        repo = _make_release_repo(tmp_path)
        comp = repo / "custom_components" / "meltem_ventilation"
        for cache_dir_name in ("__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache"):
            cache_dir = comp / cache_dir_name
            cache_dir.mkdir()
            (cache_dir / "artifact.bin").write_bytes(b"cache")
        (comp / ".DS_Store").write_bytes(b"junk")
        (comp / "._appledouble").write_bytes(b"junk")
        (comp / "stray.pyc").write_bytes(b"junk")
        (comp / "stray.pyo").write_bytes(b"junk")
        (comp / "native.pyd").write_bytes(b"junk")
        (comp / "bundle.PYZ").write_bytes(b"junk")

        out1 = tmp_path / "dist" / "first.zip"
        out2 = tmp_path / "dist" / "second.zip"
        fake_git = subprocess.CompletedProcess(["git"], 0, "1798371282\n", "")
        with patch("tools.release_helpers.subprocess.run", return_value=fake_git):
            res1 = release_helpers.build_archive(output_path=out1, repo_root=repo)
            res2 = release_helpers.build_archive(output_path=out2, repo_root=repo)

        assert res1.sha256 == res2.sha256
        assert out1.read_bytes() == out2.read_bytes()
        assert res1.date_time == (2026, 12, 27, 11, 34, 42)
        with zipfile.ZipFile(out1, "r") as zf:
            names = zf.namelist()
        assert names == sorted(names)
        assert "custom_components/meltem_ventilation/manifest.json" in names
        assert "blueprints/automation/meltem_ventilation/away_mode.yaml" in names
        assert "CHANGELOG.md" in names
        assert not any(
            any(
                bad in n.lower()
                for bad in (
                    "__pycache__",
                    ".pytest_cache",
                    ".mypy_cache",
                    ".ruff_cache",
                    ".ds_store",
                    ".pyc",
                    ".pyo",
                    ".pyd",
                    ".pyz",
                )
            )
            for n in names
        )

        # Symlink inside custom_components or blueprints is refused.
        if os.name == "posix":
            sym = comp / "bad_link.py"
            sym.symlink_to(repo / "LICENSE")
            with pytest.raises(
                release_helpers.ReleaseError, match="Refusing non-regular file or symlink"
            ):
                release_helpers.build_archive(
                    output_path=tmp_path / "dist" / "fail.zip", repo_root=repo
                )
            sym.unlink()

            bp_sym = repo / "blueprints" / "bad_link.yaml"
            bp_sym.symlink_to(repo / "LICENSE")
            with pytest.raises(
                release_helpers.ReleaseError, match="Refusing non-regular file or symlink"
            ):
                release_helpers.build_archive(
                    output_path=tmp_path / "dist" / "fail_bp_sym.zip", repo_root=repo
                )
            bp_sym.unlink()

        # Empty blueprints directory (no YAML files) fails archive verification.
        bp_file = repo / "blueprints" / "automation" / "meltem_ventilation" / "away_mode.yaml"
        bp_content = bp_file.read_bytes()
        bp_file.unlink()
        with pytest.raises(release_helpers.ReleaseError, match="missing blueprints YAML"):
            release_helpers.build_archive(
                output_path=tmp_path / "dist" / "fail_no_bp_yaml.zip", repo_root=repo
            )
        bp_file.write_bytes(bp_content)

        # Missing required top-level file is refused.
        (repo / "hacs.json").unlink()
        with pytest.raises(
            release_helpers.ReleaseError, match="Missing required release file: hacs.json"
        ):
            release_helpers.build_archive(
                output_path=tmp_path / "dist" / "fail2.zip", repo_root=repo
            )

    def test_build_archive_git_ref_mode_verifies_contents_and_rejects_bad_entries(
        self, tmp_path: Path
    ) -> None:
        base_entries: dict[str, bytes] = {
            "blueprints/automation/meltem_ventilation/away_mode.yaml": b"blueprint:\n  domain: automation\n",
            "custom_components/meltem_ventilation/manifest.json": b'{"domain":"meltem_ventilation"}\n',
            "custom_components/meltem_ventilation/__init__.py": b"",
            "CHANGELOG.md": b"# Changelog\n",
            "LICENSE": b"MIT\n",
            "README.md": b"# Meltem\n",
            "hacs.json": b'{"name":"Meltem Modbus"}\n',
        }
        valid_zip = _make_zip_bytes(base_entries)
        out_path = tmp_path / "dist" / "meltem-ha-v6.0.2.zip"

        with patch(
            "tools.release_helpers.subprocess.run",
            return_value=subprocess.CompletedProcess(["git"], 0, valid_zip, b""),
        ) as run_mock:
            result = release_helpers.build_archive(
                output_path=out_path,
                repo_root=tmp_path,
                git_ref=_SAMPLE_SHA,
            )

        assert run_mock.call_args.args[0] == [
            "git",
            "archive",
            "--format=zip",
            _SAMPLE_SHA,
            "--",
            "blueprints",
            "custom_components",
            "CHANGELOG.md",
            "LICENSE",
            "README.md",
            "hacs.json",
        ]
        assert result.file_count == len(base_entries)
        assert result.date_time == (2026, 12, 27, 11, 34, 42)
        assert out_path.read_bytes() == valid_zip

        # CLI build-archive forwards --git-ref cleanly.
        cli_out = tmp_path / "cli_dist"
        with patch(
            "tools.release_helpers.subprocess.run",
            return_value=subprocess.CompletedProcess(["git"], 0, valid_zip, b""),
        ):
            assert (
                release_helpers.main(
                    [
                        "build-archive",
                        "--zip-name",
                        "meltem-ha-v6.0.2.zip",
                        "--output-dir",
                        str(cli_out),
                        "--repo-root",
                        str(tmp_path),
                        "--git-ref",
                        _SAMPLE_SHA,
                    ]
                )
                == 0
            )
        assert (cli_out / "meltem-ha-v6.0.2.zip").read_bytes() == valid_zip

        # Verification rejects symlinks, forbidden cache/bytecode entries, missing files, and missing blueprints.
        symlink_zip = _make_zip_bytes(
            {**base_entries, "custom_components/meltem_ventilation/link.py": b"LICENSE"},
            modes={"custom_components/meltem_ventilation/link.py": stat.S_IFLNK | 0o777},
        )
        with pytest.raises(release_helpers.ReleaseError, match="Refusing symlink"):
            release_helpers.verify_archive_bytes(symlink_zip)

        for junk_name in (
            "custom_components/meltem_ventilation/__pycache__/x.pyc",
            "custom_components/meltem_ventilation/native.pyd",
            "custom_components/meltem_ventilation/app.pyz",
            "custom_components/meltem_ventilation/.DS_Store",
            "blueprints/._away_mode.yaml",
            "__MACOSX/README.md",
        ):
            junk_zip = _make_zip_bytes({**base_entries, junk_name: b"bad"})
            with pytest.raises(release_helpers.ReleaseError, match="Unexpected cache or junk"):
                release_helpers.verify_archive_bytes(junk_zip)

        missing_bp = {k: v for k, v in base_entries.items() if not k.startswith("blueprints/")}
        with pytest.raises(release_helpers.ReleaseError, match="missing blueprints YAML"):
            release_helpers.verify_archive_bytes(_make_zip_bytes(missing_bp))

        missing_hacs = {k: v for k, v in base_entries.items() if k != "hacs.json"}
        with pytest.raises(release_helpers.ReleaseError, match="missing required files: hacs.json"):
            release_helpers.verify_archive_bytes(_make_zip_bytes(missing_hacs))

        unsafe_zip = _make_zip_bytes({**base_entries, "../escape.txt": b"bad"})
        with pytest.raises(release_helpers.ReleaseError, match="Refusing unsafe path"):
            release_helpers.verify_archive_bytes(unsafe_zip)

        # Invalid git refs and git subprocess failures raise ReleaseError.
        for bad_ref in ("", "  ", "--evil", "main..HEAD", "bad ref"):
            with pytest.raises(release_helpers.ReleaseError, match="Invalid git ref"):
                release_helpers.build_archive(
                    output_path=tmp_path / "bad.zip",
                    repo_root=tmp_path,
                    git_ref=bad_ref,
                )

        with patch(
            "tools.release_helpers.subprocess.run",
            return_value=subprocess.CompletedProcess(["git"], 128, b"", b"fatal: bad object\n"),
        ):
            with pytest.raises(release_helpers.ReleaseError, match="git archive failed"):
                release_helpers.build_archive(
                    output_path=tmp_path / "bad.zip",
                    repo_root=tmp_path,
                    git_ref=_SAMPLE_SHA,
                )

        with patch(
            "tools.release_helpers.subprocess.run",
            return_value=subprocess.CompletedProcess(["git"], 0, b"not-a-zip", b""),
        ):
            with pytest.raises(
                release_helpers.ReleaseError, match="Failed to build release archive"
            ):
                release_helpers.build_archive(
                    output_path=tmp_path / "bad.zip",
                    repo_root=tmp_path,
                    git_ref=_SAMPLE_SHA,
                )

        with patch(
            "tools.release_helpers.subprocess.run",
            side_effect=FileNotFoundError("git"),
        ):
            with pytest.raises(
                release_helpers.ReleaseError, match="Required command not found: git"
            ):
                release_helpers.build_archive(
                    output_path=tmp_path / "bad.zip",
                    repo_root=tmp_path,
                    git_ref=_SAMPLE_SHA,
                )

    def test_extract_release_notes_prefix_safe_and_clears_stale_file(self, tmp_path: Path) -> None:
        changelog = tmp_path / "CHANGELOG.md"
        changelog.write_text(
            "# Changelog\n\n"
            "## [6.0.10] - 2026-12-28\n\n"
            "- Ten release.\n\n"
            "## [6.0.1] - 2026-12-01\n\n"
            "- One release.\n\n"
            "[6.0.10]: https://example.invalid/10\n",
            encoding="utf-8",
        )
        out = tmp_path / "dist" / "release-notes.md"

        body = release_helpers.extract_release_notes(
            "v6.0.1", changelog_path=changelog, output_path=out
        )
        assert body == "- One release."
        assert out.read_text(encoding="utf-8") == "- One release.\n"

        # Missing section removes stale notes file and returns None.
        missing = release_helpers.extract_release_notes(
            "v6.0.99", changelog_path=changelog, output_path=out
        )
        assert missing is None
        assert not out.exists()

    def test_extract_release_notes_fenced_blocks_prerelease_and_eof(self, tmp_path: Path) -> None:
        changelog = tmp_path / "CHANGELOG.md"
        changelog.write_text(
            "# Changelog\n\n"
            "## [7.0.0-rc.1] - 2027-01-01\n\n"
            "- Supports fenced examples:\n\n"
            "```markdown\n"
            "## Not a release heading\n"
            "[fake-ref]: https://example.invalid/inside-fence\n"
            "```\n\n"
            "~~~yaml\n"
            "## YAML comment inside tilde fence\n"
            "~~~\n\n"
            "- Trailing bullet after fences.\n\n"
            "## 6.0.2 - 2026-12-20\n\n"
            "- Unbracketed final heading terminated by EOF.\n",
            encoding="utf-8",
        )
        out = tmp_path / "dist" / "release-notes.md"

        rc_body = release_helpers.extract_release_notes(
            "v7.0.0-rc.1", changelog_path=changelog, output_path=out
        )
        assert rc_body is not None
        assert "## Not a release heading" in rc_body
        assert "[fake-ref]: https://example.invalid/inside-fence" in rc_body
        assert "## YAML comment inside tilde fence" in rc_body
        assert "- Trailing bullet after fences." in rc_body
        assert "Unbracketed final heading" not in rc_body

        eof_body = release_helpers.extract_release_notes(
            "v6.0.2", changelog_path=changelog, output_path=out
        )
        assert eof_body == "- Unbracketed final heading terminated by EOF."

    def test_dry_run_mkdir_error_and_extra_cli_paths(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        repo = _make_release_repo(tmp_path, version="6.2.0")
        blocking_file = tmp_path / "blocked"
        blocking_file.write_text("file", encoding="utf-8")

        with pytest.raises(
            release_helpers.ReleaseError, match="Failed to create dry-run output directory"
        ):
            release_helpers.run_dry_run(output_dir=blocking_file / "nested", repo_root=repo)

        # Cancelled job fails CI gate evaluation.
        cancelled_needs = json.dumps(
            {
                "changes": {"result": "success"},
                "ruff": {"result": "cancelled"},
                "pytest": {"result": "success"},
                "frontend-js": {"result": "success"},
                "frontend-browser": {"result": "success"},
                "hassfest": {"result": "success"},
                "marketplace": {"result": "success"},
            }
        )
        gate_eval = ci_helpers.evaluate_gate(cancelled_needs, repo_private=False)
        assert not gate_eval.ok
        assert any("ruff" in err and "cancelled" in err for err in gate_eval.errors)

        # Deep/cyclic annotated tag chains stop after MAX_TAG_HOPS and fail as non-commit.
        def _fake_api(endpoint: str) -> object:
            if endpoint.endswith("git/matching-refs/tags/v6.2.0"):
                return [
                    {
                        "ref": "refs/tags/v6.2.0",
                        "object": {"type": "tag", "sha": "a" * 40},
                    }
                ]
            if endpoint.endswith(f"git/tags/{'a' * 40}"):
                return {"object": {"type": "tag", "sha": "a" * 40}}
            raise AssertionError(f"Unexpected endpoint: {endpoint}")

        with pytest.raises(release_helpers.ReleaseError, match="non-commit object"):
            release_helpers.verify_tag_commit(
                "owner/repo",
                "v6.2.0",
                "b" * 40,
                api_call=_fake_api,
            )

        # CLI routing for extract-notes, verify-tag-commit, and wait-for-ci.
        notes_out = tmp_path / "cli-notes.md"
        assert (
            release_helpers.main(
                [
                    "extract-notes",
                    "--tag",
                    "v6.2.0",
                    "--changelog",
                    str(repo / release_helpers.CHANGELOG_REL_PATH),
                    "--output",
                    str(notes_out),
                ]
            )
            == 0
        )
        assert notes_out.is_file()

        with patch.object(release_helpers, "verify_tag_commit", return_value=True) as mock_vtc:
            assert (
                release_helpers.main(
                    [
                        "verify-tag-commit",
                        "--repo",
                        "owner/repo",
                        "--tag",
                        "v6.2.0",
                        "--sha",
                        "c" * 40,
                    ]
                )
                == 0
            )
            mock_vtc.assert_called_once()

        with patch.object(release_helpers, "wait_for_ci") as mock_wait:
            assert (
                release_helpers.main(
                    [
                        "wait-for-ci",
                        "--repo",
                        "owner/repo",
                        "--sha",
                        "c" * 40,
                    ]
                )
                == 0
            )
            mock_wait.assert_called_once()
        capsys.readouterr()

    def test_dry_run_and_cli_subcommands(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        repo = _make_release_repo(tmp_path / "working", version="6.2.0")
        keep_dir = tmp_path / "rehearsal"

        # --working-tree packages local files directly without requiring a git repository.
        rc = release_helpers.main(
            [
                "dry-run",
                "--working-tree",
                "--repo-root",
                str(repo),
                "--output-dir",
                str(keep_dir),
            ]
        )
        assert rc == 0
        out = capsys.readouterr().out
        assert "Release dry-run succeeded:" in out
        assert "Source:        working tree" in out
        assert "meltem-ha-v6.2.0.zip" in out
        assert (keep_dir / "meltem-ha-v6.2.0.zip").is_file()
        assert (keep_dir / "release-notes.md").is_file()

        # Default dry-run uses git archive HEAD (omitting untracked files) and warns when dirty.
        git_repo = _make_release_repo(tmp_path / "git_repo", version="6.2.0")
        git_env = {
            **os.environ,
            "GIT_AUTHOR_NAME": "Test",
            "GIT_AUTHOR_EMAIL": "test@example.invalid",
            "GIT_COMMITTER_NAME": "Test",
            "GIT_COMMITTER_EMAIL": "test@example.invalid",
        }
        subprocess.run(["git", "init", "-q"], cwd=git_repo, check=True)
        subprocess.run(["git", "add", "."], cwd=git_repo, check=True)
        subprocess.run(["git", "commit", "-q", "-m", "init"], cwd=git_repo, env=git_env, check=True)
        (git_repo / "custom_components" / "meltem_ventilation" / "untracked.py").write_text(
            "x = 1\n", encoding="utf-8"
        )
        git_out = tmp_path / "git_rehearsal"
        assert (
            release_helpers.main(
                ["dry-run", "--repo-root", str(git_repo), "--output-dir", str(git_out)]
            )
            == 0
        )
        captured = capsys.readouterr()
        assert "Source:        git archive (HEAD)" in captured.out
        assert "Working tree has uncommitted changes" in captured.err
        with zipfile.ZipFile(git_out / "meltem-ha-v6.2.0.zip", "r") as zf:
            assert "custom_components/meltem_ventilation/untracked.py" not in zf.namelist()

        # resolve-tag & check-version CLI round-trip.
        gh_out = tmp_path / "gh_out.txt"
        assert (
            release_helpers.main(
                [
                    "resolve-tag",
                    "--event-name",
                    "workflow_dispatch",
                    "--input-tag",
                    "v6.2.0",
                    "--github-output",
                    str(gh_out),
                ]
            )
            == 0
        )
        assert "tag_name=v6.2.0" in gh_out.read_text(encoding="utf-8")
        assert (
            release_helpers.main(
                [
                    "check-version",
                    "--tag",
                    "v6.2.0",
                    "--manifest",
                    str(repo / release_helpers.MANIFEST_REL_PATH),
                ]
            )
            == 0
        )

        # Invalid archive filename is rejected.
        assert (
            release_helpers.main(
                ["build-archive", "--zip-name", "../escape.zip", "--repo-root", str(repo)]
            )
            == 1
        )
        assert "::error::Invalid archive filename" in capsys.readouterr().out
