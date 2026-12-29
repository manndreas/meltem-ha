"""Pure-stdlib helpers for GitHub Actions CI workflows."""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import tomllib
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Final

REPO_ROOT: Final = Path(__file__).resolve().parent.parent
DEFAULT_PYPROJECT_PATH: Final = REPO_ROOT / "pyproject.toml"
DEFAULT_LOCKFILE_PATH: Final = REPO_ROOT / "package-lock.json"

_RUFF_SPEC_RE: Final = re.compile(r"^ruff==[0-9A-Za-z._+-]+$")
_PLAYWRIGHT_VERSION_RE: Final = re.compile(r"^[0-9A-Za-z._+-]+$")
EXPECTED_JOBS: Final[tuple[str, ...]] = (
    "changes",
    "hassfest",
    "marketplace",
    "ruff",
    "frontend-js",
    "frontend-browser",
    "pytest",
)
_EXPECTED_SCOPES: Final[tuple[str, ...]] = (
    "ha_meta",
    "python",
    "docs_only_py",
    "frontend",
    "frontend_browser",
    "docs",
)
_VALID_SCOPE_VALUES: Final[frozenset[str]] = frozenset({"true", "false"})
_VALID_OTHER_RESULTS: Final[frozenset[str]] = frozenset({"success", "skipped"})


class CIHelperError(RuntimeError):
    """Error raised when a CI helper check or lookup fails."""


@dataclass(frozen=True, slots=True)
class GateEvaluation:
    """Outcome of evaluating the CI Gate job matrix."""

    status_lines: tuple[str, ...]
    errors: tuple[str, ...]

    @property
    def ok(self) -> bool:
        """Return True when all required checks passed with no errors."""
        return not self.errors


def _resolve_github_output(explicit: str | None) -> Path | None:
    raw = os.environ.get("GITHUB_OUTPUT", "") if explicit is None else explicit
    cleaned = raw.strip()
    return Path(cleaned) if cleaned else None


def emit_github_outputs(entries: Mapping[str, str], github_output: Path | None) -> None:
    """Write ``key=value`` lines to ``GITHUB_OUTPUT`` when configured and echo to stdout."""
    lines: list[str] = []
    for key, value in entries.items():
        if "\n" in key or "\r" in key or "\n" in value or "\r" in value:
            raise CIHelperError(f"Invalid newline in GitHub output entry {key!r}.")
        lines.append(f"{key}={value}")

    if github_output is not None:
        try:
            with github_output.open("a", encoding="utf-8") as handle:
                handle.write("\n".join(lines) + "\n")
        except OSError as exc:
            raise CIHelperError(f"Failed to write GITHUB_OUTPUT ({github_output}): {exc}") from exc

    for line in lines:
        print(line)


def resolve_ruff_spec(pyproject_path: Path = DEFAULT_PYPROJECT_PATH) -> str:
    """Return the pinned ``ruff==...`` requirement from ``[dependency-groups].dev``."""
    try:
        raw_text = pyproject_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise CIHelperError(f"Failed to read {pyproject_path}: {exc}") from exc

    try:
        data = tomllib.loads(raw_text)
    except tomllib.TOMLDecodeError as exc:
        raise CIHelperError(f"Failed to parse {pyproject_path}: {exc}") from exc

    dep_groups = data.get("dependency-groups")
    if not isinstance(dep_groups, dict):
        raise CIHelperError(f"Missing [dependency-groups] table in {pyproject_path}.")

    dev_deps = dep_groups.get("dev")
    if not isinstance(dev_deps, list):
        raise CIHelperError(f"Missing [dependency-groups].dev list in {pyproject_path}.")

    matches = [item for item in dev_deps if isinstance(item, str) and item.startswith("ruff==")]
    if not matches:
        raise CIHelperError(
            f"No pinned 'ruff==...' requirement found in [dependency-groups].dev ({pyproject_path})."
        )
    if len(matches) > 1:
        raise CIHelperError(
            f"Multiple 'ruff==...' requirements found in [dependency-groups].dev: {matches!r}."
        )

    spec = matches[0]
    if not _RUFF_SPEC_RE.fullmatch(spec):
        raise CIHelperError(f"Invalid ruff version pin {spec!r} in {pyproject_path}.")
    return spec


def resolve_playwright_version(lockfile_path: Path = DEFAULT_LOCKFILE_PATH) -> str:
    """Return the validated Playwright version from ``package-lock.json``."""
    try:
        raw_text = lockfile_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise CIHelperError(f"Failed to read {lockfile_path}: {exc}") from exc

    try:
        data: object = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise CIHelperError(f"Failed to parse {lockfile_path}: {exc}") from exc

    if not isinstance(data, dict):
        raise CIHelperError(f"Unexpected non-object JSON in {lockfile_path}.")

    packages = data.get("packages")
    if not isinstance(packages, dict):
        raise CIHelperError(f"Missing 'packages' object in {lockfile_path}.")

    pw_entry = packages.get("node_modules/playwright")
    if not isinstance(pw_entry, dict):
        raise CIHelperError(f"Missing 'node_modules/playwright' entry in {lockfile_path}.")

    version = pw_entry.get("version")
    if not isinstance(version, str) or not _PLAYWRIGHT_VERSION_RE.fullmatch(version):
        raise CIHelperError(
            f"Missing or invalid Playwright version {version!r} in {lockfile_path}."
        )
    return version


def _parse_repo_private(raw_value: str) -> bool:
    normalized = raw_value.strip().lower()
    if normalized == "true":
        return True
    if normalized in {"false", ""}:
        return False
    raise CIHelperError(
        f"Invalid REPO_PRIVATE value {raw_value!r}; expected 'true', 'false', or empty."
    )


def _evaluate_changes_scopes(
    needs: Mapping[str, object],
    outputs: Mapping[str, object],
    *,
    repo_private: bool,
    already_missing: frozenset[str] = frozenset(),
) -> list[str]:
    errors: list[str] = []
    for scope in _EXPECTED_SCOPES:
        value = outputs.get(scope)
        if not isinstance(value, str) or value not in _VALID_SCOPE_VALUES:
            errors.append(f"Missing or invalid changes output '{scope}': {value!r}")

    must_run: dict[str, bool] = {
        "hassfest": outputs.get("ha_meta") == "true",
        "marketplace": outputs.get("ha_meta") == "true" and not repo_private,
        "ruff": outputs.get("python") == "true",
        "pytest": outputs.get("python") == "true" or outputs.get("docs_only_py") == "true",
        "frontend-js": outputs.get("frontend") == "true" or outputs.get("docs") == "true",
        "frontend-browser": outputs.get("frontend_browser") == "true",
    }
    for job, required in must_run.items():
        if not required:
            continue
        if job in already_missing:
            continue
        job_data = needs.get(job)
        if not isinstance(job_data, dict):
            errors.append(f"Required job '{job}' is missing from NEEDS_JSON.")
            continue
        result = job_data.get("result")
        if result != "success":
            errors.append(f"Required job '{job}' did not succeed (result={result!r}).")
    return errors


def evaluate_gate(
    needs_json: str,
    *,
    repo_private: bool = False,
    expected_jobs: Sequence[str] = EXPECTED_JOBS,
) -> GateEvaluation:
    """Validate GitHub Actions ``needs`` payload for the CI Gate job."""
    if not needs_json.strip():
        raise CIHelperError("NEEDS_JSON is required (pass --needs-json or set NEEDS_JSON).")

    try:
        parsed: object = json.loads(needs_json)
    except json.JSONDecodeError as exc:
        raise CIHelperError(f"Failed to parse NEEDS_JSON: {exc}") from exc

    if not isinstance(parsed, dict):
        raise CIHelperError("NEEDS_JSON must decode to a JSON object.")

    changes = parsed.get("changes")
    if not isinstance(changes, dict):
        raise CIHelperError("Missing or malformed 'changes' job in NEEDS_JSON.")

    status_lines: list[str] = []
    errors: list[str] = []
    expected_set = frozenset(expected_jobs)
    missing_jobs = [job for job in expected_jobs if job not in parsed]
    if missing_jobs:
        errors.append(f"Missing expected job(s) in NEEDS_JSON: {', '.join(missing_jobs)}.")
    unexpected_jobs = sorted(name for name in parsed if name not in expected_set)
    if unexpected_jobs:
        errors.append(f"Unexpected job(s) in NEEDS_JSON: {', '.join(unexpected_jobs)}.")

    for name, data in parsed.items():
        if not isinstance(data, dict) or not isinstance(data.get("result"), str):
            errors.append(f"Malformed job entry '{name}' in NEEDS_JSON.")
            continue
        result = data["result"]
        status_lines.append(f"{name}: {result}")
        if name == "changes":
            if result != "success":
                errors.append(f"Required job 'changes' did not succeed (result={result!r}).")
        elif result not in _VALID_OTHER_RESULTS:
            errors.append(f"Job '{name}' finished with unexpected result {result!r}.")

    if changes.get("result") == "success":
        raw_outputs = changes.get("outputs")
        if raw_outputs is None:
            outputs: Mapping[str, object] = {}
        elif isinstance(raw_outputs, dict):
            outputs = raw_outputs
        else:
            errors.append(f"Malformed 'changes.outputs' value: {raw_outputs!r}.")
            outputs = {}
        errors.extend(
            _evaluate_changes_scopes(
                parsed,
                outputs,
                repo_private=repo_private,
                already_missing=frozenset(missing_jobs),
            )
        )

    return GateEvaluation(status_lines=tuple(status_lines), errors=tuple(errors))


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)

    ruff_parser = subparsers.add_parser(
        "ruff-spec",
        help="Print the pinned ruff==... requirement from pyproject.toml.",
    )
    ruff_parser.add_argument(
        "--pyproject",
        type=Path,
        default=DEFAULT_PYPROJECT_PATH,
        help="Path to pyproject.toml (default: repository pyproject.toml).",
    )

    pw_parser = subparsers.add_parser(
        "playwright-version",
        help="Resolve and validate the Playwright version from package-lock.json.",
    )
    pw_parser.add_argument(
        "--lockfile",
        type=Path,
        default=DEFAULT_LOCKFILE_PATH,
        help="Path to package-lock.json (default: repository package-lock.json).",
    )
    pw_parser.add_argument(
        "--github-output",
        default=None,
        help="Path to write version=<ver> (defaults to $GITHUB_OUTPUT when set, else stdout).",
    )

    gate_parser = subparsers.add_parser(
        "verify-gate",
        help="Verify the GitHub Actions CI Gate needs payload.",
    )
    gate_parser.add_argument(
        "--needs-json",
        default=None,
        help="JSON string of GitHub Actions needs context (defaults to $NEEDS_JSON).",
    )
    gate_parser.add_argument(
        "--repo-private",
        default=None,
        help="Whether the repository is private ('true'/'false', defaults to $REPO_PRIVATE).",
    )
    return parser


def _dispatch(args: argparse.Namespace) -> int:
    command = str(args.command)
    if command == "ruff-spec":
        print(resolve_ruff_spec(args.pyproject))
        return 0

    if command == "playwright-version":
        version = resolve_playwright_version(args.lockfile)
        emit_github_outputs({"version": version}, _resolve_github_output(args.github_output))
        return 0

    if command == "verify-gate":
        needs_json = (
            os.environ.get("NEEDS_JSON", "") if args.needs_json is None else str(args.needs_json)
        )
        raw_private = (
            os.environ.get("REPO_PRIVATE", "")
            if args.repo_private is None
            else str(args.repo_private)
        )
        repo_private = _parse_repo_private(raw_private)
        evaluation = evaluate_gate(needs_json, repo_private=repo_private)
        for line in evaluation.status_lines:
            print(line)
        for err in evaluation.errors:
            print(f"::error::{err}")
        return 0 if evaluation.ok else 1

    raise CIHelperError(f"Unknown command: {command}")


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for CI helper subcommands."""
    parser = _build_parser()
    args = parser.parse_args(argv)
    try:
        return _dispatch(args)
    except CIHelperError as exc:
        print(f"::error::{exc}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
