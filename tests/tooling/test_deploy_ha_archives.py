"""Offline tests for version comparison and archive handling in tools/_ha_deploy."""

from __future__ import annotations

import gzip
import hashlib
import io
import os
import stat
import tarfile
import zipfile
from pathlib import Path
from unittest.mock import patch

import pytest

from tools._ha_deploy import archives, cli, config, models

from ._deploy_helpers import TarEntry, build_tar_bytes, make_integration_tree, scrub_deploy_env


@pytest.fixture(autouse=True)
def _isolate_deploy_env(monkeypatch: pytest.MonkeyPatch) -> None:
    scrub_deploy_env(monkeypatch)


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

        src_dir = make_integration_tree(tmp_path / "src", version="6.0.2")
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

        src = make_integration_tree(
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
            fifo_src = make_integration_tree(tmp_path / "fifo_src")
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

        src = make_integration_tree(tmp_path / "src", version="6.0.2")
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
        traversal = build_tar_bytes([TarEntry("../escape.txt", b"boom")])
        with pytest.raises(models.DeployRuntimeError, match="traversal"):
            archives.safe_extract_tar(io.BytesIO(traversal), tmp_path / "out1")

        win_trav = build_tar_bytes([TarEntry(r"..\escape.txt", b"boom")])
        with pytest.raises(models.DeployRuntimeError, match="traversal"):
            archives.safe_extract_tar(io.BytesIO(win_trav), tmp_path / "out_win_trav")

        abs_tar = build_tar_bytes([TarEntry("/etc/passwd", b"boom")])
        with pytest.raises(models.DeployRuntimeError, match="absolute path"):
            archives.safe_extract_tar(io.BytesIO(abs_tar), tmp_path / "out_abs")

        drive_tar = build_tar_bytes([TarEntry("./C:/evil.txt", b"boom")])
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

        sym_tar = build_tar_bytes(
            [TarEntry("link", entry_type=tarfile.SYMTYPE, linkname="/etc/passwd")]
        )
        with pytest.raises(models.DeployRuntimeError, match="symlink"):
            archives.safe_extract_tar(io.BytesIO(sym_tar), tmp_path / "out2")

        hard_tar = build_tar_bytes(
            [TarEntry("hard", entry_type=tarfile.LNKTYPE, linkname="manifest.json")]
        )
        with pytest.raises(models.DeployRuntimeError, match="symlink"):
            archives.safe_extract_tar(io.BytesIO(hard_tar), tmp_path / "out_hard")

        for special_entry in (
            TarEntry("pipe", entry_type=tarfile.FIFOTYPE),
            TarEntry(".", entry_type=tarfile.FIFOTYPE),
            TarEntry("null_dev", entry_type=tarfile.CHRTYPE),
            TarEntry("blk_dev", entry_type=tarfile.BLKTYPE),
        ):
            special_tar = build_tar_bytes([special_entry])
            with pytest.raises(models.DeployRuntimeError, match="special tar entry"):
                archives.safe_extract_tar(io.BytesIO(special_tar), tmp_path / "out_special")

        dot_reg_tar = build_tar_bytes([TarEntry(".", b"evil")])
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

        count_tar = build_tar_bytes([TarEntry(f"f{idx}.txt", b"x") for idx in range(3)])
        with pytest.raises(models.DeployRuntimeError, match="maximum safe entry count"):
            archives.safe_extract_tar(io.BytesIO(count_tar), tmp_path / "out3", max_files=2)

        dot_flood_tar = build_tar_bytes(
            [TarEntry(".", entry_type=tarfile.DIRTYPE) for _ in range(3)]
        )
        with pytest.raises(models.DeployRuntimeError, match="maximum safe entry count"):
            archives.safe_extract_tar(io.BytesIO(dot_flood_tar), tmp_path / "out_dots", max_files=2)

        size_tar = build_tar_bytes([TarEntry("big.bin", b"a" * 2048)])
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

        empty_tar = build_tar_bytes([])
        with pytest.raises(models.DeployRuntimeError, match="contains no entries"):
            archives.sanitize_and_validate_tar_gz_backup(empty_tar)

        mixed_tar = build_tar_bytes(
            [
                TarEntry("sub", entry_type=tarfile.DIRTYPE),
                TarEntry("sub/file.txt", b"hello"),
                TarEntry("sym", entry_type=tarfile.SYMTYPE, linkname="/etc/passwd"),
                TarEntry("hard", entry_type=tarfile.LNKTYPE, linkname="sub/file.txt"),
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
        specials_no_links = build_tar_bytes(
            [
                TarEntry(".", entry_type=tarfile.DIRTYPE),
                TarEntry("./manifest.json", b'{"version":"6.0.2"}\n'),
                TarEntry("./pipe", entry_type=tarfile.FIFOTYPE),
                TarEntry("./char_dev", entry_type=tarfile.CHRTYPE),
                TarEntry("./blk_dev", entry_type=tarfile.BLKTYPE),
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
            [TarEntry("sym", entry_type=tarfile.SYMTYPE, linkname="/etc/passwd")],
            [TarEntry("hard", entry_type=tarfile.LNKTYPE, linkname="manifest.json")],
            [TarEntry("pipe", entry_type=tarfile.FIFOTYPE)],
            [TarEntry(".", entry_type=tarfile.DIRTYPE)],
            [
                TarEntry(".", entry_type=tarfile.DIRTYPE),
                TarEntry("./sym", entry_type=tarfile.SYMTYPE, linkname="/etc/passwd"),
            ],
        ):
            with pytest.raises(models.DeployRuntimeError, match="no valid entries"):
                archives.sanitize_and_validate_tar_gz_backup(build_tar_bytes(all_stripped))

        # Traversal, absolute paths, Windows drives, and NUL bytes in backup members are rejected.
        for malicious_name, match in (
            ("../escape.txt", "traversal"),
            ("/etc/passwd", "absolute path"),
            ("C:/evil.txt", "absolute path"),
        ):
            bad_tar = build_tar_bytes([TarEntry(malicious_name, b"nope")])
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
        dot_reg_tar = build_tar_bytes([TarEntry(".", b"evil")])
        with pytest.raises(models.DeployRuntimeError, match="invalid path"):
            archives.sanitize_and_validate_tar_gz_backup(dot_reg_tar)

        # Excessive trailing zero-padding after the tar EOF block is rejected as a size bomb.
        import gzip

        raw_tar = build_tar_bytes([TarEntry("manifest.json", b"{}\n")], compress=False)
        padded_bomb = gzip.compress(raw_tar + b"\x00" * (1024 * 1024 + 65_536))
        with pytest.raises(models.DeployRuntimeError, match="maximum safe extracted size"):
            archives.sanitize_and_validate_tar_gz_backup(padded_bomb, max_bytes=4096)

        # Truncated gzip trailer or trailing shell/MOTD garbage fails validation.
        valid_tar = build_tar_bytes([TarEntry("manifest.json", b"{}\n")])
        with pytest.raises(models.DeployRuntimeError, match="valid gzipped tar"):
            archives.sanitize_and_validate_tar_gz_backup(valid_tar[:-4])
        with pytest.raises(models.DeployRuntimeError, match="valid gzipped tar"):
            archives.sanitize_and_validate_tar_gz_backup(valid_tar + b"Bye!\n")

        # Entry-count and extracted-size bomb limits are enforced on remote backup streams.
        many_tar = build_tar_bytes([TarEntry(f"f{i}.txt", b"x") for i in range(4)])
        with pytest.raises(models.DeployRuntimeError, match="maximum safe entry count"):
            archives.sanitize_and_validate_tar_gz_backup(many_tar, max_files=3)

        big_tar = build_tar_bytes([TarEntry("big.bin", b"a" * 2048)])
        with pytest.raises(models.DeployRuntimeError, match="maximum safe extracted size"):
            archives.sanitize_and_validate_tar_gz_backup(big_tar, max_bytes=1024)

        # Sanitized output extracts cleanly via safe_extract_tar.
        extract_dir = tmp_path / "sanitized_out"
        archives.safe_extract_tar(io.BytesIO(cleaned), extract_dir)
        assert (extract_dir / "manifest.json").read_text(
            encoding="utf-8"
        ) == '{"version":"6.0.2"}\n'

    def test_compression_ratio_guard_duplicates_control_chars_and_symlink_destinations(
        self, tmp_path: Path
    ) -> None:
        assert archives.MAX_COMPRESSION_RATIO == 100.0
        assert "MAX_COMPRESSION_RATIO" in archives.__all__

        # Invalid extraction limits (including max_compression_ratio) raise DeployConfigError.
        sample_zip = tmp_path / "sample.zip"
        with zipfile.ZipFile(sample_zip, "w") as zf:
            zf.writestr("a.txt", "ok")
        for bad_ratio in (0.0, -5.0, float("nan"), float("inf"), True):
            with pytest.raises(models.DeployConfigError, match="max_compression_ratio"):
                archives.safe_extract_zip(
                    sample_zip, tmp_path / "out_bad_ratio", max_compression_ratio=bad_ratio
                )
            with pytest.raises(models.DeployConfigError, match="max_compression_ratio"):
                archives.safe_extract_tar(
                    io.BytesIO(b""), tmp_path / "out_bad_ratio_tar", max_compression_ratio=bad_ratio
                )
            with pytest.raises(models.DeployConfigError, match="max_compression_ratio"):
                archives.sanitize_and_validate_tar_gz_backup(b"x", max_compression_ratio=bad_ratio)

        # ZIP-bomb (> 100:1 expansion over > 1 MiB) fails and removes partial output.
        ratio_zip = tmp_path / "ratio_bomb.zip"
        with zipfile.ZipFile(ratio_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("zeros.bin", b"\x00" * (2 * 1024 * 1024))
        out_ratio_zip = tmp_path / "out_ratio_zip"
        with pytest.raises(models.DeployRuntimeError, match="compression ratio"):
            archives.safe_extract_zip(ratio_zip, out_ratio_zip)
        assert not (out_ratio_zip / "zeros.bin").exists()

        # Small repetitive file (< 1 MiB) is not false-positived by ratio guard.
        small_rep_zip = tmp_path / "small_rep.zip"
        with zipfile.ZipFile(small_rep_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("small.bin", b"\x00" * 200_000)
        out_small = tmp_path / "out_small"
        archives.safe_extract_zip(small_rep_zip, out_small)
        assert (out_small / "small.bin").stat().st_size == 200_000

        # TAR.GZ compression-ratio bomb is rejected in both safe_extract_tar and backup sanitizer.
        ratio_tar = build_tar_bytes([TarEntry("zeros.bin", b"\x00" * (2 * 1024 * 1024))])
        out_ratio_tar = tmp_path / "out_ratio_tar"
        with pytest.raises(models.DeployRuntimeError, match="compression ratio"):
            archives.safe_extract_tar(io.BytesIO(ratio_tar), out_ratio_tar)
        assert not (out_ratio_tar / "zeros.bin").exists()
        with pytest.raises(models.DeployRuntimeError, match="compression ratio"):
            archives.sanitize_and_validate_tar_gz_backup(ratio_tar)

        # Trailing gzip bomb after a valid tar member is rejected by safe_extract_tar too.
        good_gz = build_tar_bytes([TarEntry("manifest.json", b"{}\n")])
        trailing_bomb = good_gz + gzip.compress(b"\x00" * (2 * 1024 * 1024))
        with pytest.raises(models.DeployRuntimeError, match="uncompressed stream"):
            archives.safe_extract_tar(io.BytesIO(trailing_bomb), tmp_path / "out_trailing")

        # Duplicate entries, control chars, inconsistent dir modes, and symlink destinations.
        dup_zip = tmp_path / "dup.zip"
        with (
            pytest.warns(UserWarning, match="Duplicate name"),
            zipfile.ZipFile(dup_zip, "w") as zf,
        ):
            zf.writestr("manifest.json", '{"v": 1}')
            zf.writestr("manifest.json", '{"v": 2}')
        with pytest.raises(models.DeployRuntimeError, match="duplicate file entry"):
            archives.safe_extract_zip(dup_zip, tmp_path / "out_dup_zip")

        dup_tar = build_tar_bytes(
            [TarEntry("manifest.json", b"1"), TarEntry("./manifest.json", b"2")]
        )
        with pytest.raises(models.DeployRuntimeError, match="duplicate file entry"):
            archives.safe_extract_tar(io.BytesIO(dup_tar), tmp_path / "out_dup_tar")
        with pytest.raises(models.DeployRuntimeError, match="duplicate file entry"):
            archives.sanitize_and_validate_tar_gz_backup(dup_tar)

        ctrl_zip = tmp_path / "ctrl.zip"
        with zipfile.ZipFile(ctrl_zip, "w") as zf:
            zf.writestr("bad\x1b[31m.txt", "boom")
        with pytest.raises(models.DeployRuntimeError, match="invalid control characters"):
            archives.safe_extract_zip(ctrl_zip, tmp_path / "out_ctrl")

        inconsistent_zip = tmp_path / "inconsistent.zip"
        with zipfile.ZipFile(inconsistent_zip, "w") as zf:
            info = zipfile.ZipInfo("spoofed")
            info.external_attr = (stat.S_IFDIR | 0o755) << 16
            zf.writestr(info, "data")
        with pytest.raises(models.DeployRuntimeError, match="inconsistent directory mode"):
            archives.safe_extract_zip(inconsistent_zip, tmp_path / "out_inconsistent")

        real_dest = tmp_path / "real_dest"
        real_dest.mkdir()
        sym_dest = tmp_path / "sym_dest"
        sym_dest.symlink_to(real_dest)
        with pytest.raises(models.DeployRuntimeError, match="symlink destination"):
            archives.safe_extract_zip(sample_zip, sym_dest)
        with pytest.raises(models.DeployRuntimeError, match="symlink destination"):
            archives.safe_extract_tar(io.BytesIO(good_gz), sym_dest)

        real_bk = tmp_path / "real_bk.tar.gz"
        real_bk.write_bytes(b"old")
        sym_bk = tmp_path / "sym_bk.tar.gz"
        sym_bk.symlink_to(real_bk)
        with pytest.raises(models.DeployRuntimeError, match="symlink backup destination"):
            archives.write_atomic_archive(sym_bk, b"new")

        # __MACOSX and uppercase .PYC/.PYO are excluded; symlink hacs.json is ignored.
        noisy = make_integration_tree(
            tmp_path / "noisy",
            extra_files={
                "__MACOSX/junk.py": "x",
                "UPPER.PYC": "x",
                "UPPER.PYO": "x",
            },
        )
        noisy_hashes = archives.collect_directory_hashes(noisy)
        assert not any("__MACOSX" in k or k.endswith((".PYC", ".PYO")) for k in noisy_hashes)

        hacs_repo = tmp_path / "hacs_sym_repo"
        hacs_repo.mkdir()
        outside_hacs = tmp_path / "outside_hacs.json"
        outside_hacs.write_text('{"homeassistant": "2026.12.3"}', encoding="utf-8")
        (hacs_repo / "hacs.json").symlink_to(outside_hacs)
        assert archives.read_min_ha_version(hacs_repo) is None
