"""Repository-wide code hygiene guards for stale internal review and tracking IDs."""

from __future__ import annotations

import re
from collections.abc import Iterator
from pathlib import Path
from typing import Final

REPO_ROOT: Final = Path(__file__).resolve().parents[3]
SELF_PATH: Final = Path(__file__).resolve()

SCAN_ROOTS: Final[tuple[str, ...]] = (
    "custom_components",
    "frontend/src",
    "tools",
    "tests",
    "frontend/tests",
)
EXCLUDED_DIRS: Final[tuple[Path, ...]] = (
    REPO_ROOT / "custom_components" / "meltem_ventilation" / "frontend" / "bundle",
    REPO_ROOT / "frontend" / "src" / "generated",
)
SKIP_DIR_NAMES: Final[frozenset[str]] = frozenset({"__pycache__", "node_modules"})
SOURCE_EXTENSIONS: Final[frozenset[str]] = frozenset({".py", ".ts", ".mjs", ".js"})

STALE_ID_RULES: Final[tuple[tuple[str, re.Pattern[str]], ...]] = (
    ("card_audit_id", re.compile(r"\b(?:CC|RM|HS|HRV|US|SH|CV|FM|CM)-\d+\b")),
    ("action_plan_id", re.compile(r"\bAP[- ]?\d+\b")),
    ("review_finding_num", re.compile(r"\b(?:Minor|Nit)\s*#\d+\b", re.IGNORECASE)),
    ("milestone_review_id", re.compile(r"\bM1[0-9]\b")),
    ("review_id", re.compile(r"\bR\d{1,2}-\d{2}\b")),
    ("cross_boundary_id", re.compile(r"\bXB-\d+\b")),
    ("tech_debt_id", re.compile(r"\bTD-\d+\b")),
    ("control_gap_id", re.compile(r"\bCG-\d+\b")),
    ("ux_backlog_id", re.compile(r"\bUX-\d+\b")),
    ("roadmap_slice", re.compile(r"\bSlice\s+\d+(?:\.\d+)?\b")),
    ("roadmap_stage", re.compile(r"\bStage[s]?[- ]+\d+\b")),
    ("idea_ref", re.compile(r"\bIdea\s*#\d+\b", re.IGNORECASE)),
    (
        "stale_test_name",
        re.compile(
            r"\bdef\s+test_(?:r\d+|cg\d+|td\d+|ux\d+|xb\d+|idea\d+|stage\d+|phase\d+|step\d+)_"
        ),
    ),
    (
        "stale_ts_test_title",
        re.compile(r"""\b(?:test|it)\(\s*["'`](?:[HML]\d+(?:/[HML]\d+)*)\s*:"""),
    ),
)


def _iter_source_files() -> Iterator[Path]:
    """Yield all non-generated source and test files under the scanned roots."""
    for rel_root in SCAN_ROOTS:
        root = REPO_ROOT / rel_root
        if not root.exists():
            continue
        for path in sorted(root.rglob("*")):
            if not path.is_file() or path.suffix not in SOURCE_EXTENSIONS:
                continue
            if any(part in SKIP_DIR_NAMES for part in path.parts):
                continue
            resolved = path.resolve()
            if resolved == SELF_PATH:
                continue
            if any(resolved.is_relative_to(excluded) for excluded in EXCLUDED_DIRS):
                continue
            yield resolved


def _scan_text_for_stale_ids(text: str) -> list[tuple[int, str, str]]:
    """Return ``(line_number, rule_name, stripped_line)`` matches for stale tracking IDs."""
    findings: list[tuple[int, str, str]] = []
    for line_no, line in enumerate(text.splitlines(), 1):
        for rule_name, pattern in STALE_ID_RULES:
            if pattern.search(line):
                findings.append((line_no, rule_name, line.strip()))
    return findings


def test_no_stale_tracking_ids_in_source_and_tests() -> None:
    """Enforce zero stale review, backlog, or roadmap IDs in source and test files."""
    violations: list[str] = []
    scanned_count = 0
    for path in _iter_source_files():
        scanned_count += 1
        rel = path.relative_to(REPO_ROOT).as_posix()
        text = path.read_text(encoding="utf-8")
        for line_no, rule_name, snippet in _scan_text_for_stale_ids(text):
            violations.append(f"{rel}:{line_no} [{rule_name}] {snippet}")

    assert scanned_count > 100, "Expected to scan the full Python and TypeScript codebase"
    assert not violations, (
        "Found stale review/backlog/roadmap IDs in code or tests "
        "(remove tracking tags and keep only 'why' comments):\n" + "\n".join(violations)
    )


def test_stale_id_scanner_rejects_tracking_tags_and_allows_valid_strings() -> None:
    """Verify the stale-ID scanner catches synthetic tracking tags and permits valid literals."""
    synthetic_bad_lines = [
        "// CC-14: Range group aria-label check",
        "// RM-14: Slider preview causes 0px vertical CLS",
        "// HS-8: Cross-vent link meets touch target floor",
        "// HRV-3 overlays kpi tip in padded corner",
        "// US-10: Control curve validation",
        "// SH-5: Expandable gateway health section",
        "// CV-11: Frost protection warning",
        "// FM-2: Filter urgency sort order",
        "// CM-1: Matrix breakpoint columns",
        "// AP 6 multi-room house compare",
        "// AP-4: Responsive breakpoint sweep",
        "// Minor #11: > 8 rooms assign secondary dash patterns",
        "// Nit #4: Compact badge padding",
        "// M16: Wrapped hero actions stay right-aligned",
        "# Regression for R12-06 timeout",
        "# XB-03 cross-boundary guard",
        "# Guardrail from TD-12 refactor",
        "# Latch holds until room settles (CG-04)",
        "// UX-05 formatting check",
        '"""Tests for Slice 2.1 feature."""',
        '"""Verify Stage 1 saturation behavior."""',
        "# Past Stage-2 transition hold",
        '"""Idea #29 harvest assistant."""',
        "def test_cg01_foo() -> None:",
        "async def test_r10_bar() -> None:",
        "def test_idea25_baz() -> None:",
        "async def test_phase7_security() -> None:",
        "def test_step1_alerts() -> None:",
        'test("H1/M9/M11: inline edit preserves seconds", () => {});',
        'it("M12: resets busy flags on switch", () => {});',
    ]
    for sample in synthetic_bad_lines:
        assert _scan_text_for_stale_ids(sample), f"Scanner failed to catch stale ID in: {sample!r}"

    valid_lines = [
        'model = "M-WRG-II (-FC)"',
        'series = "M-WRG-S"',
        'gateway = "Meltem Gateway M-WRG-GW"',
        'setup_code = "R000001"',
        "# Hardware measurement HW-4 / W-17 documented in HARDWARE_BACKLOG.md",
        "# Motor labels M1 / M2 and capacitor C1 on PCB",
        "# Single-register FC06 write to 42007",
        'expect(path).toContain("M0.00,120.00");',
        "# Phase 1: read airflow registers and build state",
        "const unitLabel = 'Unit #1';",
    ]
    for sample in valid_lines:
        matches = _scan_text_for_stale_ids(sample)
        assert not matches, f"Scanner falsely flagged valid line {sample!r}: {matches}"
