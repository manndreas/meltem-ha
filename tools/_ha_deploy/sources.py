"""Payload builders for local working tree, official GitHub/Git releases, and rollback backups."""

from __future__ import annotations

import contextlib
import hashlib
import hmac
import http.client
import io
import json
import math
import os
import re
import shutil
import ssl
import stat
import subprocess
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import IO, Final, override

from .archives import (
    collect_directory_hashes,
    read_manifest,
    safe_extract_tar,
    safe_extract_zip,
    write_atomic_archive,
)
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
# Strip 7-bit/8-bit OSC/DCS/SOS/PM/APC, CSI, and 2-byte ESC terminal control sequences.
_ANSI_STRING_RE: Final = re.compile(
    r"(?:\x1b[PX^_\]]|[\x90\x98\x9d-\x9f])[^\x07\x1b\x9c\r\n]*(?:\x07|\x1b\\|\x9c)?"
)
_ANSI_CSI_RE: Final = re.compile(r"(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]")
_ANSI_ESC_RE: Final = re.compile(r"\x1b[\x20-\x2f]*[\x30-\x7e]")
_CONTROL_CHAR_RE: Final = re.compile(r"[\x00-\x1f\x7f-\x9f]+")
_NON_PRINTABLE_CHAR_RE: Final = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]")
_AUTH_HEADER_RE: Final = re.compile(
    r"(?i)\b((?:proxy-)?authorization\s*[:=]\s*(?:bearer|basic|token)\s+|bearer\s+)[^\s,;\"']+"
)
_TRUSTED_GITHUB_HOSTS: Final[frozenset[str]] = frozenset(
    {"github.com", "api.github.com", "codeload.github.com"}
)
_GITHUBUSERCONTENT_SUFFIX: Final[str] = ".githubusercontent.com"
_SENSITIVE_REDIRECT_HEADERS: Final[frozenset[str]] = frozenset(
    {"authorization", "cookie", "proxy-authorization"}
)
_MAX_GITHUB_METADATA_BYTES: Final[int] = 2 * 1024 * 1024
_MAX_TAG_LENGTH: Final[int] = 128
_HTTP_READ_CHUNK_BYTES: Final[int] = 65_536
_GIT_COMMAND_TIMEOUT_SECONDS: Final[float] = 60.0
_FRONTEND_BUILD_TIMEOUT_SECONDS: Final[float] = 300.0
_O_NOFOLLOW: Final[int] = getattr(os, "O_NOFOLLOW", 0)
_O_NONBLOCK: Final[int] = getattr(os, "O_NONBLOCK", 0)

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


def _strip_escape_sequences(text: str) -> str:
    without_strings = _ANSI_STRING_RE.sub("", text)
    without_csi = _ANSI_CSI_RE.sub("", without_strings)
    return _ANSI_ESC_RE.sub("", without_csi)


def _strip_terminal_escapes(text: str) -> str:
    """Remove ANSI/VT escapes and non-whitespace control chars (preserving newlines/tabs)."""
    return _NON_PRINTABLE_CHAR_RE.sub("", _strip_escape_sequences(text))


def _sanitize_error_text(text: str, *, redact_values: Sequence[str] = ()) -> str:
    """Collapse ANSI/VT escapes, control characters, and credentials into a safe single line."""
    cleaned = _strip_escape_sequences(text)
    for secret in redact_values:
        if not secret:
            continue
        cleaned = cleaned.replace(secret, "***")
        quoted = urllib.parse.quote(secret, safe="")
        if quoted != secret:
            cleaned = cleaned.replace(quoted, "***")
    cleaned = _AUTH_HEADER_RE.sub(r"\1***", cleaned)
    return _CONTROL_CHAR_RE.sub(" ", cleaned).strip()


def _sanitize_url_for_error(url: str, *, redact_values: Sequence[str] = ()) -> str:
    """Return a safe single-line URL summary stripped of credentials, query, and escapes."""
    # Strip ANSI escapes before urlsplit so CSI parameters never leak into parsed path/netloc.
    stripped = _strip_escape_sequences(url)
    try:
        parsed = urllib.parse.urlsplit(stripped)
    except ValueError:
        summary = "<malformed-url>"
    else:
        if parsed.scheme and parsed.hostname:
            host = f"[{parsed.hostname}]" if ":" in parsed.hostname else parsed.hostname
            try:
                port = parsed.port
            except ValueError:
                port = None
            netloc = f"{host}:{port}" if port is not None else host
            summary = urllib.parse.urlunsplit((parsed.scheme, netloc, parsed.path, "", ""))
        else:
            summary = urllib.parse.urlunsplit((parsed.scheme, "", parsed.path, "", ""))
    return _sanitize_error_text(summary, redact_values=redact_values) or "<invalid-url>"


def _has_control_or_whitespace(value: str) -> bool:
    return any(ch.isspace() or ord(ch) < 0x20 or 0x7F <= ord(ch) <= 0x9F for ch in value)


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
        or "\\" in parsed.netloc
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


def _extract_request_secrets(req: urllib.request.Request) -> tuple[str, ...]:
    secrets_found: list[str] = []
    for header_map in (req.headers, req.unredirected_hdrs):
        for key, value in header_map.items():
            if key.lower() not in _SENSITIVE_REDIRECT_HEADERS or not value:
                continue
            secrets_found.append(value)
            parts = value.split(None, 1)
            if len(parts) == 2 and parts[1].strip():
                secrets_found.append(parts[1].strip())
    return tuple(sorted(set(secrets_found), key=len, reverse=True))


class SafeGitHubRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Allow HTTPS redirects to trusted GitHub hosts only, stripping Authorization off-origin."""

    @staticmethod
    def _close_fp(fp: object) -> None:
        close = getattr(fp, "close", None)
        if callable(close):
            with contextlib.suppress(OSError, http.client.HTTPException):
                close()

    @staticmethod
    def _as_http_message(
        headers: http.client.HTTPMessage | Mapping[str, str],
    ) -> http.client.HTTPMessage:
        if isinstance(headers, http.client.HTTPMessage):
            return headers
        message = http.client.HTTPMessage()
        for key, value in headers.items():
            message[key] = value
        return message

    @override
    def redirect_request(
        self,
        req: urllib.request.Request,
        fp: IO[bytes] | None,
        code: int,
        msg: str,
        headers: http.client.HTTPMessage | Mapping[str, str],
        newurl: str,
    ) -> urllib.request.Request | None:
        redact = _extract_request_secrets(req)
        try:
            target = urllib.parse.urljoin(req.full_url, newurl)
        except ValueError as err:
            self._close_fp(fp)
            safe_raw = _sanitize_url_for_error(newurl, redact_values=redact)
            raise DeployRuntimeError(
                f"Refusing untrusted or non-HTTPS GitHub redirect target: {safe_raw!r}"
            ) from err
        # Check raw newurl too because urllib.parse.urljoin silently strips ASCII CR/LF/TAB.
        if _CONTROL_CHAR_RE.search(newurl) or not _is_trusted_github_url(target):
            self._close_fp(fp)
            safe_target = _sanitize_url_for_error(target, redact_values=redact)
            raise DeployRuntimeError(
                f"Refusing untrusted or non-HTTPS GitHub redirect target: {safe_target!r}"
            )
        super_fp: IO[bytes] = io.BytesIO() if fp is None else fp
        super_headers = self._as_http_message(headers)
        redirected = super().redirect_request(req, super_fp, code, msg, super_headers, target)
        if redirected is None:
            return None
        origin = urllib.parse.urlsplit(req.full_url)
        target_parts = urllib.parse.urlsplit(target)
        if (
            origin.scheme != "https"
            or (origin.hostname or "").lower() != "api.github.com"
            or (target_parts.hostname or "").lower() != "api.github.com"
        ):
            _strip_sensitive_headers(redirected)
        return redirected


def _build_github_opener() -> urllib.request.OpenerDirector:
    """Build an HTTPS-only opener (no file:// or ftp://) with TLSv1.2+ and safe redirects."""
    context = ssl.create_default_context()
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    opener = urllib.request.OpenerDirector()
    for handler in (
        urllib.request.ProxyHandler(),
        urllib.request.UnknownHandler(),
        urllib.request.HTTPSHandler(context=context),
        urllib.request.HTTPDefaultErrorHandler(),
        SafeGitHubRedirectHandler(),
        urllib.request.HTTPErrorProcessor(),
    ):
        opener.add_handler(handler)
    return opener


def _is_regular_file(path: Path) -> bool:
    return not path.is_symlink() and path.is_file()


def _locate_extracted_root(extract_root: Path, domain: str) -> tuple[Path, Path]:
    """Return ``(archive_base_root, integration_dir)`` from an extracted ZIP/tar."""
    cc_dir = extract_root / "custom_components"
    direct = cc_dir / domain
    if (
        not cc_dir.is_symlink()
        and not direct.is_symlink()
        and _is_regular_file(direct / "manifest.json")
    ):
        return extract_root, direct
    if _is_regular_file(extract_root / "manifest.json"):
        return extract_root, extract_root
    # GitHub zipballs wrap files inside a single top-level "<repo>-<sha>/" directory.
    children = [
        child for child in extract_root.iterdir() if not child.is_symlink() and child.is_dir()
    ]
    if len(children) == 1:
        wrapper = children[0]
        nested_cc = wrapper / "custom_components"
        nested = nested_cc / domain
        if (
            not nested_cc.is_symlink()
            and not nested.is_symlink()
            and _is_regular_file(nested / "manifest.json")
        ):
            return wrapper, nested
        if _is_regular_file(wrapper / "manifest.json"):
            return wrapper, wrapper
    raise DeployRuntimeError(f"Archive does not contain custom_components/{domain}/manifest.json.")


def _locate_extracted_integration(extract_root: Path, domain: str) -> Path:
    return _locate_extracted_root(extract_root, domain)[1]


def _normalize_release_tag(raw_tag: str) -> str:
    if _CONTROL_CHAR_RE.search(raw_tag):
        safe_tag = _sanitize_error_text(raw_tag)
        raise DeployConfigError(
            f"Invalid release version {safe_tag!r}; expected 'latest' or a SemVer tag like v6.0.2."
        )
    cleaned = raw_tag.strip()
    if cleaned.lower() == "latest":
        return "latest"
    tag = cleaned if cleaned.startswith("v") else f"v{cleaned}"
    if len(tag) > _MAX_TAG_LENGTH or not _RELEASE_TAG_RE.fullmatch(tag):
        safe_tag = _sanitize_error_text(raw_tag)
        raise DeployConfigError(
            f"Invalid release version {safe_tag!r}; expected 'latest' or a SemVer tag like v6.0.2."
        )
    return tag


def _validate_github_tag_name(raw_tag: object, requested_tag: str) -> str:
    if not isinstance(raw_tag, str) or not raw_tag.strip():
        raise DeployRuntimeError("GitHub release metadata is missing a valid 'tag_name'.")
    try:
        validated = _normalize_release_tag(raw_tag)
    except DeployConfigError as err:
        safe_tag = _sanitize_error_text(raw_tag)
        raise DeployRuntimeError(f"GitHub release returned invalid tag_name: {safe_tag!r}") from err
    if validated == "latest":
        raise DeployRuntimeError("GitHub release returned unexpected literal tag_name 'latest'.")
    if requested_tag not in {"latest", validated}:
        raise DeployRuntimeError(
            f"GitHub release tag mismatch: requested {requested_tag!r}, got {validated!r}."
        )
    return validated


def _resolve_github_token(env_values: Mapping[str, str] | None = None) -> str | None:
    source: Mapping[str, str] = os.environ if env_values is None else env_values
    token = source.get("GITHUB_TOKEN", "").strip() or source.get("GH_TOKEN", "").strip()
    if not token:
        return None
    if _has_control_or_whitespace(token):
        raise DeployConfigError(
            "GITHUB_TOKEN / GH_TOKEN must not contain whitespace or control characters."
        )
    return token


def _github_headers(
    spec: DeploySpec, env_values: Mapping[str, str] | None = None
) -> dict[str, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": f"{spec.release_asset_prefix}-deploy-ha",
    }
    token = _resolve_github_token(env_values)
    if token is not None:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _format_byte_limit(max_bytes: int) -> str:
    if max_bytes >= 1024 * 1024 and max_bytes % (1024 * 1024) == 0:
        return f"{max_bytes // (1024 * 1024)} MiB"
    return f"{max_bytes} bytes"


def _validate_positive_timeout(timeout: float, *, name: str) -> float:
    if isinstance(timeout, bool) or not math.isfinite(timeout) or timeout <= 0:
        raise DeployConfigError(f"{name} must be a finite positive number of seconds.")
    return float(timeout)


def _validate_positive_int(value: int, *, name: str) -> int:
    if isinstance(value, bool) or value < 1:
        raise DeployConfigError(f"{name} must be a positive integer, got {value!r}.")
    return value


def _parse_declared_content_length(resp: object) -> int | None:
    if getattr(resp, "chunked", False):
        return None
    headers: object = getattr(resp, "headers", None)
    if headers is None:
        return None
    get_all = getattr(headers, "get_all", None)
    if callable(get_all):
        raw_values: object = get_all("Content-Length")
    else:
        get_one = getattr(headers, "get", None)
        raw_values = [get_one("Content-Length")] if callable(get_one) else []
    if not isinstance(raw_values, Iterable) or isinstance(raw_values, (str, bytes)):
        return None
    cleaned_values = {v.strip() for v in raw_values if isinstance(v, str)}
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
    validated_timeout = _validate_positive_timeout(timeout, name="timeout")
    validated_max_bytes = _validate_positive_int(max_bytes, name="max_bytes")
    if not _is_trusted_github_url(req.full_url):
        safe_url = _sanitize_url_for_error(
            req.full_url, redact_values=_extract_request_secrets(req)
        )
        raise DeployRuntimeError(
            f"Refusing untrusted or non-HTTPS GitHub request URL: {safe_url!r}"
        )
    if opener is not None:
        raw = opener(req, validated_timeout)
        if len(raw) > validated_max_bytes:
            raise DeployRuntimeError(
                f"Downloaded payload exceeds maximum allowed size "
                f"({_format_byte_limit(validated_max_bytes)})."
            )
        return raw

    with _build_github_opener().open(req, timeout=validated_timeout) as resp:
        declared_length = _parse_declared_content_length(resp)
        if declared_length is not None and declared_length > validated_max_bytes:
            raise DeployRuntimeError(
                f"Downloaded payload exceeds maximum allowed size "
                f"({_format_byte_limit(validated_max_bytes)})."
            )
        buf = bytearray()
        limit = validated_max_bytes + 1
        while len(buf) < limit:
            chunk = resp.read(min(_HTTP_READ_CHUNK_BYTES, limit - len(buf)))
            if not chunk:
                break
            buf.extend(chunk)
        if len(buf) > validated_max_bytes:
            raise DeployRuntimeError(
                f"Downloaded payload exceeds maximum allowed size "
                f"({_format_byte_limit(validated_max_bytes)})."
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
) -> dict[str, object]:
    token = _resolve_github_token(env_values)
    redact = (token,) if token else ()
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
        with contextlib.suppress(OSError):
            err.close()
        if err.code == 404:
            raise DeployRuntimeError(
                f"GitHub release {tag!r} was not found for {spec.github_repo}."
            ) from err
        raise DeployRuntimeError(
            f"GitHub API request failed with HTTP {err.code} for {spec.github_repo}."
        ) from err
    except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError) as err:
        detail = _sanitize_error_text(str(err), redact_values=redact) or type(err).__name__
        raise DeployRuntimeError(
            f"Unable to reach GitHub Releases API ({detail}). Use --release-source git when offline."
        ) from err
    try:
        raw_data: object = json.loads(raw.decode("utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError) as err:
        detail = _sanitize_error_text(str(err), redact_values=redact)
        raise DeployRuntimeError(f"GitHub Releases API returned invalid JSON: {detail}") from err
    if not isinstance(raw_data, dict) or not isinstance(raw_data.get("tag_name"), str):
        raise DeployRuntimeError("Unexpected response payload from GitHub Releases API.")
    data: dict[str, object] = {str(key): value for key, value in raw_data.items()}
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
        safe_digest = _sanitize_error_text(raw_digest)
        raise DeployRuntimeError(
            f"GitHub release asset {asset_name!r} has invalid SHA-256 digest: {safe_digest!r}."
        )
    return digest_hex


def _select_release_asset(
    spec: DeploySpec, release: Mapping[str, object], tag_name: str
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


def _read_regular_file_bounded(path: Path, *, max_bytes: int) -> bytes:
    fd = os.open(path, os.O_RDONLY | _O_NOFOLLOW | _O_NONBLOCK)
    try:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode):
            raise DeployRuntimeError(f"Refusing non-regular archive path: {path}")
        if st.st_size > max_bytes:
            raise DeployRuntimeError(
                f"Cached archive exceeds maximum allowed size ({_format_byte_limit(max_bytes)})."
            )
    except BaseException:
        os.close(fd)
        raise
    with os.fdopen(fd, "rb") as handle:
        raw = handle.read(max_bytes + 1)
    if len(raw) > max_bytes:
        raise DeployRuntimeError(
            f"Cached archive exceeds maximum allowed size ({_format_byte_limit(max_bytes)})."
        )
    return raw


def _prepare_staging_dir(temp_dir: Path, name: str, *, context: str) -> Path:
    if temp_dir.is_symlink():
        raise DeployRuntimeError(f"Refusing symlink staging directory for {context}: {temp_dir}")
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
    if extract_dir.is_symlink():
        raise DeployRuntimeError(f"Refusing symlink extraction directory: {extract_dir}")
    if extract_dir.exists():
        shutil.rmtree(extract_dir)
    extract_dir.mkdir(mode=0o755, parents=True, exist_ok=True)


def _extract_and_verify_release_zip(
    spec: DeploySpec,
    zip_path: Path,
    extract_dir: Path,
    tag_name: str,
    *,
    include_blueprints: bool = False,
) -> SourcePayload:
    _reset_extract_dir(extract_dir)
    safe_extract_zip(zip_path, extract_dir)
    base_root, integration_dir = _locate_extracted_root(extract_dir, spec.domain)
    return _build_verified_payload(
        spec,
        integration_dir,
        source_kind="release",
        source_label=f"GitHub Release {tag_name}",
        expected_version=tag_name.removeprefix("v"),
        blueprints_root=base_root if include_blueprints else None,
    )


def _try_cached_release(
    spec: DeploySpec,
    cached_zip: Path,
    extract_dir: Path,
    asset: _ReleaseAsset,
    tag_name: str,
    *,
    include_blueprints: bool = False,
) -> SourcePayload | None:
    if cached_zip.is_symlink():
        raise DeployRuntimeError(f"Refusing symlink in release cache: {cached_zip}")
    if not cached_zip.is_file():
        return None
    try:
        cached_bytes = _read_regular_file_bounded(cached_zip, max_bytes=MAX_ARCHIVE_BYTES)
        _verify_downloaded_asset(cached_bytes, asset, tag_name)
        return _extract_and_verify_release_zip(
            spec, cached_zip, extract_dir, tag_name, include_blueprints=include_blueprints
        )
    except DeployRuntimeError, DeployConfigError, OSError:
        cached_zip.unlink(missing_ok=True)
        shutil.rmtree(extract_dir, ignore_errors=True)
        return None


def _resolve_cached_release_path(
    spec: DeploySpec, cache_dir: Path, tag_name: str
) -> tuple[Path, Path]:
    if cache_dir.is_symlink():
        raise DeployRuntimeError(f"Refusing symlink in release cache: {cache_dir}")
    try:
        cache_dir.mkdir(mode=0o755, parents=True, exist_ok=True)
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
    include_blueprints: bool = False,
) -> SourcePayload:
    """Download (or reuse verified cached) official GitHub Release ZIP and validate its contents."""
    resolved_cache_dir = spec.release_cache_dir if cache_dir is None else cache_dir
    normalized = _normalize_release_tag(tag)
    token = _resolve_github_token(env_values)
    redact = (token,) if token else ()
    release = _fetch_github_release_metadata(spec, normalized, env_values=env_values, opener=opener)
    tag_name = _validate_github_tag_name(release.get("tag_name"), normalized)
    asset = _select_release_asset(spec, release, tag_name)
    if asset.expected_size is not None and asset.expected_size > MAX_ARCHIVE_BYTES:
        raise DeployRuntimeError(
            f"Release archive for {tag_name} exceeds maximum allowed size "
            f"({_format_byte_limit(MAX_ARCHIVE_BYTES)})."
        )

    _cache_root, cached_zip = _resolve_cached_release_path(spec, resolved_cache_dir, tag_name)
    extract_dir = _prepare_staging_dir(temp_dir, f"release-{tag_name}", context=f"tag {tag_name!r}")

    cached_payload = _try_cached_release(
        spec, cached_zip, extract_dir, asset, tag_name, include_blueprints=include_blueprints
    )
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
        with contextlib.suppress(OSError):
            err.close()
        raise DeployRuntimeError(
            f"Failed to download release archive for {tag_name}: HTTP {err.code}"
        ) from err
    except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError) as err:
        detail = _sanitize_error_text(str(err), redact_values=redact) or type(err).__name__
        raise DeployRuntimeError(
            f"Failed to download release archive for {tag_name}: {detail}"
        ) from err
    _verify_downloaded_asset(archive_bytes, asset, tag_name)

    # Extract and verify from a private staging file before atomically publishing into cache_dir.
    staged_zip = _prepare_staging_dir(
        temp_dir, f"download-{tag_name}.zip", context=f"tag {tag_name!r}"
    )
    try:
        write_atomic_archive(staged_zip, archive_bytes)
        payload = _extract_and_verify_release_zip(
            spec, staged_zip, extract_dir, tag_name, include_blueprints=include_blueprints
        )
    finally:
        staged_zip.unlink(missing_ok=True)
    write_atomic_archive(cached_zip, archive_bytes)
    return payload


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
        raise DeployRuntimeError(f"{cmd_label} failed: {_sanitize_error_text(str(err))}") from err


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
        raise DeployRuntimeError(_sanitize_error_text(proc.stderr) or "Failed to list Git tags.")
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
    include_blueprints: bool = False,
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

    archive_paths = [spec.source_relpath]
    if include_blueprints and spec.blueprints_relpath:
        archive_paths.append(spec.blueprints_relpath)
    archive_proc = _invoke_subprocess(
        lambda: subprocess.run(
            ["git", "archive", "--format=tar", tag_ref, "--", *archive_paths],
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
        err_text = _sanitize_error_text(archive_proc.stderr.decode("utf-8", errors="replace"))
        detail = f": {err_text}" if err_text else f" (exit code {archive_proc.returncode})"
        raise DeployRuntimeError(f"git archive failed for {resolved_tag}{detail}")
    if len(archive_proc.stdout) > MAX_ARCHIVE_BYTES:
        raise DeployRuntimeError(
            f"git archive output exceeds maximum allowed size "
            f"({_format_byte_limit(MAX_ARCHIVE_BYTES)})."
        )

    extract_dir = _prepare_staging_dir(
        temp_dir, f"git-{resolved_tag}", context=f"tag {resolved_tag!r}"
    )
    _reset_extract_dir(extract_dir)
    safe_extract_tar(io.BytesIO(archive_proc.stdout), extract_dir)
    base_root, integration_dir = _locate_extracted_root(extract_dir, spec.domain)
    return _build_verified_payload(
        spec,
        integration_dir,
        source_kind="release",
        source_label=f"Git tag {resolved_tag}",
        expected_version=resolved_tag.removeprefix("v"),
        blueprints_root=base_root if include_blueprints else None,
    )


def prepare_rollback_payload(spec: DeploySpec, archive_path: Path, temp_dir: Path) -> SourcePayload:
    """Extract and validate a local ``tmp/ha-backups/*.tar.gz`` backup archive."""
    if _CONTROL_CHAR_RE.search(str(archive_path)):
        safe_path = _sanitize_error_text(str(archive_path))
        raise DeployConfigError(f"Invalid rollback backup path: {safe_path!r}")
    resolved = archive_path.expanduser()
    if resolved.is_symlink():
        raise DeployConfigError(f"Symbolic link not allowed for rollback backup: {resolved}")
    if not resolved.is_file():
        raise DeployConfigError(f"Rollback backup archive not found: {resolved}")
    if resolved.stat().st_size > MAX_ARCHIVE_BYTES:
        raise DeployConfigError(
            f"Rollback backup archive exceeds maximum allowed size "
            f"({_format_byte_limit(MAX_ARCHIVE_BYTES)})."
        )
    extract_dir = _prepare_staging_dir(temp_dir, "rollback", context="rollback")
    _reset_extract_dir(extract_dir)
    safe_extract_tar(resolved, extract_dir)
    _base_root, integration_dir = _locate_extracted_root(extract_dir, spec.domain)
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
        detail = _strip_terminal_escapes(check_proc.stderr.strip() or check_proc.stdout.strip())
        suffix = f"\n{detail}" if detail else ""
        raise DeployConfigError(
            "Frontend bundle is out of date. Run `make frontend-build` (or pass --build), "
            f"or pass --skip-build-check to bypass.{suffix}"
        )


def _resolve_contained_subdir(base_dir: Path, relpath: str, *, label: str) -> Path:
    if base_dir.is_symlink():
        raise DeployConfigError(f"Symbolic link not allowed in {label}: {base_dir}")
    base_resolved = base_dir.resolve()
    cursor = base_dir
    for part in relpath.split("/"):
        cursor = cursor / part
        if cursor.is_symlink():
            raise DeployConfigError(f"Symbolic link not allowed in {label}: {cursor}")
    resolved_cursor = cursor.resolve()
    if not resolved_cursor.is_relative_to(base_resolved):
        raise DeployConfigError(f"Resolved {label} escapes base directory: {cursor}")
    return cursor


def prepare_local_payload(
    spec: DeploySpec,
    *,
    repo_root: Path | None = None,
    run_build: bool = False,
    skip_build_check: bool = False,
    include_blueprints: bool = False,
) -> SourcePayload:
    """Validate local frontend bundle freshness and load files from the working tree."""
    resolved_root = spec.repo_root if repo_root is None else repo_root
    if resolved_root.is_symlink():
        raise DeployConfigError(f"Symbolic link not allowed as repository root: {resolved_root}")
    if not resolved_root.is_dir():
        raise DeployConfigError(f"Repository root directory does not exist: {resolved_root}")
    if run_build:
        _run_frontend_build(spec, resolved_root)
    elif not skip_build_check and spec.bundle_check_cmd:
        _check_frontend_bundle(spec, resolved_root)

    source_dir = _resolve_contained_subdir(
        resolved_root, spec.source_relpath, label="source directory"
    )
    label = _describe_local_git_source(resolved_root)
    return _build_verified_payload(
        spec,
        source_dir,
        source_kind="local",
        source_label=label,
        blueprints_root=resolved_root if include_blueprints else None,
    )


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
    branch = _sanitize_error_text(branch_proc.stdout)
    sha = _sanitize_error_text(sha_proc.stdout)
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
    blueprints_root: Path | None = None,
) -> SourcePayload:
    if integration_dir.is_symlink():
        raise DeployConfigError(f"Symbolic link not allowed in deploy source: {integration_dir}")
    manifest = read_manifest(integration_dir)
    raw_domain = manifest.get("domain")
    raw_version = manifest.get("version")
    domain = raw_domain.strip() if isinstance(raw_domain, str) else ""
    version = raw_version.strip() if isinstance(raw_version, str) else ""
    if domain != spec.domain:
        shown = _sanitize_error_text(repr(domain))
        raise DeployConfigError(f"Manifest domain mismatch: expected {spec.domain!r}, got {shown}.")
    if not version:
        raise DeployConfigError("manifest.json is missing a 'version' field.")
    if _CONTROL_CHAR_RE.search(version):
        raise DeployConfigError(
            "manifest.json 'version' field contains invalid control characters."
        )
    if expected_version is not None and version != expected_version:
        raise DeployRuntimeError(
            f"Release integrity mismatch: tag expects v{expected_version}, "
            f"but manifest.json declares v{version}."
        )
    files = collect_directory_hashes(integration_dir)
    if "manifest.json" not in files:
        raise DeployConfigError("Deploy payload is missing manifest.json.")

    blueprints_dir: Path | None = None
    blueprint_files: dict[str, str] = {}
    if blueprints_root is not None and spec.blueprints_relpath:
        candidate = _resolve_contained_subdir(
            blueprints_root, spec.blueprints_relpath, label="blueprints directory"
        )
        if not candidate.is_dir():
            raise DeployConfigError(
                f"Blueprints directory not found in source: {spec.blueprints_relpath}"
            )
        blueprint_files = collect_directory_hashes(candidate)
        if not blueprint_files:
            raise DeployConfigError(f"No blueprint files found under {spec.blueprints_relpath}.")
        blueprints_dir = candidate

    return SourcePayload(
        source_kind=source_kind,
        source_label=source_label,
        version=version,
        domain=domain,
        root_dir=integration_dir,
        files=files,
        blueprints_dir=blueprints_dir,
        blueprint_files=blueprint_files,
    )
