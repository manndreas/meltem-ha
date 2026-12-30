"""Directory hashing, manifest reading, deterministic packaging, and safe archive extraction."""

from __future__ import annotations

import contextlib
import gzip
import hashlib
import io
import json
import lzma
import math
import os
import re
import stat
import tarfile
import zipfile
import zlib
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from typing import IO, Final

from tools._atomic_io import write_bytes_atomic

from .models import (
    MAX_ARCHIVE_FILES,
    MAX_EXTRACTED_BYTES,
    REPO_ROOT,
    DeployConfigError,
    DeployRuntimeError,
    FileDiff,
)

MAX_COMPRESSION_RATIO: Final[float] = 100.0

__all__ = [
    "MAX_COMPRESSION_RATIO",
    "build_clean_tar_gz",
    "collect_directory_hashes",
    "compute_diff",
    "read_manifest",
    "read_min_ha_version",
    "safe_extract_tar",
    "safe_extract_zip",
    "sanitize_and_validate_tar_gz_backup",
    "write_atomic_archive",
]

_EXCLUDED_DIR_NAMES: Final[frozenset[str]] = frozenset({"__pycache__", "__MACOSX"})
_EXCLUDED_FILE_NAMES: Final[frozenset[str]] = frozenset({".DS_Store", "Thumbs.db"})
_EXCLUDED_SUFFIXES: Final[frozenset[str]] = frozenset({".pyc", ".pyo"})
_WINDOWS_DRIVE_PREFIX_RE: Final = re.compile(r"^[A-Za-z]:")
# ASCII C0, DEL, and C1 control ranges (blocks NUL crashes and terminal escape injection).
_CONTROL_CHAR_RE: Final = re.compile(r"[\x00-\x1f\x7f-\x9f]")
_STREAM_CHUNK_SIZE: Final[int] = 65_536
_MIB: Final[int] = 1024 * 1024
# Only enforce compression ratio once decompressed bytes exceed 1 MiB so tiny repetitive files pass.
_RATIO_CHECK_MIN_BYTES: Final[int] = _MIB
_TAR_HEADER_OVERHEAD_PER_ENTRY: Final[int] = 2048
_TAR_TRAILER_SLACK_BYTES: Final[int] = 65_536
_O_NOFOLLOW: Final[int] = getattr(os, "O_NOFOLLOW", 0)


def _format_byte_limit(max_bytes: int) -> str:
    if max_bytes >= _MIB and max_bytes % _MIB == 0:
        return f"{max_bytes // _MIB} MiB"
    return f"{max_bytes} bytes"


def _validate_extraction_limits(
    *, max_files: int, max_bytes: int, max_compression_ratio: float
) -> None:
    if isinstance(max_files, bool) or max_files < 1:
        raise DeployConfigError(f"max_files must be a positive integer, got {max_files!r}.")
    if isinstance(max_bytes, bool) or max_bytes < 1:
        raise DeployConfigError(f"max_bytes must be a positive integer, got {max_bytes!r}.")
    if (
        isinstance(max_compression_ratio, bool)
        or not math.isfinite(max_compression_ratio)
        or max_compression_ratio <= 0
    ):
        raise DeployConfigError(
            f"max_compression_ratio must be a finite positive number, got {max_compression_ratio!r}."
        )


def _max_tar_stream_bytes(
    *,
    max_files: int,
    max_bytes: int,
    archive_size: int,
    max_compression_ratio: float,
) -> int:
    structural_cap = (
        max_bytes + max_files * _TAR_HEADER_OVERHEAD_PER_ENTRY + _TAR_TRAILER_SLACK_BYTES
    )
    if archive_size <= 0:
        return structural_cap
    ratio_cap = max(_RATIO_CHECK_MIN_BYTES, int(archive_size * max_compression_ratio))
    return min(structural_cap, ratio_cap)


def _measure_tar_stream_size(tar_stream: IO[bytes] | Path) -> int:
    if isinstance(tar_stream, Path):
        return max(1, tar_stream.stat().st_size)
    if isinstance(tar_stream, io.BytesIO):
        with tar_stream.getbuffer() as view:
            return max(1, view.nbytes - tar_stream.tell())
    try:
        if tar_stream.seekable():
            pos = tar_stream.tell()
            end = tar_stream.seek(0, io.SEEK_END)
            tar_stream.seek(pos, io.SEEK_SET)
            return max(1, end - pos)
    except OSError, ValueError:
        return 0
    return 0


@dataclass(slots=True)
class _ExtractionTracker:
    """Tracks bounded entry count, extracted bytes, compression ratio, and duplicate targets."""

    max_files: int
    max_bytes: int
    compressed_size: int = 0
    max_compression_ratio: float = MAX_COMPRESSION_RATIO
    ratio_min_bytes: int = _RATIO_CHECK_MIN_BYTES
    entries: int = 0
    total_bytes: int = 0
    seen_files: set[Path] = field(default_factory=set)

    def __post_init__(self) -> None:
        _validate_extraction_limits(
            max_files=self.max_files,
            max_bytes=self.max_bytes,
            max_compression_ratio=self.max_compression_ratio,
        )

    def count_entry(self) -> None:
        self.entries += 1
        if self.entries > self.max_files:
            raise DeployRuntimeError(
                f"Archive exceeds maximum safe entry count ({self.max_files})."
            )

    def register_file(self, key: Path, *, member_name: str) -> None:
        if key in self.seen_files:
            raise DeployRuntimeError(f"Refusing archive with duplicate file entry: {member_name!r}")
        self.seen_files.add(key)

    def check_size_budget(self, expected_size: int) -> None:
        if expected_size < 0:
            raise DeployRuntimeError(f"Archive entry has invalid negative size ({expected_size}).")
        if self.total_bytes + expected_size > self.max_bytes:
            raise DeployRuntimeError(
                f"Archive exceeds maximum safe extracted size "
                f"({_format_byte_limit(self.max_bytes)})."
            )

    def add_bytes(self, count: int) -> None:
        self.total_bytes += count
        if self.total_bytes > self.max_bytes:
            raise DeployRuntimeError(
                f"Archive exceeds maximum safe extracted size "
                f"({_format_byte_limit(self.max_bytes)})."
            )
        if (
            self.compressed_size > 0
            and self.total_bytes >= self.ratio_min_bytes
            and self.total_bytes > self.compressed_size * self.max_compression_ratio
        ):
            raise DeployRuntimeError(
                f"Archive exceeds maximum safe compression ratio "
                f"({self.max_compression_ratio:g}:1)."
            )

    def copy_file(self, src: IO[bytes], target: Path, *, member_name: str) -> None:
        self.register_file(target, member_name=member_name)
        target.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
        # O_CREAT | O_EXCL | O_NOFOLLOW blocks symlink races and pre-existing file clobbering.
        fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | _O_NOFOLLOW, 0o600)
        try:
            with os.fdopen(fd, "wb") as dst:
                while True:
                    remaining = self.max_bytes - self.total_bytes
                    chunk = src.read(min(_STREAM_CHUNK_SIZE, remaining + 1))
                    if not chunk:
                        break
                    self.add_bytes(len(chunk))
                    dst.write(chunk)
        except BaseException:
            with contextlib.suppress(OSError):
                target.unlink(missing_ok=True)
            raise


def _is_excluded_path(rel_path: Path) -> bool:
    if any(part in _EXCLUDED_DIR_NAMES for part in rel_path.parts[:-1]):
        return True
    name = rel_path.name
    return (
        name in _EXCLUDED_FILE_NAMES
        or name.startswith("._")
        or rel_path.suffix.lower() in _EXCLUDED_SUFFIXES
    )


def _raise_walk_error(err: OSError) -> None:
    raise err


def _hash_regular_file(file_path: Path) -> str:
    fd = os.open(file_path, os.O_RDONLY | _O_NOFOLLOW)
    with os.fdopen(fd, "rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def collect_directory_hashes(root: Path, *, allow_symlinks: bool = False) -> dict[str, str]:
    """Collect relative POSIX paths -> SHA-256 hex digests, rejecting symlinks by default."""
    if root.is_symlink() and not allow_symlinks:
        raise DeployConfigError(f"Symbolic link not allowed in deploy source: {root}")
    if not root.is_dir():
        raise DeployConfigError(f"Source directory does not exist: {root}")
    hashes: dict[str, str] = {}
    # Path.walk(follow_symlinks=False) places directory symlinks in filenames, not dirnames.
    for current, dirnames, filenames in root.walk(
        on_error=_raise_walk_error, follow_symlinks=False
    ):
        dirnames[:] = sorted(d for d in dirnames if d not in _EXCLUDED_DIR_NAMES)
        for filename in sorted(filenames):
            file_path = current / filename
            if file_path.is_symlink():
                if allow_symlinks:
                    hashes[file_path.relative_to(root).as_posix()] = "symlink"
                    continue
                raise DeployConfigError(f"Symbolic link not allowed in deploy source: {file_path}")
            rel = file_path.relative_to(root)
            if _is_excluded_path(rel):
                continue
            if not file_path.is_file():
                if allow_symlinks:
                    continue
                raise DeployConfigError(f"Unsupported non-regular file in source: {file_path}")
            hashes[rel.as_posix()] = _hash_regular_file(file_path)
    return hashes


def read_manifest(root: Path) -> dict[str, object]:
    """Read and validate ``manifest.json`` inside an integration directory."""
    manifest_path = root / "manifest.json"
    if manifest_path.is_symlink():
        raise DeployConfigError(f"Symbolic link not allowed in deploy source: {manifest_path}")
    if not manifest_path.is_file():
        raise DeployConfigError(f"Missing manifest.json in {root}")
    try:
        raw: object = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError) as err:
        raise DeployConfigError(f"Invalid JSON in {manifest_path}: {err}") from err
    except OSError as err:
        raise DeployConfigError(f"Failed to read {manifest_path}: {err}") from err
    if not isinstance(raw, dict):
        raise DeployConfigError(f"Expected JSON object in {manifest_path}")
    data: dict[str, object] = {str(key): value for key, value in raw.items()}
    return data


def read_min_ha_version(repo_root: Path = REPO_ROOT) -> str | None:
    """Read minimum Home Assistant version from ``hacs.json`` when available."""
    hacs_path = repo_root / "hacs.json"
    if hacs_path.is_symlink() or not hacs_path.is_file():
        return None
    try:
        data = json.loads(hacs_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError, UnicodeDecodeError, OSError:
        return None
    if not isinstance(data, dict):
        return None
    version = data.get("homeassistant")
    if isinstance(version, str) and not _CONTROL_CHAR_RE.search(version):
        cleaned = version.strip()
        return cleaned or None
    return None


def _make_clean_tarinfo(
    name: str, *, entry_type: bytes, mode: int, size: int = 0
) -> tarfile.TarInfo:
    info = tarfile.TarInfo(name=name)
    info.type = entry_type
    info.size = size
    info.mode = mode
    info.mtime = 0
    info.uid = 0
    info.gid = 0
    info.uname = ""
    info.gname = ""
    return info


def _validate_source_relpath(rel_posix: str) -> PurePosixPath:
    if _CONTROL_CHAR_RE.search(rel_posix) or "\\" in rel_posix:
        raise DeployConfigError(f"Invalid relative source path: {rel_posix!r}")
    if rel_posix.startswith("/") or _WINDOWS_DRIVE_PREFIX_RE.match(rel_posix):
        raise DeployConfigError(f"Invalid relative source path: {rel_posix!r}")
    rel = PurePosixPath(rel_posix)
    if (
        not rel.parts
        or rel == PurePosixPath(".")
        or any(part == ".." or _WINDOWS_DRIVE_PREFIX_RE.match(part) for part in rel.parts)
    ):
        raise DeployConfigError(f"Invalid relative source path: {rel_posix!r}")
    return rel


def _normalize_source_paths(files: Mapping[str, str]) -> list[PurePosixPath]:
    seen_files: set[str] = set()
    normalized: list[PurePosixPath] = []
    for rel_posix in files:
        rel = _validate_source_relpath(rel_posix)
        canonical = rel.as_posix()
        if canonical in seen_files:
            raise DeployConfigError(f"Duplicate normalized source path: {rel_posix!r}")
        seen_files.add(canonical)
        normalized.append(rel)
    normalized.sort(key=PurePosixPath.as_posix)
    return normalized


def build_clean_tar_gz(root: Path, files: Mapping[str, str]) -> bytes:
    """Build a deterministic gzipped tar archive containing only the verified source files."""
    if root.is_symlink():
        raise DeployConfigError(f"Symbolic link not allowed in deploy source: {root}")
    if not root.is_dir():
        raise DeployConfigError(f"Source directory does not exist: {root}")
    root_resolved = root.resolve()
    normalized_paths = _normalize_source_paths(files)

    buffer = io.BytesIO()
    with (
        gzip.GzipFile(filename="", mode="wb", fileobj=buffer, mtime=0) as gz,
        tarfile.open(fileobj=gz, mode="w", format=tarfile.PAX_FORMAT) as tar,
    ):
        seen_dirs: set[str] = set()
        for rel in normalized_paths:
            parts = rel.parts
            for depth in range(1, len(parts)):
                parent = "/".join(parts[:depth])
                if parent not in seen_dirs:
                    dir_path = root_resolved.joinpath(*parts[:depth])
                    if dir_path.is_symlink():
                        raise DeployConfigError(
                            f"Symbolic link not allowed in deploy source: {dir_path}"
                        )
                    tar.addfile(_make_clean_tarinfo(parent, entry_type=tarfile.DIRTYPE, mode=0o755))
                    seen_dirs.add(parent)
            file_path = root_resolved.joinpath(*parts)
            if file_path.is_symlink():
                raise DeployConfigError(f"Symbolic link not allowed in deploy source: {file_path}")
            if not file_path.exists():
                raise DeployConfigError(f"Source file does not exist: {file_path}")
            resolved_file = file_path.resolve()
            if not resolved_file.is_relative_to(root_resolved) or not resolved_file.is_file():
                raise DeployConfigError(f"Unsupported non-regular file in source: {file_path}")
            fd = os.open(resolved_file, os.O_RDONLY | _O_NOFOLLOW)
            with os.fdopen(fd, "rb") as src_handle:
                size = os.fstat(src_handle.fileno()).st_size
                tar.addfile(
                    _make_clean_tarinfo(
                        rel.as_posix(), entry_type=tarfile.REGTYPE, mode=0o644, size=size
                    ),
                    src_handle,
                )
    return buffer.getvalue()


def compute_diff(local_files: Mapping[str, str], remote_files: Mapping[str, str]) -> FileDiff:
    """Compute added, modified, and removed relative paths between source and remote."""
    local_keys = local_files.keys()
    remote_keys = remote_files.keys()
    added = tuple(sorted(local_keys - remote_keys))
    removed = tuple(sorted(remote_keys - local_keys))
    modified = tuple(
        sorted(key for key in (local_keys & remote_keys) if local_files[key] != remote_files[key])
    )
    return FileDiff(added=added, modified=modified, removed=removed)


def _normalize_safe_archive_path(member_name: str) -> PurePosixPath | None:
    """Validate and normalize an archive member path, returning None for the archive root '.'."""
    if "\x00" in member_name:
        raise DeployRuntimeError(f"Refusing archive entry containing NUL byte: {member_name!r}")
    if _CONTROL_CHAR_RE.search(member_name):
        raise DeployRuntimeError(
            f"Refusing archive entry with invalid control characters: {member_name!r}"
        )
    normalized = member_name.replace("\\", "/")
    if normalized.startswith("/") or _WINDOWS_DRIVE_PREFIX_RE.match(normalized):
        raise DeployRuntimeError(f"Refusing archive with absolute path: {member_name!r}")
    rel = PurePosixPath(normalized)
    if any(part == ".." for part in rel.parts):
        raise DeployRuntimeError(f"Refusing archive with path traversal: {member_name!r}")
    if any(_WINDOWS_DRIVE_PREFIX_RE.match(part) for part in rel.parts):
        raise DeployRuntimeError(f"Refusing archive with absolute path: {member_name!r}")
    if not rel.parts or rel == PurePosixPath("."):
        return None
    return rel


def _resolve_safe_member_target(
    dest_resolved: Path, member_name: str, *, is_symlink: bool
) -> Path | None:
    if is_symlink:
        raise DeployRuntimeError(
            f"Refusing archive containing symlink or hardlink: {member_name!r}"
        )
    rel = _normalize_safe_archive_path(member_name)
    if rel is None:
        return None
    target = (dest_resolved / Path(*rel.parts)).resolve()
    if target == dest_resolved or not target.is_relative_to(dest_resolved):
        raise DeployRuntimeError(f"Archive entry escapes target directory: {member_name!r}")
    return target


def _extract_zip_entry(
    zf: zipfile.ZipFile,
    info: zipfile.ZipInfo,
    dest_resolved: Path,
    tracker: _ExtractionTracker,
) -> None:
    mode = (info.external_attr >> 16) & 0o170000
    target = _resolve_safe_member_target(
        dest_resolved, info.filename, is_symlink=(mode == stat.S_IFLNK)
    )
    if mode not in {0, stat.S_IFREG, stat.S_IFDIR}:
        raise DeployRuntimeError(
            f"Refusing archive entry with unsupported Unix file mode: {info.filename!r}"
        )
    tracker.count_entry()
    is_dir_name = info.is_dir() or info.filename.endswith("\\")
    if target is None:
        if mode == stat.S_IFREG or not is_dir_name:
            raise DeployRuntimeError(f"Refusing archive entry with invalid path: {info.filename!r}")
        return
    if (mode == stat.S_IFDIR and not is_dir_name) or (mode == stat.S_IFREG and is_dir_name):
        raise DeployRuntimeError(
            f"Refusing archive entry with inconsistent directory mode: {info.filename!r}"
        )
    if is_dir_name:
        target.mkdir(mode=0o755, parents=True, exist_ok=True)
        return
    tracker.check_size_budget(info.file_size)
    with zf.open(info, "r") as src:
        tracker.copy_file(src, target, member_name=info.filename)


def safe_extract_zip(
    zip_path: Path,
    destination: Path,
    *,
    max_files: int = MAX_ARCHIVE_FILES,
    max_bytes: int = MAX_EXTRACTED_BYTES,
    max_compression_ratio: float = MAX_COMPRESSION_RATIO,
) -> None:
    """Safely extract a zip archive rejecting Zip-Slip, symlinks, special modes, and bombs."""
    _validate_extraction_limits(
        max_files=max_files,
        max_bytes=max_bytes,
        max_compression_ratio=max_compression_ratio,
    )
    if destination.is_symlink():
        raise DeployRuntimeError(f"Refusing to extract into symlink destination: {destination}")
    dest_resolved = destination.resolve()
    try:
        archive_size = max(1, zip_path.stat().st_size)
        tracker = _ExtractionTracker(
            max_files=max_files,
            max_bytes=max_bytes,
            compressed_size=archive_size,
            max_compression_ratio=max_compression_ratio,
        )
        with zipfile.ZipFile(zip_path, "r") as zf:
            for info in zf.infolist():
                _extract_zip_entry(zf, info, dest_resolved, tracker)
    except DeployRuntimeError:
        raise
    except (
        zipfile.BadZipFile,
        zlib.error,
        EOFError,
        OSError,
        NotImplementedError,
        RuntimeError,
    ) as err:
        raise DeployRuntimeError(f"Failed to extract zip archive {zip_path.name}: {err}") from err


def _drain_gzip_stream(gz: gzip.GzipFile, *, max_stream_bytes: int) -> None:
    """Read a GzipFile to EOF so trailing frames, CRC32, and ISIZE are verified within bounds."""
    while gz.read(_STREAM_CHUNK_SIZE):
        if gz.tell() > max_stream_bytes:
            raise DeployRuntimeError(
                "Archive gzip stream exceeds maximum safe extracted size (uncompressed stream limit)."
            )


def _extract_tar_members(
    tar: tarfile.TarFile, dest_resolved: Path, tracker: _ExtractionTracker
) -> None:
    for member in tar:
        target = _resolve_safe_member_target(
            dest_resolved, member.name, is_symlink=(member.issym() or member.islnk())
        )
        if not (member.isdir() or member.isreg()):
            raise DeployRuntimeError(f"Refusing special tar entry: {member.name!r}")
        if member.isdir() and member.size != 0:
            raise DeployRuntimeError(
                f"Refusing tar directory entry with non-zero size: {member.name!r}"
            )
        tracker.count_entry()
        if target is None:
            if not member.isdir():
                raise DeployRuntimeError(
                    f"Refusing archive entry with invalid path: {member.name!r}"
                )
            continue
        if member.isdir():
            target.mkdir(mode=0o755, parents=True, exist_ok=True)
            continue
        tracker.check_size_budget(member.size)
        extracted = tar.extractfile(member)
        if extracted is None:
            raise DeployRuntimeError(f"Unable to read tar file entry: {member.name!r}")
        with extracted:
            tracker.copy_file(extracted, target, member_name=member.name)


def safe_extract_tar(
    tar_stream: IO[bytes] | Path,
    destination: Path,
    *,
    max_files: int = MAX_ARCHIVE_FILES,
    max_bytes: int = MAX_EXTRACTED_BYTES,
    max_compression_ratio: float = MAX_COMPRESSION_RATIO,
) -> None:
    """Safely extract a tar/tar.gz archive rejecting traversal, symlinks, special files, and bombs."""
    _validate_extraction_limits(
        max_files=max_files,
        max_bytes=max_bytes,
        max_compression_ratio=max_compression_ratio,
    )
    if destination.is_symlink():
        raise DeployRuntimeError(f"Refusing to extract into symlink destination: {destination}")
    dest_resolved = destination.resolve()
    try:
        archive_size = _measure_tar_stream_size(tar_stream)
        tracker = _ExtractionTracker(
            max_files=max_files,
            max_bytes=max_bytes,
            compressed_size=archive_size,
            max_compression_ratio=max_compression_ratio,
        )
        tar_ctx = (
            tarfile.open(tar_stream, "r:*")
            if isinstance(tar_stream, Path)
            else tarfile.open(fileobj=tar_stream, mode="r:*")
        )
        with tar_ctx as tar:
            _extract_tar_members(tar, dest_resolved, tracker)
            if isinstance(tar.fileobj, gzip.GzipFile):
                _drain_gzip_stream(
                    tar.fileobj,
                    max_stream_bytes=_max_tar_stream_bytes(
                        max_files=max_files,
                        max_bytes=max_bytes,
                        archive_size=archive_size,
                        max_compression_ratio=max_compression_ratio,
                    ),
                )
    except DeployRuntimeError:
        raise
    except (tarfile.TarError, zlib.error, lzma.LZMAError, EOFError, OSError) as err:
        raise DeployRuntimeError(f"Failed to extract tar archive: {err}") from err


def write_atomic_archive(destination: Path, archive_bytes: bytes) -> None:
    """Atomically write an archive with ``0600`` permissions via a unique ``.part`` sibling."""
    if destination.is_symlink():
        raise DeployRuntimeError(f"Refusing to overwrite symlink backup destination: {destination}")
    try:
        write_bytes_atomic(
            destination,
            archive_bytes,
            prefix=f"{destination.name}.",
            suffix=".part",
        )
    except OSError as err:
        raise DeployRuntimeError(f"Failed to write backup archive {destination}: {err}") from err


def _read_bounded_member_bytes(src: IO[bytes], tracker: _ExtractionTracker) -> bytes:
    chunks: list[bytes] = []
    while chunk := src.read(_STREAM_CHUNK_SIZE):
        tracker.add_bytes(len(chunk))
        chunks.append(chunk)
    return b"".join(chunks)


def _sanitize_tar_member(
    tar: tarfile.TarFile,
    out_tar: tarfile.TarFile,
    member: tarfile.TarInfo,
    tracker: _ExtractionTracker,
) -> bool:
    """Validate and copy a single regular/directory member, returning True if written."""
    tracker.count_entry()
    rel = _normalize_safe_archive_path(member.name)
    tracker.check_size_budget(member.size)
    if not member.isreg() and member.size != 0:
        raise DeployRuntimeError(
            f"Refusing non-regular tar entry with non-zero size: {member.name!r}"
        )
    if not (member.isreg() or member.isdir()):
        return False
    if rel is None:
        if not member.isdir():
            raise DeployRuntimeError(f"Refusing archive entry with invalid path: {member.name!r}")
        return False
    clean_name = rel.as_posix()
    if member.isdir():
        out_tar.addfile(_make_clean_tarinfo(clean_name, entry_type=tarfile.DIRTYPE, mode=0o755))
        return True
    tracker.register_file(Path(clean_name), member_name=member.name)
    extracted = tar.extractfile(member)
    if extracted is None:
        raise DeployRuntimeError(f"Unable to read tar file entry: {member.name!r}")
    with extracted:
        data = _read_bounded_member_bytes(extracted, tracker)
    out_tar.addfile(
        _make_clean_tarinfo(clean_name, entry_type=tarfile.REGTYPE, mode=0o644, size=len(data)),
        io.BytesIO(data),
    )
    return True


def sanitize_and_validate_tar_gz_backup(
    archive_bytes: bytes,
    *,
    max_files: int = MAX_ARCHIVE_FILES,
    max_bytes: int = MAX_EXTRACTED_BYTES,
    max_compression_ratio: float = MAX_COMPRESSION_RATIO,
) -> bytes:
    """Validate a gzipped tar backup stream and strip links/special files so --rollback works."""
    _validate_extraction_limits(
        max_files=max_files,
        max_bytes=max_bytes,
        max_compression_ratio=max_compression_ratio,
    )
    if not archive_bytes:
        raise DeployRuntimeError("Remote backup stream was empty.")
    tracker = _ExtractionTracker(
        max_files=max_files,
        max_bytes=max_bytes,
        compressed_size=len(archive_bytes),
        max_compression_ratio=max_compression_ratio,
    )
    cleaned = io.BytesIO()
    total_entries = 0
    kept_entries = 0
    try:
        with (
            gzip.GzipFile(fileobj=io.BytesIO(archive_bytes), mode="rb") as gz_in,
            gzip.GzipFile(filename="", mode="wb", fileobj=cleaned, mtime=0) as gz_out,
            tarfile.open(fileobj=gz_out, mode="w", format=tarfile.PAX_FORMAT) as out_tar,
        ):
            with tarfile.open(fileobj=gz_in, mode="r|") as tar:
                for member in tar:
                    total_entries += 1
                    if _sanitize_tar_member(tar, out_tar, member, tracker):
                        kept_entries += 1
            # Drain remaining padding bytes so GzipFile verifies the CRC32/ISIZE trailer within bounds.
            _drain_gzip_stream(
                gz_in,
                max_stream_bytes=_max_tar_stream_bytes(
                    max_files=max_files,
                    max_bytes=max_bytes,
                    archive_size=len(archive_bytes),
                    max_compression_ratio=max_compression_ratio,
                ),
            )
    except DeployRuntimeError:
        raise
    except (tarfile.TarError, zlib.error, EOFError, OSError) as err:
        raise DeployRuntimeError(
            f"Remote backup stream is not a valid gzipped tar archive (check SSH MOTD/shell noise): {err}"
        ) from err
    if total_entries == 0:
        raise DeployRuntimeError("Remote backup archive contains no entries.")
    if kept_entries == 0:
        raise DeployRuntimeError(
            "Remote backup archive contains no valid entries after sanitization."
        )
    return cleaned.getvalue()
