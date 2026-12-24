"""Validate, push, open a PR, and arm GitHub auto-merge for the current topic branch."""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


def _run(cmd: list[str], *, env: dict[str, str] | None = None, dry_run: bool = False) -> int:
    rendered = " ".join(cmd)
    if dry_run:
        print(f"[dry-run] {rendered}")
        return 0
    print(f"==> {rendered}", flush=True)
    return subprocess.run(cmd, cwd=REPO_ROOT, env=env, check=False).returncode


def _capture(cmd: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, cwd=REPO_ROOT, capture_output=True, text=True, check=False)


def _current_branch() -> str:
    proc = _capture(["git", "rev-parse", "--abbrev-ref", "HEAD"])
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or "Failed to determine git branch")
    return proc.stdout.strip()


def _working_tree_dirty() -> bool:
    return bool(_capture(["git", "status", "--porcelain"]).stdout.strip())


def _existing_pr_url() -> str | None:
    proc = _capture(["gh", "pr", "view", "--json", "url,state"])
    if proc.returncode != 0:
        return None
    data = json.loads(proc.stdout)
    if data.get("state") == "OPEN" and isinstance(data.get("url"), str):
        return str(data["url"])
    return None


def _parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sync", action="store_true", help="Run `make sync` before checks")
    parser.add_argument(
        "--full", action="store_true", help="Run `make check-full` instead of `make check-ai`"
    )
    parser.add_argument("--skip-check", action="store_true", help="Skip local validation checks")
    parser.add_argument("--commit", metavar="MSG", help="Stage all changes and commit with MSG")
    parser.add_argument(
        "--title", help="Pull request title (defaults to commit subject via --fill)"
    )
    parser.add_argument("--body", help="Pull request body (defaults to commit body via --fill)")
    parser.add_argument(
        "--no-auto-merge", action="store_true", help="Do not arm `gh pr merge --auto --squash`"
    )
    parser.add_argument("--dry-run", action="store_true", help="Print commands without executing")
    return parser.parse_args(argv)


def _commit_if_requested(commit_msg: str | None, *, dry_run: bool) -> int:
    if commit_msg:
        if not _working_tree_dirty():
            return 0
        if _run(["git", "add", "-A"], dry_run=dry_run) != 0:
            return 1
        return _run(["git", "commit", "-m", commit_msg], dry_run=dry_run)
    if _working_tree_dirty() and not dry_run:
        print(
            "ERROR: Working tree has uncommitted changes. Commit them or pass --commit MSG.",
            file=sys.stderr,
        )
        return 2
    return 0


def _ensure_pr(title: str | None, body: str | None, *, dry_run: bool) -> int:
    pr_url = None if dry_run else _existing_pr_url()
    if pr_url is not None:
        print(f"Using existing open PR: {pr_url}")
        return 0
    create_cmd = ["gh", "pr", "create"]
    if title:
        create_cmd.extend(["--title", title, "--body", body or ""])
    else:
        create_cmd.append("--fill")
    return _run(create_cmd, dry_run=dry_run)


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv)
    branch = _current_branch()
    if branch in {"main", "master", "HEAD"}:
        print(
            f"ERROR: Refusing to ship from '{branch}'. Create a topic branch first.",
            file=sys.stderr,
        )
        return 2

    env = os.environ.copy()
    env["QUIET"] = "1"

    if args.sync and _run(["make", "sync"], env=env, dry_run=args.dry_run) != 0:
        return 1
    if not args.skip_check:
        check_target = "check-full" if args.full else "check-ai"
        if _run(["make", check_target], env=env, dry_run=args.dry_run) != 0:
            return 1
    rc = _commit_if_requested(args.commit, dry_run=args.dry_run)
    if rc != 0:
        return rc
    if _run(["git", "push", "-u", "origin", branch], dry_run=args.dry_run) != 0:
        return 1
    if _ensure_pr(args.title, args.body, dry_run=args.dry_run) != 0:
        return 1
    if not args.no_auto_merge:
        return _run(["gh", "pr", "merge", "--auto", "--squash"], dry_run=args.dry_run)
    return 0


if __name__ == "__main__":
    sys.exit(main())
