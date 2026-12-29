"""Shared data models, constants, exceptions, and Transport protocol for HA deployment."""

from __future__ import annotations

import ipaddress
import re
import urllib.parse
from collections.abc import Sequence
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from typing import Final, Literal, Protocol

type TransportKind = Literal["ssh", "local"]
type SourceKind = Literal["local", "release", "rollback"]

REPO_ROOT: Final[Path] = Path(__file__).resolve().parents[2]

# ASCII C0, DEL, and C1 control ranges (prevents terminal escape / header / NUL injection).
_CONTROL_CHAR_RE: Final = re.compile(r"[\x00-\x1f\x7f-\x9f]")
_PASSWORD_FORBIDDEN_RE: Final = re.compile(r"[\x00\r\n]")
_VALID_DOMAIN_RE: Final = re.compile(r"^[a-z0-9_]+$")
_VALID_GITHUB_REPO_RE: Final = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
_VALID_ASSET_PREFIX_RE: Final = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_.-]*$")
# Disallow leading '-' so SSH destinations cannot be parsed as OpenSSH CLI flags.
_VALID_SSH_USER_RE: Final = re.compile(r"^[A-Za-z_][A-Za-z0-9._-]*$")
_WINDOWS_DRIVE_PREFIX_RE: Final = re.compile(r"^[A-Za-z]:")

_DOT_SEGMENTS: Final[frozenset[str]] = frozenset({".", ".."})
_VALID_STRICT_HOST_KEY_CHECKING: Final[frozenset[str]] = frozenset({"yes", "accept-new"})
_VALID_TRANSPORTS: Final[frozenset[str]] = frozenset({"ssh", "local"})
_VALID_SOURCE_KINDS: Final[frozenset[str]] = frozenset({"local", "release", "rollback"})

GITHUB_API_TIMEOUT_SECONDS: Final[float] = 30.0
HA_API_TIMEOUT_SECONDS: Final[float] = 20.0
HA_API_LONG_TIMEOUT_SECONDS: Final[float] = 60.0
SSH_TIMEOUT_SECONDS: Final[float] = 120.0
DEFAULT_RESTART_TIMEOUT_SECONDS: Final[float] = 180.0
MAX_ARCHIVE_BYTES: Final[int] = 50 * 1024 * 1024
MAX_EXTRACTED_BYTES: Final[int] = 100 * 1024 * 1024
MAX_ARCHIVE_FILES: Final[int] = 5_000

__all__ = [
    "DEFAULT_RESTART_TIMEOUT_SECONDS",
    "GITHUB_API_TIMEOUT_SECONDS",
    "HA_API_LONG_TIMEOUT_SECONDS",
    "HA_API_TIMEOUT_SECONDS",
    "MAX_ARCHIVE_BYTES",
    "MAX_ARCHIVE_FILES",
    "MAX_EXTRACTED_BYTES",
    "REPO_ROOT",
    "SSH_TIMEOUT_SECONDS",
    "DeployConfig",
    "DeployConfigError",
    "DeployPlan",
    "DeployRuntimeError",
    "DeploySpec",
    "FileDiff",
    "HaApiConfig",
    "HaInstanceInfo",
    "RemoteState",
    "SourceKind",
    "SourcePayload",
    "SshConfig",
    "Transport",
    "TransportKind",
]


def _has_control_or_whitespace(value: str) -> bool:
    return any(ch.isspace() or ord(ch) < 0x20 or 0x7F <= ord(ch) <= 0x9F for ch in value)


def _is_valid_github_repo(slug: str) -> bool:
    return bool(_VALID_GITHUB_REPO_RE.fullmatch(slug)) and all(
        segment not in _DOT_SEGMENTS for segment in slug.split("/")
    )


def _is_valid_source_relpath(relpath: str) -> bool:
    if (
        not relpath
        or not relpath.strip()
        or "\\" in relpath
        or _CONTROL_CHAR_RE.search(relpath)
        or relpath.startswith("/")
        or _WINDOWS_DRIVE_PREFIX_RE.match(relpath)
    ):
        return False
    parts = PurePosixPath(relpath).parts
    return bool(parts) and ".." not in parts


def _is_valid_blueprints_relpath(relpath: str) -> bool:
    """Require ``blueprints/<domain>/<namespace>`` so atomic swaps cannot wipe shared HA dirs."""
    if (
        not relpath
        or "\\" in relpath
        or _CONTROL_CHAR_RE.search(relpath)
        or _WINDOWS_DRIVE_PREFIX_RE.match(relpath)
    ):
        return False
    parts = relpath.split("/")
    if len(parts) < 3 or parts[0] != "blueprints":
        return False
    return all(
        bool(part)
        and part == part.strip()
        and not part.startswith((".", "-", ":"))
        and not part.endswith(".")
        and ".." not in part
        for part in parts
    )


def _validate_local_dir_path(path: Path, *, label: str) -> None:
    raw = str(path)
    if _CONTROL_CHAR_RE.search(raw):
        raise DeployConfigError(f"Invalid {label}: contains control characters: {raw!r}")
    if path.is_symlink():
        raise DeployConfigError(f"Invalid {label}: symbolic link is not allowed: {path}")


def _validate_cmd_tuple(cmd: tuple[str, ...], *, field_name: str) -> None:
    if not cmd:
        return
    if not cmd[0].strip() or any(not arg or _CONTROL_CHAR_RE.search(arg) for arg in cmd):
        raise DeployConfigError(f"Invalid {field_name} in DeploySpec: {cmd!r}")


def _is_valid_http_origin(origin: str) -> bool:
    if not origin or _has_control_or_whitespace(origin) or "?" in origin or "#" in origin:
        return False
    try:
        parsed = urllib.parse.urlsplit(origin)
        port = parsed.port
    except ValueError:
        return False
    if (
        parsed.scheme not in {"http", "https"}
        or not origin.startswith(f"{parsed.scheme}://")
        or not parsed.hostname
    ):
        return False
    if (
        "@" in parsed.netloc
        or parsed.netloc.endswith(":")
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path
        or parsed.query
        or parsed.fragment
    ):
        return False
    return port is None or 1 <= port <= 65535


def _is_valid_ssh_host(host: str) -> bool:
    if (
        not host
        or host.startswith("-")
        or any(ch in host for ch in "@[]")
        or _has_control_or_whitespace(host)
    ):
        return False
    if ":" in host:
        try:
            ipaddress.ip_address(host)
        except ValueError:
            return False
    return True


class DeployConfigError(ValueError):
    """Raised for local configuration, .env, or CLI argument errors (exit code 2)."""


class DeployRuntimeError(RuntimeError):
    """Raised for transport, transfer, API, or verification failures (exit code 1)."""


@dataclass(frozen=True, slots=True)
class DeploySpec:
    """Repository-specific metadata for deploying a Home Assistant custom integration."""

    domain: str
    display_name: str
    github_repo: str
    release_asset_prefix: str
    source_relpath: str
    blueprints_relpath: str | None = None
    bundle_check_cmd: tuple[str, ...] = ()
    frontend_build_cmd: tuple[str, ...] = ()
    repo_root: Path = REPO_ROOT

    def __post_init__(self) -> None:
        if not _VALID_DOMAIN_RE.fullmatch(self.domain):
            raise DeployConfigError(f"Invalid integration domain in DeploySpec: {self.domain!r}")
        if not self.display_name.strip() or _CONTROL_CHAR_RE.search(self.display_name):
            raise DeployConfigError(f"Invalid display_name in DeploySpec: {self.display_name!r}")
        if not _is_valid_github_repo(self.github_repo):
            raise DeployConfigError(f"Invalid github_repo in DeploySpec: {self.github_repo!r}")
        if not _VALID_ASSET_PREFIX_RE.fullmatch(self.release_asset_prefix):
            raise DeployConfigError(
                f"Invalid release_asset_prefix in DeploySpec: {self.release_asset_prefix!r}"
            )
        if not _is_valid_source_relpath(self.source_relpath):
            raise DeployConfigError(
                f"Invalid source_relpath in DeploySpec: {self.source_relpath!r}"
            )
        if self.blueprints_relpath is not None and not _is_valid_blueprints_relpath(
            self.blueprints_relpath
        ):
            raise DeployConfigError(
                f"Invalid blueprints_relpath in DeploySpec: {self.blueprints_relpath!r}"
            )
        _validate_cmd_tuple(self.bundle_check_cmd, field_name="bundle_check_cmd")
        _validate_cmd_tuple(self.frontend_build_cmd, field_name="frontend_build_cmd")
        _validate_local_dir_path(self.repo_root, label="repo_root in DeploySpec")

    @property
    def backup_dir(self) -> Path:
        """Default local pre-deploy backup directory under this repository."""
        return self.repo_root / "tmp" / "ha-backups"

    @property
    def release_cache_dir(self) -> Path:
        """Default local GitHub release ZIP cache directory under this repository."""
        return self.repo_root / "tmp" / "ha-releases"


@dataclass(frozen=True, slots=True)
class HaApiConfig:
    """Validated Home Assistant REST API connection settings."""

    origin: str
    token: str = field(repr=False)
    verify_tls: bool = True
    ca_bundle: str | None = None

    def __post_init__(self) -> None:
        if not _is_valid_http_origin(self.origin):
            raise DeployConfigError(
                "Invalid origin in HaApiConfig: expected a plain http:// or https:// origin "
                "without credentials, path, query, or fragment."
            )
        if not self.token or _has_control_or_whitespace(self.token):
            raise DeployConfigError(
                "Invalid token in HaApiConfig: must be non-empty without whitespace or control "
                "characters."
            )
        if self.ca_bundle is not None and (
            not self.ca_bundle.strip() or _CONTROL_CHAR_RE.search(self.ca_bundle)
        ):
            raise DeployConfigError(f"Invalid ca_bundle in HaApiConfig: {self.ca_bundle!r}")

    def __repr__(self) -> str:
        return (
            f"{type(self).__name__}(origin={self.origin!r}, token='***', "
            f"verify_tls={self.verify_tls!r}, ca_bundle={self.ca_bundle!r})"
        )


@dataclass(frozen=True, slots=True)
class SshConfig:
    """Validated SSH connection settings."""

    host: str
    port: int
    user: str
    config_dir: str
    key_path: str | None = None
    password: str | None = field(default=None, repr=False)
    strict_host_key_checking: str = "yes"

    def __post_init__(self) -> None:
        if not _is_valid_ssh_host(self.host):
            raise DeployConfigError(f"Invalid host in SshConfig: {self.host!r}")
        if (
            isinstance(self.port, bool)
            or not isinstance(self.port, int)
            or not 1 <= self.port <= 65535
        ):
            raise DeployConfigError(
                f"Invalid port in SshConfig: {self.port!r} (expected integer from 1 to 65535)"
            )
        if not _VALID_SSH_USER_RE.fullmatch(self.user):
            raise DeployConfigError(f"Invalid user in SshConfig: {self.user!r}")
        if not self.config_dir.startswith("/") or _CONTROL_CHAR_RE.search(self.config_dir):
            raise DeployConfigError(
                f"Invalid config_dir in SshConfig: {self.config_dir!r} "
                "(must be an absolute POSIX path)"
            )
        if self.key_path is not None and (
            not self.key_path.strip() or _CONTROL_CHAR_RE.search(self.key_path)
        ):
            raise DeployConfigError(f"Invalid key_path in SshConfig: {self.key_path!r}")
        if self.password is not None and (
            not self.password or _PASSWORD_FORBIDDEN_RE.search(self.password)
        ):
            raise DeployConfigError(
                "Invalid password in SshConfig: must be non-empty without NUL bytes or newline characters."
            )
        if self.strict_host_key_checking not in _VALID_STRICT_HOST_KEY_CHECKING:
            raise DeployConfigError(
                "Invalid strict_host_key_checking in SshConfig: must be 'yes' or 'accept-new'."
            )

    def __repr__(self) -> str:
        password_repr = "'***'" if self.password else repr(self.password)
        return (
            f"{type(self).__name__}(host={self.host!r}, port={self.port!r}, "
            f"user={self.user!r}, config_dir={self.config_dir!r}, "
            f"key_path={self.key_path!r}, password={password_repr}, "
            f"strict_host_key_checking={self.strict_host_key_checking!r})"
        )


@dataclass(frozen=True, slots=True)
class DeployConfig:
    """Resolved deployment configuration loaded from .env and CLI overrides."""

    transport: TransportKind
    config_dir: str
    ssh: SshConfig | None
    ha_api: HaApiConfig | None

    def __post_init__(self) -> None:
        if self.transport not in _VALID_TRANSPORTS:
            raise DeployConfigError(f"Invalid transport in DeployConfig: {self.transport!r}")
        if not self.config_dir.strip() or _CONTROL_CHAR_RE.search(self.config_dir):
            raise DeployConfigError(f"Invalid config_dir in DeployConfig: {self.config_dir!r}")
        if self.transport == "ssh":
            if self.ssh is None:
                raise DeployConfigError("DeployConfig with transport='ssh' requires ssh settings.")
            if self.ssh.config_dir != self.config_dir:
                raise DeployConfigError(
                    f"DeployConfig config_dir ({self.config_dir!r}) does not match "
                    f"ssh.config_dir ({self.ssh.config_dir!r})."
                )
        elif self.ssh is not None:
            raise DeployConfigError("DeployConfig with transport='local' must not set ssh.")


@dataclass(frozen=True, slots=True)
class SourcePayload:
    """Prepared local/release/rollback integration payload ready for diff and packaging."""

    source_kind: SourceKind
    source_label: str
    version: str
    domain: str
    root_dir: Path
    files: dict[str, str]
    blueprints_dir: Path | None = None
    blueprint_files: dict[str, str] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if self.source_kind not in _VALID_SOURCE_KINDS:
            raise ValueError(f"Invalid source_kind in SourcePayload: {self.source_kind!r}")
        if not self.source_label.strip() or _CONTROL_CHAR_RE.search(self.source_label):
            raise ValueError(f"Invalid source_label in SourcePayload: {self.source_label!r}")
        if not self.version.strip() or _CONTROL_CHAR_RE.search(self.version):
            raise ValueError(f"Invalid version in SourcePayload: {self.version!r}")
        if not _VALID_DOMAIN_RE.fullmatch(self.domain):
            raise ValueError(f"Invalid domain in SourcePayload: {self.domain!r}")
        _validate_local_dir_path(self.root_dir, label="root_dir in SourcePayload")
        if self.blueprints_dir is not None:
            _validate_local_dir_path(self.blueprints_dir, label="blueprints_dir in SourcePayload")
        if (self.blueprints_dir is None) != (not self.blueprint_files):
            raise DeployConfigError(
                "Invalid SourcePayload: blueprints_dir and blueprint_files must be either both set "
                "or both empty."
            )


@dataclass(frozen=True, slots=True)
class RemoteState:
    """Read-only snapshot of a target HA directory."""

    installed: bool
    version: str | None
    files: dict[str, str]

    def __post_init__(self) -> None:
        if not self.installed and (self.version is not None or self.files):
            raise ValueError(
                "RemoteState with installed=False must have version=None and no files."
            )


@dataclass(frozen=True, slots=True)
class FileDiff:
    """File-level difference summary between source payload and target HA instance."""

    added: tuple[str, ...]
    modified: tuple[str, ...]
    removed: tuple[str, ...]

    @property
    def has_changes(self) -> bool:
        """Return True if at least one file differs."""
        return bool(self.added or self.modified or self.removed)


@dataclass(frozen=True, slots=True)
class HaInstanceInfo:
    """Metadata read from Home Assistant GET /api/config."""

    version: str
    location_name: str
    state: str
    components: frozenset[str]


@dataclass(frozen=True, slots=True)
class DeployPlan:
    """Computed preflight plan rendered for the user before any mutation."""

    spec: DeploySpec
    target_desc: str
    payload: SourcePayload
    remote: RemoteState
    diff: FileDiff
    action: str
    ha_info: HaInstanceInfo | None
    min_ha_version: str | None
    blueprints_remote: RemoteState | None = None
    blueprints_diff: FileDiff | None = None

    def __post_init__(self) -> None:
        if self.payload.domain != self.spec.domain:
            raise ValueError(
                f"DeployPlan payload domain ({self.payload.domain!r}) does not match "
                f"spec domain ({self.spec.domain!r})."
            )
        if (self.blueprints_remote is None) != (self.blueprints_diff is None):
            raise DeployConfigError(
                "Invalid DeployPlan: blueprints_remote and blueprints_diff must be either both set "
                "or both None."
            )


class Transport(Protocol):
    """Abstract transport for inspecting, backing up, and atomically swapping HA directories."""

    def describe_target(self) -> str:
        """Return a human-readable, credential-free target description."""

    def inspect_remote(self, domain: str) -> RemoteState:
        """Inspect whether ``custom_components/<domain>`` exists and hash its files."""

    def inspect_subdir(self, rel_subdir: str) -> RemoteState:
        """Inspect a relative directory under HA config root (e.g. ``blueprints/automation/...``)."""

    def backup_remote(self, domain: str, destination_archive: Path) -> bool:
        """Save a gzipped tar archive of existing ``custom_components/<domain>`` locally."""

    def backup_subdir(self, rel_subdir: str, destination_archive: Path) -> bool:
        """Save a gzipped tar archive of an existing relative HA config directory locally."""

    def deploy_archive(
        self,
        domain: str,
        archive_bytes: bytes,
        expected_file_count: int,
        manifest_sha256: str,
    ) -> None:
        """Upload/extract ``custom_components/<domain>`` into staging, verify, and atomically swap."""

    def deploy_subdir_archive(
        self,
        rel_subdir: str,
        archive_bytes: bytes,
        expected_file_count: int,
        check_file: str,
        check_sha256: str,
    ) -> None:
        """Upload/extract an arbitrary relative HA config subdir into staging, verify, and swap."""

    def run_ha_cli(
        self, subcommand: Sequence[str], *, timeout: float = SSH_TIMEOUT_SECONDS
    ) -> tuple[int, str, str] | None:
        """Optionally run ``ha <subcommand>`` on HAOS over SSH; return None if unsupported."""
