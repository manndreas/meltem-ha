"""Shared stdlib GitHub Actions output, path, and validation helpers."""

from __future__ import annotations

import contextlib
import os
import re
from collections.abc import Mapping
from pathlib import Path
from typing import Final

__all__ = [
    "REPO_RE",
    "SHA_RE",
    "append_text_nofollow",
    "emit_github_outputs",
    "resolve_env_path",
    "validate_repo",
    "validate_sha",
]

SHA_RE: Final = re.compile(r"^[0-9a-f]{40}$")
REPO_RE: Final = re.compile(r"^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$")

_O_NOFOLLOW: Final[int] = int(getattr(os, "O_NOFOLLOW", 0))
_O_BINARY: Final[int] = int(getattr(os, "O_BINARY", 0))


def resolve_env_path(explicit: str | None, env_var: str = "GITHUB_OUTPUT") -> Path | None:
    """Return a resolved ``Path`` from ``explicit`` or ``os.environ[env_var]`` when non-empty."""
    raw = os.environ.get(env_var, "") if explicit is None else explicit
    cleaned = raw.strip()
    return Path(cleaned) if cleaned else None


def append_text_nofollow(path: Path, content: str) -> None:
    """Append UTF-8 text to ``path`` without following symlinks, preserving line boundaries."""
    if path.is_symlink():
        raise OSError(f"Refusing to write through symlink: {path}")
    flags = os.O_RDWR | os.O_CREAT | os.O_APPEND | _O_NOFOLLOW | _O_BINARY
    payload = content.encode("utf-8", errors="replace")
    fd = os.open(path, flags, 0o600)
    try:
        handle = os.fdopen(fd, "r+b")
    except BaseException:
        with contextlib.suppress(OSError):
            os.close(fd)
        raise
    with handle:
        handle.seek(0, os.SEEK_END)
        if handle.tell() > 0:
            handle.seek(-1, os.SEEK_END)
            if handle.read(1) != b"\n":
                payload = b"\n" + payload
        handle.write(payload)


def emit_github_outputs[ExcT: Exception](
    entries: Mapping[str, str],
    github_output: Path | None,
    *,
    error_type: type[ExcT] | None = None,
) -> None:
    """Write ``key=value`` lines to ``GITHUB_OUTPUT`` when configured and echo to stdout."""
    lines: list[str] = []
    for key, value in entries.items():
        if "\n" in key or "\r" in key or "\n" in value or "\r" in value:
            msg = f"Invalid newline in GitHub output entry {key!r}."
            if error_type is not None:
                raise error_type(msg)
            raise ValueError(msg)
        lines.append(f"{key}={value}")

    if github_output is not None:
        try:
            append_text_nofollow(github_output, "\n".join(lines) + "\n")
        except OSError as exc:
            if error_type is not None:
                raise error_type(f"Failed to write GITHUB_OUTPUT ({github_output}): {exc}") from exc
            raise

    for line in lines:
        print(line)


def validate_repo[ExcT: Exception](repo: str, *, error_type: type[ExcT]) -> str:
    """Validate and return a GitHub ``owner/name`` repository slug."""
    cleaned = repo.strip()
    if not REPO_RE.fullmatch(cleaned) or ".." in cleaned:
        raise error_type(f"Invalid GitHub repository {repo!r}; expected 'owner/name'.")
    return cleaned


def validate_sha[ExcT: Exception](sha: str, *, error_type: type[ExcT]) -> str:
    """Validate and return a 40-character lowercase hexadecimal Git commit SHA."""
    cleaned = sha.strip()
    if not SHA_RE.fullmatch(cleaned):
        raise error_type(f"Unexpected commit SHA {sha!r}; expected 40 lowercase hex characters.")
    return cleaned
