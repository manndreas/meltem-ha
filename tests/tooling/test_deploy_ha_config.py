"""Offline tests for .env parsing, deploy models, and config validation (tools/_ha_deploy)."""

from __future__ import annotations

import errno
import os
import pprint
import sys
from collections.abc import Callable
from dataclasses import FrozenInstanceError, fields
from pathlib import Path
from typing import Any, cast
from unittest.mock import patch

import pytest

from tools import deploy_ha
from tools._ha_deploy import config, models

from ._deploy_helpers import make_isolated_spec, scrub_deploy_env


@pytest.fixture(autouse=True)
def _isolate_deploy_env(monkeypatch: pytest.MonkeyPatch) -> None:
    scrub_deploy_env(monkeypatch)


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

        spec = make_isolated_spec(tmp_path)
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

    def test_load_env_file_hardening_nofollow_fstat_permissions_size_and_control_chars(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        real_env = tmp_path / "real.env"
        real_env.write_text("SSH_HOST=ha.local\n", encoding="utf-8")
        real_env.chmod(0o600)

        # Symlinks (existing or dangling) are rejected for both optional and explicit env files.
        sym_env = tmp_path / "sym.env"
        sym_env.symlink_to(real_env)
        for explicit in (False, True):
            with pytest.raises(models.DeployConfigError, match="symbolic link"):
                config.load_env_values(sym_env, explicit_env_file=explicit, fallback_environ={})

        dangling_sym = tmp_path / "dangling.env"
        dangling_sym.symlink_to(tmp_path / "nonexistent.env")
        with pytest.raises(models.DeployConfigError, match="symbolic link"):
            config.load_env_values(dangling_sym, explicit_env_file=False, fallback_environ={})

        # Simulated TOCTOU symlink swap caught by O_NOFOLLOW ELOOP on os.open.
        with (
            patch(
                "tools._ha_deploy.config.os.open",
                side_effect=OSError(errno.ELOOP, "Too many levels of symbolic links"),
            ),
            pytest.raises(models.DeployConfigError, match="symbolic link"),
        ):
            config.load_env_values(real_env, explicit_env_file=True, fallback_environ={})

        # Non-regular files (directories and FIFOs) are rejected via fstat without blocking.
        dir_env = tmp_path / "env_dir"
        dir_env.mkdir()
        with pytest.raises(models.DeployConfigError, match="not a regular file"):
            config.load_env_values(dir_env, explicit_env_file=True, fallback_environ={})

        if hasattr(os, "mkfifo"):
            fifo_env = tmp_path / "fifo.env"
            os.mkfifo(fifo_env)
            with pytest.raises(models.DeployConfigError, match="not a regular file"):
                config.load_env_values(fifo_env, explicit_env_file=True, fallback_environ={})

        # Oversized (> 1 MiB) env files are rejected.
        huge_env = tmp_path / "huge.env"
        huge_env.write_bytes(b"A=" + b"x" * (1024 * 1024) + b"\n")
        huge_env.chmod(0o600)
        with pytest.raises(models.DeployConfigError, match="exceeds maximum allowed size"):
            config.load_env_values(huge_env, explicit_env_file=True, fallback_environ={})

        # World-writable env files (S_IWOTH) are rejected on POSIX, permitted on win32.
        world_writable = tmp_path / "ww.env"
        world_writable.write_text("SSH_HOST=ha.local\n", encoding="utf-8")
        world_writable.chmod(0o646)
        try:
            if sys.platform != "win32":
                with pytest.raises(models.DeployConfigError, match="world-writable"):
                    config.load_env_values(
                        world_writable, explicit_env_file=True, fallback_environ={}
                    )
            monkeypatch.setattr(sys, "platform", "win32")
            assert config.load_env_values(
                world_writable, explicit_env_file=True, fallback_environ={}
            ) == {"SSH_HOST": "ha.local"}
        finally:
            world_writable.chmod(0o600)
        monkeypatch.undo()

        # Control characters in .env lines or paths are rejected without leaking secret values.
        for bad_line in (
            "SSH_PASSWORD=top_secret\x00value",
            "SSH_PASSWORD=top_secret\x1b[31mvalue",
            "SSH_PASSWORD=top_secret\x7fvalue",
            "KEY=val1\x85OTHER=val2",
            "KEY=val\x0bnext",
            "# comment with \x1b escape\nKEY=ok",
            'KEY="val"#no-space-comment',
            "\ufeff\ufeffHA_HOST=ha.local",
        ):
            with pytest.raises(models.DeployConfigError) as exc_info:
                config.parse_env_text(bad_line)
            assert "top_secret" not in str(exc_info.value)

        with pytest.raises(models.DeployConfigError, match="control characters"):
            config.load_env_values(
                Path("/tmp/bad\n.env"), explicit_env_file=True, fallback_environ={}
            )

        # Newlines in SSH_PASSWORD and traversal/backslashes in SSH HA_CONFIG_DIR are rejected.
        with pytest.raises(models.DeployConfigError, match="newline"):
            config.build_deploy_config({"SSH_HOST": "ha.local", "SSH_PASSWORD": "pw\nnext"})
        for bad_remote_dir in ("/config/../etc", "/config/./sub", r"/config\sub"):
            with pytest.raises(models.DeployConfigError, match="backslashes"):
                config.build_deploy_config(
                    {"SSH_HOST": "ha.local", "HA_CONFIG_DIR": bad_remote_dir}
                )
        normalized_cfg = config.build_deploy_config(
            {"SSH_HOST": "ha.local", "HA_CONFIG_DIR": "//config///"}
        )
        assert normalized_cfg.config_dir == "/config"

    def test_blueprints_spec_and_model_invariants_and_env_example(self, tmp_path: Path) -> None:
        assert deploy_ha.SPEC.blueprints_relpath == "blueprints/automation/meltem_ventilation"

        for bad_bp in (
            "",
            "blueprints",
            "blueprints/automation",
            "custom_components/meltem_ventilation",
            "blueprints/automation/../evil",
            "blueprints/.hidden/meltem_ventilation",
            "blueprints/-flag/meltem_ventilation",
            r"blueprints\automation\meltem_ventilation",
            "blueprints/automation/meltem\x00",
            "C:/blueprints/automation/meltem",
        ):
            with pytest.raises(models.DeployConfigError, match="Invalid blueprints_relpath"):
                models.DeploySpec(
                    domain="meltem_ventilation",
                    display_name="Meltem Modbus",
                    github_repo="manndreas/meltem-ha",
                    release_asset_prefix="meltem-ha",
                    source_relpath="custom_components/meltem_ventilation",
                    blueprints_relpath=bad_bp,
                )

        # SourcePayload requires blueprints_dir and blueprint_files to be paired.
        bp_dir = tmp_path / "bp"
        bp_dir.mkdir()
        with pytest.raises(models.DeployConfigError, match="blueprints_dir and blueprint_files"):
            models.SourcePayload(
                source_kind="local",
                source_label="Local",
                version="6.0.2",
                domain="meltem_ventilation",
                root_dir=tmp_path,
                files={"manifest.json": "abc"},
                blueprints_dir=bp_dir,
                blueprint_files={},
            )
        with pytest.raises(models.DeployConfigError, match="blueprints_dir and blueprint_files"):
            models.SourcePayload(
                source_kind="local",
                source_label="Local",
                version="6.0.2",
                domain="meltem_ventilation",
                root_dir=tmp_path,
                files={"manifest.json": "abc"},
                blueprints_dir=None,
                blueprint_files={"away.yaml": "abc"},
            )

        # DeployPlan requires blueprints_remote and blueprints_diff to be paired.
        spec = make_isolated_spec(tmp_path)
        payload = models.SourcePayload(
            "local", "Local", "6.0.2", "meltem_ventilation", tmp_path, {"manifest.json": "abc"}
        )
        remote_empty = models.RemoteState(False, None, {})
        diff_empty = models.FileDiff((), (), ())
        with pytest.raises(models.DeployConfigError, match="blueprints_remote and blueprints_diff"):
            models.DeployPlan(
                spec,
                "local:/config",
                payload,
                remote_empty,
                diff_empty,
                "INSTALL",
                None,
                None,
                blueprints_remote=remote_empty,
                blueprints_diff=None,
            )

        # .env.example keeps deploy-only intro, includes security warnings, and parses cleanly.
        env_example = (models.REPO_ROOT / ".env.example").read_text(encoding="utf-8")
        assert "The integration itself and the test suite do not read this file." in env_example
        assert "chmod 600 .env" in env_example
        assert "world-writable" in env_example
        assert "cleartext" in env_example
        assert "--blueprints" in env_example
        parsed_example = config.parse_env_text(env_example)
        assert parsed_example["HA_CONFIG_DIR"] == "/config"
        assert parsed_example["HA_TOKEN"] == ""
