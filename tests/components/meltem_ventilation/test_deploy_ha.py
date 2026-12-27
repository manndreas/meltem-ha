"""Offline unit tests for tools/deploy_ha.py and tools/_ha_deploy/."""

from __future__ import annotations

import hashlib
import http.client
import io
import json
import os
import pprint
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
from dataclasses import FrozenInstanceError, dataclass, fields
from pathlib import Path
from typing import Any, Literal, cast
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

    def test_parse_env_text_handles_inline_comments_tabs_and_literal_hashes(self) -> None:
        raw = (
            "HA_CA_BUNDLE= # optional\n"
            "TAB_COMMENT=\t# optional\n"
            "SPACED_EMPTY = # optional\n"
            "LITERAL_HASH=#keep-this\n"
            "MID_HASH=foo#bar # trailing comment\n"
            "export\tTAB_EXPORT=ok\n"
            "export_var=keep_prefix\n"
            'SPACED_QUOTED = "value" # comment\n'
            'EMPTY_QUOTES="" # comment\n'
            'ESCAPED_TAIL="abc\\\\"\n'
            "SINGLE_BACKSLASH='abc\\'\n"
        )
        assert config.parse_env_text(raw) == {
            "HA_CA_BUNDLE": "",
            "TAB_COMMENT": "",
            "SPACED_EMPTY": "",
            "LITERAL_HASH": "#keep-this",
            "MID_HASH": "foo#bar",
            "TAB_EXPORT": "ok",
            "export_var": "keep_prefix",
            "SPACED_QUOTED": "value",
            "EMPTY_QUOTES": "",
            "ESCAPED_TAIL": "abc\\",
            "SINGLE_BACKSLASH": "abc\\",
        }

    @pytest.mark.parametrize(
        ("bad_env", "match"),
        [
            ("NO_EQUALS", "missing '='"),
            ("123BAD=val", "Invalid .env variable name"),
            ("export =bad", "Invalid .env variable name"),
            ('UNTERMINATED="abc', "Unterminated quote"),
            ('ESCAPED_UNTERM="abc\\"', "Unterminated quote"),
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

    def test_load_env_values_expands_tilde_and_wraps_io_errors(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        home_dir = tmp_path / "home"
        home_dir.mkdir()
        (home_dir / "deploy.env").write_text("SSH_HOST=tilde.local\n", encoding="utf-8")
        monkeypatch.setenv("HOME", str(home_dir))

        loaded = config.load_env_values(
            Path("~/deploy.env"), explicit_env_file=True, fallback_environ={}
        )
        assert loaded == {"SSH_HOST": "tilde.local"}

        bad_utf8 = tmp_path / "binary.env"
        bad_utf8.write_bytes(b"\xff\xfe\x00")
        with pytest.raises(models.DeployConfigError, match="Unable to read env file"):
            config.load_env_values(bad_utf8, explicit_env_file=True, fallback_environ={})

        with pytest.raises(models.DeployConfigError, match="NUL byte"):
            config.load_env_values(
                Path("/tmp/bad\x00.env"), explicit_env_file=True, fallback_environ={}
            )

        with (
            patch.object(Path, "expanduser", side_effect=RuntimeError("no home dir")),
            pytest.raises(models.DeployConfigError, match="Could not expand --env-file"),
        ):
            config.load_env_values(Path("~/.env"), explicit_env_file=True, fallback_environ={})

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
            ({"SSH_HOST": "ha.local", "HA_CONFIG_DIR": "/config\x00"}, "absolute POSIX"),
            ({"DEPLOY_TRANSPORT": "local", "HA_CONFIG_DIR": "/tmp/ha\x00"}, "NUL byte"),
            ({"SSH_HOST": "ha.local", "SSH_USER": "-oProxyCommand=id"}, "SSH_USER"),
            ({"SSH_HOST": "ha.local", "SSH_STRICT_HOST_KEY_CHECKING": "no"}, "not permitted"),
            ({"SSH_HOST": "ha.local", "SSH_PORT": "99999"}, "1 to 65535"),
            ({"SSH_HOST": "ha.local", "SSH_PORT": "abc"}, "1 to 65535"),
            ({"SSH_HOST": "ha.local", "SSH_PORT": "\uff18\uff11\uff12\uff13"}, "1 to 65535"),
            ({"SSH_HOST": "ha.local", "SSH_KEY_PATH": "/nonexistent/key"}, "SSH_KEY_PATH"),
            ({"SSH_HOST": "ha.local", "SSH_KEY_PATH": "/tmp/id\x00"}, "NUL byte"),
            ({"SSH_HOST": "ha.local", "SSH_PASSWORD": "pw\x00bad"}, "SSH_PASSWORD"),
            ({"SSH_HOST": "ha.local", "HA_TOKEN": "bad token!"}, "HA_TOKEN"),
            (
                {"SSH_HOST": "ha.local", "HA_URL": "ftp://ha.local", "HA_TOKEN": "tok"},
                "plain http:// or https://",
            ),
            (
                {"SSH_HOST": "ha.local", "HA_URL": "https://[fd00::1", "HA_TOKEN": "tok"},
                "plain http:// or https://",
            ),
            (
                {"SSH_HOST": "ha.local", "HA_URL": "https://[ha.local]:8123", "HA_TOKEN": "tok"},
                "plain http:// or https://",
            ),
            (
                {"SSH_HOST": "ha.local", "HA_URL": "https://ha.lo\ncal:8123", "HA_TOKEN": "tok"},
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
                {"SSH_HOST": "ha.local", "HA_URL": "http://ha.local:", "HA_TOKEN": "tok"},
                "Invalid port",
            ),
            (
                {"SSH_HOST": "ha.local", "HA_URL": "http://[fd00::1]:", "HA_TOKEN": "tok"},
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
            (
                {"SSH_HOST": "ha.local", "HA_URL": "http://ha.local?", "HA_TOKEN": "tok"},
                "query, or hash",
            ),
            (
                {"SSH_HOST": "ha.local", "HA_URL": "http://ha.local#", "HA_TOKEN": "tok"},
                "query, or hash",
            ),
            (
                {"SSH_HOST": "ha.local", "HA_URL": "http://ha.local..:8123", "HA_TOKEN": "tok"},
                "valid hostname",
            ),
            ({"SSH_HOST": "192.168.1.50:2222"}, "without port"),
            ({"SSH_HOST": ":::"}, "without port"),
            ({"SSH_HOST": "fe80::1%eth 0"}, "without port"),
            ({"SSH_HOST": "fe80::1%a@b"}, "without port"),
            ({"SSH_HOST": "fe80::1%-bad"}, "without port"),
            ({"SSH_HOST": "[fd00::1"}, "valid hostname"),
            ({"SSH_HOST": "[ha.local]"}, "valid hostname"),
            ({"SSH_HOST": "999.999.999.999"}, "valid hostname"),
            ({"SSH_HOST": "-bad.local"}, "valid hostname"),
            ({"SSH_HOST": "ha.local.."}, "valid hostname"),
            ({"SSH_HOST": ".ha.local"}, "valid hostname"),
            ({"SSH_HOST": "ha..local"}, "valid hostname"),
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
            (
                {
                    "SSH_HOST": "ha.local",
                    "HA_HOST": "ha.local",
                    "HA_TOKEN": "tok",
                    "HA_CA_BUNDLE": "/tmp/ca\x00.pem",
                },
                "NUL byte",
            ),
        ],
    )
    def test_build_deploy_config_rejects_invalid_values(
        self, env: dict[str, str], match: str
    ) -> None:
        with pytest.raises(models.DeployConfigError, match=match):
            config.build_deploy_config(env)

    def test_build_deploy_config_fqdn_ipv6_scope_defaults_and_file_oserror(self) -> None:
        cfg = config.build_deploy_config(
            {
                "SSH_HOST": "[fe80::1%en0]",
                "SSH_PORT": "   ",
                "SSH_STRICT_HOST_KEY_CHECKING": "   ",
                "HA_HOST": "ha.local.",
                "HA_PORT": "  ",
                "HA_SCHEME": "  ",
                "HA_VERIFY_TLS": "  ",
                "HA_TOKEN": "tok_ok",
            }
        )
        assert cfg.ssh is not None
        assert cfg.ssh.host == "fe80::1%en0"
        assert cfg.ssh.port == 22
        assert cfg.ssh.strict_host_key_checking == "yes"
        assert cfg.ha_api is not None
        assert cfg.ha_api.origin == "https://ha.local.:8123"
        assert cfg.ha_api.verify_tls is True

        upper_url_cfg = config.build_deploy_config(
            {
                "SSH_HOST": "ha.local.",
                "HA_URL": "HTTPS://HA.LOCAL.:8123/",
                "HA_TOKEN": "tok_ok",
            }
        )
        assert upper_url_cfg.ha_api is not None
        assert upper_url_cfg.ha_api.origin == "https://ha.local.:8123"

        # Explicit empty --config-dir overrides HA_CONFIG_DIR from .env.
        with pytest.raises(models.DeployConfigError, match="Local transport requires"):
            config.build_deploy_config(
                {"DEPLOY_TRANSPORT": "local", "HA_CONFIG_DIR": "/mnt/ha"},
                config_dir_override="",
            )

        with (
            patch.object(Path, "is_file", side_effect=OSError("permission denied")),
            pytest.raises(models.DeployConfigError, match="SSH_KEY_PATH does not exist"),
        ):
            config.build_deploy_config({"SSH_HOST": "ha.local", "SSH_KEY_PATH": "/restricted/key"})

    def test_config_errors_do_not_leak_secrets(self) -> None:
        cases: list[tuple[Callable[[], object], str]] = [
            (
                lambda: config.parse_env_text('SSH_PASSWORD="secret_env_pw'),
                "secret_env_pw",
            ),
            (
                lambda: config.build_deploy_config(
                    {"SSH_HOST": "ha.local", "HA_TOKEN": "bad secret_token_123!"}
                ),
                "secret_token_123",
            ),
            (
                lambda: config.build_deploy_config(
                    {
                        "SSH_HOST": "ha.local",
                        "HA_URL": "https://user:secret_url_pw@ha.local:badport",
                        "HA_TOKEN": "tok",
                    }
                ),
                "secret_url_pw",
            ),
            (
                lambda: config.build_deploy_config(
                    {
                        "SSH_HOST": "ha.local",
                        "HA_URL": "https://ha.local:secret_port_pw",
                        "HA_TOKEN": "tok",
                    }
                ),
                "secret_port_pw",
            ),
            (
                lambda: config.build_deploy_config(
                    {"SSH_HOST": "ha.local", "SSH_PASSWORD": "secret_ssh_pw\x00"}
                ),
                "secret_ssh_pw",
            ),
        ]
        for action, secret in cases:
            with pytest.raises(models.DeployConfigError) as exc_info:
                action()
            assert secret not in str(exc_info.value)

    @pytest.mark.parametrize(
        "bad_version",
        ["6.1.0-.", "6.1.0-rc.", "6.1.0..1", "6.1.0+build.", "\uff16.\uff10.\uff12"],
    )
    def test_parse_semver_rejects_malformed_segments_and_unicode_digits(
        self, bad_version: str
    ) -> None:
        with pytest.raises(models.DeployConfigError, match="Unrecognized version"):
            config.parse_semver(bad_version)
        assert config.compare_versions(" custom-a ", "custom-a") == 0

    @pytest.mark.parametrize(
        ("kwargs", "match"),
        [
            ({"domain": "bad-domain"}, "Invalid integration domain"),
            ({"display_name": ""}, "Invalid display_name"),
            ({"display_name": "   "}, "Invalid display_name"),
            ({"github_repo": "not-a-slug"}, "Invalid github_repo"),
            ({"github_repo": "../evil"}, "Invalid github_repo"),
            ({"github_repo": "owner/.."}, "Invalid github_repo"),
            ({"github_repo": "./repo"}, "Invalid github_repo"),
            ({"github_repo": "owner/."}, "Invalid github_repo"),
            ({"release_asset_prefix": "bad/prefix"}, "Invalid release_asset_prefix"),
            ({"release_asset_prefix": "."}, "Invalid release_asset_prefix"),
            ({"release_asset_prefix": ".."}, "Invalid release_asset_prefix"),
            ({"release_asset_prefix": ".hidden"}, "Invalid release_asset_prefix"),
            ({"release_asset_prefix": "-flag"}, "Invalid release_asset_prefix"),
            ({"source_relpath": ""}, "Invalid source_relpath"),
            ({"source_relpath": "   "}, "Invalid source_relpath"),
            ({"source_relpath": "."}, "Invalid source_relpath"),
            ({"source_relpath": "./."}, "Invalid source_relpath"),
            ({"source_relpath": "/abs/path"}, "Invalid source_relpath"),
            ({"source_relpath": r"\abs\path"}, "Invalid source_relpath"),
            ({"source_relpath": "../escape"}, "Invalid source_relpath"),
            ({"source_relpath": r"..\escape"}, "Invalid source_relpath"),
            ({"source_relpath": "C:/abs/path"}, "Invalid source_relpath"),
            ({"source_relpath": "custom_components/\x00evil"}, "Invalid source_relpath"),
            ({"bundle_check_cmd": ("",)}, "Invalid bundle_check_cmd"),
            ({"frontend_build_cmd": ("   ",)}, "Invalid frontend_build_cmd"),
        ],
    )
    def test_deploy_spec_rejects_invalid_fields(self, kwargs: dict[str, Any], match: str) -> None:
        base: dict[str, Any] = {
            "domain": "meltem_ventilation",
            "display_name": "Meltem Modbus",
            "github_repo": "manndreas/meltem-ha",
            "release_asset_prefix": "meltem-ha",
            "source_relpath": "custom_components/meltem_ventilation",
        }
        base.update(kwargs)
        with pytest.raises(models.DeployConfigError, match=match):
            models.DeploySpec(**base)

    def test_deploy_spec_allows_dot_prefixed_github_repo(self) -> None:
        spec = models.DeploySpec(
            domain="meltem_ventilation",
            display_name="Meltem Modbus",
            github_repo="manndreas/.github",
            release_asset_prefix="meltem-ha",
            source_relpath="custom_components/meltem_ventilation",
        )
        assert spec.github_repo == "manndreas/.github"

    def test_config_models_redact_secrets_in_repr_str_and_pformat(self) -> None:
        ha_token = "eyJ0eXAiOiJKV1Qi.secret_ha_bearer_token"
        ssh_pw = "super-secret-ssh-password!"
        api_cfg = models.HaApiConfig(origin="https://ha.local:8123", token=ha_token)
        ssh_cfg = models.SshConfig(
            host="ha.local",
            port=22,
            user="root",
            config_dir="/config",
            password=ssh_pw,
        )
        ssh_no_pw = models.SshConfig(host="ha.local", port=22, user="root", config_dir="/config")
        deploy_cfg = models.DeployConfig(
            transport="ssh", config_dir="/config", ssh=ssh_cfg, ha_api=api_cfg
        )

        # Field metadata marks secrets repr=False for generic dataclass introspection tools.
        assert next(f for f in fields(models.HaApiConfig) if f.name == "token").repr is False
        assert next(f for f in fields(models.SshConfig) if f.name == "password").repr is False

        for rendered in (
            repr(api_cfg),
            str(api_cfg),
            pprint.pformat(api_cfg),
            repr(deploy_cfg),
            str(deploy_cfg),
            pprint.pformat(deploy_cfg),
        ):
            assert ha_token not in rendered
            assert "token='***'" in rendered

        for rendered in (
            repr(ssh_cfg),
            str(ssh_cfg),
            pprint.pformat(ssh_cfg),
            repr(deploy_cfg),
            str(deploy_cfg),
            pprint.pformat(deploy_cfg),
        ):
            assert ssh_pw not in rendered
            assert "password='***'" in rendered

        assert "password=None" in repr(ssh_no_pw)

    @pytest.mark.parametrize(
        ("kwargs", "match", "forbidden_secret"),
        [
            ({"origin": ""}, "Invalid origin", None),
            ({"origin": "ftp://ha.local"}, "Invalid origin", None),
            ({"origin": "HTTPS://ha.local"}, "Invalid origin", None),
            ({"origin": "https://ha.local:8123/"}, "Invalid origin", None),
            ({"origin": "https://ha.local:8123/api"}, "Invalid origin", None),
            (
                {"origin": "https://user:origin_secret@ha.local:8123"},
                "Invalid origin",
                "origin_secret",
            ),
            ({"origin": "https://ha.local:8123?x=1"}, "Invalid origin", None),
            ({"origin": "https://ha.local:8123#frag"}, "Invalid origin", None),
            ({"origin": "https://ha.local:8123\r\n"}, "Invalid origin", None),
            ({"origin": "https://ha.local:"}, "Invalid origin", None),
            ({"origin": "https://ha.local:0"}, "Invalid origin", None),
            ({"origin": "https://ha.local:99999"}, "Invalid origin", None),
            ({"origin": "https://[fd00::1"}, "Invalid origin", None),
            ({"token": ""}, "Invalid token", None),
            ({"token": "tok with space"}, "Invalid token", "tok with space"),
            ({"token": "tok\r\nX-Injected: 1"}, "Invalid token", "X-Injected"),
            ({"ca_bundle": ""}, "Invalid ca_bundle", None),
            ({"ca_bundle": "   "}, "Invalid ca_bundle", None),
            ({"ca_bundle": "/tmp/ca\x00.pem"}, "Invalid ca_bundle", None),
        ],
    )
    def test_ha_api_config_rejects_invalid_fields_without_leaking_secrets(
        self, kwargs: dict[str, Any], match: str, forbidden_secret: str | None
    ) -> None:
        base: dict[str, Any] = {"origin": "https://ha.local:8123", "token": "tok_123"}
        base.update(kwargs)
        with pytest.raises(models.DeployConfigError, match=match) as exc_info:
            models.HaApiConfig(**base)
        if forbidden_secret is not None:
            assert forbidden_secret not in str(exc_info.value)

    @pytest.mark.parametrize(
        ("kwargs", "match"),
        [
            ({"host": ""}, "Invalid host"),
            ({"host": "-oProxyCommand=id"}, "Invalid host"),
            ({"host": "user@ha.local"}, "Invalid host"),
            ({"host": "[fd00::1]"}, "Invalid host"),
            ({"host": "192.168.1.50:2222"}, "Invalid host"),
            ({"host": ":::"}, "Invalid host"),
            ({"host": "ha.local\n"}, "Invalid host"),
            ({"port": 0}, "Invalid port"),
            ({"port": 65536}, "Invalid port"),
            ({"port": True}, "Invalid port"),
            ({"user": ""}, "Invalid user"),
            ({"user": "-flag"}, "Invalid user"),
            ({"user": "bad user"}, "Invalid user"),
            ({"config_dir": "relative/config"}, "Invalid config_dir"),
            ({"config_dir": "/config\x00"}, "Invalid config_dir"),
            ({"key_path": ""}, "Invalid key_path"),
            ({"key_path": "/tmp/id\x00"}, "Invalid key_path"),
            ({"strict_host_key_checking": "no"}, "Invalid strict_host_key_checking"),
        ],
    )
    def test_ssh_config_rejects_invalid_fields(self, kwargs: dict[str, Any], match: str) -> None:
        base: dict[str, Any] = {
            "host": "ha.local",
            "port": 22,
            "user": "root",
            "config_dir": "/config",
        }
        base.update(kwargs)
        with pytest.raises(models.DeployConfigError, match=match):
            models.SshConfig(**base)

    def test_deploy_config_state_models_invariants_and_frozen_slots(self, tmp_path: Path) -> None:
        ssh_cfg = models.SshConfig(host="ha.local", port=22, user="root", config_dir="/config")

        with pytest.raises(models.DeployConfigError, match="requires ssh settings"):
            models.DeployConfig(transport="ssh", config_dir="/config", ssh=None, ha_api=None)
        with pytest.raises(models.DeployConfigError, match="does not match ssh.config_dir"):
            models.DeployConfig(transport="ssh", config_dir="/other", ssh=ssh_cfg, ha_api=None)
        with pytest.raises(models.DeployConfigError, match="must not set ssh"):
            models.DeployConfig(transport="local", config_dir="/config", ssh=ssh_cfg, ha_api=None)
        with pytest.raises(models.DeployConfigError, match="Invalid config_dir"):
            models.DeployConfig(transport="local", config_dir="   ", ssh=None, ha_api=None)
        with pytest.raises(models.DeployConfigError, match="Invalid transport"):
            models.DeployConfig(
                transport=cast(models.TransportKind, "ftp"),
                config_dir="/config",
                ssh=None,
                ha_api=None,
            )

        with pytest.raises(ValueError, match="Invalid source_kind"):
            models.SourcePayload(
                source_kind=cast(models.SourceKind, "invalid"),
                source_label="lbl",
                version="1.0.0",
                domain="meltem_ventilation",
                root_dir=tmp_path,
                files={},
            )
        with pytest.raises(ValueError, match="Invalid source_label"):
            models.SourcePayload("local", "   ", "1.0.0", "meltem_ventilation", tmp_path, {})
        with pytest.raises(ValueError, match="Invalid version"):
            models.SourcePayload("local", "Local", "", "meltem_ventilation", tmp_path, {})
        with pytest.raises(ValueError, match="Invalid domain"):
            models.SourcePayload("local", "Local", "1.0.0", "bad-domain", tmp_path, {})

        with pytest.raises(ValueError, match="installed=False"):
            models.RemoteState(installed=False, version="1.0.0", files={})
        with pytest.raises(ValueError, match="installed=False"):
            models.RemoteState(installed=False, version=None, files={"a.py": "deadbeef"})

        spec = _make_isolated_spec(tmp_path)
        other_payload = models.SourcePayload(
            "local", "Local", "1.0.0", "other_domain", tmp_path, {}
        )
        remote_empty = models.RemoteState(installed=False, version=None, files={})
        diff_empty = models.FileDiff(added=(), modified=(), removed=())
        with pytest.raises(ValueError, match="does not match spec domain"):
            models.DeployPlan(
                spec=spec,
                target_desc="local:/config",
                payload=other_payload,
                remote=remote_empty,
                diff=diff_empty,
                action="INSTALL",
                ha_info=None,
                min_ha_version=None,
            )

        # Verify all model dataclasses are frozen and slotted (no instance __dict__).
        valid_payload = models.SourcePayload(
            "local", "Local", "6.0.2", "meltem_ventilation", tmp_path, {}
        )
        ha_info = models.HaInstanceInfo("2026.12.3", "Home", "RUNNING", frozenset())
        api_cfg = models.HaApiConfig(origin="https://ha.local:8123", token="tok_123")
        deploy_cfg = models.DeployConfig("ssh", "/config", ssh_cfg, api_cfg)
        plan = models.DeployPlan(
            spec, "local:/config", valid_payload, remote_empty, diff_empty, "INSTALL", ha_info, None
        )
        for instance, attr in (
            (spec, "domain"),
            (api_cfg, "origin"),
            (ssh_cfg, "host"),
            (deploy_cfg, "config_dir"),
            (valid_payload, "version"),
            (remote_empty, "installed"),
            (diff_empty, "added"),
            (ha_info, "state"),
            (plan, "action"),
        ):
            assert not hasattr(instance, "__dict__")
            with pytest.raises(FrozenInstanceError):
                setattr(instance, attr, "mutated")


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
        assert lenient["linked_dir"] == "symlink"
        assert not any(key.startswith("linked_dir/") for key in lenient)

        # Non-regular files (e.g. FIFOs) are rejected by default and skipped when lenient.
        if hasattr(os, "mkfifo"):
            fifo_src = _make_integration_tree(tmp_path / "fifo_src")
            os.mkfifo(fifo_src / "stray_pipe")
            with pytest.raises(models.DeployConfigError, match="non-regular file"):
                archives.collect_directory_hashes(fifo_src)
            lenient_fifo = archives.collect_directory_hashes(fifo_src, allow_symlinks=True)
            assert "stray_pipe" not in lenient_fifo
            assert lenient_fifo["manifest.json"] == (
                hashlib.sha256((fifo_src / "manifest.json").read_bytes()).hexdigest()
            )

    def test_read_manifest_and_min_ha_version_validation(self, tmp_path: Path) -> None:
        empty = tmp_path / "empty"
        empty.mkdir()
        with pytest.raises(models.DeployConfigError, match="Missing manifest.json"):
            archives.read_manifest(empty)

        # Symlinked manifest.json must be rejected before reading.
        target_json = tmp_path / "outside.json"
        target_json.write_text('{"domain": "meltem_ventilation"}', encoding="utf-8")
        (empty / "manifest.json").symlink_to(target_json)
        with pytest.raises(models.DeployConfigError, match="Symbolic link"):
            archives.read_manifest(empty)
        (empty / "manifest.json").unlink()

        (empty / "manifest.json").write_text("{bad", encoding="utf-8")
        with pytest.raises(models.DeployConfigError, match="Invalid JSON"):
            archives.read_manifest(empty)

        (empty / "manifest.json").write_text("[]", encoding="utf-8")
        with pytest.raises(models.DeployConfigError, match="Expected JSON object"):
            archives.read_manifest(empty)

        with (
            patch.object(Path, "read_text", side_effect=OSError("EACCES")),
            pytest.raises(models.DeployConfigError, match="Failed to read"),
        ):
            archives.read_manifest(empty)

        assert archives.read_min_ha_version(empty) is None
        (empty / "hacs.json").write_text("{broken", encoding="utf-8")
        assert archives.read_min_ha_version(empty) is None
        (empty / "hacs.json").write_bytes(b"\xff\xfe\xfd")
        assert archives.read_min_ha_version(empty) is None
        (empty / "hacs.json").write_text("[]", encoding="utf-8")
        assert archives.read_min_ha_version(empty) is None
        (empty / "hacs.json").write_text('{"homeassistant": "   "}', encoding="utf-8")
        assert archives.read_min_ha_version(empty) is None
        (empty / "hacs.json").write_text('{"homeassistant": 2026}', encoding="utf-8")
        assert archives.read_min_ha_version(empty) is None
        (empty / "hacs.json").write_text('{"homeassistant": "  2026.12.3  "}', encoding="utf-8")
        assert archives.read_min_ha_version(empty) == "2026.12.3"

    def test_build_clean_tar_gz_and_compute_diff_accept_immutable_mappings_and_are_deterministic(
        self, tmp_path: Path
    ) -> None:
        from types import MappingProxyType

        src = _make_integration_tree(tmp_path / "src", version="6.0.2")
        files = archives.collect_directory_hashes(src)
        frozen_local = MappingProxyType(files)
        frozen_remote = MappingProxyType(
            {
                "manifest.json": files["manifest.json"],
                "__init__.py": "different",
                "obsolete.py": "deadbeef",
            }
        )

        diff = archives.compute_diff(frozen_local, frozen_remote)
        assert diff.modified == ("__init__.py",)
        assert diff.removed == ("obsolete.py",)
        assert "frontend/bundle/meltem-ventilation-strategy.js" in diff.added

        # Deterministic gzip + tar output across differing wall-clock timestamps.
        with patch("gzip.time.time", return_value=1_700_000_000.0):
            tar_a = archives.build_clean_tar_gz(src, frozen_local)
        with patch("gzip.time.time", return_value=1_900_000_000.0):
            tar_b = archives.build_clean_tar_gz(src, frozen_local)
        assert tar_a == tar_b
        assert tar_a[4:8] == b"\x00\x00\x00\x00"

        with tarfile.open(fileobj=io.BytesIO(tar_a), mode="r:gz") as tar:
            members = tar.getmembers()
        assert all(m.mtime == 0 and m.uid == 0 and m.gid == 0 for m in members)
        assert all(m.uname == "" and m.gname == "" for m in members)
        assert all(m.mode == (0o755 if m.isdir() else 0o644) for m in members)

        # Reject invalid paths, duplicate normalized keys, symlinks, and missing files.
        for bad_rel in ("../escape.py", "/abs.py", r"sub\file.py", "C:/evil.py", "a\x00b", "."):
            with pytest.raises(models.DeployConfigError, match="Invalid relative source path"):
                archives.build_clean_tar_gz(src, {bad_rel: "0" * 64})
        with pytest.raises(models.DeployConfigError, match="Duplicate normalized"):
            archives.build_clean_tar_gz(src, {"manifest.json": "a", "./manifest.json": "b"})
        with pytest.raises(models.DeployConfigError, match="does not exist"):
            archives.build_clean_tar_gz(tmp_path / "missing_root", frozen_local)
        with pytest.raises(models.DeployConfigError, match="does not exist"):
            archives.build_clean_tar_gz(src, {"nonexistent.py": "0" * 64})
        with pytest.raises(models.DeployConfigError, match="non-regular file"):
            archives.build_clean_tar_gz(src, {"frontend": "0" * 64})

        sym_root = tmp_path / "sym_root"
        sym_root.symlink_to(src)
        with pytest.raises(models.DeployConfigError, match="Symbolic link"):
            archives.build_clean_tar_gz(sym_root, frozen_local)

        (src / "sym_file.py").symlink_to(src / "manifest.json")
        with pytest.raises(models.DeployConfigError, match="Symbolic link"):
            archives.build_clean_tar_gz(src, {"sym_file.py": "0" * 64})

        outside_dir = tmp_path / "outside"
        outside_dir.mkdir()
        (outside_dir / "x.py").write_text("x = 1\n", encoding="utf-8")
        (src / "sym_dir").symlink_to(outside_dir, target_is_directory=True)
        with pytest.raises(models.DeployConfigError, match="Symbolic link"):
            archives.build_clean_tar_gz(src, {"sym_dir/x.py": "0" * 64})

    def test_safe_extract_zip_blocks_traversal_abs_symlinks_special_modes_and_bombs(
        self, tmp_path: Path
    ) -> None:
        bad_zip = tmp_path / "traversal.zip"
        with zipfile.ZipFile(bad_zip, "w") as zf:
            zf.writestr("../escape.txt", "boom")
        with pytest.raises(models.DeployRuntimeError, match="traversal"):
            archives.safe_extract_zip(bad_zip, tmp_path / "out1")

        win_trav_zip = tmp_path / "win_traversal.zip"
        with zipfile.ZipFile(win_trav_zip, "w") as zf:
            zf.writestr(r"sub\..\..\escape.txt", "boom")
        with pytest.raises(models.DeployRuntimeError, match="traversal"):
            archives.safe_extract_zip(win_trav_zip, tmp_path / "out_win_trav")

        abs_zip = tmp_path / "abs.zip"
        with zipfile.ZipFile(abs_zip, "w") as zf:
            zf.writestr("/etc/passwd", "boom")
        with pytest.raises(models.DeployRuntimeError, match="absolute path"):
            archives.safe_extract_zip(abs_zip, tmp_path / "out_abs")

        for bad_name in (r"\etc\passwd", r"C:\Windows\evil.dll", "./C:/evil.txt"):
            drive_zip = tmp_path / "drive.zip"
            with zipfile.ZipFile(drive_zip, "w") as zf:
                zf.writestr(bad_name, "boom")
            with pytest.raises(models.DeployRuntimeError, match="absolute path"):
                archives.safe_extract_zip(drive_zip, tmp_path / "out_drive")

        with pytest.raises(models.DeployRuntimeError, match="NUL byte"):
            archives._resolve_safe_member_target(
                (tmp_path / "out_nul").resolve(), "evil\x00.txt", is_symlink=False
            )

        # Streaming size bomb (bypassing header pre-check) aborts and removes the partial file.
        lying_zip = tmp_path / "lying_bomb.zip"
        with zipfile.ZipFile(lying_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("big.txt", "a" * 2048)
        lying_out = tmp_path / "out_lying"
        with (
            patch.object(archives._ExtractionTracker, "check_size_budget", return_value=None),
            pytest.raises(
                models.DeployRuntimeError, match=r"maximum safe extracted size \(1024 bytes\)"
            ),
        ):
            archives.safe_extract_zip(lying_zip, lying_out, max_bytes=1024)
        assert not (lying_out / "big.txt").exists()

        # MiB-aligned limits format cleanly as MiB rather than raw bytes.
        mib_zip = tmp_path / "mib_bomb.zip"
        with zipfile.ZipFile(mib_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("big.bin", b"\x00" * (1024 * 1024 + 1))
        with pytest.raises(
            models.DeployRuntimeError, match=r"maximum safe extracted size \(1 MiB\)"
        ):
            archives.safe_extract_zip(mib_zip, tmp_path / "out_mib", max_bytes=1024 * 1024)

        dot_file_zip = tmp_path / "dot_file.zip"
        with zipfile.ZipFile(dot_file_zip, "w") as zf:
            zf.writestr(".", "boom")
        with pytest.raises(models.DeployRuntimeError, match="invalid path"):
            archives.safe_extract_zip(dot_file_zip, tmp_path / "out_dot_file")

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
        bomb_out = tmp_path / "out4"
        with pytest.raises(
            models.DeployRuntimeError, match=r"maximum safe extracted size \(1024 bytes\)"
        ):
            archives.safe_extract_zip(bomb_zip, bomb_out, max_bytes=1024)
        assert not (bomb_out / "big.txt").exists()

        # Pre-existing symlink in destination cannot be traversed out of destination.
        outside_dir = tmp_path / "outside_zip"
        outside_dir.mkdir()
        escaped_out = tmp_path / "escaped_zip_out"
        escaped_out.mkdir()
        (escaped_out / "sub").symlink_to(outside_dir, target_is_directory=True)
        escape_zip = tmp_path / "pre_sym.zip"
        with zipfile.ZipFile(escape_zip, "w") as zf:
            zf.writestr("sub/pwn.txt", "nope")
        with pytest.raises(models.DeployRuntimeError, match="escapes target directory"):
            archives.safe_extract_zip(escape_zip, escaped_out)
        assert not (outside_dir / "pwn.txt").exists()

        # Windows backslash dir/file entries extract safely; dot-dirs count toward max_files.
        dir_zip = tmp_path / "dirs.zip"
        with zipfile.ZipFile(dir_zip, "w") as zf:
            zf.writestr("sub\\", "")
            zf.writestr(r"sub\a.txt", "ok")
        out_dirs = tmp_path / "out_dirs"
        archives.safe_extract_zip(dir_zip, out_dirs, max_files=2)
        assert (out_dirs / "sub" / "a.txt").read_text(encoding="utf-8") == "ok"
        with pytest.raises(models.DeployRuntimeError, match="maximum safe entry count"):
            archives.safe_extract_zip(dir_zip, tmp_path / "out_dirs_fail", max_files=1)

        dot_flood_zip = tmp_path / "dot_flood.zip"
        with zipfile.ZipFile(dot_flood_zip, "w") as zf:
            for dot_name in ("./", "././", "./././"):
                zf.writestr(dot_name, "")
        with pytest.raises(models.DeployRuntimeError, match="maximum safe entry count"):
            archives.safe_extract_zip(dot_flood_zip, tmp_path / "out_dot_flood", max_files=2)

        with pytest.raises(ValueError, match="max_files"):
            archives.safe_extract_zip(dir_zip, tmp_path / "neg_files", max_files=-1)
        with pytest.raises(ValueError, match="max_bytes"):
            archives.safe_extract_zip(dir_zip, tmp_path / "neg_bytes", max_bytes=-1)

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

        win_trav = _build_tar_bytes([_TarEntry(r"..\escape.txt", b"boom")])
        with pytest.raises(models.DeployRuntimeError, match="traversal"):
            archives.safe_extract_tar(io.BytesIO(win_trav), tmp_path / "out_win_trav")

        abs_tar = _build_tar_bytes([_TarEntry("/etc/passwd", b"boom")])
        with pytest.raises(models.DeployRuntimeError, match="absolute path"):
            archives.safe_extract_tar(io.BytesIO(abs_tar), tmp_path / "out_abs")

        drive_tar = _build_tar_bytes([_TarEntry("./C:/evil.txt", b"boom")])
        with pytest.raises(models.DeployRuntimeError, match="absolute path"):
            archives.safe_extract_tar(io.BytesIO(drive_tar), tmp_path / "out_drive")

        # Crafted PAX tar header can carry an embedded NUL byte in member.name.
        nul_pax_buf = io.BytesIO()
        with tarfile.open(fileobj=nul_pax_buf, mode="w:gz", format=tarfile.PAX_FORMAT) as tar:
            nul_info = tarfile.TarInfo(name="placeholder.txt")
            nul_info.pax_headers = {"path": "evil\x00.txt"}
            nul_info.size = 4
            tar.addfile(nul_info, io.BytesIO(b"boom"))
        with pytest.raises(models.DeployRuntimeError, match="NUL byte"):
            archives.safe_extract_tar(io.BytesIO(nul_pax_buf.getvalue()), tmp_path / "out_nul")

        sym_tar = _build_tar_bytes(
            [_TarEntry("link", entry_type=tarfile.SYMTYPE, linkname="/etc/passwd")]
        )
        with pytest.raises(models.DeployRuntimeError, match="symlink"):
            archives.safe_extract_tar(io.BytesIO(sym_tar), tmp_path / "out2")

        hard_tar = _build_tar_bytes(
            [_TarEntry("hard", entry_type=tarfile.LNKTYPE, linkname="manifest.json")]
        )
        with pytest.raises(models.DeployRuntimeError, match="symlink"):
            archives.safe_extract_tar(io.BytesIO(hard_tar), tmp_path / "out_hard")

        for special_entry in (
            _TarEntry("pipe", entry_type=tarfile.FIFOTYPE),
            _TarEntry(".", entry_type=tarfile.FIFOTYPE),
            _TarEntry("null_dev", entry_type=tarfile.CHRTYPE),
            _TarEntry("blk_dev", entry_type=tarfile.BLKTYPE),
        ):
            special_tar = _build_tar_bytes([special_entry])
            with pytest.raises(models.DeployRuntimeError, match="special tar entry"):
                archives.safe_extract_tar(io.BytesIO(special_tar), tmp_path / "out_special")

        dot_reg_tar = _build_tar_bytes([_TarEntry(".", b"evil")])
        with pytest.raises(models.DeployRuntimeError, match="invalid path"):
            archives.safe_extract_tar(io.BytesIO(dot_reg_tar), tmp_path / "out_dot_reg")

        # Directory tar entry declaring non-zero payload size is rejected.
        bad_dir_buf = io.BytesIO()
        with tarfile.open(fileobj=bad_dir_buf, mode="w:gz") as tar:
            bad_dir = tarfile.TarInfo(name="sub")
            bad_dir.type = tarfile.DIRTYPE
            bad_dir.size = 5
            tar.addfile(bad_dir, io.BytesIO(b"12345"))
        with pytest.raises(models.DeployRuntimeError, match="non-zero size"):
            archives.safe_extract_tar(io.BytesIO(bad_dir_buf.getvalue()), tmp_path / "out_bad_dir")

        count_tar = _build_tar_bytes([_TarEntry(f"f{idx}.txt", b"x") for idx in range(3)])
        with pytest.raises(models.DeployRuntimeError, match="maximum safe entry count"):
            archives.safe_extract_tar(io.BytesIO(count_tar), tmp_path / "out3", max_files=2)

        dot_flood_tar = _build_tar_bytes(
            [_TarEntry(".", entry_type=tarfile.DIRTYPE) for _ in range(3)]
        )
        with pytest.raises(models.DeployRuntimeError, match="maximum safe entry count"):
            archives.safe_extract_tar(io.BytesIO(dot_flood_tar), tmp_path / "out_dots", max_files=2)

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

        # OSError during atomic replace or parent creation raises DeployRuntimeError and cleans up.
        fail_dest = tmp_path / "backups" / "fail.tar.gz"
        with (
            patch.object(Path, "replace", side_effect=OSError("EXDEV")),
            pytest.raises(models.DeployRuntimeError, match="Failed to write backup archive"),
        ):
            archives.write_atomic_archive(fail_dest, b"data")
        assert not list(fail_dest.parent.glob("*.part"))

        blocking_file = tmp_path / "not_a_dir"
        blocking_file.write_text("file", encoding="utf-8")
        with pytest.raises(models.DeployRuntimeError, match="Failed to write backup archive"):
            archives.write_atomic_archive(blocking_file / "child.tar.gz", b"data")

        # KeyboardInterrupt during write still removes the temporary .part file.
        with (
            patch.object(Path, "replace", side_effect=KeyboardInterrupt),
            pytest.raises(KeyboardInterrupt),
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

    def test_sanitize_tar_gz_backup_strips_specials_rejects_empty_after_strip_and_hardens_stream(
        self, tmp_path: Path
    ) -> None:
        # FIFOs and device nodes are stripped even when the archive has NO symlinks or hardlinks.
        specials_no_links = _build_tar_bytes(
            [
                _TarEntry(".", entry_type=tarfile.DIRTYPE),
                _TarEntry("./manifest.json", b'{"version":"6.0.2"}\n'),
                _TarEntry("./pipe", entry_type=tarfile.FIFOTYPE),
                _TarEntry("./char_dev", entry_type=tarfile.CHRTYPE),
                _TarEntry("./blk_dev", entry_type=tarfile.BLKTYPE),
            ]
        )
        cleaned = archives.sanitize_and_validate_tar_gz_backup(specials_no_links)
        with tarfile.open(fileobj=io.BytesIO(cleaned), mode="r:gz") as tar:
            members = tar.getmembers()
        assert [(m.name, m.type, m.mode, m.mtime) for m in members] == [
            ("manifest.json", tarfile.REGTYPE, 0o644, 0)
        ]

        # Stripping all entries (links-only, FIFO-only, or dot-only) must raise, not emit empty tar.
        for all_stripped in (
            [_TarEntry("sym", entry_type=tarfile.SYMTYPE, linkname="/etc/passwd")],
            [_TarEntry("hard", entry_type=tarfile.LNKTYPE, linkname="manifest.json")],
            [_TarEntry("pipe", entry_type=tarfile.FIFOTYPE)],
            [_TarEntry(".", entry_type=tarfile.DIRTYPE)],
            [
                _TarEntry(".", entry_type=tarfile.DIRTYPE),
                _TarEntry("./sym", entry_type=tarfile.SYMTYPE, linkname="/etc/passwd"),
            ],
        ):
            with pytest.raises(models.DeployRuntimeError, match="no valid entries"):
                archives.sanitize_and_validate_tar_gz_backup(_build_tar_bytes(all_stripped))

        # Traversal, absolute paths, Windows drives, and NUL bytes in backup members are rejected.
        for malicious_name, match in (
            ("../escape.txt", "traversal"),
            ("/etc/passwd", "absolute path"),
            ("C:/evil.txt", "absolute path"),
        ):
            bad_tar = _build_tar_bytes([_TarEntry(malicious_name, b"nope")])
            with pytest.raises(models.DeployRuntimeError, match=match):
                archives.sanitize_and_validate_tar_gz_backup(bad_tar)

        nul_backup_buf = io.BytesIO()
        with tarfile.open(fileobj=nul_backup_buf, mode="w:gz", format=tarfile.PAX_FORMAT) as tar:
            nul_info = tarfile.TarInfo(name="placeholder.txt")
            nul_info.pax_headers = {"path": "bad\x00name.txt"}
            nul_info.size = 4
            tar.addfile(nul_info, io.BytesIO(b"nope"))
        with pytest.raises(models.DeployRuntimeError, match="NUL byte"):
            archives.sanitize_and_validate_tar_gz_backup(nul_backup_buf.getvalue())

        # Non-regular tar entry with unexpected non-zero payload size is rejected.
        bad_dir_buf = io.BytesIO()
        with tarfile.open(fileobj=bad_dir_buf, mode="w:gz") as tar:
            bad_dir = tarfile.TarInfo(name="sub")
            bad_dir.type = tarfile.DIRTYPE
            bad_dir.size = 5
            tar.addfile(bad_dir, io.BytesIO(b"12345"))
        with pytest.raises(models.DeployRuntimeError, match="non-zero size"):
            archives.sanitize_and_validate_tar_gz_backup(bad_dir_buf.getvalue())

        # Regular file entry literally named "." is rejected.
        dot_reg_tar = _build_tar_bytes([_TarEntry(".", b"evil")])
        with pytest.raises(models.DeployRuntimeError, match="invalid path"):
            archives.sanitize_and_validate_tar_gz_backup(dot_reg_tar)

        # Excessive trailing zero-padding after the tar EOF block is rejected as a size bomb.
        import gzip

        raw_tar = _build_tar_bytes([_TarEntry("manifest.json", b"{}\n")], compress=False)
        padded_bomb = gzip.compress(raw_tar + b"\x00" * (1024 * 1024 + 65_536))
        with pytest.raises(models.DeployRuntimeError, match="maximum safe extracted size"):
            archives.sanitize_and_validate_tar_gz_backup(padded_bomb, max_bytes=4096)

        # Truncated gzip trailer or trailing shell/MOTD garbage fails validation.
        valid_tar = _build_tar_bytes([_TarEntry("manifest.json", b"{}\n")])
        with pytest.raises(models.DeployRuntimeError, match="valid gzipped tar"):
            archives.sanitize_and_validate_tar_gz_backup(valid_tar[:-4])
        with pytest.raises(models.DeployRuntimeError, match="valid gzipped tar"):
            archives.sanitize_and_validate_tar_gz_backup(valid_tar + b"Bye!\n")

        # Entry-count and extracted-size bomb limits are enforced on remote backup streams.
        many_tar = _build_tar_bytes([_TarEntry(f"f{i}.txt", b"x") for i in range(4)])
        with pytest.raises(models.DeployRuntimeError, match="maximum safe entry count"):
            archives.sanitize_and_validate_tar_gz_backup(many_tar, max_files=3)

        big_tar = _build_tar_bytes([_TarEntry("big.bin", b"a" * 2048)])
        with pytest.raises(models.DeployRuntimeError, match="maximum safe extracted size"):
            archives.sanitize_and_validate_tar_gz_backup(big_tar, max_bytes=1024)

        # Sanitized output extracts cleanly via safe_extract_tar.
        extract_dir = tmp_path / "sanitized_out"
        archives.safe_extract_tar(io.BytesIO(cleaned), extract_dir)
        assert (extract_dir / "manifest.json").read_text(
            encoding="utf-8"
        ) == '{"version":"6.0.2"}\n'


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

    def test_ssh_transport_deploy_post_swap_rm_failure_warns_without_failing(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        ha_config = tmp_path / "remote_config"
        _make_integration_tree(
            ha_config / "custom_components" / "meltem_ventilation", version="6.0.2"
        )
        src_v2 = _make_integration_tree(tmp_path / "src_v2", version="6.1.0")
        files_v2 = archives.collect_directory_hashes(src_v2)
        tar_v2 = archives.build_clean_tar_gz(src_v2, files_v2)

        # Fake `rm` fails only on `.ha-deploy-prev-*` to simulate post-swap cleanup failure.
        fake_bin = tmp_path / "fake_bin"
        fake_bin.mkdir()
        fake_rm = fake_bin / "rm"
        fake_rm.write_text(
            "#!/bin/sh\n"
            'for arg in "$@"; do\n'
            '  case "$arg" in *.ha-deploy-prev-*) echo "busy: secret-pw" >&2; exit 1 ;; esac\n'
            "done\n"
            'exec /bin/rm "$@"\n',
            encoding="utf-8",
        )
        fake_rm.chmod(0o755)

        transport = transports.SshTransport(
            models.SshConfig(
                host="ha.local",
                port=22,
                user="root",
                config_dir=str(ha_config),
                password="secret-pw",
            )
        )
        shim_env = {**os.environ, "PATH": f"{fake_bin}:{os.environ.get('PATH', '')}"}

        def _fake_run_ssh(
            remote_command: str,
            *,
            stdin_bytes: bytes | None = None,
            timeout: float = 120.0,
        ) -> subprocess.CompletedProcess[bytes]:
            del timeout
            parts = shlex.split(remote_command)
            assert parts[:2] == ["sh", "-c"]
            proc = subprocess.run(
                ["/bin/sh", "-c", parts[2]],
                input=stdin_bytes,
                capture_output=True,
                env=shim_env,
                check=False,
            )
            # Prepend unrelated SSH stderr banner to verify only WARNING lines are echoed.
            return subprocess.CompletedProcess(
                proc.args, proc.returncode, proc.stdout, b"SSH banner noise\n" + proc.stderr
            )

        with patch.object(transport, "_run_ssh", side_effect=_fake_run_ssh):
            transport.deploy_archive(
                "meltem_ventilation", tar_v2, len(files_v2), files_v2["manifest.json"]
            )

        stderr_out = capsys.readouterr().err
        assert "WARNING: Deployed successfully, but could not remove temporary directory" in (
            stderr_out
        )
        assert "busy: ***" in stderr_out
        assert "secret-pw" not in stderr_out
        assert "SSH banner noise" not in stderr_out
        live_manifest = json.loads(
            (ha_config / "custom_components" / "meltem_ventilation" / "manifest.json").read_text(
                encoding="utf-8"
            )
        )
        assert live_manifest["version"] == "6.1.0"
        assert list(ha_config.glob(".ha-deploy-prev-*"))
        assert not list(ha_config.glob(".ha-deploy-staging-*"))

    def test_ssh_transport_deploy_swap_rollback_and_staged_symlink_rejection(
        self, tmp_path: Path
    ) -> None:
        ha_config = tmp_path / "remote_config"
        ha_config.mkdir()
        transport = transports.SshTransport(
            models.SshConfig(host="ha.local", port=22, user="root", config_dir=str(ha_config))
        )

        def _make_sh_runner(
            extra_path: Path | None = None,
        ) -> Callable[..., subprocess.CompletedProcess[bytes]]:
            env = (
                {**os.environ, "PATH": f"{extra_path}:{os.environ.get('PATH', '')}"}
                if extra_path is not None
                else None
            )

            def _runner(
                remote_command: str,
                *,
                stdin_bytes: bytes | None = None,
                timeout: float = 120.0,
            ) -> subprocess.CompletedProcess[bytes]:
                del timeout
                parts = shlex.split(remote_command)
                assert parts[:2] == ["sh", "-c"]
                return subprocess.run(
                    ["/bin/sh", "-c", parts[2]],
                    input=stdin_bytes,
                    capture_output=True,
                    env=env,
                    check=False,
                )

            return _runner

        # Staged archive containing a symlink must be rejected before swap.
        sym_tar = _build_tar_bytes(
            [
                _TarEntry(
                    "manifest.json",
                    b'{"domain":"meltem_ventilation","version":"6.0.2"}\n',
                ),
                _TarEntry("bad_link", entry_type=tarfile.SYMTYPE, linkname="/etc/passwd"),
            ]
        )
        with (
            patch.object(transport, "_run_ssh", side_effect=_make_sh_runner()),
            pytest.raises(models.DeployRuntimeError, match="symlinks or special files"),
        ):
            transport.deploy_archive("meltem_ventilation", sym_tar, 1, "0" * 64)
        assert not list(ha_config.glob(".ha-deploy-staging-*"))

        src_v2 = _make_integration_tree(tmp_path / "src_v2", version="6.1.0")
        files_v2 = archives.collect_directory_hashes(src_v2)
        tar_v2 = archives.build_clean_tar_gz(src_v2, files_v2)

        # Fresh install where staging->target mv fails leaves no staging dir behind.
        fail_stage_bin = tmp_path / "fail_stage_bin"
        fail_stage_bin.mkdir()
        (fail_stage_bin / "mv").write_text(
            "#!/bin/sh\n"
            'for arg in "$@"; do\n'
            '  case "$arg" in *.ha-deploy-staging-*) echo "mv denied" >&2; exit 1 ;; esac\n'
            "done\n"
            'exec /bin/mv "$@"\n',
            encoding="utf-8",
        )
        (fail_stage_bin / "mv").chmod(0o755)

        with (
            patch.object(transport, "_run_ssh", side_effect=_make_sh_runner(fail_stage_bin)),
            pytest.raises(models.DeployRuntimeError, match="Atomic swap failed") as fresh_err,
        ):
            transport.deploy_archive(
                "meltem_ventilation", tar_v2, len(files_v2), files_v2["manifest.json"]
            )
        assert "restored" not in str(fresh_err.value)
        assert not list(ha_config.glob(".ha-deploy-staging-*"))

        # Upgrade where staging->target mv fails restores previous v6.0.2 directory.
        target_dir = _make_integration_tree(
            ha_config / "custom_components" / "meltem_ventilation", version="6.0.2"
        )
        with (
            patch.object(transport, "_run_ssh", side_effect=_make_sh_runner(fail_stage_bin)),
            pytest.raises(
                models.DeployRuntimeError,
                match="Atomic swap failed; restored previous integration directory",
            ),
        ):
            transport.deploy_archive(
                "meltem_ventilation", tar_v2, len(files_v2), files_v2["manifest.json"]
            )
        assert (
            json.loads((target_dir / "manifest.json").read_text(encoding="utf-8"))["version"]
            == "6.0.2"
        )
        assert not list(ha_config.glob(".ha-deploy-staging-*"))
        assert not list(ha_config.glob(".ha-deploy-prev-*"))

        # Double failure (swap + restore both fail) reports manual recovery once without trap dupes.
        fail_both_bin = tmp_path / "fail_both_bin"
        fail_both_bin.mkdir()
        (fail_both_bin / "mv").write_text(
            "#!/bin/sh\n"
            "prev_seen=0\n"
            'for arg in "$@"; do\n'
            '  case "$arg" in\n'
            '    *.ha-deploy-staging-*) echo "swap failed" >&2; exit 1 ;;\n'
            "    *.ha-deploy-prev-*) prev_seen=$((prev_seen + 1)) ;;\n"
            "  esac\n"
            "done\n"
            "# Allow initial TARGET->PREV move; fail restore move when PREV is source ($2 after --).\n"
            'if [ "$prev_seen" -gt 0 ]; then\n'
            '  case "${2:-}" in *.ha-deploy-prev-*) echo "restore failed" >&2; exit 1 ;; esac\n'
            "fi\n"
            'exec /bin/mv "$@"\n',
            encoding="utf-8",
        )
        (fail_both_bin / "mv").chmod(0o755)
        with (
            patch.object(transport, "_run_ssh", side_effect=_make_sh_runner(fail_both_bin)),
            pytest.raises(
                models.DeployRuntimeError, match="FAILED to restore previous directory"
            ) as double_err,
        ):
            transport.deploy_archive(
                "meltem_ventilation", tar_v2, len(files_v2), files_v2["manifest.json"]
            )
        assert "ERROR: Failed to restore" not in str(double_err.value)
        assert not list(ha_config.glob(".ha-deploy-staging-*"))

        # Exact DEPLOY_OK count mismatch is rejected even on exit 0.
        with (
            patch.object(
                transport,
                "_run_ssh",
                return_value=subprocess.CompletedProcess(["ssh"], 0, b"DEPLOY_OK count=999\n", b""),
            ),
            pytest.raises(models.DeployRuntimeError, match="DEPLOY_OK"),
        ):
            transport.deploy_archive("meltem_ventilation", b"ignored", 1, "abc")

    def test_ssh_transport_inspect_symlinks_parser_truncation_and_root_paths(
        self, tmp_path: Path
    ) -> None:
        ha_config = tmp_path / "remote_config"
        target = _make_integration_tree(
            ha_config / "custom_components" / "meltem_ventilation", version="6.0.2"
        )
        (target / "__pycache__").mkdir()
        (target / "__pycache__" / "cached.py").write_text("x = 1\n", encoding="utf-8")
        (target / "file_link").symlink_to(target / "manifest.json")
        (target / "dangling_link").symlink_to(tmp_path / "does_not_exist")
        outside_dir = tmp_path / "outside_dir"
        outside_dir.mkdir()
        (target / "dir_link").symlink_to(outside_dir)

        transport = transports.SshTransport(
            models.SshConfig(host="ha.local", port=22, user="root", config_dir=str(ha_config))
        )

        def _sh_runner(
            remote_command: str,
            *,
            stdin_bytes: bytes | None = None,
            timeout: float = 120.0,
        ) -> subprocess.CompletedProcess[bytes]:
            del timeout
            parts = shlex.split(remote_command)
            assert parts[:2] == ["sh", "-c"]
            return subprocess.run(
                ["/bin/sh", "-c", parts[2]], input=stdin_bytes, capture_output=True, check=False
            )

        with patch.object(transport, "_run_ssh", side_effect=_sh_runner):
            ssh_state = transport.inspect_remote("meltem_ventilation")
        local_state = transports.LocalTransport(str(ha_config)).inspect_remote("meltem_ventilation")
        assert ssh_state == local_state
        assert ssh_state.files["file_link"] == "symlink"
        assert ssh_state.files["dangling_link"] == "symlink"
        assert ssh_state.files["dir_link"] == "symlink"
        assert "__pycache__/cached.py" not in ssh_state.files

        # Embedded marker inside manifest.json must not prematurely end manifest section.
        embedded = transports.parse_remote_inspect_output(
            'STATUS=PRESENT\nMANIFEST_BEGIN\n{"note": "\nFILES_BEGIN\n", "version": "6.0.2"}\n'
            "MANIFEST_END\n\nFILES_BEGIN\nDEADBEEF\ta.py\nFILES_END\n"
        )
        assert embedded.files == {"a.py": "deadbeef"}
        no_manifest = transports.parse_remote_inspect_output(
            "STATUS=PRESENT\nFILES_BEGIN\nFILES_END\n"
        )
        assert no_manifest == models.RemoteState(installed=True, version=None, files={})

        # Truncated, unclosed, malformed, or unexpected inspection outputs fail loudly.
        for bad_output, pattern in (
            ("STATUS=PRESENT\nFILES_BEGIN\nabc\ta.py\n", "truncated"),
            ("STATUS=PRESENT\nMANIFEST_BEGIN\n{}\n", "truncated"),
            ("STATUS=PRESENT\n", "truncated"),
            ("STATUS=PRESENT\nFILES_BEGIN\nno_tab_here\nFILES_END\n", "Malformed"),
            ("STATUS=PRESENT\nFILES_BEGIN\n\ta.py\nFILES_END\n", "Malformed"),
            ("STATUS=PRESENT\nSTRAY_MARKER\nFILES_BEGIN\nFILES_END\n", "Unexpected marker"),
        ):
            with pytest.raises(models.DeployRuntimeError, match=pattern):
                transports.parse_remote_inspect_output(bad_output)

        # Root and trailing-slash config_dir never produce double leading slashes.
        root_transport = transports.SshTransport(
            models.SshConfig(host="ha.local", port=22, user="root", config_dir="/")
        )
        assert root_transport._remote_paths("meltem_ventilation") == (
            "/",
            "/custom_components",
            "/custom_components/meltem_ventilation",
        )
        trailing_transport = transports.SshTransport(
            models.SshConfig(host="ha.local", port=22, user="root", config_dir="/config/")
        )
        assert trailing_transport._remote_paths("meltem_ventilation") == (
            "/config",
            "/config/custom_components",
            "/config/custom_components/meltem_ventilation",
        )

    def test_transports_input_validation_askpass_hardening_and_local_fresh_swap_failure(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        # LocalTransport rejects empty/NUL config_dir, bad domains, and invalid file counts.
        for bad_dir in ("", "   ", "/tmp/bad\x00dir"):
            with pytest.raises(models.DeployConfigError, match="Invalid local HA config"):
                transports.LocalTransport(bad_dir)

        ha_config = tmp_path / "ha_config"
        ha_config.mkdir()
        local_t = transports.LocalTransport(str(ha_config))
        for bad_domain in ("", "../etc", "a/b", "BadDomain"):
            with pytest.raises(models.DeployConfigError, match="Invalid integration domain"):
                local_t.inspect_remote(bad_domain)
            with pytest.raises(models.DeployConfigError, match="Invalid integration domain"):
                local_t.backup_remote(bad_domain, tmp_path / "bk.tar.gz")
            with pytest.raises(models.DeployConfigError, match="Invalid integration domain"):
                local_t.deploy_archive(bad_domain, b"", 0, "abc")
        with pytest.raises(models.DeployConfigError, match="expected_file_count"):
            local_t.deploy_archive("meltem_ventilation", b"", -1, "abc")
        with pytest.raises(models.DeployConfigError, match="expected_file_count"):
            local_t.deploy_archive("meltem_ventilation", b"", True, "abc")

        # Fresh local swap failure reports no previous installation modified (not manual recovery).
        staging = _make_integration_tree(ha_config / ".staging_fresh", version="6.1.0")
        fresh_target = ha_config / "custom_components" / "meltem_ventilation"
        fresh_prev = ha_config / ".prev_fresh"
        with (
            patch.object(Path, "rename", side_effect=OSError("EXDEV")),
            pytest.raises(
                models.DeployRuntimeError, match="no previous installation was modified"
            ) as err_info,
        ):
            transports.LocalTransport._atomic_swap_dirs(fresh_target, staging, fresh_prev)
        assert "manual recovery" not in str(err_info.value)

        # Moving an existing directory aside failing raises a clear DeployRuntimeError.
        existing_target = _make_integration_tree(fresh_target, version="6.0.2")
        with (
            patch.object(Path, "rename", side_effect=OSError("EACCES")),
            pytest.raises(models.DeployRuntimeError, match="Failed to move existing"),
        ):
            transports.LocalTransport._atomic_swap_dirs(existing_target, staging, fresh_prev)

        # SshTransport rejects NUL passwords, invalid domains/counts/timeouts/subcommands.
        with pytest.raises(models.DeployConfigError, match="NUL bytes"):
            transports.SshTransport(
                models.SshConfig(
                    host="ha.local",
                    port=22,
                    user="root",
                    config_dir="/config",
                    password="bad\x00pw",
                )
            )

        ssh_key_t = transports.SshTransport(
            models.SshConfig(host="ha.local", port=22, user="root", config_dir="/config")
        )
        with pytest.raises(models.DeployConfigError, match="Invalid integration domain"):
            ssh_key_t.inspect_remote("../etc")
        with pytest.raises(models.DeployConfigError, match="expected_file_count"):
            ssh_key_t.deploy_archive("meltem_ventilation", b"", -1, "abc")
        with pytest.raises(models.DeployConfigError, match="NUL bytes"):
            ssh_key_t.deploy_archive("meltem_ventilation", b"", 1, "abc\x00def")
        for bad_subcmd in ([], "core check", ["core", "check\x00bad"]):
            with pytest.raises(models.DeployConfigError, match="Invalid ha CLI subcommand"):
                ssh_key_t.run_ha_cli(bad_subcmd)
        for bad_timeout in (0.0, -5.0, float("nan"), float("inf"), True):
            with pytest.raises(models.DeployConfigError, match="SSH timeout"):
                ssh_key_t._run_ssh("true", timeout=bad_timeout)

        # Key-only _run_ssh scrubs inherited askpass and password env variables.
        monkeypatch.setenv("SSH_ASKPASS", "/evil/askpass")
        monkeypatch.setenv("SSH_ASKPASS_REQUIRE", "force")
        monkeypatch.setenv("_HA_DEPLOY_SSH_PW", "stale-pw")
        seen_envs: list[dict[str, str]] = []

        def _capture_env(
            cmd: list[str], *, env: dict[str, str], **_: object
        ) -> subprocess.CompletedProcess[bytes]:
            seen_envs.append(dict(env))
            return subprocess.CompletedProcess(cmd, 0, b"", b"")

        with patch("tools._ha_deploy.transports.subprocess.run", side_effect=_capture_env):
            ssh_key_t._run_ssh("true")
        assert "SSH_ASKPASS" not in seen_envs[-1]
        assert "SSH_ASKPASS_REQUIRE" not in seen_envs[-1]
        assert "_HA_DEPLOY_SSH_PW" not in seen_envs[-1]

        # Askpass permissions (0700), broadened prompt refusal, literal password output,
        # sub-second timeout formatting, and redacted OSError wrapping.
        pw_transport = transports.SshTransport(
            models.SshConfig(
                host="ha.local",
                port=22,
                user="root",
                config_dir="/config",
                password="-n secret%s\\pw",
            )
        )
        real_run = subprocess.run

        def _verify_askpass(
            cmd: list[str], *, env: dict[str, str], **_: object
        ) -> subprocess.CompletedProcess[bytes]:
            askpass = Path(env["SSH_ASKPASS"])
            if os.name == "posix":
                assert stat.S_IMODE(askpass.parent.stat().st_mode) == 0o700
                assert stat.S_IMODE(askpass.stat().st_mode) == 0o700
            for refused_prompt in (
                "Continue connecting (YES/NO)?",
                "Verify host fingerprint:",
                "Are you sure you want to continue connecting?",
            ):
                res = real_run([str(askpass), refused_prompt], env=env, capture_output=True)
                assert res.returncode == 1
            unset_env = {k: v for k, v in env.items() if k != "_HA_DEPLOY_SSH_PW"}
            assert real_run([str(askpass), "Password:"], env=unset_env).returncode == 1
            ok_res = real_run(
                [str(askpass), "Password:"], env=env, capture_output=True, text=True, check=False
            )
            assert ok_res.returncode == 0
            assert ok_res.stdout == "-n secret%s\\pw\n"
            return subprocess.CompletedProcess(cmd, 0, b"", b"")

        with patch("tools._ha_deploy.transports.subprocess.run", side_effect=_verify_askpass):
            pw_transport._run_ssh("true")

        with (
            patch(
                "tools._ha_deploy.transports.subprocess.run",
                side_effect=subprocess.TimeoutExpired(["ssh"], 0.5),
            ),
            pytest.raises(models.DeployRuntimeError, match=r"timed out after 0\.5s"),
        ):
            pw_transport._run_ssh("true", timeout=0.5)

        with (
            patch(
                "tools._ha_deploy.transports.subprocess.run",
                side_effect=PermissionError("cannot exec -n secret%s\\pw"),
            ),
            pytest.raises(models.DeployRuntimeError, match=r"cannot exec \*\*\*") as os_err,
        ):
            pw_transport._run_ssh("true")
        assert "-n secret%s\\pw" not in str(os_err.value)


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

    def test_select_release_asset_rejects_bool_size_and_malformed_sha256(
        self, tmp_path: Path
    ) -> None:
        asset_url = (
            "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/meltem-ha-v6.0.2.zip"
        )
        for bogus_size in (True, False, -1, "123"):
            release: dict[str, Any] = {
                "tag_name": "v6.0.2",
                "assets": [
                    {"name": "checksums.txt", "browser_download_url": "http://ignored.invalid/c"},
                    {
                        "name": "meltem-ha-v6.0.2.zip",
                        "browser_download_url": asset_url,
                        "size": bogus_size,
                    },
                ],
            }
            selected = sources._select_release_asset(deploy_ha.SPEC, release, "v6.0.2")
            assert selected.expected_size is None

        valid_digest = "A" * 64
        selected_valid = sources._select_release_asset(
            deploy_ha.SPEC,
            {
                "tag_name": "v6.0.2",
                "assets": [
                    {
                        "name": "meltem-ha-v6.0.2.zip",
                        "browser_download_url": asset_url,
                        "size": 0,
                        "digest": f"  SHA256: {valid_digest}  ",
                    }
                ],
            },
            "v6.0.2",
        )
        assert selected_valid.expected_size == 0
        assert selected_valid.expected_sha256 == valid_digest.lower()

        selected_other_alg = sources._select_release_asset(
            deploy_ha.SPEC,
            {
                "tag_name": "v6.0.2",
                "assets": [
                    {
                        "name": "meltem-ha-v6.0.2.zip",
                        "browser_download_url": asset_url,
                        "digest": "sha512:" + ("b" * 128),
                    }
                ],
            },
            "v6.0.2",
        )
        assert selected_other_alg.expected_sha256 is None

        for bad_digest in ("sha256:", "sha256:not-hex", "sha256:abcd", "SHA256:" + ("z" * 64)):
            with pytest.raises(models.DeployRuntimeError, match="invalid SHA-256 digest"):
                sources._select_release_asset(
                    deploy_ha.SPEC,
                    {
                        "tag_name": "v6.0.2",
                        "assets": [
                            {
                                "name": "meltem-ha-v6.0.2.zip",
                                "browser_download_url": asset_url,
                                "digest": bad_digest,
                            }
                        ],
                    },
                    "v6.0.2",
                )

        # Asset whose metadata declares size > MAX_ARCHIVE_BYTES fails before opening a download.
        seen_urls: list[str] = []

        def _oversized_meta_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            seen_urls.append(req.full_url)
            return json.dumps(
                {
                    "tag_name": "v6.0.2",
                    "assets": [
                        {
                            "name": "meltem-ha-v6.0.2.zip",
                            "browser_download_url": asset_url,
                            "size": models.MAX_ARCHIVE_BYTES + 1,
                        }
                    ],
                }
            ).encode("utf-8")

        with pytest.raises(models.DeployRuntimeError, match="exceeds maximum allowed size"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_big_meta",
                cache_dir=tmp_path / "cache_big_meta",
                opener=_oversized_meta_opener,
            )
        assert len(seen_urls) == 1

    def test_github_url_allowlist_redirect_header_stripping_and_token_validation(self) -> None:
        for trusted in (
            "https://api.github.com:443/repos/manndreas/meltem-ha/releases/latest",
            "https://release-assets.githubusercontent.com/github-production-release-asset/a.zip",
            "https://objects.githubusercontent.com/path/file.zip",
            "https://codeload.github.com/manndreas/meltem-ha/legacy.zip/v6.0.2",
        ):
            assert sources._is_trusted_github_url(trusted) is True

        for untrusted in (
            "",
            "https://.githubusercontent.com/foo.zip",
            "https://a..githubusercontent.com/foo.zip",
            "https://-bad.githubusercontent.com/foo.zip",
            "https://objects.githubusercontent.com./foo.zip",
            f"https://{'a' * 60}.{'b' * 60}.{'c' * 60}.{'d' * 60}.githubusercontent.com/foo.zip",
            "https://api.github.com:8443/repos/manndreas/meltem-ha",
            "https://api.github.com:/repos/manndreas/meltem-ha",
            "https://user@api.github.com/repos/manndreas/meltem-ha",
            "https://user:pass@github.com/manndreas/meltem-ha",
            "https://[::1/bad",
            "https://github.com:99999/foo",
            "https://github.com/foo\r\nX-Injected: 1",
            "https:github.com/foo",
            "file:///etc/passwd",
        ):
            assert sources._is_trusted_github_url(untrusted) is False

        handler = sources.SafeGitHubRedirectHandler()
        req = urllib.request.Request(
            "https://api.github.com/repos/manndreas/meltem-ha/zipball/v6.0.2",
            headers={
                "Authorization": "Bearer secret",
                "Cookie": "session=abc",
                "Proxy-Authorization": "Basic xyz",
            },
        )
        req.add_unredirected_header("Authorization", "Bearer unredir")
        off_origin = handler.redirect_request(
            req,
            None,
            302,
            "Found",
            {},
            "https://release-assets.githubusercontent.com/asset.zip",
        )
        assert off_origin is not None
        for header_name in ("Authorization", "Cookie", "Proxy-Authorization"):
            assert not off_origin.has_header(header_name)
            assert header_name not in off_origin.unredirected_hdrs

        # Redirecting from a non-API origin onto api.github.com must never forward sensitive headers.
        github_req = urllib.request.Request(
            "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/a.zip",
            headers={"Authorization": "Bearer leak"},
        )
        cross_origin_to_api = handler.redirect_request(
            github_req, None, 302, "Found", {}, "https://api.github.com/other"
        )
        assert cross_origin_to_api is not None
        assert not cross_origin_to_api.has_header("Authorization")

        for bad_redirect in (
            "https://[::1/bad",
            "https://api.github.com:8443/spoof",
            "https://.githubusercontent.com/spoof",
        ):
            with pytest.raises(models.DeployRuntimeError, match="untrusted or non-HTTPS"):
                handler.redirect_request(req, None, 302, "Found", {}, bad_redirect)

        for bad_token in ("tok\nX-Injected: 1", "tok\rbad", "tok with space"):
            with pytest.raises(models.DeployConfigError, match="whitespace or control"):
                sources._github_headers(deploy_ha.SPEC, {"GITHUB_TOKEN": bad_token})

    def test_bounded_http_response_streaming_truncation_and_limits(self, tmp_path: Path) -> None:
        # Defense-in-depth rejects untrusted URLs before opening any socket.
        with pytest.raises(models.DeployRuntimeError, match="untrusted or non-HTTPS"):
            sources._read_bounded_http_response(
                urllib.request.Request("http://github.com/insecure"), 10.0
            )

        # Sub-MiB size limit reports exact bytes instead of "0 MiB".
        with pytest.raises(models.DeployRuntimeError, match="1024 bytes"):
            sources._read_bounded_http_response(
                urllib.request.Request("https://api.github.com/x"),
                10.0,
                opener=lambda _r, _t: b"x" * 1025,
                max_bytes=1024,
            )

        class _ChunkedStreamResp:
            def __init__(
                self,
                chunks: list[bytes],
                *,
                headers: dict[str, str] | http.client.HTTPMessage | None = None,
                chunked: bool = False,
            ) -> None:
                self._chunks = list(chunks)
                self.headers = headers
                self.chunked = chunked
                self.read_calls = 0

            def read(self, size: int = -1) -> bytes:
                del size
                self.read_calls += 1
                if not self._chunks:
                    return b""
                return self._chunks.pop(0)

            def __enter__(self) -> _ChunkedStreamResp:
                return self

            def __exit__(self, *args: object) -> None:
                return None

        # Multi-chunk partial reads reassemble cleanly up to exact max_bytes.
        resp_ok = _ChunkedStreamResp([b"abc", b"def", b"gh"], headers={"Content-Length": "8"})
        fake_opener = MagicMock()
        fake_opener.open.return_value = resp_ok
        with patch("tools._ha_deploy.sources._build_github_opener", return_value=fake_opener):
            got = sources._read_bounded_http_response(
                urllib.request.Request("https://api.github.com/ok"), 10.0, max_bytes=8
            )
        assert got == b"abcdefgh"

        # Declared Content-Length exceeding max_bytes aborts before reading the stream.
        resp_huge_cl = _ChunkedStreamResp([b"abc"], headers={"Content-Length": "9999"})
        fake_opener.open.return_value = resp_huge_cl
        with (
            patch("tools._ha_deploy.sources._build_github_opener", return_value=fake_opener),
            pytest.raises(models.DeployRuntimeError, match="100 bytes"),
        ):
            sources._read_bounded_http_response(
                urllib.request.Request("https://api.github.com/big"), 10.0, max_bytes=100
            )
        assert resp_huge_cl.read_calls == 0

        # Stream exceeding max_bytes without Content-Length stops once limit is exceeded.
        resp_over = _ChunkedStreamResp([b"1234", b"5678", b"9999"])
        fake_opener.open.return_value = resp_over
        with (
            patch("tools._ha_deploy.sources._build_github_opener", return_value=fake_opener),
            pytest.raises(models.DeployRuntimeError, match="6 bytes"),
        ):
            sources._read_bounded_http_response(
                urllib.request.Request("https://api.github.com/over"), 10.0, max_bytes=6
            )
        assert resp_over.read_calls == 2

        # Truncated HTTP response (EOF before Content-Length) raises Incomplete HTTP response.
        resp_trunc = _ChunkedStreamResp([b"abc"], headers={"Content-Length": "10"})
        fake_opener.open.return_value = resp_trunc
        with (
            patch("tools._ha_deploy.sources._build_github_opener", return_value=fake_opener),
            pytest.raises(models.DeployRuntimeError, match="Incomplete HTTP response"),
        ):
            sources._read_bounded_http_response(
                urllib.request.Request("https://api.github.com/trunc"), 10.0, max_bytes=100
            )

        # Chunked transfer encoding ignores Content-Length per RFC 9112.
        resp_chunked = _ChunkedStreamResp([b"hi"], headers={"Content-Length": "999"}, chunked=True)
        fake_opener.open.return_value = resp_chunked
        with patch("tools._ha_deploy.sources._build_github_opener", return_value=fake_opener):
            assert (
                sources._read_bounded_http_response(
                    urllib.request.Request("https://api.github.com/chunked"), 10.0, max_bytes=10
                )
                == b"hi"
            )

        # Conflicting duplicate or non-numeric Content-Length headers are ignored safely.
        dup_headers = http.client.HTTPMessage()
        dup_headers.add_header("Content-Length", "2")
        dup_headers.add_header("Content-Length", "999")
        resp_dup = _ChunkedStreamResp([b"ok"], headers=dup_headers)
        fake_opener.open.return_value = resp_dup
        with patch("tools._ha_deploy.sources._build_github_opener", return_value=fake_opener):
            assert (
                sources._read_bounded_http_response(
                    urllib.request.Request("https://api.github.com/dup"), 10.0, max_bytes=10
                )
                == b"ok"
            )

        resp_bad_cl = _ChunkedStreamResp([b"ok"], headers={"Content-Length": "not-a-number"})
        fake_opener.open.return_value = resp_bad_cl
        with patch("tools._ha_deploy.sources._build_github_opener", return_value=fake_opener):
            assert (
                sources._read_bounded_http_response(
                    urllib.request.Request("https://api.github.com/bad-cl"), 10.0, max_bytes=10
                )
                == b"ok"
            )

        # Download HTTPError closes its response handle and surfaces HTTP status clearly.
        dl_err = _http_error(
            "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/meltem-ha-v6.0.2.zip",
            502,
            "Bad Gateway",
            b"upstream error",
        )

        def _http_502_opener(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            if "/releases/tags/v6.0.2" in req.full_url:
                return json.dumps(
                    {
                        "tag_name": "v6.0.2",
                        "assets": [
                            {
                                "name": "meltem-ha-v6.0.2.zip",
                                "browser_download_url": "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/meltem-ha-v6.0.2.zip",
                            }
                        ],
                    }
                ).encode("utf-8")
            raise dl_err

        with pytest.raises(models.DeployRuntimeError, match="HTTP 502"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_502",
                cache_dir=tmp_path / "cache_502",
                opener=_http_502_opener,
            )
        assert dl_err.fp is not None and dl_err.fp.closed

    def test_tag_validation_manifest_non_string_and_staging_safety(self, tmp_path: Path) -> None:
        # Reject dot-dot / trailing-dot prereleases and non-ASCII Unicode digits.
        for bad_tag in (
            "v1.2.3-..",
            "v1.2.3-.",
            "v1.2.3-rc..1",
            "v1.2.3-rc.",
            "v\u0666.\u0660.\u0662",
        ):
            with pytest.raises(models.DeployConfigError, match="Invalid release version"):
                sources._normalize_release_tag(bad_tag)

        # Non-string manifest fields (null, bool, int) must not stringify into "None"/"True".
        null_version_dir = _make_integration_tree(tmp_path / "null_ver")
        (null_version_dir / "manifest.json").write_text(
            json.dumps({"domain": "meltem_ventilation", "version": None}), encoding="utf-8"
        )
        with pytest.raises(models.DeployConfigError, match="missing a 'version' field"):
            sources._build_verified_payload(
                deploy_ha.SPEC, null_version_dir, source_kind="local", source_label="test"
            )

        bool_version_dir = _make_integration_tree(tmp_path / "bool_ver")
        (bool_version_dir / "manifest.json").write_text(
            json.dumps({"domain": "meltem_ventilation", "version": True}), encoding="utf-8"
        )
        with pytest.raises(models.DeployConfigError, match="missing a 'version' field"):
            sources._build_verified_payload(
                deploy_ha.SPEC, bool_version_dir, source_kind="local", source_label="test"
            )

        null_domain_dir = _make_integration_tree(tmp_path / "null_dom")
        (null_domain_dir / "manifest.json").write_text(
            json.dumps({"domain": None, "version": "6.0.2"}), encoding="utf-8"
        )
        with pytest.raises(models.DeployConfigError, match="Manifest domain mismatch"):
            sources._build_verified_payload(
                deploy_ha.SPEC, null_domain_dir, source_kind="local", source_label="test"
            )

        # Rollback staging clears pre-existing stale files before extraction.
        backup_bytes = _build_tar_bytes(
            [
                _TarEntry(
                    "custom_components/meltem_ventilation/manifest.json",
                    json.dumps(
                        {
                            "domain": "meltem_ventilation",
                            "name": "Meltem Modbus",
                            "version": "6.0.2",
                        }
                    ).encode("utf-8"),
                ),
                _TarEntry("custom_components/meltem_ventilation/__init__.py", b"# clean\n"),
            ]
        )
        backup_file = tmp_path / "backup.tar.gz"
        backup_file.write_bytes(backup_bytes)
        stale_temp = tmp_path / "reuse_tmp"
        stale_file = (
            stale_temp / "rollback" / "custom_components" / "meltem_ventilation" / "stale.py"
        )
        stale_file.parent.mkdir(parents=True)
        stale_file.write_text("# stale\n", encoding="utf-8")
        rb_payload = sources.prepare_rollback_payload(deploy_ha.SPEC, backup_file, stale_temp)
        assert "stale.py" not in rb_payload.files

        # Cache file symlink rejection and 0o600 permissions on POSIX.
        if sys.platform != "win32":
            cache_sym = tmp_path / "cache_sym"
            cache_sym.mkdir()
            outside = tmp_path / "outside.zip"
            outside.write_bytes(b"outside")
            (cache_sym / "meltem-ha-v6.0.2.zip").symlink_to(outside)

            def _meta_only_opener(req: urllib.request.Request, timeout: float) -> bytes:
                del req, timeout
                return json.dumps(
                    {
                        "tag_name": "v6.0.2",
                        "assets": [
                            {
                                "name": "meltem-ha-v6.0.2.zip",
                                "browser_download_url": "https://github.com/manndreas/meltem-ha/releases/download/v6.0.2/meltem-ha-v6.0.2.zip",
                            }
                        ],
                    }
                ).encode("utf-8")

            with pytest.raises(
                models.DeployRuntimeError, match="Refusing symlink in release cache"
            ):
                sources.prepare_github_release_payload(
                    deploy_ha.SPEC,
                    "v6.0.2",
                    tmp_path / "ext_sym",
                    cache_dir=cache_sym,
                    opener=_meta_only_opener,
                )

            release_zip = _build_release_zip(tmp_path / "perm.zip", version="6.0.2")
            zip_bytes = release_zip.read_bytes()

            def _perm_opener(req: urllib.request.Request, timeout: float) -> bytes:
                del timeout
                if "/releases/tags/v6.0.2" in req.full_url:
                    return _meta_only_opener(req, 0.0)
                return zip_bytes

            cache_perm = tmp_path / "cache_perm"
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "ext_perm",
                cache_dir=cache_perm,
                opener=_perm_opener,
            )
            cached_mode = stat.S_IMODE((cache_perm / "meltem-ha-v6.0.2.zip").stat().st_mode)
            assert cached_mode == 0o600

    def test_subprocess_timeout_missing_repo_and_whitespace_stderr(self, tmp_path: Path) -> None:
        missing_repo = tmp_path / "does_not_exist"
        with pytest.raises(
            models.DeployConfigError, match="Repository root directory does not exist"
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=missing_repo)

        with pytest.raises(
            models.DeployRuntimeError, match="Git repository directory does not exist"
        ):
            sources._git_capture(["status"], repo_root=missing_repo)

        fake_repo = tmp_path / "timeout_repo"
        _make_integration_tree(
            fake_repo / "custom_components" / "meltem_ventilation", version="6.10.0"
        )

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                side_effect=subprocess.TimeoutExpired(["git"], 60.0),
            ),
            pytest.raises(models.DeployRuntimeError, match="timed out"),
        ):
            sources.resolve_latest_stable_git_tag(fake_repo)

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                side_effect=PermissionError("permission denied"),
            ),
            pytest.raises(models.DeployRuntimeError, match="permission denied"),
        ):
            sources.resolve_latest_stable_git_tag(fake_repo)

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                side_effect=subprocess.TimeoutExpired(["npm"], 300.0),
            ),
            pytest.raises(models.DeployRuntimeError, match="Frontend build timed out"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=fake_repo, run_build=True)

        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                side_effect=subprocess.TimeoutExpired(["npm"], 300.0),
            ),
            pytest.raises(models.DeployRuntimeError, match="Frontend bundle check timed out"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=fake_repo)

        # Whitespace-only stderr must not mask stdout details from failed bundle check.
        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                return_value=subprocess.CompletedProcess(
                    ["npm"], 1, "bundle mismatch in stdout", "   \n"
                ),
            ),
            pytest.raises(models.DeployConfigError, match="bundle mismatch in stdout"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=fake_repo)

        # Failed git status does not falsely mark dirty; empty branch/sha falls back cleanly.
        with patch(
            "tools._ha_deploy.sources.subprocess.run",
            side_effect=[
                subprocess.CompletedProcess(["git"], 0, "main\n", ""),
                subprocess.CompletedProcess(["git"], 0, "abc1234\n", ""),
                subprocess.CompletedProcess(["git"], 128, "fatal noise", ""),
            ],
        ):
            assert sources._describe_local_git_source(fake_repo) == "Local (main @ abc1234)"

        with patch(
            "tools._ha_deploy.sources.subprocess.run",
            side_effect=[
                subprocess.CompletedProcess(["git"], 0, "\n", ""),
                subprocess.CompletedProcess(["git"], 0, "abc1234\n", ""),
                subprocess.CompletedProcess(["git"], 0, "", ""),
            ],
        ):
            assert sources._describe_local_git_source(fake_repo) == "Local working tree"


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

    @pytest.mark.parametrize("code", [301, 302, 303, 307, 308])
    @pytest.mark.parametrize(
        "location",
        [
            "https://evil.invalid/steal",
            "http://ha.local:8123/downgrade",
            "file:///etc/passwd",
            "http://[::1",
            None,
        ],
    )
    def test_no_redirect_handler_blocks_all_redirect_codes_and_closes_response(
        self, code: int, location: str | None
    ) -> None:
        opener = ha_api._build_ha_opener(ssl.create_default_context())
        req = urllib.request.Request(
            "https://ha.local:8123/api/", headers={"Authorization": "Bearer secret_tok_123"}
        )
        fp = MagicMock()
        headers = http.client.HTTPMessage()
        if location is not None:
            headers["Location"] = location
        with pytest.raises(
            models.DeployRuntimeError, match=rf"unexpected redirect \({code}\)"
        ) as exc_info:
            opener.error("http", req, fp, code, "Redirect", headers)
        assert "secret_tok_123" not in str(exc_info.value)
        fp.close.assert_called_once()

    def test_ha_api_client_tls_context_enforces_min_version_and_wraps_ca_errors(
        self, tmp_path: Path
    ) -> None:
        captured: list[ssl.SSLContext] = []
        orig_build = ha_api._build_ha_opener

        def _capture(ctx: ssl.SSLContext) -> urllib.request.OpenerDirector:
            captured.append(ctx)
            return orig_build(ctx)

        with patch("tools._ha_deploy.ha_api._build_ha_opener", side_effect=_capture):
            client = ha_api.HaApiClient(
                models.HaApiConfig(origin="https://ha.local:8123", token="super_secret_tok")
            )
        assert len(captured) == 1
        assert captured[0].minimum_version == ssl.TLSVersion.TLSv1_2
        assert captured[0].verify_mode == ssl.CERT_REQUIRED
        assert captured[0].check_hostname is True
        assert "ha.local:8123" in repr(client)
        assert "super_secret_tok" not in repr(client)

        bad_ca = tmp_path / "corrupt.pem"
        bad_ca.write_text("not a valid certificate\n", encoding="utf-8")
        with pytest.raises(models.DeployRuntimeError, match="Failed to initialize TLS context"):
            ha_api.HaApiClient(
                models.HaApiConfig(
                    origin="https://ha.local:8123",
                    token="super_secret_tok",
                    ca_bundle=str(bad_ca),
                )
            )
        with pytest.raises(models.DeployRuntimeError, match="Failed to initialize TLS context"):
            ha_api.HaApiClient(
                models.HaApiConfig(
                    origin="https://ha.local:8123",
                    token="super_secret_tok",
                    ca_bundle=str(tmp_path / "missing.pem"),
                )
            )

    def test_ha_api_client_redacts_secrets_sanitizes_errors_and_validates_inputs(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        token = "tok_secret_9876543210+abc/def="
        api = ha_api.HaApiClient(models.HaApiConfig(origin="https://ha.local:8123", token=token))
        api._opener = MagicMock()

        # Secret echoed near the 200-char boundary is redacted BEFORE truncation, ANSI/newlines
        # are scrubbed, and the underlying HTTPError stream is always closed.
        echo_body = (
            b"\x1b[31m"
            + b"x" * 185
            + f"\nBearer {token} and urlencoded tok_secret_9876543210%2Babc%2Fdef%3D".encode()
        )
        fp = MagicMock()
        fp.read.return_value = echo_body
        err = urllib.error.HTTPError(
            "https://ha.local:8123/api/", 500, "Server Error", http.client.HTTPMessage(), fp
        )
        api._opener.open.side_effect = err
        with pytest.raises(models.DeployRuntimeError) as exc_info:
            api.check_api_root()
        msg = str(exc_info.value)
        assert "tok_secret_9876543210" not in msg
        assert "%2Babc" not in msg
        assert "***" in msg
        assert "\x1b[" not in msg
        assert "\n" not in msg
        fp.close.assert_called_once()

        # Errors during close() on a broken error stream are suppressed cleanly.
        broken_close_fp = MagicMock()
        broken_close_fp.read.side_effect = OSError("read boom")
        broken_close_fp.close.side_effect = OSError("close boom")
        broken_close_err = urllib.error.HTTPError(
            "https://ha.local:8123/api/",
            500,
            "Server Error",
            http.client.HTTPMessage(),
            broken_close_fp,
        )
        assert ha_api._safe_read_http_error(broken_close_err) == ""
        broken_close_fp.close.assert_called_once()

        # Transport errors echoing the token also redact it cleanly.
        api._opener.open.side_effect = urllib.error.URLError(f"proxy rejected Bearer {token}")
        with pytest.raises(models.DeployRuntimeError) as url_exc:
            api.check_api_root()
        assert token not in str(url_exc.value)
        assert "***" in str(url_exc.value)

        # Invalid paths and non-positive/non-finite timeouts are rejected before opening a socket.
        api._opener.open.reset_mock()
        api._opener.open.side_effect = None
        for bad_path in ("", "api/", "//evil.invalid/api/", "/api/\r\nX-Test: 1", "/api/ bad"):
            with pytest.raises(models.DeployConfigError, match="Invalid Home Assistant API path"):
                api._request("GET", bad_path)
        for bad_timeout in (0.0, -5.0, float("nan"), float("inf"), float("-inf"), True):
            with pytest.raises(models.DeployConfigError, match="finite positive"):
                api._request("GET", "/api/", timeout=bad_timeout)
        api._opener.open.assert_not_called()

        # Oversized JSON payloads fail explicitly instead of silently truncating to broken JSON.
        monkeypatch.setattr(ha_api, "_MAX_HA_RESPONSE_BYTES", 16)
        api._opener.open.return_value = _FakeHttpResponse(200, json.dumps({"message": "x" * 64}))
        with pytest.raises(models.DeployRuntimeError, match="exceeded maximum size"):
            api.check_api_root()

    def test_ha_api_client_json_parsing_and_shutdown_classification_edge_cases(self) -> None:
        api = ha_api.HaApiClient(
            models.HaApiConfig(origin="https://ha.local:8123", token="tok_123")
        )
        api._opener = MagicMock()

        # UTF-8 BOM, null fields, and non-string components do not turn into literal "None".
        api._opener.open.return_value = _FakeHttpResponse(
            200,
            "\ufeff"
            + json.dumps(
                {
                    "version": None,
                    "location_name": None,
                    "state": None,
                    "components": ["meltem_ventilation", None, 42, {"bad": True}],
                }
            ),
        )
        info = api.get_instance_info()
        assert info == models.HaInstanceInfo(
            version="",
            location_name="",
            state="",
            components=frozenset({"meltem_ventilation"}),
        )

        # check_config validates result values and strips whitespace-only errors.
        api._opener.open.return_value = _FakeHttpResponse(
            200, json.dumps({"result": "valid", "errors": "   "})
        )
        assert api.check_config() == (True, None)

        api._opener.open.return_value = _FakeHttpResponse(
            200, json.dumps({"result": "invalid", "errors": "  Invalid YAML\n"})
        )
        assert api.check_config() == (False, "Invalid YAML")

        api._opener.open.return_value = _FakeHttpResponse(
            200, json.dumps({"result": "invalid", "errors": ["err1"]})
        )
        assert api.check_config() == (False, "['err1']")

        api._opener.open.return_value = _FakeHttpResponse(200, json.dumps({"result": "unknown"}))
        with pytest.raises(models.DeployRuntimeError, match="unexpected payload"):
            api.check_config()

        # trigger_restart must NOT treat 401/500 bodies containing "eof"/"broken pipe" as shutdown.
        api._opener.open.side_effect = _http_error(
            "https://ha.local:8123/api/services/homeassistant/restart",
            401,
            "Unauthorized",
            b"unexpected eof in token",
        )
        with pytest.raises(models.DeployRuntimeError, match="HTTP 401"):
            api.trigger_restart()

        api._opener.open.side_effect = _http_error(
            "https://ha.local:8123/api/services/homeassistant/restart",
            500,
            "Server Error",
            b"broken pipe while validating",
        )
        with pytest.raises(models.DeployRuntimeError, match="HTTP 500"):
            api.trigger_restart()

        # Typed disconnect causes (even with empty/localized messages), SSL EOF strings,
        # and 503/504 return True; unrelated transport errors still re-raise.
        for shutdown_err in (
            http.client.RemoteDisconnected(""),
            urllib.error.URLError(ConnectionResetError(54, "Verbindung zurückgesetzt")),
            ssl.SSLError("EOF occurred in violation of protocol"),
            _http_error(
                "https://ha.local:8123/api/services/homeassistant/restart",
                503,
                "Service Unavailable",
            ),
            _http_error(
                "https://ha.local:8123/api/services/homeassistant/restart",
                504,
                "Gateway Timeout",
            ),
        ):
            api._opener.open.side_effect = shutdown_err
            assert api.trigger_restart() is True

        api._opener.open.side_effect = urllib.error.URLError("connection refused")
        with pytest.raises(models.DeployRuntimeError, match="connection refused"):
            api.trigger_restart()

    def test_filter_domain_log_lines_edge_cases(self) -> None:
        log = "\n".join(
            [
                "\ufeff\x1b[33m\x1b]8;;https://example.com\x072026-12-25 03:13:06.925+01:00 "
                "WARNING (MainThread) [custom_components.meltem_ventilation] BOM warning\x1b[0m",
                "2026-12-25 03:13:06.999 WARNING (MainThread) [homeassistant.components.other] "
                "Unrelated integration warning",
                "2026-12-25 03:13:07.000 ERROR (MainThread) [homeassistant.loader] "
                "We found a custom integration meltem_ventilation which has not been tested",
            ]
        )
        # Empty or whitespace-only domain never matches unrelated records.
        assert ha_api.filter_domain_log_lines(log, "") == []
        assert ha_api.filter_domain_log_lines(log, "   ") == []

        # Leading BOM + OSC escapes are stripped and only WARNING loader notices are suppressed.
        matched = ha_api.filter_domain_log_lines(log, "  Meltem_Ventilation ")
        assert len(matched) == 2
        assert "BOM warning" in matched[0]
        assert "\ufeff" not in matched[0]
        assert "\x1b" not in matched[0]
        assert "ERROR (MainThread) [homeassistant.loader]" in matched[1]

    def test_wait_for_ha_restart_validates_params_clamps_deadline_and_formats_timeout(self) -> None:
        api = MagicMock(spec=ha_api.HaApiClient)
        clock = _FakeClock()

        for bad_val in (0.0, -1.0, float("nan"), float("inf"), float("-inf"), True):
            with pytest.raises(models.DeployConfigError, match="timeout_seconds"):
                ha_api.wait_for_ha_restart(
                    api,
                    timeout_seconds=bad_val,
                    sleep_fn=clock.sleep,
                    monotonic_fn=clock.monotonic,
                )
            with pytest.raises(models.DeployConfigError, match="poll_interval"):
                ha_api.wait_for_ha_restart(
                    api,
                    timeout_seconds=5.0,
                    poll_interval=bad_val,
                    sleep_fn=clock.sleep,
                    monotonic_fn=clock.monotonic,
                )
        assert clock.sleeps == []
        api.get_instance_info.assert_not_called()

        # Sleep duration is clamped to the remaining deadline so total sleep never overshoots.
        api.get_instance_info.side_effect = models.DeployRuntimeError("Connection refused")
        clamp_clock = _FakeClock()
        with pytest.raises(models.DeployRuntimeError, match="Timed out after 2.5s"):
            ha_api.wait_for_ha_restart(
                api,
                timeout_seconds=2.5,
                poll_interval=2.0,
                saw_down=True,
                sleep_fn=clamp_clock.sleep,
                monotonic_fn=clamp_clock.monotonic,
            )
        assert clamp_clock.sleeps == [2.0, 0.5]
        assert clamp_clock.now == 2.5
        probe_timeouts = [call.kwargs["timeout"] for call in api.get_instance_info.call_args_list]
        assert all(0 < t <= 2.5 for t in probe_timeouts)

        # Sub-second timeout formats cleanly (0.5s, not 0s).
        api.get_instance_info.reset_mock()
        api.get_instance_info.side_effect = None
        api.get_instance_info.return_value = models.HaInstanceInfo(
            version="2026.12.3", location_name="Home", state="RUNNING", components=frozenset()
        )
        short_clock = _FakeClock()
        with pytest.raises(models.DeployRuntimeError, match="Timed out after 0.5s"):
            ha_api.wait_for_ha_restart(
                api,
                timeout_seconds=0.5,
                poll_interval=2.0,
                sleep_fn=short_clock.sleep,
                monotonic_fn=short_clock.monotonic,
            )
        assert short_clock.sleeps == [0.5]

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
            (["--timeout", "-1"], "finite positive"),
            (["--timeout", "nan"], "finite positive"),
            (["--timeout", "inf"], "finite positive"),
            (["--timeout=-inf"], "finite positive"),
            (["--timeout", "86401"], "must not exceed 86400"),
            (["--env-file", ""], "non-empty file path"),
            (["--env-file", "   "], "non-empty file path"),
            (["--env-file", "bad\x00.env"], "NUL byte"),
            (["--rollback", ""], "non-empty file path"),
            (["--rollback", "   "], "non-empty file path"),
            (["--rollback", "bad\x00.tar.gz"], "NUL byte"),
            (["--config-dir", ""], "non-empty path"),
            (["--config-dir", "   "], "non-empty path"),
            (["--config-dir", "/bad\x00dir"], "NUL byte"),
            (["--release", ""], "non-empty release tag"),
            (["--release", "   "], "non-empty release tag"),
            (["--release", "v6.0.2\x00"], "NUL byte"),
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

    def test_cli_exports_transport_dispatch_and_formatting_helpers(self, tmp_path: Path) -> None:
        assert set(cli.__all__) == {
            "DeployAction",
            "EffectiveDeployAction",
            "classify_action",
            "confirm_apply",
            "main",
            "perform_restart_and_verify",
        }

        local_cfg = models.DeployConfig(
            transport="local", config_dir=str(tmp_path), ssh=None, ha_api=None
        )
        assert isinstance(cli._create_transport(local_cfg), transports.LocalTransport)

        ssh_cfg = models.DeployConfig(
            transport="ssh",
            config_dir="/config",
            ssh=models.SshConfig(host="ha.local", port=22, user="root", config_dir="/config"),
            ha_api=None,
        )
        assert isinstance(cli._create_transport(ssh_cfg), transports.SshTransport)

        assert cli._format_archive_size(0) == "0 B"
        assert cli._format_archive_size(512) == "512 B"
        assert cli._format_archive_size(1024) == "1 KiB"
        assert cli._format_archive_size(3500) == "3 KiB"

        outside = tmp_path / "outside.tar.gz"
        repo = tmp_path / "repo"
        inside = repo / "tmp" / "backup.tar.gz"
        assert cli._format_display_path(inside, repo) == str(Path("tmp") / "backup.tar.gz")
        assert cli._format_display_path(outside, repo) == str(outside)

        assert cli._sanitize_backup_version(None) == "unknown"
        assert cli._sanitize_backup_version("...") == "unknown"
        assert cli._sanitize_backup_version("../../etc/passwd") == "etc_passwd"
        assert cli._sanitize_backup_version("6.1.0-rc.1") == "6.1.0-rc.1"
        long_ver = "1." + ("0" * 100)
        sanitized_long = cli._sanitize_backup_version(long_ver)
        assert len(sanitized_long) == cli._MAX_BACKUP_VERSION_LEN

    def test_confirm_apply_handles_missing_and_closed_stdin_and_answers(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", None)
        assert (
            cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=True)
            is True
        )
        with pytest.raises(models.DeployConfigError, match="interactive terminal"):
            cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=False)

        closed_stdin = MagicMock()
        closed_stdin.isatty.side_effect = ValueError("I/O operation on closed file")
        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", closed_stdin)
        with pytest.raises(models.DeployConfigError, match="interactive terminal"):
            cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=False)

        broken_stdin = MagicMock()
        broken_stdin.isatty.side_effect = OSError("bad fd")
        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", broken_stdin)
        with pytest.raises(models.DeployConfigError, match="interactive terminal"):
            cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=False)

        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", MagicMock(isatty=lambda: True))
        with patch("builtins.input", return_value=" YES ") as mock_input:
            assert (
                cli.confirm_apply(
                    "UPDATE\nFAKE",
                    "meltem_ventilation",
                    "\x1b[31m6.0.2\x1b[0m",
                    restart=False,
                    yes=False,
                )
                is True
            )
            prompt = mock_input.call_args.args[0]
            assert "\n" not in prompt
            assert "\x1b[" not in prompt
        with patch("builtins.input", return_value="maybe"):
            assert (
                cli.confirm_apply("UPDATE", "meltem_ventilation", "6.0.2", restart=False, yes=False)
                is False
            )

    def test_perform_restart_and_verify_validates_timeout_sanitizes_and_handles_edge_cases(
        self, capsys: pytest.CaptureFixture[str]
    ) -> None:
        transport = MagicMock()
        api = MagicMock(spec=ha_api.HaApiClient)

        for bad_timeout in (0.0, -5.0, float("nan"), float("inf"), float("-inf"), True, 86_401.0):
            with pytest.raises(models.DeployConfigError, match="timeout_seconds"):
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC,
                    api,
                    transport,
                    was_installed=True,
                    timeout_seconds=bad_timeout,
                )
        api.check_config.assert_not_called()
        transport.run_ha_cli.assert_not_called()

        # Invalid config with None / whitespace errors prints clean message (never literal "None").
        api.check_config.return_value = (False, None)
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=10.0
            )
            == 1
        )
        err = capsys.readouterr().err
        assert "no error details returned" in err
        assert "\nNone" not in err

        # Config check errors redact secrets and strip ANSI escapes.
        api.check_config.return_value = (False, "\x1b[31mBad token tok_secret_99\x1b[0m\r\n")
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC,
                api,
                transport,
                was_installed=True,
                timeout_seconds=10.0,
                secrets=("tok_secret_99",),
            )
            == 1
        )
        err = capsys.readouterr().err
        assert "tok_secret_99" not in err
        assert "\x1b[" not in err
        assert "Bad token ***" in err

        # Fractional timeout formats as 0.5s, missing version/state prints cleanly,
        # and >15 warning lines print omission summary while redacting secrets.
        api.check_config.return_value = (True, None)
        api.trigger_restart.return_value = True
        api.get_domain_error_lines.return_value = [
            f"2026-12-25 03:00:{idx:02d} WARNING meltem_ventilation tok_secret_99 line-{idx}"
            for idx in range(18)
        ]
        with patch(
            "tools._ha_deploy.cli.wait_for_ha_restart",
            return_value=models.HaInstanceInfo("", "Home", "", frozenset({"meltem_ventilation"})),
        ):
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC,
                    api,
                    transport,
                    was_installed=True,
                    timeout_seconds=0.5,
                    secrets=("tok_secret_99",),
                )
                == 0
            )
        out = capsys.readouterr().out
        assert "(timeout 0.5s)" in out
        assert "Home Assistant is back online (state=unknown)." in out
        assert "3 earlier line(s) omitted; showing last 15" in out
        assert "tok_secret_99" not in out
        assert "*** line-17" in out
        assert "line-2" not in out

        # Non-zero `ha core logs` fallback skips cleanly without raising.
        api.get_domain_error_lines.return_value = None
        transport.run_ha_cli.return_value = (1, "", "supervisor unavailable")
        with patch(
            "tools._ha_deploy.cli.wait_for_ha_restart",
            return_value=models.HaInstanceInfo(
                "2026.12.3", "Home", "RUNNING", frozenset({"meltem_ventilation"})
            ),
        ):
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=30.0
                )
                == 0
            )
        assert "Post-restart log check skipped" in capsys.readouterr().out

        # HA CLI fallback: whitespace-only stderr falls back to stdout, empty output prints rc,
        # missing CLI during restart reports clearly, and secrets/ANSI are sanitized.
        transport.run_ha_cli.side_effect = [
            (1, "\x1b[31mstdout error tok_secret_99\x1b[0m", "  \n")
        ]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC,
                None,
                transport,
                was_installed=True,
                timeout_seconds=30.0,
                secrets=("tok_secret_99",),
            )
            == 1
        )
        err = capsys.readouterr().err
        assert "stdout error ***" in err
        assert "tok_secret_99" not in err
        assert "\x1b[" not in err

        transport.run_ha_cli.side_effect = [(2, "", "   ")]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=30.0
            )
            == 1
        )
        assert "(exit code 2)" in capsys.readouterr().err

        transport.run_ha_cli.side_effect = [(0, "ok", ""), None]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=30.0
            )
            == 1
        )
        assert "'ha' CLI is no longer available" in capsys.readouterr().err

        transport.run_ha_cli.side_effect = [(0, "ok", ""), (3, "   ", "")]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=30.0
            )
            == 1
        )
        assert "(exit code 3)" in capsys.readouterr().err

        transport.run_ha_cli.side_effect = [(0, "ok", ""), (1, "restart stdout detail", " \t\n")]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=30.0
            )
            == 1
        )
        assert "restart stdout detail" in capsys.readouterr().err

    def test_main_redacts_secrets_sanitizes_plan_and_handles_backup_and_staging_failures(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        spec = _make_isolated_spec(tmp_path, version="6.0.2", min_ha_version="2026.12.3")
        ha_config = tmp_path / "ha_cfg"
        ha_config.mkdir()

        # Secrets from .env / shell / SSH config (including URL-encoded variants) never leak.
        env_file = tmp_path / "secrets.env"
        env_file.write_text(
            "DEPLOY_TRANSPORT=ssh\n"
            "SSH_HOST=ha.local\n"
            "SSH_PASSWORD=ssh_pw+secret/1\n"
            "HA_URL=https://ha.local:8123\n"
            "HA_TOKEN=ha_tok_secret_42\n"
            "GITHUB_TOKEN=ghp_secret_77\n",
            encoding="utf-8",
        )
        monkeypatch.setenv("GH_TOKEN", "gh_env_secret_88")

        with patch(
            "tools._ha_deploy.cli._prepare_source_payload",
            side_effect=models.DeployRuntimeError(
                "failed with ha_tok_secret_42, ssh_pw+secret/1, ssh_pw%2Bsecret%2F1, "
                "ghp_secret_77, gh_env_secret_88"
            ),
        ):
            assert cli.main(spec, ["--env-file", str(env_file)]) == 1
        err = capsys.readouterr().err
        for leaked in (
            "ha_tok_secret_42",
            "ssh_pw+secret/1",
            "ssh_pw%2Bsecret%2F1",
            "ghp_secret_77",
            "gh_env_secret_88",
        ):
            assert leaked not in err
        assert err.count("***") == 5

        # Whitespace-only SSH_PASSWORD does not corrupt spacing in error messages.
        monkeypatch.setenv("SSH_PASSWORD", "   ")
        with patch(
            "tools._ha_deploy.cli._prepare_source_payload",
            side_effect=models.DeployConfigError("bad config with   spaces"),
        ):
            assert cli.main(spec, ["--offline"]) == 2
        assert "bad config with   spaces" in capsys.readouterr().err
        monkeypatch.delenv("SSH_PASSWORD")

        # Plan summary sanitizes remote control/ANSI text and skips min-HA warning when satisfied.
        _make_integration_tree(
            ha_config / "custom_components" / "meltem_ventilation",
            version="6.0.1\x1b[31m\nAction      : FAKE",
        )
        env_local = tmp_path / "local.env"
        env_local.write_text(
            f"DEPLOY_TRANSPORT=local\n"
            f"HA_CONFIG_DIR={ha_config}\n"
            f"HA_URL=https://ha.local:8123\n"
            f"HA_TOKEN=tok_local_123\n",
            encoding="utf-8",
        )
        fake_api = MagicMock(spec=ha_api.HaApiClient)
        fake_api.check_api_root.return_value = "API running."
        fake_api.get_instance_info.return_value = models.HaInstanceInfo(
            version="2026.12.3",
            location_name="\x1b[32mMy Home\x1b[0m",
            state="RUNNING",
            components=frozenset({"meltem_ventilation"}),
        )
        with patch("tools._ha_deploy.cli.HaApiClient", return_value=fake_api):
            assert cli.main(spec, ["--env-file", str(env_local)]) == 0
        plan_out = capsys.readouterr().out
        assert "HA Instance : My Home v2026.12.3 (RUNNING, integration loaded)" in plan_out
        assert "older than minimum supported" not in plan_out
        assert "\x1b[" not in plan_out
        assert "\nAction      : FAKE" not in plan_out

        # Unexpandable ~ rollback path returns exit code 2 cleanly.
        with patch.object(Path, "expanduser", side_effect=RuntimeError("no home")):
            assert cli.main(spec, ["--offline", "--rollback", "~missing/backup.tar.gz"]) == 2
        assert "Could not expand --rollback" in capsys.readouterr().err

        # Offline dry run with >=1 KiB payload formats size in KiB.
        big_spec = _make_isolated_spec(
            tmp_path / "big",
            version="6.0.2",
            extra_files={"data.bin": "".join(f"{i:04x}" for i in range(4000))},
        )
        assert cli.main(big_spec, ["--offline"]) == 0
        assert "KiB compressed)." in capsys.readouterr().out

        # Missing manifest.json and packaging OSError produce clean config/runtime errors.
        payload = sources.prepare_local_payload(spec, skip_build_check=True)
        bad_payload = models.SourcePayload(
            source_kind="local",
            source_label="Local",
            version="6.0.2",
            domain="meltem_ventilation",
            root_dir=payload.root_dir,
            files={"__init__.py": payload.files["__init__.py"]},
        )
        with pytest.raises(models.DeployConfigError, match="missing manifest.json"):
            cli._build_archive_bytes(bad_payload)
        with (
            patch("tools._ha_deploy.cli.build_clean_tar_gz", side_effect=OSError("disk full")),
            pytest.raises(models.DeployRuntimeError, match="Failed to package"),
        ):
            cli._build_archive_bytes(payload)

        # Backup path avoids colliding with an existing file in the same UTC second.
        from datetime import UTC, datetime

        fixed_now = datetime(2026, 12, 26, 15, 0, 0, tzinfo=UTC)

        class _FixedDatetime:
            @staticmethod
            def now(tz: Any = None) -> datetime:
                del tz
                return fixed_now

        with patch("tools._ha_deploy.cli.datetime", _FixedDatetime):
            first_backup = cli._build_backup_path(spec, "6.0.1")
            first_backup.parent.mkdir(parents=True, exist_ok=True)
            first_backup.write_bytes(b"existing")
            second_backup = cli._build_backup_path(spec, "6.0.1")
            assert second_backup.name == "meltem_ventilation-v6.0.1-20261226T150000Z-1.tar.gz"

        with (
            patch.object(Path, "exists", side_effect=OSError("permission denied")),
            pytest.raises(models.DeployRuntimeError, match="Unable to access backup directory"),
        ):
            cli._build_backup_path(spec, "6.0.1")

        # Disappeared remote dir during backup warns and proceeds without recovery hint on error.
        with (
            patch.object(transports.LocalTransport, "backup_remote", return_value=False),
            patch.object(
                transports.LocalTransport,
                "deploy_archive",
                side_effect=models.DeployRuntimeError("swap failed"),
            ),
        ):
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
                == 1
            )
        captured = capsys.readouterr()
        assert "Remote directory disappeared before backup" in captured.out
        assert "Pre-deploy backup is saved" not in captured.err

        # Deploy failure, restart rc=1, and restart exception print backup recovery hint to stderr.
        with patch.object(
            transports.LocalTransport,
            "deploy_archive",
            side_effect=models.DeployRuntimeError("swap boom"),
        ):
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
                == 1
            )
        err = capsys.readouterr().err
        assert "Pre-deploy backup is saved at" in err
        assert "--rollback" in err
        assert "ERROR: swap boom" in err

        with patch("tools._ha_deploy.cli.perform_restart_and_verify", return_value=1):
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
                        "--restart",
                    ],
                )
                == 1
            )
        assert "Pre-deploy backup is saved at" in capsys.readouterr().err

        with patch(
            "tools._ha_deploy.cli.perform_restart_and_verify",
            side_effect=models.DeployRuntimeError("restart timeout"),
        ):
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
                        "--force",
                        "--restart",
                    ],
                )
                == 1
            )
        err = capsys.readouterr().err
        assert "Pre-deploy backup is saved at" in err
        assert "ERROR: restart timeout" in err

        # TemporaryDirectory creation and cleanup OSErrors are handled gracefully.
        with patch(
            "tools._ha_deploy.cli.tempfile.TemporaryDirectory",
            side_effect=OSError("no tmp space"),
        ):
            assert cli.main(spec, ["--offline"]) == 1
        assert "Failed to create temporary staging directory" in capsys.readouterr().err

        real_tmp = tmp_path / "manual_tmp"
        real_tmp.mkdir()
        fake_tmp_dir = MagicMock()
        fake_tmp_dir.name = str(real_tmp)
        fake_tmp_dir.cleanup.side_effect = OSError("locked")
        with patch("tools._ha_deploy.cli.tempfile.TemporaryDirectory", return_value=fake_tmp_dir):
            assert cli.main(spec, ["--offline"]) == 0
        assert "Could not remove temporary staging directory" in capsys.readouterr().err
