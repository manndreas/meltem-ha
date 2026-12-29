"""Unit tests for the shared stdlib-only atomic file write helpers in ``tools._atomic_io``."""

from __future__ import annotations

import errno
import os
import stat
import tempfile
from pathlib import Path
from unittest.mock import patch

import pytest

from tools import _atomic_io
from tools._atomic_io import write_bytes_atomic, write_text_atomic


def test_write_bytes_atomic_creates_parents_overwrites_and_preserves_0600(
    tmp_path: Path,
) -> None:
    """Verify binary atomic writes create parent dirs, preserve 0600 mode, and honor fsync."""
    assert set(_atomic_io.__all__) == {"write_bytes_atomic", "write_text_atomic"}

    target = tmp_path / "nested" / "dir" / "payload.bin"
    payload = b"\x00\x01hello\r\n\xff"
    with patch("tools._atomic_io.os.fsync", wraps=os.fsync) as fsync_spy:
        write_bytes_atomic(target, payload)
    assert fsync_spy.call_count == 1
    assert target.read_bytes() == payload
    if os.name == "posix":
        assert stat.S_IMODE(target.stat().st_mode) == 0o600
    assert list(target.parent.iterdir()) == [target]

    # Overwriting an existing file replaces content cleanly and respects fsync=False.
    replacement = b"updated-binary-content"
    with patch("tools._atomic_io.os.fsync", wraps=os.fsync) as fsync_spy:
        write_bytes_atomic(target, replacement, fsync=False)
    assert fsync_spy.call_count == 0
    assert target.read_bytes() == replacement
    if os.name == "posix":
        assert stat.S_IMODE(target.stat().st_mode) == 0o600
    assert list(target.parent.iterdir()) == [target]


def test_write_text_atomic_newlines_encoding_and_custom_temp_naming(tmp_path: Path) -> None:
    """Verify text atomic writes enforce LF newlines, encoding, and prefix/suffix arguments."""
    target = tmp_path / "deep" / "output.txt"
    content = "first line\nsecond line\nairflow: 40 m³/h\n"

    mkstemp_calls: list[tuple[str | None, str | None, Path | None]] = []
    real_mkstemp = tempfile.mkstemp

    def _spy_mkstemp(
        suffix: str | None = None,
        prefix: str | None = None,
        dir: str | os.PathLike[str] | None = None,
        text: bool = False,
    ) -> tuple[int, str]:
        mkstemp_calls.append((prefix, suffix, Path(dir) if dir is not None else None))
        return real_mkstemp(suffix=suffix, prefix=prefix, dir=dir, text=text)

    with patch("tools._atomic_io.tempfile.mkstemp", side_effect=_spy_mkstemp):
        write_text_atomic(target, content)

    assert mkstemp_calls == [(f".{target.name}.", ".tmp", target.parent)]
    raw_bytes = target.read_bytes()
    assert b"\r\n" not in raw_bytes
    assert raw_bytes.decode("utf-8") == content
    if os.name == "posix":
        assert stat.S_IMODE(target.stat().st_mode) == 0o600
    assert list(target.parent.iterdir()) == [target]

    # Custom prefix, suffix, encoding, and CRLF newlines work when overwriting an existing file.
    mkstemp_calls.clear()
    with patch("tools._atomic_io.tempfile.mkstemp", side_effect=_spy_mkstemp):
        write_text_atomic(
            target,
            "caf\u00e9\nnext\n",
            encoding="latin-1",
            newline="\r\n",
            prefix=f"{target.name}.",
            suffix=".part",
        )

    assert mkstemp_calls == [(f"{target.name}.", ".part", target.parent)]
    assert target.read_bytes() == b"caf\xe9\r\nnext\r\n"
    assert list(target.parent.iterdir()) == [target]


def test_fdopen_failure_closes_raw_fd_and_cleans_temp_file(tmp_path: Path) -> None:
    """Verify fdopen errors close the raw descriptor and remove the temporary sibling."""
    target = tmp_path / "fdopen" / "data.bin"
    created: list[tuple[int, Path]] = []
    real_mkstemp = tempfile.mkstemp

    def _capture_mkstemp(
        suffix: str | None = None,
        prefix: str | None = None,
        dir: str | os.PathLike[str] | None = None,
        text: bool = False,
    ) -> tuple[int, str]:
        fd, name = real_mkstemp(suffix=suffix, prefix=prefix, dir=dir, text=text)
        created.append((fd, Path(name)))
        return fd, name

    with (
        patch("tools._atomic_io.tempfile.mkstemp", side_effect=_capture_mkstemp),
        patch("tools._atomic_io.os.fdopen", side_effect=OSError("fdopen failed")),
        patch("tools._atomic_io.os.close", wraps=os.close) as close_spy,
        pytest.raises(OSError, match="fdopen failed"),
    ):
        write_bytes_atomic(target, b"payload")

    assert len(created) == 1
    captured_fd, captured_tmp = created[0]
    close_spy.assert_called_once_with(captured_fd)
    with pytest.raises(OSError) as exc_info:
        os.fstat(captured_fd)
    assert exc_info.value.errno == errno.EBADF
    assert not captured_tmp.exists()
    assert list(target.parent.iterdir()) == []

    # Invalid encoding causes os.fdopen to close fd internally before raising LookupError;
    # the EBADF from our defensive os.close must be suppressed so LookupError propagates.
    existing = tmp_path / "encoding.txt"
    existing.write_text("original\n", encoding="utf-8")
    with pytest.raises(LookupError):
        write_text_atomic(existing, "replacement\n", encoding="no-such-encoding-test")
    assert existing.read_text(encoding="utf-8") == "original\n"
    assert list(tmp_path.glob("*encoding.txt*.tmp")) == []


def test_replace_oserror_and_keyboard_interrupt_preserve_target_and_clean_temp(
    tmp_path: Path,
) -> None:
    """Verify replace failures (OSError and KeyboardInterrupt) keep target intact and remove temps."""
    target = tmp_path / "state.txt"
    target.write_text("original\n", encoding="utf-8")

    with (
        patch.object(Path, "replace", side_effect=OSError("EXDEV")),
        pytest.raises(OSError, match="EXDEV"),
    ):
        write_text_atomic(target, "replacement\n")
    assert target.read_text(encoding="utf-8") == "original\n"
    assert list(tmp_path.iterdir()) == [target]

    # Patching os.replace also intercepts Path.replace cleanly.
    with (
        patch.object(os, "replace", side_effect=OSError("disk full")),
        pytest.raises(OSError, match="disk full"),
    ):
        write_bytes_atomic(target, b"replacement")
    assert target.read_text(encoding="utf-8") == "original\n"
    assert list(tmp_path.iterdir()) == [target]

    # KeyboardInterrupt cleans up custom-suffix temp files without modifying target.
    with (
        patch.object(Path, "replace", side_effect=KeyboardInterrupt),
        pytest.raises(KeyboardInterrupt),
    ):
        write_bytes_atomic(target, b"interrupted", prefix="state.", suffix=".part")
    assert target.read_text(encoding="utf-8") == "original\n"
    assert list(tmp_path.iterdir()) == [target]


def test_cleanup_unlink_oserror_is_suppressed_and_parent_error_propagates(
    tmp_path: Path,
) -> None:
    """Verify temp-file cleanup OSError does not mask the primary failure."""
    target = tmp_path / "keep.bin"
    target.write_bytes(b"keep")
    created_paths: list[Path] = []
    real_mkstemp = tempfile.mkstemp

    def _capture_mkstemp(
        suffix: str | None = None,
        prefix: str | None = None,
        dir: str | os.PathLike[str] | None = None,
        text: bool = False,
    ) -> tuple[int, str]:
        fd, name = real_mkstemp(suffix=suffix, prefix=prefix, dir=dir, text=text)
        created_paths.append(Path(name))
        return fd, name

    try:
        with (
            patch("tools._atomic_io.tempfile.mkstemp", side_effect=_capture_mkstemp),
            patch.object(Path, "replace", side_effect=OSError("replace failed")),
            patch.object(Path, "unlink", side_effect=OSError("unlink denied")),
            pytest.raises(OSError, match="replace failed"),
        ):
            write_bytes_atomic(target, b"new-bytes")
        assert target.read_bytes() == b"keep"
        assert len(created_paths) == 1
        assert created_paths[0].exists()
    finally:
        for leftover in created_paths:
            leftover.unlink(missing_ok=True)

    # Blocked parent directory raises OSError cleanly before temp-file creation.
    blocking_file = tmp_path / "not_a_dir"
    blocking_file.write_text("blocker", encoding="utf-8")
    with pytest.raises(OSError):
        write_bytes_atomic(blocking_file / "child.bin", b"data")


def test_atomic_writes_reject_symlinks_and_non_regular_targets(tmp_path: Path) -> None:
    """Verify atomic writers refuse live/dangling symlinks, directories, and TOCTOU symlinks."""
    directory_target = tmp_path / "target_dir"
    directory_target.mkdir()
    with pytest.raises(OSError, match="non-regular target"):
        write_bytes_atomic(directory_target, b"data")
    with pytest.raises(OSError, match="non-regular target"):
        write_text_atomic(directory_target, "data\n")
    assert directory_target.is_dir()
    assert list(tmp_path.glob("*.tmp")) == []

    if os.name != "posix":
        return

    real_file = tmp_path / "real.txt"
    real_file.write_text("original\n", encoding="utf-8")
    live_link = tmp_path / "live_link.txt"
    live_link.symlink_to(real_file)

    with pytest.raises(OSError, match="symlink target"):
        write_text_atomic(live_link, "overwrite\n")
    with pytest.raises(OSError, match="symlink target"):
        write_bytes_atomic(live_link, b"overwrite")
    assert live_link.is_symlink()
    assert real_file.read_text(encoding="utf-8") == "original\n"
    assert list(tmp_path.glob("*live_link*.tmp")) == []

    dangling_link = tmp_path / "dangling.bin"
    dangling_link.symlink_to(tmp_path / "missing_target.bin")
    with pytest.raises(OSError, match="symlink target"):
        write_bytes_atomic(dangling_link, b"payload")
    assert dangling_link.is_symlink()
    assert not (tmp_path / "missing_target.bin").exists()
    assert list(tmp_path.glob("*dangling*.tmp")) == []

    # Simulate a symlink appearing concurrently right before atomic replace.
    race_target = tmp_path / "race.txt"
    real_fsync = os.fsync

    def _plant_symlink_during_fsync(fd: int) -> None:
        real_fsync(fd)
        race_target.symlink_to(real_file)

    with (
        patch("tools._atomic_io.os.fsync", side_effect=_plant_symlink_during_fsync),
        pytest.raises(OSError, match="symlink target"),
    ):
        write_text_atomic(race_target, "raced\n")
    assert race_target.is_symlink()
    assert real_file.read_text(encoding="utf-8") == "original\n"
    assert list(tmp_path.glob("*race*.tmp")) == []
