"""Single source of truth for repository hygiene, CI change filters, and local checks."""

from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent

_GLOBAL_RE = re.compile(
    r"^(\.github/workflows/ci\.yml|pyproject\.toml|uv\.lock|"
    r"package\.json|package-lock\.json|Makefile|tools/check_changed\.py)$"
)
_HA_META_RE = re.compile(r"^(custom_components/|hacs\.json$|README\.md$)")
_PYTHON_RE = re.compile(
    r"^(custom_components/|tests/|tools/|\.github/.*\.ya?ml$|hacs\.json$|CHANGELOG\.md$)"
)
_FRONTEND_RE = re.compile(
    r"^(frontend/|vitest\.(?:browser\.)?config\.ts$|biome\.json$|tsconfig\.json$|"
    r"custom_components/meltem_ventilation/frontend/|"
    r"custom_components/meltem_ventilation/strings\.json$|"
    r"custom_components/meltem_ventilation/translations/|"
    r"custom_components/meltem_ventilation/locale/|"
    r"tools/generate_ws_types\.py$|tools/sync_translations\.py$)"
)
_BROWSER_RE = re.compile(
    r"^(frontend/src/|frontend/tests/(?:browser|helpers)/|vitest\.browser\.config\.ts$|"
    r"custom_components/meltem_ventilation/frontend/schemas\.py$|"
    r"custom_components/meltem_ventilation/locale/|"
    r"custom_components/meltem_ventilation/strings\.json$)"
)
_DOCS_RE = re.compile(r"(\.md$|^\.markdownlint-cli2\.jsonc$)")
_UI_SCREENSHOT_RE = re.compile(
    r"^(frontend/src/|"
    r"custom_components/meltem_ventilation/frontend/"
    r"(dashboard|panel|_widget_common|widgets(?:_[a-z]+)?)\.py$|"
    r"custom_components/meltem_ventilation/locale/|"
    r"custom_components/meltem_ventilation/strings\.json$)"
)
_SCREENSHOTS_RE = re.compile(r"^docs/images/screenshots/")

_SCOPE_ORDER = ("ha_meta", "python", "frontend", "frontend_browser", "docs")
_WORKFLOW_USES_RE = re.compile(r"^\s*(?:-\s*)?uses:\s*['\"]?([^'\"#\s]+)['\"]?")
_PINNED_ACTION_RE = re.compile(r"^[^@]+@[0-9a-f]{40}$")


def _git_lines(*args: str, repo_root: Path = REPO_ROOT) -> list[str]:
    proc = subprocess.run(
        ["git", *args],
        cwd=repo_root,
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        return []
    return [line.strip() for line in proc.stdout.splitlines() if line.strip()]


def collect_changed_files(base: str, *, repo_root: Path = REPO_ROOT) -> list[str]:
    """Return sorted unique changed paths across branch commits and working tree."""
    files: set[str] = set()
    merge_base = _git_lines("merge-base", "HEAD", base, repo_root=repo_root)
    if merge_base:
        files.update(
            _git_lines("diff", "--name-only", f"{merge_base[0]}...HEAD", repo_root=repo_root)
        )
    files.update(_git_lines("diff", "--name-only", "HEAD", repo_root=repo_root))
    files.update(_git_lines("ls-files", "--others", "--exclude-standard", repo_root=repo_root))
    return sorted(files)


def collect_pr_files(base_sha: str, head_sha: str, *, repo_root: Path = REPO_ROOT) -> list[str]:
    """Return sorted changed paths between a pull request's base and head commits."""
    if not base_sha or not head_sha:
        return []
    return sorted(
        set(_git_lines("diff", "--name-only", f"{base_sha}...{head_sha}", repo_root=repo_root))
    )


def _check_unpinned_actions(workflows_dir: Path, repo_root: Path) -> list[str]:
    """Return workflow action references that are not pinned to a 40-char commit SHA."""
    unpinned: list[str] = []
    if not workflows_dir.is_dir():
        return unpinned
    for wf in sorted(p for p in workflows_dir.iterdir() if p.suffix in {".yml", ".yaml"}):
        rel = wf.relative_to(repo_root).as_posix()
        for lineno, line in enumerate(wf.read_text(encoding="utf-8").splitlines(), start=1):
            match = _WORKFLOW_USES_RE.match(line)
            if not match:
                continue
            ref = match.group(1)
            if ref.startswith("./"):
                continue
            if not _PINNED_ACTION_RE.match(ref):
                unpinned.append(f"{rel}:{lineno} ({ref})")
    return unpinned


def check_hygiene(repo_root: Path = REPO_ROOT) -> list[str]:
    """Return repository hygiene errors (CodeQL, workflow SHA pins, executable bits)."""
    errors: list[str] = []
    workflows_dir = repo_root / ".github" / "workflows"
    if not (workflows_dir / "codeql.yml").is_file():
        errors.append("CodeQL workflow is missing")

    unpinned = _check_unpinned_actions(workflows_dir, repo_root)
    if unpinned:
        errors.append(f"Unpinned GitHub Actions (pin to a 40-char commit SHA): {unpinned[:10]}")

    proc = subprocess.run(
        ["git", "ls-files", "-s"],
        cwd=repo_root,
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        errors.append(f"git ls-files -s failed with exit code {proc.returncode}")
        return errors

    bad_exec: list[str] = []
    for line in proc.stdout.splitlines():
        mode, _oid, rest = line.split(" ", 2)
        _stage, rel_path = rest.split("\t", 1)
        if mode == "100755":
            full_path = repo_root / rel_path
            if full_path.is_file() and not full_path.read_bytes().startswith(b"#!"):
                bad_exec.append(rel_path)
    if bad_exec:
        errors.append(f"Unexpected executable bit on tracked files: {bad_exec[:10]}")
    return errors


def classify_changes(
    changed: list[str],
    *,
    event_name: str = "pull_request",
) -> dict[str, bool]:
    """Classify changed paths into CI job scopes."""
    if (
        event_name != "pull_request"
        or not changed
        or any(_GLOBAL_RE.search(path) for path in changed)
    ):
        return dict.fromkeys(_SCOPE_ORDER, True)

    return {
        "ha_meta": any(_HA_META_RE.search(path) for path in changed),
        "python": any(_PYTHON_RE.search(path) for path in changed),
        "frontend": any(_FRONTEND_RE.search(path) for path in changed),
        "frontend_browser": any(_BROWSER_RE.search(path) for path in changed),
        "docs": any(_DOCS_RE.search(path) for path in changed),
    }


def stale_screenshot_files(changed: list[str]) -> list[str]:
    """Return changed UI/locale files when README screenshots were not updated alongside them."""
    if any(_SCREENSHOTS_RE.search(path) for path in changed):
        return []
    return [path for path in changed if _UI_SCREENSHOT_RE.search(path)]


def select_targets(changed: list[str], *, include_browser: bool, quiet: bool) -> list[str]:
    """Map changed file paths to the ordered Makefile targets to run."""
    if not changed:
        return []
    if any(_GLOBAL_RE.search(path) for path in changed):
        if include_browser:
            return ["check-full"]
        return ["check-ai" if quiet else "check"]

    scopes = classify_changes(changed)
    targets: list[str] = ["hygiene"]
    if scopes["python"]:
        targets.extend(["lint", "mypy"])
    if scopes["frontend"]:
        targets.extend(["i18n-check", "js-check"])
    if scopes["docs"]:
        targets.append("docs-lint")
    if scopes["python"]:
        targets.append("test")
    if include_browser and scopes["frontend_browser"]:
        targets.append("test-browser")
    return targets


def _resolve_ci_changed(args: argparse.Namespace) -> list[str]:
    if args.event_name != "pull_request":
        return []
    if args.base_sha and args.head_sha:
        return collect_pr_files(args.base_sha, args.head_sha)
    return collect_changed_files(args.base)


def _emit_github_outputs(scopes: dict[str, bool]) -> None:
    lines = [f"{key}={'true' if scopes[key] else 'false'}" for key in _SCOPE_ORDER]
    output_path = os.environ.get("GITHUB_OUTPUT")
    if output_path:
        with Path(output_path).open("a", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n")
    for line in lines:
        print(line)


def _emit_screenshot_staleness(changed: list[str]) -> None:
    ui_changed = stale_screenshot_files(changed)
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if ui_changed:
        print(
            "::notice title=Screenshots may be stale::UI, dashboard, or locale files changed "
            "without updating docs/images/screenshots/. Run `make screenshots` if visible UI changed."
        )
        summary = (
            "### Screenshots May Be Stale (Non-Blocking Hint)\n\n"
            "This PR modifies frontend, dashboard, or locale files without touching "
            "`docs/images/screenshots/`.\n"
            "If the visible UI changed noticeably, refresh the light/dark screenshots with "
            "`make screenshots`.\n\n"
            "<details><summary>Changed UI / locale files</summary>\n\n"
            "```text\n" + "\n".join(ui_changed) + "\n```\n"
            "</details>\n"
        )
    else:
        summary = "Screenshot staleness check: no unreflected UI/locale changes detected.\n"

    if summary_path:
        with Path(summary_path).open("a", encoding="utf-8") as handle:
            handle.write(summary)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="main", help="Base ref to diff against (default: main)")
    parser.add_argument("--quiet", action="store_true", help="Enable compact AI-friendly output")
    parser.add_argument("--browser", action="store_true", help="Include Chromium browser tests")
    parser.add_argument(
        "--hygiene",
        action="store_true",
        help="Run repository hygiene checks (CodeQL workflow and executable bits) and exit.",
    )
    parser.add_argument(
        "--github-outputs",
        action="store_true",
        help="Classify changed paths and write CI job scope booleans to GITHUB_OUTPUT.",
    )
    parser.add_argument(
        "--screenshot-staleness",
        action="store_true",
        help="Emit a non-blocking GitHub notice/summary when UI/locale changed without screenshots.",
    )
    parser.add_argument("--event-name", default="pull_request", help="GitHub Actions event name.")
    parser.add_argument("--base-sha", default="", help="Pull request base commit SHA.")
    parser.add_argument("--head-sha", default="", help="Pull request head commit SHA.")
    args = parser.parse_args(argv)

    if args.hygiene:
        errors = check_hygiene()
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1 if errors else 0

    if args.github_outputs:
        changed = _resolve_ci_changed(args)
        _emit_github_outputs(classify_changes(changed, event_name=args.event_name))
        return 0

    if args.screenshot_staleness:
        if args.event_name == "pull_request":
            _emit_screenshot_staleness(_resolve_ci_changed(args))
        return 0

    quiet = args.quiet or os.environ.get("QUIET") == "1"
    changed = collect_changed_files(args.base)
    targets = select_targets(changed, include_browser=args.browser, quiet=quiet)
    if not targets:
        print(f"No changed files relative to {args.base}; nothing to check.")
        return 0

    print(f"Changed files ({len(changed)}): running make {' '.join(targets)}")
    env = os.environ.copy()
    if quiet:
        env["QUIET"] = "1"
    proc = subprocess.run(["make", *targets], cwd=REPO_ROOT, env=env, check=False)
    return proc.returncode


if __name__ == "__main__":
    sys.exit(main())
