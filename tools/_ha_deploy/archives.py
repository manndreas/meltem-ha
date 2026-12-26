"""Directory hashing, manifest reading, deterministic packaging, and safe archive extraction."""

from __future__ import annotations

import contextlib
import gzip
import hashlib
import io
import json
import lzma
import os
import re
import stat
import tarfile
import tempfile
import zipfile
import zlib
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import IO, Any, Final

from .models import (
    MAX_ARCHIVE_FILES,
    MAX_EXTRACTED_BYTES,
    REPO_ROOT,
    DeployConfigError,
    DeployRuntimeError,
    FileDiff,
)

__all__ = [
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

_EXCLUDED_DIR_NAMES: Final[frozenset[str]] = frozenset({"__pycache__"})
_EXCLUDED_FILE_NAMES: Final[frozenset[str]] = frozenset({".DS_Store", "Thumbs.db"})
_EXCLUDED_SUFFIXES: Final[frozenset[str]] = frozenset({".pyc", ".pyo"})
_WINDOWS_DRIVE_PREFIX_RE: Final = re.compile(r"^[A-Za-z]:")
_STREAM_CHUNK_SIZE: Final[int] = 65_536
_MIB: Final[int] = 1024 * 1024
_MAX_TAR_TRAILING_PADDING_BYTES: Final[int] = _MIB


def _format_byte_limit(max_bytes: int) -> str:
    if max_bytes >= _MIB and max_bytes % _MIB == 0:
        return f"{max_bytes // _MIB} MiB"
    return f"{max_bytes} bytes"


@dataclass(slots=True)
class _ExtractionTracker:
    """Tracks bounded entry count (files + dirs) and total extracted bytes across archive entries."""

    max_files: int
    max_bytes: int
    entries: int = 0
    total_bytes: int = 0

    def __post_init__(self) -> None:
        if self.max_files < 0:
            raise ValueError(f"max_files must be non-negative, got {self.max_files}")
        if self.max_bytes < 0:
            raise ValueError(f"max_bytes must be non-negative, got {self.max_bytes}")

    def count_entry(self) -> None:
        self.entries += 1
        if self.entries > self.max_files:
            raise DeployRuntimeError(
                f"Archive exceeds maximum safe entry count ({self.max_files})."
            )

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

    def copy_file(self, src: IO[bytes], target: Path) -> None:
        target.parent.mkdir(parents=True, exist_ok=True)
        opened = False
        try:
            with target.open("wb") as dst:
                opened = True
                while chunk := src.read(_STREAM_CHUNK_SIZE):
                    self.add_bytes(len(chunk))
                    dst.write(chunk)
        except BaseException:
            if opened:
                with contextlib.suppress(OSError):
                    target.unlink(missing_ok=True)
            raise


def _is_excluded_path(rel_path: Path) -> bool:
    name = rel_path.name
    return (
        name in _EXCLUDED_FILE_NAMES
        or name.startswith("._")
        or rel_path.suffix in _EXCLUDED_SUFFIXES
    )


def _raise_walk_error(err: OSError) -> None:
    raise err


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
            with file_path.open("rb") as handle:
                hashes[rel.as_posix()] = hashlib.file_digest(handle, "sha256").hexdigest()
    return hashes


def read_manifest(root: Path) -> dict[str, Any]:
    """Read and validate ``manifest.json`` inside an integration directory."""
    manifest_path = root / "manifest.json"
    if manifest_path.is_symlink():
        raise DeployConfigError(f"Symbolic link not allowed in deploy source: {manifest_path}")
    if not manifest_path.is_file():
        raise DeployConfigError(f"Missing manifest.json in {root}")
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError) as err:
        raise DeployConfigError(f"Invalid JSON in {manifest_path}: {err}") from err
    except OSError as err:
        raise DeployConfigError(f"Failed to read {manifest_path}: {err}") from err
    if not isinstance(data, dict):
        raise DeployConfigError(f"Expected JSON object in {manifest_path}")
    return data


def read_min_ha_version(repo_root: Path = REPO_ROOT) -> str | None:
    """Read minimum Home Assistant version from ``hacs.json`` when available."""
    hacs_path = repo_root / "hacs.json"
    if not hacs_path.is_file():
        return None
    try:
        data = json.loads(hacs_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError, UnicodeDecodeError, OSError:
        return None
    if not isinstance(data, dict):
        return None
    version = data.get("homeassistant")
    if isinstance(version, str):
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
    if "\x00" in rel_posix or "\\" in rel_posix:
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
            data = resolved_file.read_bytes()
            tar.addfile(
                _make_clean_tarinfo(
                    rel.as_posix(), entry_type=tarfile.REGTYPE, mode=0o644, size=len(data)
                ),
                io.BytesIO(data),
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
        raise DeployRuntimeError(f"Refusing archive containing symlink: {member_name!r}")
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
    is_dir = info.is_dir() or info.filename.endswith("\\") or mode == stat.S_IFDIR
    if target is None:
        if not is_dir:
            raise DeployRuntimeError(f"Refusing archive entry with invalid path: {info.filename!r}")
        return
    if is_dir:
        target.mkdir(parents=True, exist_ok=True)
        return
    tracker.check_size_budget(info.file_size)
    with zf.open(info, "r") as src:
        tracker.copy_file(src, target)


def safe_extract_zip(
    zip_path: Path,
    destination: Path,
    *,
    max_files: int = MAX_ARCHIVE_FILES,
    max_bytes: int = MAX_EXTRACTED_BYTES,
) -> None:
    """Safely extract a zip archive rejecting Zip-Slip, symlinks, special modes, and bombs."""
    dest_resolved = destination.resolve()
    tracker = _ExtractionTracker(max_files=max_files, max_bytes=max_bytes)
    try:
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
            target.mkdir(parents=True, exist_ok=True)
            continue
        tracker.check_size_budget(member.size)
        extracted = tar.extractfile(member)
        if extracted is None:
            raise DeployRuntimeError(f"Unable to read tar file entry: {member.name!r}")
        with extracted:
            tracker.copy_file(extracted, target)


def safe_extract_tar(
    tar_stream: IO[bytes] | Path,
    destination: Path,
    *,
    max_files: int = MAX_ARCHIVE_FILES,
    max_bytes: int = MAX_EXTRACTED_BYTES,
) -> None:
    """Safely extract a tar/tar.gz archive rejecting traversal, symlinks, special files, and bombs."""
    dest_resolved = destination.resolve()
    tracker = _ExtractionTracker(max_files=max_files, max_bytes=max_bytes)
    try:
        if isinstance(tar_stream, Path):
            with tarfile.open(tar_stream, "r:*") as tar:
                _extract_tar_members(tar, dest_resolved, tracker)
        else:
            with tarfile.open(fileobj=tar_stream, mode="r:*") as tar:
                _extract_tar_members(tar, dest_resolved, tracker)
    except (tarfile.TarError, zlib.error, lzma.LZMAError, EOFError, OSError) as err:
        raise DeployRuntimeError(f"Failed to extract tar archive: {err}") from err


def write_atomic_archive(destination: Path, archive_bytes: bytes) -> None:
    """Atomically write an archive with ``0600`` permissions via a unique ``.part`` sibling."""
    part_path: Path | None = None
    try:
        destination.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp_name = tempfile.mkstemp(
            prefix=f"{destination.name}.", suffix=".part", dir=destination.parent
        )
        part_path = Path(tmp_name)
        try:
            handle = os.fdopen(fd, "wb")
        except BaseException:
            os.close(fd)
            raise
        with handle:
            handle.write(archive_bytes)
            handle.flush()
            os.fsync(handle.fileno())
        part_path.replace(destination)
        part_path = None
    except OSError as err:
        raise DeployRuntimeError(f"Failed to write backup archive {destination}: {err}") from err
    finally:
        if part_path is not None:
            with contextlib.suppress(OSError):
                part_path.unlink(missing_ok=True)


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
) -> bytes:
    """Validate a gzipped tar backup stream and strip links/special files so --rollback works."""
    if not archive_bytes:
        raise DeployRuntimeError("Remote backup stream was empty.")
    tracker = _ExtractionTracker(max_files=max_files, max_bytes=max_bytes)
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
            # Drain remaining padding bytes so GzipFile verifies the CRC32/ISIZE trailer.
            trailing_limit = max(_MAX_TAR_TRAILING_PADDING_BYTES, max_bytes)
            trailing_seen = 0
            while chunk := gz_in.read(_STREAM_CHUNK_SIZE):
                trailing_seen += len(chunk)
                if trailing_seen > trailing_limit:
                    raise DeployRuntimeError(
                        f"Archive exceeds maximum safe extracted size "
                        f"({_format_byte_limit(max_bytes)})."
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
