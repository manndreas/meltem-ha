"""Shared data models, constants, exceptions, and Transport protocol for HA deployment."""

from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Protocol

REPO_ROOT = Path(__file__).resolve().parent.parent.parent

_VALID_DOMAIN_RE = re.compile(r"^[a-z0-9_]+$")
_VALID_GITHUB_REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
_VALID_ASSET_PREFIX_RE = re.compile(r"^[A-Za-z0-9_.-]+$")

GITHUB_API_TIMEOUT_SECONDS = 30.0
HA_API_TIMEOUT_SECONDS = 20.0
HA_API_LONG_TIMEOUT_SECONDS = 60.0
SSH_TIMEOUT_SECONDS = 120.0
DEFAULT_RESTART_TIMEOUT_SECONDS = 180.0
MAX_ARCHIVE_BYTES = 50 * 1024 * 1024
MAX_EXTRACTED_BYTES = 100 * 1024 * 1024
MAX_ARCHIVE_FILES = 5_000


class DeployConfigError(ValueError):
    """Raised for local configuration, .env, or CLI argument errors (exit code 2)."""


class DeployRuntimeError(RuntimeError):
    """Raised for transport, transfer, API, or verification failures (exit code 1)."""


@dataclass(frozen=True)
class DeploySpec:
    """Repository-specific metadata for deploying a Home Assistant custom integration."""

    domain: str
    display_name: str
    github_repo: str
    release_asset_prefix: str
    source_relpath: str
    bundle_check_cmd: tuple[str, ...] = ()
    frontend_build_cmd: tuple[str, ...] = ()
    repo_root: Path = REPO_ROOT

    def __post_init__(self) -> None:
        if not _VALID_DOMAIN_RE.fullmatch(self.domain):
            raise DeployConfigError(f"Invalid integration domain in DeploySpec: {self.domain!r}")
        if not _VALID_GITHUB_REPO_RE.fullmatch(self.github_repo):
            raise DeployConfigError(f"Invalid github_repo in DeploySpec: {self.github_repo!r}")
        if not _VALID_ASSET_PREFIX_RE.fullmatch(self.release_asset_prefix):
            raise DeployConfigError(
                f"Invalid release_asset_prefix in DeploySpec: {self.release_asset_prefix!r}"
            )
        if (
            not self.source_relpath
            or self.source_relpath.startswith("/")
            or ".." in Path(self.source_relpath).parts
        ):
            raise DeployConfigError(
                f"Invalid source_relpath in DeploySpec: {self.source_relpath!r}"
            )

    @property
    def backup_dir(self) -> Path:
        """Default local pre-deploy backup directory under this repository."""
        return self.repo_root / "tmp" / "ha-backups"

    @property
    def release_cache_dir(self) -> Path:
        """Default local GitHub release ZIP cache directory under this repository."""
        return self.repo_root / "tmp" / "ha-releases"


@dataclass(frozen=True)
class HaApiConfig:
    """Validated Home Assistant REST API connection settings."""

    origin: str
    token: str
    verify_tls: bool = True
    ca_bundle: str | None = None


@dataclass(frozen=True)
class SshConfig:
    """Validated SSH connection settings."""

    host: str
    port: int
    user: str
    config_dir: str
    key_path: str | None = None
    password: str | None = None
    strict_host_key_checking: str = "yes"


@dataclass(frozen=True)
class DeployConfig:
    """Resolved deployment configuration loaded from .env and CLI overrides."""

    transport: Literal["ssh", "local"]
    config_dir: str
    ssh: SshConfig | None
    ha_api: HaApiConfig | None


@dataclass(frozen=True)
class SourcePayload:
    """Prepared local/release/rollback integration payload ready for diff and packaging."""

    source_kind: Literal["local", "release", "rollback"]
    source_label: str
    version: str
    domain: str
    root_dir: Path
    files: dict[str, str]


@dataclass(frozen=True)
class RemoteState:
    """Read-only snapshot of the target HA integration directory."""

    installed: bool
    version: str | None
    files: dict[str, str]


@dataclass(frozen=True)
class FileDiff:
    """File-level difference summary between source payload and target HA instance."""

    added: tuple[str, ...]
    modified: tuple[str, ...]
    removed: tuple[str, ...]

    @property
    def has_changes(self) -> bool:
        """Return True if at least one file differs."""
        return bool(self.added or self.modified or self.removed)


@dataclass(frozen=True)
class HaInstanceInfo:
    """Metadata read from Home Assistant GET /api/config."""

    version: str
    location_name: str
    state: str
    components: frozenset[str]


@dataclass(frozen=True)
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


class Transport(Protocol):
    """Abstract transport for inspecting, backing up, and atomically swapping HA files."""

    def describe_target(self) -> str:
        """Return a human-readable, credential-free target description."""

    def inspect_remote(self, domain: str) -> RemoteState:
        """Inspect whether ``custom_components/<domain>`` exists and hash its files."""

    def backup_remote(self, domain: str, destination_archive: Path) -> bool:
        """Save a gzipped tar archive of existing ``custom_components/<domain>`` locally."""

    def deploy_archive(
        self,
        domain: str,
        archive_bytes: bytes,
        expected_file_count: int,
        manifest_sha256: str,
    ) -> None:
        """Upload/extract into a same-filesystem staging dir, verify, and atomically swap."""

    def run_ha_cli(
        self, subcommand: Sequence[str], *, timeout: float = SSH_TIMEOUT_SECONDS
    ) -> tuple[int, str, str] | None:
        """Optionally run ``ha <subcommand>`` on HAOS over SSH; return None if unsupported."""
