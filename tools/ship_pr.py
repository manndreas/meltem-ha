"""Validate, push, open a PR, and arm GitHub auto-merge for the current topic branch."""

from __future__ import annotations

import argparse
import json
import os
import shlex
import subprocess
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Final

REPO_ROOT: Final = Path(__file__).resolve().parent.parent
_PROTECTED_BRANCHES: Final[frozenset[str]] = frozenset({"main", "master"})
_EXIT_USAGE: Final = 2
_EXIT_NOT_FOUND: Final = 127


class _CommandError(RuntimeError):
    """Error raised when querying local git or GitHub CLI state fails."""

    def __init__(self, message: str, *, returncode: int = 1) -> None:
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


def _run(cmd: list[str], *, env: dict[str, str] | None = None, dry_run: bool = False) -> int:
    rendered = shlex.join(cmd)
    if dry_run:
        print(f"[dry-run] {rendered}")
        return 0
    print(f"==> {rendered}", flush=True)
    try:
        return subprocess.run(cmd, cwd=REPO_ROOT, env=env, check=False).returncode
    except FileNotFoundError:
        print(f"ERROR: Required command not found: {cmd[0]}", file=sys.stderr)
        return _EXIT_NOT_FOUND
    except OSError as exc:
        print(f"ERROR: Failed to execute {cmd[0]}: {exc}", file=sys.stderr)
        return 1


def _capture(cmd: Sequence[str]) -> subprocess.CompletedProcess[str]:
    try:
        return subprocess.run(cmd, cwd=REPO_ROOT, capture_output=True, text=True, check=False)
    except FileNotFoundError as exc:
        raise _CommandError(
            f"Required command not found: {cmd[0]}", returncode=_EXIT_NOT_FOUND
        ) from exc
    except OSError as exc:
        raise _CommandError(f"Failed to execute {cmd[0]}: {exc}") from exc


def _current_branch() -> str:
    proc = _capture(["git", "branch", "--show-current"])
    if proc.returncode != 0:
        raise _CommandError(proc.stderr.strip() or "Failed to determine git branch")
    return proc.stdout.strip() or "HEAD"


def _origin_default_branch() -> str | None:
    proc = _capture(["git", "symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"])
    if proc.returncode != 0:
        return None
    ref = proc.stdout.strip()
    if ref.startswith("origin/"):
        return ref.removeprefix("origin/") or None
    return ref or None


def _working_tree_dirty() -> bool:
    proc = _capture(["git", "status", "--porcelain"])
    if proc.returncode != 0:
        raise _CommandError(proc.stderr.strip() or "Failed to inspect git working tree")
    return bool(proc.stdout.strip())


def _existing_pr_url() -> str | None:
    proc = _capture(["gh", "pr", "view", "--json", "url,state"])
    if proc.returncode != 0:
        return None
    try:
        data = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise _CommandError(f"Failed to parse JSON from `gh pr view`: {exc}") from exc
    if not isinstance(data, dict):
        raise _CommandError("Unexpected non-object JSON payload from `gh pr view`")
    url = data.get("url")
    if data.get("state") == "OPEN" and isinstance(url, str) and url:
        return url
    return None


def _parse_args(argv: Sequence[str] | None) -> _ShipOptions:
    parser = argparse.ArgumentParser(description=__doc__)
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
    if options.commit is not None and not options.commit.strip():
        print("ERROR: --commit message must not be empty.", file=sys.stderr)
        return _EXIT_USAGE
    if options.title is not None and not options.title.strip():
        print("ERROR: --title must not be empty.", file=sys.stderr)
        return _EXIT_USAGE
    return 0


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
    if branch in _PROTECTED_BRANCHES or branch == _origin_default_branch():
        print(
            f"ERROR: Refusing to ship from '{branch}'. Create a topic branch first.",
            file=sys.stderr,
        )
        return None
    return branch


def _require_clean_tree() -> int:
    if _working_tree_dirty():
        print(
            "ERROR: Working tree has uncommitted changes. Commit them or pass --commit MSG.",
            file=sys.stderr,
        )
        return _EXIT_USAGE
    return 0


def _commit_if_requested(commit_msg: str | None, *, dry_run: bool) -> int:
    if commit_msg is None:
        return _require_clean_tree()
    if not _working_tree_dirty():
        print("Working tree is clean; skipping commit.")
        return 0
    rc = _run(["git", "add", "-A"], dry_run=dry_run)
    if rc != 0:
        return rc
    return _run(["git", "commit", "-m", commit_msg], dry_run=dry_run)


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
            return 0
        return _run(["gh", "pr", "edit", pr_url, *metadata_flags], dry_run=dry_run)

    create_cmd = ["gh", "pr", "create"]
    if title is None or body is None:
        create_cmd.append("--fill")
    create_cmd.extend(metadata_flags)
    return _run(create_cmd, dry_run=dry_run)


def _build_make_env() -> dict[str, str]:
    env = os.environ.copy()
    if not env.get("QUIET"):
        env["QUIET"] = "1"
    return env


def _run_local_checks(options: _ShipOptions) -> int:
    env = _build_make_env()
    if options.sync:
        rc = _run(["make", "sync"], env=env, dry_run=options.dry_run)
        if rc != 0:
            return rc
        if options.commit is None and not options.dry_run:
            rc = _require_clean_tree()
            if rc != 0:
                return rc
    if not options.skip_check:
        check_target = "check-full" if options.full else "check-ai"
        return _run(["make", check_target], env=env, dry_run=options.dry_run)
    return 0


def _push_and_open_pr(branch: str, options: _ShipOptions) -> int:
    rc = _run(
        ["git", "push", "-u", "origin", "--", f"refs/heads/{branch}"],
        dry_run=options.dry_run,
    )
    if rc != 0:
        return rc
    rc = _ensure_pr(options.title, options.body, dry_run=options.dry_run)
    if rc != 0:
        return rc
    if not options.no_auto_merge:
        return _run(["gh", "pr", "merge", "--auto", "--squash"], dry_run=options.dry_run)
    return 0


def _ship(options: _ShipOptions) -> int:
    rc = _validate_options(options)
    if rc != 0:
        return rc

    branch = _require_topic_branch()
    if branch is None:
        return _EXIT_USAGE

    if options.commit is None:
        rc = _require_clean_tree()
        if rc != 0:
            return rc

    rc = _run_local_checks(options)
    if rc != 0:
        return rc

    if options.commit is not None or (not options.dry_run and not options.skip_check):
        rc = _commit_if_requested(options.commit, dry_run=options.dry_run)
        if rc != 0:
            return rc

    return _push_and_open_pr(branch, options)


def main(argv: Sequence[str] | None = None) -> int:
    options = _parse_args(argv)
    try:
        return _ship(options)
    except _CommandError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return exc.returncode
    except RuntimeError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
