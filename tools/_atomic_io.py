"""Stdlib-only atomic file write helpers shared across developer scripts."""

from __future__ import annotations

import contextlib
import os
import stat
import tempfile
from collections.abc import Callable
from pathlib import Path
from typing import IO

__all__ = [
    "write_bytes_atomic",
    "write_text_atomic",
]


def _reject_non_regular_target(path: Path) -> None:
    """Refuse to overwrite an existing symlink or non-regular file target."""
    try:
        st = os.lstat(path)
    except FileNotFoundError:
        return
    if stat.S_ISLNK(st.st_mode):
        raise OSError(f"Refusing to overwrite symlink target: {path}")
    if not stat.S_ISREG(st.st_mode):
        raise OSError(f"Refusing to overwrite non-regular target: {path}")


def _write_atomic[HandleT: IO[bytes] | IO[str]](
    path: Path,
    open_fd: Callable[[int], HandleT],
    write_data: Callable[[HandleT], object],
    *,
    prefix: str | None,
    suffix: str,
    fsync: bool,
) -> None:
    """Write via a same-directory ``mkstemp`` file and atomically replace ``path``."""
    _reject_non_regular_target(path)
    resolved_prefix = f".{path.name}." if prefix is None else prefix
    path.parent.mkdir(parents=True, exist_ok=True)
    part_path: Path | None = None
    try:
        # Use mkstemp directly so the temporary file stays owner-only (0600 on POSIX)
        # without widening permissions via chmod.
        fd, tmp_name = tempfile.mkstemp(
            prefix=resolved_prefix,
            suffix=suffix,
            dir=path.parent,
        )
        part_path = Path(tmp_name)
        try:
            handle = open_fd(fd)
        except BaseException:
            # Suppress EBADF when fdopen already closed fd before raising (e.g. LookupError).
            with contextlib.suppress(OSError):
                os.close(fd)
            raise
        with handle:
            write_data(handle)
            handle.flush()
            if fsync:
                os.fsync(handle.fileno())
        _reject_non_regular_target(path)
        part_path.replace(path)
        part_path = None
    finally:
        if part_path is not None:
            with contextlib.suppress(OSError):
                part_path.unlink(missing_ok=True)


def write_bytes_atomic(
    path: Path,
    data: bytes,
    *,
    prefix: str | None = None,
    suffix: str = ".tmp",
    fsync: bool = True,
) -> None:
    """Atomically write ``data`` to ``path`` via a sibling temporary file."""
    _write_atomic(
        path,
        lambda fd: os.fdopen(fd, "wb"),
        lambda handle: handle.write(data),
        prefix=prefix,
        suffix=suffix,
        fsync=fsync,
    )


def write_text_atomic(
    path: Path,
    content: str,
    *,
    encoding: str = "utf-8",
    newline: str | None = "\n",
    prefix: str | None = None,
    suffix: str = ".tmp",
    fsync: bool = True,
) -> None:
    """Atomically write ``content`` to ``path`` via a sibling temporary file."""
    _write_atomic(
        path,
        lambda fd: os.fdopen(fd, "w", encoding=encoding, newline=newline),
        lambda handle: handle.write(content),
        prefix=prefix,
        suffix=suffix,
        fsync=fsync,
    )
