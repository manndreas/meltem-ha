"""Unit tests for the pure-stdlib cross-repo drift checker."""

from __future__ import annotations

import ast
import io
import json
import os
import sys
from pathlib import Path

import pytest

from tools import check_cross_repo_drift as drift

_MINIMAL_ENTRIES: tuple[drift.TrackedEntry, ...] = (
    drift.TrackedEntry("tools/sample.py", "tools"),
    drift.TrackedEntry("frontend/src/controllers/sample.ts", "controllers"),
    drift.TrackedEntry("frontend/src/styles/tokens.ts", "tokens"),
)


def _write(root: Path, rel_path: str, content: str | bytes) -> Path:
    path = root / rel_path
    path.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(content, bytes):
        path.write_bytes(content)
    else:
        path.write_text(content, encoding="utf-8")
    return path


def _populate_full_synthetic_repo(
    root: Path,
    *,
    domain: str = "meltem_ventilation",
    repo_slug: str = "meltem-ha",
    css_prefix: str = "mv",
    ts_prefix: str = "MV",
    with_markers: bool = True,
) -> None:
    """Populate all 20 manifest paths in ``root`` with clean synthetic content."""
    for entry in drift.TRACKED_ENTRIES:
        if entry.tier == "tools":
            source = (
                f'"""Module doc for {repo_slug}."""\n'
                f'DOMAIN = "{domain}"\n'
                f"def {css_prefix}_helper(value: str) -> str:\n"
                f'    """Docstring for {domain}."""\n'
                f'    return f"{repo_slug}:{{value}}"\n'
            )
            _write(root, entry.rel_path, source)
        elif entry.tier == "controllers":
            _write(root, entry.rel_path, "export class SampleController {}\n")
        else:
            core = (
                f"export const {ts_prefix}_TOKENS = `\n"
                f"  --{css_prefix}-surface: #fff;\n"
                f"  .{css_prefix}-chip {{ color: var(--{css_prefix}-surface); }}\n"
                "`;\n"
            )
            if with_markers:
                body = (
                    f"// Header specific to {repo_slug}\n"
                    f"{drift.SHARED_M3_CORE_START}\n"
                    f"{core}"
                    f"{drift.SHARED_M3_CORE_END}\n"
                    f"// Domain footer for {domain}\n"
                )
            else:
                body = core
            _write(root, entry.rel_path, body)


class TestPureStdlibAndManifest:
    """Verify manifest completeness and pure-stdlib import boundary."""

    def test_drift_tool_uses_only_python_stdlib(self) -> None:
        source_path = drift.REPO_ROOT / "tools" / "check_cross_repo_drift.py"
        tree = ast.parse(source_path.read_text(encoding="utf-8"), filename=str(source_path))
        roots: set[str] = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                roots.update(alias.name.split(".")[0] for alias in node.names)
            elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
                roots.add(node.module.split(".")[0])
        allowed = sys.stdlib_module_names | {"__future__"}
        assert roots <= allowed, f"Non-stdlib imports found: {sorted(roots - allowed)}"

    def test_manifest_covers_all_three_tiers_without_duplicates(self) -> None:
        rel_paths = [entry.rel_path for entry in drift.TRACKED_ENTRIES]
        assert len(rel_paths) == len(set(rel_paths))
        tiers = {entry.tier for entry in drift.TRACKED_ENTRIES}
        assert tiers == {"tools", "controllers", "tokens"}
        assert sum(entry.tier == "tools" for entry in drift.TRACKED_ENTRIES) == 14
        assert sum(entry.tier == "controllers" for entry in drift.TRACKED_ENTRIES) == 5
        assert sum(entry.tier == "tokens" for entry in drift.TRACKED_ENTRIES) == 1


class TestNormalizationHelpers:
    """Verify prefix normalization and AST symbol extraction helpers."""

    def test_repo_token_normalization_preserves_unrelated_words(self) -> None:
        sample = (
            "meltem_ventilation kraut_control MELTEM_VENTILATION KRAUT_CONTROL "
            "meltem-ha kraut-control --mv-bg --kc-bg mv-chip kc-chip "
            "MV_TOKENS KC_TOKENS mv_id kc_id mv kc MV KC "
            "remove back mock check_changed"
        )
        normalized = drift.normalize_repo_tokens(sample)
        assert "meltem" not in normalized.lower()
        assert "kraut" not in normalized.lower()
        assert "--<PREFIX>-bg --<PREFIX>-bg" in normalized
        assert "<PREFIX>-chip <PREFIX>-chip" in normalized
        assert "<PREFIX_UPPER>_TOKENS <PREFIX_UPPER>_TOKENS" in normalized
        assert "remove back mock check_changed" in normalized

    def test_python_ast_normalization_ignores_docstrings_comments_and_prefixes(self) -> None:
        local_src = (
            '"""Meltem tool docstring."""\n'
            "from meltem_ventilation.const import MV_FLAG\n"
            "\n"
            "class MvRunner(object):\n"
            '    """Meltem runner."""\n'
            "    def sync_step(self, mv_x: int) -> int:\n"
            "        global mv_counter\n"
            "        try:\n"
            "            return mv_x\n"
            "        except ValueError as mv_err:\n"
            "            raise RuntimeError(str(mv_err)) from mv_err\n"
            "\n"
            "    async def run(self, mv_arg: str, /, *rest: str, flag: bool = False, **kw: str) -> str:\n"
            '        """Run meltem-ha task."""\n'
            "        # Meltem comment\n"
            '        return f"meltem_ventilation:{mv_arg}"\n'
            "\n"
            "async def top_async(x: int) -> int:\n"
            "    return x\n"
            "\n"
            "def only_doc() -> None:\n"
            '    """Meltem only doc."""\n'
        )
        peer_src = (
            '"""KrautControl tool docstring (different text)."""\r\n'
            "from kraut_control.const import KC_FLAG\r\n"
            "\r\n"
            "class MvRunner(object):\r\n"
            '    """Kraut runner."""\r\n'
            "    def sync_step(self, kc_x: int) -> int:\r\n"
            "        global kc_counter\r\n"
            "        try:\r\n"
            "            return kc_x\r\n"
            "        except ValueError as kc_err:\r\n"
            "            raise RuntimeError(str(kc_err)) from kc_err\r\n"
            "\r\n"
            "    async def run(self, kc_arg: str, /, *rest: str, flag: bool = False, **kw: str) -> str:\r\n"
            '        """Run kraut-control task."""\r\n'
            '        return f"kraut_control:{kc_arg}"\r\n'
            "\r\n"
            "async def top_async(x: int) -> int:\r\n"
            "    return x\r\n"
            "\r\n"
            "def only_doc() -> None:\r\n"
            '    """Kraut only doc."""\r\n'
        )
        local_sha, local_syms = drift.normalize_python_source(local_src)
        peer_sha, peer_syms = drift.normalize_python_source(peer_src)
        assert local_sha == peer_sha
        assert local_syms == peer_syms
        assert local_syms["class MvRunner"] == ("object",)
        assert local_syms["def MvRunner.sync_step"] == ("self", "<PREFIX>_x")
        assert local_syms["async def top_async"] == ("x",)
        assert local_syms["async def MvRunner.run"] == (
            "self",
            "<PREFIX>_arg",
            "/",
            "*rest",
            "flag",
            "**kw",
        )

    def test_extract_tokens_core_handles_valid_missing_and_malformed_markers(self) -> None:
        region, has_markers, err = drift.extract_tokens_core("body only\n")
        assert (region, has_markers, err) == ("body only\n", False, None)

        marked = (
            f"before\n{drift.SHARED_M3_CORE_START}\n--mv-a: 1;\n{drift.SHARED_M3_CORE_END}\nafter\n"
        )
        region, has_markers, err = drift.extract_tokens_core(marked)
        assert (region, has_markers, err) == ("--mv-a: 1;", True, None)

        _, _, err_unclosed = drift.extract_tokens_core(f"{drift.SHARED_M3_CORE_START}\nx\n")
        assert err_unclosed is not None and "Unclosed" in err_unclosed

        _, _, err_lone_end = drift.extract_tokens_core(f"x\n{drift.SHARED_M3_CORE_END}\n")
        assert err_lone_end is not None and "Unexpected" in err_lone_end

        _, _, err_order = drift.extract_tokens_core(
            f"{drift.SHARED_M3_CORE_END}\n{drift.SHARED_M3_CORE_START}\n"
        )
        assert err_order is not None and "before" in err_order

        _, _, err_dup_start = drift.extract_tokens_core(
            f"{drift.SHARED_M3_CORE_START}\n{drift.SHARED_M3_CORE_START}\n{drift.SHARED_M3_CORE_END}\n"
        )
        assert err_dup_start is not None and "Duplicate" in err_dup_start

        _, _, err_dup_end = drift.extract_tokens_core(
            f"{drift.SHARED_M3_CORE_START}\n{drift.SHARED_M3_CORE_END}\n{drift.SHARED_M3_CORE_END}\n"
        )
        assert err_dup_end is not None and "Duplicate" in err_dup_end


class TestComparisonTiers:
    """Verify all three alignment tiers on synthetic repository pairs."""

    def test_tier1_tools_identical_normalized_drifted_and_missing(self, tmp_path: Path) -> None:
        local = tmp_path / "local"
        peer = tmp_path / "peer"
        entries = (
            drift.TrackedEntry("tools/same.py", "tools"),
            drift.TrackedEntry("tools/norm.py", "tools"),
            drift.TrackedEntry("tools/drift_ast.py", "tools"),
            drift.TrackedEntry("tools/drift_body.py", "tools"),
            drift.TrackedEntry("tools/bad_syntax.py", "tools"),
            drift.TrackedEntry("tools/missing_peer.py", "tools"),
            drift.TrackedEntry("tools/missing_local.py", "tools"),
            drift.TrackedEntry("tools/missing_both.py", "tools"),
        )

        _write(local, "tools/same.py", "def f(x: int) -> int:\n    return x + 1\n")
        _write(peer, "tools/same.py", "def f(x: int) -> int:\n    return x + 1\n")

        _write(
            local,
            "tools/norm.py",
            '"""Meltem doc."""\ndef mv_run(a: int) -> str:\n    return "meltem-ha"\n',
        )
        _write(
            peer,
            "tools/norm.py",
            '"""Kraut doc."""\ndef kc_run(a: int) -> str:\n    # Extra comment\n    return "kraut-control"\n',
        )

        _write(
            local,
            "tools/drift_ast.py",
            "def shared(a: int) -> int:\n    return a\n\ndef local_only() -> None:\n    pass\n",
        )
        _write(
            peer,
            "tools/drift_ast.py",
            "def shared(a: int, *, extra: bool = False) -> int:\n    return a\n\ndef peer_only() -> None:\n    pass\n",
        )

        _write(local, "tools/drift_body.py", "def f(x: int) -> int:\n    return x + 1\n")
        _write(peer, "tools/drift_body.py", "def f(x: int) -> int:\n    return x + 2\n")

        _write(local, "tools/bad_syntax.py", "def ok() -> None:\n    pass\n")
        _write(peer, "tools/bad_syntax.py", "def broken(:\n")

        _write(local, "tools/missing_peer.py", "X = 1\n")
        _write(peer, "tools/missing_local.py", "X = 1\n")

        report = drift.compare_repositories(local, peer, entries=entries)
        by_path = {item.rel_path: item for item in report.items}

        assert by_path["tools/same.py"].status == "identical"
        assert by_path["tools/norm.py"].status == "normalized-match"

        ast_item = by_path["tools/drift_ast.py"]
        assert ast_item.status == "drifted"
        assert ast_item.ast_diff is not None
        assert ast_item.ast_diff.only_in_local == ("def local_only",)
        assert ast_item.ast_diff.only_in_peer == ("def peer_only",)
        assert ast_item.ast_diff.changed_signatures == ("def shared",)
        assert "1 signature change" in ast_item.summary

        body_item = by_path["tools/drift_body.py"]
        assert body_item.status == "drifted"
        assert "AST symbol signatures match" in body_item.summary

        assert by_path["tools/bad_syntax.py"].status == "drifted"
        assert "parse error" in by_path["tools/bad_syntax.py"].summary

        assert by_path["tools/missing_peer.py"].status == "missing"
        assert "peer" in by_path["tools/missing_peer.py"].summary
        assert by_path["tools/missing_local.py"].status == "missing"
        assert "local" in by_path["tools/missing_local.py"].summary
        assert by_path["tools/missing_both.py"].status == "missing"
        assert "both" in by_path["tools/missing_both.py"].summary

    def test_tier2_controllers_raw_bytes_comparison(self, tmp_path: Path) -> None:
        local = tmp_path / "local"
        peer = tmp_path / "peer"
        entries = (
            drift.TrackedEntry("frontend/src/controllers/same.ts", "controllers"),
            drift.TrackedEntry("frontend/src/controllers/diff.ts", "controllers"),
            drift.TrackedEntry("frontend/src/controllers/binary.ts", "controllers"),
            drift.TrackedEntry("frontend/src/controllers/absent.ts", "controllers"),
        )
        _write(local, "frontend/src/controllers/same.ts", "export const A = 1;\n")
        _write(peer, "frontend/src/controllers/same.ts", "export const A = 1;\n")

        _write(local, "frontend/src/controllers/diff.ts", "export const A = 1;\n")
        _write(peer, "frontend/src/controllers/diff.ts", "// note\nexport const A = 1;\n")

        _write(local, "frontend/src/controllers/binary.ts", b"\xff\xfe\x00")
        _write(peer, "frontend/src/controllers/binary.ts", b"\xff\xfe\x01")

        _write(local, "frontend/src/controllers/absent.ts", "export {};\n")

        report = drift.compare_repositories(local, peer, entries=entries)
        by_path = {item.rel_path: item for item in report.items}

        assert by_path["frontend/src/controllers/same.ts"].status == "identical"
        assert by_path["frontend/src/controllers/diff.ts"].status == "drifted"
        assert by_path["frontend/src/controllers/diff.ts"].line_diff == drift.LineDiffCounts(1, 0)
        assert by_path["frontend/src/controllers/binary.ts"].status == "drifted"
        assert by_path["frontend/src/controllers/binary.ts"].summary == "binary mismatch"
        assert by_path["frontend/src/controllers/absent.ts"].status == "missing"

    def test_tier3_tokens_marker_region_and_whole_file_fallback(self, tmp_path: Path) -> None:
        local = tmp_path / "local"
        peer = tmp_path / "peer"
        entry = (drift.TrackedEntry("frontend/src/styles/tokens.ts", "tokens"),)

        # 1. Both repos have markers -> prefix-normalized match despite different domain palettes.
        _write(
            local,
            "frontend/src/styles/tokens.ts",
            (
                "// meltem header\n"
                f"{drift.SHARED_M3_CORE_START}\n"
                "export const MV_TOKENS = `--mv-bg: #fff; .mv-pill { padding: 4px; }`;\n"
                f"{drift.SHARED_M3_CORE_END}\n"
                "--mv-supply: blue;\n"
            ),
        )
        _write(
            peer,
            "frontend/src/styles/tokens.ts",
            (
                "// kraut header\n"
                f"{drift.SHARED_M3_CORE_START}\n"
                "export const KC_TOKENS = `--kc-bg: #fff; .kc-pill { padding: 4px; }`;\n"
                f"{drift.SHARED_M3_CORE_END}\n"
                "--kc-vpd: green;\n"
            ),
        )
        res = drift.compare_repositories(local, peer, entries=entry).items[0]
        assert res.status == "normalized-match"
        assert res.comparison_mode == "marker-region"

        # 2. Identical marked region -> identical.
        _write(
            peer,
            "frontend/src/styles/tokens.ts",
            (
                "// different header\n"
                f"{drift.SHARED_M3_CORE_START}\n"
                "export const MV_TOKENS = `--mv-bg: #fff; .mv-pill { padding: 4px; }`;\n"
                f"{drift.SHARED_M3_CORE_END}\n"
                "// different footer\n"
            ),
        )
        res = drift.compare_repositories(local, peer, entries=entry).items[0]
        assert res.status == "identical"
        assert res.comparison_mode == "marker-region"

        # 3. Markers present in only one repo -> clean whole-file fallback.
        _write(
            local,
            "frontend/src/styles/tokens.ts",
            "export const MV_TOKENS = `--mv-bg: #fff;`;\n",
        )
        _write(
            peer,
            "frontend/src/styles/tokens.ts",
            "export const KC_TOKENS = `--kc-bg: #fff;`;\n",
        )
        res = drift.compare_repositories(local, peer, entries=entry).items[0]
        assert res.status == "normalized-match"
        assert res.comparison_mode == "whole-file-fallback"

        # 4. Whole-file drift when one repo has markers and extra domain tokens.
        _write(
            local,
            "frontend/src/styles/tokens.ts",
            f"{drift.SHARED_M3_CORE_START}\n--mv-bg: #fff;\n{drift.SHARED_M3_CORE_END}\n",
        )
        _write(peer, "frontend/src/styles/tokens.ts", "--kc-bg: #000;\n")
        res = drift.compare_repositories(local, peer, entries=entry).items[0]
        assert res.status == "drifted"
        assert res.comparison_mode == "whole-file-fallback"
        assert res.line_diff is not None and res.line_diff.added > 0

        # 5. Malformed marker in peer -> marker-error drift.
        _write(
            peer, "frontend/src/styles/tokens.ts", f"{drift.SHARED_M3_CORE_START}\n--kc-bg: #000;\n"
        )
        res = drift.compare_repositories(local, peer, entries=entry).items[0]
        assert res.status == "drifted"
        assert res.comparison_mode == "marker-error"

        # 6. Invalid UTF-8 -> tokens-error drift.
        _write(peer, "frontend/src/styles/tokens.ts", b"\xff\xfe")
        res = drift.compare_repositories(local, peer, entries=entry).items[0]
        assert res.status == "drifted"
        assert res.comparison_mode == "tokens-error"


class TestSelfCheckAndSecurity:
    """Verify --self-check validation, determinism, and symlink guards."""

    def test_real_repo_self_check_passes_deterministically(self) -> None:
        first = drift.run_self_check(drift.REPO_ROOT)
        second = drift.run_self_check(drift.REPO_ROOT)
        assert first.ok is True
        assert len(first.items) == len(drift.TRACKED_ENTRIES)
        assert first.to_dict() == second.to_dict()

    def test_self_check_detects_missing_syntax_utf8_and_marker_errors(self, tmp_path: Path) -> None:
        repo = tmp_path / "repo"
        _write(repo, "tools/sample.py", "def broken(:\n")
        _write(repo, "frontend/src/controllers/sample.ts", b"\xff\xfe")
        _write(repo, "frontend/src/styles/tokens.ts", f"{drift.SHARED_M3_CORE_START}\n--mv-a: 1;\n")
        entries = (
            *_MINIMAL_ENTRIES,
            drift.TrackedEntry("tools/absent.py", "tools"),
        )
        report = drift.run_self_check(repo, entries=entries)
        assert report.ok is False
        by_path = {item.rel_path: item for item in report.items}
        assert by_path["tools/sample.py"].error is not None
        assert "syntax error" in by_path["tools/sample.py"].error.lower()
        assert by_path["frontend/src/controllers/sample.ts"].error is not None
        assert "UTF-8" in by_path["frontend/src/controllers/sample.ts"].error
        assert by_path["frontend/src/styles/tokens.ts"].error is not None
        assert "Unclosed" in by_path["frontend/src/styles/tokens.ts"].error
        assert by_path["tools/absent.py"].error == "File is missing in local repository"

    @pytest.mark.skipif(os.name != "posix", reason="symlink test requires POSIX")
    def test_symlinks_are_rejected_in_self_check_and_comparison(self, tmp_path: Path) -> None:
        outside = tmp_path / "outside.py"
        outside.write_text("X = 1\n", encoding="utf-8")

        local = tmp_path / "local"
        peer = tmp_path / "peer"
        (local / "tools").mkdir(parents=True)
        (local / "tools" / "sample.py").symlink_to(outside)
        _write(peer, "tools/sample.py", "X = 1\n")

        entry = (drift.TrackedEntry("tools/sample.py", "tools"),)
        self_report = drift.run_self_check(local, entries=entry)
        assert self_report.ok is False
        assert self_report.items[0].error is not None
        assert "symlink" in self_report.items[0].error.lower()

        cmp_report = drift.compare_repositories(local, peer, entries=entry)
        assert cmp_report.items[0].status == "missing"
        assert cmp_report.items[0].comparison_mode == "io-error"
        assert "symlink" in cmp_report.items[0].summary.lower()

    def test_invalid_relative_paths_and_non_regular_files_fail_closed(self, tmp_path: Path) -> None:
        entry = (drift.TrackedEntry("../escape.py", "tools"),)
        report = drift.run_self_check(tmp_path, entries=entry)
        assert report.ok is False
        assert report.items[0].error is not None
        assert "Invalid relative path" in report.items[0].error

        # Intermediate segment is a file instead of a directory.
        repo_non_dir = tmp_path / "non_dir"
        repo_non_dir.mkdir()
        (repo_non_dir / "tools").write_text("not a dir", encoding="utf-8")
        non_dir_report = drift.run_self_check(
            repo_non_dir, entries=(drift.TrackedEntry("tools/sample.py", "tools"),)
        )
        assert non_dir_report.ok is False
        assert non_dir_report.items[0].error is not None
        assert "Expected directory" in non_dir_report.items[0].error

        # Leaf path is a directory instead of a regular file.
        repo_dir_leaf = tmp_path / "dir_leaf"
        (repo_dir_leaf / "tools" / "sample.py").mkdir(parents=True)
        dir_leaf_report = drift.run_self_check(
            repo_dir_leaf, entries=(drift.TrackedEntry("tools/sample.py", "tools"),)
        )
        assert dir_leaf_report.ok is False
        assert dir_leaf_report.items[0].error is not None
        assert "not a regular file" in dir_leaf_report.items[0].error


class TestCliExitCodesAndFormatting:
    """Verify CLI flags, exit codes, tier filtering, text output, and JSON output."""

    def test_cli_self_check_text_and_json(self) -> None:
        out = io.StringIO()
        err = io.StringIO()
        rc = drift.main(["--self-check"], stdout=out, stderr=err)
        assert rc == drift.EXIT_OK
        assert err.getvalue() == ""
        assert "Summary: 20 tracked (20 ok, 0 failed)" in out.getvalue()

        out_json = io.StringIO()
        rc_json = drift.main(["--self-check", "--json", "--tier", "controllers"], stdout=out_json)
        assert rc_json == drift.EXIT_OK
        payload = json.loads(out_json.getvalue())
        assert payload["mode"] == "self-check"
        assert payload["tier"] == "controllers"
        assert payload["ok"] is True
        assert payload["counts"] == {"total": 5, "ok": 5, "failed": 0}

    def test_cli_self_check_fails_when_canonical_file_missing(self, tmp_path: Path) -> None:
        out = io.StringIO()
        rc = drift.main(["--repo", str(tmp_path), "--self-check"], stdout=out)
        assert rc == drift.EXIT_DRIFT_OR_ERROR
        assert "[ERROR" in out.getvalue()

    def test_cli_missing_peer_exit_codes_and_skip_flag(self, tmp_path: Path) -> None:
        missing_peer = tmp_path / "does-not-exist"

        out = io.StringIO()
        err = io.StringIO()
        rc = drift.main(
            ["--repo", str(drift.REPO_ROOT), "--peer", str(missing_peer)], stdout=out, stderr=err
        )
        assert rc == drift.EXIT_MISSING_PEER
        assert "Peer checkout not found" in err.getvalue()

        out_skip = io.StringIO()
        err_skip = io.StringIO()
        rc_skip = drift.main(
            [
                "--repo",
                str(drift.REPO_ROOT),
                "--peer",
                str(missing_peer),
                "--skip-missing-peer",
            ],
            stdout=out_skip,
            stderr=err_skip,
        )
        assert rc_skip == drift.EXIT_OK
        assert "Peer checkout not found" in err_skip.getvalue()

        out_json = io.StringIO()
        rc_json = drift.main(
            [
                "--repo",
                str(drift.REPO_ROOT),
                "--peer",
                str(missing_peer),
                "--skip-missing-peer",
                "--json",
            ],
            stdout=out_json,
        )
        assert rc_json == drift.EXIT_OK
        payload = json.loads(out_json.getvalue())
        assert payload["peer_missing"] is True
        assert payload["ok"] is True

    def test_cli_compare_strict_non_strict_json_and_tier_filters(self, tmp_path: Path) -> None:
        local = tmp_path / "meltem-ha"
        peer = tmp_path / "kraut-control"
        _populate_full_synthetic_repo(
            local,
            domain="meltem_ventilation",
            repo_slug="meltem-ha",
            css_prefix="mv",
            ts_prefix="MV",
        )
        _populate_full_synthetic_repo(
            peer,
            domain="kraut_control",
            repo_slug="kraut-control",
            css_prefix="kc",
            ts_prefix="KC",
        )

        # Normalized match across all 20 entries passes even under --strict!
        out_strict = io.StringIO()
        rc_strict = drift.main(
            ["--repo", str(local), "--peer", str(peer), "--strict", "--json"],
            stdout=out_strict,
        )
        assert rc_strict == drift.EXIT_OK
        payload = json.loads(out_strict.getvalue())
        assert payload["ok"] is True
        assert payload["counts"] == {
            "total": 20,
            "identical": 5,
            "normalized_match": 15,
            "drifted": 0,
            "missing": 0,
        }

        # Introduce drift in one controller; non-strict exits 0, strict exits 1.
        _write(peer, "frontend/src/controllers/escape.ts", "export class Changed {}\n")

        out_relaxed = io.StringIO()
        rc_relaxed = drift.main(["--repo", str(local), "--peer", str(peer)], stdout=out_relaxed)
        assert rc_relaxed == drift.EXIT_OK
        assert "[DRIFTED         ] frontend/src/controllers/escape.ts" in out_relaxed.getvalue()

        out_fail = io.StringIO()
        rc_fail = drift.main(
            ["--repo", str(local), "--peer", str(peer), "--strict"], stdout=out_fail
        )
        assert rc_fail == drift.EXIT_DRIFT_OR_ERROR

        # Filtering to --tier tokens stays strict-clean because only a controller drifted.
        out_tokens = io.StringIO()
        rc_tokens = drift.main(
            ["--repo", str(local), "--peer", str(peer), "--tier", "tokens", "--strict", "--json"],
            stdout=out_tokens,
        )
        assert rc_tokens == drift.EXIT_OK
        token_payload = json.loads(out_tokens.getvalue())
        assert token_payload["counts"]["total"] == 1
        assert token_payload["entries"][0]["status"] == "normalized-match"
        assert token_payload["entries"][0]["comparison_mode"] == "marker-region"

        # Text formatting for single-tier self-check and comparison reports omits empty tiers.
        out_self_tier = io.StringIO()
        assert (
            drift.main(
                ["--repo", str(local), "--self-check", "--tier", "tokens"], stdout=out_self_tier
            )
            == drift.EXIT_OK
        )
        assert "markers=yes" in out_self_tier.getvalue()
        assert "Tier 1" not in out_self_tier.getvalue()

        # JSON serialization includes line_diff and ast_diff on drifted tools.
        _write(peer, "tools/ci_helpers.py", "def extra_peer_fn(a: int) -> int:\n    return a\n")
        out_drift_json = io.StringIO()
        rc_drift_json = drift.main(
            ["--repo", str(local), "--peer", str(peer), "--tier", "tools", "--json"],
            stdout=out_drift_json,
        )
        assert rc_drift_json == drift.EXIT_OK
        drift_payload = json.loads(out_drift_json.getvalue())
        ci_entry = next(
            item for item in drift_payload["entries"] if item["rel_path"] == "tools/ci_helpers.py"
        )
        assert ci_entry["status"] == "drifted"
        assert ci_entry["line_diff"]["added"] > 0
        assert "def extra_peer_fn" in ci_entry["ast_diff"]["only_in_peer"]

        out_tier_text = io.StringIO()
        assert (
            drift.main(
                ["--repo", str(local), "--peer", str(peer), "--tier", "tools"],
                stdout=out_tier_text,
            )
            == drift.EXIT_OK
        )
        assert "Tier 2" not in out_tier_text.getvalue()
