"""Pure-stdlib helpers for GitHub Actions release workflows and local dry-runs."""

from __future__ import annotations

import argparse
import contextlib
import hashlib
import io
import json
import os
import re
import stat
import subprocess
import sys
import tempfile
import time
import zipfile
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Final, Literal

from tools._atomic_io import write_bytes_atomic, write_text_atomic

REPO_ROOT: Final = Path(__file__).resolve().parent.parent
MANIFEST_REL_PATH: Final = Path("custom_components/meltem_ventilation/manifest.json")
CHANGELOG_REL_PATH: Final = Path("CHANGELOG.md")
EXPECTED_DOMAIN: Final = "meltem_ventilation"
REQUIRED_TOP_LEVEL_FILES: Final[tuple[str, ...]] = (
    "CHANGELOG.md",
    "LICENSE",
    "README.md",
    "hacs.json",
)
EXCLUDED_FILENAMES: Final[frozenset[str]] = frozenset({".DS_Store", "Thumbs.db"})
EXCLUDED_SUFFIXES: Final[frozenset[str]] = frozenset({".pyc", ".pyo"})
ALLOWED_CI_EVENTS: Final[frozenset[str]] = frozenset({"push", "workflow_dispatch"})
DEFAULT_MAX_WAIT_SECONDS: Final = 1800
DEFAULT_POLL_INTERVAL_SECONDS: Final = 30
MAX_TAG_HOPS: Final = 10
ZIP_MIN_YEAR: Final = 1980
ZIP_MAX_YEAR: Final = 2107
DEFAULT_ZIP_DATE_TIME: Final[tuple[int, int, int, int, int, int]] = (1980, 1, 1, 0, 0, 0)

SEMVER_TAG_RE: Final = re.compile(r"^v[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$")
STABLE_TAG_RE: Final = re.compile(r"^v[0-9]+\.[0-9]+\.[0-9]+$")
SHA_RE: Final = re.compile(r"^[0-9a-f]{40}$")
REPO_RE: Final = re.compile(r"^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$")


class ReleaseError(RuntimeError):
    """Error raised when a release validation, API query, or build step fails."""


@dataclass(frozen=True, slots=True)
class ReleaseMetadata:
    """Validated release tag metadata derived from a GitHub event or explicit tag."""

    tag_name: str
    zip_name: str
    prerelease: bool

    def to_outputs(self) -> dict[str, str]:
        """Return GitHub Actions output key-value pairs."""
        return {
            "tag_name": self.tag_name,
            "zip_name": self.zip_name,
            "prerelease": "true" if self.prerelease else "false",
        }


@dataclass(frozen=True, slots=True)
class ArchiveResult:
    """Metadata and checksum for a built release ZIP archive."""

    path: Path
    file_count: int
    size_bytes: int
    sha256: str
    date_time: tuple[int, int, int, int, int, int]


@dataclass(frozen=True, slots=True)
class DryRunSummary:
    """Result of executing a local release dry-run."""

    metadata: ReleaseMetadata
    manifest_version: str
    archive: ArchiveResult
    notes: str | None
    output_dir: Path | None


def _resolve_github_output(explicit: str | None) -> Path | None:
    raw = os.environ.get("GITHUB_OUTPUT", "") if explicit is None else explicit
    cleaned = raw.strip()
    return Path(cleaned) if cleaned else None


def emit_github_outputs(entries: Mapping[str, str], github_output: Path | None) -> None:
    """Write ``key=value`` lines to ``GITHUB_OUTPUT`` when configured and echo to stdout."""
    lines: list[str] = []
    for key, value in entries.items():
        if "\n" in key or "\r" in key or "\n" in value or "\r" in value:
            raise ReleaseError(f"Invalid newline in GitHub output entry {key!r}.")
        lines.append(f"{key}={value}")

    if github_output is not None:
        try:
            with github_output.open("a", encoding="utf-8") as handle:
                handle.write("\n".join(lines) + "\n")
        except OSError as exc:
            raise ReleaseError(f"Failed to write GITHUB_OUTPUT ({github_output}): {exc}") from exc

    for line in lines:
        print(line)


def _validate_repo(repo: str) -> str:
    cleaned = repo.strip()
    if not REPO_RE.fullmatch(cleaned) or ".." in cleaned:
        raise ReleaseError(f"Invalid GitHub repository {repo!r}; expected 'owner/name'.")
    return cleaned


def _validate_sha(sha: str) -> str:
    cleaned = sha.strip()
    if not SHA_RE.fullmatch(cleaned):
        raise ReleaseError(f"Unexpected commit SHA {sha!r}; expected 40 lowercase hex characters.")
    return cleaned


def _validate_tag(tag_name: str) -> str:
    if not SEMVER_TAG_RE.fullmatch(tag_name):
        raise ReleaseError(
            f"Invalid release tag '{tag_name}'; expected semantic version tag starting with 'v' "
            "(for example v1.2.3 or v1.2.3-rc.1)."
        )
    return tag_name


def resolve_release_metadata(
    *,
    event_name: str = "",
    input_tag: str = "",
    release_tag: str = "",
    ref_name: str = "",
    tag: str | None = None,
) -> ReleaseMetadata:
    """Resolve and validate the release tag, archive filename, and prerelease flag."""
    if tag is not None:
        tag_name = tag
    elif event_name == "workflow_dispatch":
        tag_name = input_tag
    elif event_name == "release":
        tag_name = release_tag
    else:
        tag_name = ref_name

    _validate_tag(tag_name)
    zip_name = f"meltem-ha-{tag_name}.zip"
    prerelease = STABLE_TAG_RE.fullmatch(tag_name) is None
    return ReleaseMetadata(tag_name=tag_name, zip_name=zip_name, prerelease=prerelease)


def _load_manifest(manifest_path: Path) -> dict[str, object]:
    try:
        raw_text = manifest_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise ReleaseError(f"Failed to read {manifest_path}: {exc}") from exc

    try:
        parsed: object = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise ReleaseError(f"Failed to parse {manifest_path}: {exc}") from exc

    if not isinstance(parsed, dict):
        raise ReleaseError(f"Unexpected non-object JSON in {manifest_path}.")
    return parsed


def read_manifest_version(manifest_path: Path = REPO_ROOT / MANIFEST_REL_PATH) -> str:
    """Return the version string declared in ``manifest.json``."""
    manifest = _load_manifest(manifest_path)
    domain = manifest.get("domain")
    if domain != EXPECTED_DOMAIN:
        raise ReleaseError(f"Unexpected manifest.json domain {domain!r}.")
    version = manifest.get("version")
    if not isinstance(version, str) or not version.strip():
        raise ReleaseError(f"Missing or invalid manifest.json version {version!r}.")
    return version


def check_manifest_version(
    tag_name: str,
    *,
    manifest_path: Path = REPO_ROOT / MANIFEST_REL_PATH,
) -> str:
    """Verify ``manifest.json`` domain and version match ``tag_name``."""
    _validate_tag(tag_name)
    expected = tag_name.removeprefix("v")
    manifest = _load_manifest(manifest_path)
    domain = manifest.get("domain")
    manifest_version = manifest.get("version")
    if domain != EXPECTED_DOMAIN:
        raise ReleaseError(f"Unexpected manifest.json domain {domain!r}.")
    if not isinstance(manifest_version, str) or manifest_version != expected:
        raise ReleaseError(
            f"Tag {tag_name} and manifest.json version {manifest_version!r} disagree."
        )
    return manifest_version


def _gh_api(endpoint: str) -> object:
    try:
        proc = subprocess.run(
            ["gh", "api", endpoint],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )
    except FileNotFoundError as exc:
        raise ReleaseError("Required command not found: gh") from exc
    except OSError as exc:
        raise ReleaseError(f"Failed to execute gh: {exc}") from exc

    if proc.returncode != 0:
        detail = proc.stderr.strip() or proc.stdout.strip() or f"exit code {proc.returncode}"
        raise ReleaseError(f"gh api {endpoint} failed: {detail}")

    try:
        return json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise ReleaseError(f"Invalid JSON from gh api {endpoint}: {exc}") from exc


def classify_ci_runs(payload: object) -> Literal["success", "pending", "missing", "failed"]:
    """Classify GitHub Actions CI runs for a commit on ``main``.

    Only ``push`` and ``workflow_dispatch`` runs whose ``head_branch`` is ``main``
    are accepted, preventing fork pull-request runs from satisfying the release gate.
    """
    if not isinstance(payload, dict):
        raise ReleaseError("Unexpected non-object response from GitHub workflow runs API.")
    runs = payload.get("workflow_runs")
    if not isinstance(runs, list):
        raise ReleaseError("Missing 'workflow_runs' list in GitHub workflow runs API response.")

    matching: list[dict[str, object]] = []
    for entry in runs:
        if not isinstance(entry, dict):
            raise ReleaseError("Malformed workflow run entry in GitHub API response.")
        if entry.get("event") in ALLOWED_CI_EVENTS and entry.get("head_branch") == "main":
            matching.append(entry)

    if any(r.get("status") == "completed" and r.get("conclusion") == "success" for r in matching):
        return "success"
    if any(r.get("status") != "completed" for r in matching):
        return "pending"
    if not matching:
        return "missing"
    return "failed"


def wait_for_ci(
    repo: str,
    release_sha: str,
    *,
    max_wait_seconds: int = DEFAULT_MAX_WAIT_SECONDS,
    poll_interval_seconds: int = DEFAULT_POLL_INTERVAL_SECONDS,
    api_call: Callable[[str], object] = _gh_api,
    sleep: Callable[[float], None] = time.sleep,
) -> None:
    """Poll CI workflow runs until a ``main`` push/dispatch run succeeds or fails."""
    clean_repo = _validate_repo(repo)
    clean_sha = _validate_sha(release_sha)
    if max_wait_seconds < 0:
        raise ReleaseError(f"--max-wait-seconds must be >= 0, got {max_wait_seconds}.")
    if poll_interval_seconds <= 0:
        raise ReleaseError(f"--poll-interval-seconds must be > 0, got {poll_interval_seconds}.")

    endpoint = (
        f"repos/{clean_repo}/actions/workflows/ci.yml/runs"
        f"?head_sha={clean_sha}&branch=main&per_page=100"
    )
    waited_seconds = 0
    while True:
        state = classify_ci_runs(api_call(endpoint))
        if state == "success":
            print(f"Found a successful CI run for {clean_sha} on main.")
            return
        if state == "pending":
            if waited_seconds >= max_wait_seconds:
                raise ReleaseError(
                    f"CI for {clean_sha} on main is still running after {max_wait_seconds}s."
                )
            wait_step = min(poll_interval_seconds, max_wait_seconds - waited_seconds)
            print(f"CI for {clean_sha} is queued or running; waiting {wait_step}s.", flush=True)
            sleep(wait_step)
            waited_seconds += wait_step
            continue
        if state == "missing":
            raise ReleaseError(
                f"No push/workflow_dispatch CI run for {clean_sha} on main was found."
            )
        raise ReleaseError(f"CI for {clean_sha} on main completed without a successful run.")


def verify_tag_commit(
    repo: str,
    tag_name: str,
    release_sha: str,
    *,
    api_call: Callable[[str], object] = _gh_api,
) -> bool:
    """Verify ``tag_name`` either does not exist or resolves to ``release_sha``.

    Returns ``True`` when the tag already exists and points to ``release_sha``, or
    ``False`` when the tag does not yet exist and will be created.
    """
    clean_repo = _validate_repo(repo)
    _validate_tag(tag_name)
    clean_sha = _validate_sha(release_sha)

    refs = api_call(f"repos/{clean_repo}/git/matching-refs/tags/{tag_name}")
    if not isinstance(refs, list):
        raise ReleaseError(f"Unexpected matching-refs response for {tag_name!r}.")

    match = next(
        (r for r in refs if isinstance(r, dict) and r.get("ref") == f"refs/tags/{tag_name}"),
        None,
    )
    if match is None:
        print(f"Tag {tag_name} does not exist and will be created for {clean_sha}.")
        return False

    obj = match.get("object")
    if not isinstance(obj, dict):
        raise ReleaseError(f"Malformed ref object for refs/tags/{tag_name}.")
    obj_type: object = obj.get("type")
    obj_sha: object = obj.get("sha")

    for _ in range(MAX_TAG_HOPS):
        if obj_type != "tag":
            break
        if not isinstance(obj_sha, str) or not SHA_RE.fullmatch(obj_sha):
            raise ReleaseError(f"Malformed annotated tag SHA for {tag_name}: {obj_sha!r}.")
        tag_obj = api_call(f"repos/{clean_repo}/git/tags/{obj_sha}")
        inner = tag_obj.get("object") if isinstance(tag_obj, dict) else None
        if not isinstance(inner, dict):
            raise ReleaseError(f"Malformed annotated tag object {obj_sha} for {tag_name}.")
        obj_type = inner.get("type")
        obj_sha = inner.get("sha")

    if obj_type != "commit" or not isinstance(obj_sha, str) or not SHA_RE.fullmatch(obj_sha):
        raise ReleaseError(
            f"Tag {tag_name} points to non-commit object ({obj_type!r}: {obj_sha!r})."
        )
    if obj_sha != clean_sha:
        raise ReleaseError(f"Tag {tag_name} already points to {obj_sha}, not {clean_sha}.")

    print(f"Verified existing tag {tag_name} points to {clean_sha}.")
    return True


def _resolve_commit_zip_timestamp(repo_root: Path) -> tuple[int, int, int, int, int, int]:
    """Return a deterministic UTC timestamp from ``HEAD`` clamped to ZIP epoch 1980-2107."""
    try:
        proc = subprocess.run(
            ["git", "show", "-s", "--format=%ct", "HEAD"],
            cwd=repo_root,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )
    except OSError:
        return DEFAULT_ZIP_DATE_TIME

    raw_ts = proc.stdout.strip()
    if proc.returncode != 0 or not raw_ts.isdigit():
        return DEFAULT_ZIP_DATE_TIME

    with contextlib.suppress(OverflowError, OSError, ValueError):
        dt = datetime.fromtimestamp(int(raw_ts), tz=UTC)
        if ZIP_MIN_YEAR <= dt.year <= ZIP_MAX_YEAR:
            return (dt.year, dt.month, dt.day, dt.hour, dt.minute, dt.second)
    return DEFAULT_ZIP_DATE_TIME


def _collect_archive_entries(repo_root: Path) -> list[tuple[str, Path]]:
    root = repo_root / "custom_components"
    if root.is_symlink() or not root.is_dir():
        raise ReleaseError("Missing custom_components directory.")

    entries: list[tuple[str, Path]] = []
    for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
        cur = Path(dirpath)
        dirnames[:] = sorted(d for d in dirnames if d != "__pycache__")
        for dirname in dirnames:
            dir_path = cur / dirname
            if dir_path.is_symlink():
                rel = dir_path.relative_to(repo_root).as_posix()
                raise ReleaseError(f"Refusing symlink in release archive: {rel}")
        for name in sorted(filenames):
            if (
                name in EXCLUDED_FILENAMES
                or name.startswith("._")
                or Path(name).suffix in EXCLUDED_SUFFIXES
            ):
                continue
            path = cur / name
            if path.is_symlink() or not path.is_file():
                rel = path.relative_to(repo_root).as_posix()
                raise ReleaseError(
                    f"Refusing non-regular file or symlink in release archive: {rel}"
                )
            entries.append((path.relative_to(repo_root).as_posix(), path))

    for top in REQUIRED_TOP_LEVEL_FILES:
        path = repo_root / top
        if path.is_symlink() or not path.is_file():
            raise ReleaseError(f"Missing required release file: {top}")
        entries.append((top, path))

    entries.sort(key=lambda item: item[0])
    return entries


def _validate_zip_name(zip_name: str) -> str:
    cleaned = zip_name.strip()
    if (
        not cleaned
        or cleaned in {".", ".."}
        or "/" in cleaned
        or "\\" in cleaned
        or Path(cleaned).name != cleaned
    ):
        raise ReleaseError(f"Invalid archive filename {zip_name!r}.")
    return cleaned


def build_archive(
    *,
    output_path: Path,
    repo_root: Path = REPO_ROOT,
) -> ArchiveResult:
    """Build and verify a deterministic release ZIP archive at ``output_path``."""
    date_time = _resolve_commit_zip_timestamp(repo_root)
    entries = _collect_archive_entries(repo_root)

    try:
        output_path.parent.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise ReleaseError(
            f"Failed to create output directory {output_path.parent}: {exc}"
        ) from exc

    try:
        buf = io.BytesIO()
        with zipfile.ZipFile(
            buf,
            "w",
            compression=zipfile.ZIP_DEFLATED,
            compresslevel=9,
        ) as zf:
            for arcname, src_path in entries:
                info = zipfile.ZipInfo(arcname, date_time=date_time)
                info.compress_type = zipfile.ZIP_DEFLATED
                info.create_system = 3
                info.external_attr = (stat.S_IFREG | 0o644) << 16
                zf.writestr(info, src_path.read_bytes())

        archive_bytes = buf.getvalue()
        with zipfile.ZipFile(io.BytesIO(archive_bytes), "r") as zf:
            if (bad := zf.testzip()) is not None:
                raise ReleaseError(f"Corrupt ZIP member detected: {bad}")
            if MANIFEST_REL_PATH.as_posix() not in zf.namelist():
                raise ReleaseError(f"Archive is missing {MANIFEST_REL_PATH.as_posix()}")

        digest = hashlib.sha256(archive_bytes).hexdigest()
        size_bytes = len(archive_bytes)
        write_bytes_atomic(output_path, archive_bytes)
    except ReleaseError:
        raise
    except (OSError, zipfile.BadZipFile) as exc:
        raise ReleaseError(f"Failed to build release archive {output_path}: {exc}") from exc

    return ArchiveResult(
        path=output_path,
        file_count=len(entries),
        size_bytes=size_bytes,
        sha256=digest,
        date_time=date_time,
    )


_FENCE_OPEN_RE: Final = re.compile(r"^[ \t]{0,3}(`{3,}|~{3,})")
_LINK_DEF_RE: Final = re.compile(r"^\[[^\]]+\]:")


def _extract_version_section(text: str, version: str) -> str:
    """Return the Markdown body under ``## [<version>]`` or ``## <version>``.

    Tracks fenced code blocks (```` ``` ```` / ``~~~``) so ``## `` headings or
    link-reference definitions inside code examples do not truncate the notes.
    """
    heading_re = re.compile(rf"^## (?:\[{re.escape(version)}\]|{re.escape(version)})(?:[ \t].*)?$")
    lines = text.splitlines()
    body_lines: list[str] = []
    in_section = False
    fence_char = ""
    fence_len = 0

    for line in lines:
        if not in_section:
            if heading_re.match(line):
                in_section = True
            continue

        if fence_char:
            close_re = re.compile(rf"^[ \t]{{0,3}}{re.escape(fence_char)}{{{fence_len},}}[ \t]*$")
            if close_re.match(line):
                fence_char = ""
                fence_len = 0
            body_lines.append(line)
            continue

        if fence_match := _FENCE_OPEN_RE.match(line):
            marker = fence_match.group(1)
            fence_char = marker[0]
            fence_len = len(marker)
            body_lines.append(line)
            continue

        if line.startswith("## ") or _LINK_DEF_RE.match(line):
            break
        body_lines.append(line)

    return "\n".join(body_lines).strip()


def extract_release_notes(
    tag_name: str,
    *,
    changelog_path: Path = REPO_ROOT / CHANGELOG_REL_PATH,
    output_path: Path = REPO_ROOT / "dist" / "release-notes.md",
) -> str | None:
    """Extract the ``CHANGELOG.md`` section for ``tag_name`` into ``output_path``.

    Removes any stale ``output_path`` and returns ``None`` when no non-empty section
    matches the version.
    """
    _validate_tag(tag_name)
    version = tag_name.removeprefix("v")
    try:
        text = changelog_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise ReleaseError(f"Failed to read {changelog_path}: {exc}") from exc

    body = _extract_version_section(text, version)
    if body:
        try:
            write_text_atomic(output_path, body + "\n")
        except OSError as exc:
            raise ReleaseError(f"Failed to write release notes {output_path}: {exc}") from exc
        return body

    try:
        output_path.unlink(missing_ok=True)
    except OSError as exc:
        raise ReleaseError(
            f"Failed to remove stale release notes file {output_path}: {exc}"
        ) from exc
    return None


def run_dry_run(
    *,
    tag: str | None = None,
    output_dir: Path | None = None,
    repo_root: Path = REPO_ROOT,
) -> DryRunSummary:
    """Rehearse tag validation, manifest check, archive build, and notes extraction locally."""
    manifest_path = repo_root / MANIFEST_REL_PATH
    changelog_path = repo_root / CHANGELOG_REL_PATH
    resolved_tag = f"v{read_manifest_version(manifest_path)}" if tag is None else tag

    meta = resolve_release_metadata(tag=resolved_tag)
    manifest_version = check_manifest_version(meta.tag_name, manifest_path=manifest_path)

    with contextlib.ExitStack() as stack:
        if output_dir is None:
            work_dir = Path(stack.enter_context(tempfile.TemporaryDirectory(prefix="meltem-rel-")))
        else:
            work_dir = output_dir
            try:
                work_dir.mkdir(parents=True, exist_ok=True)
            except OSError as exc:
                raise ReleaseError(
                    f"Failed to create dry-run output directory {work_dir}: {exc}"
                ) from exc

        archive = build_archive(output_path=work_dir / meta.zip_name, repo_root=repo_root)
        notes = extract_release_notes(
            meta.tag_name,
            changelog_path=changelog_path,
            output_path=work_dir / "release-notes.md",
        )

    return DryRunSummary(
        metadata=meta,
        manifest_version=manifest_version,
        archive=archive,
        notes=notes,
        output_dir=output_dir,
    )


def _format_display_path(path: Path, repo_root: Path) -> str:
    try:
        return path.relative_to(repo_root).as_posix()
    except ValueError:
        return str(path)


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)

    resolve_parser = subparsers.add_parser(
        "resolve-tag",
        help="Resolve and validate the release tag, archive name, and prerelease flag.",
    )
    resolve_parser.add_argument("--tag", default=None, help="Explicit release tag (overrides env).")
    resolve_parser.add_argument(
        "--event-name",
        default=None,
        help="GitHub event name (defaults to $EVENT_NAME).",
    )
    resolve_parser.add_argument(
        "--input-tag",
        default=None,
        help="workflow_dispatch input tag (defaults to $INPUT_TAG).",
    )
    resolve_parser.add_argument(
        "--release-tag",
        default=None,
        help="GitHub release event tag (defaults to $RELEASE_TAG).",
    )
    resolve_parser.add_argument(
        "--ref-name",
        default=None,
        help="Git ref name for tag pushes (defaults to $REF_NAME).",
    )
    resolve_parser.add_argument(
        "--github-output",
        default=None,
        help="Path to write GitHub outputs (defaults to $GITHUB_OUTPUT when set, else stdout).",
    )

    version_parser = subparsers.add_parser(
        "check-version",
        help="Verify manifest.json domain and version match the release tag.",
    )
    version_parser.add_argument(
        "--tag",
        default=None,
        help="Release tag vX.Y.Z (defaults to $TAG_NAME).",
    )
    version_parser.add_argument(
        "--manifest",
        type=Path,
        default=REPO_ROOT / MANIFEST_REL_PATH,
        help="Path to manifest.json.",
    )

    wait_parser = subparsers.add_parser(
        "wait-for-ci",
        help="Wait for a successful push/workflow_dispatch CI run on main.",
    )
    wait_parser.add_argument(
        "--repo",
        default=None,
        help="GitHub repository owner/name (defaults to $GITHUB_REPOSITORY).",
    )
    wait_parser.add_argument(
        "--sha",
        default=None,
        help="Release commit SHA (defaults to $RELEASE_SHA).",
    )
    wait_parser.add_argument(
        "--max-wait-seconds",
        type=int,
        default=DEFAULT_MAX_WAIT_SECONDS,
        help=f"Maximum seconds to wait for a running CI workflow (default: {DEFAULT_MAX_WAIT_SECONDS}).",
    )
    wait_parser.add_argument(
        "--poll-interval-seconds",
        type=int,
        default=DEFAULT_POLL_INTERVAL_SECONDS,
        help=f"Polling interval in seconds (default: {DEFAULT_POLL_INTERVAL_SECONDS}).",
    )

    tag_commit_parser = subparsers.add_parser(
        "verify-tag-commit",
        help="Verify an existing tag points to the release commit (unwrapping annotated tags).",
    )
    tag_commit_parser.add_argument(
        "--repo",
        default=None,
        help="GitHub repository owner/name (defaults to $GITHUB_REPOSITORY).",
    )
    tag_commit_parser.add_argument(
        "--tag",
        default=None,
        help="Release tag vX.Y.Z (defaults to $TAG_NAME).",
    )
    tag_commit_parser.add_argument(
        "--sha",
        default=None,
        help="Expected release commit SHA (defaults to $RELEASE_SHA).",
    )

    archive_parser = subparsers.add_parser(
        "build-archive",
        help="Build and verify the deterministic HACS/GitHub release ZIP archive.",
    )
    archive_parser.add_argument(
        "--zip-name",
        default=None,
        help="Archive filename inside output-dir (defaults to $ZIP_NAME).",
    )
    archive_parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for the archive (default: <repo-root>/dist).",
    )
    archive_parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Explicit full output path for the archive (overrides --zip-name and --output-dir).",
    )
    archive_parser.add_argument(
        "--repo-root",
        type=Path,
        default=REPO_ROOT,
        help="Repository root directory.",
    )

    notes_parser = subparsers.add_parser(
        "extract-notes",
        help="Extract the matching CHANGELOG.md version section into a release notes file.",
    )
    notes_parser.add_argument(
        "--tag",
        default=None,
        help="Release tag vX.Y.Z (defaults to $TAG_NAME).",
    )
    notes_parser.add_argument(
        "--changelog",
        type=Path,
        default=REPO_ROOT / CHANGELOG_REL_PATH,
        help="Path to CHANGELOG.md.",
    )
    notes_parser.add_argument(
        "--output",
        type=Path,
        default=REPO_ROOT / "dist" / "release-notes.md",
        help="Destination path for extracted release notes (default: dist/release-notes.md).",
    )

    dry_run_parser = subparsers.add_parser(
        "dry-run",
        help="Rehearse the release validation, archive build, and notes extraction offline.",
    )
    dry_run_parser.add_argument(
        "--tag",
        default=None,
        help="Release tag vX.Y.Z to rehearse (default: v<manifest.json version>).",
    )
    dry_run_parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory to keep built artifacts in (default: temporary directory cleaned on exit).",
    )
    dry_run_parser.add_argument(
        "--repo-root",
        type=Path,
        default=REPO_ROOT,
        help="Repository root directory.",
    )
    return parser


def _env_or_arg(value: str | None, env_name: str) -> str:
    return os.environ.get(env_name, "") if value is None else value


def _handle_build_archive(args: argparse.Namespace) -> int:
    repo_root: Path = args.repo_root
    if args.output is not None:
        output_path: Path = args.output
    else:
        zip_name = _validate_zip_name(_env_or_arg(args.zip_name, "ZIP_NAME"))
        out_dir = repo_root / "dist" if args.output_dir is None else args.output_dir
        output_path = out_dir / zip_name

    result = build_archive(output_path=output_path, repo_root=repo_root)
    display_path = _format_display_path(result.path, repo_root)
    print(
        f"Built {display_path} ({result.file_count} files, "
        f"{result.size_bytes} bytes, sha256:{result.sha256})."
    )
    return 0


def _handle_extract_notes(args: argparse.Namespace) -> int:
    tag_name = _env_or_arg(args.tag, "TAG_NAME")
    output_path: Path = args.output
    notes = extract_release_notes(tag_name, changelog_path=args.changelog, output_path=output_path)
    version = tag_name.removeprefix("v")
    display_path = _format_display_path(output_path, REPO_ROOT)
    if notes is not None:
        print(f"Extracted release notes for v{version} into {display_path}.")
    else:
        print(f"No CHANGELOG.md section found for v{version}; will fall back to --generate-notes.")
    return 0


def _handle_dry_run(args: argparse.Namespace) -> int:
    summary = run_dry_run(tag=args.tag, output_dir=args.output_dir, repo_root=args.repo_root)
    year, month, day, hour, minute, second = summary.archive.date_time
    zip_mtime = f"{year:04d}-{month:02d}-{day:02d} {hour:02d}:{minute:02d}:{second:02d} UTC"
    if summary.notes is not None:
        line_count = len(summary.notes.splitlines())
        notes_status = f"found ({line_count} lines)"
    else:
        notes_status = "not found in CHANGELOG.md (would fall back to --generate-notes)"

    print("Release dry-run succeeded:")
    print(
        f"  Tag:           {summary.metadata.tag_name} "
        f"(prerelease: {'true' if summary.metadata.prerelease else 'false'})"
    )
    print(f"  Manifest:      {summary.manifest_version} (domain: {EXPECTED_DOMAIN})")
    print(
        f"  Archive:       {summary.metadata.zip_name} "
        f"({summary.archive.file_count} files, {summary.archive.size_bytes} bytes)"
    )
    print(f"  SHA-256:       {summary.archive.sha256}")
    print(f"  ZIP timestamp: {zip_mtime}")
    print(f"  Release notes: {notes_status}")
    if summary.output_dir is not None:
        print(f"  Output dir:    {summary.output_dir}")
    return 0


def _dispatch(args: argparse.Namespace) -> int:
    command = str(args.command)
    if command == "resolve-tag":
        meta = resolve_release_metadata(
            event_name=_env_or_arg(args.event_name, "EVENT_NAME"),
            input_tag=_env_or_arg(args.input_tag, "INPUT_TAG"),
            release_tag=_env_or_arg(args.release_tag, "RELEASE_TAG"),
            ref_name=_env_or_arg(args.ref_name, "REF_NAME"),
            tag=args.tag,
        )
        emit_github_outputs(meta.to_outputs(), _resolve_github_output(args.github_output))
        return 0

    if command == "check-version":
        tag_name = _env_or_arg(args.tag, "TAG_NAME")
        version = check_manifest_version(tag_name, manifest_path=args.manifest)
        print(f"Verified manifest.json version {version} matches tag {tag_name}.")
        return 0

    if command == "wait-for-ci":
        wait_for_ci(
            _env_or_arg(args.repo, "GITHUB_REPOSITORY"),
            _env_or_arg(args.sha, "RELEASE_SHA"),
            max_wait_seconds=int(args.max_wait_seconds),
            poll_interval_seconds=int(args.poll_interval_seconds),
        )
        return 0

    if command == "verify-tag-commit":
        verify_tag_commit(
            _env_or_arg(args.repo, "GITHUB_REPOSITORY"),
            _env_or_arg(args.tag, "TAG_NAME"),
            _env_or_arg(args.sha, "RELEASE_SHA"),
        )
        return 0

    if command == "build-archive":
        return _handle_build_archive(args)

    if command == "extract-notes":
        return _handle_extract_notes(args)

    if command == "dry-run":
        return _handle_dry_run(args)

    raise ReleaseError(f"Unknown command: {command}")


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for release helper subcommands."""
    parser = _build_parser()
    args = parser.parse_args(argv)
    try:
        return _dispatch(args)
    except ReleaseError as exc:
        print(f"::error::{exc}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
