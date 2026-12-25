"""Directory hashing, manifest reading, deterministic packaging, and safe archive extraction."""

from __future__ import annotations

import hashlib
import io
import json
import os
import re
import stat
import tarfile
import zipfile
import zlib
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .models import (
    MAX_ARCHIVE_FILES,
    MAX_EXTRACTED_BYTES,
    REPO_ROOT,
    DeployConfigError,
    DeployRuntimeError,
    FileDiff,
)

_EXCLUDED_DIR_NAMES = frozenset({"__pycache__"})
_EXCLUDED_FILE_NAMES = frozenset({".DS_Store", "Thumbs.db"})
_EXCLUDED_SUFFIXES = frozenset({".pyc", ".pyo"})


@dataclass
class _ExtractionTracker:
    """Tracks bounded entry count (files + dirs) and total extracted bytes across archive entries."""

    max_files: int
    max_bytes: int
    entries: int = 0
    total_bytes: int = 0

    def count_entry(self) -> None:
        self.entries += 1
        if self.entries > self.max_files:
            raise DeployRuntimeError(
                f"Archive exceeds maximum safe entry count ({self.max_files})."
            )

    def copy_file(self, src: Any, target: Path) -> None:
        self.count_entry()
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("wb") as dst:
            while chunk := src.read(65_536):
                self.total_bytes += len(chunk)
                if self.total_bytes > self.max_bytes:
                    limit_mib = self.max_bytes // (1024 * 1024)
                    raise DeployRuntimeError(
                        f"Archive exceeds maximum safe extracted size ({limit_mib} MiB)."
                    )
                dst.write(chunk)


def _is_excluded_path(rel_path: Path) -> bool:
    if any(part in _EXCLUDED_DIR_NAMES for part in rel_path.parts[:-1]):
        return True
    name = rel_path.name
    return (
        name in _EXCLUDED_FILE_NAMES
        or name.startswith("._")
        or rel_path.suffix in _EXCLUDED_SUFFIXES
    )


def collect_directory_hashes(root: Path, *, allow_symlinks: bool = False) -> dict[str, str]:
    """Collect relative POSIX paths -> SHA-256 hex digests, rejecting symlinks by default."""
    if root.is_symlink() and not allow_symlinks:
        raise DeployConfigError(f"Symbolic link not allowed in deploy source: {root}")
    if not root.is_dir():
        raise DeployConfigError(f"Source directory does not exist: {root}")
    hashes: dict[str, str] = {}
    for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
        current = Path(dirpath)
        kept_dirs: list[str] = []
        for dirname in sorted(dirnames):
            candidate = current / dirname
            if candidate.is_symlink():
                if allow_symlinks:
                    continue
                raise DeployConfigError(f"Symbolic link not allowed in deploy source: {candidate}")
            if dirname not in _EXCLUDED_DIR_NAMES:
                kept_dirs.append(dirname)
        dirnames[:] = kept_dirs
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
            hashes[rel.as_posix()] = hashlib.sha256(file_path.read_bytes()).hexdigest()
    return hashes


def read_manifest(root: Path) -> dict[str, Any]:
    """Read and validate ``manifest.json`` inside an integration directory."""
    manifest_path = root / "manifest.json"
    if not manifest_path.is_file():
        raise DeployConfigError(f"Missing manifest.json in {root}")
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError) as err:
        raise DeployConfigError(f"Invalid JSON in {manifest_path}: {err}") from err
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
    except json.JSONDecodeError, OSError:
        return None
    version = data.get("homeassistant")
    return str(version) if isinstance(version, str) and version.strip() else None


def build_clean_tar_gz(root: Path, files: dict[str, str]) -> bytes:
    """Build a deterministic gzipped tar archive containing only the verified source files."""
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz", format=tarfile.PAX_FORMAT) as tar:
        seen_dirs: set[str] = set()
        for rel_posix in sorted(files):
            parts = Path(rel_posix).parts
            for depth in range(1, len(parts)):
                parent = "/".join(parts[:depth])
                if parent not in seen_dirs:
                    dir_info = tarfile.TarInfo(name=parent)
                    dir_info.type = tarfile.DIRTYPE
                    dir_info.mode = 0o755
                    dir_info.mtime = 0
                    tar.addfile(dir_info)
                    seen_dirs.add(parent)
            data = (root / rel_posix).read_bytes()
            file_info = tarfile.TarInfo(name=rel_posix)
            file_info.size = len(data)
            file_info.mode = 0o644
            file_info.mtime = 0
            tar.addfile(file_info, io.BytesIO(data))
    return buffer.getvalue()


def compute_diff(local_files: dict[str, str], remote_files: dict[str, str]) -> FileDiff:
    """Compute added, modified, and removed relative paths between source and remote."""
    local_keys = set(local_files)
    remote_keys = set(remote_files)
    added = tuple(sorted(local_keys - remote_keys))
    removed = tuple(sorted(remote_keys - local_keys))
    modified = tuple(
        sorted(key for key in (local_keys & remote_keys) if local_files[key] != remote_files[key])
    )
    return FileDiff(added=added, modified=modified, removed=removed)


def _resolve_safe_member_target(
    dest_resolved: Path, member_name: str, *, is_symlink: bool
) -> Path | None:
    if is_symlink:
        raise DeployRuntimeError(f"Refusing archive containing symlink: {member_name!r}")
    normalized = member_name.replace("\\", "/")
    if normalized.startswith("/") or re.match(r"^[A-Za-z]:", normalized):
        raise DeployRuntimeError(f"Refusing archive with absolute path: {member_name!r}")
    rel = Path(normalized)
    if any(part == ".." for part in rel.parts):
        raise DeployRuntimeError(f"Refusing archive with path traversal: {member_name!r}")
    if not rel.parts or str(rel) == ".":
        return None
    target = (dest_resolved / rel).resolve()
    if not target.is_relative_to(dest_resolved):
        raise DeployRuntimeError(f"Archive entry escapes target directory: {member_name!r}")
    return target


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
                mode = (info.external_attr >> 16) & 0o170000
                target = _resolve_safe_member_target(
                    dest_resolved, info.filename, is_symlink=(mode == stat.S_IFLNK)
                )
                if mode not in {0, stat.S_IFREG, stat.S_IFDIR}:
                    raise DeployRuntimeError(
                        f"Refusing archive entry with unsupported Unix file mode: {info.filename!r}"
                    )
                if target is None:
                    continue
                if info.is_dir():
                    tracker.count_entry()
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                with zf.open(info, "r") as src:
                    tracker.copy_file(src, target)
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
    for member in tar.getmembers():
        target = _resolve_safe_member_target(
            dest_resolved, member.name, is_symlink=(member.issym() or member.islnk())
        )
        if target is None:
            continue
        if member.isdir():
            tracker.count_entry()
            target.mkdir(parents=True, exist_ok=True)
        elif member.isreg():
            extracted = tar.extractfile(member)
            if extracted is not None:
                with extracted:
                    tracker.copy_file(extracted, target)
        else:
            raise DeployRuntimeError(f"Refusing special tar entry: {member.name!r}")


def safe_extract_tar(
    tar_stream: io.BytesIO | Path,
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
    except (tarfile.TarError, zlib.error, EOFError, OSError) as err:
        raise DeployRuntimeError(f"Failed to extract tar archive: {err}") from err


def write_atomic_archive(destination: Path, archive_bytes: bytes) -> None:
    """Atomically write an archive with ``0600`` permissions via a PID-scoped ``.part`` sibling."""
    destination.parent.mkdir(parents=True, exist_ok=True)
    part_path = destination.with_suffix(f"{destination.suffix}.{os.getpid()}.part")
    try:
        fd = os.open(part_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "wb") as handle:
            handle.write(archive_bytes)
        part_path.replace(destination)
    except OSError as err:
        part_path.unlink(missing_ok=True)
        raise DeployRuntimeError(f"Failed to write backup archive {destination}: {err}") from err


def sanitize_and_validate_tar_gz_backup(archive_bytes: bytes) -> bytes:
    """Validate a gzipped tar backup stream and strip any stray symlinks so --rollback works."""
    if not archive_bytes:
        raise DeployRuntimeError("Remote backup stream was empty.")
    try:
        with tarfile.open(fileobj=io.BytesIO(archive_bytes), mode="r:gz") as tar:
            members = tar.getmembers()
            if not members:
                raise DeployRuntimeError("Remote backup archive contains no entries.")
            has_links = any(m.issym() or m.islnk() for m in members)
            if not has_links:
                for member in members:
                    if member.isreg():
                        extracted = tar.extractfile(member)
                        if extracted is not None:
                            extracted.read(1)
                        break
                return archive_bytes
            cleaned = io.BytesIO()
            with tarfile.open(fileobj=cleaned, mode="w:gz", format=tarfile.PAX_FORMAT) as out_tar:
                for member in members:
                    if member.issym() or member.islnk():
                        continue
                    if member.isreg():
                        extracted = tar.extractfile(member)
                        if extracted is not None:
                            with extracted:
                                out_tar.addfile(member, extracted)
                    elif member.isdir():
                        out_tar.addfile(member)
            return cleaned.getvalue()
    except (tarfile.TarError, zlib.error, EOFError, OSError) as err:
        raise DeployRuntimeError(
            f"Remote backup stream is not a valid gzipped tar archive (check SSH MOTD/shell noise): {err}"
        ) from err
