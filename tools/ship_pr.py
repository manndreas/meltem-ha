"""Validate, push, open a PR, and arm GitHub auto-merge for the current topic branch."""

from __future__ import annotations

import argparse
import json
import os
import shlex
import subprocess
import sys
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Final

__all__ = (
    "REPO_ROOT",
    "ShipPRError",
    "main",
)

REPO_ROOT: Final = Path(__file__).resolve().parent.parent
_PROTECTED_BRANCHES_LOWER: Final[frozenset[str]] = frozenset({"main", "master"})
_EXIT_OK: Final = 0
_EXIT_ERROR: Final = 1
_EXIT_USAGE: Final = 2
_EXIT_TIMEOUT: Final = 124
_EXIT_NOT_FOUND: Final = 127
_EXIT_INTERRUPT: Final = 130

# GitHub CLI documents exit code 4 specifically for missing/expired authentication.
_GH_AUTH_EXIT_CODE: Final = 4

_GIT_QUERY_TIMEOUT_SECONDS: Final[float] = 30.0
_GIT_WRITE_TIMEOUT_SECONDS: Final[float] = 120.0
_GH_QUERY_TIMEOUT_SECONDS: Final[float] = 30.0
_GH_WRITE_TIMEOUT_SECONDS: Final[float] = 120.0
_MAKE_TIMEOUT_SECONDS: Final[float] = 1800.0

# Porcelain v1 XY status codes that indicate unresolved merge conflicts.
_UNMERGED_STATUS_CODES: Final[frozenset[str]] = frozenset(
    {"DD", "AU", "UD", "UA", "DU", "AA", "UU"}
)

# Per-worktree git-dir markers for interrupted multi-step repository operations.
_GIT_STATE_MARKERS: Final[tuple[tuple[str, str], ...]] = (
    ("MERGE_HEAD", "merge"),
    ("REBASE_HEAD", "rebase"),
    ("rebase-merge", "rebase"),
    ("rebase-apply", "rebase"),
    ("CHERRY_PICK_HEAD", "cherry-pick"),
    ("REVERT_HEAD", "revert"),
    ("BISECT_LOG", "bisect"),
)

# Characters forbidden in git branch ref names per git-check-ref-format(1).
_FORBIDDEN_BRANCH_CHARS: Final[frozenset[str]] = frozenset(" ~^:?*[\\")


class _CommandError(RuntimeError):
    """Error raised when querying local git or GitHub CLI state fails."""

    def __init__(self, message: str, *, returncode: int = _EXIT_ERROR) -> None:
        super().__init__(message)
        self.returncode = returncode


class ShipPRError(_CommandError):
    """Error raised when branch validation or PR shipping preconditions fail."""

    def __init__(self, message: str, *, returncode: int = _EXIT_USAGE) -> None:
        super().__init__(message, returncode=returncode)


@dataclass(frozen=True, slots=True)
class _ShipOptions:
    """Validated CLI options for shipping a topic branch."""

    sync: bool
    full: bool
    skip_check: bool
    commit: str | None
    title: str | None
    body: str | None
    no_auto_merge: bool
    dry_run: bool


def _normalize_exit_code(returncode: int) -> int:
    """Convert negative POSIX signal return codes to ``128 + signal``."""
    return 128 + (-returncode) if returncode < 0 else returncode


def _gh_env() -> dict[str, str]:
    """Return environment with GitHub CLI interactive prompts disabled."""
    env = os.environ.copy()
    env["GH_PROMPT_DISABLED"] = "1"
    return env


def _run(
    cmd: Sequence[str],
    *,
    env: Mapping[str, str] | None = None,
    dry_run: bool = False,
    timeout: float = _GIT_WRITE_TIMEOUT_SECONDS,
) -> int:
    if not cmd:
        raise ValueError("Command sequence must not be empty")
    argv = list(cmd)
    rendered = shlex.join(argv)
    if dry_run:
        print(f"[dry-run] {rendered}")
        return _EXIT_OK
    print(f"==> {rendered}", flush=True)
    try:
        proc = subprocess.run(
            argv,
            cwd=REPO_ROOT,
            env=dict(env) if env is not None else None,
            check=False,
            timeout=timeout,
        )
    except FileNotFoundError:
        print(f"ERROR: Required command not found: {argv[0]}", file=sys.stderr)
        return _EXIT_NOT_FOUND
    except subprocess.TimeoutExpired:
        print(f"ERROR: Command timed out after {timeout:g}s: {rendered}", file=sys.stderr)
        return _EXIT_TIMEOUT
    except OSError as exc:
        print(f"ERROR: Failed to execute {argv[0]}: {exc}", file=sys.stderr)
        return _EXIT_ERROR
    rc = _normalize_exit_code(proc.returncode)
    if argv[0] == "gh" and rc == _GH_AUTH_EXIT_CODE:
        print(
            "ERROR: GitHub CLI authentication required (run `gh auth login`).",
            file=sys.stderr,
        )
    return rc


def _capture(
    cmd: Sequence[str],
    *,
    env: Mapping[str, str] | None = None,
    timeout: float = _GIT_QUERY_TIMEOUT_SECONDS,
) -> subprocess.CompletedProcess[str]:
    if not cmd:
        raise ValueError("Command sequence must not be empty")
    argv = list(cmd)
    rendered = shlex.join(argv)
    try:
        return subprocess.run(
            argv,
            cwd=REPO_ROOT,
            env=dict(env) if env is not None else None,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
            timeout=timeout,
        )
    except FileNotFoundError as exc:
        raise _CommandError(
            f"Required command not found: {argv[0]}", returncode=_EXIT_NOT_FOUND
        ) from exc
    except subprocess.TimeoutExpired as exc:
        raise _CommandError(
            f"Command timed out after {timeout:g}s: {rendered}",
            returncode=_EXIT_TIMEOUT,
        ) from exc
    except OSError as exc:
        raise _CommandError(f"Failed to execute {argv[0]}: {exc}") from exc


def _is_valid_branch_name(branch: str) -> bool:
    """Return True when ``branch`` satisfies ``git-check-ref-format --branch`` rules."""
    if not branch or branch == "@" or branch.startswith("-") or branch.endswith("."):
        return False
    if ".." in branch or "@{" in branch:
        return False
    if any(ord(ch) < 0x20 or ord(ch) == 0x7F or ch in _FORBIDDEN_BRANCH_CHARS for ch in branch):
        return False
    return all(
        seg and not seg.startswith(".") and not seg.endswith(".lock") for seg in branch.split("/")
    )


def _current_branch() -> str:
    proc = _capture(["git", "branch", "--show-current"], timeout=_GIT_QUERY_TIMEOUT_SECONDS)
    if proc.returncode != 0:
        raise _CommandError(proc.stderr.strip() or "Failed to determine git branch")
    return proc.stdout.strip() or "HEAD"


def _origin_default_branch() -> str | None:
    proc = _capture(
        ["git", "symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"],
        timeout=_GIT_QUERY_TIMEOUT_SECONDS,
    )
    if proc.returncode != 0:
        return None
    ref = proc.stdout.strip()
    if ref.startswith("origin/"):
        return ref.removeprefix("origin/") or None
    return ref or None


def _in_progress_git_operation() -> str | None:
    """Return the active multi-step git operation name (merge/rebase/...) or ``None``."""
    proc = _capture(["git", "rev-parse", "--git-dir"], timeout=_GIT_QUERY_TIMEOUT_SECONDS)
    if proc.returncode != 0:
        raise _CommandError(proc.stderr.strip() or "Failed to locate git metadata directory")
    raw_git_dir = proc.stdout.strip()
    if not raw_git_dir:
        raise _CommandError("Failed to locate git metadata directory")
    git_dir = Path(raw_git_dir)
    if not git_dir.is_absolute():
        git_dir = REPO_ROOT / git_dir
    for marker, operation in _GIT_STATE_MARKERS:
        if (git_dir / marker).exists():
            return operation
    return None


def _working_tree_dirty() -> bool:
    """Return True if tracked or untracked changes exist; fail closed on conflicts or git error."""
    # Force --untracked-files=normal so status agrees with `git add -A` regardless of git config.
    proc = _capture(
        ["git", "status", "--porcelain", "--untracked-files=normal"],
        timeout=_GIT_QUERY_TIMEOUT_SECONDS,
    )
    if proc.returncode != 0:
        raise _CommandError(proc.stderr.strip() or "Failed to inspect git working tree")
    # Preserve leading spaces on each line so the 2-column XY porcelain status stays aligned.
    lines = [line for line in proc.stdout.splitlines() if line]
    if any(len(line) >= 2 and line[:2] in _UNMERGED_STATUS_CODES for line in lines):
        raise ShipPRError(
            "Working tree has unresolved merge conflicts. Resolve them before shipping."
        )
    return bool(lines)


def _existing_pr_url() -> str | None:
    proc = _capture(
        ["gh", "pr", "view", "--json", "url,state"],
        env=_gh_env(),
        timeout=_GH_QUERY_TIMEOUT_SECONDS,
    )
    if proc.returncode == _GH_AUTH_EXIT_CODE:
        raise _CommandError(
            proc.stderr.strip() or "GitHub CLI authentication required (run `gh auth login`).",
            returncode=_GH_AUTH_EXIT_CODE,
        )
    if proc.returncode != 0:
        return None
    try:
        data = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise _CommandError(f"Failed to parse JSON from `gh pr view`: {exc}") from exc
    if not isinstance(data, dict):
        raise _CommandError("Unexpected non-object JSON payload from `gh pr view`")
    url = data.get("url")
    if data.get("state") == "OPEN" and isinstance(url, str) and url.strip():
        return url.strip()
    return None


def _parse_args(argv: Sequence[str] | None) -> _ShipOptions:
    # Disable prefix abbreviation so partial flags like `--com` or `--dry` fail explicitly.
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--sync", action="store_true", help="Run `make sync` before checks")
    check_group = parser.add_mutually_exclusive_group()
    check_group.add_argument(
        "--full", action="store_true", help="Run `make check-full` instead of `make check-ai`"
    )
    check_group.add_argument(
        "--skip-check", action="store_true", help="Skip local validation checks"
    )
    parser.add_argument("--commit", metavar="MSG", help="Stage all changes and commit with MSG")
    parser.add_argument(
        "--title",
        help="Pull request title (defaults to commit subject via --fill; updates an existing PR)",
    )
    parser.add_argument(
        "--body",
        help="Pull request body (defaults to commit body via --fill; updates an existing PR)",
    )
    parser.add_argument(
        "--no-auto-merge", action="store_true", help="Do not arm `gh pr merge --auto --squash`"
    )
    parser.add_argument("--dry-run", action="store_true", help="Print commands without executing")
    ns = parser.parse_args(argv)
    return _ShipOptions(
        sync=bool(ns.sync),
        full=bool(ns.full),
        skip_check=bool(ns.skip_check),
        commit=ns.commit if isinstance(ns.commit, str) else None,
        title=ns.title if isinstance(ns.title, str) else None,
        body=ns.body if isinstance(ns.body, str) else None,
        no_auto_merge=bool(ns.no_auto_merge),
        dry_run=bool(ns.dry_run),
    )


def _validate_options(options: _ShipOptions) -> int:
    if options.commit is not None and ("\x00" in options.commit or not options.commit.strip()):
        print("ERROR: --commit message must not be empty.", file=sys.stderr)
        return _EXIT_USAGE
    if options.title is not None and (
        "\x00" in options.title
        or "\n" in options.title
        or "\r" in options.title
        or not options.title.strip()
    ):
        print(
            "ERROR: --title must not be empty and must be a single line.",
            file=sys.stderr,
        )
        return _EXIT_USAGE
    if options.body is not None and "\x00" in options.body:
        print("ERROR: --body must not contain NUL bytes.", file=sys.stderr)
        return _EXIT_USAGE
    return _EXIT_OK


def _require_topic_branch() -> str | None:
    branch = _current_branch()
    if not branch or branch == "HEAD":
        print(
            "ERROR: Refusing to ship from 'HEAD' (detached HEAD). Create a topic branch first.",
            file=sys.stderr,
        )
        return None
    if branch.startswith("-"):
        raise ShipPRError(
            f"Refusing to ship from option-like branch '{branch}'. Rename the branch first."
        )
    if branch.lower() in _PROTECTED_BRANCHES_LOWER or branch == _origin_default_branch():
        print(
            f"ERROR: Refusing to ship from '{branch}'. Create a topic branch first.",
            file=sys.stderr,
        )
        return None
    if not _is_valid_branch_name(branch):
        raise ShipPRError(f"Refusing to ship from invalid branch name: {branch!r}.")
    return branch


def _require_clean_tree() -> int:
    if _working_tree_dirty():
        print(
            "ERROR: Working tree has uncommitted changes. Commit them or pass --commit MSG.",
            file=sys.stderr,
        )
        return _EXIT_USAGE
    return _EXIT_OK


def _commit_if_requested(commit_msg: str | None, *, dry_run: bool) -> int:
    if commit_msg is None:
        return _require_clean_tree()
    if not _working_tree_dirty():
        print("Working tree is clean; skipping commit.")
        return _EXIT_OK
    rc = _run(["git", "add", "-A"], dry_run=dry_run, timeout=_GIT_WRITE_TIMEOUT_SECONDS)
    if rc != _EXIT_OK:
        return rc
    return _run(
        ["git", "commit", "-m", commit_msg],
        dry_run=dry_run,
        timeout=_GIT_WRITE_TIMEOUT_SECONDS,
    )


def _pr_metadata_flags(title: str | None, body: str | None) -> list[str]:
    flags: list[str] = []
    if title is not None:
        flags.extend(["--title", title])
    if body is not None:
        flags.extend(["--body", body])
    return flags


def _ensure_pr(title: str | None, body: str | None, *, dry_run: bool) -> int:
    metadata_flags = _pr_metadata_flags(title, body)
    pr_url = None if dry_run else _existing_pr_url()
    if pr_url is not None:
        print(f"Using existing open PR: {pr_url}")
        if not metadata_flags:
            return _EXIT_OK
        return _run(
            ["gh", "pr", "edit", pr_url, *metadata_flags],
            env=_gh_env(),
            dry_run=dry_run,
            timeout=_GH_WRITE_TIMEOUT_SECONDS,
        )

    create_cmd = ["gh", "pr", "create"]
    if title is None or body is None:
        create_cmd.append("--fill")
    create_cmd.extend(metadata_flags)
    return _run(
        create_cmd,
        env=_gh_env(),
        dry_run=dry_run,
        timeout=_GH_WRITE_TIMEOUT_SECONDS,
    )


def _build_make_env() -> dict[str, str]:
    env = os.environ.copy()
    if not env.get("QUIET"):
        env["QUIET"] = "1"
    return env


def _run_local_checks(options: _ShipOptions) -> int:
    env = _build_make_env()
    if options.sync:
        rc = _run(
            ["make", "sync"],
            env=env,
            dry_run=options.dry_run,
            timeout=_MAKE_TIMEOUT_SECONDS,
        )
        if rc != _EXIT_OK:
            return rc
        if options.commit is None and not options.dry_run:
            rc = _require_clean_tree()
            if rc != _EXIT_OK:
                return rc
    if not options.skip_check:
        check_target = "check-full" if options.full else "check-ai"
        return _run(
            ["make", check_target],
            env=env,
            dry_run=options.dry_run,
            timeout=_MAKE_TIMEOUT_SECONDS,
        )
    return _EXIT_OK


def _push_and_open_pr(branch: str, options: _ShipOptions) -> int:
    rc = _run(
        ["git", "push", "-u", "origin", "--", f"refs/heads/{branch}"],
        dry_run=options.dry_run,
        timeout=_GIT_WRITE_TIMEOUT_SECONDS,
    )
    if rc != _EXIT_OK:
        return rc
    rc = _ensure_pr(options.title, options.body, dry_run=options.dry_run)
    if rc != _EXIT_OK:
        return rc
    if not options.no_auto_merge:
        return _run(
            ["gh", "pr", "merge", "--auto", "--squash"],
            env=_gh_env(),
            dry_run=options.dry_run,
            timeout=_GH_WRITE_TIMEOUT_SECONDS,
        )
    return _EXIT_OK


def _ship(options: _ShipOptions) -> int:
    rc = _validate_options(options)
    if rc != _EXIT_OK:
        return rc

    branch = _require_topic_branch()
    if branch is None:
        return _EXIT_USAGE

    active_op = _in_progress_git_operation()
    if active_op is not None:
        raise ShipPRError(
            f"Git {active_op} is currently in progress. Finish or abort it before shipping."
        )

    if options.commit is None:
        rc = _require_clean_tree()
        if rc != _EXIT_OK:
            return rc
    else:
        # Fail fast on unresolved merge conflicts before running slow local targets or staging.
        _working_tree_dirty()

    rc = _run_local_checks(options)
    if rc != _EXIT_OK:
        return rc

    if options.commit is not None or (not options.dry_run and not options.skip_check):
        rc = _commit_if_requested(options.commit, dry_run=options.dry_run)
        if rc != _EXIT_OK:
            return rc

    return _push_and_open_pr(branch, options)


def main(argv: Sequence[str] | None = None) -> int:
    options = _parse_args(argv)
    try:
        return _ship(options)
    except KeyboardInterrupt:
        print("\nAborted.", file=sys.stderr)
        return _EXIT_INTERRUPT
    except _CommandError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return exc.returncode
    except RuntimeError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return _EXIT_ERROR


if __name__ == "__main__":
    sys.exit(main())
