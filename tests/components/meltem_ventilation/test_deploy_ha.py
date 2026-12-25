"""Offline unit tests for tools/deploy_ha.py and tools/_ha_deploy/."""

from __future__ import annotations

import hashlib
import http.client
import io
import json
import shlex
import ssl
import stat
import subprocess
import sys
import tarfile
import urllib.error
import urllib.request
import zipfile
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock, patch

import pytest

from tools import deploy_ha
from tools._ha_deploy import archives, cli, config, ha_api, models, sources, transports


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


class _FakeHttpResponse:
    """Minimal context-manager HTTP response double for HaApiClient tests."""

    def __init__(self, status: int, text: str) -> None:
        self.status = status
        self._text = text

    def read(self, _size: int = -1) -> bytes:
        return self._text.encode("utf-8")

    def __enter__(self) -> _FakeHttpResponse:
        return self

    def __exit__(self, *args: object) -> None:
        return None


class TestEnvAndConfig:
    """Tests for .env parsing and deployment config validation."""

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

    def test_load_env_values_missing_explicit_file_raises(self, tmp_path: Path) -> None:
        with pytest.raises(models.DeployConfigError, match="does not exist"):
            config.load_env_values(tmp_path / "missing.env", explicit_env_file=True)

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
            }
        )
        assert cfg.transport == "ssh"
        assert cfg.ssh is not None
        assert cfg.ssh.host == "192.168.1.50"
        assert cfg.ssh.port == 2222
        assert cfg.ssh.key_path == str(key_file)
        assert cfg.ssh.strict_host_key_checking == "yes"
        assert cfg.ha_api is not None
        assert cfg.ha_api.origin == "https://ha.example.local:8123"
        assert cfg.ha_api.verify_tls is True
        assert cfg.ha_api.ca_bundle == str(ca_file)

    def test_build_deploy_config_supports_ha_url_and_ssh_host_fallback(self) -> None:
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
        assert cfg.ha_api is not None
        assert cfg.ha_api.origin == "http://192.168.1.20:8123"
        assert cfg.ha_api.verify_tls is False

    @pytest.mark.parametrize(
        ("env", "match"),
        [
            ({"DEPLOY_TRANSPORT": "ftp"}, "DEPLOY_TRANSPORT"),
            ({"DEPLOY_TRANSPORT": "local"}, "HA_CONFIG_DIR"),
            ({"SSH_HOST": "ha.local", "HA_CONFIG_DIR": "relative/path"}, "absolute POSIX"),
            ({"SSH_HOST": "ha.local", "SSH_USER": "-oProxyCommand=id"}, "SSH_USER"),
            ({"SSH_HOST": "ha.local", "SSH_STRICT_HOST_KEY_CHECKING": "no"}, "not permitted"),
            ({"SSH_HOST": "ha.local", "SSH_PORT": "99999"}, "1 to 65535"),
            ({"SSH_HOST": "ha.local", "HA_TOKEN": "bad token!"}, "HA_TOKEN"),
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
            ({"SSH_HOST": "192.168.1.50:2222"}, "without port"),
            ({"SSH_HOST": ":::"}, "without port"),
            ({"SSH_HOST": "[fd00::1"}, "valid hostname"),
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
        ],
    )
    def test_build_deploy_config_rejects_invalid_values(
        self, env: dict[str, str], match: str
    ) -> None:
        with pytest.raises(models.DeployConfigError, match=match):
            config.build_deploy_config(env)


class TestVersioningAndArchives:
    """Tests for version comparison, packaging filters, and archive extraction safety."""

    def test_compare_versions_handles_semver_prereleases_and_ha_betas(self, tmp_path: Path) -> None:
        assert config.compare_versions("6.0.2", "6.0.1") == 1
        assert config.compare_versions("6.0.2", "6.1.0") == -1
        assert config.compare_versions("6.1.0", "6.1.0-rc.1") == 1
        assert config.compare_versions("6.1.0-rc.10", "6.1.0-rc.2") == 1
        assert config.compare_versions("2026.12.3b1", "2026.12.3") == -1
        assert config.compare_versions("2026.4.0b1", "2026.12.3") == -1
        assert config.compare_versions("2026.12.10b0", "2026.12.3") == 1
        assert config.compare_versions("6.0.2", "6.0.2") == 0

        src_dir = _make_integration_tree(tmp_path / "src", version="6.0.2")
        files = archives.collect_directory_hashes(src_dir)
        payload = models.SourcePayload(
            source_kind="release",
            source_label="GitHub Release v6.0.2",
            version="6.0.2",
            domain="meltem_ventilation",
            root_dir=src_dir,
            files=files,
        )
        diff_changed = models.FileDiff(added=(), modified=("__init__.py",), removed=())
        diff_same = models.FileDiff(added=(), modified=(), removed=())

        assert (
            cli.classify_action(payload, models.RemoteState(False, None, {}), diff_changed)
            == "INSTALL"
        )
        assert (
            cli.classify_action(payload, models.RemoteState(True, "6.0.2", files), diff_same)
            == "UP-TO-DATE"
        )
        assert (
            cli.classify_action(payload, models.RemoteState(True, "6.0.1", {}), diff_changed)
            == "UPDATE"
        )
        assert (
            cli.classify_action(payload, models.RemoteState(True, "6.1.0", {}), diff_changed)
            == "DOWNGRADE"
        )
        assert (
            cli.classify_action(payload, models.RemoteState(True, "6.0.2", {}), diff_changed)
            == "SYNC"
        )

    def test_collect_directory_hashes_excludes_noise_and_rejects_symlinks(
        self, tmp_path: Path
    ) -> None:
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

        (src / "evil_link").symlink_to(src / "manifest.json")
        with pytest.raises(models.DeployConfigError, match="Symbolic link"):
            archives.collect_directory_hashes(src)

    def test_safe_extract_zip_blocks_traversal_symlinks_special_modes_and_bombs(
        self, tmp_path: Path
    ) -> None:
        bad_zip = tmp_path / "traversal.zip"
        with zipfile.ZipFile(bad_zip, "w") as zf:
            zf.writestr("../escape.txt", "boom")
        with pytest.raises(models.DeployRuntimeError, match="traversal"):
            archives.safe_extract_zip(bad_zip, tmp_path / "out1")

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

        corrupt_zip = tmp_path / "corrupt.zip"
        corrupt_zip.write_bytes(b"not-a-zip")
        with pytest.raises(models.DeployRuntimeError, match="Failed to extract zip"):
            archives.safe_extract_zip(corrupt_zip, tmp_path / "out5")

    def test_safe_extract_tar_blocks_traversal_symlinks_and_bombs(self, tmp_path: Path) -> None:
        buf = io.BytesIO()
        with tarfile.open(fileobj=buf, mode="w:gz") as tar:
            info = tarfile.TarInfo(name="../escape.txt")
            info.size = 4
            tar.addfile(info, io.BytesIO(b"boom"))
        with pytest.raises(models.DeployRuntimeError, match="traversal"):
            archives.safe_extract_tar(io.BytesIO(buf.getvalue()), tmp_path / "out1")

        buf_sym = io.BytesIO()
        with tarfile.open(fileobj=buf_sym, mode="w:gz") as tar:
            info = tarfile.TarInfo(name="link")
            info.type = tarfile.SYMTYPE
            info.linkname = "/etc/passwd"
            tar.addfile(info)
        with pytest.raises(models.DeployRuntimeError, match="symlink"):
            archives.safe_extract_tar(io.BytesIO(buf_sym.getvalue()), tmp_path / "out2")

        buf_count = io.BytesIO()
        with tarfile.open(fileobj=buf_count, mode="w:gz") as tar:
            for idx in range(3):
                info = tarfile.TarInfo(name=f"f{idx}.txt")
                info.size = 1
                tar.addfile(info, io.BytesIO(b"x"))
        with pytest.raises(models.DeployRuntimeError, match="maximum safe entry count"):
            archives.safe_extract_tar(
                io.BytesIO(buf_count.getvalue()), tmp_path / "out3", max_files=2
            )

        # Top-level symlinked source root must also be rejected.
        real_src = _make_integration_tree(tmp_path / "real_root")
        sym_root = tmp_path / "sym_root"
        sym_root.symlink_to(real_src)
        with pytest.raises(models.DeployConfigError, match="Symbolic link"):
            archives.collect_directory_hashes(sym_root)

        # DeploySpec validates domain and repo slugs.
        with pytest.raises(models.DeployConfigError, match="Invalid integration domain"):
            models.DeploySpec("bad-domain", "Bad", "owner/repo", "bad", "custom_components/bad")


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

        # Non-directory target file must be rejected cleanly.
        cc_dir = ha_config / "custom_components"
        cc_dir.mkdir()
        broken_file = cc_dir / "meltem_ventilation"
        broken_file.write_text("oops", encoding="utf-8")
        with pytest.raises(models.DeployRuntimeError, match="not a directory"):
            transport.inspect_remote("meltem_ventilation")
        broken_file.unlink()

        assert transport.inspect_remote("meltem_ventilation").installed is False

        # Install v1 atomically.
        tar_v1 = archives.build_clean_tar_gz(payload_v1.root_dir, payload_v1.files)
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

        # Backup v1 locally before updating to v2.
        backup_archive = backup_dir / "meltem_ventilation-v6.0.2.tar.gz"
        assert transport.backup_remote("meltem_ventilation", backup_archive) is True
        assert backup_archive.is_file()

        # Update to v2 with a different hashed chunk; old chunk must be deleted.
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
        assert "frontend/bundle/chunks/chunk-6.0.2.js" in state3.files

    def test_local_transport_atomic_swap_rollback_and_smb_rmtree_warning(
        self, tmp_path: Path, capsys: pytest.CaptureFixture[str]
    ) -> None:
        ha_config = tmp_path / "ha_config"
        target = _make_integration_tree(
            ha_config / "custom_components" / "meltem_ventilation", version="6.0.2"
        )
        staging = _make_integration_tree(ha_config / ".staging", version="6.1.0")
        prev = ha_config / ".prev"

        orig_rename = Path.rename

        def _failing_rename(self: Path, dest: Path) -> Path:
            if self == staging:
                raise OSError("simulated rename failure")
            return orig_rename(self, dest)

        with (
            patch.object(Path, "rename", _failing_rename),
            pytest.raises(
                models.DeployRuntimeError, match="previous integration directory was restored"
            ),
        ):
            transports.LocalTransport._atomic_swap_dirs(target, staging, prev)
        assert target.is_dir()
        assert (
            json.loads((target / "manifest.json").read_text(encoding="utf-8"))["version"] == "6.0.2"
        )

        # Post-swap rmtree failure (e.g. SMB handle lock) warns instead of crashing.
        with patch("tools._ha_deploy.transports.shutil.rmtree", side_effect=OSError("EBUSY")):
            transports.LocalTransport._atomic_swap_dirs(target, staging, prev)
        assert "WARNING: Deployed successfully, but could not remove" in capsys.readouterr().err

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

            src_v1 = _make_integration_tree(
                tmp_path / "src_v1",
                version="6.0.2",
                extra_files={"dir with spaces/file [1].txt": "hello\n"},
            )
            files_v1 = archives.collect_directory_hashes(src_v1)
            tar_v1 = archives.build_clean_tar_gz(src_v1, files_v1)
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
            (ha_config / "custom_components" / "meltem_ventilation" / "manifest.json").write_text(
                "{broken", encoding="utf-8"
            )
            broken = transport.inspect_remote("meltem_ventilation")
            assert broken.installed is True
            assert broken.version is None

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

    def test_ssh_transport_askpass_guards_and_backup_validation(self, tmp_path: Path) -> None:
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
            cmd: list[str], **kwargs: Any
        ) -> subprocess.CompletedProcess[bytes]:
            captured_cmd.extend(cmd)
            captured_env.update(kwargs["env"])
            assert kwargs["start_new_session"] is True
            askpass = Path(kwargs["env"]["SSH_ASKPASS"])
            assert askpass.is_file()
            yesno_res = real_run(
                [str(askpass), "Are you sure you want to continue connecting (yes/no)?"],
                env=kwargs["env"],
                capture_output=True,
                check=False,
            )
            assert yesno_res.returncode == 1
            pw_res = real_run(
                [str(askpass), "root@ha.local's password:"],
                env=kwargs["env"],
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

        # Backup tar containing a stray symlink is sanitized so --rollback remains extractable.
        sym_tar = io.BytesIO()
        with tarfile.open(fileobj=sym_tar, mode="w:gz") as tar:
            m_info = tarfile.TarInfo("manifest.json")
            m_data = b'{"domain":"meltem_ventilation","version":"6.0.2"}\n'
            m_info.size = len(m_data)
            tar.addfile(m_info, io.BytesIO(m_data))
            s_info = tarfile.TarInfo("stray_link")
            s_info.type = tarfile.SYMTYPE
            s_info.linkname = "/etc/passwd"
            tar.addfile(s_info)
        sanitized_backup = tmp_path / "sanitized.tar.gz"
        with patch.object(
            transport,
            "_run_ssh",
            return_value=subprocess.CompletedProcess(["ssh"], 0, sym_tar.getvalue(), b""),
        ):
            assert transport.backup_remote("meltem_ventilation", sanitized_backup) is True
        rb_clean = sources.prepare_rollback_payload(
            deploy_ha.SPEC, sanitized_backup, tmp_path / "rb_clean"
        )
        assert rb_clean.version == "6.0.2"
        assert "stray_link" not in rb_clean.files

        with pytest.raises(models.DeployRuntimeError) as exc_info:
            transport._check_ssh_rc(proc, "test")
        assert "super-secret-value" not in str(exc_info.value)
        assert "***" in str(exc_info.value)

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

    def test_ssh_transport_run_ha_cli_redacts_and_handles_ssh_errors(self) -> None:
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
        redirected = handler.redirect_request(
            req,
            None,
            302,
            "Found",
            {},
            "https://codeload.github.com/manndreas/meltem-ha/legacy.zip/v6.0.2",
        )
        assert redirected is not None
        assert not redirected.has_header("Authorization")

        with pytest.raises(models.DeployRuntimeError, match="untrusted or non-HTTPS"):
            handler.redirect_request(req, None, 302, "Found", {}, "http://github.com/downgrade")

        # GitHub opener must never include FileHandler or FTPHandler.
        opener = sources._build_github_opener()
        handler_names = {type(h).__name__ for h in getattr(opener, "handlers", ())}
        assert "FileHandler" not in handler_names
        assert "FTPHandler" not in handler_names

    def test_github_release_zipball_fallback_404_and_version_mismatch(self, tmp_path: Path) -> None:
        zipball = _build_release_zip(
            tmp_path / "zipball.zip", version="6.0.1", prefix="manndreas-meltem-ha-abc123/"
        )
        zipball_bytes = zipball.read_bytes()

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
            return zipball_bytes

        payload = sources.prepare_github_release_payload(
            deploy_ha.SPEC,
            "6.0.1",
            tmp_path / "extract",
            cache_dir=tmp_path / "cache",
            opener=_fake_opener,
        )
        assert payload.version == "6.0.1"

        def _not_found(req: urllib.request.Request, timeout: float) -> bytes:
            del timeout
            raise urllib.error.HTTPError(req.full_url, 404, "Not Found", {}, None)  # type: ignore[arg-type]

        with pytest.raises(models.DeployRuntimeError, match="was not found"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC, "v9.9.9", tmp_path / "ext404", opener=_not_found
            )

        bad_zip = _build_release_zip(tmp_path / "mismatch.zip", version="9.9.9")
        bad_bytes = bad_zip.read_bytes()

        def _bad_opener(req: urllib.request.Request, timeout: float) -> bytes:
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
            return bad_bytes

        with pytest.raises(models.DeployRuntimeError, match="integrity mismatch"):
            sources.prepare_github_release_payload(
                deploy_ha.SPEC,
                "v6.0.2",
                tmp_path / "extract_bad",
                cache_dir=tmp_path / "cache_bad",
                opener=_bad_opener,
            )

    def test_git_release_and_local_build_check_errors(self, tmp_path: Path) -> None:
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

        def _fake_run(cmd: list[str], **kwargs: Any) -> subprocess.CompletedProcess[Any]:
            del kwargs
            if cmd[:3] == ["git", "tag", "-l"]:
                return subprocess.CompletedProcess(
                    cmd, 0, "v6.2.0\nv6.10.0\nv6.11.0-rc.1\nv5.9.9\n", ""
                )
            if cmd[:3] == ["git", "rev-parse", "--verify"]:
                assert "refs/tags/v6.10.0^{commit}" in cmd
                return subprocess.CompletedProcess(cmd, 0, "deadbeef\n", "")
            if cmd[:3] == ["git", "archive", "--format=tar"]:
                assert "refs/tags/v6.10.0" in cmd
                return subprocess.CompletedProcess(cmd, 0, tar_bytes, b"")
            raise AssertionError(f"Unexpected git command: {cmd}")

        with patch("tools._ha_deploy.sources.subprocess.run", side_effect=_fake_run):
            payload = sources.prepare_git_release_payload(
                deploy_ha.SPEC, "latest", tmp_path / "git_extract", repo_root=tmp_path
            )
        assert payload.version == "6.10.0"
        assert payload.source_label == "Git tag v6.10.0"

        # Missing npm during bundle check raises a helpful DeployConfigError.
        with (
            patch("tools._ha_deploy.sources.subprocess.run", side_effect=FileNotFoundError),
            pytest.raises(models.DeployConfigError, match="not found on PATH"),
        ):
            sources.prepare_local_payload(deploy_ha.SPEC, repo_root=tmp_path / "fake_git")

        # Failed --build raises DeployRuntimeError.
        with (
            patch(
                "tools._ha_deploy.sources.subprocess.run",
                return_value=subprocess.CompletedProcess(["npm"], 1),
            ),
            pytest.raises(models.DeployRuntimeError, match="Frontend build failed"),
        ):
            sources.prepare_local_payload(
                deploy_ha.SPEC, repo_root=tmp_path / "fake_git", run_build=True
            )


class TestHaApiRestartLogsAndCli:
    """Tests for HaApiClient, restart waiting, log filtering, and CLI main() flows."""

    def test_filter_domain_log_lines_handles_loader_notice_info_and_tracebacks(self) -> None:
        log = "\n".join(
            [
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
            ]
        )
        lines = ha_api.filter_domain_log_lines(log, "meltem_ventilation")
        assert len(lines) == 2
        assert "Gateway read timed out" in lines[0]
        assert "Error doing job" in lines[1]
        assert "coordinator.py" in lines[1]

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

        api._opener.open.side_effect = urllib.error.HTTPError(
            "https://ha.local:8123/api/error_log", 404, "Not Found", http.client.HTTPMessage(), None
        )
        assert api.get_domain_error_lines("meltem_ventilation") is None

        api._opener.open.side_effect = urllib.error.HTTPError(
            "https://ha.local:8123/api/error_log", 410, "Gone", http.client.HTTPMessage(), None
        )
        assert api.get_domain_error_lines("meltem_ventilation") is None

        api._opener.open.side_effect = urllib.error.HTTPError(
            "https://ha.local:8123/api/error_log",
            500,
            "Server Error",
            http.client.HTTPMessage(),
            None,
        )
        with pytest.raises(models.DeployRuntimeError, match="HTTP 500"):
            api.get_domain_error_lines("meltem_ventilation")

    def test_ha_api_client_restart_states_and_error_handling(self) -> None:
        cfg = models.HaApiConfig(origin="https://ha.local:8123", token="tok_123")
        api = ha_api.HaApiClient(cfg)
        handler_names = {type(h).__name__ for h in getattr(api._opener, "handlers", ())}
        assert "FileHandler" not in handler_names
        assert "FTPHandler" not in handler_names

        responses: list[tuple[int, str] | Exception] = [
            (200, json.dumps({"message": "API running."})),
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
            http.client.RemoteDisconnected("Remote end closed connection without response"),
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
        info = api.get_instance_info()
        assert info.version == "2026.12.3"
        assert api.check_config() == (True, None)
        assert api.trigger_restart() is True

        now = [0.0]
        restarted = ha_api.wait_for_ha_restart(
            api,
            timeout_seconds=30.0,
            poll_interval=2.0,
            sleep_fn=lambda s: now.__setitem__(0, now[0] + s),
            monotonic_fn=lambda: now[0],
        )
        assert restarted.state == "RUNNING"
        assert "meltem_ventilation" in restarted.components

        with pytest.raises(models.DeployRuntimeError, match="HA_SCHEME=http"):
            api.check_api_root()
        with pytest.raises(models.DeployRuntimeError, match="non-JSON"):
            api.check_config()
        with pytest.raises(models.DeployRuntimeError, match="non-object"):
            api.check_config()

    def test_wait_for_ha_restart_never_leaves_running_raises(self) -> None:
        api = MagicMock(spec=ha_api.HaApiClient)
        api.get_instance_info.return_value = models.HaInstanceInfo(
            version="2026.12.3", location_name="Home", state="RUNNING", components=frozenset()
        )
        now = [0.0]
        with pytest.raises(models.DeployRuntimeError, match="never left RUNNING"):
            ha_api.wait_for_ha_restart(
                api,
                timeout_seconds=3.0,
                poll_interval=1.0,
                sleep_fn=lambda s: now.__setitem__(0, now[0] + s),
                monotonic_fn=lambda: now[0],
            )

        # If shutdown already occurred but HA stays unreachable, report come-back-online timeout.
        api.get_instance_info.side_effect = models.DeployRuntimeError("Connection refused")
        now[0] = 0.0
        with pytest.raises(models.DeployRuntimeError, match="come back online"):
            ha_api.wait_for_ha_restart(
                api,
                timeout_seconds=3.0,
                poll_interval=1.0,
                saw_down=True,
                sleep_fn=lambda s: now.__setitem__(0, now[0] + s),
                monotonic_fn=lambda: now[0],
            )

    def test_no_redirect_handler_blocks_token_leak(self) -> None:
        handler = ha_api.NoRedirectHandler()
        req = urllib.request.Request("https://ha.local:8123/api/")
        with pytest.raises(models.DeployRuntimeError, match="unexpected redirect"):
            handler.redirect_request(req, None, 302, "Found", {}, "https://evil.invalid/")

    def test_perform_restart_and_verify_api_and_cli_fallbacks(self) -> None:
        transport = MagicMock()
        api = MagicMock(spec=ha_api.HaApiClient)

        api.check_config.return_value = (False, "Invalid YAML")
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
            )
            == 1
        )
        api.trigger_restart.assert_not_called()

        api.check_config.return_value = (True, None)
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

            # Clean `ha core logs` fallback reports clean status.
            transport.run_ha_cli.return_value = (0, "", "")
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )

            # When both /api/error_log and `ha core logs` are unavailable or raise, skip cleanly.
            transport.run_ha_cli.return_value = None
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )
            transport.run_ha_cli.side_effect = models.DeployRuntimeError("ssh failed")
            assert (
                cli.perform_restart_and_verify(
                    deploy_ha.SPEC, api, transport, was_installed=True, timeout_seconds=60.0
                )
                == 0
            )
            transport.run_ha_cli.side_effect = None

        transport.run_ha_cli.return_value = (1, "", "bad config")
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=60.0
            )
            == 1
        )

        transport.run_ha_cli.side_effect = [(0, "ok", ""), (0, "restarted", "")]
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=True, timeout_seconds=200.0
            )
            == 0
        )
        assert transport.run_ha_cli.call_args.kwargs["timeout"] == 200.0

        transport.run_ha_cli.side_effect = None
        transport.run_ha_cli.return_value = None
        assert (
            cli.perform_restart_and_verify(
                deploy_ha.SPEC, None, transport, was_installed=False, timeout_seconds=60.0
            )
            == 0
        )

    def test_confirm_apply_tty_eof_and_abort(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr("tools._ha_deploy.cli.sys.stdin", MagicMock(isatty=lambda: False))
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
        "argv",
        [
            ["--yes"],
            ["--restart"],
            ["--force"],
            ["--offline", "--apply"],
            ["--release-source", "git"],
            ["--release", "--rollback", "foo.tar.gz"],
            ["--build", "--release"],
            ["--build", "--skip-build-check"],
            ["--timeout", "0"],
            ["--timeout", "nan"],
            ["--timeout", "inf"],
        ],
    )
    def test_main_rejects_invalid_flag_combinations(self, argv: list[str]) -> None:
        assert deploy_ha.main(argv) == 2

    def test_main_isolated_spec_dry_run_downgrade_apply_force_decline_and_interrupt(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        # Use an isolated tmp_path repo_root so tests never touch the developer's live .env.
        fake_repo = tmp_path / "repo"
        extra = {f"extra_{idx:02d}.py": f"v = {idx}\n" for idx in range(12)}
        _make_integration_tree(
            fake_repo / "custom_components" / "meltem_ventilation",
            version="6.0.2",
            extra_files=extra,
        )
        (fake_repo / "hacs.json").write_text(
            json.dumps({"homeassistant": "2026.12.3"}), encoding="utf-8"
        )
        spec = models.DeploySpec(
            domain="meltem_ventilation",
            display_name="Meltem Modbus",
            github_repo="manndreas/meltem-ha",
            release_asset_prefix="meltem-ha",
            source_relpath="custom_components/meltem_ventilation",
            repo_root=fake_repo,
        )
        ha_config = tmp_path / "ha_cfg"
        ha_config.mkdir()
        for var in ("HA_HOST", "HA_PORT", "HA_URL", "HA_TOKEN", "SSH_HOST", "SSH_PASSWORD"):
            monkeypatch.delenv(var, raising=False)

        assert cli.main(spec, ["--offline"]) == 0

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
        assert len(list(spec.backup_dir.glob("meltem_ventilation-v6.1.0-*.tar.gz"))) == 1

        # Re-running with --force uses REDEPLOY label cleanly.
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
                    "--yes",
                ],
            )
            == 0
        )
        assert "REDEPLOY" in capsys.readouterr().out

        # --build without configured frontend_build_cmd raises clean exit code 2.
        assert cli.main(spec, ["--offline", "--build"]) == 2

        # KeyboardInterrupt returns exit code 130 cleanly.
        with patch("tools._ha_deploy.cli._prepare_source_payload", side_effect=KeyboardInterrupt):
            assert cli.main(spec, ["--offline"]) == 130

    def test_direct_script_invocation_help(self) -> None:
        script_path = models.REPO_ROOT / "tools" / "deploy_ha.py"
        proc = subprocess.run(
            [sys.executable, str(script_path), "--help"],
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 0
        assert "Meltem Modbus" in proc.stdout
