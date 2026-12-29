"""Tests for repository hygiene, changed-file routing, and PR shipping tools."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest
import yaml

from tools import check_changed, ship_pr


class TestCheckChangedAndHygiene:
    def test_classify_changes_handles_non_pr_empty_global_and_scoped_paths(self) -> None:
        all_true = {
            "ha_meta": True,
            "python": True,
            "frontend": True,
            "frontend_browser": True,
            "docs": True,
        }
        assert check_changed.classify_changes([], event_name="pull_request") == all_true
        assert check_changed.classify_changes(["README.md"], event_name="push") == all_true
        for global_path in (
            ".github/workflows/ci.yml",
            "pyproject.toml",
            "uv.lock",
            "package.json",
            "package-lock.json",
            "Makefile",
            "tools/check_changed.py",
            "tools/ci_helpers.py",
        ):
            assert check_changed.classify_changes([global_path]) == all_true, global_path

        docs_only = check_changed.classify_changes(["docs/DIAGNOSTICS.md"])
        assert docs_only == {
            "ha_meta": False,
            "python": False,
            "frontend": False,
            "frontend_browser": False,
            "docs": True,
        }
        assert check_changed.classify_changes([".markdownlint-cli2.jsonc"]) == docs_only
        assert check_changed.classify_changes(["./docs/SETUP.md"]) == docs_only

        assert check_changed.classify_changes(["README.md"]) == {
            "ha_meta": True,
            "python": False,
            "frontend": False,
            "frontend_browser": False,
            "docs": True,
        }
        assert check_changed.classify_changes(["CHANGELOG.md"]) == {
            "ha_meta": False,
            "python": True,
            "frontend": False,
            "frontend_browser": False,
            "docs": True,
        }
        assert check_changed.classify_changes(["hacs.json"]) == {
            "ha_meta": True,
            "python": True,
            "frontend": False,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes(
            ["custom_components\\meltem_ventilation\\fan.py"]
        ) == {
            "ha_meta": True,
            "python": True,
            "frontend": False,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes([".github/workflows/release.yml"]) == {
            "ha_meta": False,
            "python": True,
            "frontend": False,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes(
            ["blueprints/automation/meltem_ventilation/away_mode.yaml"]
        ) == {
            "ha_meta": True,
            "python": True,
            "frontend": False,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes(
            ["blueprints\\automation\\meltem_ventilation\\window_open_pause.yaml"]
        ) == {
            "ha_meta": True,
            "python": True,
            "frontend": False,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes(["tools/generate_ws_types.py"]) == {
            "ha_meta": False,
            "python": True,
            "frontend": True,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes(["tools/sync_translations.py"]) == {
            "ha_meta": False,
            "python": True,
            "frontend": True,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes(["biome.json"]) == {
            "ha_meta": False,
            "python": False,
            "frontend": True,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes(["vitest.config.ts"]) == {
            "ha_meta": False,
            "python": False,
            "frontend": True,
            "frontend_browser": False,
            "docs": False,
        }
        assert check_changed.classify_changes(["scripts/helper.mjs"]) == {
            "ha_meta": False,
            "python": False,
            "frontend": True,
            "frontend_browser": False,
            "docs": False,
        }

        assert check_changed.select_targets(
            ["docs/DIAGNOSTICS.md"], include_browser=True, quiet=True
        ) == ["hygiene", "docs-lint"]
        assert check_changed.select_targets(["LICENSE"], include_browser=True, quiet=True) == [
            "hygiene"
        ]
        assert check_changed.select_targets(["Makefile"], include_browser=False, quiet=True) == [
            "check-ai"
        ]
        assert check_changed.select_targets(["Makefile"], include_browser=False, quiet=False) == [
            "check"
        ]
        assert check_changed.select_targets(["Makefile"], include_browser=True, quiet=False) == [
            "check-full"
        ]
        assert check_changed.select_targets([], include_browser=True, quiet=True) == []
        assert check_changed.select_targets(
            ["tests/components/meltem_ventilation/test_tools.py"],
            include_browser=True,
            quiet=True,
        ) == ["hygiene", "lint", "mypy", "test"]
        assert check_changed.select_targets(
            ["frontend/src/cards/room/room-card.ts"], include_browser=False, quiet=True
        ) == ["hygiene", "i18n-check", "js-check"]
        assert check_changed.select_targets(
            ["frontend/src/cards/room/room-card.ts"], include_browser=True, quiet=True
        ) == ["hygiene", "i18n-check", "js-check", "test-browser"]
        assert check_changed.select_targets(
            ["custom_components/meltem_ventilation/locale/de.json", "docs/DASHBOARD.md"],
            include_browser=True,
            quiet=True,
        ) == [
            "hygiene",
            "lint",
            "mypy",
            "i18n-check",
            "js-check",
            "docs-lint",
            "test",
            "test-browser",
        ]

        unit_test_scope = check_changed.classify_changes(["frontend/tests/unit/room.test.ts"])
        assert unit_test_scope["frontend"] is True
        assert unit_test_scope["frontend_browser"] is False

        helper_scope = check_changed.classify_changes(["frontend/tests/helpers/hass.ts"])
        assert helper_scope["frontend"] is True
        assert helper_scope["frontend_browser"] is True

        browser_cfg_scope = check_changed.classify_changes(["vitest.browser.config.ts"])
        assert browser_cfg_scope["frontend"] is True
        assert browser_cfg_scope["frontend_browser"] is True

        tsconfig_scope = check_changed.classify_changes(["tsconfig.json"])
        assert tsconfig_scope["frontend"] is True
        assert tsconfig_scope["frontend_browser"] is True

        schema_scope = check_changed.classify_changes(
            ["custom_components/meltem_ventilation/frontend/schemas.py"]
        )
        assert schema_scope == {
            "ha_meta": True,
            "python": True,
            "frontend": True,
            "frontend_browser": True,
            "docs": False,
        }

    def test_stale_screenshot_files_respects_screenshot_updates(self) -> None:
        ui_file = "frontend/src/cards/room/room-card.ts"
        widget_file = "custom_components/meltem_ventilation/frontend/widgets_overview.py"
        multi_word_widget = "custom_components/meltem_ventilation/frontend/widgets_air_quality.py"
        assert check_changed.stale_screenshot_files([ui_file, "README.md"]) == [ui_file]
        assert check_changed.stale_screenshot_files([widget_file, multi_word_widget]) == [
            widget_file,
            multi_word_widget,
        ]
        assert check_changed.stale_screenshot_files(["./frontend\\src\\index.ts"]) == [
            "frontend/src/index.ts"
        ]
        assert (
            check_changed.stale_screenshot_files(
                [ui_file, widget_file, "docs/images/screenshots/dashboard-room-light.webp"]
            )
            == []
        )

    def test_collect_changed_and_pr_files_handle_renames_nul_paths_and_errors(
        self, tmp_path: Path
    ) -> None:
        seen_cmds: list[list[str]] = []

        def fake_run(cmd: list[str], **_kwargs: object) -> subprocess.CompletedProcess[str]:
            seen_cmds.append(cmd)
            if cmd[:2] == ["git", "merge-base"]:
                return subprocess.CompletedProcess(cmd, 0, stdout="deadbeef\n", stderr="")
            if (
                cmd[:5] == ["git", "diff", "--name-only", "--no-renames", "-z"]
                and cmd[5] == "deadbeef"
            ):
                # Rename across scopes emits both old and new paths unquoted under --no-renames -z.
                return subprocess.CompletedProcess(
                    cmd,
                    0,
                    stdout="custom_components/meltem_ventilation/old.py\x00docs/moved.txt\x00",
                    stderr="",
                )
            if cmd[:5] == ["git", "diff", "--name-only", "--no-renames", "-z"] and cmd[5] == "HEAD":
                return subprocess.CompletedProcess(
                    cmd, 0, stdout="docs/büro guide.md\x00docs/moved.txt\x00", stderr=""
                )
            if (
                cmd[:5] == ["git", "diff", "--name-only", "--no-renames", "-z"]
                and cmd[5] == "--cached"
            ):
                return subprocess.CompletedProcess(
                    cmd, 0, stdout="tools/staged_only.py\x00", stderr=""
                )
            if cmd[:4] == ["git", "ls-files", "-z", "--others"]:
                return subprocess.CompletedProcess(
                    cmd, 0, stdout="frontend/src/new card.ts\x00", stderr=""
                )
            raise AssertionError(f"Unexpected command: {cmd}")

        with patch.object(subprocess, "run", side_effect=fake_run):
            changed = check_changed.collect_changed_files("main", repo_root=tmp_path)

        assert changed == [
            "custom_components/meltem_ventilation/old.py",
            "docs/büro guide.md",
            "docs/moved.txt",
            "frontend/src/new card.ts",
            "tools/staged_only.py",
        ]
        assert seen_cmds == [
            ["git", "merge-base", "HEAD", "main"],
            ["git", "diff", "--name-only", "--no-renames", "-z", "deadbeef", "HEAD", "--"],
            ["git", "diff", "--name-only", "--no-renames", "-z", "HEAD", "--"],
            ["git", "diff", "--name-only", "--no-renames", "-z", "--cached", "HEAD", "--"],
            ["git", "ls-files", "-z", "--others", "--exclude-standard"],
        ]

        assert check_changed.collect_pr_files("", "bbb") == []
        assert check_changed.collect_pr_files("aaa", "   ") == []
        pr_proc = subprocess.CompletedProcess(
            ["git", "diff"], 0, stdout="b.py\x00docs/büro.md\x00b.py\x00", stderr=""
        )
        with patch.object(subprocess, "run", return_value=pr_proc) as run_mock:
            assert check_changed.collect_pr_files("aaa", "bbb", repo_root=tmp_path) == [
                "b.py",
                "docs/büro.md",
            ]
        assert run_mock.call_args.args[0] == [
            "git",
            "diff",
            "--name-only",
            "--no-renames",
            "-z",
            "aaa...bbb",
            "--",
        ]

        for bad_ref in ("", "   ", "--all", "main --stat", "bad\nref"):
            with pytest.raises(ValueError):
                check_changed.collect_changed_files(bad_ref, repo_root=tmp_path)
        with pytest.raises(ValueError, match="base SHA"):
            check_changed.collect_pr_files("--evil", "bbb", repo_root=tmp_path)
        with pytest.raises(ValueError, match="head SHA"):
            check_changed.collect_pr_files("aaa", "-evil", repo_root=tmp_path)

        failed_mb = subprocess.CompletedProcess(
            ["git", "merge-base"], 128, stdout="", stderr="fatal: Not a valid object name nope\n"
        )
        with (
            patch.object(subprocess, "run", return_value=failed_mb),
            pytest.raises(
                check_changed.GitCommandError, match="Not a valid object name nope"
            ) as err,
        ):
            check_changed.collect_changed_files("nope", repo_root=tmp_path)
        assert err.value.returncode == 1

        empty_mb = subprocess.CompletedProcess(["git", "merge-base"], 0, stdout="\n", stderr="")
        with (
            patch.object(subprocess, "run", return_value=empty_mb),
            pytest.raises(check_changed.GitCommandError, match="returned empty output"),
        ):
            check_changed.collect_changed_files("main", repo_root=tmp_path)

        with (
            patch.object(subprocess, "run", side_effect=FileNotFoundError("git")),
            pytest.raises(check_changed.GitCommandError, match="not found: git") as missing_err,
        ):
            check_changed.collect_changed_files("main", repo_root=tmp_path)
        assert missing_err.value.returncode == 127

        with (
            patch.object(subprocess, "run", side_effect=OSError("io error")),
            pytest.raises(check_changed.GitCommandError, match="Failed to execute git: io error"),
        ):
            check_changed.collect_pr_files("aaa", "bbb", repo_root=tmp_path)

    def test_cli_github_outputs_and_screenshot_staleness(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        gh_out = tmp_path / "github_output.txt"
        gh_summary = tmp_path / "github_summary.md"
        monkeypatch.setenv("GITHUB_OUTPUT", str(gh_out))
        monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(gh_summary))

        with patch.object(
            check_changed,
            "collect_pr_files",
            return_value=["frontend/src/cards/room/room-card.ts"],
        ):
            assert (
                check_changed.main(
                    [
                        "--github-outputs",
                        "--event-name",
                        "pull_request",
                        "--base-sha",
                        "aaa",
                        "--head-sha",
                        "bbb",
                    ]
                )
                == 0
            )
            assert (
                check_changed.main(
                    [
                        "--screenshot-staleness",
                        "--event-name",
                        "pull_request",
                        "--base-sha",
                        "aaa",
                        "--head-sha",
                        "bbb",
                    ]
                )
                == 0
            )

        outputs = dict(line.split("=", 1) for line in gh_out.read_text().splitlines())
        assert outputs == {
            "ha_meta": "false",
            "python": "false",
            "frontend": "true",
            "frontend_browser": "true",
            "docs": "false",
        }
        assert "Screenshots May Be Stale" in gh_summary.read_text()

        # Non-UI PR writes clean screenshot summary; non-PR event emits all-true without git calls.
        gh_summary.write_text("", encoding="utf-8")
        with patch.object(check_changed, "collect_changed_files", return_value=["docs/SETUP.md"]):
            assert (
                check_changed.main(["--screenshot-staleness", "--event-name", "pull_request"]) == 0
            )
        assert "no unreflected UI/locale changes" in gh_summary.read_text()

        gh_out.write_text("", encoding="utf-8")
        with patch.object(subprocess, "run", side_effect=AssertionError("git must not run")):
            assert check_changed.main(["--github-outputs", "--event-name", "push"]) == 0
            assert check_changed.main(["--screenshot-staleness", "--event-name", "push"]) == 0
        push_outputs = dict(line.split("=", 1) for line in gh_out.read_text().splitlines())
        assert all(val == "true" for val in push_outputs.values())

        # Half-specified PR SHAs fail cleanly with usage exit code 2.
        capsys.readouterr()
        assert (
            check_changed.main(
                ["--github-outputs", "--event-name", "pull_request", "--base-sha", "aaa"]
            )
            == 2
        )
        assert "--base-sha and --head-sha" in capsys.readouterr().err

        # Unwritable GITHUB_OUTPUT path returns exit code 1 cleanly.
        monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path))
        assert check_changed.main(["--github-outputs", "--event-name", "push"]) == 1
        assert "ERROR:" in capsys.readouterr().err

        # Unset GITHUB_OUTPUT and GITHUB_STEP_SUMMARY still succeed and print to stdout.
        monkeypatch.delenv("GITHUB_OUTPUT", raising=False)
        monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)
        with patch.object(check_changed, "collect_changed_files", return_value=["docs/SETUP.md"]):
            assert check_changed.main(["--github-outputs", "--event-name", "pull_request"]) == 0
            assert (
                check_changed.main(["--screenshot-staleness", "--event-name", "pull_request"]) == 0
            )
        assert "docs=true" in capsys.readouterr().out

    def test_cli_dry_run_make_execution_and_error_exit_codes(
        self, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        monkeypatch.delenv("QUIET", raising=False)

        with patch.object(check_changed, "check_hygiene", return_value=[]):
            assert check_changed.main(["--hygiene"]) == 0
        with patch.object(check_changed, "check_hygiene", return_value=["bad bit"]):
            assert check_changed.main(["--hygiene"]) == 1
        assert "ERROR: bad bit" in capsys.readouterr().err

        # Mutually exclusive mode flags are rejected by argparse.
        with pytest.raises(SystemExit) as exit_info:
            check_changed.main(["--hygiene", "--github-outputs"])
        assert exit_info.value.code == 2

        # No changed files exits cleanly without invoking make.
        with (
            patch.object(check_changed, "collect_changed_files", return_value=[]),
            patch.object(subprocess, "run", side_effect=AssertionError("make must not run")),
        ):
            assert check_changed.main(["--base", "main"]) == 0
        assert "nothing to check" in capsys.readouterr().out

        # --dry-run prints planned command and files without executing make.
        with (
            patch.object(
                check_changed,
                "collect_changed_files",
                return_value=["frontend/src/cards/room/room-card.ts"],
            ),
            patch.object(subprocess, "run", side_effect=AssertionError("make must not run")),
        ):
            assert check_changed.main(["--dry-run", "--browser", "--quiet"]) == 0
        dry_out = capsys.readouterr().out
        assert "[dry-run]" in dry_out
        assert "QUIET=1 make hygiene i18n-check js-check test-browser" in dry_out
        assert "frontend/src/cards/room/room-card.ts" in dry_out

        # Non-quiet run does not inject QUIET into make's environment.
        with (
            patch.object(check_changed, "collect_changed_files", return_value=["Makefile"]),
            patch.object(
                subprocess, "run", return_value=subprocess.CompletedProcess(["make"], 0)
            ) as non_quiet_mock,
        ):
            assert check_changed.main([]) == 0
        assert non_quiet_mock.call_args.args[0] == ["make", "check"]
        assert "QUIET" not in non_quiet_mock.call_args.kwargs["env"]

        # Quiet run propagates QUIET=1 from environment and returns make's exit code.
        monkeypatch.setenv("QUIET", "1")
        with (
            patch.object(check_changed, "collect_changed_files", return_value=["Makefile"]),
            patch.object(
                subprocess, "run", return_value=subprocess.CompletedProcess(["make"], 2)
            ) as run_mock,
        ):
            assert check_changed.main([]) == 2
        assert run_mock.call_args.args[0] == ["make", "check-ai"]
        assert run_mock.call_args.kwargs["env"]["QUIET"] == "1"

        # Missing make and OSError map to clean exit codes.
        with (
            patch.object(check_changed, "collect_changed_files", return_value=["docs/SETUP.md"]),
            patch.object(subprocess, "run", side_effect=FileNotFoundError("make")),
        ):
            assert check_changed.main([]) == 127
        assert "Required command not found: make" in capsys.readouterr().err

        with (
            patch.object(check_changed, "collect_changed_files", return_value=["docs/SETUP.md"]),
            patch.object(subprocess, "run", side_effect=OSError("exec denied")),
        ):
            assert check_changed.main([]) == 1
        assert "Failed to execute make: exec denied" in capsys.readouterr().err

        # Invalid --base and git subprocess errors exit cleanly with non-zero codes.
        assert check_changed.main(["--base=--evil"]) == 2
        assert "must not start with '-'" in capsys.readouterr().err

        with patch.object(
            check_changed,
            "collect_changed_files",
            side_effect=check_changed.GitCommandError(
                "Required command not found: git", returncode=127
            ),
        ):
            assert check_changed.main([]) == 127
        assert "Required command not found: git" in capsys.readouterr().err

    def test_check_hygiene_reports_missing_codeql_and_bad_executable_bit(
        self, tmp_path: Path
    ) -> None:
        bad_file = tmp_path / "notes für büro.txt"
        bad_file.write_text("plain text\n", encoding="utf-8")
        entries = [
            "100644 deadbeef 0\tREADME.md",
            f"100755 deadbeef 0\t{bad_file.name}",
        ]
        for idx in range(11):
            extra = tmp_path / f"extra_{idx:02d}.txt"
            extra.write_text("plain\n", encoding="utf-8")
            entries.append(f"100755 deadbeef 0\t{extra.name}")

        ls_proc = subprocess.CompletedProcess(
            ["git", "ls-files", "-s", "-z"],
            0,
            stdout="\x00".join(entries) + "\x00",
            stderr="",
        )
        with patch.object(subprocess, "run", return_value=ls_proc) as run_mock:
            errors = check_changed.check_hygiene(tmp_path)
        assert run_mock.call_args.args[0] == ["git", "ls-files", "-s", "-z"]
        assert any("CodeQL" in err for err in errors)
        assert any("notes für büro.txt" in err and "(+2 more)" in err for err in errors)

        # Unreadable executable file reports a readable hygiene error rather than crashing.
        unreadable_ls = subprocess.CompletedProcess(
            ["git", "ls-files", "-s", "-z"],
            0,
            stdout=f"100755 deadbeef 0\t{bad_file.name}\x00",
            stderr="",
        )
        with (
            patch.object(subprocess, "run", return_value=unreadable_ls),
            patch.object(Path, "open", side_effect=OSError("permission denied")),
        ):
            errors = check_changed.check_hygiene(tmp_path)
        assert any("unreadable: permission denied" in err for err in errors)

    def test_check_hygiene_ignores_unstaged_deleted_executable_and_handles_git_error(
        self, tmp_path: Path
    ) -> None:
        wf_dir = tmp_path / ".github" / "workflows"
        wf_dir.mkdir(parents=True)
        (wf_dir / "codeql.yml").write_text(
            "steps:\n  - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7\n",
            encoding="utf-8",
        )
        valid_script = tmp_path / "run.sh"
        valid_script.write_bytes(b"#!/bin/sh\necho ok\n\xff\xfe")

        # Unstaged deleted 100755 path and malformed record must not crash.
        ls_deleted = subprocess.CompletedProcess(
            ["git", "ls-files", "-s", "-z"],
            0,
            stdout=(
                "100755 deadbeef 0\tdeleted_script.sh\x00"
                "100755 cafebabe 0\trun.sh\x00"
                "malformed_without_tab\x00"
            ),
            stderr="",
        )
        with patch.object(subprocess, "run", return_value=ls_deleted):
            assert check_changed.check_hygiene(tmp_path) == []

        # Non-zero git ls-files exit code returns a clean hygiene error with stderr detail.
        ls_failed = subprocess.CompletedProcess(
            ["git", "ls-files", "-s", "-z"],
            128,
            stdout="",
            stderr="fatal: not a git repository\n",
        )
        with patch.object(subprocess, "run", return_value=ls_failed):
            errors = check_changed.check_hygiene(tmp_path)
        assert errors == ["git ls-files -s -z failed (exit code 128): fatal: not a git repository"]

        # Missing git executable returns a clean hygiene error rather than raising.
        with patch.object(subprocess, "run", side_effect=FileNotFoundError("git")):
            errors = check_changed.check_hygiene(tmp_path)
        assert errors == ["Required command not found: git"]

    def test_check_hygiene_flags_unpinned_workflow_actions_and_accepts_sha_pins(
        self, tmp_path: Path
    ) -> None:
        wf_dir = tmp_path / ".github" / "workflows"
        wf_dir.mkdir(parents=True)
        (wf_dir / "codeql.yml").write_text(
            "steps:\n"
            "  - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7\n"
            "  - uses: ./.github/actions/local\n",
            encoding="utf-8",
        )
        empty_ls = subprocess.CompletedProcess(
            ["git", "ls-files", "-s", "-z"], 0, stdout="", stderr=""
        )
        with patch.object(subprocess, "run", return_value=empty_ls):
            assert check_changed.check_hygiene(tmp_path) == []

        (wf_dir / "ci.yml").write_text(
            "steps:\n  - uses: 'actions/checkout@v4'\n",
            encoding="utf-8",
        )
        (wf_dir / "broken.yaml").write_bytes(b"\xff\xfe")
        with patch.object(subprocess, "run", return_value=empty_ls):
            errors = check_changed.check_hygiene(tmp_path)
        assert any("actions/checkout@v4" in err for err in errors)
        assert any("broken.yaml (unreadable:" in err for err in errors)

    def test_release_workflow_enforces_dispatch_ref_guard_and_git_ref_archive(self) -> None:
        release_path = check_changed.REPO_ROOT / ".github" / "workflows" / "release.yml"
        workflow = yaml.safe_load(release_path.read_text(encoding="utf-8"))

        assert workflow["permissions"] == {}
        verify_steps = workflow["jobs"]["verify_ci"]["steps"]
        assert verify_steps[0]["name"] == "Validate workflow_dispatch ref"
        assert "workflow_dispatch" in verify_steps[0]["if"]
        guard_run = verify_steps[0]["run"]
        assert "refs/heads/main" in guard_run
        assert "refs/tags/v*" in guard_run
        assert verify_steps[1]["uses"].startswith("actions/checkout@")

        build_steps = workflow["jobs"]["build"]["steps"]
        archive_step = next(s for s in build_steps if s["name"] == "Build release archive")
        assert "--git-ref" in archive_step["run"]
        assert "RELEASE_SHA" in archive_step["env"]
        assert "needs.verify_ci.outputs.release_sha" in archive_step["env"]["RELEASE_SHA"]


class TestShipPrTool:
    @pytest.mark.parametrize("branch", ["main", "master", "HEAD"])
    def test_refuses_default_or_detached_branch(
        self, branch: str, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with patch.object(ship_pr, "_current_branch", return_value=branch):
            assert ship_pr.main([]) == 2
        err = capsys.readouterr().err
        assert f"Refusing to ship from '{branch}'" in err
        if branch == "HEAD":
            assert "detached HEAD" in err

    def test_refuses_origin_default_branch(self, capsys: pytest.CaptureFixture[str]) -> None:
        with (
            patch.object(ship_pr, "_current_branch", return_value="develop"),
            patch.object(ship_pr, "_origin_default_branch", return_value="develop"),
        ):
            assert ship_pr.main(["--skip-check"]) == 2
        assert "Refusing to ship from 'develop'" in capsys.readouterr().err

    @pytest.mark.parametrize("branch", ["-evil", "--delete"])
    def test_refuses_option_like_branch_names(
        self, branch: str, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with (
            patch.object(ship_pr, "_current_branch", return_value=branch),
            patch.object(ship_pr, "_run") as mock_run,
        ):
            with pytest.raises(ship_pr.ShipPRError, match="option-like branch"):
                ship_pr._require_topic_branch()
            assert ship_pr.main(["--skip-check"]) == 2
            mock_run.assert_not_called()
        assert f"Refusing to ship from option-like branch '{branch}'" in capsys.readouterr().err

    def test_refuses_dirty_tree_without_commit_flag(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=True),
            patch.object(ship_pr, "_run") as mock_run,
        ):
            assert ship_pr.main(["--skip-check"]) == 2
            assert "uncommitted changes" in capsys.readouterr().err
            assert ship_pr.main(["--sync"]) == 2
            assert "uncommitted changes" in capsys.readouterr().err
            assert ship_pr.main(["--dry-run"]) == 2
            captured = capsys.readouterr()
            assert captured.out == ""
            assert "uncommitted changes" in captured.err
            assert ship_pr._commit_if_requested(None, dry_run=True) == 2
            assert "uncommitted changes" in capsys.readouterr().err
            mock_run.assert_not_called()

    def test_refuses_dirty_tree_introduced_by_sync_or_checks(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        cmds: list[list[str]] = []

        def fake_run(
            cmd: list[str], *, env: dict[str, str] | None = None, dry_run: bool = False
        ) -> int:
            cmds.append(cmd)
            return 0

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", side_effect=[False, True]),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main(["--sync"]) == 2
        assert cmds == [["make", "sync"]]
        assert "uncommitted changes" in capsys.readouterr().err

        cmds.clear()
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value="https://example.invalid/pr/1"),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main(["--sync", "--no-auto-merge"]) == 0
        assert cmds == [
            ["make", "sync"],
            ["make", "check-ai"],
            ["git", "push", "-u", "origin", "--", "refs/heads/feat/demo"],
        ]

        cmds.clear()
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", side_effect=[False, True]),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main([]) == 2
        assert cmds == [["make", "check-ai"]]
        assert "uncommitted changes" in capsys.readouterr().err

    def test_validates_cli_flags_and_empty_arguments(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with patch.object(ship_pr, "_current_branch") as mock_branch:
            assert ship_pr.main(["--commit", ""]) == 2
            assert "--commit message must not be empty" in capsys.readouterr().err
            assert ship_pr.main(["--commit", "   "]) == 2
            assert "--commit message must not be empty" in capsys.readouterr().err
            assert ship_pr.main(["--title", ""]) == 2
            assert "--title must not be empty" in capsys.readouterr().err
            assert ship_pr.main(["--title", "   "]) == 2
            assert "--title must not be empty" in capsys.readouterr().err
            mock_branch.assert_not_called()

        with pytest.raises(SystemExit) as exc_info:
            ship_pr.main(["--full", "--skip-check"])
        assert exc_info.value.code == 2

    def test_dry_run_sync_full_commit_and_custom_pr_flags(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=True),
        ):
            rc = ship_pr.main(
                [
                    "--sync",
                    "--full",
                    "--commit",
                    "feat: demo",
                    "--title",
                    "Demo PR",
                    "--body",
                    "Body text",
                    "--no-auto-merge",
                    "--dry-run",
                ]
            )
        assert rc == 0
        out = capsys.readouterr().out
        assert "[dry-run] make sync" in out
        assert "[dry-run] make check-full" in out
        assert "[dry-run] git add -A" in out
        assert "[dry-run] git commit -m 'feat: demo'" in out
        assert "[dry-run] git push -u origin -- refs/heads/feat/demo" in out
        assert "[dry-run] gh pr create --title 'Demo PR' --body 'Body text'" in out
        assert "gh pr merge" not in out

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
        ):
            assert ship_pr.main(["--body", "Only body", "--dry-run"]) == 0
        out = capsys.readouterr().out
        assert "[dry-run] gh pr create --fill --body 'Only body'" in out
        assert "[dry-run] gh pr merge --auto --squash" in out

    def test_reuses_and_updates_existing_open_pr(self, capsys: pytest.CaptureFixture[str]) -> None:
        cmds: list[list[str]] = []

        def fake_run(
            cmd: list[str], *, env: dict[str, str] | None = None, dry_run: bool = False
        ) -> int:
            cmds.append(cmd)
            return 0

        pr_url = "https://example.invalid/pr/1"
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=pr_url),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main([]) == 0
        assert cmds == [
            ["make", "check-ai"],
            ["git", "push", "-u", "origin", "--", "refs/heads/feat/demo"],
            ["gh", "pr", "merge", "--auto", "--squash"],
        ]
        assert f"Using existing open PR: {pr_url}" in capsys.readouterr().out

        cmds.clear()
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=pr_url),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main(["--skip-check", "--body", "Updated body"]) == 0
        assert cmds == [
            ["git", "push", "-u", "origin", "--", "refs/heads/feat/demo"],
            ["gh", "pr", "edit", pr_url, "--body", "Updated body"],
            ["gh", "pr", "merge", "--auto", "--squash"],
        ]

        cmds.clear()
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=pr_url),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main(["--skip-check", "--title", "Only updated title"]) == 0
        assert cmds == [
            ["git", "push", "-u", "origin", "--", "refs/heads/feat/demo"],
            ["gh", "pr", "edit", pr_url, "--title", "Only updated title"],
            ["gh", "pr", "merge", "--auto", "--squash"],
        ]

        cmds.clear()
        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=pr_url),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main(["--skip-check", "--title", "New title", "--body", ""]) == 0
        assert cmds == [
            ["git", "push", "-u", "origin", "--", "refs/heads/feat/demo"],
            ["gh", "pr", "edit", pr_url, "--title", "New title", "--body", ""],
            ["gh", "pr", "merge", "--auto", "--squash"],
        ]

        cmds.clear()

        def fail_edit(
            cmd: list[str], *, env: dict[str, str] | None = None, dry_run: bool = False
        ) -> int:
            cmds.append(cmd)
            return 4 if cmd[:3] == ["gh", "pr", "edit"] else 0

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=pr_url),
            patch.object(ship_pr, "_run", side_effect=fail_edit),
        ):
            assert ship_pr.main(["--skip-check", "--body", "Updated"]) == 4
        assert cmds == [
            ["git", "push", "-u", "origin", "--", "refs/heads/feat/demo"],
            ["gh", "pr", "edit", pr_url, "--body", "Updated"],
        ]

    def test_creates_new_pr_with_fill_title_body_and_skips_clean_commit(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        cmds: list[list[str]] = []

        def fake_run(
            cmd: list[str], *, env: dict[str, str] | None = None, dry_run: bool = False
        ) -> int:
            cmds.append(cmd)
            return 0

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/new"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=None),
            patch.object(ship_pr, "_run", side_effect=fake_run),
        ):
            assert ship_pr.main(["--skip-check", "--commit", "feat: clean"]) == 0
            assert "Working tree is clean; skipping commit." in capsys.readouterr().out
            assert cmds == [
                ["git", "push", "-u", "origin", "--", "refs/heads/feat/new"],
                ["gh", "pr", "create", "--fill"],
                ["gh", "pr", "merge", "--auto", "--squash"],
            ]

            cmds.clear()
            assert ship_pr.main(["--skip-check", "--title", "Only title", "--no-auto-merge"]) == 0
            assert cmds == [
                ["git", "push", "-u", "origin", "--", "refs/heads/feat/new"],
                ["gh", "pr", "create", "--fill", "--title", "Only title"],
            ]

            cmds.clear()
            assert ship_pr.main(["--skip-check", "--body", "Only body", "--no-auto-merge"]) == 0
            assert cmds == [
                ["git", "push", "-u", "origin", "--", "refs/heads/feat/new"],
                ["gh", "pr", "create", "--fill", "--body", "Only body"],
            ]

            cmds.clear()
            assert ship_pr.main(["--skip-check", "--body", "", "--no-auto-merge"]) == 0
            assert cmds == [
                ["git", "push", "-u", "origin", "--", "refs/heads/feat/new"],
                ["gh", "pr", "create", "--fill", "--body", ""],
            ]

            cmds.clear()
            assert (
                ship_pr.main(
                    ["--skip-check", "--title", "Explicit", "--body", "", "--no-auto-merge"]
                )
                == 0
            )
            assert cmds == [
                ["git", "push", "-u", "origin", "--", "refs/heads/feat/new"],
                ["gh", "pr", "create", "--title", "Explicit", "--body", ""],
            ]

    def test_propagates_step_exit_codes_and_make_env(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.delenv("QUIET", raising=False)
        assert ship_pr._build_make_env()["QUIET"] == "1"
        monkeypatch.setenv("QUIET", "")
        assert ship_pr._build_make_env()["QUIET"] == "1"
        monkeypatch.setenv("QUIET", "0")
        assert ship_pr._build_make_env()["QUIET"] == "0"

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=None),
        ):
            with patch.object(ship_pr, "_run", return_value=2):
                assert ship_pr.main(["--sync"]) == 2
                assert ship_pr.main([]) == 2
            with patch.object(ship_pr, "_run", return_value=128):
                assert ship_pr.main(["--skip-check"]) == 128

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=True),
            patch.object(ship_pr, "_run", return_value=128),
        ):
            assert ship_pr.main(["--skip-check", "--commit", "feat: add fails"]) == 128

        with (
            patch.object(ship_pr, "_current_branch", return_value="feat/demo"),
            patch.object(ship_pr, "_origin_default_branch", return_value="main"),
            patch.object(ship_pr, "_working_tree_dirty", return_value=False),
            patch.object(ship_pr, "_existing_pr_url", return_value=None),
            patch.object(ship_pr, "_run", side_effect=[0, 4]),
        ):
            assert ship_pr.main(["--skip-check"]) == 4

    def test_git_and_gh_helpers_parse_branch_status_and_pr_state(self) -> None:
        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, "feat/topic\n", ""),
        ):
            assert ship_pr._current_branch() == "feat/topic"

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, "", ""),
        ):
            assert ship_pr._current_branch() == "HEAD"

        with (
            patch.object(
                ship_pr,
                "_capture",
                return_value=subprocess.CompletedProcess([], 128, "", "not a git repo\n"),
            ),
            pytest.raises(RuntimeError, match="not a git repo"),
        ):
            ship_pr._current_branch()

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, "origin/main\n", ""),
        ):
            assert ship_pr._origin_default_branch() == "main"

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, "origin/release/v2\n", ""),
        ):
            assert ship_pr._origin_default_branch() == "release/v2"

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, "origin/\n", ""),
        ):
            assert ship_pr._origin_default_branch() is None

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, "trunk\n", ""),
        ):
            assert ship_pr._origin_default_branch() == "trunk"

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 1, "", ""),
        ):
            assert ship_pr._origin_default_branch() is None

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, "", ""),
        ):
            assert ship_pr._working_tree_dirty() is False

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 0, " M tools/ship_pr.py\n", ""),
        ):
            assert ship_pr._working_tree_dirty() is True

        with (
            patch.object(
                ship_pr,
                "_capture",
                return_value=subprocess.CompletedProcess([], 128, "", "bad index\n"),
            ),
            pytest.raises(RuntimeError, match="bad index"),
        ):
            ship_pr._working_tree_dirty()

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess(
                [], 0, json.dumps({"state": "OPEN", "url": "https://example.invalid/pr/42"}), ""
            ),
        ):
            assert ship_pr._existing_pr_url() == "https://example.invalid/pr/42"

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess(
                [], 0, json.dumps({"state": "OPEN", "url": ""}), ""
            ),
        ):
            assert ship_pr._existing_pr_url() is None

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess(
                [], 0, json.dumps({"state": "MERGED", "url": "https://example.invalid/pr/42"}), ""
            ),
        ):
            assert ship_pr._existing_pr_url() is None

        with patch.object(
            ship_pr,
            "_capture",
            return_value=subprocess.CompletedProcess([], 1, "", "no pull requests found"),
        ):
            assert ship_pr._existing_pr_url() is None

        with (
            patch.object(
                ship_pr,
                "_capture",
                return_value=subprocess.CompletedProcess([], 0, "not json", ""),
            ),
            pytest.raises(RuntimeError, match="Failed to parse JSON"),
        ):
            ship_pr._existing_pr_url()

        with (
            patch.object(
                ship_pr,
                "_capture",
                return_value=subprocess.CompletedProcess([], 0, "[]", ""),
            ),
            pytest.raises(RuntimeError, match="Unexpected non-object JSON"),
        ):
            ship_pr._existing_pr_url()

    def test_handles_missing_commands_and_runtime_errors_cleanly(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        with patch.object(subprocess, "run", side_effect=FileNotFoundError("gh")):
            assert ship_pr._run(["gh", "pr", "create"]) == 127
        assert "Required command not found: gh" in capsys.readouterr().err

        with patch.object(subprocess, "run", side_effect=OSError("permission denied")):
            assert ship_pr._run(["make", "check-ai"]) == 1
        assert "Failed to execute make: permission denied" in capsys.readouterr().err

        with patch.object(subprocess, "run", side_effect=FileNotFoundError("git")):
            assert ship_pr.main([]) == 127
        assert "Required command not found: git" in capsys.readouterr().err

        with (
            patch.object(subprocess, "run", side_effect=OSError("io error")),
            pytest.raises(RuntimeError, match="Failed to execute git: io error"),
        ):
            ship_pr._capture(["git", "status"])

        with patch.object(ship_pr, "_current_branch", side_effect=RuntimeError("not a git repo")):
            assert ship_pr.main([]) == 1
        assert "ERROR: not a git repo" in capsys.readouterr().err
