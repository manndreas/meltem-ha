"""Deterministic cross-repo drift checker for shared tooling and frontend files.

Compares canonical repo-local files across sibling Home Assistant integrations
(``meltem-ha`` and ``kraut-control``) across three alignment tiers:

1. ``tools`` — Canonical pure-stdlib developer/CI tooling modules, compared via
   raw SHA-256, prefix-normalized AST SHA-256, and structural AST signatures
   (classes, functions, methods, and parameter names).
2. ``controllers`` — Headless Lit reactive controllers kept byte-identical.
3. ``tokens`` — Prefix-normalized Material 3 ``tokens.ts`` shared core (using
   ``/* SHARED-M3-CORE:START */`` .. ``/* SHARED-M3-CORE:END */`` markers when
   present in both checkouts, with clean whole-file fallback otherwise).

Pure Python standard library only; safe to execute via
``python3 -m tools.check_cross_repo_drift`` in minimal CI environments.
"""

from __future__ import annotations

import argparse
import ast
import difflib
import hashlib
import json
import os
import re
import stat
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Final, Literal, TextIO

REPO_ROOT: Final = Path(__file__).resolve().parent.parent

Tier = Literal["tools", "controllers", "tokens"]
TierFilter = Literal["all", "tools", "controllers", "tokens"]
DriftStatus = Literal["identical", "normalized-match", "drifted", "missing"]

EXIT_OK: Final = 0
EXIT_DRIFT_OR_ERROR: Final = 1
EXIT_MISSING_PEER: Final = 2

SHARED_M3_CORE_START: Final = "/* SHARED-M3-CORE:START */"
SHARED_M3_CORE_END: Final = "/* SHARED-M3-CORE:END */"

_TIER_ORDER: Final[tuple[Tier, ...]] = ("tools", "controllers", "tokens")
_TIER_LABELS: Final[dict[Tier, str]] = {
    "tools": "Tier 1 — Canonical pure-stdlib tools/",
    "controllers": "Tier 2 — Byte-identical headless Lit controllers",
    "tokens": "Tier 3 — Prefix-normalized M3 tokens.ts core",
}

_O_NOFOLLOW: Final[int] = int(getattr(os, "O_NOFOLLOW", 0))
_O_BINARY: Final[int] = int(getattr(os, "O_BINARY", 0))

_REPO_TOKEN_REPLACEMENTS: Final[tuple[tuple[re.Pattern[str], str], ...]] = (
    (re.compile(r"meltem_ventilation|kraut_control"), "<DOMAIN>"),
    (re.compile(r"MELTEM_VENTILATION|KRAUT_CONTROL"), "<DOMAIN_UPPER>"),
    (re.compile(r"meltem-ha|kraut-control"), "<REPO>"),
    (re.compile(r"MELTEM-HA|KRAUT-CONTROL"), "<REPO_UPPER>"),
    (re.compile(r"--(?:mv|kc)-"), "--<PREFIX>-"),
    (re.compile(r"(?<![A-Za-z0-9_])(?:mv|kc)-"), "<PREFIX>-"),
    (re.compile(r"(?<![A-Za-z0-9_])(?:MV|KC)_"), "<PREFIX_UPPER>_"),
    (re.compile(r"(?<![A-Za-z0-9_])(?:mv|kc)_"), "<PREFIX>_"),
    (re.compile(r"(?<![A-Za-z0-9_])(?:mv|kc)(?![A-Za-z0-9_])"), "<PREFIX>"),
    (re.compile(r"(?<![A-Za-z0-9_])(?:MV|KC)(?![A-Za-z0-9_])"), "<PREFIX_UPPER>"),
)

_TOKEN_PREFIX_REPLACEMENTS: Final[tuple[tuple[re.Pattern[str], str], ...]] = (
    (re.compile(r"--(?:mv|kc)-"), "--<PREFIX>-"),
    (re.compile(r"(?<![A-Za-z0-9_])(?:mv|kc)-"), "<PREFIX>-"),
    (re.compile(r"(?<![A-Za-z0-9_])(?:MV|KC)_"), "<PREFIX_UPPER>_"),
)


@dataclass(frozen=True, slots=True)
class TrackedEntry:
    """One repository-relative file tracked for cross-repo alignment."""

    rel_path: str
    tier: Tier


TRACKED_ENTRIES: Final[tuple[TrackedEntry, ...]] = (
    # Tier 1 — Canonical pure-stdlib tools/ core modules
    TrackedEntry("tools/_atomic_io.py", "tools"),
    TrackedEntry("tools/_codegen.py", "tools"),
    TrackedEntry("tools/ship_pr.py", "tools"),
    TrackedEntry("tools/check_changed.py", "tools"),
    TrackedEntry("tools/ci_helpers.py", "tools"),
    TrackedEntry("tools/release_helpers.py", "tools"),
    TrackedEntry("tools/scheduled_ci_helpers.py", "tools"),
    TrackedEntry("tools/generate_ws_types.py", "tools"),
    TrackedEntry("tools/sync_translations.py", "tools"),
    TrackedEntry("tools/_ha_deploy/__init__.py", "tools"),
    TrackedEntry("tools/_ha_deploy/archives.py", "tools"),
    TrackedEntry("tools/_ha_deploy/cli.py", "tools"),
    TrackedEntry("tools/_ha_deploy/ha_api.py", "tools"),
    TrackedEntry("tools/_ha_deploy/sources.py", "tools"),
    # Tier 2 — Byte-identical headless Lit controllers
    TrackedEntry("frontend/src/controllers/confirm_action.ts", "controllers"),
    TrackedEntry("frontend/src/controllers/card_width.ts", "controllers"),
    TrackedEntry("frontend/src/controllers/animation_visibility.ts", "controllers"),
    TrackedEntry("frontend/src/controllers/interval.ts", "controllers"),
    TrackedEntry("frontend/src/controllers/escape.ts", "controllers"),
    # Tier 3 — Prefix-normalized Material 3 tokens.ts shared core
    TrackedEntry("frontend/src/styles/tokens.ts", "tokens"),
)

__all__ = [
    "EXIT_DRIFT_OR_ERROR",
    "EXIT_MISSING_PEER",
    "EXIT_OK",
    "REPO_ROOT",
    "SHARED_M3_CORE_END",
    "SHARED_M3_CORE_START",
    "TRACKED_ENTRIES",
    "AstDiffSummary",
    "ComparisonReport",
    "ComparisonResult",
    "DriftStatus",
    "LineDiffCounts",
    "SelfCheckItem",
    "SelfCheckReport",
    "Tier",
    "TierFilter",
    "TrackedEntry",
    "compare_repositories",
    "extract_python_ast_symbols",
    "extract_tokens_core",
    "format_comparison_text",
    "format_self_check_text",
    "main",
    "normalize_python_source",
    "normalize_repo_tokens",
    "normalize_token_prefixes",
    "run_self_check",
]


@dataclass(frozen=True, slots=True)
class LineDiffCounts:
    """Counts of added and removed lines in a unified diff."""

    added: int
    removed: int

    def to_dict(self) -> dict[str, int]:
        return {"added": self.added, "removed": self.removed}


@dataclass(frozen=True, slots=True)
class AstDiffSummary:
    """Structural Python AST symbol delta between local and peer modules."""

    only_in_local: tuple[str, ...]
    only_in_peer: tuple[str, ...]
    changed_signatures: tuple[str, ...]

    @property
    def has_changes(self) -> bool:
        return bool(self.only_in_local or self.only_in_peer or self.changed_signatures)

    def to_dict(self) -> dict[str, list[str]]:
        return {
            "only_in_local": list(self.only_in_local),
            "only_in_peer": list(self.only_in_peer),
            "changed_signatures": list(self.changed_signatures),
        }


@dataclass(frozen=True, slots=True)
class SelfCheckItem:
    """Result of validating one canonical file inside the local repository."""

    rel_path: str
    tier: Tier
    ok: bool
    raw_sha256: str | None
    normalized_sha256: str | None
    symbol_count: int | None
    has_markers: bool | None
    error: str | None

    def to_dict(self) -> dict[str, object]:
        return {
            "rel_path": self.rel_path,
            "tier": self.tier,
            "ok": self.ok,
            "raw_sha256": self.raw_sha256,
            "normalized_sha256": self.normalized_sha256,
            "symbol_count": self.symbol_count,
            "has_markers": self.has_markers,
            "error": self.error,
        }


@dataclass(frozen=True, slots=True)
class SelfCheckReport:
    """Aggregate result of ``--self-check``."""

    repo: str
    tier: TierFilter
    items: tuple[SelfCheckItem, ...]

    @property
    def ok(self) -> bool:
        return all(item.ok for item in self.items)

    def to_dict(self) -> dict[str, object]:
        passed = sum(1 for item in self.items if item.ok)
        failed = len(self.items) - passed
        return {
            "mode": "self-check",
            "repo": self.repo,
            "tier": self.tier,
            "ok": self.ok,
            "counts": {
                "total": len(self.items),
                "ok": passed,
                "failed": failed,
            },
            "entries": [item.to_dict() for item in self.items],
        }


@dataclass(frozen=True, slots=True)
class ComparisonResult:
    """Comparison outcome for one tracked file across local and peer repos."""

    rel_path: str
    tier: Tier
    status: DriftStatus
    local_sha256: str | None
    peer_sha256: str | None
    local_normalized_sha256: str | None
    peer_normalized_sha256: str | None
    comparison_mode: str
    summary: str
    line_diff: LineDiffCounts | None = None
    ast_diff: AstDiffSummary | None = None

    def to_dict(self) -> dict[str, object]:
        return {
            "rel_path": self.rel_path,
            "tier": self.tier,
            "status": self.status,
            "local_sha256": self.local_sha256,
            "peer_sha256": self.peer_sha256,
            "local_normalized_sha256": self.local_normalized_sha256,
            "peer_normalized_sha256": self.peer_normalized_sha256,
            "comparison_mode": self.comparison_mode,
            "summary": self.summary,
            "line_diff": self.line_diff.to_dict() if self.line_diff is not None else None,
            "ast_diff": self.ast_diff.to_dict() if self.ast_diff is not None else None,
        }


@dataclass(frozen=True, slots=True)
class ComparisonReport:
    """Aggregate cross-repo comparison report."""

    repo: str
    peer: str
    tier: TierFilter
    strict: bool
    items: tuple[ComparisonResult, ...]

    def counts(self) -> dict[str, int]:
        identical = sum(1 for item in self.items if item.status == "identical")
        normalized = sum(1 for item in self.items if item.status == "normalized-match")
        drifted = sum(1 for item in self.items if item.status == "drifted")
        missing = sum(1 for item in self.items if item.status == "missing")
        return {
            "total": len(self.items),
            "identical": identical,
            "normalized_match": normalized,
            "drifted": drifted,
            "missing": missing,
        }

    @property
    def has_drift_or_missing(self) -> bool:
        return any(item.status in ("drifted", "missing") for item in self.items)

    def to_dict(self) -> dict[str, object]:
        return {
            "mode": "compare",
            "repo": self.repo,
            "peer": self.peer,
            "tier": self.tier,
            "strict": self.strict,
            "peer_missing": False,
            "ok": not (self.strict and self.has_drift_or_missing),
            "counts": self.counts(),
            "entries": [item.to_dict() for item in self.items],
        }


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _normalize_newlines(text: str) -> str:
    return text.replace("\r\n", "\n").replace("\r", "\n")


def normalize_repo_tokens(text: str) -> str:
    """Replace repo-specific integration identifiers with neutral placeholders."""
    result = _normalize_newlines(text)
    for pattern, replacement in _REPO_TOKEN_REPLACEMENTS:
        result = pattern.sub(replacement, result)
    return result


def normalize_token_prefixes(text: str) -> str:
    """Replace CSS/TS prefix tokens (``--mv-``/``--kc-``, ``mv-``/``kc-``, ``MV_``/``KC_``)."""
    result = _normalize_newlines(text)
    for pattern, replacement in _TOKEN_PREFIX_REPLACEMENTS:
        result = pattern.sub(replacement, result)
    return result


def _read_regular_repo_bytes(repo_root: Path, rel_path: str) -> tuple[bytes | None, str | None]:
    """Read a regular non-symlink file inside ``repo_root`` without following symlinks."""
    resolved_root = repo_root.resolve()
    parts = Path(rel_path).parts
    if not parts or Path(rel_path).is_absolute() or ".." in parts:
        return None, f"Invalid relative path: {rel_path!r}"

    current = resolved_root
    for segment in parts[:-1]:
        current = current / segment
        try:
            st = os.lstat(current)
        except FileNotFoundError:
            return None, None
        except OSError as err:
            return None, f"Cannot stat directory {current}: {err}"
        if not stat.S_ISDIR(st.st_mode):
            return None, f"Expected directory, found non-directory: {segment}"

    leaf = current / parts[-1]
    try:
        st = os.lstat(leaf)
    except FileNotFoundError:
        return None, None
    except OSError as err:
        return None, f"Cannot stat file {rel_path}: {err}"
    if stat.S_ISLNK(st.st_mode):
        return None, f"Refusing symlinked tracked file: {rel_path}"
    if not stat.S_ISREG(st.st_mode):
        return None, f"Tracked path is not a regular file: {rel_path}"

    flags = os.O_RDONLY | _O_NOFOLLOW | _O_BINARY
    try:
        fd = os.open(leaf, flags)
    except OSError as err:
        return None, f"Failed opening {rel_path}: {err}"
    with os.fdopen(fd, "rb") as handle:
        return handle.read(), None


def _is_docstring_stmt(stmt: ast.stmt) -> bool:
    return (
        isinstance(stmt, ast.Expr)
        and isinstance(stmt.value, ast.Constant)
        and isinstance(stmt.value.value, str)
    )


def _strip_docstring_from_body(body: list[ast.stmt]) -> None:
    if body and _is_docstring_stmt(body[0]):
        body.pop(0)
        if not body:
            body.append(ast.Pass())


def _normalize_ast_node(node: ast.AST) -> None:
    """Normalize docstrings and repo-specific identifiers in place on a parsed AST."""
    if isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
        _strip_docstring_from_body(node.body)

    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        node.value = normalize_repo_tokens(node.value)
    elif isinstance(node, ast.Name):
        node.id = normalize_repo_tokens(node.id)
    elif isinstance(node, ast.Attribute):
        node.attr = normalize_repo_tokens(node.attr)
    elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
        node.name = normalize_repo_tokens(node.name)
    elif isinstance(node, ast.arg):
        node.arg = normalize_repo_tokens(node.arg)
    elif isinstance(node, ast.keyword) and node.arg is not None:
        node.arg = normalize_repo_tokens(node.arg)
    elif isinstance(node, ast.alias):
        node.name = normalize_repo_tokens(node.name)
        if node.asname is not None:
            node.asname = normalize_repo_tokens(node.asname)
    elif isinstance(node, ast.ImportFrom) and node.module is not None:
        node.module = normalize_repo_tokens(node.module)
    elif isinstance(node, ast.ExceptHandler) and node.name is not None:
        node.name = normalize_repo_tokens(node.name)
    elif isinstance(node, (ast.Global, ast.Nonlocal)):
        node.names = [normalize_repo_tokens(name) for name in node.names]


def _format_arguments(args: ast.arguments) -> tuple[str, ...]:
    """Return a canonical parameter-name tuple for a Python function signature."""
    params: list[str] = []
    if args.posonlyargs:
        params.extend(arg.arg for arg in args.posonlyargs)
        params.append("/")
    params.extend(arg.arg for arg in args.args)
    if args.vararg is not None:
        params.append(f"*{args.vararg.arg}")
    elif args.kwonlyargs:
        params.append("*")
    params.extend(arg.arg for arg in args.kwonlyargs)
    if args.kwarg is not None:
        params.append(f"**{args.kwarg.arg}")
    return tuple(params)


def extract_python_ast_symbols(normalized_tree: ast.Module) -> dict[str, tuple[str, ...]]:
    """Extract top-level classes, functions, and class methods with parameter names."""
    symbols: dict[str, tuple[str, ...]] = {}
    for stmt in normalized_tree.body:
        if isinstance(stmt, ast.FunctionDef):
            symbols[f"def {stmt.name}"] = _format_arguments(stmt.args)
        elif isinstance(stmt, ast.AsyncFunctionDef):
            symbols[f"async def {stmt.name}"] = _format_arguments(stmt.args)
        elif isinstance(stmt, ast.ClassDef):
            bases = tuple(ast.unparse(base) for base in stmt.bases)
            symbols[f"class {stmt.name}"] = bases
            for child in stmt.body:
                if isinstance(child, ast.FunctionDef):
                    symbols[f"def {stmt.name}.{child.name}"] = _format_arguments(child.args)
                elif isinstance(child, ast.AsyncFunctionDef):
                    symbols[f"async def {stmt.name}.{child.name}"] = _format_arguments(child.args)
    return symbols


def normalize_python_source(
    source: str, *, filename: str = "<string>"
) -> tuple[str, dict[str, tuple[str, ...]]]:
    """Parse and normalize Python source, returning ``(normalized_sha256, ast_symbols)``."""
    tree = ast.parse(_normalize_newlines(source), filename=filename)
    for node in ast.walk(tree):
        _normalize_ast_node(node)
    dumped = ast.dump(tree, include_attributes=False)
    return _sha256_text(dumped), extract_python_ast_symbols(tree)


def extract_tokens_core(text: str) -> tuple[str, bool, str | None]:
    """Extract the delimited M3 shared core region from ``tokens.ts`` when present."""
    normalized = _normalize_newlines(text)
    start_idx = normalized.find(SHARED_M3_CORE_START)
    end_idx = normalized.find(SHARED_M3_CORE_END)
    if start_idx == -1 and end_idx == -1:
        return normalized, False, None
    if start_idx != -1 and end_idx == -1:
        return (
            normalized,
            False,
            f"Unclosed {SHARED_M3_CORE_START} marker (missing {SHARED_M3_CORE_END})",
        )
    if start_idx == -1 and end_idx != -1:
        return (
            normalized,
            False,
            f"Unexpected {SHARED_M3_CORE_END} marker without {SHARED_M3_CORE_START}",
        )
    if end_idx < start_idx:
        return (
            normalized,
            False,
            f"{SHARED_M3_CORE_END} appears before {SHARED_M3_CORE_START}",
        )
    if normalized.find(SHARED_M3_CORE_START, start_idx + len(SHARED_M3_CORE_START)) != -1:
        return normalized, False, f"Duplicate {SHARED_M3_CORE_START} marker"
    if normalized.find(SHARED_M3_CORE_END, end_idx + len(SHARED_M3_CORE_END)) != -1:
        return normalized, False, f"Duplicate {SHARED_M3_CORE_END} marker"
    region = normalized[start_idx + len(SHARED_M3_CORE_START) : end_idx].strip("\n")
    return region, True, None


def _compute_line_diff(local_text: str, peer_text: str) -> LineDiffCounts:
    diff_lines = difflib.unified_diff(
        local_text.splitlines(),
        peer_text.splitlines(),
        lineterm="",
        n=0,
    )
    added = 0
    removed = 0
    for line in diff_lines:
        if line.startswith(("+++", "---", "@@")):
            continue
        if line.startswith("+"):
            added += 1
        elif line.startswith("-"):
            removed += 1
    return LineDiffCounts(added=added, removed=removed)


def _compute_ast_diff(
    local_symbols: dict[str, tuple[str, ...]],
    peer_symbols: dict[str, tuple[str, ...]],
) -> AstDiffSummary:
    local_keys = set(local_symbols)
    peer_keys = set(peer_symbols)
    only_in_local = tuple(sorted(local_keys - peer_keys))
    only_in_peer = tuple(sorted(peer_keys - local_keys))
    changed_signatures = tuple(
        sorted(key for key in (local_keys & peer_keys) if local_symbols[key] != peer_symbols[key])
    )
    return AstDiffSummary(
        only_in_local=only_in_local,
        only_in_peer=only_in_peer,
        changed_signatures=changed_signatures,
    )


def _select_entries(tier: TierFilter, entries: Sequence[TrackedEntry]) -> tuple[TrackedEntry, ...]:
    if tier == "all":
        return tuple(entries)
    return tuple(entry for entry in entries if entry.tier == tier)


def _self_check_entry(repo_root: Path, entry: TrackedEntry) -> SelfCheckItem:
    raw_bytes, io_error = _read_regular_repo_bytes(repo_root, entry.rel_path)
    if io_error is not None:
        return SelfCheckItem(
            rel_path=entry.rel_path,
            tier=entry.tier,
            ok=False,
            raw_sha256=None,
            normalized_sha256=None,
            symbol_count=None,
            has_markers=None,
            error=io_error,
        )
    if raw_bytes is None:
        return SelfCheckItem(
            rel_path=entry.rel_path,
            tier=entry.tier,
            ok=False,
            raw_sha256=None,
            normalized_sha256=None,
            symbol_count=None,
            has_markers=None,
            error="File is missing in local repository",
        )

    raw_sha = _sha256_bytes(raw_bytes)
    try:
        text = raw_bytes.decode("utf-8")
    except UnicodeDecodeError as err:
        return SelfCheckItem(
            rel_path=entry.rel_path,
            tier=entry.tier,
            ok=False,
            raw_sha256=raw_sha,
            normalized_sha256=None,
            symbol_count=None,
            has_markers=None,
            error=f"Invalid UTF-8 encoding: {err}",
        )

    if entry.tier == "tools":
        try:
            norm_sha, symbols = normalize_python_source(text, filename=entry.rel_path)
        except SyntaxError as err:
            return SelfCheckItem(
                rel_path=entry.rel_path,
                tier=entry.tier,
                ok=False,
                raw_sha256=raw_sha,
                normalized_sha256=None,
                symbol_count=None,
                has_markers=None,
                error=f"Python syntax error at line {err.lineno}: {err.msg}",
            )
        return SelfCheckItem(
            rel_path=entry.rel_path,
            tier=entry.tier,
            ok=True,
            raw_sha256=raw_sha,
            normalized_sha256=norm_sha,
            symbol_count=len(symbols),
            has_markers=None,
            error=None,
        )

    if entry.tier == "controllers":
        return SelfCheckItem(
            rel_path=entry.rel_path,
            tier=entry.tier,
            ok=True,
            raw_sha256=raw_sha,
            normalized_sha256=raw_sha,
            symbol_count=None,
            has_markers=None,
            error=None,
        )

    region, has_markers, marker_error = extract_tokens_core(text)
    if marker_error is not None:
        return SelfCheckItem(
            rel_path=entry.rel_path,
            tier=entry.tier,
            ok=False,
            raw_sha256=raw_sha,
            normalized_sha256=None,
            symbol_count=None,
            has_markers=False,
            error=marker_error,
        )
    norm_sha = _sha256_text(normalize_token_prefixes(region))
    return SelfCheckItem(
        rel_path=entry.rel_path,
        tier=entry.tier,
        ok=True,
        raw_sha256=raw_sha,
        normalized_sha256=norm_sha,
        symbol_count=None,
        has_markers=has_markers,
        error=None,
    )


def run_self_check(
    repo_root: Path = REPO_ROOT,
    *,
    tier: TierFilter = "all",
    entries: Sequence[TrackedEntry] = TRACKED_ENTRIES,
) -> SelfCheckReport:
    """Validate all canonical tracked files exist, parse cleanly, and hash deterministically."""
    selected = _select_entries(tier, entries)
    items = tuple(_self_check_entry(repo_root, entry) for entry in selected)
    return SelfCheckReport(repo=str(repo_root.resolve()), tier=tier, items=items)


def _compare_tool_entry(
    entry: TrackedEntry,
    local_bytes: bytes,
    peer_bytes: bytes,
    local_sha: str,
    peer_sha: str,
) -> ComparisonResult:
    try:
        local_text = local_bytes.decode("utf-8")
        peer_text = peer_bytes.decode("utf-8")
        local_norm_sha, local_symbols = normalize_python_source(local_text, filename=entry.rel_path)
        peer_norm_sha, peer_symbols = normalize_python_source(peer_text, filename=entry.rel_path)
    except (SyntaxError, UnicodeDecodeError) as err:
        return ComparisonResult(
            rel_path=entry.rel_path,
            tier=entry.tier,
            status="drifted",
            local_sha256=local_sha,
            peer_sha256=peer_sha,
            local_normalized_sha256=None,
            peer_normalized_sha256=None,
            comparison_mode="python-ast",
            summary=f"parse error: {err}",
        )

    if local_sha == peer_sha:
        return ComparisonResult(
            rel_path=entry.rel_path,
            tier=entry.tier,
            status="identical",
            local_sha256=local_sha,
            peer_sha256=peer_sha,
            local_normalized_sha256=local_norm_sha,
            peer_normalized_sha256=peer_norm_sha,
            comparison_mode="python-ast",
            summary="byte-identical",
        )

    if local_norm_sha == peer_norm_sha:
        return ComparisonResult(
            rel_path=entry.rel_path,
            tier=entry.tier,
            status="normalized-match",
            local_sha256=local_sha,
            peer_sha256=peer_sha,
            local_normalized_sha256=local_norm_sha,
            peer_normalized_sha256=peer_norm_sha,
            comparison_mode="python-ast",
            summary="AST matches after docstring/prefix normalization",
        )

    line_diff = _compute_line_diff(
        normalize_repo_tokens(local_text),
        normalize_repo_tokens(peer_text),
    )
    ast_diff = _compute_ast_diff(local_symbols, peer_symbols)
    parts = [f"+{line_diff.added}/-{line_diff.removed} lines"]
    if ast_diff.has_changes:
        sig_count = len(ast_diff.changed_signatures)
        sig_label = "signature change" if sig_count == 1 else "signature changes"
        parts.append(
            "AST "
            f"+{len(ast_diff.only_in_peer)}/-{len(ast_diff.only_in_local)} symbols, "
            f"{sig_count} {sig_label}"
        )
    else:
        parts.append("AST symbol signatures match")
    return ComparisonResult(
        rel_path=entry.rel_path,
        tier=entry.tier,
        status="drifted",
        local_sha256=local_sha,
        peer_sha256=peer_sha,
        local_normalized_sha256=local_norm_sha,
        peer_normalized_sha256=peer_norm_sha,
        comparison_mode="python-ast",
        summary="; ".join(parts),
        line_diff=line_diff,
        ast_diff=ast_diff,
    )


def _compare_controller_entry(
    entry: TrackedEntry,
    local_bytes: bytes,
    peer_bytes: bytes,
    local_sha: str,
    peer_sha: str,
) -> ComparisonResult:
    if local_sha == peer_sha:
        return ComparisonResult(
            rel_path=entry.rel_path,
            tier=entry.tier,
            status="identical",
            local_sha256=local_sha,
            peer_sha256=peer_sha,
            local_normalized_sha256=local_sha,
            peer_normalized_sha256=peer_sha,
            comparison_mode="raw-bytes",
            summary="byte-identical",
        )

    try:
        line_diff = _compute_line_diff(
            _normalize_newlines(local_bytes.decode("utf-8")),
            _normalize_newlines(peer_bytes.decode("utf-8")),
        )
        summary = f"+{line_diff.added}/-{line_diff.removed} lines"
    except UnicodeDecodeError:
        line_diff = None
        summary = "binary mismatch"

    return ComparisonResult(
        rel_path=entry.rel_path,
        tier=entry.tier,
        status="drifted",
        local_sha256=local_sha,
        peer_sha256=peer_sha,
        local_normalized_sha256=local_sha,
        peer_normalized_sha256=peer_sha,
        comparison_mode="raw-bytes",
        summary=summary,
        line_diff=line_diff,
    )


def _compare_tokens_entry(
    entry: TrackedEntry,
    local_bytes: bytes,
    peer_bytes: bytes,
    local_sha: str,
    peer_sha: str,
) -> ComparisonResult:
    try:
        local_text = _normalize_newlines(local_bytes.decode("utf-8"))
        peer_text = _normalize_newlines(peer_bytes.decode("utf-8"))
    except UnicodeDecodeError as err:
        return ComparisonResult(
            rel_path=entry.rel_path,
            tier=entry.tier,
            status="drifted",
            local_sha256=local_sha,
            peer_sha256=peer_sha,
            local_normalized_sha256=None,
            peer_normalized_sha256=None,
            comparison_mode="tokens-error",
            summary=f"invalid UTF-8: {err}",
        )

    local_region, local_has_markers, local_marker_err = extract_tokens_core(local_text)
    peer_region, peer_has_markers, peer_marker_err = extract_tokens_core(peer_text)
    if local_marker_err is not None or peer_marker_err is not None:
        details = "; ".join(msg for msg in (local_marker_err, peer_marker_err) if msg is not None)
        return ComparisonResult(
            rel_path=entry.rel_path,
            tier=entry.tier,
            status="drifted",
            local_sha256=local_sha,
            peer_sha256=peer_sha,
            local_normalized_sha256=None,
            peer_normalized_sha256=None,
            comparison_mode="marker-error",
            summary=details,
        )

    if local_has_markers and peer_has_markers:
        comparison_mode = "marker-region"
        local_scope = local_region
        peer_scope = peer_region
    else:
        comparison_mode = "whole-file-fallback"
        local_scope = local_text
        peer_scope = peer_text

    local_norm = normalize_token_prefixes(local_scope)
    peer_norm = normalize_token_prefixes(peer_scope)
    local_norm_sha = _sha256_text(local_norm)
    peer_norm_sha = _sha256_text(peer_norm)

    if local_scope == peer_scope:
        return ComparisonResult(
            rel_path=entry.rel_path,
            tier=entry.tier,
            status="identical",
            local_sha256=local_sha,
            peer_sha256=peer_sha,
            local_normalized_sha256=local_norm_sha,
            peer_normalized_sha256=peer_norm_sha,
            comparison_mode=comparison_mode,
            summary=f"exact match ({comparison_mode})",
        )

    if local_norm_sha == peer_norm_sha:
        return ComparisonResult(
            rel_path=entry.rel_path,
            tier=entry.tier,
            status="normalized-match",
            local_sha256=local_sha,
            peer_sha256=peer_sha,
            local_normalized_sha256=local_norm_sha,
            peer_normalized_sha256=peer_norm_sha,
            comparison_mode=comparison_mode,
            summary=f"prefix-normalized match ({comparison_mode})",
        )

    line_diff = _compute_line_diff(local_norm, peer_norm)
    return ComparisonResult(
        rel_path=entry.rel_path,
        tier=entry.tier,
        status="drifted",
        local_sha256=local_sha,
        peer_sha256=peer_sha,
        local_normalized_sha256=local_norm_sha,
        peer_normalized_sha256=peer_norm_sha,
        comparison_mode=comparison_mode,
        summary=f"+{line_diff.added}/-{line_diff.removed} lines; {comparison_mode}",
        line_diff=line_diff,
    )


def _compare_entry(repo_root: Path, peer_root: Path, entry: TrackedEntry) -> ComparisonResult:
    local_bytes, local_io_err = _read_regular_repo_bytes(repo_root, entry.rel_path)
    peer_bytes, peer_io_err = _read_regular_repo_bytes(peer_root, entry.rel_path)

    if local_io_err is not None or peer_io_err is not None:
        details = "; ".join(msg for msg in (local_io_err, peer_io_err) if msg is not None)
        return ComparisonResult(
            rel_path=entry.rel_path,
            tier=entry.tier,
            status="missing",
            local_sha256=_sha256_bytes(local_bytes) if local_bytes is not None else None,
            peer_sha256=_sha256_bytes(peer_bytes) if peer_bytes is not None else None,
            local_normalized_sha256=None,
            peer_normalized_sha256=None,
            comparison_mode="io-error",
            summary=details,
        )

    if local_bytes is None or peer_bytes is None:
        if local_bytes is None and peer_bytes is None:
            summary = "missing in both local and peer repositories"
        elif local_bytes is None:
            summary = "missing in local repository"
        else:
            summary = "missing in peer repository"
        return ComparisonResult(
            rel_path=entry.rel_path,
            tier=entry.tier,
            status="missing",
            local_sha256=_sha256_bytes(local_bytes) if local_bytes is not None else None,
            peer_sha256=_sha256_bytes(peer_bytes) if peer_bytes is not None else None,
            local_normalized_sha256=None,
            peer_normalized_sha256=None,
            comparison_mode="missing",
            summary=summary,
        )

    local_sha = _sha256_bytes(local_bytes)
    peer_sha = _sha256_bytes(peer_bytes)
    if entry.tier == "tools":
        return _compare_tool_entry(entry, local_bytes, peer_bytes, local_sha, peer_sha)
    if entry.tier == "controllers":
        return _compare_controller_entry(entry, local_bytes, peer_bytes, local_sha, peer_sha)
    return _compare_tokens_entry(entry, local_bytes, peer_bytes, local_sha, peer_sha)


def compare_repositories(
    repo_root: Path,
    peer_root: Path,
    *,
    tier: TierFilter = "all",
    strict: bool = False,
    entries: Sequence[TrackedEntry] = TRACKED_ENTRIES,
) -> ComparisonReport:
    """Compare all selected alignment entries between ``repo_root`` and ``peer_root``."""
    selected = _select_entries(tier, entries)
    results = tuple(_compare_entry(repo_root, peer_root, entry) for entry in selected)
    return ComparisonReport(
        repo=str(repo_root.resolve()),
        peer=str(peer_root.resolve()),
        tier=tier,
        strict=strict,
        items=results,
    )


def format_self_check_text(report: SelfCheckReport) -> str:
    """Render a concise human-readable report for ``--self-check``."""
    lines = [f"Cross-repo drift self-check ({report.repo})"]
    for tier in _TIER_ORDER:
        tier_items = [item for item in report.items if item.tier == tier]
        if not tier_items:
            continue
        lines.append("")
        lines.append(_TIER_LABELS[tier])
        for item in tier_items:
            if item.ok:
                short_sha = (item.normalized_sha256 or item.raw_sha256 or "")[:12]
                extra = ""
                if item.symbol_count is not None:
                    extra = f", {item.symbol_count} AST symbols"
                elif item.has_markers is not None:
                    extra = ", markers=yes" if item.has_markers else ", markers=no"
                lines.append(f"  [OK              ] {item.rel_path} ({short_sha}{extra})")
            else:
                lines.append(f"  [ERROR           ] {item.rel_path} ({item.error})")
    passed = sum(1 for item in report.items if item.ok)
    failed = len(report.items) - passed
    lines.append("")
    lines.append(f"Summary: {len(report.items)} tracked ({passed} ok, {failed} failed)")
    return "\n".join(lines)


def format_comparison_text(report: ComparisonReport) -> str:
    """Render a concise human-readable cross-repo drift report."""
    lines = [
        "Cross-repo drift report",
        f"  local: {report.repo}",
        f"  peer:  {report.peer}",
    ]
    for tier in _TIER_ORDER:
        tier_items = [item for item in report.items if item.tier == tier]
        if not tier_items:
            continue
        lines.append("")
        lines.append(_TIER_LABELS[tier])
        for item in tier_items:
            tag = item.status.upper().ljust(16)
            lines.append(f"  [{tag}] {item.rel_path} ({item.summary})")
    counts = report.counts()
    lines.append("")
    lines.append(
        "Summary: "
        f"{counts['total']} tracked ("
        f"{counts['identical']} identical, "
        f"{counts['normalized_match']} normalized-match, "
        f"{counts['drifted']} drifted, "
        f"{counts['missing']} missing)"
    )
    return "\n".join(lines)


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m tools.check_cross_repo_drift",
        description="Check cross-repo alignment across shared tools, Lit controllers, and tokens.",
    )
    parser.add_argument(
        "--repo",
        type=Path,
        default=REPO_ROOT,
        help="Path to the local repository root (default: this checkout).",
    )
    parser.add_argument(
        "--peer",
        type=Path,
        default=None,
        help="Path to the peer repository checkout (default: ../kraut-control).",
    )
    parser.add_argument(
        "--self-check",
        action="store_true",
        help="Validate all canonical tracked files in the local repo without requiring a peer.",
    )
    parser.add_argument(
        "--skip-missing-peer",
        action="store_true",
        help="Exit 0 instead of 2 when the peer checkout does not exist.",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Exit 1 if any tracked entry is drifted or missing.",
    )
    parser.add_argument(
        "--json",
        dest="as_json",
        action="store_true",
        help="Emit machine-readable JSON output.",
    )
    parser.add_argument(
        "--tier",
        choices=("all", "tools", "controllers", "tokens"),
        default="all",
        help="Limit check to a single alignment tier (default: all).",
    )
    return parser


def main(
    argv: Sequence[str] | None = None,
    *,
    stdout: TextIO | None = None,
    stderr: TextIO | None = None,
) -> int:
    """CLI entry point for ``python -m tools.check_cross_repo_drift``."""
    out = sys.stdout if stdout is None else stdout
    err = sys.stderr if stderr is None else stderr
    args = _build_parser().parse_args(argv)

    repo_root: Path = args.repo
    tier: TierFilter = args.tier

    if args.self_check:
        self_report = run_self_check(repo_root, tier=tier)
        if args.as_json:
            out.write(json.dumps(self_report.to_dict(), indent=2, sort_keys=True) + "\n")
        else:
            out.write(format_self_check_text(self_report) + "\n")
        return EXIT_OK if self_report.ok else EXIT_DRIFT_OR_ERROR

    peer_path: Path = (
        args.peer if args.peer is not None else repo_root.resolve().parent / "kraut-control"
    )
    if not peer_path.is_dir():
        message = f"Peer checkout not found: {peer_path}"
        if args.as_json:
            payload: dict[str, object] = {
                "mode": "compare",
                "repo": str(repo_root.resolve()),
                "peer": str(peer_path),
                "tier": tier,
                "strict": bool(args.strict),
                "peer_missing": True,
                "ok": bool(args.skip_missing_peer),
                "error": message,
                "counts": {
                    "total": 0,
                    "identical": 0,
                    "normalized_match": 0,
                    "drifted": 0,
                    "missing": 0,
                },
                "entries": [],
            }
            out.write(json.dumps(payload, indent=2, sort_keys=True) + "\n")
        else:
            err.write(f"{message}\n")
        return EXIT_OK if args.skip_missing_peer else EXIT_MISSING_PEER

    report = compare_repositories(
        repo_root,
        peer_path,
        tier=tier,
        strict=bool(args.strict),
    )
    if args.as_json:
        out.write(json.dumps(report.to_dict(), indent=2, sort_keys=True) + "\n")
    else:
        out.write(format_comparison_text(report) + "\n")

    if args.strict and report.has_drift_or_missing:
        return EXIT_DRIFT_OR_ERROR
    return EXIT_OK


if __name__ == "__main__":
    raise SystemExit(main())
