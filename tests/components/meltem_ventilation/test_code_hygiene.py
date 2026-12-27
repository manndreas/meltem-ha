"""Repository-wide code hygiene guards for stale internal review and tracking IDs."""

from __future__ import annotations

import re
import sys
from collections.abc import Iterator
from pathlib import Path
from typing import Final

import pytest

REPO_ROOT: Final = Path(__file__).resolve().parents[3]
SELF_PATH: Final = Path(__file__).resolve()

SCAN_ROOTS: Final[tuple[str, ...]] = (
    "custom_components",
    "frontend",
    "tools",
    "tests",
)
EXCLUDED_DIRS: Final[frozenset[Path]] = frozenset(
    {
        REPO_ROOT / "custom_components" / "meltem_ventilation" / "frontend" / "bundle",
        REPO_ROOT / "frontend" / "src" / "generated",
    }
)
SKIP_DIR_NAMES: Final[frozenset[str]] = frozenset(
    {"__pycache__", "node_modules", ".pytest_cache", ".mypy_cache", ".ruff_cache"}
)
SOURCE_EXTENSIONS: Final[frozenset[str]] = frozenset(
    {".py", ".pyi", ".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"}
)

STALE_ID_RULES: Final[tuple[tuple[str, re.Pattern[str]], ...]] = (
    ("card_audit_id", re.compile(r"\b(?:CC|RM|HS|HRV|US|SH|CV|FM|CM)-\d+\b")),
    ("action_plan_id", re.compile(r"\bAP[- \t]?\d+\b")),
    ("review_finding_num", re.compile(r"\b(?:Minor|Nit)[ \t]*#\d+\b", re.IGNORECASE)),
    ("milestone_review_id", re.compile(r"\bM1[0-9]\b(?![.,]-?\d)")),
    ("review_id", re.compile(r"\bR\d{1,2}-\d{2}\b")),
    ("cross_boundary_id", re.compile(r"\bXB-\d+\b")),
    ("tech_debt_id", re.compile(r"\bTD-\d+\b")),
    ("control_gap_id", re.compile(r"\bCG-\d+\b")),
    ("ux_backlog_id", re.compile(r"\bUX-\d+\b")),
    ("roadmap_slice", re.compile(r"\bSlices?[- \t]+\d+(?:\.\d+)?\b")),
    ("roadmap_stage", re.compile(r"\bStages?[- \t]+\d+(?:\.\d+)?\b")),
    ("idea_ref", re.compile(r"\bIdea[ \t]*#\d+\b", re.IGNORECASE)),
    (
        "stale_test_name",
        re.compile(
            r"\bdef[ \t]+test_(?:r|cg|td|ux|xb|ap|idea|slice|stage|phase|step)_?\d+(?=[_(])"
        ),
    ),
    (
        "stale_ts_test_title",
        re.compile(
            r"""\b(?:test|it|describe)(?:\.(?:only|skip|todo|concurrent|sequential|fails))*"""
            r"""[ \t]*\(\s*["'`](?:[HML]\d+(?:/[HML]\d+)*)[ \t]*:"""
        ),
    ),
)


def _build_combined_pattern(
    rules: tuple[tuple[str, re.Pattern[str]], ...],
) -> re.Pattern[str]:
    """Compile a single fast pre-filter regex matching any rule in ``rules``."""
    word_bounded: list[str] = []
    other: list[str] = []
    for rule_name, pattern in rules:
        unsupported = pattern.flags & ~(re.IGNORECASE | re.UNICODE)
        if unsupported:
            raise ValueError(f"Unsupported regex flags for {rule_name}: {unsupported!r}")
        expr = pattern.pattern
        is_ci = bool(pattern.flags & re.IGNORECASE)
        if expr.startswith(r"\b"):
            body = expr[2:]
            word_bounded.append(f"(?i:{body})" if is_ci else f"(?:{body})")
        else:
            other.append(f"(?i:{expr})" if is_ci else f"(?:{expr})")
    parts: list[str] = []
    if word_bounded:
        parts.append(r"\b(?:" + "|".join(word_bounded) + ")")
    parts.extend(other)
    return re.compile("|".join(parts))


_COMBINED_STALE_ID_PATTERN: Final = _build_combined_pattern(STALE_ID_RULES)


def _iter_source_files(
    repo_root: Path = REPO_ROOT,
    *,
    scan_roots: tuple[str, ...] = SCAN_ROOTS,
    excluded_dirs: frozenset[Path] = EXCLUDED_DIRS,
    self_path: Path | None = SELF_PATH,
) -> Iterator[Path]:
    """Yield all non-generated source and test files across the repository."""
    for path in sorted(repo_root.iterdir()):
        if path.suffix not in SOURCE_EXTENSIONS or path.is_symlink() or not path.is_file():
            continue
        if path == self_path:
            continue
        yield path

    for rel_root in scan_roots:
        root = repo_root / rel_root
        assert root.is_dir(), f"Configured scan root does not exist: {rel_root}"
        for dirpath, dirnames, filenames in root.walk(follow_symlinks=False):
            dirnames[:] = sorted(
                name
                for name in dirnames
                if name not in SKIP_DIR_NAMES
                and not (dirpath / name).is_symlink()
                and (dirpath / name) not in excluded_dirs
            )
            for filename in sorted(filenames):
                path = dirpath / filename
                if path.suffix not in SOURCE_EXTENSIONS or path.is_symlink() or not path.is_file():
                    continue
                if path == self_path:
                    continue
                yield path


def _scan_text_for_stale_ids(text: str) -> list[tuple[int, str, str]]:
    """Return ``(line_number, rule_name, stripped_line)`` matches for stale tracking IDs."""
    if not _COMBINED_STALE_ID_PATTERN.search(text):
        return []

    lines = text.split("\n")
    raw_findings: list[tuple[int, int, str, str]] = []
    seen: set[tuple[int, str]] = set()
    for rule_idx, (rule_name, pattern) in enumerate(STALE_ID_RULES):
        for match in pattern.finditer(text):
            line_idx = text.count("\n", 0, match.end() - 1)
            line_no = line_idx + 1
            key = (line_no, rule_name)
            if key in seen:
                continue
            seen.add(key)
            raw_findings.append((line_no, rule_idx, rule_name, lines[line_idx].strip()))

    raw_findings.sort(key=lambda item: (item[0], item[1]))
    return [(line_no, rule_name, snippet) for line_no, _, rule_name, snippet in raw_findings]


def test_no_stale_tracking_ids_in_source_and_tests() -> None:
    """Enforce zero stale review, backlog, or roadmap IDs in source and test files."""
    violations: list[str] = []
    scanned_paths: list[str] = []
    for path in _iter_source_files():
        rel = path.relative_to(REPO_ROOT).as_posix()
        scanned_paths.append(rel)
        text = path.read_text(encoding="utf-8")
        for line_no, rule_name, snippet in _scan_text_for_stale_ids(text):
            violations.append(f"{rel}:{line_no} [{rule_name}] {snippet}")

    assert len(scanned_paths) > 100, "Expected to scan the full Python and TypeScript codebase"
    for rel_root in SCAN_ROOTS:
        prefix = f"{rel_root}/"
        assert any(rel.startswith(prefix) for rel in scanned_paths), (
            f"Expected at least one scanned file under {rel_root!r}"
        )
    assert not violations, (
        "Found stale review/backlog/roadmap IDs in code or tests "
        "(remove tracking tags and keep only 'why' comments):\n" + "\n".join(violations)
    )


def test_iter_source_files_covers_repo_targets_and_prunes_excluded(tmp_path: Path) -> None:
    """Verify repository discovery includes build/config files and skips generated/cache dirs."""
    scanned = list(_iter_source_files())
    rel_paths = {path.relative_to(REPO_ROOT).as_posix() for path in scanned}

    assert "frontend/build.mjs" in rel_paths
    assert "frontend/build.d.mts" in rel_paths
    assert "vitest.config.ts" in rel_paths
    assert "vitest.browser.config.ts" in rel_paths
    assert SELF_PATH not in scanned
    for excluded in EXCLUDED_DIRS:
        assert not any(path.is_relative_to(excluded) for path in scanned)

    fake_repo = tmp_path / "repo"
    (fake_repo / "src" / "generated").mkdir(parents=True)
    (fake_repo / "src" / "__pycache__").mkdir(parents=True)
    (fake_repo / "root.ts").write_text("export {};\n", encoding="utf-8")
    (fake_repo / "notes.md").write_text("# CC-97\n", encoding="utf-8")
    (fake_repo / "src" / "app.py").write_text("x = 1\n", encoding="utf-8")
    (fake_repo / "src" / "generated" / "gen.ts").write_text("// CC-96\n", encoding="utf-8")
    (fake_repo / "src" / "__pycache__" / "cached.py").write_text("# CC-95\n", encoding="utf-8")

    discovered = [
        path.relative_to(fake_repo).as_posix()
        for path in _iter_source_files(
            fake_repo,
            scan_roots=("src",),
            excluded_dirs=frozenset({fake_repo / "src" / "generated"}),
            self_path=None,
        )
    ]
    assert discovered == ["root.ts", "src/app.py"]


@pytest.mark.skipif(
    sys.platform == "win32",
    reason="creating symlinks requires elevated rights on Windows",
)
def test_iter_source_files_skips_symlinks(tmp_path: Path) -> None:
    """Verify file and directory symlinks are not followed outside the repository."""
    outside_file = tmp_path / "outside.py"
    outside_file.write_text("# CC-99\n", encoding="utf-8")
    outside_dir = tmp_path / "outside_dir"
    outside_dir.mkdir()
    (outside_dir / "bad.py").write_text("# CC-98\n", encoding="utf-8")

    fake_repo = tmp_path / "repo"
    (fake_repo / "src").mkdir(parents=True)
    (fake_repo / "src" / "app.py").write_text("x = 1\n", encoding="utf-8")
    (fake_repo / "linked_root.py").symlink_to(outside_file)
    (fake_repo / "src" / "linked_file.py").symlink_to(outside_file)
    (fake_repo / "src" / "linked_dir").symlink_to(outside_dir, target_is_directory=True)

    discovered = [
        path.relative_to(fake_repo).as_posix()
        for path in _iter_source_files(
            fake_repo,
            scan_roots=("src",),
            excluded_dirs=frozenset(),
            self_path=None,
        )
    ]
    assert discovered == ["src/app.py"]


def test_stale_id_scanner_rejects_tracking_tags_and_allows_valid_strings() -> None:
    """Verify every stale-ID rule fires on synthetic tags and permits valid literals."""
    synthetic_bad_cases: list[tuple[str, str]] = [
        ("card_audit_id", "// CC-14: Range group aria-label check"),
        ("card_audit_id", "// RM-14: Slider preview causes 0px vertical CLS"),
        ("card_audit_id", "// HS-8: Cross-vent link meets touch target floor"),
        ("card_audit_id", "// HRV-3 overlays kpi tip in padded corner"),
        ("card_audit_id", "// US-10: Control curve validation"),
        ("card_audit_id", "// SH-5: Expandable gateway health section"),
        ("card_audit_id", "// CV-11: Frost protection warning"),
        ("card_audit_id", "// FM-2: Filter urgency sort order"),
        ("card_audit_id", "// CM-1: Matrix breakpoint columns"),
        ("action_plan_id", "// AP 6 multi-room house compare"),
        ("action_plan_id", "// AP-4: Responsive breakpoint sweep"),
        ("action_plan_id", "// AP7: compact mobile header"),
        ("review_finding_num", "// Minor #11: > 8 rooms assign secondary dash patterns"),
        ("review_finding_num", "// Nit #4: Compact badge padding"),
        ("milestone_review_id", "// M16: Wrapped hero actions stay right-aligned"),
        ("review_id", "# Regression for R12-06 timeout"),
        ("cross_boundary_id", "# XB-03 cross-boundary guard"),
        ("tech_debt_id", "# Guardrail from TD-12 refactor"),
        ("control_gap_id", "# Latch holds until room settles (CG-04)"),
        ("ux_backlog_id", "// UX-05 formatting check"),
        ("roadmap_slice", '"""Tests for Slice 2.1 feature."""'),
        ("roadmap_slice", "# Slice-2 parser cleanup"),
        ("roadmap_slice", "# Covers Slices 1 and 2"),
        ("roadmap_stage", '"""Verify Stage 1 saturation behavior."""'),
        ("roadmap_stage", "# Past Stage-2 transition hold"),
        ("roadmap_stage", "# Stages 1.2 rollout"),
        ("idea_ref", '"""Idea #29 harvest assistant."""'),
        ("stale_test_name", "def test_cg01_foo() -> None:"),
        ("stale_test_name", "async def test_r10_bar() -> None:"),
        ("stale_test_name", "def test_idea25_baz() -> None:"),
        ("stale_test_name", "async def test_phase7_security() -> None:"),
        ("stale_test_name", "def test_step1_alerts() -> None:"),
        ("stale_test_name", "def test_stage_1_warmup() -> None:"),
        ("stale_test_name", "def test_slice2_hydration() -> None:"),
        ("stale_test_name", "def test_ap4_layout() -> None:"),
        ("stale_test_name", "def test_cg01() -> None:"),
        ("stale_ts_test_title", 'test("H1: inline edit preserves seconds", () => {});'),
        ("stale_ts_test_title", 'test("H1/M9/M11: inline edit preserves seconds", () => {});'),
        ("stale_ts_test_title", 'it("M12: resets busy flags on switch", () => {});'),
        ("stale_ts_test_title", 'it.skip("L3: skipped regression title", () => {});'),
        ("stale_ts_test_title", 'describe.only("H2/M4: audit suite", () => {});'),
    ]
    for expected_rule, sample in synthetic_bad_cases:
        matches = _scan_text_for_stale_ids(sample)
        matched_rules = {rule_name for _, rule_name, _ in matches}
        assert expected_rule in matched_rules, (
            f"Rule {expected_rule!r} failed to match {sample!r} (got {matches})"
        )

    assert {rule for rule, _ in synthetic_bad_cases} == {rule for rule, _ in STALE_ID_RULES}

    # Verify multiline TypeScript test title detection, line ordering, and per-line deduplication.
    multiline_sample = (
        'describe("suite", () => {\n'
        "  it(\n"
        '    "H1/M4: wrapped title across lines",\n'
        "    () => {},\n"
        "  );\n"
        "});\n"
        "// CC-1 and CC-2 on the same line\n"
    )
    assert _scan_text_for_stale_ids(multiline_sample) == [
        (3, "stale_ts_test_title", '"H1/M4: wrapped title across lines",'),
        (7, "card_audit_id", "// CC-1 and CC-2 on the same line"),
    ]
    assert _scan_text_for_stale_ids("ok\r\n// CC-14\r\n") == [
        (2, "card_audit_id", "// CC-14"),
    ]

    valid_samples = [
        'model = "M-WRG-II (-FC)"',
        'series = "M-WRG-S"',
        'gateway = "Meltem Gateway M-WRG-GW"',
        'setup_code = "R000001"',
        "# Hardware measurement HW-4 / W-17 documented in HARDWARE_BACKLOG.md",
        "# Motor labels M1 / M2 and capacitor C1 on PCB",
        "# Single-register FC06 write to 42007",
        'expect(path).toContain("M0.00,120.00");',
        'expect(path).toContain("M12.00,120.00");',
        'const svgPath = "M15,20 M16,-10 L30,40";',
        "# Phase 1: read airflow registers and build state",
        "# Frost protection stage 1 active",
        "const unitLabel = 'Unit #1';",
        'it("renders H1 heading for unit", () => {});',
        "# handle minor\n#1. first step",
        "# consider idea\n#2. follow-up note",
        "# take a Slice\n1 + 1",
    ]
    for sample in valid_samples:
        matches = _scan_text_for_stale_ids(sample)
        assert not matches, f"Scanner falsely flagged valid sample {sample!r}: {matches}"
