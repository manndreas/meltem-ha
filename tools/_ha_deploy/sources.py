"""Payload builders for local working tree, official GitHub/Git releases, and rollback backups."""

from __future__ import annotations

import hashlib
import hmac
import http.client
import io
import json
import os
import re
import shutil
import ssl
import subprocess
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final, override

from .archives import collect_directory_hashes, read_manifest, safe_extract_tar, safe_extract_zip
from .models import (
    GITHUB_API_TIMEOUT_SECONDS,
    MAX_ARCHIVE_BYTES,
    REPO_ROOT,
    DeployConfigError,
    DeployRuntimeError,
    DeploySpec,
    SourceKind,
    SourcePayload,
)

type _HttpOpener = Callable[[urllib.request.Request, float], bytes]

_STABLE_TAG_RE: Final = re.compile(r"^v([0-9]+)\.([0-9]+)\.([0-9]+)$")
_RELEASE_TAG_RE: Final = re.compile(
    r"^v([0-9]+)\.([0-9]+)\.([0-9]+)(?:[-.]([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$"
)
_DNS_LABEL_RE: Final = re.compile(r"^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$")
_SHA256_HEX_RE: Final = re.compile(r"^[0-9a-f]{64}$")
_TRUSTED_GITHUB_HOSTS: Final[frozenset[str]] = frozenset(
    {"github.com", "api.github.com", "codeload.github.com"}
)
_GITHUBUSERCONTENT_SUFFIX: Final[str] = ".githubusercontent.com"
_SENSITIVE_REDIRECT_HEADERS: Final[frozenset[str]] = frozenset(
    {"authorization", "cookie", "proxy-authorization"}
)
_MAX_GITHUB_METADATA_BYTES: Final[int] = 2 * 1024 * 1024
_HTTP_READ_CHUNK_BYTES: Final[int] = 65_536
_GIT_COMMAND_TIMEOUT_SECONDS: Final[float] = 60.0
_FRONTEND_BUILD_TIMEOUT_SECONDS: Final[float] = 300.0

__all__ = [
    "SafeGitHubRedirectHandler",
    "prepare_git_release_payload",
    "prepare_github_release_payload",
    "prepare_local_payload",
    "prepare_rollback_payload",
    "resolve_latest_stable_git_tag",
]


@dataclass(frozen=True, slots=True)
class _ReleaseAsset:
    """Validated GitHub release asset download target."""

    url: str
    expected_size: int | None
    expected_sha256: str | None


def _has_control_or_whitespace(value: str) -> bool:
    return any(ch.isspace() or ord(ch) < 0x20 or ord(ch) == 0x7F for ch in value)


def _is_valid_dns_subdomain(prefix: str) -> bool:
    return bool(prefix) and all(
        0 < len(label) <= 63 and bool(_DNS_LABEL_RE.fullmatch(label)) for label in prefix.split(".")
    )


def _is_trusted_github_url(url: str) -> bool:
    if not url or _has_control_or_whitespace(url):
        return False
    try:
        parsed = urllib.parse.urlsplit(url)
        port = parsed.port
    except ValueError:
        return False
    if (
        parsed.scheme != "https"
        or not url.lower().startswith("https://")
        or not parsed.hostname
        or "@" in parsed.netloc
        or parsed.netloc.endswith(":")
        or parsed.username is not None
        or parsed.password is not None
        or port not in {None, 443}
    ):
        return False
    host = parsed.hostname.lower()
    if len(host) > 253:
        return False
    if host in _TRUSTED_GITHUB_HOSTS:
        return True
    if host.endswith(_GITHUBUSERCONTENT_SUFFIX):
        return _is_valid_dns_subdomain(host.removesuffix(_GITHUBUSERCONTENT_SUFFIX))
    return False


def _strip_sensitive_headers(req: urllib.request.Request) -> None:
    for header_map in (req.headers, req.unredirected_hdrs):
        for key in [k for k in header_map if k.lower() in _SENSITIVE_REDIRECT_HEADERS]:
            del header_map[key]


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
        try:
            target = urllib.parse.urljoin(req.full_url, newurl)
        except ValueError as err:
            raise DeployRuntimeError(
                f"Refusing untrusted or non-HTTPS GitHub redirect target: {newurl!r}"
            ) from err
        if not _is_trusted_github_url(target):
            raise DeployRuntimeError(
                f"Refusing untrusted or non-HTTPS GitHub redirect target: {target!r}"
            )
        redirected = super().redirect_request(req, fp, code, msg, headers, target)
        if redirected is None:
            return None
        origin_host = (urllib.parse.urlsplit(req.full_url).hostname or "").lower()
        target_host = (urllib.parse.urlsplit(target).hostname or "").lower()
        if origin_host != "api.github.com" or target_host != "api.github.com":
            _strip_sensitive_headers(redirected)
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


def _github_headers(
    spec: DeploySpec, env_values: Mapping[str, str] | None = None
) -> dict[str, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": f"{spec.release_asset_prefix}-deploy-ha",
    }
    source: Mapping[str, str] = os.environ if env_values is None else env_values
    token = source.get("GITHUB_TOKEN", "").strip() or source.get("GH_TOKEN", "").strip()
    if token:
        if _has_control_or_whitespace(token):
            raise DeployConfigError(
                "GITHUB_TOKEN / GH_TOKEN must not contain whitespace or control characters."
            )
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _format_byte_limit(max_bytes: int) -> str:
    if max_bytes >= 1024 * 1024 and max_bytes % (1024 * 1024) == 0:
        return f"{max_bytes // (1024 * 1024)} MiB"
    return f"{max_bytes} bytes"


def _parse_declared_content_length(resp: Any) -> int | None:
    if getattr(resp, "chunked", False):
        return None
    headers = getattr(resp, "headers", None)
    if headers is None:
        return None
    get_all = getattr(headers, "get_all", None)
    raw_values = get_all("Content-Length") if callable(get_all) else [headers.get("Content-Length")]
    cleaned_values = {v.strip() for v in (raw_values or ()) if isinstance(v, str)}
    if len(cleaned_values) != 1:
        return None
    cleaned = next(iter(cleaned_values))
    return int(cleaned) if cleaned.isascii() and cleaned.isdigit() else None


def _read_bounded_http_response(
    req: urllib.request.Request,
    timeout: float,
    *,
    opener: _HttpOpener | None = None,
    max_bytes: int = MAX_ARCHIVE_BYTES,
) -> bytes:
    if not _is_trusted_github_url(req.full_url):
        raise DeployRuntimeError(
            f"Refusing untrusted or non-HTTPS GitHub request URL: {req.full_url!r}"
        )
    if opener is not None:
        raw = opener(req, timeout)
        if len(raw) > max_bytes:
            raise DeployRuntimeError(
                f"Downloaded payload exceeds maximum allowed size ({_format_byte_limit(max_bytes)})."
            )
        return raw

    with _build_github_opener().open(req, timeout=timeout) as resp:
        declared_length = _parse_declared_content_length(resp)
        if declared_length is not None and declared_length > max_bytes:
            raise DeployRuntimeError(
                f"Downloaded payload exceeds maximum allowed size ({_format_byte_limit(max_bytes)})."
            )
        buf = bytearray()
        limit = max_bytes + 1
        while len(buf) < limit:
            chunk = resp.read(min(_HTTP_READ_CHUNK_BYTES, limit - len(buf)))
            if not chunk:
                break
            buf.extend(chunk)
        if len(buf) > max_bytes:
            raise DeployRuntimeError(
                f"Downloaded payload exceeds maximum allowed size ({_format_byte_limit(max_bytes)})."
            )
        if declared_length is not None and len(buf) < declared_length:
            raise DeployRuntimeError(
                f"Incomplete HTTP response: expected {declared_length} bytes, received {len(buf)}."
            )
        return bytes(buf)


def _fetch_github_release_metadata(
    spec: DeploySpec,
    tag: str,
    *,
    env_values: Mapping[str, str] | None = None,
    opener: _HttpOpener | None = None,
) -> dict[str, Any]:
    endpoint = (
        f"https://api.github.com/repos/{spec.github_repo}/releases/latest"
        if tag == "latest"
        else f"https://api.github.com/repos/{spec.github_repo}/releases/tags/{urllib.parse.quote(tag, safe='')}"
    )
    req = urllib.request.Request(endpoint, headers=_github_headers(spec, env_values), method="GET")
    try:
        raw = _read_bounded_http_response(
            req,
            GITHUB_API_TIMEOUT_SECONDS,
            opener=opener,
            max_bytes=_MAX_GITHUB_METADATA_BYTES,
        )
    except urllib.error.HTTPError as err:
        err.close()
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


def _parse_asset_size(raw_size: object) -> int | None:
    if isinstance(raw_size, int) and not isinstance(raw_size, bool) and raw_size >= 0:
        return raw_size
    return None


def _parse_asset_sha256(raw_digest: object, asset_name: str) -> str | None:
    if not isinstance(raw_digest, str):
        return None
    cleaned = raw_digest.strip()
    if not cleaned.lower().startswith("sha256:"):
        return None
    digest_hex = cleaned[7:].strip().lower()
    if not _SHA256_HEX_RE.fullmatch(digest_hex):
        raise DeployRuntimeError(
            f"GitHub release asset {asset_name!r} has invalid SHA-256 digest: {raw_digest!r}."
        )
    return digest_hex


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
                return _ReleaseAsset(
                    url=url,
                    expected_size=_parse_asset_size(asset.get("size")),
                    expected_sha256=_parse_asset_sha256(asset.get("digest"), expected_asset),
                )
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
        if not hmac.compare_digest(actual, asset.expected_sha256):
            raise DeployRuntimeError(
                f"Downloaded archive SHA-256 mismatch for {tag_name}: "
                f"expected {asset.expected_sha256}, got {actual}."
            )


def _prepare_staging_dir(temp_dir: Path, name: str, *, context: str) -> Path:
    temp_root = temp_dir.resolve()
    raw_extract_dir = temp_root / name
    if raw_extract_dir.is_symlink():
        raise DeployRuntimeError(
            f"Refusing symlink staging directory for {context}: {raw_extract_dir}"
        )
    extract_dir = raw_extract_dir.resolve()
    if not extract_dir.is_relative_to(temp_root):
        raise DeployRuntimeError(f"Resolved path escapes staging directory for {context}.")
    return extract_dir


def _reset_extract_dir(extract_dir: Path) -> None:
    if extract_dir.exists():
        shutil.rmtree(extract_dir)
    extract_dir.mkdir(parents=True, exist_ok=True)


def _extract_and_verify_release_zip(
    spec: DeploySpec, zip_path: Path, extract_dir: Path, tag_name: str
) -> SourcePayload:
    _reset_extract_dir(extract_dir)
    safe_extract_zip(zip_path, extract_dir)
    integration_dir = _locate_extracted_integration(extract_dir, spec.domain)
    return _build_verified_payload(
        spec,
        integration_dir,
        source_kind="release",
        source_label=f"GitHub Release {tag_name}",
        expected_version=tag_name.removeprefix("v"),
    )


def _try_cached_release(
    spec: DeploySpec, cached_zip: Path, extract_dir: Path, asset: _ReleaseAsset, tag_name: str
) -> SourcePayload | None:
    if cached_zip.is_symlink() or not cached_zip.is_file():
        return None
    try:
        with cached_zip.open("rb") as handle:
            cached_bytes = handle.read(MAX_ARCHIVE_BYTES + 1)
        if len(cached_bytes) > MAX_ARCHIVE_BYTES:
            raise DeployRuntimeError("Cached archive exceeds maximum allowed size.")
        _verify_downloaded_asset(cached_bytes, asset, tag_name)
        return _extract_and_verify_release_zip(spec, cached_zip, extract_dir, tag_name)
    except DeployRuntimeError, DeployConfigError, OSError:
        cached_zip.unlink(missing_ok=True)
        shutil.rmtree(extract_dir, ignore_errors=True)
        return None


def _resolve_cached_release_path(
    spec: DeploySpec, cache_dir: Path, tag_name: str
) -> tuple[Path, Path]:
    try:
        cache_dir.mkdir(parents=True, exist_ok=True)
    except OSError as err:
        raise DeployRuntimeError(
            f"Failed to create release cache directory {cache_dir}: {err}"
        ) from err
    cache_root = cache_dir.resolve()
    raw_cached_zip = cache_root / f"{spec.release_asset_prefix}-{tag_name}.zip"
    if raw_cached_zip.is_symlink():
        raise DeployRuntimeError(f"Refusing symlink in release cache: {raw_cached_zip}")
    cached_zip = raw_cached_zip.resolve()
    if not cached_zip.is_relative_to(cache_root):
        raise DeployRuntimeError(f"Resolved path escapes staging directory for tag {tag_name!r}.")
    return cache_root, cached_zip


def prepare_github_release_payload(
    spec: DeploySpec,
    tag: str,
    temp_dir: Path,
    *,
    cache_dir: Path | None = None,
    env_values: Mapping[str, str] | None = None,
    opener: _HttpOpener | None = None,
) -> SourcePayload:
    """Download (or reuse verified cached) official GitHub Release ZIP and validate its contents."""
    resolved_cache_dir = spec.release_cache_dir if cache_dir is None else cache_dir
    normalized = _normalize_release_tag(tag)
    release = _fetch_github_release_metadata(spec, normalized, env_values=env_values, opener=opener)
    tag_name = _validate_github_tag_name(release.get("tag_name"), normalized)
    asset = _select_release_asset(spec, release, tag_name)
    if asset.expected_size is not None and asset.expected_size > MAX_ARCHIVE_BYTES:
        raise DeployRuntimeError(
            f"Release archive for {tag_name} exceeds maximum allowed size "
            f"({_format_byte_limit(MAX_ARCHIVE_BYTES)})."
        )

    cache_root, cached_zip = _resolve_cached_release_path(spec, resolved_cache_dir, tag_name)
    extract_dir = _prepare_staging_dir(temp_dir, f"release-{tag_name}", context=f"tag {tag_name!r}")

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
    except urllib.error.HTTPError as err:
        err.close()
        raise DeployRuntimeError(
            f"Failed to download release archive for {tag_name}: HTTP {err.code}"
        ) from err
    except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError) as err:
        raise DeployRuntimeError(
            f"Failed to download release archive for {tag_name}: {err}"
        ) from err
    _verify_downloaded_asset(archive_bytes, asset, tag_name)

    part_file: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="wb",
            dir=cache_root,
            prefix=f".{cached_zip.name}.",
            suffix=".part",
            delete=False,
        ) as handle:
            part_file = Path(handle.name)
            handle.write(archive_bytes)
        payload = _extract_and_verify_release_zip(spec, part_file, extract_dir, tag_name)
        part_file.replace(cached_zip)
        part_file = None
        return payload
    except OSError as err:
        raise DeployRuntimeError(f"Failed to stage release archive {cached_zip}: {err}") from err
    finally:
        if part_file is not None:
            part_file.unlink(missing_ok=True)


def _invoke_subprocess[T](
    run_fn: Callable[[], T],
    *,
    cmd_label: str,
    timeout: float,
    not_found_msg: str,
    not_found_exc: type[Exception] = DeployRuntimeError,
) -> T:
    try:
        return run_fn()
    except FileNotFoundError as err:
        raise not_found_exc(not_found_msg) from err
    except subprocess.TimeoutExpired as err:
        raise DeployRuntimeError(f"{cmd_label} timed out after {int(timeout)}s.") from err
    except OSError as err:
        raise DeployRuntimeError(f"{cmd_label} failed: {err}") from err


def _git_capture(
    args: Sequence[str], *, repo_root: Path = REPO_ROOT
) -> subprocess.CompletedProcess[str]:
    if not repo_root.is_dir():
        raise DeployRuntimeError(f"Git repository directory does not exist: {repo_root}")
    return _invoke_subprocess(
        lambda: subprocess.run(
            ["git", *args],
            cwd=repo_root,
            capture_output=True,
            text=True,
            timeout=_GIT_COMMAND_TIMEOUT_SECONDS,
            check=False,
        ),
        cmd_label=f"Git command (git {' '.join(args)})",
        timeout=_GIT_COMMAND_TIMEOUT_SECONDS,
        not_found_msg="'git' executable was not found on PATH.",
    )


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

    archive_proc = _invoke_subprocess(
        lambda: subprocess.run(
            ["git", "archive", "--format=tar", tag_ref, "--", spec.source_relpath],
            cwd=resolved_root,
            capture_output=True,
            timeout=_GIT_COMMAND_TIMEOUT_SECONDS,
            check=False,
        ),
        cmd_label=f"git archive for {resolved_tag}",
        timeout=_GIT_COMMAND_TIMEOUT_SECONDS,
        not_found_msg="'git' executable was not found on PATH.",
    )
    if archive_proc.returncode != 0:
        err_text = archive_proc.stderr.decode("utf-8", errors="replace").strip()
        detail = f": {err_text}" if err_text else f" (exit code {archive_proc.returncode})"
        raise DeployRuntimeError(f"git archive failed for {resolved_tag}{detail}")

    extract_dir = _prepare_staging_dir(
        temp_dir, f"git-{resolved_tag}", context=f"tag {resolved_tag!r}"
    )
    _reset_extract_dir(extract_dir)
    safe_extract_tar(io.BytesIO(archive_proc.stdout), extract_dir)
    integration_dir = _locate_extracted_integration(extract_dir, spec.domain)
    return _build_verified_payload(
        spec,
        integration_dir,
        source_kind="release",
        source_label=f"Git tag {resolved_tag}",
        expected_version=resolved_tag.removeprefix("v"),
    )


def prepare_rollback_payload(spec: DeploySpec, archive_path: Path, temp_dir: Path) -> SourcePayload:
    """Extract and validate a local ``tmp/ha-backups/*.tar.gz`` backup archive."""
    resolved = archive_path.expanduser()
    if not resolved.is_file():
        raise DeployConfigError(f"Rollback backup archive not found: {resolved}")
    extract_dir = _prepare_staging_dir(temp_dir, "rollback", context="rollback")
    _reset_extract_dir(extract_dir)
    safe_extract_tar(resolved, extract_dir)
    integration_dir = _locate_extracted_integration(extract_dir, spec.domain)
    return _build_verified_payload(
        spec, integration_dir, source_kind="rollback", source_label=f"Backup {resolved.name}"
    )


def _run_frontend_build(spec: DeploySpec, resolved_root: Path) -> None:
    if not spec.frontend_build_cmd:
        raise DeployConfigError(
            f"{spec.display_name} does not configure a frontend build command; omit --build."
        )
    print(f"==> {' '.join(spec.frontend_build_cmd)}", flush=True)
    build_proc = _invoke_subprocess(
        lambda: subprocess.run(
            spec.frontend_build_cmd,
            cwd=resolved_root,
            timeout=_FRONTEND_BUILD_TIMEOUT_SECONDS,
            check=False,
        ),
        cmd_label="Frontend build",
        timeout=_FRONTEND_BUILD_TIMEOUT_SECONDS,
        not_found_msg=(
            f"Frontend build command failed: {spec.frontend_build_cmd[0]!r} not found on PATH."
        ),
    )
    if build_proc.returncode != 0:
        raise DeployRuntimeError(
            f"Frontend build failed (exit code {build_proc.returncode}); aborting deploy."
        )


def _check_frontend_bundle(spec: DeploySpec, resolved_root: Path) -> None:
    check_proc = _invoke_subprocess(
        lambda: subprocess.run(
            spec.bundle_check_cmd,
            cwd=resolved_root,
            capture_output=True,
            text=True,
            timeout=_FRONTEND_BUILD_TIMEOUT_SECONDS,
            check=False,
        ),
        cmd_label="Frontend bundle check",
        timeout=_FRONTEND_BUILD_TIMEOUT_SECONDS,
        not_found_msg=(
            f"Frontend bundle check failed: {spec.bundle_check_cmd[0]!r} not found on PATH. "
            "Install Node.js/npm or pass --skip-build-check."
        ),
        not_found_exc=DeployConfigError,
    )
    if check_proc.returncode != 0:
        detail = check_proc.stderr.strip() or check_proc.stdout.strip()
        suffix = f"\n{detail}" if detail else ""
        raise DeployConfigError(
            "Frontend bundle is out of date. Run `make frontend-build` (or pass --build), "
            f"or pass --skip-build-check to bypass.{suffix}"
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
    if not resolved_root.is_dir():
        raise DeployConfigError(f"Repository root directory does not exist: {resolved_root}")
    if run_build:
        _run_frontend_build(spec, resolved_root)
    elif not skip_build_check and spec.bundle_check_cmd:
        _check_frontend_bundle(spec, resolved_root)

    source_dir = resolved_root / spec.source_relpath
    label = _describe_local_git_source(resolved_root)
    return _build_verified_payload(spec, source_dir, source_kind="local", source_label=label)


def _describe_local_git_source(repo_root: Path) -> str:
    try:
        branch_proc = _git_capture(["rev-parse", "--abbrev-ref", "HEAD"], repo_root=repo_root)
        if branch_proc.returncode != 0:
            return "Local working tree"
        sha_proc = _git_capture(["rev-parse", "--short", "HEAD"], repo_root=repo_root)
        if sha_proc.returncode != 0:
            return "Local working tree"
        dirty_proc = _git_capture(["status", "--porcelain"], repo_root=repo_root)
    except DeployRuntimeError:
        return "Local working tree"
    branch = branch_proc.stdout.strip()
    sha = sha_proc.stdout.strip()
    if not branch or not sha:
        return "Local working tree"
    dirty_suffix = ", dirty" if dirty_proc.returncode == 0 and dirty_proc.stdout.strip() else ""
    return f"Local ({branch} @ {sha}{dirty_suffix})"


def _build_verified_payload(
    spec: DeploySpec,
    integration_dir: Path,
    *,
    source_kind: SourceKind,
    source_label: str,
    expected_version: str | None = None,
) -> SourcePayload:
    manifest = read_manifest(integration_dir)
    raw_domain = manifest.get("domain")
    raw_version = manifest.get("version")
    domain = raw_domain.strip() if isinstance(raw_domain, str) else ""
    version = raw_version.strip() if isinstance(raw_version, str) else ""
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
