"""Shared stdlib helpers for deterministic code generators under ``tools/``."""

from __future__ import annotations

import argparse
import difflib
import json
import os
import stat
import sys
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Final

from tools._atomic_io import write_text_atomic

__all__ = (
    "build_check_parser",
    "check_or_write_text",
    "display_path",
    "dump_ts_json",
    "format_diff_preview",
    "read_regular_utf8_text",
    "require_regular_file",
    "run_codegen_cli",
)

_ENCODING: Final[str] = "utf-8"
_EXIT_OK: Final[int] = 0
_EXIT_ERROR: Final[int] = 1
_DEFAULT_DIFF_LINES: Final[int] = 40


class _CheckCliArgs(argparse.Namespace):
    """Typed CLI namespace for generated-file ``--check`` entrypoints."""

    check: bool = False


def build_check_parser(*, description: str, check_help: str) -> argparse.ArgumentParser:
    """Build a strict CLI argument parser supporting only ``--check`` and ``--help``."""
    # Disable prefix abbreviation so partial flags like ``--ch`` fail explicitly.
    parser = argparse.ArgumentParser(description=description, allow_abbrev=False)
    parser.add_argument("--check", action="store_true", help=check_help)
    return parser


def display_path(path: Path, repo_root: Path, *, basename_fallback: bool = False) -> str:
    """Return a POSIX path relative to ``repo_root`` when inside it, else fallback."""
    try:
        return path.relative_to(repo_root).as_posix()
    except ValueError:
        return path.name if basename_fallback else path.as_posix()


def require_regular_file(st: os.stat_result, label: str) -> None:
    """Reject symlinks and non-regular files (directories, FIFOs, sockets)."""
    if stat.S_ISLNK(st.st_mode):
        raise OSError(f"{label}: is a symlink; expected a regular file")
    if not stat.S_ISREG(st.st_mode):
        raise OSError(f"{label}: is not a regular file")


def read_regular_utf8_text(path: Path, *, label: str) -> str:
    """Read a regular UTF-8 file without universal-newline translation, rejecting symlinks."""
    st = path.lstat()
    require_regular_file(st, label)
    # newline="" preserves raw CR/CRLF bytes so line-ending drift is never masked.
    with path.open("r", encoding=_ENCODING, newline="") as handle:
        return handle.read()


def dump_ts_json(payload: object) -> str:
    """Serialize JSON safely for embedding in a TypeScript ``as const`` literal."""
    return (
        json.dumps(payload, ensure_ascii=False, indent=2)
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def format_diff_preview(
    current: str,
    expected: str,
    *,
    label: str,
    max_lines: int = _DEFAULT_DIFF_LINES,
) -> str:
    """Return a bounded deterministic unified diff between ``current`` and ``expected``."""
    diff_lines = list(
        difflib.unified_diff(
            current.splitlines(),
            expected.splitlines(),
            fromfile=f"a/{label}",
            tofile=f"b/{label}",
            lineterm="",
        )
    )
    if not diff_lines:
        return ""
    if max_lines > 0 and len(diff_lines) > max_lines:
        omitted = len(diff_lines) - max_lines
        diff_lines = [*diff_lines[:max_lines], f"... ({omitted} more diff lines omitted)"]
    return "\n".join(diff_lines)


def check_or_write_text(
    path: Path,
    expected: str,
    *,
    check_only: bool,
    label: str,
    allow_invalid_utf8_drift: bool = False,
) -> bool:
    """Verify or atomically update a UTF-8 LF file; return True if already in sync."""
    try:
        st: os.stat_result | None = path.lstat()
    except FileNotFoundError:
        st = None

    if st is not None:
        require_regular_file(st, label)
        try:
            with path.open("r", encoding=_ENCODING, newline="") as handle:
                current: str | None = handle.read()
        except UnicodeDecodeError:
            if not allow_invalid_utf8_drift:
                raise
            current = None
        if current == expected:
            return True

    if not check_only:
        write_text_atomic(path, expected)
    return False


def _check_generated_file(
    *,
    output_path: Path,
    rel_out: str,
    source_label: str,
    sync_command: str,
    rendered: str,
    show_diff: bool,
) -> int:
    """Verify ``output_path`` is a regular UTF-8 LF file matching ``rendered`` byte-for-byte."""
    try:
        current = read_regular_utf8_text(output_path, label=rel_out)
    except FileNotFoundError:
        print(
            f"ERROR: {rel_out} is missing (out of sync with {source_label}) — run `{sync_command}`."
        )
        return _EXIT_ERROR
    except UnicodeDecodeError as err:
        print(
            f"ERROR: {rel_out} is not valid UTF-8 ({err}) — run `{sync_command}`.",
            file=sys.stderr,
        )
        return _EXIT_ERROR
    except OSError as err:
        print(f"ERROR: Could not read {rel_out}: {err}", file=sys.stderr)
        return _EXIT_ERROR

    if current != rendered:
        print(f"ERROR: {rel_out} is out of sync with {source_label} — run `{sync_command}`.")
        if show_diff:
            preview = format_diff_preview(current, rendered, label=rel_out)
            if preview:
                print(preview)
        return _EXIT_ERROR

    print(f"OK: {rel_out} is in sync ({len(rendered.splitlines())} lines).")
    return _EXIT_OK


def _write_generated_file(*, output_path: Path, rel_out: str, rendered: str) -> int:
    """Atomically write ``rendered`` after rejecting symlink or non-regular targets."""
    try:
        write_text_atomic(output_path, rendered)
    except OSError as err:
        print(f"ERROR: Could not write {rel_out}: {err}", file=sys.stderr)
        return _EXIT_ERROR

    print(f"Generated {rel_out} ({len(rendered.splitlines())} lines)")
    return _EXIT_OK


def run_codegen_cli(
    *,
    argv: Sequence[str] | None,
    description: str,
    check_help: str,
    output_path: Path,
    repo_root: Path,
    source_label: str,
    sync_command: str,
    render: Callable[[], str],
    artifact_label: str = "output",
    show_diff: bool = False,
) -> int:
    """Shared ``--check`` / atomic-write CLI entrypoint for deterministic generated files."""
    parser = build_check_parser(description=description, check_help=check_help)
    args = parser.parse_args(argv, namespace=_CheckCliArgs())

    rel_out = display_path(output_path, repo_root)
    try:
        rendered = render()
    except (OSError, SyntaxError, ValueError) as err:
        print(
            f"ERROR: Failed to generate {artifact_label} from {source_label}: {err}",
            file=sys.stderr,
        )
        return _EXIT_ERROR

    if args.check:
        return _check_generated_file(
            output_path=output_path,
            rel_out=rel_out,
            source_label=source_label,
            sync_command=sync_command,
            rendered=rendered,
            show_diff=show_diff,
        )
    return _write_generated_file(output_path=output_path, rel_out=rel_out, rendered=rendered)
