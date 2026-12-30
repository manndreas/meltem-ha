"""Pure-stdlib helpers for scheduled Home Assistant compatibility and link-check workflows."""

from __future__ import annotations

import argparse
import base64
import http.client
import io
import json
import os
import re
import ssl
import subprocess
import sys
import tempfile
import tomllib
import urllib.error
import urllib.parse
import urllib.request
import zlib
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import IO, Final, Literal, override

REPO_ROOT: Final = Path(__file__).resolve().parent.parent
DEFAULT_PYPROJECT_PATH: Final = REPO_ROOT / "pyproject.toml"

PYPI_HOMEASSISTANT_URL: Final = "https://pypi.org/pypi/homeassistant/json"
GITHUB_HA_CORE_DEV_COMMIT_URL: Final = (
    "https://api.github.com/repos/home-assistant/core/commits/dev"
)
DEFAULT_HTTP_TIMEOUT_SECONDS: Final = 30
MAX_HTTP_RESPONSE_BYTES: Final = 32 * 1024 * 1024
_HTTP_READ_CHUNK_BYTES: Final = 65_536
USER_AGENT: Final = "meltem-ha-scheduled-ci/1.0"

MAX_ISSUE_BODY_CHARS: Final = 12_000
MAX_EXCERPT_LINES: Final = 60
MAX_EXCERPT_BYTES: Final = 4_000
MAX_BROKEN_LINKS_SHOWN: Final = 100
MAX_PACKED_REPORT_B64_CHARS: Final = 32_000
MAX_LYCHEE_REPORT_BYTES: Final = 16 * 1024 * 1024
MAX_UNPACKED_REPORT_BYTES: Final = 1_048_576
MAX_LINK_URL_CHARS: Final = 512
MAX_LINK_STATUS_CHARS: Final = 256
MAX_LINK_FILE_PATH_CHARS: Final = 256
MAX_PARSE_ERROR_CHARS: Final = 256

HA_COMPAT_MARKER_PREFIX: Final = "meltem-ha-ci:ha-compat:"
LINK_CHECK_MARKER: Final = "<!-- meltem-ha-ci:link-check -->"

_ALLOWED_FETCH_HOSTS: Final[frozenset[str]] = frozenset({"pypi.org", "api.github.com"})
_SENSITIVE_REDIRECT_HEADERS: Final[frozenset[str]] = frozenset(
    {"authorization", "cookie", "proxy-authorization"}
)
_TRUSTED_BOT_AUTHORS: Final[frozenset[str]] = frozenset(
    {"app/github-actions", "github-actions[bot]", "github-actions"}
)
_CONTROL_CHAR_RE: Final = re.compile(r"[\x00-\x1f\x7f]+")

EXCLUDED_COMPAT_DEV_PACKAGES: Final[frozenset[str]] = frozenset(
    {
        "habluetooth",
        "homeassistant",
        "mypy",
        "pytest-homeassistant",
        "ruff",
    }
)

_REPO_RE: Final = re.compile(r"^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$")
_SHA_RE: Final = re.compile(r"^[0-9a-f]{40}$")
_MARKER_KEY_RE: Final = re.compile(r"^[A-Za-z0-9._+-]+$")
_DOMAIN_RE: Final = re.compile(r"^[a-z0-9_]+$")
_HA_PIN_RE: Final = re.compile(r"^homeassistant==([0-9A-Za-z._+-]+)$")
_REQ_NAME_RE: Final = re.compile(r"^\s*([A-Za-z0-9][A-Za-z0-9._-]*)")
_ANSI_ESCAPE_RE: Final = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)")
_PEP440_RE: Final = re.compile(
    r"^(?:(?P<epoch>\d+)!)?"
    r"(?P<release>\d+(?:\.\d+)*)"
    r"(?:(?P<pre_l>a|b|rc)(?P<pre_n>\d+))?"
    r"(?:\.post(?P<post>\d+))?"
    r"(?:\.dev(?P<dev>\d+))?$"
)
_PRE_ORDER: Final[dict[str, int]] = {"a": 0, "b": 1, "rc": 2}
_VALID_CHANNELS: Final[frozenset[str]] = frozenset({"beta", "dev"})
_VALID_DISPATCH_CHANNELS: Final[frozenset[str]] = frozenset({"beta", "dev", "both"})

type FetchJsonFn = Callable[[str, Mapping[str, str]], object]
type RunCmdFn = Callable[..., subprocess.CompletedProcess[str]]
type Pep440Key = tuple[int, tuple[int, ...], int, int, int, int, int, int, int]


class ScheduledCIError(RuntimeError):
    """Error raised when a scheduled CI helper step fails."""


@dataclass(frozen=True, slots=True)
class HATarget:
    """Resolved Home Assistant compatibility target for beta or dev testing."""

    channel: Literal["beta", "dev"]
    version: str
    pinned_version: str
    ha_spec: str
    pytest_ha_spec: str
    marker_key: str
    is_newer_than_pin: bool
    commit_sha: str = ""

    def to_outputs(self, *, prefix: str = "") -> dict[str, str]:
        """Return GitHub Actions output key-value pairs with an optional key prefix."""
        base = {
            "channel": self.channel,
            "version": self.version,
            "pinned_version": self.pinned_version,
            "ha_spec": self.ha_spec,
            "pytest_ha_spec": self.pytest_ha_spec,
            "marker_key": self.marker_key,
            "is_newer_than_pin": "true" if self.is_newer_than_pin else "false",
        }
        if self.commit_sha:
            base["commit_sha"] = self.commit_sha
        return {f"{prefix}{key}": value for key, value in base.items()}


@dataclass(frozen=True, slots=True)
class BrokenLink:
    """A single broken link entry reported by lychee."""

    url: str
    status: str


@dataclass(frozen=True, slots=True)
class LinkCheckReport:
    """Parsed summary and bounded broken-link list from a lychee JSON report."""

    total: int
    successful: int
    excluded: int
    broken_count: int
    broken_by_file: tuple[tuple[str, tuple[BrokenLink, ...]], ...]
    truncated_count: int = 0
    parse_error: str = ""

    def to_compact_dict(self) -> dict[str, object]:
        """Serialize to a compact JSON-compatible dictionary."""
        return {
            "total": self.total,
            "successful": self.successful,
            "excluded": self.excluded,
            "broken_count": self.broken_count,
            "truncated_count": self.truncated_count,
            "parse_error": self.parse_error,
            "broken_by_file": [
                {
                    "file": file_path,
                    "links": [{"url": link.url, "status": link.status} for link in links],
                }
                for file_path, links in self.broken_by_file
            ],
        }


@dataclass(frozen=True, slots=True)
class OpenIssue:
    """Minimal representation of an open GitHub issue."""

    number: int
    title: str
    body: str
    author_login: str = ""


@dataclass(frozen=True, slots=True)
class IssueAction:
    """Result of reconciling a tracking issue on GitHub."""

    action: Literal["created", "updated", "closed", "noop"]
    issue_number: int | None
    marker: str


def _resolve_optional_path(explicit: str | None, env_var: str) -> Path | None:
    raw = os.environ.get(env_var, "") if explicit is None else explicit
    cleaned = raw.strip()
    return Path(cleaned) if cleaned else None


def emit_github_outputs(entries: Mapping[str, str], github_output: Path | None) -> None:
    """Write ``key=value`` lines to ``GITHUB_OUTPUT`` when configured and echo to stdout."""
    lines: list[str] = []
    for key, value in entries.items():
        if "\n" in key or "\r" in key or "\n" in value or "\r" in value:
            raise ScheduledCIError(f"Invalid newline in GitHub output entry {key!r}.")
        lines.append(f"{key}={value}")

    if github_output is not None:
        try:
            with github_output.open("a", encoding="utf-8") as handle:
                handle.write("\n".join(lines) + "\n")
        except OSError as exc:
            raise ScheduledCIError(
                f"Failed to write GITHUB_OUTPUT ({github_output}): {exc}"
            ) from exc

    for line in lines:
        print(line)


def write_step_summary(markdown: str, summary_path: Path | None) -> None:
    """Append Markdown to ``GITHUB_STEP_SUMMARY`` when configured."""
    if summary_path is None:
        return
    try:
        with summary_path.open("a", encoding="utf-8") as handle:
            handle.write(markdown.rstrip() + "\n")
    except OSError as exc:
        raise ScheduledCIError(
            f"Failed to write GITHUB_STEP_SUMMARY ({summary_path}): {exc}"
        ) from exc


def _validate_repo(repo: str) -> str:
    cleaned = repo.strip()
    if not _REPO_RE.fullmatch(cleaned) or ".." in cleaned:
        raise ScheduledCIError(f"Invalid GitHub repository {repo!r}; expected 'owner/name'.")
    return cleaned


def _validate_marker_key(marker_key: str) -> str:
    cleaned = marker_key.strip()
    if not _MARKER_KEY_RE.fullmatch(cleaned):
        raise ScheduledCIError(f"Invalid marker key {marker_key!r}.")
    return cleaned


def build_ha_compat_marker(marker_key: str) -> str:
    """Build the deterministic HTML marker comment for a compatibility tracking issue."""
    clean_key = _validate_marker_key(marker_key)
    return f"<!-- {HA_COMPAT_MARKER_PREFIX}{clean_key} -->"


def _load_dev_dependencies(pyproject_path: Path) -> list[str]:
    try:
        raw_text = pyproject_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise ScheduledCIError(f"Failed to read {pyproject_path}: {exc}") from exc

    try:
        data = tomllib.loads(raw_text)
    except tomllib.TOMLDecodeError as exc:
        raise ScheduledCIError(f"Failed to parse {pyproject_path}: {exc}") from exc

    dep_groups = data.get("dependency-groups")
    if not isinstance(dep_groups, dict):
        raise ScheduledCIError(f"Missing [dependency-groups] table in {pyproject_path}.")

    dev_deps = dep_groups.get("dev")
    if not isinstance(dev_deps, list) or not all(isinstance(item, str) for item in dev_deps):
        raise ScheduledCIError(f"Missing or malformed [dependency-groups].dev in {pyproject_path}.")
    return [str(item) for item in dev_deps]


def _normalize_pkg_name(requirement: str) -> str:
    match = _REQ_NAME_RE.match(requirement)
    if not match:
        raise ScheduledCIError(f"Cannot parse package name from requirement {requirement!r}.")
    return re.sub(r"[-_.]+", "-", match.group(1)).lower()


def read_pinned_ha_version(pyproject_path: Path = DEFAULT_PYPROJECT_PATH) -> str:
    """Return the pinned ``homeassistant==<ver>`` version from ``pyproject.toml``."""
    dev_deps = _load_dev_dependencies(pyproject_path)
    matches = [item for item in dev_deps if item.startswith("homeassistant==")]
    if not matches:
        raise ScheduledCIError(
            f"No pinned 'homeassistant==...' requirement found in {pyproject_path}."
        )
    if len(matches) > 1:
        raise ScheduledCIError(
            f"Multiple 'homeassistant==...' requirements found in {pyproject_path}: {matches!r}."
        )
    match = _HA_PIN_RE.fullmatch(matches[0])
    if not match:
        raise ScheduledCIError(f"Invalid homeassistant version pin {matches[0]!r}.")
    return match.group(1)


def _load_manifest_json(manifest_path: Path) -> dict[str, object]:
    try:
        raw_text = manifest_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise ScheduledCIError(f"Failed to read {manifest_path}: {exc}") from exc
    try:
        data = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        raise ScheduledCIError(f"Failed to parse {manifest_path}: {exc}") from exc
    if not isinstance(data, dict):
        raise ScheduledCIError(f"Expected JSON object in {manifest_path}.")
    return {str(key): value for key, value in data.items()}


def _manifest_str_list(data: Mapping[str, object], key: str, manifest_path: Path) -> list[str]:
    raw = data.get(key)
    if raw is None:
        return []
    if not isinstance(raw, list) or not all(isinstance(item, str) for item in raw):
        raise ScheduledCIError(f"Malformed {key!r} list in {manifest_path}.")
    return [item.strip() for item in raw if item.strip()]


def _find_ha_components_dir(ha_venv: Path) -> Path:
    candidates = [
        *sorted(ha_venv.glob("lib/python*/site-packages/homeassistant/components")),
        ha_venv / "Lib" / "site-packages" / "homeassistant" / "components",
    ]
    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    raise ScheduledCIError(
        f"Could not locate homeassistant/components inside virtualenv {ha_venv}."
    )


def _collect_custom_manifest_deps(
    custom_components_dir: Path,
) -> tuple[list[str], list[str]]:
    if not custom_components_dir.is_dir():
        return [], []
    domains: list[str] = []
    requirements: list[str] = []
    for manifest_path in sorted(custom_components_dir.glob("*/manifest.json")):
        data = _load_manifest_json(manifest_path)
        for dep in _manifest_str_list(data, "dependencies", manifest_path):
            if not _DOMAIN_RE.fullmatch(dep):
                raise ScheduledCIError(f"Invalid dependency domain {dep!r} in {manifest_path}.")
            domains.append(dep)
        requirements.extend(_manifest_str_list(data, "requirements", manifest_path))
    return domains, requirements


def _collect_ha_component_requirements(
    ha_components_dir: Path,
    root_domains: Sequence[str],
) -> list[str]:
    queue = list(root_domains)
    visited: set[str] = set()
    requirements: list[str] = []
    while queue:
        domain = queue.pop(0)
        if domain in visited:
            continue
        visited.add(domain)
        manifest_path = ha_components_dir / domain / "manifest.json"
        if not manifest_path.is_file():
            continue
        data = _load_manifest_json(manifest_path)
        requirements.extend(_manifest_str_list(data, "requirements", manifest_path))
        for dep in _manifest_str_list(data, "dependencies", manifest_path):
            if _DOMAIN_RE.fullmatch(dep) and dep not in visited:
                queue.append(dep)
    return requirements


def extract_compat_extra_deps(
    pyproject_path: Path = DEFAULT_PYPROJECT_PATH,
    *,
    ha_venv: Path | None = None,
    custom_components_dir: Path | None = None,
) -> tuple[str, ...]:
    """Return non-HA dev requirements needed to run tests against HA beta/dev.

    When ``ha_venv`` is supplied, requirements declared by Home Assistant's
    installed built-in components (matching ``custom_components/*/manifest.json``
    ``dependencies``) are read directly from ``ha_venv`` and override any
    matching package pins in ``pyproject.toml`` so older pins (such as
    ``pymodbus`` or ``modbus-connection``) do not break HA beta/dev.
    """
    dev_deps = _load_dev_dependencies(pyproject_path)
    ha_component_reqs: list[str] = []
    integration_reqs: list[str] = []
    overridden_pkgs: set[str] = set()

    if ha_venv is not None:
        components_root = (
            pyproject_path.parent / "custom_components"
            if custom_components_dir is None
            else custom_components_dir
        )
        root_domains, integration_reqs = _collect_custom_manifest_deps(components_root)
        if root_domains:
            ha_components_dir = _find_ha_components_dir(ha_venv)
            ha_component_reqs = _collect_ha_component_requirements(ha_components_dir, root_domains)
            overridden_pkgs = {_normalize_pkg_name(req) for req in ha_component_reqs}

    result: list[str] = []
    seen: set[str] = set()

    def _append_unique(items: Sequence[str]) -> None:
        for req in items:
            if req not in seen:
                seen.add(req)
                result.append(req)

    _append_unique(ha_component_reqs)
    _append_unique(integration_reqs)
    for req in dev_deps:
        pkg = _normalize_pkg_name(req)
        if pkg in EXCLUDED_COMPAT_DEV_PACKAGES or pkg in overridden_pkgs:
            continue
        _append_unique((req,))
    return tuple(result)


def parse_pep440_key(version: str, *, allow_dev: bool = True) -> Pep440Key | None:
    """Parse a standard PEP 440 version string into a comparable sort key.

    Returns ``None`` for unrecognized or whitespace-padded version strings, or
    when ``allow_dev`` is ``False`` and the version carries a ``.devN`` suffix.
    """
    if not version or version != version.strip():
        return None
    match = _PEP440_RE.fullmatch(version)
    if not match:
        return None
    dev_raw = match.group("dev")
    if dev_raw is not None and not allow_dev:
        return None

    epoch = int(match.group("epoch") or 0)
    release_parts = [int(part) for part in match.group("release").split(".")]
    while len(release_parts) > 1 and release_parts[-1] == 0:
        release_parts.pop()
    release = tuple(release_parts)

    pre_l = match.group("pre_l")
    pre_n = match.group("pre_n")
    post_raw = match.group("post")

    if pre_l is not None and pre_n is not None:
        stage = -1
        pre_rank = _PRE_ORDER[pre_l]
        pre_num = int(pre_n)
    elif dev_raw is not None and post_raw is None:
        stage = -2
        pre_rank = 0
        pre_num = 0
    else:
        stage = 0
        pre_rank = 0
        pre_num = 0

    post_flag = 1 if post_raw is not None else 0
    post_num = int(post_raw) if post_raw is not None else 0
    dev_flag = 0 if dev_raw is not None else 1
    dev_num = int(dev_raw) if dev_raw is not None else 0

    return (epoch, release, stage, pre_rank, pre_num, post_flag, post_num, dev_flag, dev_num)


def _has_control_or_whitespace(value: str) -> bool:
    return any(ch.isspace() or ord(ch) < 0x20 or ord(ch) == 0x7F for ch in value)


def _is_allowed_fetch_url(url: str) -> bool:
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
    return parsed.hostname.lower() in _ALLOWED_FETCH_HOSTS


def _strip_sensitive_headers(req: urllib.request.Request) -> None:
    for header_map in (req.headers, req.unredirected_hdrs):
        for key in [k for k in header_map if k.lower() in _SENSITIVE_REDIRECT_HEADERS]:
            del header_map[key]


class _SafeFetchRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Allow HTTPS redirects only to allowlisted hosts, stripping credentials cross-host."""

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
        try:
            target = urllib.parse.urljoin(req.full_url, newurl)
        except ValueError as exc:
            raise ScheduledCIError(
                f"Refusing untrusted or non-HTTPS redirect target: {newurl!r}"
            ) from exc
        if not _is_allowed_fetch_url(target):
            raise ScheduledCIError(f"Refusing untrusted or non-HTTPS redirect target: {target!r}")
        super_fp: IO[bytes] = io.BytesIO() if fp is None else fp
        super_headers = self._as_http_message(headers)
        redirected = super().redirect_request(req, super_fp, code, msg, super_headers, target)
        if redirected is None:
            return None
        origin_host = (urllib.parse.urlsplit(req.full_url).hostname or "").lower()
        target_host = (urllib.parse.urlsplit(target).hostname or "").lower()
        if origin_host != target_host:
            _strip_sensitive_headers(redirected)
        return redirected


def _build_safe_opener() -> urllib.request.OpenerDirector:
    """Build an HTTPS-only opener (no http://, file://, or ftp://) with safe redirects."""
    opener = urllib.request.OpenerDirector()
    for handler in (
        urllib.request.ProxyHandler(),
        urllib.request.UnknownHandler(),
        urllib.request.HTTPSHandler(context=ssl.create_default_context()),
        urllib.request.HTTPDefaultErrorHandler(),
        _SafeFetchRedirectHandler(),
        urllib.request.HTTPErrorProcessor(),
    ):
        opener.add_handler(handler)
    return opener


def _parse_declared_content_length(response: object) -> int | None:
    if getattr(response, "chunked", False):
        return None
    headers: object = getattr(response, "headers", None)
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


def _fetch_json(
    url: str,
    headers: Mapping[str, str],
    *,
    max_bytes: int = MAX_HTTP_RESPONSE_BYTES,
    opener: urllib.request.OpenerDirector | None = None,
) -> object:
    if not _is_allowed_fetch_url(url):
        raise ScheduledCIError(f"Refusing untrusted or non-HTTPS URL: {url!r}")
    req_headers = {"User-Agent": USER_AGENT, **headers}
    request = urllib.request.Request(url, headers=req_headers)
    active_opener = _build_safe_opener() if opener is None else opener
    try:
        with active_opener.open(request, timeout=DEFAULT_HTTP_TIMEOUT_SECONDS) as response:
            declared_length = _parse_declared_content_length(response)
            if declared_length is not None and declared_length > max_bytes:
                raise ScheduledCIError(
                    f"HTTP response from {url} exceeded maximum size ({max_bytes} bytes)."
                )
            buf = bytearray()
            limit = max_bytes + 1
            while len(buf) < limit:
                chunk = response.read(min(_HTTP_READ_CHUNK_BYTES, limit - len(buf)))
                if not chunk:
                    break
                buf.extend(chunk)
            if len(buf) > max_bytes:
                raise ScheduledCIError(
                    f"HTTP response from {url} exceeded maximum size ({max_bytes} bytes)."
                )
            raw = bytes(buf).decode("utf-8")
    except ScheduledCIError:
        raise
    except (
        urllib.error.URLError,
        http.client.HTTPException,
        TimeoutError,
        OSError,
        UnicodeDecodeError,
    ) as exc:
        raise ScheduledCIError(f"HTTP request to {url} failed: {exc}") from exc

    try:
        return json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ScheduledCIError(f"Invalid JSON returned from {url}: {exc}") from exc


def _is_usable_pypi_release(files: object) -> bool:
    if not isinstance(files, list) or not files:
        return False
    return any(isinstance(item, dict) and not bool(item.get("yanked", False)) for item in files)


def _resolve_beta_target(
    pinned_version: str,
    *,
    fetch_json: FetchJsonFn,
) -> HATarget:
    pinned_key = parse_pep440_key(pinned_version, allow_dev=True)
    if pinned_key is None:
        raise ScheduledCIError(f"Cannot parse pinned Home Assistant version {pinned_version!r}.")

    payload = fetch_json(PYPI_HOMEASSISTANT_URL, {"Accept": "application/json"})
    if not isinstance(payload, dict):
        raise ScheduledCIError("Unexpected non-object JSON from PyPI homeassistant endpoint.")

    releases = payload.get("releases")
    if not isinstance(releases, dict):
        raise ScheduledCIError("Missing 'releases' object in PyPI homeassistant JSON.")

    candidates: list[tuple[Pep440Key, str]] = []
    for raw_ver, files in releases.items():
        if (
            not isinstance(raw_ver, str)
            or raw_ver != raw_ver.strip()
            or not _is_usable_pypi_release(files)
        ):
            continue
        key = parse_pep440_key(raw_ver, allow_dev=False)
        if key is not None:
            candidates.append((key, raw_ver))

    if not candidates:
        raise ScheduledCIError("No usable Home Assistant releases found on PyPI.")

    newer = [item for item in candidates if item[0] > pinned_key]
    selected_key, selected_ver = max(newer if newer else candidates, key=lambda item: item[0])
    is_newer = selected_key > pinned_key

    return HATarget(
        channel="beta",
        version=selected_ver,
        pinned_version=pinned_version,
        ha_spec=f"homeassistant=={selected_ver}",
        pytest_ha_spec=(
            "pytest-homeassistant @ "
            f"https://github.com/home-assistant/core/archive/refs/tags/{selected_ver}.tar.gz"
            "#subdirectory=packages/pytest-homeassistant"
        ),
        marker_key=f"beta-{selected_ver}",
        is_newer_than_pin=is_newer,
    )


def _resolve_dev_target(
    pinned_version: str,
    *,
    fetch_json: FetchJsonFn,
) -> HATarget:
    headers: dict[str, str] = {"Accept": "application/vnd.github+json"}
    token = (os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN") or "").strip()
    if token:
        if _has_control_or_whitespace(token):
            raise ScheduledCIError(
                "GH_TOKEN / GITHUB_TOKEN must not contain whitespace or control characters."
            )
        headers["Authorization"] = f"Bearer {token}"

    payload = fetch_json(GITHUB_HA_CORE_DEV_COMMIT_URL, headers)
    if not isinstance(payload, dict):
        raise ScheduledCIError("Unexpected non-object JSON from GitHub commits API.")

    raw_sha = payload.get("sha")
    if not isinstance(raw_sha, str) or not _SHA_RE.fullmatch(raw_sha):
        raise ScheduledCIError(
            f"Missing or invalid commit SHA from home-assistant/core dev: {raw_sha!r}."
        )

    short_sha = raw_sha[:7]
    return HATarget(
        channel="dev",
        version=f"dev-{short_sha}",
        pinned_version=pinned_version,
        ha_spec=f"homeassistant @ https://github.com/home-assistant/core/archive/{raw_sha}.tar.gz",
        pytest_ha_spec=(
            "pytest-homeassistant @ "
            f"https://github.com/home-assistant/core/archive/{raw_sha}.tar.gz"
            "#subdirectory=packages/pytest-homeassistant"
        ),
        marker_key="dev",
        is_newer_than_pin=True,
        commit_sha=raw_sha,
    )


def resolve_ha_target(
    channel: str,
    *,
    pyproject_path: Path = DEFAULT_PYPROJECT_PATH,
    fetch_json: FetchJsonFn = _fetch_json,
) -> HATarget:
    """Resolve the Home Assistant target specification for ``beta`` or ``dev``."""
    clean_channel = channel.strip().lower()
    if clean_channel not in _VALID_CHANNELS:
        raise ScheduledCIError(f"Unsupported channel {channel!r}; expected 'beta' or 'dev'.")

    pinned_version = read_pinned_ha_version(pyproject_path)
    if clean_channel == "beta":
        return _resolve_beta_target(pinned_version, fetch_json=fetch_json)
    return _resolve_dev_target(pinned_version, fetch_json=fetch_json)


def resolve_channels(event_name: str, input_channel: str) -> tuple[bool, bool]:
    """Return ``(run_beta, run_dev)`` for schedule or workflow_dispatch runs."""
    if event_name.strip() != "workflow_dispatch":
        return (True, False)
    selected = input_channel.strip().lower() or "beta"
    if selected not in _VALID_DISPATCH_CHANNELS:
        raise ScheduledCIError(
            f"Invalid dispatch channel {input_channel!r}; expected 'beta', 'dev', or 'both'."
        )
    return (selected in {"beta", "both"}, selected in {"dev", "both"})


def strip_ansi(text: str) -> str:
    """Remove ANSI terminal escape sequences from log text."""
    return _ANSI_ESCAPE_RE.sub("", text)


def extract_log_excerpt(
    text: str,
    *,
    max_lines: int = MAX_EXCERPT_LINES,
    max_bytes: int = MAX_EXCERPT_BYTES,
) -> str:
    """Return a clean tail excerpt bounded by line count and UTF-8 byte length."""
    cleaned = strip_ansi(text).replace("\r\n", "\n").replace("\r", "\n").strip()
    if not cleaned:
        return ""
    lines = cleaned.splitlines()
    if len(lines) > max_lines:
        lines = lines[-max_lines:]
    tail = "\n".join(lines)
    encoded = tail.encode("utf-8")
    if len(encoded) <= max_bytes:
        return tail
    trimmed = encoded[-max_bytes:].decode("utf-8", errors="ignore")
    # Drop a potentially split first line for clean readability.
    _, sep, rest = trimmed.partition("\n")
    return (rest if sep else trimmed).strip()


def encode_excerpt_file(log_path: Path | None) -> str:
    """Read a log file, extract a bounded tail excerpt, and base64-encode it."""
    if log_path is None or not log_path.is_file():
        return ""
    try:
        raw = log_path.read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        raise ScheduledCIError(f"Failed to read log file {log_path}: {exc}") from exc
    excerpt = extract_log_excerpt(raw)
    if not excerpt:
        return ""
    return base64.b64encode(excerpt.encode("utf-8")).decode("ascii")


def decode_excerpt_b64(encoded: str) -> str:
    """Decode a base64-encoded log excerpt, returning empty string when unset."""
    cleaned = encoded.strip()
    if not cleaned:
        return ""
    try:
        raw_bytes = base64.b64decode(cleaned.encode("ascii"), validate=True)
    except (ValueError, UnicodeEncodeError) as exc:
        raise ScheduledCIError(f"Failed to decode base64 excerpt: {exc}") from exc
    return extract_log_excerpt(raw_bytes.decode("utf-8", errors="replace"))


def _truncate_text(text: str, *, max_chars: int) -> str:
    cleaned = text.strip()
    if len(cleaned) <= max_chars:
        return cleaned
    if max_chars <= 3:
        return cleaned[:max_chars]
    return cleaned[: max_chars - 3].rstrip() + "..."


def _format_inline_code(text: str, *, max_chars: int) -> str:
    """Render untrusted text as a single-line CommonMark inline code span."""
    cleaned = re.sub(r"\s+", " ", _CONTROL_CHAR_RE.sub(" ", text)).strip()
    if not cleaned:
        return "` `"
    cleaned = _truncate_text(cleaned, max_chars=max_chars)
    longest = max((len(match.group(0)) for match in re.finditer(r"`+", cleaned)), default=0)
    fence = "`" * (longest + 1)
    if cleaned.startswith(("`", " ")) or cleaned.endswith(("`", " ")):
        return f"{fence} {cleaned} {fence}"
    return f"{fence}{cleaned}{fence}"


def _wrap_code_block(content: str, lang: str = "text") -> str:
    longest = 0
    for match in re.finditer(r"`+", content):
        longest = max(longest, len(match.group(0)))
    fence = "`" * max(3, longest + 1)
    return f"{fence}{lang}\n{content}\n{fence}"


def _truncate_issue_body(body: str, *, max_chars: int = MAX_ISSUE_BODY_CHARS) -> str:
    if len(body) <= max_chars:
        return body
    suffix = "\n\n_(Truncated to fit issue size limit; see the workflow run for full output.)_\n"
    keep = max(0, max_chars - len(suffix))
    return body[:keep].rstrip() + suffix


def _format_lychee_status(status_obj: object) -> str:
    if isinstance(status_obj, str):
        return status_obj.strip() or "Failed"
    if not isinstance(status_obj, dict):
        return "Failed"
    code = status_obj.get("code")
    text = str(status_obj.get("text") or "").strip()
    details = str(status_obj.get("details") or "").strip()
    parts: list[str] = []
    if isinstance(code, int):
        parts.append(f"HTTP {code}")
    if text:
        parts.append(text)
    if details and details not in text:
        parts.append(details)
    return " - ".join(parts) if parts else "Failed"


def _extract_lychee_error_map(payload: Mapping[str, object]) -> dict[str, list[BrokenLink]]:
    grouped: dict[str, list[BrokenLink]] = {}
    for key in ("error_map", "fail_map"):
        raw_map = payload.get(key)
        if not isinstance(raw_map, dict):
            continue
        for file_key, entries in raw_map.items():
            if not isinstance(file_key, str) or not isinstance(entries, list):
                continue
            dest = grouped.setdefault(file_key, [])
            for entry in entries:
                if not isinstance(entry, dict):
                    continue
                url = _truncate_text(str(entry.get("url") or ""), max_chars=MAX_LINK_URL_CHARS)
                if not url:
                    continue
                status = _truncate_text(
                    _format_lychee_status(entry.get("status")),
                    max_chars=MAX_LINK_STATUS_CHARS,
                )
                dest.append(BrokenLink(url=url, status=status))
        if grouped:
            break
    return grouped


def _int_field(payload: Mapping[str, object], *keys: str) -> int:
    for key in keys:
        val = payload.get(key)
        if isinstance(val, int) and not isinstance(val, bool):
            return max(0, val)
    return 0


def parse_lychee_report(
    report_path: Path,
    *,
    max_links: int = MAX_BROKEN_LINKS_SHOWN,
    max_bytes: int = MAX_LYCHEE_REPORT_BYTES,
) -> LinkCheckReport:
    """Parse a lychee JSON report file into a bounded :class:`LinkCheckReport`."""
    if not report_path.is_file():
        return LinkCheckReport(
            total=0,
            successful=0,
            excluded=0,
            broken_count=0,
            broken_by_file=(),
            parse_error=f"lychee report file not found: {report_path}",
        )
    try:
        with report_path.open("rb") as handle:
            raw_bytes = handle.read(max_bytes + 1)
    except OSError as exc:
        return LinkCheckReport(
            total=0,
            successful=0,
            excluded=0,
            broken_count=0,
            broken_by_file=(),
            parse_error=f"Failed to read lychee report {report_path}: {exc}",
        )

    if len(raw_bytes) > max_bytes:
        return LinkCheckReport(
            total=0,
            successful=0,
            excluded=0,
            broken_count=0,
            broken_by_file=(),
            parse_error=(
                f"lychee report exceeds maximum allowed size ({max_bytes} bytes): {report_path}"
            ),
        )

    raw_text = raw_bytes.decode("utf-8", errors="replace").strip()

    if not raw_text:
        return LinkCheckReport(
            total=0,
            successful=0,
            excluded=0,
            broken_count=0,
            broken_by_file=(),
            parse_error=f"lychee report file is empty: {report_path}",
        )

    try:
        parsed: object = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        return LinkCheckReport(
            total=0,
            successful=0,
            excluded=0,
            broken_count=0,
            broken_by_file=(),
            parse_error=f"Invalid JSON in lychee report: {exc}",
        )

    if not isinstance(parsed, dict):
        return LinkCheckReport(
            total=0,
            successful=0,
            excluded=0,
            broken_count=0,
            broken_by_file=(),
            parse_error="Unexpected non-object JSON in lychee report.",
        )

    grouped = _extract_lychee_error_map(parsed)
    all_links_count = sum(len(items) for items in grouped.values())
    reported_errors = _int_field(parsed, "errors", "failures")
    broken_count = max(all_links_count, reported_errors)

    bounded_groups: list[tuple[str, tuple[BrokenLink, ...]]] = []
    shown = 0
    for file_path in sorted(grouped):
        if shown >= max_links:
            break
        remaining = max_links - shown
        slice_items = tuple(grouped[file_path][:remaining])
        if slice_items:
            bounded_groups.append((file_path, slice_items))
            shown += len(slice_items)

    truncated = max(0, broken_count - shown)
    return LinkCheckReport(
        total=_int_field(parsed, "total"),
        successful=_int_field(parsed, "successful"),
        excluded=_int_field(parsed, "excludes", "excluded"),
        broken_count=broken_count,
        broken_by_file=tuple(bounded_groups),
        truncated_count=truncated,
    )


def _encode_link_report(report: LinkCheckReport) -> str:
    payload = json.dumps(report.to_compact_dict(), separators=(",", ":")).encode("utf-8")
    return base64.b64encode(zlib.compress(payload, level=9)).decode("ascii")


def _trim_link_report(report: LinkCheckReport, *, max_total_links: int) -> LinkCheckReport:
    trimmed_groups: list[tuple[str, tuple[BrokenLink, ...]]] = []
    shown = 0
    for file_path, links in report.broken_by_file:
        if shown >= max_total_links:
            break
        remaining = max_total_links - shown
        slice_items = links[:remaining]
        if slice_items:
            trimmed_groups.append((file_path, slice_items))
            shown += len(slice_items)
    total_original_links = sum(len(links) for _, links in report.broken_by_file)
    total_broken = max(report.broken_count, total_original_links)
    return LinkCheckReport(
        total=report.total,
        successful=report.successful,
        excluded=report.excluded,
        broken_count=report.broken_count,
        broken_by_file=tuple(trimmed_groups),
        truncated_count=max(report.truncated_count, 0, total_broken - shown),
        parse_error=report.parse_error,
    )


def pack_link_report(report: LinkCheckReport) -> str:
    """Compress and base64-encode a :class:`LinkCheckReport` for GitHub job outputs."""
    encoded = _encode_link_report(report)
    if len(encoded) <= MAX_PACKED_REPORT_B64_CHARS:
        return encoded

    total_links = sum(len(links) for _, links in report.broken_by_file)
    summary_only = _trim_link_report(report, max_total_links=0)
    best_encoded = _encode_link_report(summary_only)
    if len(best_encoded) > MAX_PACKED_REPORT_B64_CHARS:
        compact_summary = LinkCheckReport(
            total=summary_only.total,
            successful=summary_only.successful,
            excluded=summary_only.excluded,
            broken_count=summary_only.broken_count,
            broken_by_file=(),
            truncated_count=summary_only.truncated_count,
            parse_error=_truncate_text(summary_only.parse_error, max_chars=MAX_PARSE_ERROR_CHARS),
        )
        return _encode_link_report(compact_summary)

    lo = 1
    hi = total_links - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        candidate = _encode_link_report(_trim_link_report(report, max_total_links=mid))
        if len(candidate) <= MAX_PACKED_REPORT_B64_CHARS:
            best_encoded = candidate
            lo = mid + 1
        else:
            hi = mid - 1
    return best_encoded


def unpack_link_report(encoded: str) -> LinkCheckReport:
    """Decode a packed base64+zlib :class:`LinkCheckReport` string."""
    cleaned = encoded.strip()
    if not cleaned:
        return LinkCheckReport(
            total=0,
            successful=0,
            excluded=0,
            broken_count=0,
            broken_by_file=(),
            parse_error="Missing packed link-check report payload.",
        )
    try:
        compressed = base64.b64decode(cleaned.encode("ascii"), validate=True)
        decomp = zlib.decompressobj()
        raw_bytes = decomp.decompress(compressed, MAX_UNPACKED_REPORT_BYTES + 1)
        if len(raw_bytes) > MAX_UNPACKED_REPORT_BYTES or decomp.unconsumed_tail:
            return LinkCheckReport(
                total=0,
                successful=0,
                excluded=0,
                broken_count=0,
                broken_by_file=(),
                parse_error=(
                    "Packed link-check report exceeds maximum unpacked size "
                    f"({MAX_UNPACKED_REPORT_BYTES} bytes)."
                ),
            )
        if not decomp.eof:
            return LinkCheckReport(
                total=0,
                successful=0,
                excluded=0,
                broken_count=0,
                broken_by_file=(),
                parse_error="Packed link-check report is truncated or malformed.",
            )
        parsed: object = json.loads(raw_bytes.decode("utf-8"))
    except (ValueError, UnicodeError, zlib.error, json.JSONDecodeError) as exc:
        return LinkCheckReport(
            total=0,
            successful=0,
            excluded=0,
            broken_count=0,
            broken_by_file=(),
            parse_error=f"Failed to decode packed link-check report: {exc}",
        )

    if not isinstance(parsed, dict):
        return LinkCheckReport(
            total=0,
            successful=0,
            excluded=0,
            broken_count=0,
            broken_by_file=(),
            parse_error="Packed link-check report did not decode to an object.",
        )

    groups: list[tuple[str, tuple[BrokenLink, ...]]] = []
    raw_groups = parsed.get("broken_by_file")
    if isinstance(raw_groups, list):
        for group in raw_groups:
            if not isinstance(group, dict):
                continue
            file_path = str(group.get("file") or "")
            raw_links = group.get("links")
            if not file_path or not isinstance(raw_links, list):
                continue
            links = tuple(
                BrokenLink(
                    url=str(item.get("url") or ""),
                    status=str(item.get("status") or "Failed"),
                )
                for item in raw_links
                if isinstance(item, dict) and str(item.get("url") or "")
            )
            if links:
                groups.append((file_path, links))

    return LinkCheckReport(
        total=_int_field(parsed, "total"),
        successful=_int_field(parsed, "successful"),
        excluded=_int_field(parsed, "excluded"),
        broken_count=_int_field(parsed, "broken_count"),
        broken_by_file=tuple(groups),
        truncated_count=_int_field(parsed, "truncated_count"),
        parse_error=str(parsed.get("parse_error") or ""),
    )


def _run_gh(args: Sequence[str], *, runner: RunCmdFn = subprocess.run) -> str:
    try:
        proc = runner(
            ["gh", *args],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )
    except FileNotFoundError as exc:
        raise ScheduledCIError("Required command not found: gh") from exc
    except OSError as exc:
        raise ScheduledCIError(f"Failed to execute gh: {exc}") from exc

    if proc.returncode != 0:
        detail = proc.stderr.strip() or proc.stdout.strip() or f"exit code {proc.returncode}"
        raise ScheduledCIError(f"gh {' '.join(args[:3])} failed: {detail}")
    return proc.stdout


def list_open_issues(repo: str, *, runner: RunCmdFn = subprocess.run) -> list[OpenIssue]:
    """Return open bot-authored issues for ``repo`` using ``gh issue list``."""
    clean_repo = _validate_repo(repo)
    # GitHub's GraphQL createdBy filter matches ``github-actions[bot]`` (passing
    # ``app/github-actions`` returns an empty list even though JSON author.login
    # reports ``app/github-actions``).
    raw = _run_gh(
        [
            "issue",
            "list",
            "--repo",
            clean_repo,
            "--state",
            "open",
            "--author",
            "github-actions[bot]",
            "--limit",
            "100",
            "--json",
            "number,title,body,author",
        ],
        runner=runner,
    )
    try:
        parsed: object = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ScheduledCIError(f"Invalid JSON from gh issue list: {exc}") from exc

    if not isinstance(parsed, list):
        raise ScheduledCIError("Unexpected non-list JSON from gh issue list.")

    issues: list[OpenIssue] = []
    for entry in parsed:
        if not isinstance(entry, dict):
            continue
        number = entry.get("number")
        title = entry.get("title")
        body = entry.get("body")
        author = entry.get("author")
        author_login = str(author.get("login") or "").strip() if isinstance(author, dict) else ""
        if author_login.lower() not in _TRUSTED_BOT_AUTHORS:
            continue
        if isinstance(number, int) and not isinstance(number, bool):
            issues.append(
                OpenIssue(
                    number=number,
                    title=str(title or ""),
                    body=str(body or ""),
                    author_login=author_login,
                )
            )
    return issues


def _first_non_empty_line(text: str) -> str:
    return next((line.strip() for line in text.splitlines() if line.strip()), "")


def find_open_issues_by_marker(issues: Sequence[OpenIssue], marker: str) -> list[OpenIssue]:
    """Return all open issues whose first non-empty body line equals ``marker``."""
    return [issue for issue in issues if _first_non_empty_line(issue.body) == marker]


def find_open_issue_by_marker(issues: Sequence[OpenIssue], marker: str) -> OpenIssue | None:
    """Return the first open issue whose first non-empty body line equals ``marker``."""
    matches = find_open_issues_by_marker(issues, marker)
    return matches[0] if matches else None


def _parse_created_issue_number(stdout: str) -> int | None:
    match = re.search(r"/issues/(\d+)\b", stdout)
    return int(match.group(1)) if match else None


def upsert_tracking_issue(
    repo: str,
    *,
    marker: str,
    title: str,
    body: str,
    dry_run: bool = False,
    runner: RunCmdFn = subprocess.run,
) -> IssueAction:
    """Create or update a single deduplicated open tracking issue keyed by ``marker``."""
    clean_repo = _validate_repo(repo)
    bounded_body = _truncate_issue_body(body)
    if _first_non_empty_line(bounded_body) != marker:
        raise ScheduledCIError("Tracking issue body is missing its deduplication marker.")

    if dry_run:
        print(f"[dry-run] Would upsert tracking issue for {marker} in {clean_repo}: {title}")
        return IssueAction(action="noop", issue_number=None, marker=marker)

    existing = find_open_issue_by_marker(list_open_issues(clean_repo, runner=runner), marker)
    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", suffix=".md", delete=False
        ) as handle:
            handle.write(bounded_body)
            tmp_path = Path(handle.name)

        if existing is not None:
            _run_gh(
                [
                    "issue",
                    "edit",
                    str(existing.number),
                    "--repo",
                    clean_repo,
                    "--title",
                    title,
                    "--body-file",
                    str(tmp_path),
                ],
                runner=runner,
            )
            print(f"Updated open tracking issue #{existing.number} ({marker}).")
            return IssueAction(action="updated", issue_number=existing.number, marker=marker)

        stdout = _run_gh(
            [
                "issue",
                "create",
                "--repo",
                clean_repo,
                "--title",
                title,
                "--body-file",
                str(tmp_path),
            ],
            runner=runner,
        )
        created_num = _parse_created_issue_number(stdout)
        print(f"Created tracking issue #{created_num} ({marker}).")
        return IssueAction(action="created", issue_number=created_num, marker=marker)
    finally:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)


def close_tracking_issue_if_open(
    repo: str,
    *,
    marker: str,
    comment: str,
    dry_run: bool = False,
    runner: RunCmdFn = subprocess.run,
) -> IssueAction:
    """Post a recovery comment and close any open issue matching ``marker``."""
    clean_repo = _validate_repo(repo)
    if dry_run:
        print(f"[dry-run] Would close open tracking issue for {marker} in {clean_repo} if present.")
        return IssueAction(action="noop", issue_number=None, marker=marker)

    matches = find_open_issues_by_marker(list_open_issues(clean_repo, runner=runner), marker)
    if not matches:
        print(f"No open tracking issue found for {marker}.")
        return IssueAction(action="noop", issue_number=None, marker=marker)

    for existing in matches:
        _run_gh(
            [
                "issue",
                "comment",
                str(existing.number),
                "--repo",
                clean_repo,
                "--body",
                comment,
            ],
            runner=runner,
        )
        _run_gh(
            [
                "issue",
                "close",
                str(existing.number),
                "--repo",
                clean_repo,
                "--reason",
                "completed",
            ],
            runner=runner,
        )
        print(f"Closed recovered tracking issue #{existing.number} ({marker}).")
    return IssueAction(action="closed", issue_number=matches[0].number, marker=marker)


def build_ha_compat_summary(
    *,
    channel: str,
    version: str,
    pinned_version: str,
    job_results: Mapping[str, str],
    run_url: str,
) -> str:
    """Build a concise Markdown summary table for the HA compatibility run."""
    all_passed = all(status == "success" for status in job_results.values())
    heading = f"## Home Assistant `{channel}` compatibility (`{version}`): " + (
        "Passed" if all_passed else "Failed"
    )
    lines = [
        heading,
        "",
        f"- **Target Home Assistant:** `{version}` (channel: `{channel}`)",
        f"- **Pinned in `pyproject.toml`:** `{pinned_version or 'unknown'}`",
    ]
    if run_url:
        lines.append(f"- **Workflow run:** {run_url}")
    lines.extend(
        [
            "",
            "| Check | Result |",
            "| --- | --- |",
        ]
    )
    for name, status in job_results.items():
        lines.append(f"| `{name}` | `{status or 'unknown'}` |")
    return "\n".join(lines) + "\n"


def build_ha_compat_issue(
    *,
    channel: str,
    version: str,
    pinned_version: str,
    marker: str,
    job_results: Mapping[str, str],
    run_url: str,
    excerpt: str,
) -> tuple[str, str]:
    """Return ``(title, body)`` for a Home Assistant compatibility failure issue."""
    if channel == "dev":
        title = "Home Assistant dev compatibility failure"
    else:
        title = f"Home Assistant {channel} compatibility failure ({version})"

    failing = [name for name, status in job_results.items() if status != "success"]
    lines = [
        marker,
        "",
        f"The scheduled Home Assistant **{channel}** compatibility workflow reported a failure.",
        "",
        f"- **Target Home Assistant:** `{version}`",
        f"- **Pinned in `pyproject.toml`:** `{pinned_version or 'unknown'}`",
        f"- **Failing checks:** {', '.join(f'`{name}`' for name in failing) or '`unknown`'}",
    ]
    if run_url:
        lines.append(f"- **Workflow run:** {run_url}")
    lines.extend(
        [
            "",
            "| Check | Result |",
            "| --- | --- |",
        ]
    )
    for name, status in job_results.items():
        lines.append(f"| `{name}` | `{status or 'unknown'}` |")

    if excerpt:
        lines.extend(
            [
                "",
                "### Failure excerpt",
                "",
                _wrap_code_block(excerpt, "text"),
            ]
        )

    body = _truncate_issue_body("\n".join(lines) + "\n")
    return title, body


def report_ha_compat(
    *,
    channel: str,
    version: str,
    pinned_version: str,
    marker_key: str,
    run_url: str,
    job_results: Mapping[str, str],
    repo: str,
    excerpt: str = "",
    summary_path: Path | None = None,
    dry_run: bool = False,
    runner: RunCmdFn = subprocess.run,
) -> IssueAction:
    """Write step summary and upsert or close the HA compatibility tracking issue."""
    marker = build_ha_compat_marker(marker_key)
    summary = build_ha_compat_summary(
        channel=channel,
        version=version,
        pinned_version=pinned_version,
        job_results=job_results,
        run_url=run_url,
    )
    write_step_summary(summary, summary_path)

    all_passed = bool(job_results) and all(status == "success" for status in job_results.values())
    if all_passed:
        comment = (
            f"Resolved: Home Assistant `{channel}` compatibility checks (`{version}`) "
            f"are now passing."
        )
        if run_url:
            comment += f"\n\nWorkflow run: {run_url}"
        return close_tracking_issue_if_open(
            repo,
            marker=marker,
            comment=comment,
            dry_run=dry_run,
            runner=runner,
        )

    title, body = build_ha_compat_issue(
        channel=channel,
        version=version,
        pinned_version=pinned_version,
        marker=marker,
        job_results=job_results,
        run_url=run_url,
        excerpt=excerpt,
    )
    return upsert_tracking_issue(
        repo,
        marker=marker,
        title=title,
        body=body,
        dry_run=dry_run,
        runner=runner,
    )


def _format_broken_links_markdown(report: LinkCheckReport) -> list[str]:
    lines: list[str] = []
    for file_path, links in report.broken_by_file:
        safe_file = _format_inline_code(file_path, max_chars=MAX_LINK_FILE_PATH_CHARS)
        lines.append(f"#### {safe_file}")
        lines.append("")
        for link in links:
            safe_url = _format_inline_code(link.url, max_chars=MAX_LINK_URL_CHARS)
            safe_status = _format_inline_code(link.status, max_chars=MAX_LINK_STATUS_CHARS)
            lines.append(f"- {safe_url} — {safe_status}")
        lines.append("")
    if report.truncated_count > 0:
        lines.append(
            f"_...and {report.truncated_count} more broken link(s); "
            "see the workflow run for the full list._"
        )
        lines.append("")
    return lines


def build_link_check_summary(
    report: LinkCheckReport,
    *,
    check_result: str,
    run_url: str,
) -> str:
    """Build a Markdown step summary for the documentation link-check workflow."""
    clean_ok = check_result == "success" and not report.parse_error and report.broken_count == 0
    heading = "## Documentation Link Check: " + ("Passed" if clean_ok else "Attention Needed")
    lines = [
        heading,
        "",
        f"- **Check job result:** `{check_result or 'unknown'}`",
        f"- **Total checked:** {report.total}",
        f"- **Successful:** {report.successful}",
        f"- **Excluded:** {report.excluded}",
        f"- **Broken links:** {report.broken_count}",
    ]
    if run_url:
        lines.append(f"- **Workflow run:** {run_url}")
    if report.parse_error:
        safe_error = _format_inline_code(report.parse_error, max_chars=MAX_PARSE_ERROR_CHARS)
        lines.extend(["", f"> Report error: {safe_error}"])
    if report.broken_by_file:
        lines.extend(["", "### Broken links by file", ""])
        lines.extend(_format_broken_links_markdown(report))
    return "\n".join(lines).rstrip() + "\n"


def build_link_check_issue(
    report: LinkCheckReport,
    *,
    check_result: str,
    run_url: str,
) -> tuple[str, str]:
    """Return ``(title, body)`` for the broken-links tracking issue."""
    if report.broken_count > 0:
        title = f"Documentation link check found {report.broken_count} broken link(s)"
    else:
        title = "Documentation link check failed to complete"

    lines = [
        LINK_CHECK_MARKER,
        "",
        "The scheduled documentation and manufacturer reference link check reported issues.",
        "",
        f"- **Check job result:** `{check_result or 'unknown'}`",
        f"- **Total checked:** {report.total}",
        f"- **Broken links:** {report.broken_count}",
    ]
    if run_url:
        lines.append(f"- **Workflow run:** {run_url}")
    if report.parse_error:
        safe_error = _format_inline_code(report.parse_error, max_chars=MAX_PARSE_ERROR_CHARS)
        lines.extend(["", f"- **Report error:** {safe_error}"])
    if report.broken_by_file:
        lines.extend(["", "### Broken links by file", ""])
        lines.extend(_format_broken_links_markdown(report))

    body = _truncate_issue_body("\n".join(lines).rstrip() + "\n")
    return title, body


def report_link_check(
    report: LinkCheckReport,
    *,
    check_result: str,
    run_url: str,
    repo: str,
    summary_path: Path | None = None,
    dry_run: bool = False,
    runner: RunCmdFn = subprocess.run,
) -> IssueAction:
    """Write step summary and upsert or close the link-check tracking issue."""
    summary = build_link_check_summary(report, check_result=check_result, run_url=run_url)
    write_step_summary(summary, summary_path)

    clean_ok = check_result == "success" and not report.parse_error and report.broken_count == 0
    if clean_ok:
        comment = (
            f"Resolved: documentation link check passed cleanly ({report.successful} links ok)."
        )
        if run_url:
            comment += f"\n\nWorkflow run: {run_url}"
        return close_tracking_issue_if_open(
            repo,
            marker=LINK_CHECK_MARKER,
            comment=comment,
            dry_run=dry_run,
            runner=runner,
        )

    title, body = build_link_check_issue(report, check_result=check_result, run_url=run_url)
    return upsert_tracking_issue(
        repo,
        marker=LINK_CHECK_MARKER,
        title=title,
        body=body,
        dry_run=dry_run,
        runner=runner,
    )


def _add_ha_subparsers(subparsers: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    channels_p = subparsers.add_parser(
        "resolve-channels",
        help="Emit run_beta and run_dev flags for schedule or workflow_dispatch runs.",
    )
    channels_p.add_argument("--event-name", default=None)
    channels_p.add_argument("--input-channel", default=None)
    channels_p.add_argument("--github-output", default=None)

    target_p = subparsers.add_parser(
        "resolve-ha-target",
        help="Resolve Home Assistant beta or dev target specs and emit GitHub outputs.",
    )
    target_p.add_argument("--channel", choices=("beta", "dev"), required=True)
    target_p.add_argument("--pyproject", type=Path, default=DEFAULT_PYPROJECT_PATH)
    target_p.add_argument("--prefix", default="")
    target_p.add_argument("--github-output", default=None)

    deps_p = subparsers.add_parser(
        "compat-extra-deps",
        help="Print non-HA dev requirements from pyproject.toml one per line.",
    )
    deps_p.add_argument("--pyproject", type=Path, default=DEFAULT_PYPROJECT_PATH)
    deps_p.add_argument("--ha-venv", type=Path, default=None)

    excerpt_p = subparsers.add_parser(
        "encode-excerpt",
        help="Encode a bounded tail excerpt from a failure log to GITHUB_OUTPUT.",
    )
    excerpt_p.add_argument("--log-file", type=Path, required=True)
    excerpt_p.add_argument("--output-key", default="failure_excerpt_b64")
    excerpt_p.add_argument("--github-output", default=None)

    ha_report_p = subparsers.add_parser(
        "report-ha-compat",
        help="Write HA compatibility step summary and reconcile the tracking issue.",
    )
    ha_report_p.add_argument("--channel", default=None)
    ha_report_p.add_argument("--version", default=None)
    ha_report_p.add_argument("--pinned-version", default=None)
    ha_report_p.add_argument("--marker-key", default=None)
    ha_report_p.add_argument("--run-url", default=None)
    ha_report_p.add_argument("--pytest-result", default=None)
    ha_report_p.add_argument("--hassfest-result", default=None)
    ha_report_p.add_argument("--frontend-browser-result", default=None)
    ha_report_p.add_argument("--log-file", type=Path, default=None)
    ha_report_p.add_argument("--excerpt-b64", default=None)
    ha_report_p.add_argument("--repo", default=None)
    ha_report_p.add_argument("--summary-file", default=None)
    ha_report_p.add_argument("--dry-run", action="store_true")


def _add_link_subparsers(subparsers: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    pack_p = subparsers.add_parser(
        "pack-link-report",
        help="Parse lychee JSON report and emit a compact base64 payload to GITHUB_OUTPUT.",
    )
    pack_p.add_argument("--report-file", type=Path, required=True)
    pack_p.add_argument("--output-key", default="report_b64")
    pack_p.add_argument("--github-output", default=None)

    link_report_p = subparsers.add_parser(
        "report-link-check",
        help="Write link-check step summary and reconcile the broken-links tracking issue.",
    )
    link_report_p.add_argument("--report-file", type=Path, default=None)
    link_report_p.add_argument("--report-b64", default=None)
    link_report_p.add_argument("--check-result", default=None)
    link_report_p.add_argument("--run-url", default=None)
    link_report_p.add_argument("--repo", default=None)
    link_report_p.add_argument("--summary-file", default=None)
    link_report_p.add_argument("--dry-run", action="store_true")


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)
    _add_ha_subparsers(subparsers)
    _add_link_subparsers(subparsers)
    return parser


def _env_or_arg(value: str | None, env_var: str, default: str = "") -> str:
    if value is not None:
        return value
    return os.environ.get(env_var, default)


def _dispatch_ha_report(args: argparse.Namespace) -> int:
    channel = _env_or_arg(args.channel, "HA_CHANNEL")
    version = _env_or_arg(args.version, "HA_VERSION")
    pinned_version = _env_or_arg(args.pinned_version, "HA_PINNED_VERSION")
    marker_key = _env_or_arg(args.marker_key, "HA_MARKER_KEY")
    run_url = _env_or_arg(args.run_url, "RUN_URL")
    repo = _env_or_arg(args.repo, "GITHUB_REPOSITORY")
    job_results = {
        "pytest": _env_or_arg(args.pytest_result, "PYTEST_RESULT"),
        "hassfest": _env_or_arg(args.hassfest_result, "HASSFEST_RESULT"),
        "frontend_browser": _env_or_arg(args.frontend_browser_result, "FRONTEND_BROWSER_RESULT"),
    }
    excerpt = ""
    if args.log_file is not None and args.log_file.is_file():
        excerpt = extract_log_excerpt(args.log_file.read_text(encoding="utf-8", errors="replace"))
    else:
        raw_b64 = _env_or_arg(args.excerpt_b64, "FAILURE_EXCERPT_B64")
        if raw_b64.strip():
            excerpt = decode_excerpt_b64(raw_b64)

    report_ha_compat(
        channel=channel,
        version=version,
        pinned_version=pinned_version,
        marker_key=marker_key,
        run_url=run_url,
        job_results=job_results,
        repo=repo,
        excerpt=excerpt,
        summary_path=_resolve_optional_path(args.summary_file, "GITHUB_STEP_SUMMARY"),
        dry_run=bool(args.dry_run),
    )
    return 0


def _dispatch_link_report(args: argparse.Namespace) -> int:
    if args.report_file is not None:
        report = parse_lychee_report(args.report_file)
    else:
        raw_b64 = _env_or_arg(args.report_b64, "LINK_REPORT_B64")
        report = unpack_link_report(raw_b64)

    report_link_check(
        report,
        check_result=_env_or_arg(args.check_result, "CHECK_RESULT", "success"),
        run_url=_env_or_arg(args.run_url, "RUN_URL"),
        repo=_env_or_arg(args.repo, "GITHUB_REPOSITORY"),
        summary_path=_resolve_optional_path(args.summary_file, "GITHUB_STEP_SUMMARY"),
        dry_run=bool(args.dry_run),
    )
    return 0


def _dispatch(args: argparse.Namespace) -> int:
    command = str(args.command)
    if command == "resolve-channels":
        event_name = _env_or_arg(args.event_name, "EVENT_NAME")
        input_channel = _env_or_arg(args.input_channel, "INPUT_CHANNEL")
        run_beta, run_dev = resolve_channels(event_name, input_channel)
        emit_github_outputs(
            {
                "run_beta": "true" if run_beta else "false",
                "run_dev": "true" if run_dev else "false",
            },
            _resolve_optional_path(args.github_output, "GITHUB_OUTPUT"),
        )
        return 0

    if command == "resolve-ha-target":
        target = resolve_ha_target(str(args.channel), pyproject_path=args.pyproject)
        emit_github_outputs(
            target.to_outputs(prefix=str(args.prefix)),
            _resolve_optional_path(args.github_output, "GITHUB_OUTPUT"),
        )
        return 0

    if command == "compat-extra-deps":
        for dep in extract_compat_extra_deps(args.pyproject, ha_venv=args.ha_venv):
            print(dep)
        return 0

    if command == "encode-excerpt":
        encoded = encode_excerpt_file(args.log_file)
        emit_github_outputs(
            {str(args.output_key): encoded},
            _resolve_optional_path(args.github_output, "GITHUB_OUTPUT"),
        )
        return 0

    if command == "report-ha-compat":
        return _dispatch_ha_report(args)

    if command == "pack-link-report":
        report = parse_lychee_report(args.report_file)
        emit_github_outputs(
            {
                str(args.output_key): pack_link_report(report),
                "broken_count": str(report.broken_count),
            },
            _resolve_optional_path(args.github_output, "GITHUB_OUTPUT"),
        )
        return 0

    if command == "report-link-check":
        return _dispatch_link_report(args)

    raise ScheduledCIError(f"Unknown command: {command}")


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for scheduled CI helper subcommands."""
    parser = _build_parser()
    args = parser.parse_args(argv)
    try:
        return _dispatch(args)
    except ScheduledCIError as exc:
        print(f"::error::{exc}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
