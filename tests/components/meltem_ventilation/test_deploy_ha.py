"""Offline unit tests for tools/deploy_ha.py and tools/_ha_deploy/."""

from __future__ import annotations

import hashlib
import http.client
import io
import json
import os
import shlex
import ssl
import stat
import subprocess
import sys
import tarfile
import urllib.error
import urllib.request
import zipfile
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Literal
from unittest.mock import MagicMock, patch

import pytest

from tools import deploy_ha
from tools._ha_deploy import archives, cli, config, ha_api, models, sources, transports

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


@pytest.fixture(autouse=True)
def _isolate_deploy_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Scrub deployment environment variables so tests never depend on developer shell state."""
    for var in _DEPLOY_ENV_VARS:
        monkeypatch.delenv(var, raising=False)


def _make_integration_tree(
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


def _make_isolated_spec(
    tmp_path: Path,
    *,
    version: str = "6.0.2",
    extra_files: dict[str, str] | None = None,
    min_ha_version: str | None = "2026.12.3",
    bundle_check_cmd: tuple[str, ...] = (),
    frontend_build_cmd: tuple[str, ...] = (),
) -> models.DeploySpec:
    fake_repo = tmp_path / "repo"
    _make_integration_tree(
        fake_repo / "custom_components" / "meltem_ventilation",
        version=version,
        extra_files=extra_files,
    )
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
        bundle_check_cmd=bundle_check_cmd,
        frontend_build_cmd=frontend_build_cmd,
        repo_root=fake_repo,
    )


def _build_release_zip(
    zip_path: Path,
    *,
    version: str = "6.0.2",
    domain: str = "meltem_ventilation",
    prefix: str = "",
) -> Path:
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        base = f"{prefix}custom_components/{domain}"
        manifest = json.dumps({"domain": domain, "name": "Meltem Modbus", "version": version})
        zf.writestr(f"{base}/manifest.json", manifest + "\n")
        zf.writestr(f"{base}/__init__.py", f'VERSION = "{version}"\n')
        zf.writestr(f"{prefix}hacs.json", json.dumps({"homeassistant": "2026.12.3"}))
    return zip_path


@dataclass(frozen=True)
class _TarEntry:
    name: str
    data: bytes = b""
    entry_type: bytes = tarfile.REGTYPE
    linkname: str = ""


def _build_tar_bytes(entries: Sequence[_TarEntry], *, compress: bool = True) -> bytes:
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


def _http_error(url: str, code: int, reason: str, body: bytes = b"") -> urllib.error.HTTPError:
    fp = io.BytesIO(body) if body else None
    return urllib.error.HTTPError(url, code, reason, http.client.HTTPMessage(), fp)


class _FakeHttpResponse:
    """Minimal context-manager HTTP response double for HaApiClient tests."""

    def __init__(self, status: int, text: str) -> None:
        self.status = status
        self._data = text.encode("utf-8")

    def read(self, size: int = -1) -> bytes:
        if size < 0:
            return self._data
        return self._data[:size]

    def __enter__(self) -> _FakeHttpResponse:
        return self

    def __exit__(self, *args: object) -> None:
        return None


class _FakeClock:
    """Deterministic monotonic clock + sleep recorder for restart polling tests."""

    def __init__(self, start: float = 0.0) -> None:
        self.now = start
        self.sleeps: list[float] = []

    def monotonic(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.now += seconds


class TestEnvAndConfig:
    """Tests for .env parsing, DeploySpec validation, and deployment config validation."""

    def test_parse_env_text_handles_quotes_escapes_comments_bom_and_export(self) -> None:
        raw = (
            "\ufeff"
            + r"""
        # comment line
        export HA_HOST=ha.local   # inline comment
        HA_PORT="8123" # quoted inline comment
        SSH_USER='root' # "quoted comment"
        SSH_PASSWORD="p@ss\"word\n"
        WIN_PATH="C:\\new\\ha\\t1"
        EMPTY_VAL=
        """
        )
        assert config.parse_env_text(raw) == {
            "HA_HOST": "ha.local",
            "HA_PORT": "8123",
            "SSH_USER": "root",
            "SSH_PASSWORD": 'p@ss"word\n',
            "WIN_PATH": r"C:\new\ha\t1",
            "EMPTY_VAL": "",
        }

    @pytest.mark.parametrize(
        ("bad_env", "match"),
        [
            ("NO_EQUALS", "missing '='"),
            ("123BAD=val", "Invalid .env variable name"),
            ('UNTERMINATED="abc', "Unterminated quote"),
            ('TRAILING="abc" extra', "Unexpected trailing"),
        ],
    )
    def test_parse_env_text_rejects_invalid_syntax(self, bad_env: str, match: str) -> None:
        with pytest.raises(models.DeployConfigError, match=match):
            config.parse_env_text(bad_env)

    def test_load_env_values_prefers_file_over_shell_fallback(self, tmp_path: Path) -> None:
        env_file = tmp_path / ".env"
        env_file.write_text("SSH_HOST=from-file.local\nHA_TOKEN=\n", encoding="utf-8")
        values = config.load_env_values(
            env_file,
            explicit_env_file=True,
            fallback_environ={
                "SSH_HOST": "stale.local",
                "HA_TOKEN": "stale-shell-token",
                "SSH_USER": "from-shell",
            },
        )
        assert values["SSH_HOST"] == "from-file.local"
        assert values["HA_TOKEN"] == ""
        assert values["SSH_USER"] == "from-shell"

    def test_load_env_values_missing_default_uses_fallback_and_explicit_raises(
        self, tmp_path: Path
    ) -> None:
        missing = tmp_path / "missing.env"
        assert config.load_env_values(
            missing, explicit_env_file=False, fallback_environ={"SSH_HOST": "fallback.local"}
        ) == {"SSH_HOST": "fallback.local"}

        with pytest.raises(models.DeployConfigError, match="does not exist"):
            config.load_env_values(missing, explicit_env_file=True)

    def test_build_deploy_config_ssh_ha_copilot_compatible(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        key_file = tmp_path / "id_ed25519"
        key_file.write_text("dummy-key", encoding="utf-8")
        ca_dir = tmp_path / "home"
        ca_dir.mkdir()
        ca_file = ca_dir / "ca.pem"
        ca_file.write_text("dummy-ca", encoding="utf-8")
        monkeypatch.setenv("HOME", str(ca_dir))

        cfg = config.build_deploy_config(
            {
                "HA_HOST": "ha.example.local",
                "HA_PORT": "8123",
                "HA_TOKEN": "eyJ0eXAiOiJKV1Qi.abc_123-xyz",
                "HA_CA_BUNDLE": "~/ca.pem",
                "SSH_HOST": "192.168.1.50",
                "SSH_PORT": "2222",
                "SSH_USER": "root",
                "SSH_KEY_PATH": str(key_file),
                "SSH_STRICT_HOST_KEY_CHECKING": "accept-new",
            }
        )
        assert cfg.transport == "ssh"
        assert cfg.ssh is not None
        assert cfg.ssh.host == "192.168.1.50"
        assert cfg.ssh.port == 2222
        assert cfg.ssh.key_path == str(key_file)
        assert cfg.ssh.strict_host_key_checking == "accept-new"
        assert cfg.ha_api is not None
        assert cfg.ha_api.origin == "https://ha.example.local:8123"
        assert cfg.ha_api.verify_tls is True
        assert cfg.ha_api.ca_bundle == str(ca_file)

    def test_build_deploy_config_supports_ha_url_ipv6_local_and_disable_api(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        cfg = config.build_deploy_config(
            {
                "HA_HOST": "homeassistant.local",
                "HA_URL": "http://192.168.1.20:8123",
                "HA_TOKEN": "abc.123_XYZ",
                "HA_VERIFY_TLS": "false",
            }
        )
        assert cfg.ssh is not None
        assert cfg.ssh.host == "homeassistant.local"
        assert cfg.ssh.strict_host_key_checking == "yes"
        assert cfg.ha_api is not None
        assert cfg.ha_api.origin == "http://192.168.1.20:8123"
        assert cfg.ha_api.verify_tls is False

        # IPv6 hosts in HA_HOST / HA_URL preserve brackets in origin and bare IP in SshConfig.
        ipv6_cfg = config.build_deploy_config(
            {
                "SSH_HOST": "[fd00::1]",
                "HA_HOST": "fd00::1",
                "HA_SCHEME": "http",
                "HA_TOKEN": "tok_1",
                "HA_VERIFY_TLS": "on",
            }
        )
        assert ipv6_cfg.ssh is not None
        assert ipv6_cfg.ssh.host == "fd00::1"
        assert ipv6_cfg.ha_api is not None
        assert ipv6_cfg.ha_api.origin == "http://[fd00::1]:8123"
        assert ipv6_cfg.ha_api.verify_tls is True

        ipv6_url_cfg = config.build_deploy_config(
            {
                "SSH_HOST": "ha.local",
                "HA_URL": "https://[fd00::2]:8123/",
                "HA_TOKEN": "tok_2",
            }
        )
        assert ipv6_url_cfg.ha_api is not None
        assert ipv6_url_cfg.ha_api.origin == "https://[fd00::2]:8123"

        # Local transport expands tilde and honors disable_api.
        home_dir = tmp_path / "home"
        home_dir.mkdir()
        monkeypatch.setenv("HOME", str(home_dir))
        local_cfg = config.build_deploy_config(
            {
                "DEPLOY_TRANSPORT": "local",
                "HA_CONFIG_DIR": "~/ha-config",
                "HA_TOKEN": "not-validated-when-disabled",
            },
            disable_api=True,
        )
        assert local_cfg.transport == "local"
        assert local_cfg.ssh is None
        assert local_cfg.ha_api is None
        assert local_cfg.config_dir == str(home_dir / "ha-config")

    @pytest.mark.parametrize(
        ("env", "match"),
        [
            ({"DEPLOY_TRANSPORT": "ftp"}, "DEPLOY_TRANSPORT"),
            ({"DEPLOY_TRANSPORT": "local"}, "HA_CONFIG_DIR"),
            ({}, "SSH_HOST"),
            ({"SSH_HOST": "ha.local", "HA_CONFIG_DIR": "relative/path"}, "absolute POSIX"),
            ({"SSH_HOST": "ha.local", "SSH_USER": "-oProxyCommand=id"}, "SSH_USER"),
            ({"SSH_HOST": "ha.local", "SSH_STRICT_HOST_KEY_CHECKING": "no"}, "not permitted"),
            ({"SSH_HOST": "ha.local", "SSH_PORT": "99999"}, "1 to 65535"),
            ({"SSH_HOST": "ha.local", "SSH_PORT": "abc"}, "1 to 65535"),
            ({"SSH_HOST": "ha.local", "SSH_KEY_PATH": "/nonexistent/key"}, "SSH_KEY_PATH"),
            ({"SSH_HOST": "ha.local", "HA_TOKEN": "bad token!"}, "HA_TOKEN"),
            (
                {"SSH_HOST": "ha.local", "HA_URL": "ftp://ha.local", "HA_TOKEN": "tok"},
                "plain http:// or https://",
            ),
            (
                {"SSH_HOST": "ha.local", "HA_URL": "https://user:pw@ha.local", "HA_TOKEN": "tok"},
                "credentials",
            ),
            (
                {"SSH_HOST": "ha.local", "HA_URL": "http://ha.local:99999", "HA_TOKEN": "tok"},
                "Invalid port",
            ),
            (
                {"SSH_HOST": "ha.local", "HA_URL": "http://ha.local:0", "HA_TOKEN": "tok"},
                "1 to 65535",
            ),
            (
                {"SSH_HOST": "ha.local", "HA_URL": "http://@ha.local:8123", "HA_TOKEN": "tok"},
                "credentials",
            ),
            (
                {"SSH_HOST": "ha.local", "HA_URL": "http://ha.local/api", "HA_TOKEN": "tok"},
                "path",
            ),
            ({"SSH_HOST": "192.168.1.50:2222"}, "without port"),
            ({"SSH_HOST": ":::"}, "without port"),
            ({"SSH_HOST": "[fd00::1"}, "valid hostname"),
            ({"SSH_HOST": "[ha.local]"}, "valid hostname"),
            ({"SSH_HOST": "999.999.999.999"}, "valid hostname"),
            ({"SSH_HOST": "-bad.local"}, "valid hostname"),
            ({"SSH_HOST": "ha.local", "HA_TOKEN": "tok"}, "HA_URL or HA_HOST"),
            (
                {
                    "SSH_HOST": "ha.local",
                    "HA_HOST": "ha.local",
                    "HA_TOKEN": "tok",
                    "HA_SCHEME": "ftp",
                },
                "HA_SCHEME",
            ),
            (
                {
                    "SSH_HOST": "ha.local",
                    "HA_HOST": "ha.local",
                    "HA_TOKEN": "tok",
                    "HA_VERIFY_TLS": "maybe",
                },
                "Invalid boolean",
            ),
            (
                {
                    "SSH_HOST": "ha.local",
                    "HA_HOST": "ha.local",
                    "HA_TOKEN": "tok",
                    "HA_CA_BUNDLE": "/nonexistent/ca.pem",
                },
                "HA_CA_BUNDLE file does not exist",
            ),
        ],
    )
    def test_build_deploy_config_rejects_invalid_values(
        self, env: dict[str, str], match: str
    ) -> None:
        with pytest.raises(models.DeployConfigError, match=match):
            config.build_deploy_config(env)

    @pytest.mark.parametrize(
        ("kwargs", "match"),
        [
            ({"domain": "bad-domain"}, "Invalid integration domain"),
            ({"github_repo": "not-a-slug"}, "Invalid github_repo"),
            ({"release_asset_prefix": "bad/prefix"}, "Invalid release_asset_prefix"),
            ({"source_relpath": ""}, "Invalid source_relpath"),
            ({"source_relpath": "/abs/path"}, "Invalid source_relpath"),
            ({"source_relpath": "../escape"}, "Invalid source_relpath"),
        ],
    )
    def test_deploy_spec_rejects_invalid_fields(self, kwargs: dict[str, str], match: str) -> None:
        with pytest.raises(models.DeployConfigError, match=match):
            models.DeploySpec(
                domain=kwargs.get("domain", "meltem_ventilation"),
                display_name="Meltem Modbus",
                github_repo=kwargs.get("github_repo", "manndreas/meltem-ha"),
                release_asset_prefix=kwargs.get("release_asset_prefix", "meltem-ha"),
                source_relpath=kwargs.get("source_relpath", "custom_components/meltem_ventilation"),
            )


class TestVersioningAndArchives:
    """Tests for version comparison, packaging filters, and archive extraction safety."""

    def test_compare_versions_and_classify_action(self, tmp_path: Path) -> None:
        assert config.compare_versions("6.0.2", "6.0.1") == 1
        assert config.compare_versions("6.0.2", "6.1.0") == -1
        assert config.compare_versions("6.1.0", "6.1.0-rc.1") == 1
        assert config.compare_versions("6.1.0-rc.10", "6.1.0-rc.2") == 1
        assert config.compare_versions("2026.12.3b1", "2026.12.3") == -1
        assert config.compare_versions("2026.4.0b1", "2026.12.3") == -1
        assert config.compare_versions("2026.12.10b0", "2026.12.3") == 1
        assert config.compare_versions("6.0.2", "6.0.2") == 0

        # Non-semver strings fall back to lexicographical ordering; parse_semver rejects them.
        with pytest.raises(models.DeployConfigError, match="Unrecognized version"):
            config.parse_semver("dev-snapshot")
        assert config.compare_versions("custom-a", "custom-a") == 0
        assert config.compare_versions("custom-a", "custom-b") == -1
        assert config.compare_versions("custom-b", "custom-a") == 1

        src_dir = _make_integration_tree(tmp_path / "src", version="6.0.2")
        files = archives.collect_directory_hashes(src_dir)
        release_payload = models.SourcePayload(
            source_kind="release",
            source_label="GitHub Release v6.0.2",
            version="6.0.2",
            domain="meltem_ventilation",
            root_dir=src_dir,
            files=files,
        )
        local_payload = models.SourcePayload(
            source_kind="local",
            source_label="Local working tree",
            version="6.0.2",
            domain="meltem_ventilation",
            root_dir=src_dir,
            files=files,
        )
        diff_changed = models.FileDiff(added=(), modified=("__init__.py",), removed=())
        diff_same = models.FileDiff(added=(), modified=(), removed=())

        assert (
            cli.classify_action(release_payload, models.RemoteState(False, None, {}), diff_changed)
            == "INSTALL"
        )
        assert (
            cli.classify_action(
                release_payload, models.RemoteState(True, "6.0.2", files), diff_same
            )
            == "UP-TO-DATE"
        )
        assert (
            cli.classify_action(release_payload, models.RemoteState(True, None, {}), diff_changed)
            == "UPDATE"
        )
        assert (
            cli.classify_action(
                release_payload, models.RemoteState(True, "6.0.1", {}), diff_changed
            )
            == "UPDATE"
        )
        assert (
            cli.classify_action(
                release_payload, models.RemoteState(True, "6.1.0", {}), diff_changed
            )
            == "DOWNGRADE"
        )
        assert (
            cli.classify_action(
                release_payload, models.RemoteState(True, "6.0.2", {}), diff_changed
            )
            == "SYNC"
        )
        assert (
            cli.classify_action(local_payload, models.RemoteState(True, "6.0.2", {}), diff_changed)
            == "UPDATE (same version)"
        )

    def test_collect_directory_hashes_excludes_noise_and_handles_symlinks(
        self, tmp_path: Path
    ) -> None:
        with pytest.raises(models.DeployConfigError, match="does not exist"):
            archives.collect_directory_hashes(tmp_path / "missing")

        src = _make_integration_tree(
            tmp_path / "src",
            extra_files={
                "__pycache__/mod.cpython-314.pyc": "bytecode",
                "stale.pyc": "pyc",
                ".DS_Store": "macos",
                "._manifest.json": "appledouble-root",
                "frontend/bundle/._meltem-ventilation-strategy.js": "appledouble-nested",
                "Thumbs.db": "win",
            },
        )
        hashes = archives.collect_directory_hashes(src)
        assert "manifest.json" in hashes
        assert not any("__pycache__" in k or k.endswith(".pyc") for k in hashes)
        assert ".DS_Store" not in hashes
        assert "._manifest.json" not in hashes
        assert "frontend/bundle/._meltem-ventilation-strategy.js" not in hashes
        assert "Thumbs.db" not in hashes

        # Top-level symlinked source root must be rejected.
        sym_root = tmp_path / "sym_root"
        sym_root.symlink_to(src)
        with pytest.raises(models.DeployConfigError, match="Symbolic link"):
            archives.collect_directory_hashes(sym_root)

        # File and directory symlinks are rejected by default, tolerated with allow_symlinks=True.
        outside_dir = tmp_path / "outside_dir"
        outside_dir.mkdir()
        (outside_dir / "secret.txt").write_text("nope", encoding="utf-8")
        (src / "linked_dir").symlink_to(outside_dir, target_is_directory=True)
        with pytest.raises(models.DeployConfigError, match="Symbolic link"):
            archives.collect_directory_hashes(src)

        (src / "evil_link").symlink_to(src / "manifest.json")
        with pytest.raises(models.DeployConfigError, match="Symbolic link"):
            archives.collect_directory_hashes(src)

        lenient = archives.collect_directory_hashes(src, allow_symlinks=True)
        assert lenient["evil_link"] == "symlink"
        assert not any(key.startswith("linked_dir/") for key in lenient)

    def test_read_manifest_and_min_ha_version_validation(self, tmp_path: Path) -> None:
        empty = tmp_path / "empty"
        empty.mkdir()
        with pytest.raises(models.DeployConfigError, match="Missing manifest.json"):
            archives.read_manifest(empty)

        (empty / "manifest.json").write_text("{bad", encoding="utf-8")
        with pytest.raises(models.DeployConfigError, match="Invalid JSON"):
            archives.read_manifest(empty)

        (empty / "manifest.json").write_text("[]", encoding="utf-8")
        with pytest.raises(models.DeployConfigError, match="Expected JSON object"):
            archives.read_manifest(empty)

        assert archives.read_min_ha_version(empty) is None
        (empty / "hacs.json").write_text("{broken", encoding="utf-8")
        assert archives.read_min_ha_version(empty) is None
        (empty / "hacs.json").write_text('{"homeassistant": "2026.12.3"}', encoding="utf-8")
        assert archives.read_min_ha_version(empty) == "2026.12.3"

    def test_safe_extract_zip_blocks_traversal_abs_symlinks_special_modes_and_bombs(
        self, tmp_path: Path
    ) -> None:
        bad_zip = tmp_path / "traversal.zip"
        with zipfile.ZipFile(bad_zip, "w") as zf:
            zf.writestr("../escape.txt", "boom")
        with pytest.raises(models.DeployRuntimeError, match="traversal"):
            archives.safe_extract_zip(bad_zip, tmp_path / "out1")

        abs_zip = tmp_path / "abs.zip"
        with zipfile.ZipFile(abs_zip, "w") as zf:
            zf.writestr("/etc/passwd", "boom")
        with pytest.raises(models.DeployRuntimeError, match="absolute path"):
            archives.safe_extract_zip(abs_zip, tmp_path / "out_abs")

        sym_zip = tmp_path / "symlink.zip"
        with zipfile.ZipFile(sym_zip, "w") as zf:
            info = zipfile.ZipInfo("link")
            info.external_attr = (stat.S_IFLNK | 0o777) << 16
            zf.writestr(info, "/etc/passwd")
        with pytest.raises(models.DeployRuntimeError, match="symlink"):
            archives.safe_extract_zip(sym_zip, tmp_path / "out2")

        fifo_zip = tmp_path / "fifo.zip"
        with zipfile.ZipFile(fifo_zip, "w") as zf:
            info = zipfile.ZipInfo("pipe")
            info.external_attr = (stat.S_IFIFO | 0o600) << 16
            zf.writestr(info, "")
        with pytest.raises(models.DeployRuntimeError, match="unsupported Unix file mode"):
            archives.safe_extract_zip(fifo_zip, tmp_path / "out3")

        bomb_zip = tmp_path / "bomb.zip"
        with zipfile.ZipFile(bomb_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("big.txt", "a" * 2048)
        with pytest.raises(models.DeployRuntimeError, match="maximum safe extracted size"):
            archives.safe_extract_zip(bomb_zip, tmp_path / "out4", max_bytes=1024)

        dir_zip = tmp_path / "dirs.zip"
        with zipfile.ZipFile(dir_zip, "w") as zf:
            zf.writestr("sub/", "")
            zf.writestr("sub/a.txt", "ok")
        out_dirs = tmp_path / "out_dirs"
        archives.safe_extract_zip(dir_zip, out_dirs, max_files=2)
        assert (out_dirs / "sub" / "a.txt").read_text(encoding="utf-8") == "ok"
        with pytest.raises(models.DeployRuntimeError, match="maximum safe entry count"):
            archives.safe_extract_zip(dir_zip, tmp_path / "out_dirs_fail", max_files=1)

        corrupt_zip = tmp_path / "corrupt.zip"
        corrupt_zip.write_bytes(b"not-a-zip")
        with pytest.raises(models.DeployRuntimeError, match="Failed to extract zip"):
            archives.safe_extract_zip(corrupt_zip, tmp_path / "out5")

    def test_safe_extract_tar_blocks_traversal_abs_symlinks_specials_and_bombs(
        self, tmp_path: Path
    ) -> None:
        traversal = _build_tar_bytes([_TarEntry("../escape.txt", b"boom")])
        with pytest.raises(models.DeployRuntimeError, match="traversal"):
            archives.safe_extract_tar(io.BytesIO(traversal), tmp_path / "out1")

        abs_tar = _build_tar_bytes([_TarEntry("/etc/passwd", b"boom")])
        with pytest.raises(models.DeployRuntimeError, match="absolute path"):
            archives.safe_extract_tar(io.BytesIO(abs_tar), tmp_path / "out_abs")

        sym_tar = _build_tar_bytes(
            [_TarEntry("link", entry_type=tarfile.SYMTYPE, linkname="/etc/passwd")]
        )
        with pytest.raises(models.DeployRuntimeError, match="symlink"):
            archives.safe_extract_tar(io.BytesIO(sym_tar), tmp_path / "out2")

        fifo_tar = _build_tar_bytes([_TarEntry("pipe", entry_type=tarfile.FIFOTYPE)])
        with pytest.raises(models.DeployRuntimeError, match="special tar entry"):
            archives.safe_extract_tar(io.BytesIO(fifo_tar), tmp_path / "out_fifo")

        count_tar = _build_tar_bytes([_TarEntry(f"f{idx}.txt", b"x") for idx in range(3)])
        with pytest.raises(models.DeployRuntimeError, match="maximum safe entry count"):
            archives.safe_extract_tar(io.BytesIO(count_tar), tmp_path / "out3", max_files=2)

        size_tar = _build_tar_bytes([_TarEntry("big.bin", b"a" * 2048)])
        with pytest.raises(models.DeployRuntimeError, match="maximum safe extracted size"):
            archives.safe_extract_tar(io.BytesIO(size_tar), tmp_path / "out4", max_bytes=1024)

        with pytest.raises(models.DeployRuntimeError, match="Failed to extract tar"):
            archives.safe_extract_tar(io.BytesIO(b"corrupt-tar-stream"), tmp_path / "out5")

    def test_write_atomic_archive_and_sanitize_backup_edge_cases(self, tmp_path: Path) -> None:
        dest = tmp_path / "backups" / "test.tar.gz"
        archives.write_atomic_archive(dest, b"payload-bytes")
        assert dest.read_bytes() == b"payload-bytes"
        if os.name == "posix":
            assert stat.S_IMODE(dest.stat().st_mode) == 0o600
        assert not list(dest.parent.glob("*.part"))

        # OSError during atomic replace cleans up the temporary .part file.
        fail_dest = tmp_path / "backups" / "fail.tar.gz"
        with (
            patch.object(Path, "replace", side_effect=OSError("EXDEV")),
            pytest.raises(models.DeployRuntimeError, match="Failed to write backup archive"),
        ):
            archives.write_atomic_archive(fail_dest, b"data")
        assert not list(fail_dest.parent.glob("*.part"))

        with pytest.raises(models.DeployRuntimeError, match="empty"):
            archives.sanitize_and_validate_tar_gz_backup(b"")

        empty_tar = _build_tar_bytes([])
        with pytest.raises(models.DeployRuntimeError, match="contains no entries"):
            archives.sanitize_and_validate_tar_gz_backup(empty_tar)

        mixed_tar = _build_tar_bytes(
            [
                _TarEntry("sub", entry_type=tarfile.DIRTYPE),
                _TarEntry("sub/file.txt", b"hello"),
                _TarEntry("sym", entry_type=tarfile.SYMTYPE, linkname="/etc/passwd"),
                _TarEntry("hard", entry_type=tarfile.LNKTYPE, linkname="sub/file.txt"),
            ]
        )
        cleaned = archives.sanitize_and_validate_tar_gz_backup(mixed_tar)
        with tarfile.open(fileobj=io.BytesIO(cleaned), mode="r:gz") as tar:
            names = [m.name for m in tar.getmembers()]
        assert names == ["sub", "sub/file.txt"]


class TestLocalAndSshTransports:
    """Tests for LocalTransport and POSIX shell execution of SshTransport scripts."""

    def test_local_transport_install_update_backup_rollback_and_broken_install_repair(
        self, tmp_path: Path
    ) -> None:
        ha_config = tmp_path / "ha_config"
        ha_config.mkdir()
        backup_dir = tmp_path / "backups"

        repo_v1 = tmp_path / "repo_v1"
        _make_integration_tree(
            repo_v1 / "custom_components" / "meltem_ventilation", version="6.0.2"
        )
        payload_v1 = sources.prepare_local_payload(
            deploy_ha.SPEC, repo_root=repo_v1, skip_build_check=True
        )
        transport = transports.LocalTransport(str(ha_config))
        assert transport.describe_target() == f"local:{ha_config}"
        assert transport.run_ha_cli(["core", "check"]) is None

        # Non-directory target file must be rejected cleanly by both inspect and deploy.
        cc_dir = ha_config / "custom_components"
        cc_dir.mkdir()
        broken_file = cc_dir / "meltem_ventilation"
        broken_file.write_text("oops", encoding="utf-8")
        with pytest.raises(models.DeployRuntimeError, match="not a directory"):
            transport.inspect_remote("meltem_ventilation")
        tar_v1 = archives.build_clean_tar_gz(payload_v1.root_dir, payload_v1.files)
        with pytest.raises(models.DeployRuntimeError, match="non-directory target"):
            transport.deploy_archive(
                "meltem_ventilation",
                tar_v1,
                len(payload_v1.files),
                payload_v1.files["manifest.json"],
            )
        broken_file.unlink()

        assert transport.inspect_remote("meltem_ventilation").installed is False
        assert transport.backup_remote("meltem_ventilation", backup_dir / "none.tar.gz") is False

        # Install v1 atomically.
        transport.deploy_archive(
            "meltem_ventilation", tar_v1, len(payload_v1.files), payload_v1.files["manifest.json"]
        )
        state1 = transport.inspect_remote("meltem_ventilation")
        assert state1.installed is True
        assert state1.version == "6.0.2"
        assert not archives.compute_diff(payload_v1.files, state1.files).has_changes
        assert not list(ha_config.glob(".ha-deploy-*"))

        # Broken existing install (missing manifest.json) still inspects so --apply can heal it.
        (cc_dir / "meltem_ventilation" / "manifest.json").unlink()
        broken_state = transport.inspect_remote("meltem_ventilation")
        assert broken_state.installed is True
        assert broken_state.version is None
        transport.deploy_archive(
            "meltem_ventilation", tar_v1, len(payload_v1.files), payload_v1.files["manifest.json"]
        )
        assert transport.inspect_remote("meltem_ventilation").version == "6.0.2"

        # Backup v1 locally before updating to v2 (skipping any stray symlink in remote target).
        (cc_dir / "meltem_ventilation" / "stray_link").symlink_to(
            cc_dir / "meltem_ventilation" / "manifest.json"
        )
        backup_archive = backup_dir / "meltem_ventilation-v6.0.2.tar.gz"
        assert transport.backup_remote("meltem_ventilation", backup_archive) is True
        assert backup_archive.is_file()

        # Update to v2 with a different hashed chunk; old chunk and stray symlink must be deleted.
        repo_v2 = tmp_path / "repo_v2"
        _make_integration_tree(
            repo_v2 / "custom_components" / "meltem_ventilation",
            version="6.1.0",
            extra_files={"new_module.py": "x = 1\n"},
        )
        payload_v2 = sources.prepare_local_payload(
            deploy_ha.SPEC, repo_root=repo_v2, skip_build_check=True
        )
        diff = archives.compute_diff(payload_v2.files, state1.files)
        assert "new_module.py" in diff.added
        assert "frontend/bundle/chunks/chunk-6.0.2.js" in diff.removed

        tar_v2 = archives.build_clean_tar_gz(payload_v2.root_dir, payload_v2.files)
        transport.deploy_archive(
            "meltem_ventilation", tar_v2, len(payload_v2.files), payload_v2.files["manifest.json"]
        )
        state2 = transport.inspect_remote("meltem_ventilation")
        assert state2.version == "6.1.0"
        assert "frontend/bundle/chunks/chunk-6.0.2.js" not in state2.files
        assert "stray_link" not in state2.files
        assert "new_module.py" in state2.files

        # Rollback from backup_archive restores v1 cleanly.
        rb_payload = sources.prepare_rollback_payload(
            deploy_ha.SPEC, backup_archive, tmp_path / "rb_tmp"
        )
        assert rb_payload.version == "6.0.2"
        rb_tar = archives.build_clean_tar_gz(rb_payload.root_dir, rb_payload.files)
        transport.deploy_archive(
            "meltem_ventilation", rb_tar, len(rb_payload.files), rb_payload.files["manifest.json"]
        )
        state3 = transport.inspect_remote("meltem_ventilation")
        assert state3.version == "6.0.2"
        assert "new_module.py" not in state3.files
        assert "stray_link" not in state3.files
        assert "frontend/bundle/chunks/chunk-6.0.2.js" in state3.files

    def test_local_transport_guards_missing_dir_symlinks_and_staging_verification(
        self, tmp_path: Path
    ) -> None:
        missing_transport = transports.LocalTransport(str(tmp_path / "missing_cfg"))
        with pytest.raises(models.DeployRuntimeError, match="not found"):
            missing_transport.inspect_remote("meltem_ventilation")
        with pytest.raises(models.DeployRuntimeError, match="not found"):
            missing_transport.deploy_archive("meltem_ventilation", b"", 0, "abc")

        ha_config = tmp_path / "ha_config"
        cc_dir = ha_config / "custom_components"
        cc_dir.mkdir(parents=True)
        transport = transports.LocalTransport(str(ha_config))

        # Dangling symlink target must be rejected in inspect and deploy, and skipped in backup.
        sym_target = cc_dir / "meltem_ventilation"
        sym_target.symlink_to(tmp_path / "nonexistent_dir")
        with pytest.raises(models.DeployRuntimeError, match="symlink target"):
            transport.inspect_remote("meltem_ventilation")
        with pytest.raises(models.DeployRuntimeError, match="symlink target"):
            transport.deploy_archive("meltem_ventilation", b"", 0, "abc")
        assert transport.backup_remote("meltem_ventilation", tmp_path / "bk.tar.gz") is False
        sym_target.unlink()

        # Non-UTF-8 manifest.json inspects as version=None without crashing.
        target_dir = _make_integration_tree(cc_dir / "meltem_ventilation", version="6.0.2")
        (target_dir / "manifest.json").write_bytes(b"\xff\xfe\xfd")
        assert transport.inspect_remote("meltem_ventilation").version is None

        # File count mismatch and manifest SHA mismatch fail cleanly and remove staging dir.
        src = _make_integration_tree(tmp_path / "src", version="6.0.2")
        files = archives.collect_directory_hashes(src)
        tar_bytes = archives.build_clean_tar_gz(src, files)
        with pytest.raises(models.DeployRuntimeError, match="file count mismatch"):
            transport.deploy_archive(
                "meltem_ventilation", tar_bytes, len(files) + 1, files["manifest.json"]
            )
        assert not list(ha_config.glob(".ha-deploy-staging-*"))

        with pytest.raises(models.DeployRuntimeError, match="SHA-256 verification failed"):
            transport.deploy_archive("meltem_ventilation", tar_bytes, len(files), "0" * 64)
        assert not list(ha_config.glob(".ha-deploy-staging-*"))

    def test_local_transport_atomic_swap_rollback_double_failure_and_smb_rmtree_warning(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        ha_config = tmp_path / "ha_config"
        target = _make_integration_tree(
            ha_config / "custom_components" / "meltem_ventilation", version="6.0.2"
        )
        staging = _make_integration_tree(ha_config / ".staging", version="6.1.0")
        prev = ha_config / ".prev"

        orig_rename = Path.rename

        def _failing_staging_rename(self: Path, dest: Path) -> Path:
            if self == staging:
                raise OSError("simulated rename failure")
            return orig_rename(self, dest)

        with (
            patch.object(Path, "rename", _failing_staging_rename),
            pytest.raises(
                models.DeployRuntimeError, match="previous integration directory was restored"
            ),
        ):
            transports.LocalTransport._atomic_swap_dirs(target, staging, prev)
        assert target.is_dir()
        assert (
            json.loads((target / "manifest.json").read_text(encoding="utf-8"))["version"] == "6.0.2"
        )

        # When both staging->target and recovery prev->target fail, report manual recovery path.
        def _failing_both_renames(self: Path, dest: Path) -> Path:
            if self in {staging, prev}:
                raise OSError("simulated double failure")
            return orig_rename(self, dest)

        with (
            patch.object(Path, "rename", _failing_both_renames),
            pytest.raises(models.DeployRuntimeError, match="manual recovery needed"),
        ):
            transports.LocalTransport._atomic_swap_dirs(target, staging, prev)
        # Restore target from prev for the SMB warning test below.
        prev.rename(target)

        # Post-swap rmtree failure (e.g. SMB handle lock) warns instead of crashing,
        # and the new version is live at target.
        with patch("tools._ha_deploy.transports.shutil.rmtree", side_effect=OSError("EBUSY")):
            transports.LocalTransport._atomic_swap_dirs(target, staging, prev)
        assert "WARNING: Deployed successfully, but could not remove" in capsys.readouterr().err
        assert (
            json.loads((target / "manifest.json").read_text(encoding="utf-8"))["version"] == "6.1.0"
        )

    def test_ssh_transport_posix_scripts_work_against_real_sh(self, tmp_path: Path) -> None:
        """Execute SshTransport's generated POSIX shell scripts locally via /bin/sh."""
        ha_config = tmp_path / "remote_config"
        ha_config.mkdir()
        ssh_cfg = models.SshConfig(
            host="fd00::1",
            port=22,
            user="root",
            config_dir=str(ha_config),
            password="secret-password",
        )
        transport = transports.SshTransport(ssh_cfg)
        assert transport.describe_target() == f"ssh://root@[fd00::1]:22{ha_config}"

        captured_scripts: list[str] = []

        def _fake_run_ssh(
            remote_command: str,
            *,
            stdin_bytes: bytes | None = None,
            timeout: float = 120.0,
        ) -> subprocess.CompletedProcess[bytes]:
            del timeout
            parts = shlex.split(remote_command)
            assert parts[:2] == ["sh", "-c"]
            captured_scripts.append(parts[2])
            return subprocess.run(
                ["/bin/sh", "-c", parts[2]], input=stdin_bytes, capture_output=True, check=False
            )

        with patch.object(transport, "_run_ssh", side_effect=_fake_run_ssh):
            assert transport.inspect_remote("meltem_ventilation").installed is False
            assert (
                transport.backup_remote("meltem_ventilation", tmp_path / "missing-bk.tar.gz")
                is False
            )

            src_v1 = _make_integration_tree(
                tmp_path / "src_v1",
                version="6.0.2",
                extra_files={"dir with spaces/file [1].txt": "hello\n"},
            )
            files_v1 = archives.collect_directory_hashes(src_v1)
            tar_v1 = archives.build_clean_tar_gz(src_v1, files_v1)

            # Wrong file count and wrong manifest SHA fail cleanly and remove staging dir.
            with pytest.raises(models.DeployRuntimeError, match="file count mismatch"):
                transport.deploy_archive(
                    "meltem_ventilation", tar_v1, len(files_v1) + 1, files_v1["manifest.json"]
                )
            assert not list(ha_config.glob(".ha-deploy-staging-*"))

            with pytest.raises(models.DeployRuntimeError, match="SHA-256 mismatch"):
                transport.deploy_archive("meltem_ventilation", tar_v1, len(files_v1), "0" * 64)
            assert not list(ha_config.glob(".ha-deploy-staging-*"))

            # Symlink target must be rejected by both inspect and deploy POSIX scripts.
            cc_dir = ha_config / "custom_components"
            cc_dir.mkdir(exist_ok=True)
            sym_target = cc_dir / "meltem_ventilation"
            sym_target.symlink_to(tmp_path / "outside")
            with pytest.raises(models.DeployRuntimeError, match="TARGET_IS_SYMLINK"):
                transport.inspect_remote("meltem_ventilation")
            with pytest.raises(models.DeployRuntimeError, match="Refusing to overwrite symlink"):
                transport.deploy_archive(
                    "meltem_ventilation", tar_v1, len(files_v1), files_v1["manifest.json"]
                )
            sym_target.unlink()

            # Valid deploy succeeds.
            transport.deploy_archive(
                "meltem_ventilation", tar_v1, len(files_v1), files_v1["manifest.json"]
            )

            # macOS AppleDouble files on the remote target must be ignored by inspect and backup.
            remote_target = ha_config / "custom_components" / "meltem_ventilation"
            (remote_target / "._manifest.json").write_bytes(b"\x00\x05\x16\x07appledouble")
            (remote_target / "frontend" / "._extra.js").write_bytes(b"\x00\x05\x16\x07nested")

            inspected = transport.inspect_remote("meltem_ventilation")
            assert inspected.installed is True
            assert inspected.version == "6.0.2"
            assert inspected.files == files_v1
            assert "! -name '._*'" in captured_scripts[-1]

            backup_path = tmp_path / "ssh-backup.tar.gz"
            assert transport.backup_remote("meltem_ventilation", backup_path) is True
            assert "COPYFILE_DISABLE=1 tar -czf -" in captured_scripts[-1]
            assert "--exclude='._*'" in captured_scripts[-1]
            with tarfile.open(backup_path, "r:gz") as backup_tar:
                member_names = [Path(m.name).name for m in backup_tar.getmembers()]
            assert not any(name.startswith("._") for name in member_names)
            rb = sources.prepare_rollback_payload(
                deploy_ha.SPEC, backup_path, tmp_path / "rb_extract"
            )
            assert rb.version == "6.0.2"
            assert rb.files == files_v1

            # Corrupt manifest.json on remote still inspects as version=None.
            (remote_target / "manifest.json").write_text("{broken", encoding="utf-8")
            broken = transport.inspect_remote("meltem_ventilation")
            assert broken.installed is True
            assert broken.version is None

        # parse_remote_inspect_output edge cases: GNU escaped hash, non-dict manifest, bad output.
        parsed = transports.parse_remote_inspect_output(
            "STATUS=PRESENT\nMANIFEST_BEGIN\n[]\nMANIFEST_END\n"
            "FILES_BEGIN\n\\deadbeef\tdir/file.py\nFILES_END\n"
        )
        assert parsed.installed is True
        assert parsed.version is None
        assert parsed.files == {"dir/file.py": "deadbeef"}

        with pytest.raises(models.DeployRuntimeError, match="Unexpected remote inspection"):
            transports.parse_remote_inspect_output("GARBAGE")
        with pytest.raises(models.DeployRuntimeError, match="empty output"):
            transports.parse_remote_inspect_output("")

        # SSH deploy exiting 0 without DEPLOY_OK marker must fail (e.g. ForceCommand no-op).
        with (
            patch.object(
                transport,
                "_run_ssh",
                return_value=subprocess.CompletedProcess(["ssh"], 0, b"", b""),
            ),
            pytest.raises(models.DeployRuntimeError, match="DEPLOY_OK"),
        ):
            transport.deploy_archive("meltem_ventilation", b"ignored", 1, "abc")

    def test_ssh_transport_base_cmd_modes_askpass_guards_and_errors(self) -> None:
        # Key-only SSH uses BatchMode=yes, IdentitiesOnly=yes, and does not disable pubkey auth.
        key_only_cmd = transports.SshTransport(
            models.SshConfig(
                host="ha.local",
                port=22,
                user="root",
                config_dir="/config",
                key_path="/tmp/id_ed25519",
            )
        )._base_ssh_cmd()
        assert "-i" in key_only_cmd
        assert "IdentitiesOnly=yes" in key_only_cmd
        assert "BatchMode=yes" in key_only_cmd
        assert "PubkeyAuthentication=no" not in key_only_cmd

        # Key + password keeps pubkey enabled while switching BatchMode=no.
        key_pw_cmd = transports.SshTransport(
            models.SshConfig(
                host="ha.local",
                port=22,
                user="root",
                config_dir="/config",
                key_path="/tmp/id_ed25519",
                password="pw",
            )
        )._base_ssh_cmd()
        assert "-i" in key_pw_cmd
        assert "BatchMode=no" in key_pw_cmd
        assert "PubkeyAuthentication=no" not in key_pw_cmd

        ssh_cfg = models.SshConfig(
            host="ha.local",
            port=2222,
            user="root",
            config_dir="/config",
            password="super-secret-value",
        )
        transport = transports.SshTransport(ssh_cfg)
        captured_env: dict[str, str] = {}
        captured_cmd: list[str] = []
        real_run = subprocess.run

        def _fake_subprocess_run(
            cmd: list[str],
            *,
            input: bytes | None = None,
            capture_output: bool = False,
            env: dict[str, str] | None = None,
            timeout: float | None = None,
            start_new_session: bool = False,
            check: bool = False,
        ) -> subprocess.CompletedProcess[bytes]:
            del input, capture_output, timeout, check
            assert env is not None
            captured_cmd.extend(cmd)
            captured_env.update(env)
            assert start_new_session is True
            askpass = Path(env["SSH_ASKPASS"])
            assert askpass.is_file()
            yesno_res = real_run(
                [str(askpass), "Are you sure you want to continue connecting (yes/no)?"],
                env=env,
                capture_output=True,
                check=False,
            )
            assert yesno_res.returncode == 1
            pw_res = real_run(
                [str(askpass), "root@ha.local's password:"],
                env=env,
                capture_output=True,
                text=True,
                check=False,
            )
            assert pw_res.returncode == 0
            assert pw_res.stdout == "super-secret-value\n"
            return subprocess.CompletedProcess(
                cmd, 255, b"", b"Permission denied: super-secret-value"
            )

        with patch("tools._ha_deploy.transports.subprocess.run", side_effect=_fake_subprocess_run):
            proc = transport._run_ssh("true")

        assert "-T" in captured_cmd
        assert "RequestTTY=no" in captured_cmd
        assert "StrictHostKeyChecking=yes" in captured_cmd
        assert "BatchMode=no" in captured_cmd
        assert "NumberOfPasswordPrompts=1" in captured_cmd
        assert "PubkeyAuthentication=no" in captured_cmd
        assert "PreferredAuthentications=keyboard-interactive,password" in captured_cmd
        assert "--" in captured_cmd
        assert captured_cmd[captured_cmd.index("--") + 1] == "root@ha.local"
        assert captured_env["SSH_ASKPASS_REQUIRE"] == "force"
        assert not Path(captured_env["SSH_ASKPASS"]).exists()

        with pytest.raises(models.DeployRuntimeError) as exc_info:
            transport._check_ssh_rc(proc, "test")
        assert "super-secret-value" not in str(exc_info.value)
        assert "***" in str(exc_info.value)

        # FileNotFoundError and TimeoutExpired raise DeployRuntimeError AND clean up askpass.
        seen_askpass_paths: list[Path] = []

        def _missing_ssh(cmd: list[str], *, env: dict[str, str], **_: object) -> None:
            del cmd
            seen_askpass_paths.append(Path(env["SSH_ASKPASS"]))
            raise FileNotFoundError("ssh")

        with (
            patch("tools._ha_deploy.transports.subprocess.run", side_effect=_missing_ssh),
            pytest.raises(models.DeployRuntimeError, match="not found on PATH"),
        ):
            transport._run_ssh("true")
        assert seen_askpass_paths and not seen_askpass_paths[-1].exists()

        def _timeout_ssh(cmd: list[str], *, env: dict[str, str], **_: object) -> None:
            seen_askpass_paths.append(Path(env["SSH_ASKPASS"]))
            raise subprocess.TimeoutExpired(cmd, 15.0)

        with (
            patch("tools._ha_deploy.transports.subprocess.run", side_effect=_timeout_ssh),
            pytest.raises(models.DeployRuntimeError, match="timed out after 15s"),
        ):
            transport._run_ssh("true", timeout=15.0)
        assert not seen_askpass_paths[-1].exists()

    def test_ssh_transport_backup_sanitization_and_motd_rejection(self, tmp_path: Path) -> None:
        transport = transports.SshTransport(
            models.SshConfig(host="ha.local", port=22, user="root", config_dir="/config")
        )

        # Backup tar containing a stray symlink is sanitized so --rollback remains extractable.
        sym_tar = _build_tar_bytes(
            [
                _TarEntry(
                    "manifest.json",
                    b'{"domain":"meltem_ventilation","version":"6.0.2"}\n',
                ),
                _TarEntry("stray_link", entry_type=tarfile.SYMTYPE, linkname="/etc/passwd"),
            ]
        )
        sanitized_backup = tmp_path / "sanitized.tar.gz"
        with patch.object(
            transport,
            "_run_ssh",
            return_value=subprocess.CompletedProcess(["ssh"], 0, sym_tar, b""),
        ):
            assert transport.backup_remote("meltem_ventilation", sanitized_backup) is True
        rb_clean = sources.prepare_rollback_payload(
            deploy_ha.SPEC, sanitized_backup, tmp_path / "rb_clean"
        )
        assert rb_clean.version == "6.0.2"
        assert "stray_link" not in rb_clean.files

        # Corrupted backup stream (e.g. MOTD noise) must raise DeployRuntimeError.
        with (
            patch.object(
                transport,
                "_run_ssh",
                return_value=subprocess.CompletedProcess(["ssh"], 0, b"Welcome to HAOS!\n", b""),
            ),
            pytest.raises(models.DeployRuntimeError, match="valid gzipped tar"),
        ):
            transport.backup_remote("meltem_ventilation", tmp_path / "bad.tar.gz")

    def test_ssh_transport_run_ha_cli_redacts_handles_missing_cli_and_ssh_errors(self) -> None:
        ssh_cfg = models.SshConfig(
            host="ha.local", port=22, user="root", config_dir="/config", password="pw!"
        )
        transport = transports.SshTransport(ssh_cfg)
        with patch.object(
            transport,
            "_run_ssh",
            return_value=subprocess.CompletedProcess(["ssh"], 1, b"out pw!", b"err pw!"),
        ):
            res = transport.run_ha_cli(["core", "check"], timeout=150.0)
        assert res == (1, "out ***", "err ***")

        # Exit code 127 signals 'ha' CLI is not installed on the target.
        with patch.object(
            transport,
            "_run_ssh",
            return_value=subprocess.CompletedProcess(["ssh"], 127, b"", b""),
        ):
            assert transport.run_ha_cli(["core", "check"]) is None

        with (
            patch.object(
                transport,
                "_run_ssh",
                return_value=subprocess.CompletedProcess(["ssh"], 255, b"", b"ssh down pw!"),
            ),
            pytest.raises(models.DeployRuntimeError, match=r"ssh down \*\*\*"),
        ):
            transport.run_ha_cli(["core", "check"])


class TestOfficialReleaseAndLocalSources:
    """Tests for --release via GitHub Releases ZIP, offline Git tags, and local build checks."""

    def test_github_release_downloads_verifies_digest_caches_and_recovers_corrupt_cache(
        self, tmp_path: Path
    ) -> None:
        release_zip = _build_release_zip(tmp_path / "source.zip", version="6.0.2")
        zip_bytes = release_zip.read_bytes()
        zip_sha = hashlib.sha256(zip_bytes).hexdigest()
        calls: list[str] = []

        def _fake_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            calls.append(req.full_url)
            if req.full_url.endswith("/releases/latest"):
                assert req.headers["Authorization"] == "Bearer env-gh-token"
                return json.dumps(
                    {
                        "tag_name": "v6.0.2",
                        "assets": [
                            {
                                "name": "meltem-ha-v6.0.2.zip",
                                "size": len(zip_bytes),
                                "digest": f"sha256:{zip_sha}",
                                "browser_download_url": "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/meltem-ha-v6.0.2.zip",
                            }
                        ],
                    }
                ).encode("utf-8")
            if req.full_url.endswith("meltem-ha-v6.0.2.zip"):
                assert "Authorization" not in req.headers
                return zip_bytes
            raise AssertionError(f"Unexpected URL: {req.full_url}")

        cache_dir = tmp_path / "cache"
        env_values = {"GITHUB_TOKEN": "env-gh-token"}
        payload1 = sources.prepare_github_release_payload(
            deploy_ha.SPEC,
            "latest",
            tmp_path / "extract1",
            cache_dir=cache_dir,
            env_values=env_values,
            opener=_fake_opener,
        )
        assert payload1.version == "6.0.2"
        assert len(calls) == 2

        payload2 = sources.prepare_github_release_payload(
            deploy_ha.SPEC,
            "latest",
            tmp_path / "extract2",
            cache_dir=cache_dir,
            env_values=env_values,
            opener=_fake_opener,
        )
        assert payload2.version == "6.0.2"
        assert len(calls) == 3

        # Corrupting the cached ZIP triggers automatic eviction and clean re-download.
        (cache_dir / "meltem-ha-v6.0.2.zip").write_bytes(b"corrupt")
        payload3 = sources.prepare_github_release_payload(
            deploy_ha.SPEC,
            "latest",
            tmp_path / "extract3",
            cache_dir=cache_dir,
            env_values=env_values,
            opener=_fake_opener,
        )
        assert payload3.version == "6.0.2"
        assert len(calls) == 5

    def test_github_release_rejects_traversal_tag_untrusted_urls_and_redirects(
        self, tmp_path: Path
    ) -> None:
        with pytest.raises(models.DeployConfigError, match="Invalid release version"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "not-a-semver",
                tmp_path / "ext0",
                cache_dir=tmp_path / "c0",
                opener=lambda _r, _t: b"{}",
            )

        def _evil_tag_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del req, timeout
            return json.dumps({"tag_name": "../../etc/evil", "assets": []}).encode("utf-8")

        with pytest.raises(models.DeployRuntimeError, match="invalid tag_name"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "latest",
                tmp_path / "ext",
                cache_dir=tmp_path / "c",
                opener=_evil_tag_opener,
            )

        def _literal_latest_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del req, timeout
            return json.dumps({"tag_name": "latest", "assets": []}).encode("utf-8")

        with pytest.raises(models.DeployRuntimeError, match="unexpected literal tag_name"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "latest",
                tmp_path / "ext_lit",
                cache_dir=tmp_path / "c_lit",
                opener=_literal_latest_opener,
            )

        def _mismatched_tag_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del req, timeout
            return json.dumps({"tag_name": "v6.0.1", "assets": []}).encode("utf-8")

        with pytest.raises(models.DeployRuntimeError, match="tag mismatch"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_mis",
                cache_dir=tmp_path / "c_mis",
                opener=_mismatched_tag_opener,
            )

        def _evil_url_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del req, timeout
            return json.dumps(
                {
                    "tag_name": "v6.0.2",
                    "assets": [
                        {
                            "name": "meltem-ha-v6.0.2.zip",
                            "browser_download_url": "http://evil.invalid/meltem-ha-v6.0.2.zip",
                        }
                    ],
                }
            ).encode("utf-8")

        with pytest.raises(models.DeployRuntimeError, match="untrusted or non-HTTPS"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "latest",
                tmp_path / "ext2",
                cache_dir=tmp_path / "c2",
                opener=_evil_url_opener,
            )

        handler = sources.SafeGitHubRedirectHandler()
        req = urllib.request.Request(
            "https://api.github.com/repos/manndreas/meltem-ha/zipball/v6.0.2",
            headers={"Authorization": "Bearer secret"},
        )
        # Same-origin api.github.com redirect retains Authorization; off-origin strips it.
        same_origin = handler.redirect_request(
            req, None, 302, "Found", {}, "https://api.github.com/repos/manndreas/meltem-ha/new"
        )
        assert same_origin is not None
        assert same_origin.get_header("Authorization") == "Bearer secret"

        for off_origin_url in (
            "https://codeload.github.com/manndreas/meltem-ha/legacy.zip/v6.0.2",
            "https://objects.githubusercontent.com/github-production-release-asset/foo.zip",
        ):
            redirected = handler.redirect_request(req, None, 302, "Found", {}, off_origin_url)
            assert redirected is not None
            assert not redirected.has_header("Authorization")

        for untrusted_url in (
            "http://github.com/downgrade",
            "https://evil.github.com/spoof",
            "https://api.github.com.evil.invalid/spoof",
        ):
            with pytest.raises(models.DeployRuntimeError, match="untrusted or non-HTTPS"):
                handler.redirect_request(req, None, 302, "Found", {}, untrusted_url)

        # GitHub opener must never include FileHandler or FTPHandler.
        opener = sources._build_github_opener()
        handler_names = {type(h).__name__ for h in getattr(opener, "handlers", ())}
        assert "FileHandler" not in handler_names
        assert "FTPHandler" not in handler_names

    def test_github_release_api_error_responses_and_size_cap(self, tmp_path: Path) -> None:
        def _not_found(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            raise _http_error(req.full_url, 404, "Not Found")

        with pytest.raises(models.DeployRuntimeError, match="was not found"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC, "v9.9.9", tmp_path / "ext404", opener=_not_found
            )

        def _rate_limited(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            raise _http_error(req.full_url, 403, "Forbidden")

        with pytest.raises(models.DeployRuntimeError, match="HTTP 403"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC, "v6.0.2", tmp_path / "ext403", opener=_rate_limited
            )

        def _offline_error(req: urllib.request.Request, timeout: float) -> bytes:
            del req, timeout
            raise urllib.error.URLError("DNS lookup failed")

        with pytest.raises(models.DeployRuntimeError, match="Unable to reach GitHub"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC, "v6.0.2", tmp_path / "ext_net", opener=_offline_error
            )

        with pytest.raises(models.DeployRuntimeError, match="invalid JSON"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC, "v6.0.2", tmp_path / "ext_json", opener=lambda _r, _t: b"{bad"
            )

        with pytest.raises(models.DeployRuntimeError, match="Unexpected response payload"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC, "v6.0.2", tmp_path / "ext_list", opener=lambda _r, _t: b"[]"
            )

        with pytest.raises(models.DeployRuntimeError, match="trusted HTTPS ZIP"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_noasset",
                opener=lambda _r, _t: json.dumps({"tag_name": "v6.0.2", "assets": []}).encode(
                    "utf-8"
                ),
            )

        # Oversized HTTP payload is rejected before extraction.
        with pytest.raises(models.DeployRuntimeError, match="exceeds maximum allowed size"):
            sources._read_bounded_http_response(
                urllib.request.Request("https://api.github.com/x"),
                10.0,
                opener=lambda _r, _t: b"x" * 1025,
                max_bytes=1024,
            )

    def test_github_release_zipball_fallback_and_asset_integrity_checks(
        self, tmp_path: Path
    ) -> None:
        zipball = _build_release_zip(
            tmp_path / "zipball.zip", version="6.0.1", prefix="manndreas-meltem-ha-abc123/"
        )
        zipball_bytes = zipball.read_bytes()
        zipball_headers: dict[str, str] = {}

        def _fake_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            if "/releases/tags/v6.0.1" in req.full_url:
                return json.dumps(
                    {
                        "tag_name": "v6.0.1",
                        "assets": [],
                        "zipball_url": "https://api.github.com/repos/manndreas/meltem-ha/zipball/v6.0.1",
                    }
                ).encode("utf-8")
            zipball_headers.update(dict(req.header_items()))
            return zipball_bytes

        payload = sources.prepare_github_release_payload(
            deploy_ha.SPEC,
            "6.0.1",
            tmp_path / "extract",
            cache_dir=tmp_path / "cache",
            env_values={"GH_TOKEN": "gh-cli-token"},
            opener=_fake_opener,
        )
        assert payload.version == "6.0.1"
        assert zipball_headers.get("Authorization") == "Bearer gh-cli-token"

        # Size mismatch, SHA-256 mismatch, download URLError, and version mismatch (cleans .part).
        bad_zip = _build_release_zip(tmp_path / "mismatch.zip", version="9.9.9")
        bad_bytes = bad_zip.read_bytes()
        asset_url = (
            "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/meltem-ha-v6.0.2.zip"
        )

        def _make_asset_opener(
            *, size: int | None = None, digest: str | None = None, dl_exc: Exception | None = None
        ) -> Callable[[urllib.request.Request, float], bytes]:
            def _open(req: urllib.request.Request, timeout: float) -> bytes:
                del timeout
                if "/releases/tags/v6.0.2" in req.full_url:
                    asset: dict[str, object] = {
                        "name": "meltem-ha-v6.0.2.zip",
                        "browser_download_url": asset_url,
                    }
                    if size is not None:
                        asset["size"] = size
                    if digest is not None:
                        asset["digest"] = digest
                    return json.dumps({"tag_name": "v6.0.2", "assets": [asset]}).encode("utf-8")
                if dl_exc is not None:
                    raise dl_exc
                return bad_bytes

            return _open

        with pytest.raises(models.DeployRuntimeError, match="size mismatch"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_size",
                cache_dir=tmp_path / "c_size",
                opener=_make_asset_opener(size=len(bad_bytes) + 10),
            )

        with pytest.raises(models.DeployRuntimeError, match="SHA-256 mismatch"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_sha",
                cache_dir=tmp_path / "c_sha",
                opener=_make_asset_opener(digest="sha256:" + ("0" * 64)),
            )

        with pytest.raises(models.DeployRuntimeError, match="Failed to download release archive"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_dl_err",
                cache_dir=tmp_path / "c_dl_err",
                opener=_make_asset_opener(dl_exc=urllib.error.URLError("reset")),
            )

        cache_bad = tmp_path / "cache_bad"
        with pytest.raises(models.DeployRuntimeError, match="integrity mismatch"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "extract_bad",
                cache_dir=cache_bad,
                opener=_make_asset_opener(),
            )
        assert not list(cache_bad.glob("*.part"))
        assert not (cache_bad / "meltem-ha-v6.0.2.zip").exists()

    def test_locate_extracted_integration_and_verified_payload_errors(self, tmp_path: Path) -> None:
        # Single nested directory with manifest.json directly inside it.
        nested_flat = tmp_path / "nested_flat"
        _make_integration_tree(nested_flat / "backup-wrapper", version="6.0.2")
        assert (
            sources._locate_extracted_integration(nested_flat, "meltem_ventilation")
            == nested_flat / "backup-wrapper"
        )

        # Missing manifest.json anywhere raises DeployRuntimeError.
        empty = tmp_path / "empty_extract"
        empty.mkdir()
        with pytest.raises(models.DeployRuntimeError, match="does not contain"):
            sources._locate_extracted_integration(empty, "meltem_ventilation")

        # Domain mismatch and missing version in manifest.json raise DeployConfigError.
        wrong_domain = _make_integration_tree(tmp_path / "wrong_domain", domain="other_domain")
        with pytest.raises(models.DeployConfigError, match="Manifest domain mismatch"):
            sources._build_verified_payload(
                deploy_ha.SPEC, wrong_domain, source_kind="local", source_label="test"
            )

        no_version = _make_integration_tree(tmp_path / "no_version")
        (no_version / "manifest.json").write_text(
            json.dumps({"domain": "meltem_ventilation"}), encoding="utf-8"
        )
        with pytest.raises(models.DeployConfigError, match="missing a 'version' field"):
            sources._build_verified_payload(
                deploy_ha.SPEC, no_version, source_kind="local", source_label="test"
            )

        with pytest.raises(models.DeployConfigError, match="Rollback backup archive not found"):
            sources.prepare_rollback_payload(
                deploy_ha.SPEC, tmp_path / "missing.tar.gz", tmp_path / "rb"
            )

    def test_git_release_tag_resolution_and_errors(self, tmp_path: Path) -> None:
        src = _make_integration_tree(
            tmp_path / "fake_git" / "custom_components" / "meltem_ventilation", version="6.10.0"
        )
        tar_buf = io.BytesIO()
        with tarfile.open(fileobj=tar_buf, mode="w") as tar:
            for file_path in sorted(src.rglob("*")):
                if file_path.is_file():
                    rel = file_path.relative_to(tmp_path / "fake_git")
                    tar.add(file_path, arcname=rel.as_posix())
        tar_bytes = tar_buf.getvalue()

        def _fake_run(
            cmd: Sequence[str], **kwargs: object
        ) -> subprocess.CompletedProcess[str] | subprocess.CompletedProcess[bytes]:
            del kwargs
            cmd_list = list(cmd)
            if cmd_list[:3] == ["git", "tag", "-l"]:
                return subprocess.CompletedProcess(
                    cmd_list, 0, "v6.2.0\nv6.10.0\nv6.11.0-rc.1\nv5.9.9\n", ""
                )
            if cmd_list[:3] == ["git", "rev-parse", "--verify"]:
                assert "refs/tags/v6.10.0^{commit}" in cmd_list
                return subprocess.CompletedProcess(cmd_list, 0, "deadbeef\n", "")
            if cmd_list[:3] == ["git", "archive", "--format=tar"]:
                assert "refs/tags/v6.10.0" in cmd_list
                return subprocess.CompletedProcess(cmd_list, 0, tar_bytes, b"")
            raise AssertionError(f"Unexpected git command: {cmd_list}")

        with patch("tools._ha_deploy.sources.subprocess.run", side_effect=_fake_run):
            payload = sources.prepare_git_release_payload(
                deploy_ha.SPEC, "latest", tmp_path / "git_extract", repo_root=tmp_path
            )
        assert payload.version == "6.10.0"
        assert payload.source_label == "Git tag v6.10.0"

        # Git release error paths: missing git, tag -l failure, no stable tags, missing tag, archive fail.
        with (
            patch("tools._ha_deploy.sources.subprocess.run", side_effect=FileNotFoundError),
            pytest.raises(models.DeployRuntimeError, match="'git' executable was not found"),
        ):
            sources.resolve_latest_stable_git_tag(tmp_path)

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                return_value=subprocess.CompletedProcess(["git"], 128, "", "not a git repo"),
            ),
            pytest.raises(models.DeployRuntimeError, match="not a git repo"),
        ):
            sources.resolve_latest_stable_git_tag(tmp_path)

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                return_value=subprocess.CompletedProcess(["git"], 0, "v6.11.0-rc.1\n", ""),
            ),
            pytest.raises(models.DeployRuntimeError, match="No stable vX.Y.Z"),
        ):
            sources.resolve_latest_stable_git_tag(tmp_path)

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                return_value=subprocess.CompletedProcess(["git"], 1, "", "unknown revision"),
            ),
            pytest.raises(models.DeployRuntimeError, match="was not found locally"),
        ):
            sources.prepare_git_release_payload(
                deploy_ha.SPEC, "v9.9.9", tmp_path / "git_missing", repo_root=tmp_path
            )

        def _archive_fail(
            cmd: Sequence[str], **kwargs: object
        ) -> subprocess.CompletedProcess[str] | subprocess.CompletedProcess[bytes]:
            del kwargs
            cmd_list = list(cmd)
            if cmd_list[:3] == ["git", "rev-parse", "--verify"]:
                return subprocess.CompletedProcess(cmd_list, 0, "deadbeef\n", "")
            return subprocess.CompletedProcess(cmd_list, 1, b"", b"archive error")

        with (
            patch("tools._ha_deploy.sources.subprocess.run", side_effect=_archive_fail),
            pytest.raises(models.DeployRuntimeError, match="git archive failed"),
        ):
            sources.prepare_git_release_payload(
                deploy_ha.SPEC, "v6.10.0", tmp_path / "git_fail", repo_root=tmp_path
            )

    def test_local_payload_git_label_and_build_check_errors(self, tmp_path: Path) -> None:
        fake_repo = tmp_path / "fake_git"
        _make_integration_tree(
            fake_repo / "custom_components" / "meltem_ventilation", version="6.10.0"
        )

        # Local source label describes git branch/sha/dirty state or falls back cleanly.
        with patch(
            "tools._ha_deploy.sources.subprocess.run",
            side_effect=[
                subprocess.CompletedProcess(["git"], 0, "main\n", ""),
                subprocess.CompletedProcess(["git"], 0, "abc1234\n", ""),
                subprocess.CompletedProcess(["git"], 0, " M foo.py\n", ""),
            ],
        ):
            assert sources._describe_local_git_source(fake_repo) == "Local (main @ abc1234, dirty)"
        with patch("tools._ha_deploy.sources.subprocess.run", side_effect=FileNotFoundError):
            assert sources._describe_local_git_source(fake_repo) == "Local working tree"

        # Missing npm during bundle check raises a helpful DeployConfigError.
        with (
            patch("tools._ha_deploy.sources.subprocess.run", side_effect=FileNotFoundError),
            pytest.raises(models.DeployConfigError, match="not found on PATH"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=fake_repo)

        # Out-of-date frontend bundle check raises DeployConfigError with rebuild instructions.
        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                return_value=subprocess.CompletedProcess(["npm"], 1, "", "bundle differs"),
            ),
            pytest.raises(models.DeployConfigError, match="make frontend-build"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=fake_repo)

        # Missing npm or failed --build raises DeployRuntimeError.
        with (
            patch("tools._ha_deploy.sources.subprocess.run", side_effect=FileNotFoundError),
            pytest.raises(models.DeployRuntimeError, match="not found on PATH"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=fake_repo, run_build=True)

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                return_value=subprocess.CompletedProcess(["npm"], 1),
            ),
            pytest.raises(models.DeployRuntimeError, match="Frontend build failed"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=fake_repo, run_build=True)


class TestHaApiRestartLogsAndCli:
    """Tests for HaApiClient, restart waiting, log filtering, and CLI main() flows."""

    def test_filter_domain_log_lines_handles_loader_notice_info_critical_and_tracebacks(
        self,
    ) -> None:
        log = "\n".join(
            [
                "s6-rc: preamble line before any HA timestamp mentioning meltem_ventilation",
                "2026-12-24 23:00:00.500 DEBUG (MainThread) [custom_components.meltem_ventilation] "
                "Debug poll details",
                "2026-12-24 23:00:01.100 WARNING (SyncWorker_0) [homeassistant.loader] "
                "We found a custom integration meltem_ventilation which has not been tested by Home Assistant.",
                "2026-12-24 23:00:02.000 INFO (MainThread) [custom_components.meltem_ventilation] "
                "Poll complete value_errors=0 read_error=None",
                "2026-12-24 23:00:03.000 WARNING (MainThread) [custom_components.meltem_ventilation.coordinator] "
                "Gateway read timed out",
                "2026-12-24 23:00:04.000 ERROR (MainThread) [homeassistant.core] "
                "Error doing job: Task exception was never retrieved",
                "Traceback (most recent call last):",
                '  File "/config/custom_components/meltem_ventilation/coordinator.py", line 42, in _poll',
                "RuntimeError: boom",
                "2026-12-24 23:00:05.000 CRITICAL (MainThread) [custom_components.meltem_ventilation] "
                "Unrecoverable state",
            ]
        )
        lines = ha_api.filter_domain_log_lines(log, "meltem_ventilation")
        assert len(lines) == 3
        assert "Gateway read timed out" in lines[0]
        assert "Error doing job" in lines[1]
        assert "coordinator.py" in lines[1]
        assert "Unrecoverable state" in lines[2]

        # Journal / `ha core logs` lines with ANSI escapes and timezone offsets are also parsed.
        journal_log = "\n".join(
            [
                "\x1b[33m2026-12-25 03:12:06.671+01:00 WARNING (SyncWorker_0) [homeassistant.loader] "
                "We found a custom integration meltem_ventilation which has not been tested by Home Assistant.\x1b[0m",
                "\x1b[33m2026-12-25 03:13:06.925+01:00 WARNING (MainThread) [custom_components.meltem_ventilation] "
                "Unable to connect to the Meltem gateway\x1b[0m",
                "2026-12-25T03:13:10.000Z ERROR (MainThread) [custom_components.meltem_ventilation] Fatal read error",
            ]
        )
        journal_lines = ha_api.filter_domain_log_lines(journal_log, "meltem_ventilation")
        assert len(journal_lines) == 2
        assert "Unable to connect" in journal_lines[0]
        assert "\x1b[" not in journal_lines[0]
        assert "Fatal read error" in journal_lines[1]

    def test_get_domain_error_lines_returns_none_on_404_and_410_but_raises_on_500(self) -> None:
        cfg = models.HaApiConfig(origin="https://ha.local:8123", token="tok_123")
        api = ha_api.HaApiClient(cfg)
        api._opener = MagicMock()

        api._opener.open.return_value = _FakeHttpResponse(
            200,
            "2026-12-25 03:13:06.925+01:00 WARNING (MainThread) [custom_components.meltem_ventilation] Warn\n",
        )
        assert api.get_domain_error_lines("meltem_ventilation") == [
            "2026-12-25 03:13:06.925+01:00 WARNING (MainThread) [custom_components.meltem_ventilation] Warn"
        ]

        api._opener.open.side_effect = _http_error(
            "https://ha.local:8123/api/error_log", 404, "Not Found"
        )
        assert api.get_domain_error_lines("meltem_ventilation") is None

        api._opener.open.side_effect = _http_error(
            "https://ha.local:8123/api/error_log", 410, "Gone"
        )
        assert api.get_domain_error_lines("meltem_ventilation") is None

        api._opener.open.side_effect = _http_error(
            "https://ha.local:8123/api/error_log", 500, "Server Error", b"internal boom"
        )
        with pytest.raises(models.DeployRuntimeError, match="HTTP 500.*internal boom"):
            api.get_domain_error_lines("meltem_ventilation")

    def test_ha_api_client_restart_states_tls_truncation_and_error_handling(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        captured_contexts: list[ssl.SSLContext] = []
        orig_build_opener = ha_api._build_ha_opener

        def _capture_opener(context: ssl.SSLContext) -> urllib.request.OpenerDirector:
            captured_contexts.append(context)
            return orig_build_opener(context)

        with patch("tools._ha_deploy.ha_api._build_ha_opener", side_effect=_capture_opener):
            ha_api.HaApiClient(
                models.HaApiConfig(
                    origin="https://ha.local:8123", token="tok_123", verify_tls=False
                )
            )
        assert len(captured_contexts) == 1
        assert captured_contexts[0].verify_mode == ssl.CERT_NONE
        assert captured_contexts[0].check_hostname is False

        cfg = models.HaApiConfig(origin="https://ha.local:8123", token="tok_123")
        api = ha_api.HaApiClient(cfg)
        handler_names = {type(h).__name__ for h in getattr(api._opener, "handlers", ())}
        assert "FileHandler" not in handler_names
        assert "FTPHandler" not in handler_names

        responses: list[tuple[int, str] | Exception] = [
            (200, json.dumps({"message": "API running."})),
            (200, json.dumps({"message": "unexpected"})),
            (
                200,
                json.dumps(
                    {
                        "version": "2026.12.3",
                        "location_name": "Home",
                        "state": "RUNNING",
                        "components": ["meltem_ventilation", "modbus"],
                    }
                ),
            ),
            (200, json.dumps({"result": "valid", "errors": None})),
            (200, json.dumps([])),  # trigger_restart -> HTTP 200 -> False
            http.client.RemoteDisconnected("Remote end closed connection without response"),
            _http_error("https://ha.local:8123/api/services/homeassistant/restart", 502, "Bad GW"),
            _http_error("https://ha.local:8123/api/services/homeassistant/restart", 401, "Unauth"),
            # wait_for_ha_restart: RUNNING -> STOPPING -> down -> STARTING -> RUNNING
            (200, json.dumps({"version": "2026.12.3", "state": "RUNNING", "components": []})),
            (200, json.dumps({"version": "2026.12.3", "state": "STOPPING", "components": []})),
            urllib.error.URLError("Connection refused"),
            (200, json.dumps({"version": "2026.12.3", "state": "STARTING", "components": []})),
            (
                200,
                json.dumps(
                    {
                        "version": "2026.12.3",
                        "location_name": "Home",
                        "state": "RUNNING",
                        "components": ["meltem_ventilation"],
                    }
                ),
            ),
            ssl.SSLError("WRONG_VERSION_NUMBER"),
            (200, "not-json"),
            (200, "[]"),
        ]

        def _fake_open(req: urllib.request.Request, timeout: float = 20.0) -> _FakeHttpResponse:
            del timeout
            assert req.headers["Authorization"] == "Bearer tok_123"
            nxt = responses.pop(0)
            if isinstance(nxt, Exception):
                raise nxt
            return _FakeHttpResponse(nxt[0], nxt[1])

        api._opener = MagicMock()
        api._opener.open.side_effect = _fake_open

        assert api.check_api_root() == "API running."
        with pytest.raises(models.DeployRuntimeError, match="unexpected payload"):
            api.check_api_root()

        info = api.get_instance_info()
        assert info.version == "2026.12.3"
        assert api.check_config() == (True, None)
        assert api.trigger_restart() is False
        assert api.trigger_restart() is True
        assert api.trigger_restart() is True
        with pytest.raises(models.DeployRuntimeError, match="HTTP 401"):
            api.trigger_restart()

        clock = _FakeClock()
        restarted = ha_api.wait_for_ha_restart(
            api,
            timeout_seconds=30.0,
            poll_interval=2.0,
            sleep_fn=clock.sleep,
            monotonic_fn=clock.monotonic,
        )
        assert restarted.state == "RUNNING"
        assert "meltem_ventilation" in restarted.components
        assert clock.sleeps == [0.5, 0.5, 2.0, 2.0, 2.0]

        with pytest.raises(models.DeployRuntimeError, match="HA_SCHEME=http"):
            api.check_api_root()
        with pytest.raises(models.DeployRuntimeError, match="non-JSON"):
            api.check_config()
        with pytest.raises(models.DeployRuntimeError, match="non-object"):
            api.check_config()
        assert not responses

        # Oversized API responses are capped cleanly at _MAX_HA_RESPONSE_BYTES.
        monkeypatch.setattr(ha_api, "_MAX_HA_RESPONSE_BYTES", 16)
        api._opener.open.side_effect = None
        api._opener.open.return_value = _FakeHttpResponse(200, "x" * 64)
        status, body = api._request("GET", "/api/error_log")
        assert status == 200
        assert len(body) == 16

        # Unreadable HTTPError body falls back to empty detail cleanly.
        broken_fp = MagicMock()
        broken_fp.read.side_effect = OSError("broken pipe")
        broken_err = urllib.error.HTTPError(
            "https://ha.local:8123/api/", 500, "Err", http.client.HTTPMessage(), broken_fp
        )
        assert ha_api._safe_read_http_error(broken_err) == ""

    def test_wait_for_ha_restart_never_leaves_running_raises(self) -> None:
        api = MagicMock(spec=ha_api.HaApiClient)
        api.get_instance_info.return_value = models.HaInstanceInfo(
            version="2026.12.3", location_name="Home", state="RUNNING", components=frozenset()
        )
        clock = _FakeClock()
        with pytest.raises(models.DeployRuntimeError, match="never left RUNNING"):
            ha_api.wait_for_ha_restart(
                api,
                timeout_seconds=3.0,
                poll_interval=1.0,
                sleep_fn=clock.sleep,
                monotonic_fn=clock.monotonic,
            )

        # If shutdown already occurred but HA stays unreachable, report come-back-online timeout.
        api.get_instance_info.side_effect = models.DeployRuntimeError("Connection refused")
        clock2 = _FakeClock()
        with pytest.raises(models.DeployRuntimeError, match="come back online"):
            ha_api.wait_for_ha_restart(
                api,
                timeout_seconds=3.0,
                poll_interval=1.0,
                saw_down=True,
                sleep_fn=clock2.sleep,
                monotonic_fn=clock2.monotonic,
            )

    def test_no_redirect_handler_blocks_token_leak(self) -> None:
        handler = ha_api.NoRedirectHandler()
        req = urllib.request.Request("https://ha.local:8123/api/")
        with pytest.raises(models.DeployRuntimeError, match="unexpected redirect"):
            handler.redirect_request(req, None, 302, "Found", {}, "https://evil.invalid/")

    def test_perform_restart_and_verify_api_paths(self, capsys: pytest.CaptureFixture[str]) -> None:
        transport = MagicMock()
        api = MagicMock(spec=ha_api.HaApiClient)

        # Invalid config aborts restart before triggering HA restart.
        api.check_config.return_value = (False, "Invalid YAML")
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
            )
            == 1
        )
        assert "Invalid YAML" in capsys.readouterr().err
        api.trigger_restart.assert_not_called()

        api.check_config.return_value = (True, None)
        api.trigger_restart.return_value = False
        api.get_domain_error_lines.return_value = ["WARNING meltem_ventilation sample"]
        with patch(
            "tools._ha_deploy.cli.wait_for_ha_restart",
            return_value=models.HaInstanceInfo(
                "2026.12.3", "Home", "RUNNING", frozenset({"meltem_ventilation"})
            ),
        ):
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )
            out = capsys.readouterr().out
            assert (
                "Found 1 warning/error log line(s) for meltem_ventilation (via /api/error_log)"
                in out
            )
            assert "WARNING meltem_ventilation sample" in out

            # When /api/error_log returns 404 (None), fall back to `ha core logs` via transport.
            api.get_domain_error_lines.return_value = None
            transport.run_ha_cli.return_value = (
                0,
                "\x1b[33m2026-12-25 03:13:06.925+01:00 WARNING (MainThread) "
                "[custom_components.meltem_ventilation] Gateway busy\x1b[0m\n",
                "",
            )
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )
            transport.run_ha_cli.assert_called_with(
                ["core", "logs"], timeout=models.SSH_TIMEOUT_SECONDS
            )
            out = capsys.readouterr().out
            assert "(via ha core logs)" in out
            assert "Gateway busy" in out

            # Clean `ha core logs` fallback reports clean status.
            transport.run_ha_cli.return_value = (0, "", "")
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )
            out = capsys.readouterr().out
            assert "Error log check clean" in out
            assert "(via ha core logs)" in out

            # When both /api/error_log and `ha core logs` are unavailable or raise, skip cleanly.
            transport.run_ha_cli.return_value = None
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )
            assert "Post-restart log check skipped" in capsys.readouterr().out

            transport.run_ha_cli.side_effect = models.DeployRuntimeError("ssh failed")
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )
            assert "Post-restart log check skipped" in capsys.readouterr().out
            transport.run_ha_cli.side_effect = None

        # Unloaded existing integration warns; fresh install prints setup next-step guidance.
        api.get_domain_error_lines.return_value = []
        with patch(
            "tools._ha_deploy.cli.wait_for_ha_restart",
            return_value=models.HaInstanceInfo("2026.12.3", "Home", "RUNNING", frozenset()),
        ):
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )
            assert "not listed among loaded components" in capsys.readouterr().out

            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=False, timeout_seconds=60.0
                )
                == 0
            )
            assert "Next step: Add 'Meltem Modbus'" in capsys.readouterr().out

    def test_perform_restart_and_verify_ha_cli_fallback(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        transport = MagicMock()

        transport.run_ha_cli.return_value = (1, "", "bad config")
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=60.0
            )
            == 1
        )
        assert "bad config" in capsys.readouterr().err
        assert transport.run_ha_cli.call_count == 1

        transport.run_ha_cli.reset_mock()
        transport.run_ha_cli.side_effect = [(0, "ok", ""), (1, "", "restart failed")]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=60.0
            )
            == 1
        )
        assert "restart failed" in capsys.readouterr().err

        transport.run_ha_cli.reset_mock()
        transport.run_ha_cli.side_effect = [(0, "ok", ""), (0, "restarted", "")]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=200.0
            )
            == 0
        )
        assert [c.args[0] for c in transport.run_ha_cli.call_args_list] == [
            ["core", "check"],
            ["core", "restart"],
        ]
        assert transport.run_ha_cli.call_args.kwargs["timeout"] == 200.0
        assert "Triggered 'ha core restart'" in capsys.readouterr().out

        transport.run_ha_cli.side_effect = None
        transport.run_ha_cli.return_value = None
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=False, timeout_seconds=60.0
            )
            == 0
        )
        assert "Restart Home Assistant manually" in capsys.readouterr().out

    def test_confirm_apply_yes_tty_eof_and_abort(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", MagicMock(isatty=lambda: False))
        assert (
            cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=True)
            is True
        )
        with pytest.raises(models.DeployConfigError, match="interactive terminal"):
            cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=False)

        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", MagicMock(isatty=lambda: True))
        with patch("builtins.input", return_value="y"):
            assert (
                cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=True, yes=False)
                is True
            )
        with patch("builtins.input", side_effect=EOFError):
            assert (
                cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=False)
                is False
            )

    @pytest.mark.parametrize(
        ("argv", "match"),
        [
            (["--yes"], "--yes requires --apply"),
            (["--restart"], "--restart requires --apply"),
            (["--force"], "--force requires --apply"),
            (["--offline", "--apply"], "--offline cannot be combined"),
            (["--release-source", "git"], "--release-source requires --release"),
            (["--release", "--rollback", "foo.tar.gz"], "cannot be used together"),
            (["--build", "--release"], "--build only applies"),
            (["--build", "--skip-build-check"], "cannot be combined"),
            (["--timeout", "0"], "finite positive"),
            (["--timeout", "nan"], "finite positive"),
            (["--timeout", "inf"], "finite positive"),
        ],
    )
    def test_main_rejects_invalid_flag_combinations(
        self, argv: list[str], match: str, capsys: pytest.CaptureFixture[str]
    ) -> None:
        assert deploy_ha.main(argv) == 2
        err = capsys.readouterr().err
        assert "CONFIG ERROR:" in err
        assert match in err

    def test_main_isolated_spec_dry_run_downgrade_apply_force_decline_and_interrupt(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        extra = {f"extra_{idx:02d}.py": f"v = {idx}\n" for idx in range(12)}
        spec = _make_isolated_spec(tmp_path, version="6.0.2", extra_files=extra)
        ha_config = tmp_path / "ha_cfg"
        ha_config.mkdir()

        assert cli.main(spec, ["--offline"]) == 0
        assert "Offline dry run OK:" in capsys.readouterr().out

        # Seed a newer version on target to test DOWNGRADE warning and >10 file diff truncation.
        _make_integration_tree(
            ha_config / "custom_components" / "meltem_ventilation", version="6.1.0"
        )
        assert (
            cli.main(
                spec,
                ["--transport", "local", "--config-dir", str(ha_config), "--no-api"],
            )
            == 0
        )
        dry_out = capsys.readouterr().out
        assert "Action      : DOWNGRADE" in dry_out
        assert "WARNING: Downgrading" in dry_out
        assert "... and 3 more" in dry_out

        # Declining confirmation aborts cleanly with exit code 1.
        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", MagicMock(isatty=lambda: True))
        with patch("builtins.input", return_value="n"):
            assert (
                cli.main(
                    spec,
                    ["--transport", "local", "--config-dir", str(ha_config), "--no-api", "--apply"],
                )
                == 1
            )
        assert "Aborted." in capsys.readouterr().out

        # Apply updates target and creates a pre-deploy backup inside spec.backup_dir.
        assert (
            cli.main(
                spec,
                [
                    "--transport",
                    "local",
                    "--config-dir",
                    str(ha_config),
                    "--no-api",
                    "--apply",
                    "--yes",
                ],
            )
            == 0
        )
        backups = list(spec.backup_dir.glob("meltem_ventilation-v6.1.0-*.tar.gz"))
        assert len(backups) == 1
        capsys.readouterr()

        # Re-running --apply without --force reports UP-TO-DATE and skips redeploy.
        assert (
            cli.main(
                spec,
                [
                    "--transport",
                    "local",
                    "--config-dir",
                    str(ha_config),
                    "--no-api",
                    "--apply",
                    "--yes",
                ],
            )
            == 0
        )
        assert "Target is already up to date" in capsys.readouterr().out

        # Re-running with --force --no-backup uses REDEPLOY label and skips creating a second backup.
        assert (
            cli.main(
                spec,
                [
                    "--transport",
                    "local",
                    "--config-dir",
                    str(ha_config),
                    "--no-api",
                    "--apply",
                    "--force",
                    "--no-backup",
                    "--yes",
                ],
            )
            == 0
        )
        assert "REDEPLOY" in capsys.readouterr().out
        assert len(list(spec.backup_dir.glob("*.tar.gz"))) == 1

        # --rollback restores v6.1.0 from the saved backup archive end-to-end.
        assert (
            cli.main(
                spec,
                [
                    "--transport",
                    "local",
                    "--config-dir",
                    str(ha_config),
                    "--no-api",
                    "--rollback",
                    str(backups[0]),
                    "--no-backup",
                    "--apply",
                    "--yes",
                ],
            )
            == 0
        )
        assert (
            transports.LocalTransport(str(ha_config)).inspect_remote("meltem_ventilation").version
            == "6.1.0"
        )
        capsys.readouterr()

        # --build without configured frontend_build_cmd raises clean exit code 2.
        assert cli.main(spec, ["--offline", "--build"]) == 2
        assert "CONFIG ERROR:" in capsys.readouterr().err

        # DeployRuntimeError returns exit code 1 with ERROR: on stderr.
        with patch(
            "tools._ha_deploy.cli._prepare_source_payload",
            side_effect=models.DeployRuntimeError("transport boom"),
        ):
            assert cli.main(spec, ["--offline"]) == 1
        assert "ERROR: transport boom" in capsys.readouterr().err

        # KeyboardInterrupt returns exit code 130 cleanly.
        with patch("tools._ha_deploy.cli._prepare_source_payload", side_effect=KeyboardInterrupt):
            assert cli.main(spec, ["--offline"]) == 130

    def test_main_api_preflight_min_ha_warning_restart_and_release_dispatch(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        spec = _make_isolated_spec(tmp_path, version="6.0.2", min_ha_version="2026.12.3")
        ha_config = tmp_path / "ha_cfg"
        ha_config.mkdir()
        env_file = tmp_path / "custom.env"
        env_file.write_text(
            f"DEPLOY_TRANSPORT=local\n"
            f"HA_CONFIG_DIR={ha_config}\n"
            f"HA_URL=https://ha.local:8123\n"
            f"HA_TOKEN=tok_abc\n"
            f"HA_VERIFY_TLS=false\n",
            encoding="utf-8",
        )

        fake_api = MagicMock(spec=ha_api.HaApiClient)
        fake_api.check_api_root.return_value = "API running."
        fake_api.get_instance_info.return_value = models.HaInstanceInfo(
            version="2026.4.0",
            location_name="Lab",
            state="RUNNING",
            components=frozenset(),
        )
        with (
            patch("tools._ha_deploy.cli.HaApiClient", return_value=fake_api),
            patch(
                "tools._ha_deploy.cli.perform_restart_and_verify", return_value=0
            ) as mock_restart,
        ):
            rc = cli.main(
                spec,
                ["--env-file", str(env_file), "--apply", "--yes", "--restart"],
            )
        assert rc == 0
        out = capsys.readouterr().out
        assert "WARNING: HA_VERIFY_TLS=false" in out
        assert "HA Instance : Lab v2026.4.0 (RUNNING, integration not loaded)" in out
        assert "older than minimum supported v2026.12.3" in out
        fake_api.check_api_root.assert_called_once()
        mock_restart.assert_called_once()

        # --release dispatches to GitHub by default and Git when --release-source git is passed.
        dummy_payload = sources.prepare_local_payload(spec, skip_build_check=True)
        with patch(
            "tools._ha_deploy.cli.prepare_github_release_payload", return_value=dummy_payload
        ) as mock_gh:
            assert cli.main(spec, ["--offline", "--release", "v6.0.2"]) == 0
            mock_gh.assert_called_once()
        with patch(
            "tools._ha_deploy.cli.prepare_git_release_payload", return_value=dummy_payload
        ) as mock_git:
            assert cli.main(spec, ["--offline", "--release", "--release-source", "git"]) == 0
            mock_git.assert_called_once()

    def test_direct_script_invocation_help(self) -> None:
        script_path = models.REPO_ROOT / "tools" / "deploy_ha.py"
        proc = subprocess.run(
            [sys.executable, str(script_path), "--help"],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
        assert proc.returncode == 0
        assert "Meltem Modbus" in proc.stdout
