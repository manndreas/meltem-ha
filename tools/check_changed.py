"""Run only the local CI checks affected by branch and working-tree changes."""

from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent

_GLOBAL_RE = re.compile(
    r"^(\.github/workflows/ci\.yml|pyproject\.toml|uv\.lock|package\.json|package-lock\.json|Makefile)$"
)
_PYTHON_RE = re.compile(
    r"^(custom_components/|tests/|tools/|\.github/.*\.ya?ml$|hacs\.json$|CHANGELOG\.md$)"
)
_FRONTEND_RE = re.compile(
    r"^(frontend/|vitest\.config\.ts$|biome\.json$|tsconfig\.json$|"
    r"custom_components/meltem_ventilation/frontend/|"
    r"custom_components/meltem_ventilation/strings\.json$|"
    r"custom_components/meltem_ventilation/translations/|"
    r"custom_components/meltem_ventilation/locale/|"
    r"tools/generate_ws_types\.py$|tools/sync_translations\.py$)"
)
_BROWSER_RE = re.compile(
    r"^(frontend/src/|frontend/tests/browser/|vitest\.browser\.config\.ts$|"
    r"custom_components/meltem_ventilation/frontend/schemas\.py$|"
    r"custom_components/meltem_ventilation/locale/|"
    r"custom_components/meltem_ventilation/strings\.json$)"
)
_DOCS_RE = re.compile(r"(\.md$|^\.markdownlint-cli2\.jsonc$)")


def _git_lines(*args: str) -> list[str]:
    proc = subprocess.run(
        ["git", *args],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        return []
    return [line.strip() for line in proc.stdout.splitlines() if line.strip()]


def collect_changed_files(base: str) -> list[str]:
    """Return sorted unique changed paths across branch commits and working tree."""
    files: set[str] = set()
    merge_base = _git_lines("merge-base", "HEAD", base)
    if merge_base:
        files.update(_git_lines("diff", "--name-only", f"{merge_base[0]}...HEAD"))
    files.update(_git_lines("diff", "--name-only", "HEAD"))
    files.update(_git_lines("ls-files", "--others", "--exclude-standard"))
    return sorted(files)


def select_targets(changed: list[str], *, include_browser: bool, quiet: bool) -> list[str]:
    """Map changed file paths to the ordered Makefile targets to run."""
    if not changed:
        return []
    if any(_GLOBAL_RE.search(path) for path in changed):
        if include_browser:
            return ["check-full"]
        return ["check-ai" if quiet else "check"]

    targets: list[str] = ["hygiene"]
    has_python = any(_PYTHON_RE.search(path) for path in changed)
    has_frontend = any(_FRONTEND_RE.search(path) for path in changed)
    has_browser = include_browser and any(_BROWSER_RE.search(path) for path in changed)
    has_docs = any(_DOCS_RE.search(path) for path in changed)

    if has_python:
        targets.extend(["lint", "mypy"])
    if has_frontend:
        targets.extend(["i18n-check", "js-check"])
    if has_docs:
        targets.append("docs-lint")
    if has_python:
        targets.append("test")
    if has_browser:
        targets.append("test-browser")
    return targets


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="main", help="Base ref to diff against (default: main)")
    parser.add_argument("--quiet", action="store_true", help="Enable compact AI-friendly output")
    parser.add_argument("--browser", action="store_true", help="Include Chromium browser tests")
    args = parser.parse_args(argv)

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
