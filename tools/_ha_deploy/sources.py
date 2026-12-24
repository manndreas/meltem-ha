"""Payload builders for local working tree, official GitHub/Git releases, and rollback backups."""

from __future__ import annotations

import hashlib
import http.client
import io
import json
import os
import re
import shutil
import ssl
import subprocess
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal, override

from .archives import collect_directory_hashes, read_manifest, safe_extract_tar, safe_extract_zip
from .models import (
    GITHUB_API_TIMEOUT_SECONDS,
    MAX_ARCHIVE_BYTES,
    REPO_ROOT,
    DeployConfigError,
    DeployRuntimeError,
    DeploySpec,
    SourcePayload,
)

_STABLE_TAG_RE = re.compile(r"^v(\d+)\.(\d+)\.(\d+)$")
_RELEASE_TAG_RE = re.compile(r"^v(\d+)\.(\d+)\.(\d+)(?:[-.]([0-9A-Za-z.-]+))?$")
_TRUSTED_GITHUB_HOSTS = frozenset({"github.com", "api.github.com", "codeload.github.com"})


@dataclass(frozen=True)
class _ReleaseAsset:
    """Validated GitHub release asset download target."""

    url: str
    expected_size: int | None
    expected_sha256: str | None


def _is_trusted_github_url(url: str) -> bool:
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname:
        return False
    host = parsed.hostname.lower()
    return host in _TRUSTED_GITHUB_HOSTS or host.endswith(".githubusercontent.com")


class SafeGitHubRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Allow HTTPS redirects to trusted GitHub hosts only, stripping Authorization off-origin."""

    @override
    def redirect_request(
        self,
        req: urllib.request.Request,
        fp: Any,
        code: int,
        msg: str,
        headers: Any,
        newurl: str,
    ) -> urllib.request.Request | None:
        target = urllib.parse.urljoin(req.full_url, newurl)
        if not _is_trusted_github_url(target):
            raise DeployRuntimeError(
                f"Refusing untrusted or non-HTTPS GitHub redirect target: {target!r}"
            )
        redirected = super().redirect_request(req, fp, code, msg, headers, target)
        if redirected is None:
            return None
        target_host = (urllib.parse.urlsplit(target).hostname or "").lower()
        if target_host != "api.github.com":
            redirected.remove_header("Authorization")
            redirected.unredirected_hdrs.pop("Authorization", None)
        return redirected


def _build_github_opener() -> urllib.request.OpenerDirector:
    """Build an HTTPS-only opener (no file:// or ftp://) with safe redirect handling."""
    opener = urllib.request.OpenerDirector()
    for handler in (
        urllib.request.ProxyHandler(),
        urllib.request.UnknownHandler(),
        urllib.request.HTTPSHandler(context=ssl.create_default_context()),
        urllib.request.HTTPDefaultErrorHandler(),
        SafeGitHubRedirectHandler(),
        urllib.request.HTTPErrorProcessor(),
    ):
        opener.add_handler(handler)
    return opener


def _locate_extracted_integration(extract_root: Path, domain: str) -> Path:
    direct = extract_root / "custom_components" / domain
    if (direct / "manifest.json").is_file():
        return direct
    if (extract_root / "manifest.json").is_file():
        return extract_root
    # GitHub zipballs wrap files inside a single top-level "<repo>-<sha>/" directory.
    children = [child for child in extract_root.iterdir() if child.is_dir()]
    if len(children) == 1:
        nested = children[0] / "custom_components" / domain
        if (nested / "manifest.json").is_file():
            return nested
        if (children[0] / "manifest.json").is_file():
            return children[0]
    raise DeployRuntimeError(f"Archive does not contain custom_components/{domain}/manifest.json.")


def _normalize_release_tag(raw_tag: str) -> str:
    cleaned = raw_tag.strip()
    if cleaned.lower() == "latest":
        return "latest"
    tag = cleaned if cleaned.startswith("v") else f"v{cleaned}"
    if not _RELEASE_TAG_RE.fullmatch(tag):
        raise DeployConfigError(
            f"Invalid release version {raw_tag!r}; expected 'latest' or a SemVer tag like v6.0.2."
        )
    return tag


def _validate_github_tag_name(raw_tag: object, requested_tag: str) -> str:
    if not isinstance(raw_tag, str) or not raw_tag.strip():
        raise DeployRuntimeError("GitHub release metadata is missing a valid 'tag_name'.")
    try:
        validated = _normalize_release_tag(raw_tag)
    except DeployConfigError as err:
        raise DeployRuntimeError(f"GitHub release returned invalid tag_name: {raw_tag!r}") from err
    if validated == "latest":
        raise DeployRuntimeError("GitHub release returned unexpected literal tag_name 'latest'.")
    if requested_tag not in {"latest", validated}:
        raise DeployRuntimeError(
            f"GitHub release tag mismatch: requested {requested_tag!r}, got {validated!r}."
        )
    return validated


def _github_headers(spec: DeploySpec, env_values: dict[str, str] | None = None) -> dict[str, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": f"{spec.release_asset_prefix}-deploy-ha",
    }
    source = os.environ if env_values is None else env_values
    token = source.get("GITHUB_TOKEN", "").strip() or source.get("GH_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _read_bounded_http_response(
    req: urllib.request.Request,
    timeout: float,
    *,
    opener: Callable[[urllib.request.Request, float], bytes] | None = None,
    max_bytes: int = MAX_ARCHIVE_BYTES,
) -> bytes:
    if opener is not None:
        raw = opener(req, timeout)
    else:
        with _build_github_opener().open(req, timeout=timeout) as resp:
            raw = bytes(resp.read(max_bytes + 1))
    if len(raw) > max_bytes:
        raise DeployRuntimeError(
            f"Downloaded payload exceeds maximum allowed size ({max_bytes // (1024 * 1024)} MiB)."
        )
    return raw


def _fetch_github_release_metadata(
    spec: DeploySpec,
    tag: str,
    *,
    env_values: dict[str, str] | None = None,
    opener: Callable[[urllib.request.Request, float], bytes] | None = None,
) -> dict[str, Any]:
    endpoint = (
        f"https://api.github.com/repos/{spec.github_repo}/releases/latest"
        if tag == "latest"
        else f"https://api.github.com/repos/{spec.github_repo}/releases/tags/{urllib.parse.quote(tag)}"
    )
    req = urllib.request.Request(endpoint, headers=_github_headers(spec, env_values), method="GET")
    try:
        raw = _read_bounded_http_response(
            req, GITHUB_API_TIMEOUT_SECONDS, opener=opener, max_bytes=2 * 1024 * 1024
        )
    except urllib.error.HTTPError as err:
        if err.code == 404:
            raise DeployRuntimeError(
                f"GitHub release {tag!r} was not found for {spec.github_repo}."
            ) from err
        raise DeployRuntimeError(
            f"GitHub API request failed with HTTP {err.code} for {spec.github_repo}."
        ) from err
    except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError) as err:
        raise DeployRuntimeError(
            f"Unable to reach GitHub Releases API ({err}). Use --release-source git when offline."
        ) from err
    try:
        data = json.loads(raw.decode("utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError) as err:
        raise DeployRuntimeError(f"GitHub Releases API returned invalid JSON: {err}") from err
    if not isinstance(data, dict) or not isinstance(data.get("tag_name"), str):
        raise DeployRuntimeError("Unexpected response payload from GitHub Releases API.")
    return data


def _select_release_asset(
    spec: DeploySpec, release: dict[str, Any], tag_name: str
) -> _ReleaseAsset:
    expected_asset = f"{spec.release_asset_prefix}-{tag_name}.zip"
    assets = release.get("assets")
    if isinstance(assets, list):
        for asset in assets:
            if not isinstance(asset, dict) or asset.get("name") != expected_asset:
                continue
            url = asset.get("browser_download_url")
            if isinstance(url, str) and _is_trusted_github_url(url):
                size = asset.get("size") if isinstance(asset.get("size"), int) else None
                digest_raw = asset.get("digest")
                expected_sha256 = (
                    digest_raw.removeprefix("sha256:").strip().lower()
                    if isinstance(digest_raw, str) and digest_raw.startswith("sha256:")
                    else None
                )
                return _ReleaseAsset(url=url, expected_size=size, expected_sha256=expected_sha256)
            raise DeployRuntimeError(
                f"Refusing untrusted or non-HTTPS release asset URL for {expected_asset}."
            )
    zipball = release.get("zipball_url")
    if isinstance(zipball, str) and _is_trusted_github_url(zipball):
        return _ReleaseAsset(url=zipball, expected_size=None, expected_sha256=None)
    raise DeployRuntimeError(f"Release {tag_name} does not expose a trusted HTTPS ZIP archive.")


def _verify_downloaded_asset(archive_bytes: bytes, asset: _ReleaseAsset, tag_name: str) -> None:
    if asset.expected_size is not None and len(archive_bytes) != asset.expected_size:
        raise DeployRuntimeError(
            f"Downloaded archive size mismatch for {tag_name}: "
            f"expected {asset.expected_size} bytes, got {len(archive_bytes)}."
        )
    if asset.expected_sha256 is not None:
        actual = hashlib.sha256(archive_bytes).hexdigest()
        if actual != asset.expected_sha256:
            raise DeployRuntimeError(
                f"Downloaded archive SHA-256 mismatch for {tag_name}: "
                f"expected {asset.expected_sha256}, got {actual}."
            )


def _extract_and_verify_release_zip(
    spec: DeploySpec, zip_path: Path, extract_dir: Path, tag_name: str
) -> SourcePayload:
    if extract_dir.exists():
        shutil.rmtree(extract_dir)
    extract_dir.mkdir(parents=True, exist_ok=True)
    safe_extract_zip(zip_path, extract_dir)
    integration_dir = _locate_extracted_integration(extract_dir, spec.domain)
    return _build_verified_payload(
        spec,
        integration_dir,
        source_kind="release",
        source_label=f"GitHub Release {tag_name}",
        expected_version=tag_name.lstrip("v"),
    )


def _try_cached_release(
    spec: DeploySpec, cached_zip: Path, extract_dir: Path, asset: _ReleaseAsset, tag_name: str
) -> SourcePayload | None:
    if not cached_zip.is_file():
        return None
    try:
        if cached_zip.stat().st_size > MAX_ARCHIVE_BYTES:
            raise DeployRuntimeError("Cached archive exceeds maximum allowed size.")
        _verify_downloaded_asset(cached_zip.read_bytes(), asset, tag_name)
        return _extract_and_verify_release_zip(spec, cached_zip, extract_dir, tag_name)
    except DeployRuntimeError, DeployConfigError, OSError:
        cached_zip.unlink(missing_ok=True)
        return None


def prepare_github_release_payload(
    spec: DeploySpec,
    tag: str,
    temp_dir: Path,
    *,
    cache_dir: Path | None = None,
    env_values: dict[str, str] | None = None,
    opener: Callable[[urllib.request.Request, float], bytes] | None = None,
) -> SourcePayload:
    """Download (or reuse verified cached) official GitHub Release ZIP and validate its contents."""
    resolved_cache_dir = spec.release_cache_dir if cache_dir is None else cache_dir
    normalized = _normalize_release_tag(tag)
    release = _fetch_github_release_metadata(spec, normalized, env_values=env_values, opener=opener)
    tag_name = _validate_github_tag_name(release.get("tag_name"), normalized)
    asset = _select_release_asset(spec, release, tag_name)

    resolved_cache_dir.mkdir(parents=True, exist_ok=True)
    cache_root = resolved_cache_dir.resolve()
    cached_zip = (cache_root / f"{spec.release_asset_prefix}-{tag_name}.zip").resolve()
    extract_dir = (temp_dir.resolve() / f"release-{tag_name}").resolve()
    if not cached_zip.is_relative_to(cache_root) or not extract_dir.is_relative_to(
        temp_dir.resolve()
    ):
        raise DeployRuntimeError(f"Resolved path escapes staging directory for tag {tag_name!r}.")

    cached_payload = _try_cached_release(spec, cached_zip, extract_dir, asset, tag_name)
    if cached_payload is not None:
        return cached_payload

    dl_headers = {"User-Agent": f"{spec.release_asset_prefix}-deploy-ha"}
    if (urllib.parse.urlsplit(asset.url).hostname or "").lower() == "api.github.com":
        dl_headers = _github_headers(spec, env_values)
    req = urllib.request.Request(asset.url, headers=dl_headers, method="GET")
    try:
        archive_bytes = _read_bounded_http_response(
            req, GITHUB_API_TIMEOUT_SECONDS * 2, opener=opener
        )
    except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError) as err:
        raise DeployRuntimeError(
            f"Failed to download release archive for {tag_name}: {err}"
        ) from err
    _verify_downloaded_asset(archive_bytes, asset, tag_name)

    part_file = cached_zip.with_suffix(f".zip.{os.getpid()}.part")
    try:
        part_file.write_bytes(archive_bytes)
        payload = _extract_and_verify_release_zip(spec, part_file, extract_dir, tag_name)
        part_file.replace(cached_zip)
        return payload
    except BaseException:
        part_file.unlink(missing_ok=True)
        raise


def _git_capture(
    args: Sequence[str], *, repo_root: Path = REPO_ROOT
) -> subprocess.CompletedProcess[str]:
    try:
        return subprocess.run(
            ["git", *args], cwd=repo_root, capture_output=True, text=True, check=False
        )
    except FileNotFoundError as err:
        raise DeployRuntimeError("'git' executable was not found on PATH.") from err


def resolve_latest_stable_git_tag(repo_root: Path = REPO_ROOT) -> str:
    """Return the highest stable ``vX.Y.Z`` tag in the local Git repository."""
    proc = _git_capture(["tag", "-l", "v*"], repo_root=repo_root)
    if proc.returncode != 0:
        raise DeployRuntimeError(proc.stderr.strip() or "Failed to list Git tags.")
    candidates: list[tuple[tuple[int, int, int], str]] = []
    for raw in proc.stdout.splitlines():
        tag = raw.strip()
        match = _STABLE_TAG_RE.fullmatch(tag)
        if match:
            candidates.append(
                ((int(match.group(1)), int(match.group(2)), int(match.group(3))), tag)
            )
    if not candidates:
        raise DeployRuntimeError("No stable vX.Y.Z Git tags found in repository.")
    candidates.sort(key=lambda item: item[0])
    return candidates[-1][1]


def prepare_git_release_payload(
    spec: DeploySpec,
    tag: str,
    temp_dir: Path,
    *,
    repo_root: Path | None = None,
) -> SourcePayload:
    """Extract an official Git tag via ``git archive`` without modifying the working tree."""
    resolved_root = spec.repo_root if repo_root is None else repo_root
    normalized = _normalize_release_tag(tag)
    resolved_tag = (
        resolve_latest_stable_git_tag(resolved_root) if normalized == "latest" else normalized
    )
    tag_ref = f"refs/tags/{resolved_tag}"
    verify = _git_capture(
        ["rev-parse", "--verify", f"{tag_ref}^{{commit}}"], repo_root=resolved_root
    )
    if verify.returncode != 0:
        raise DeployRuntimeError(f"Git tag {resolved_tag!r} was not found locally.")

    try:
        archive_proc = subprocess.run(
            ["git", "archive", "--format=tar", tag_ref, "--", spec.source_relpath],
            cwd=resolved_root,
            capture_output=True,
            check=False,
        )
    except FileNotFoundError as err:
        raise DeployRuntimeError("'git' executable was not found on PATH.") from err
    if archive_proc.returncode != 0:
        err_text = archive_proc.stderr.decode("utf-8", errors="replace").strip()
        raise DeployRuntimeError(f"git archive failed for {resolved_tag}: {err_text}")

    extract_dir = (temp_dir.resolve() / f"git-{resolved_tag}").resolve()
    if not extract_dir.is_relative_to(temp_dir.resolve()):
        raise DeployRuntimeError(
            f"Resolved path escapes staging directory for tag {resolved_tag!r}."
        )
    extract_dir.mkdir(parents=True, exist_ok=True)
    safe_extract_tar(io.BytesIO(archive_proc.stdout), extract_dir)
    integration_dir = _locate_extracted_integration(extract_dir, spec.domain)
    return _build_verified_payload(
        spec,
        integration_dir,
        source_kind="release",
        source_label=f"Git tag {resolved_tag}",
        expected_version=resolved_tag.lstrip("v"),
    )


def prepare_rollback_payload(spec: DeploySpec, archive_path: Path, temp_dir: Path) -> SourcePayload:
    """Extract and validate a local ``tmp/ha-backups/*.tar.gz`` backup archive."""
    resolved = archive_path.expanduser()
    if not resolved.is_file():
        raise DeployConfigError(f"Rollback backup archive not found: {resolved}")
    extract_dir = temp_dir / "rollback"
    extract_dir.mkdir(parents=True, exist_ok=True)
    safe_extract_tar(resolved, extract_dir)
    integration_dir = _locate_extracted_integration(extract_dir, spec.domain)
    return _build_verified_payload(
        spec, integration_dir, source_kind="rollback", source_label=f"Backup {resolved.name}"
    )


def prepare_local_payload(
    spec: DeploySpec,
    *,
    repo_root: Path | None = None,
    run_build: bool = False,
    skip_build_check: bool = False,
) -> SourcePayload:
    """Validate local frontend bundle freshness and load files from the working tree."""
    resolved_root = spec.repo_root if repo_root is None else repo_root
    if run_build:
        if not spec.frontend_build_cmd:
            raise DeployConfigError(
                f"{spec.display_name} does not configure a frontend build command; omit --build."
            )
        print(f"==> {' '.join(spec.frontend_build_cmd)}", flush=True)
        try:
            build_proc = subprocess.run(spec.frontend_build_cmd, cwd=resolved_root, check=False)
        except FileNotFoundError as err:
            raise DeployRuntimeError(
                f"Frontend build command failed: {spec.frontend_build_cmd[0]!r} not found on PATH."
            ) from err
        if build_proc.returncode != 0:
            raise DeployRuntimeError("Frontend build failed; aborting deploy.")
    elif not skip_build_check and spec.bundle_check_cmd:
        try:
            check_proc = subprocess.run(
                spec.bundle_check_cmd,
                cwd=resolved_root,
                capture_output=True,
                text=True,
                check=False,
            )
        except FileNotFoundError as err:
            raise DeployConfigError(
                f"Frontend bundle check failed: {spec.bundle_check_cmd[0]!r} not found on PATH. "
                "Install Node.js/npm or pass --skip-build-check."
            ) from err
        if check_proc.returncode != 0:
            detail = (check_proc.stderr or check_proc.stdout).strip()
            raise DeployConfigError(
                "Frontend bundle is out of date. Run `make frontend-build` (or pass --build), "
                f"or pass --skip-build-check to bypass.\n{detail}"
            )

    source_dir = resolved_root / spec.source_relpath
    label = _describe_local_git_source(resolved_root)
    return _build_verified_payload(spec, source_dir, source_kind="local", source_label=label)


def _describe_local_git_source(repo_root: Path) -> str:
    try:
        branch_proc = _git_capture(["rev-parse", "--abbrev-ref", "HEAD"], repo_root=repo_root)
        sha_proc = _git_capture(["rev-parse", "--short", "HEAD"], repo_root=repo_root)
        dirty_proc = _git_capture(["status", "--porcelain"], repo_root=repo_root)
    except DeployRuntimeError:
        return "Local working tree"
    if branch_proc.returncode != 0 or sha_proc.returncode != 0:
        return "Local working tree"
    dirty_suffix = ", dirty" if dirty_proc.stdout.strip() else ""
    return f"Local ({branch_proc.stdout.strip()} @ {sha_proc.stdout.strip()}{dirty_suffix})"


def _build_verified_payload(
    spec: DeploySpec,
    integration_dir: Path,
    *,
    source_kind: Literal["local", "release", "rollback"],
    source_label: str,
    expected_version: str | None = None,
) -> SourcePayload:
    manifest = read_manifest(integration_dir)
    domain = str(manifest.get("domain", "")).strip()
    version = str(manifest.get("version", "")).strip()
    if domain != spec.domain:
        raise DeployConfigError(
            f"Manifest domain mismatch: expected {spec.domain!r}, got {domain!r}."
        )
    if not version:
        raise DeployConfigError("manifest.json is missing a 'version' field.")
    if expected_version is not None and version != expected_version:
        raise DeployRuntimeError(
            f"Release integrity mismatch: tag expects v{expected_version}, "
            f"but manifest.json declares v{version}."
        )
    files = collect_directory_hashes(integration_dir)
    if "manifest.json" not in files:
        raise DeployConfigError("Deploy payload is missing manifest.json.")
    return SourcePayload(
        source_kind=source_kind,
        source_label=source_label,
        version=version,
        domain=domain,
        root_dir=integration_dir,
        files=files,
    )
