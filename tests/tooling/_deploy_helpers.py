"""Shared builders and test doubles for the tools/deploy_ha.py tests."""

from __future__ import annotations

import http.client
import io
import json
import tarfile
import urllib.error
import zipfile
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import pytest

from tools._ha_deploy import models

__all__ = [
    "FakeClock",
    "FakeHttpResponse",
    "TarEntry",
    "build_release_zip",
    "build_tar_bytes",
    "http_error",
    "make_blueprints_tree",
    "make_integration_tree",
    "make_isolated_spec",
    "scrub_deploy_env",
]

_DEPLOY_ENV_VARS: tuple[str, ...] = (
    "DEPLOY_TRANSPORT",
    "HA_CONFIG_DIR",
    "HA_HOST",
    "HA_PORT",
    "HA_SCHEME",
    "HA_URL",
    "HA_TOKEN",
    "HA_VERIFY_TLS",
    "HA_CA_BUNDLE",
    "SSH_HOST",
    "SSH_PORT",
    "SSH_USER",
    "SSH_KEY_PATH",
    "SSH_PASSWORD",
    "SSH_STRICT_HOST_KEY_CHECKING",
    "GITHUB_TOKEN",
    "GH_TOKEN",
)


def scrub_deploy_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Scrub deployment environment variables so tests never depend on developer shell state."""
    for var in _DEPLOY_ENV_VARS:
        monkeypatch.delenv(var, raising=False)


def make_integration_tree(
    root: Path,
    *,
    domain: str = "meltem_ventilation",
    version: str = "6.0.2",
    extra_files: dict[str, str] | None = None,
) -> Path:
    root.mkdir(parents=True, exist_ok=True)
    manifest = {"domain": domain, "name": "Meltem Modbus", "version": version}
    (root / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    (root / "__init__.py").write_text(f'VERSION = "{version}"\n', encoding="utf-8")
    bundle_dir = root / "frontend" / "bundle" / "chunks"
    bundle_dir.mkdir(parents=True, exist_ok=True)
    (root / "frontend" / "bundle" / "meltem-ventilation-strategy.js").write_text(
        f"// entry {version}\n", encoding="utf-8"
    )
    (bundle_dir / f"chunk-{version}.js").write_text(f"// chunk {version}\n", encoding="utf-8")
    for rel, content in (extra_files or {}).items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
    return root


def make_blueprints_tree(
    root: Path,
    *,
    domain: str = "meltem_ventilation",
    version: str = "6.0.2",
    extra_files: dict[str, str] | None = None,
) -> Path:
    bp_dir = root / "blueprints" / "automation" / domain
    bp_dir.mkdir(parents=True, exist_ok=True)
    (bp_dir / "away_mode.yaml").write_text(
        f"blueprint:\n  name: Away Mode {version}\n", encoding="utf-8"
    )
    (bp_dir / "window_open_pause.yaml").write_text(
        f"blueprint:\n  name: Window Pause {version}\n", encoding="utf-8"
    )
    for rel, content in (extra_files or {}).items():
        path = bp_dir / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
    return bp_dir


def make_isolated_spec(
    tmp_path: Path,
    *,
    version: str = "6.0.2",
    extra_files: dict[str, str] | None = None,
    min_ha_version: str | None = "2026.12.3",
    blueprints_relpath: str | None = "blueprints/automation/meltem_ventilation",
    with_blueprints: bool = False,
    blueprint_files: dict[str, str] | None = None,
    bundle_check_cmd: tuple[str, ...] = (),
    frontend_build_cmd: tuple[str, ...] = (),
) -> models.DeploySpec:
    fake_repo = tmp_path / "repo"
    make_integration_tree(
        fake_repo / "custom_components" / "meltem_ventilation",
        version=version,
        extra_files=extra_files,
    )
    if with_blueprints:
        make_blueprints_tree(fake_repo, version=version, extra_files=blueprint_files)
    if min_ha_version is not None:
        (fake_repo / "hacs.json").write_text(
            json.dumps({"homeassistant": min_ha_version}), encoding="utf-8"
        )
    return models.DeploySpec(
        domain="meltem_ventilation",
        display_name="Meltem Modbus",
        github_repo="manndreas/meltem-ha",
        release_asset_prefix="meltem-ha",
        source_relpath="custom_components/meltem_ventilation",
        blueprints_relpath=blueprints_relpath,
        bundle_check_cmd=bundle_check_cmd,
        frontend_build_cmd=frontend_build_cmd,
        repo_root=fake_repo,
    )


def build_release_zip(
    zip_path: Path,
    *,
    version: str = "6.0.2",
    domain: str = "meltem_ventilation",
    prefix: str = "",
    include_blueprints: bool = False,
) -> Path:
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        base = f"{prefix}custom_components/{domain}"
        manifest = json.dumps({"domain": domain, "name": "Meltem Modbus", "version": version})
        zf.writestr(f"{base}/manifest.json", manifest + "\n")
        zf.writestr(f"{base}/__init__.py", f'VERSION = "{version}"\n')
        zf.writestr(f"{prefix}hacs.json", json.dumps({"homeassistant": "2026.12.3"}))
        if include_blueprints:
            zf.writestr(
                f"{prefix}blueprints/automation/{domain}/away_mode.yaml",
                f"blueprint:\n  name: Away Mode {version}\n",
            )
    return zip_path


@dataclass(frozen=True)
class TarEntry:
    name: str
    data: bytes = b""
    entry_type: bytes = tarfile.REGTYPE
    linkname: str = ""


def build_tar_bytes(entries: Sequence[TarEntry], *, compress: bool = True) -> bytes:
    buf = io.BytesIO()
    mode: Literal["w:gz", "w"] = "w:gz" if compress else "w"
    with tarfile.open(fileobj=buf, mode=mode) as tar:
        for entry in entries:
            info = tarfile.TarInfo(name=entry.name)
            info.type = entry.entry_type
            if entry.entry_type == tarfile.REGTYPE:
                info.size = len(entry.data)
                tar.addfile(info, io.BytesIO(entry.data))
            else:
                if entry.linkname:
                    info.linkname = entry.linkname
                tar.addfile(info)
    return buf.getvalue()


def http_error(url: str, code: int, reason: str, body: bytes = b"") -> urllib.error.HTTPError:
    fp = io.BytesIO(body) if body else None
    return urllib.error.HTTPError(url, code, reason, http.client.HTTPMessage(), fp)


class FakeHttpResponse:
    """Minimal context-manager HTTP response double for HaApiClient tests."""

    def __init__(self, status: int, text: str) -> None:
        self.status = status
        self._data = text.encode("utf-8")

    def read(self, size: int = -1) -> bytes:
        if size < 0:
            return self._data
        return self._data[:size]

    def __enter__(self) -> FakeHttpResponse:
        return self

    def __exit__(self, *args: object) -> None:
        return None


class FakeClock:
    """Deterministic monotonic clock + sleep recorder for restart polling tests."""

    def __init__(self, start: float = 0.0) -> None:
        self.now = start
        self.sleeps: list[float] = []

    def monotonic(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.now += seconds
