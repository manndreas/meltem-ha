"""Offline tests for the local and SSH transports in tools/_ha_deploy/transports.py."""

from __future__ import annotations

import json
import os
import re
import shlex
import stat
import subprocess
import tarfile
from collections.abc import Callable
from pathlib import Path
from unittest.mock import patch

import pytest

from tools import deploy_ha
from tools._ha_deploy import archives, models, sources, transports

from ._deploy_helpers import (
    TarEntry,
    build_tar_bytes,
    make_blueprints_tree,
    make_integration_tree,
    scrub_deploy_env,
)


@pytest.fixture(autouse=True)
def _isolate_deploy_env(monkeypatch: pytest.MonkeyPatch) -> None:
    scrub_deploy_env(monkeypatch)


class TestLocalAndSshTransports:
    """Tests for LocalTransport and POSIX shell execution of SshTransport scripts."""

    def test_local_transport_install_update_backup_rollback_and_broken_install_repair(
        self, tmp_path: Path
    ) -> None:
        ha_config = tmp_path / "ha_config"
        ha_config.mkdir()
        backup_dir = tmp_path / "backups"

        repo_v1 = tmp_path / "repo_v1"
        make_integration_tree(repo_v1 / "custom_components" / "meltem_ventilation", version="6.0.2")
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
        make_integration_tree(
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
        target_dir = make_integration_tree(cc_dir / "meltem_ventilation", version="6.0.2")
        (target_dir / "manifest.json").write_bytes(b"\xff\xfe\xfd")
        assert transport.inspect_remote("meltem_ventilation").version is None

        # File count mismatch and manifest SHA mismatch fail cleanly and remove staging dir.
        src = make_integration_tree(tmp_path / "src", version="6.0.2")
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
        target = make_integration_tree(
            ha_config / "custom_components" / "meltem_ventilation", version="6.0.2"
        )
        staging = make_integration_tree(ha_config / ".staging", version="6.1.0")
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

            src_v1 = make_integration_tree(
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
        sym_tar = build_tar_bytes(
            [
                TarEntry(
                    "manifest.json",
                    b'{"domain":"meltem_ventilation","version":"6.0.2"}\n',
                ),
                TarEntry("stray_link", entry_type=tarfile.SYMTYPE, linkname="/etc/passwd"),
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
        make_integration_tree(
            ha_config / "custom_components" / "meltem_ventilation", version="6.0.2"
        )
        src_v2 = make_integration_tree(tmp_path / "src_v2", version="6.1.0")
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
        sym_tar = build_tar_bytes(
            [
                TarEntry(
                    "manifest.json",
                    b'{"domain":"meltem_ventilation","version":"6.0.2"}\n',
                ),
                TarEntry("bad_link", entry_type=tarfile.SYMTYPE, linkname="/etc/passwd"),
            ]
        )
        with (
            patch.object(transport, "_run_ssh", side_effect=_make_sh_runner()),
            pytest.raises(models.DeployRuntimeError, match="symlinks or special files"),
        ):
            transport.deploy_archive("meltem_ventilation", sym_tar, 1, "0" * 64)
        assert not list(ha_config.glob(".ha-deploy-staging-*"))

        src_v2 = make_integration_tree(tmp_path / "src_v2", version="6.1.0")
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
        target_dir = make_integration_tree(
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
        target = make_integration_tree(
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
        staging = make_integration_tree(ha_config / ".staging_fresh", version="6.1.0")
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
        existing_target = make_integration_tree(fresh_target, version="6.0.2")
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

    def test_subdir_blueprints_lifecycle_on_local_and_ssh_transports(self, tmp_path: Path) -> None:
        bp_rel = "blueprints/automation/meltem_ventilation"
        bp_src_v1 = make_blueprints_tree(tmp_path / "bp_v1", version="6.0.2")
        bp_files_v1 = archives.collect_directory_hashes(bp_src_v1)
        bp_tar_v1 = archives.build_clean_tar_gz(bp_src_v1, bp_files_v1)
        check_file = sorted(bp_files_v1)[0]

        bp_src_v2 = make_blueprints_tree(
            tmp_path / "bp_v2", version="6.1.0", extra_files={"extra.yaml": "blueprint:\n"}
        )
        (bp_src_v2 / "window_open_pause.yaml").unlink()
        bp_files_v2 = archives.collect_directory_hashes(bp_src_v2)
        bp_tar_v2 = archives.build_clean_tar_gz(bp_src_v2, bp_files_v2)
        check_file_v2 = sorted(bp_files_v2)[0]

        # LocalTransport: install, inspect, backup, update (removes stale blueprint), and guards.
        local_cfg = tmp_path / "local_ha"
        local_cfg.mkdir()
        local_t = transports.LocalTransport(str(local_cfg))
        assert local_t.inspect_subdir(bp_rel).installed is False
        assert local_t.backup_subdir(bp_rel, tmp_path / "none_bp.tar.gz") is False

        local_t.deploy_subdir_archive(
            bp_rel, bp_tar_v1, len(bp_files_v1), check_file, bp_files_v1[check_file]
        )
        state1 = local_t.inspect_subdir(bp_rel)
        assert state1.installed is True
        assert state1.files == bp_files_v1
        if os.name == "posix":
            expected_mode = 0o777 & ~transports._process_umask()
            assert stat.S_IMODE((local_cfg / bp_rel).stat().st_mode) == expected_mode

        bp_backup = tmp_path / "local_bp_backup.tar.gz"
        assert local_t.backup_subdir(bp_rel, bp_backup) is True
        assert bp_backup.is_file()

        local_t.deploy_subdir_archive(
            bp_rel, bp_tar_v2, len(bp_files_v2), check_file_v2, bp_files_v2[check_file_v2]
        )
        state2 = local_t.inspect_subdir(bp_rel)
        assert state2.files == bp_files_v2
        assert "window_open_pause.yaml" not in state2.files
        assert "extra.yaml" in state2.files

        # Empty blueprints dir skips creating an un-restorable backup archive.
        empty_bp = local_cfg / "blueprints" / "automation" / "empty_ns"
        empty_bp.mkdir(parents=True)
        assert (
            local_t.backup_subdir("blueprints/automation/empty_ns", tmp_path / "empty_bp_bk.tar.gz")
            is False
        )
        assert not (tmp_path / "empty_bp_bk.tar.gz").exists()

        # Ancestor symlink and invalid rel_subdir are rejected.
        outside = tmp_path / "outside_bp"
        outside.mkdir()
        (local_cfg / "blueprints" / "linked_parent").symlink_to(outside, target_is_directory=True)
        with pytest.raises(models.DeployRuntimeError, match="symlink parent"):
            local_t.inspect_subdir("blueprints/linked_parent/meltem_ventilation")
        for bad_subdir in ("", ".storage/foo", "blueprints/../etc", r"blueprints\a", "C:/bp"):
            with pytest.raises(models.DeployConfigError, match="Invalid target subdirectory"):
                local_t.inspect_subdir(bad_subdir)

        # SshTransport: execute generated POSIX scripts against /bin/sh for blueprints subdir.
        ssh_cfg_dir = tmp_path / "ssh_ha"
        ssh_cfg_dir.mkdir()
        ssh_t = transports.SshTransport(
            models.SshConfig(host="ha.local", port=22, user="root", config_dir=str(ssh_cfg_dir))
        )
        ssh_cmd = ssh_t._base_ssh_cmd()
        assert "ForwardAgent=no" in ssh_cmd
        assert "ForwardX11=no" in ssh_cmd
        assert "ClearAllForwardings=yes" in ssh_cmd

        captured_scripts: list[str] = []

        def _sh_runner(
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

        with patch.object(ssh_t, "_run_ssh", side_effect=_sh_runner):
            assert ssh_t.inspect_subdir(bp_rel).installed is False
            ssh_t.deploy_subdir_archive(
                bp_rel, bp_tar_v1, len(bp_files_v1), check_file, bp_files_v1[check_file]
            )
            # Verify SSH deploy script uses random-hex nonce for staging/prev directories.
            assert re.search(r'STAMP="\$\$-"[0-9]+-[0-9a-f]{12}', captured_scripts[-1])

            ssh_state1 = ssh_t.inspect_subdir(bp_rel)
            assert ssh_state1.installed is True
            assert ssh_state1.files == bp_files_v1

            ssh_bp_bk = tmp_path / "ssh_bp_backup.tar.gz"
            assert ssh_t.backup_subdir(bp_rel, ssh_bp_bk) is True
            assert ssh_bp_bk.is_file()

            ssh_t.deploy_subdir_archive(
                bp_rel, bp_tar_v2, len(bp_files_v2), check_file_v2, bp_files_v2[check_file_v2]
            )
            ssh_state2 = ssh_t.inspect_subdir(bp_rel)
            assert ssh_state2.files == bp_files_v2

            # Ancestor symlink is rejected by POSIX inspect script.
            (ssh_cfg_dir / "blueprints" / "sym_ancestor").symlink_to(
                outside, target_is_directory=True
            )
            with pytest.raises(models.DeployRuntimeError, match="ANCESTOR_IS_SYMLINK"):
                ssh_t.inspect_subdir("blueprints/sym_ancestor/meltem_ventilation")

        # ANSI escapes in SSH error output are scrubbed cleanly.
        ansi_proc = subprocess.CompletedProcess(
            ["ssh"], 1, b"", b"\x1b[31mRemote error\x1b[0m\x1b]0;spoof\x07"
        )
        with pytest.raises(models.DeployRuntimeError) as ansi_err:
            ssh_t._check_ssh_rc(ansi_proc, "test")
        assert "\x1b" not in str(ansi_err.value)
        assert "\x07" not in str(ansi_err.value)
        assert "Remote error" in str(ansi_err.value)

        # Additional LocalTransport defensive guards: symlink config_dir, non-dir parent,
        # bad check_file/check_sha256, oversized archive, symlink backup dest, and bad manifest.
        sym_cfg = tmp_path / "sym_ha_cfg"
        sym_cfg.symlink_to(local_cfg, target_is_directory=True)
        with pytest.raises(models.DeployConfigError, match="symbolic link is not allowed"):
            transports.LocalTransport(str(sym_cfg))

        (local_cfg / "not_a_dir_parent").write_text("file", encoding="utf-8")
        with pytest.raises(models.DeployRuntimeError, match="Parent path exists but is not"):
            local_t.inspect_subdir("not_a_dir_parent/child")

        for bad_check in ("", "../evil", r"a\b", "C:a"):
            with pytest.raises(models.DeployConfigError, match="Invalid check_file"):
                local_t.deploy_subdir_archive(bp_rel, bp_tar_v1, 1, bad_check, "abc")
        with pytest.raises(models.DeployConfigError, match="Invalid check_sha256"):
            local_t.deploy_subdir_archive(bp_rel, bp_tar_v1, 1, "away_mode.yaml", "  ")
        with (
            patch.object(transports, "MAX_ARCHIVE_BYTES", 4),
            pytest.raises(models.DeployRuntimeError, match="exceeds maximum allowed size"),
        ):
            local_t.deploy_subdir_archive(bp_rel, bp_tar_v1, 1, "away_mode.yaml", "abc")

        sym_dest = tmp_path / "sym_dest.tar.gz"
        sym_dest.symlink_to(bp_backup)
        with pytest.raises(models.DeployRuntimeError, match="symlink backup destination"):
            local_t.backup_subdir(bp_rel, sym_dest)

        # Oversized, symlinked, or non-regular manifest.json inspects safely as version=None.
        big_manifest = tmp_path / "big_manifest.json"
        big_manifest.write_bytes(b" " * (transports._MAX_MANIFEST_BYTES + 1))
        assert transports._read_optional_manifest_version(big_manifest) is None
        sym_manifest = tmp_path / "sym_manifest.json"
        sym_manifest.symlink_to(big_manifest)
        assert transports._read_optional_manifest_version(sym_manifest) is None
        dir_manifest = tmp_path / "dir_manifest"
        dir_manifest.mkdir()
        assert transports._read_optional_manifest_version(dir_manifest) is None


@pytest.mark.skipif(os.name != "posix", reason="POSIX permission semantics")
class TestDeployedDirMode:
    """Staged deployment directories inherit the replaced mode or follow the umask."""

    def test_process_umask_is_read_without_changing_it(self) -> None:
        before = os.umask(0o027)
        try:
            assert transports._process_umask() == 0o027
            assert transports._process_umask() == 0o027
        finally:
            os.umask(before)

    def test_first_deploy_follows_umask_and_keeps_owner_access(self, tmp_path: Path) -> None:
        before = os.umask(0o022)
        try:
            assert transports._deployed_dir_mode(tmp_path / "missing") == 0o755
            os.umask(0o077)
            assert transports._deployed_dir_mode(tmp_path / "missing") == 0o700
            os.umask(0o777)
            assert transports._deployed_dir_mode(tmp_path / "missing") == 0o700
        finally:
            os.umask(before)

    def test_replacement_preserves_existing_directory_mode(self, tmp_path: Path) -> None:
        existing = tmp_path / "existing"
        existing.mkdir()
        existing.chmod(0o750)
        assert transports._deployed_dir_mode(existing) == 0o750
        existing.chmod(0o500)
        assert transports._deployed_dir_mode(existing) == 0o700

    def test_symlink_target_is_ignored(self, tmp_path: Path) -> None:
        real = tmp_path / "real"
        real.mkdir()
        real.chmod(0o770)
        link = tmp_path / "link"
        link.symlink_to(real, target_is_directory=True)
        before = os.umask(0o022)
        try:
            assert transports._deployed_dir_mode(link) == 0o755
        finally:
            os.umask(before)
