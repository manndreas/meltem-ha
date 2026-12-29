"""Single source of truth for repository hygiene, CI change filters, and local checks."""

from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Final

REPO_ROOT: Final = Path(__file__).resolve().parent.parent
_EXIT_USAGE: Final = 2
_EXIT_NOT_FOUND: Final = 127
_MAX_REPORTED_HYGIENE_ITEMS: Final = 10

_GLOBAL_RE: Final = re.compile(
    r"^(\.github/workflows/ci\.yml|pyproject\.toml|uv\.lock|"
    r"package\.json|package-lock\.json|Makefile|tools/check_changed\.py|tools/ci_helpers\.py)$"
)
_HA_META_RE: Final = re.compile(r"^(custom_components/|blueprints/|hacs\.json$|README\.md$)")
_PYTHON_RE: Final = re.compile(
    r"^(blueprints/|custom_components/|tests/|tools/|\.github/.*\.ya?ml$|hacs\.json$|CHANGELOG\.md$)"
)
_FRONTEND_RE: Final = re.compile(
    r"^(frontend/|vitest\.(?:browser\.)?config\.ts$|biome\.json$|tsconfig\.json$|"
    r"custom_components/meltem_ventilation/frontend/|"
    r"custom_components/meltem_ventilation/strings\.json$|"
    r"custom_components/meltem_ventilation/translations/|"
    r"custom_components/meltem_ventilation/locale/|"
    r"tools/generate_ws_types\.py$|tools/sync_translations\.py$)|\.m?js$"
)
_BROWSER_RE: Final = re.compile(
    r"^(frontend/src/|frontend/tests/(?:browser|helpers)/|"
    r"vitest\.browser\.config\.ts$|tsconfig\.json$|"
    r"custom_components/meltem_ventilation/frontend/schemas\.py$|"
    r"custom_components/meltem_ventilation/locale/|"
    r"custom_components/meltem_ventilation/strings\.json$)"
)
_DOCS_RE: Final = re.compile(r"(\.md$|^\.markdownlint-cli2\.jsonc$)")
_UI_SCREENSHOT_RE: Final = re.compile(
    r"^(frontend/src/|"
    r"custom_components/meltem_ventilation/frontend/"
    r"(dashboard|panel|_widget_common|widgets(?:_[a-z0-9_]+)?)\.py$|"
    r"custom_components/meltem_ventilation/locale/|"
    r"custom_components/meltem_ventilation/strings\.json$)"
)
_SCREENSHOTS_RE: Final = re.compile(r"^docs/images/screenshots/")

_SCOPE_PATTERNS: Final[tuple[tuple[str, re.Pattern[str]], ...]] = (
    ("ha_meta", _HA_META_RE),
    ("python", _PYTHON_RE),
    ("frontend", _FRONTEND_RE),
    ("frontend_browser", _BROWSER_RE),
    ("docs", _DOCS_RE),
)
_SCOPE_ORDER: Final[tuple[str, ...]] = tuple(name for name, _ in _SCOPE_PATTERNS)
_WORKFLOW_USES_RE: Final = re.compile(r"^\s*(?:-\s*)?uses:\s*['\"]?([^'\"#\s]+)['\"]?")
_PINNED_ACTION_RE: Final = re.compile(r"^[^@]+@[0-9a-f]{40}$")


class GitCommandError(RuntimeError):
    """Error raised when a git subprocess fails or cannot be executed."""

    def __init__(self, message: str, *, returncode: int = 1) -> None:
        super().__init__(message)
        self.returncode = returncode


@dataclass(frozen=True, slots=True)
class _Options:
    """Parsed CLI options for ``tools.check_changed``."""

    base: str
    quiet: bool
    browser: bool
    dry_run: bool
    hygiene: bool
    github_outputs: bool
    screenshot_staleness: bool
    event_name: str
    base_sha: str
    head_sha: str


def _normalize_path(path: str) -> str:
    """Normalize repo-relative paths to forward slashes without leading ``./``."""
    normalized = path.replace("\\", "/")
    while normalized.startswith("./"):
        normalized = normalized[2:]
    return normalized


def _validate_git_ref(ref: str, *, label: str) -> str:
    """Validate and return a trimmed git ref/SHA that cannot inject git CLI options."""
    cleaned = ref.strip()
    if not cleaned:
        raise ValueError(f"{label} must not be empty")
    if cleaned.startswith("-"):
        raise ValueError(f"{label} must not start with '-': {cleaned!r}")
    if any(ch.isspace() or ord(ch) < 0x20 or ord(ch) == 0x7F for ch in cleaned):
        raise ValueError(f"{label} contains invalid whitespace or control characters: {cleaned!r}")
    return cleaned


def _run_git(
    args: Sequence[str],
    *,
    repo_root: Path = REPO_ROOT,
) -> subprocess.CompletedProcess[str]:
    try:
        return subprocess.run(
            ["git", *args],
            cwd=repo_root,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )
    except FileNotFoundError as exc:
        raise GitCommandError(
            "Required command not found: git", returncode=_EXIT_NOT_FOUND
        ) from exc
    except OSError as exc:
        raise GitCommandError(f"Failed to execute git: {exc}") from exc


def _git_output(*args: str, repo_root: Path = REPO_ROOT) -> str:
    proc = _run_git(args, repo_root=repo_root)
    if proc.returncode != 0:
        detail = proc.stderr.strip() or proc.stdout.strip()
        cmd = " ".join(["git", *args])
        suffix = f": {detail}" if detail else ""
        raise GitCommandError(f"{cmd} failed (exit code {proc.returncode}){suffix}")
    return proc.stdout


def _git_nul_paths(*args: str, repo_root: Path = REPO_ROOT) -> list[str]:
    stdout = _git_output(*args, repo_root=repo_root)
    return [entry for entry in stdout.split("\x00") if entry]


def _git_diff_names(*args: str, repo_root: Path) -> list[str]:
    return _git_nul_paths(
        "diff", "--name-only", "--no-renames", "-z", *args, "--", repo_root=repo_root
    )


def collect_changed_files(base: str, *, repo_root: Path = REPO_ROOT) -> list[str]:
    """Return sorted unique changed paths across branch commits, index, and working tree."""
    base_ref = _validate_git_ref(base, label="base ref")
    merge_base_lines = _git_output("merge-base", "HEAD", base_ref, repo_root=repo_root).splitlines()
    merge_base = merge_base_lines[0].strip() if merge_base_lines else ""
    if not merge_base:
        raise GitCommandError(f"git merge-base HEAD {base_ref} returned empty output")

    files: set[str] = set()
    files.update(_git_diff_names(merge_base, "HEAD", repo_root=repo_root))
    files.update(_git_diff_names("HEAD", repo_root=repo_root))
    files.update(_git_diff_names("--cached", "HEAD", repo_root=repo_root))
    files.update(
        _git_nul_paths("ls-files", "-z", "--others", "--exclude-standard", repo_root=repo_root)
    )
    return sorted(files)


def collect_pr_files(base_sha: str, head_sha: str, *, repo_root: Path = REPO_ROOT) -> list[str]:
    """Return sorted changed paths between a pull request's base and head commits."""
    base = base_sha.strip()
    head = head_sha.strip()
    if not base or not head:
        return []
    base = _validate_git_ref(base, label="base SHA")
    head = _validate_git_ref(head, label="head SHA")
    return sorted(set(_git_diff_names(f"{base}...{head}", repo_root=repo_root)))


def _format_sample(items: Sequence[str], *, limit: int = _MAX_REPORTED_HYGIENE_ITEMS) -> str:
    shown = list(items[:limit])
    extra = len(items) - len(shown)
    if extra > 0:
        return f"{shown} (+{extra} more)"
    return str(shown)


def _check_unpinned_actions(workflows_dir: Path, repo_root: Path) -> list[str]:
    """Return workflow action references that are not pinned to a 40-char commit SHA."""
    unpinned: list[str] = []
    if not workflows_dir.is_dir():
        return unpinned
    workflow_files = sorted(
        p
        for p in workflows_dir.iterdir()
        if p.is_file() and not p.is_symlink() and p.suffix.lower() in {".yml", ".yaml"}
    )
    for wf in workflow_files:
        rel = wf.relative_to(repo_root).as_posix()
        try:
            content = wf.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as exc:
            unpinned.append(f"{rel} (unreadable: {exc})")
            continue
        for lineno, line in enumerate(content.splitlines(), start=1):
            match = _WORKFLOW_USES_RE.match(line)
            if not match:
                continue
            ref = match.group(1)
            if ref.startswith("./"):
                continue
            if not _PINNED_ACTION_RE.match(ref):
                unpinned.append(f"{rel}:{lineno} ({ref})")
    return unpinned


def _check_executable_bits(repo_root: Path) -> list[str]:
    """Return hygiene errors for tracked executable files that lack a shebang."""
    try:
        stdout = _git_output("ls-files", "-s", "-z", repo_root=repo_root)
    except GitCommandError as exc:
        return [str(exc)]

    bad_exec: list[str] = []
    for entry in stdout.split("\x00"):
        if not entry:
            continue
        meta, sep, rel_path = entry.partition("\t")
        if not sep or not rel_path:
            continue
        mode = meta.split(" ", 1)[0]
        if mode != "100755":
            continue
        full_path = repo_root / rel_path
        if full_path.is_symlink() or not full_path.is_file():
            continue
        try:
            with full_path.open("rb") as handle:
                has_shebang = handle.read(2) == b"#!"
        except OSError as exc:
            bad_exec.append(f"{rel_path} (unreadable: {exc})")
            continue
        if not has_shebang:
            bad_exec.append(rel_path)

    if bad_exec:
        return [f"Unexpected executable bit on tracked files: {_format_sample(bad_exec)}"]
    return []


def check_hygiene(repo_root: Path = REPO_ROOT) -> list[str]:
    """Return repository hygiene errors (CodeQL, workflow SHA pins, executable bits)."""
    errors: list[str] = []
    workflows_dir = repo_root / ".github" / "workflows"
    codeql_path = workflows_dir / "codeql.yml"
    if not codeql_path.is_file() or codeql_path.is_symlink():
        errors.append("CodeQL workflow is missing")

    unpinned = _check_unpinned_actions(workflows_dir, repo_root)
    if unpinned:
        errors.append(
            f"Unpinned GitHub Actions (pin to a 40-char commit SHA): {_format_sample(unpinned)}"
        )

    errors.extend(_check_executable_bits(repo_root))
    return errors


def classify_changes(
    changed: Sequence[str],
    *,
    event_name: str = "pull_request",
) -> dict[str, bool]:
    """Classify changed paths into CI job scopes."""
    normalized = [_normalize_path(path) for path in changed]
    if (
        event_name != "pull_request"
        or not normalized
        or any(_GLOBAL_RE.search(path) for path in normalized)
    ):
        return dict.fromkeys(_SCOPE_ORDER, True)

    return {
        scope: any(pattern.search(path) for path in normalized)
        for scope, pattern in _SCOPE_PATTERNS
    }


def stale_screenshot_files(changed: Sequence[str]) -> list[str]:
    """Return changed UI/locale files when README screenshots were not updated alongside them."""
    normalized = [_normalize_path(path) for path in changed]
    if any(_SCREENSHOTS_RE.search(path) for path in normalized):
        return []
    return [path for path in normalized if _UI_SCREENSHOT_RE.search(path)]


def select_targets(
    changed: Sequence[str],
    *,
    include_browser: bool,
    quiet: bool,
) -> list[str]:
    """Map changed file paths to the ordered Makefile targets to run."""
    normalized = [_normalize_path(path) for path in changed]
    if not normalized:
        return []
    if any(_GLOBAL_RE.search(path) for path in normalized):
        if include_browser:
            return ["check-full"]
        return ["check-ai" if quiet else "check"]

    scopes = classify_changes(normalized)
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


def _resolve_ci_changed(options: _Options) -> list[str]:
    if options.event_name != "pull_request":
        return []
    base_sha = options.base_sha.strip()
    head_sha = options.head_sha.strip()
    if bool(base_sha) != bool(head_sha):
        raise ValueError("--base-sha and --head-sha must either both be provided or both omitted")
    if base_sha and head_sha:
        return collect_pr_files(base_sha, head_sha)
    return collect_changed_files(options.base)


def _emit_github_outputs(scopes: Mapping[str, bool]) -> None:
    lines = [f"{key}={'true' if scopes[key] else 'false'}" for key in _SCOPE_ORDER]
    output_path = os.environ.get("GITHUB_OUTPUT", "").strip()
    if output_path:
        with Path(output_path).open("a", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n")
    for line in lines:
        print(line)


def _emit_screenshot_staleness(changed: Sequence[str]) -> None:
    ui_changed = stale_screenshot_files(changed)
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY", "").strip()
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


def _run_make(targets: Sequence[str], *, quiet: bool) -> int:
    env = os.environ.copy()
    if quiet:
        env["QUIET"] = "1"
    try:
        proc = subprocess.run(["make", *targets], cwd=REPO_ROOT, env=env, check=False)
    except FileNotFoundError:
        print("ERROR: Required command not found: make", file=sys.stderr)
        return _EXIT_NOT_FOUND
    except OSError as exc:
        print(f"ERROR: Failed to execute make: {exc}", file=sys.stderr)
        return 1
    return proc.returncode


def _parse_args(argv: Sequence[str] | None) -> _Options:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="main", help="Base ref to diff against (default: main)")
    parser.add_argument("--quiet", action="store_true", help="Enable compact AI-friendly output")
    parser.add_argument("--browser", action="store_true", help="Include Chromium browser tests")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print detected changed files and selected make targets without running make.",
    )
    mode_group = parser.add_mutually_exclusive_group()
    mode_group.add_argument(
        "--hygiene",
        action="store_true",
        help=(
            "Run repository hygiene checks "
            "(CodeQL workflow, action SHA pins, executable bits) and exit."
        ),
    )
    mode_group.add_argument(
        "--github-outputs",
        action="store_true",
        help="Classify changed paths and write CI job scope booleans to GITHUB_OUTPUT.",
    )
    mode_group.add_argument(
        "--screenshot-staleness",
        action="store_true",
        help="Emit a non-blocking GitHub notice/summary when UI/locale changed without screenshots.",
    )
    parser.add_argument("--event-name", default="pull_request", help="GitHub Actions event name.")
    parser.add_argument("--base-sha", default="", help="Pull request base commit SHA.")
    parser.add_argument("--head-sha", default="", help="Pull request head commit SHA.")
    ns = parser.parse_args(argv)
    return _Options(
        base=str(ns.base),
        quiet=bool(ns.quiet),
        browser=bool(ns.browser),
        dry_run=bool(ns.dry_run),
        hygiene=bool(ns.hygiene),
        github_outputs=bool(ns.github_outputs),
        screenshot_staleness=bool(ns.screenshot_staleness),
        event_name=str(ns.event_name),
        base_sha=str(ns.base_sha),
        head_sha=str(ns.head_sha),
    )


def _dispatch(options: _Options) -> int:
    if options.hygiene:
        errors = check_hygiene()
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1 if errors else 0

    if options.github_outputs:
        changed = _resolve_ci_changed(options)
        _emit_github_outputs(classify_changes(changed, event_name=options.event_name))
        return 0

    if options.screenshot_staleness:
        if options.event_name == "pull_request":
            _emit_screenshot_staleness(_resolve_ci_changed(options))
        return 0

    quiet = options.quiet or os.environ.get("QUIET") == "1"
    changed = collect_changed_files(options.base)
    targets = select_targets(changed, include_browser=options.browser, quiet=quiet)
    if not targets:
        print(f"No changed files relative to {options.base}; nothing to check.")
        return 0

    if options.dry_run:
        quiet_prefix = "QUIET=1 " if quiet else ""
        print(
            f"[dry-run] Changed files ({len(changed)}): "
            f"would run {quiet_prefix}make {' '.join(targets)}"
        )
        for path in changed:
            print(f"  {path}")
        return 0

    print(f"Changed files ({len(changed)}): running make {' '.join(targets)}", flush=True)
    return _run_make(targets, quiet=quiet)


def main(argv: Sequence[str] | None = None) -> int:
    options = _parse_args(argv)
    try:
        return _dispatch(options)
    except ValueError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return _EXIT_USAGE
    except GitCommandError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return exc.returncode
    except OSError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
