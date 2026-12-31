"""Local filesystem and OpenSSH transports with same-filesystem atomic directory swaps."""

from __future__ import annotations

import io
import json
import math
import os
import re
import secrets
import shlex
import shutil
import stat
import subprocess
import sys
import tempfile
import time
from collections.abc import Sequence
from pathlib import Path
from typing import Final

from .archives import (
    build_clean_tar_gz,
    collect_directory_hashes,
    safe_extract_tar,
    sanitize_and_validate_tar_gz_backup,
    write_atomic_archive,
)
from .models import (
    MAX_ARCHIVE_BYTES,
    MAX_ARCHIVE_FILES,
    SSH_TIMEOUT_SECONDS,
    DeployConfigError,
    DeployRuntimeError,
    RemoteState,
    SshConfig,
)

__all__ = [
    "LocalTransport",
    "SshTransport",
    "parse_remote_inspect_output",
]

# ASCII C0, DEL, and C1 control ranges (blocks NUL crashes and terminal escape injection).
_CONTROL_CHAR_RE: Final = re.compile(r"[\x00-\x1f\x7f-\x9f]")
_CONTROL_RUN_RE: Final = re.compile(r"[\x00-\x1f\x7f-\x9f]+")
_ANSI_STRING_RE: Final = re.compile(
    r"(?:\x1b[PX^_\]]|[\x90\x98\x9d-\x9f])[^\x07\x1b\x9c\r\n]*(?:\x07|\x1b\\|\x9c)?"
)
_ANSI_CSI_RE: Final = re.compile(r"(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]")
_ANSI_ESC_RE: Final = re.compile(r"\x1b[\x20-\x2f]*[\x30-\x7e]")
_NON_PRINTABLE_OUTPUT_CHAR_RE: Final = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]")
_WINDOWS_DRIVE_RE: Final = re.compile(r"\A[A-Za-z]:")
_VALID_DOMAIN_RE: Final = re.compile(r"^[a-z0-9_]+$")
_SLUG_UNSAFE_RE: Final = re.compile(r"[^A-Za-z0-9._-]")

_MAX_MANIFEST_BYTES: Final[int] = 256 * 1024
_MAX_SSH_ERROR_CHARS: Final[int] = 1_000
_MAX_SLUG_CHARS: Final[int] = 64
_O_NOFOLLOW: Final[int] = getattr(os, "O_NOFOLLOW", 0)
_O_NONBLOCK: Final[int] = getattr(os, "O_NONBLOCK", 0)

# Shared POSIX snippet selecting a SHA-256 tool without silent fallback.
_POSIX_RESOLVE_HASH_CMD: Final[str] = """
HASH_CMD=""
if command -v sha256sum >/dev/null 2>&1; then
  HASH_CMD="sha256sum"
elif command -v shasum >/dev/null 2>&1; then
  HASH_CMD="shasum -a 256"
elif command -v openssl >/dev/null 2>&1; then
  HASH_CMD="openssl dgst -sha256 -r"
else
  echo "NO_SHA256_TOOL: remote host needs sha256sum, shasum, or openssl" >&2
  exit 6
fi
""".strip()


def _strip_escape_sequences(text: str) -> str:
    without_strings = _ANSI_STRING_RE.sub("", text)
    without_csi = _ANSI_CSI_RE.sub("", without_strings)
    return _ANSI_ESC_RE.sub("", without_csi)


def _strip_terminal_escapes(text: str) -> str:
    """Remove ANSI/VT sequences and non-whitespace control chars (preserving newlines/tabs)."""
    return _NON_PRINTABLE_OUTPUT_CHAR_RE.sub("", _strip_escape_sequences(text))


def _sanitize_error_text(text: str) -> str:
    """Collapse ANSI escapes and control characters into a single-line safe summary."""
    return _CONTROL_RUN_RE.sub(" ", _strip_escape_sequences(text)).strip()


def _validate_domain(domain: str) -> str:
    if not _VALID_DOMAIN_RE.fullmatch(domain):
        raise DeployConfigError(f"Invalid integration domain: {domain!r}")
    return domain


def _validate_rel_subdir(rel_subdir: str) -> tuple[str, ...]:
    if (
        not rel_subdir
        or "\\" in rel_subdir
        or _CONTROL_CHAR_RE.search(rel_subdir)
        or _WINDOWS_DRIVE_RE.match(rel_subdir)
    ):
        raise DeployConfigError(f"Invalid target subdirectory: {rel_subdir!r}")
    parts = tuple(rel_subdir.split("/"))
    for part in parts:
        # Reject hidden, flag-like, traversal, and drive-prefixed segments so swaps cannot hit
        # .storage, staging dirs, or paths outside HA config root.
        if (
            not part
            or part != part.strip()
            or part.startswith((".", "-", ":"))
            or part.endswith(".")
            or ".." in part
            or _WINDOWS_DRIVE_RE.match(part)
        ):
            raise DeployConfigError(f"Invalid target subdirectory: {rel_subdir!r}")
    return parts


def _validate_check_file(check_file: str) -> str:
    if (
        not check_file
        or "\\" in check_file
        or _CONTROL_CHAR_RE.search(check_file)
        or _WINDOWS_DRIVE_RE.match(check_file)
    ):
        raise DeployConfigError(f"Invalid check_file path: {check_file!r}")
    for part in check_file.split("/"):
        if not part or part in {".", ".."} or _WINDOWS_DRIVE_RE.match(part):
            raise DeployConfigError(f"Invalid check_file path: {check_file!r}")
    return check_file


def _validate_expected_file_count(expected_file_count: int) -> int:
    if (
        isinstance(expected_file_count, bool)
        or not isinstance(expected_file_count, int)
        or not (0 <= expected_file_count <= MAX_ARCHIVE_FILES)
    ):
        raise DeployConfigError(
            f"Invalid expected_file_count: {expected_file_count!r} "
            f"(expected integer from 0 to {MAX_ARCHIVE_FILES})"
        )
    return expected_file_count


def _validate_deploy_inputs(
    rel_subdir: str,
    archive_bytes: bytes,
    expected_file_count: int,
    check_file: str,
    check_sha256: str,
) -> tuple[str, ...]:
    parts = _validate_rel_subdir(rel_subdir)
    _validate_expected_file_count(expected_file_count)
    _validate_check_file(check_file)
    if "\x00" in check_sha256:
        raise DeployConfigError("Invalid check_sha256: must not contain NUL bytes.")
    if not check_sha256.strip() or any(
        ch.isspace() or ord(ch) < 0x20 or 0x7F <= ord(ch) <= 0x9F for ch in check_sha256
    ):
        raise DeployConfigError(f"Invalid check_sha256 digest: {check_sha256!r}")
    if len(archive_bytes) > MAX_ARCHIVE_BYTES:
        raise DeployRuntimeError(
            f"Archive exceeds maximum allowed size ({MAX_ARCHIVE_BYTES} bytes)."
        )
    return parts


def _validate_destination_archive(destination_archive: Path) -> None:
    raw = str(destination_archive)
    if not raw.strip() or _CONTROL_CHAR_RE.search(raw):
        raise DeployConfigError(f"Invalid backup archive path: {raw!r}")
    if destination_archive.is_symlink():
        raise DeployRuntimeError(
            f"Refusing to overwrite symlink backup destination: {destination_archive}"
        )


def _validate_timeout(timeout: float) -> float:
    if isinstance(timeout, bool) or not math.isfinite(timeout) or timeout <= 0:
        raise DeployConfigError(f"SSH timeout must be a finite positive number, got {timeout!r}.")
    return timeout


def _format_timeout(timeout: float) -> str:
    return f"{int(timeout)}" if float(timeout).is_integer() else f"{timeout:g}"


def _safe_staging_slug(rel_subdir: str) -> str:
    return _SLUG_UNSAFE_RE.sub("-", rel_subdir)[:_MAX_SLUG_CHARS]


def _normalize_posix_dir(path: str) -> str:
    return "/" if path == "/" else path.rstrip("/")


def _join_posix(base: str, rel: str) -> str:
    prefix = "" if base == "/" else base.rstrip("/")
    return f"{prefix}/{rel}"


def _build_posix_ancestor_checks(config_dir: str, parts: tuple[str, ...]) -> str:
    checks: list[str] = []
    for depth in range(1, len(parts)):
        rel_ancestor = "/".join(parts[:depth])
        ancestor_q = shlex.quote(_join_posix(config_dir, rel_ancestor))
        checks.append(f'[ ! -L {ancestor_q} ] || {{ echo "ANCESTOR_IS_SYMLINK" >&2; exit 4; }}')
        checks.append(
            f"if [ -e {ancestor_q} ] && [ ! -d {ancestor_q} ]; then "
            f'echo "ANCESTOR_NOT_DIRECTORY" >&2; exit 5; fi'
        )
    return "\n".join(checks)


def _process_umask() -> int:
    """Return the current process umask without altering it (single-threaded CLI use)."""
    current = os.umask(0)
    os.umask(current)
    return current


def _deployed_dir_mode(target: Path) -> int:
    """Return the permission bits for a freshly staged deployment directory.

    Staging directories are created owner-only (``0o700``) while files are extracted. Once the
    content is verified, the directory takes the mode of the deployment it replaces so a swap
    never widens or narrows access chosen by the operator; first-time deployments follow the
    process umask, exactly like a plain ``mkdir``. The owner always keeps full access.
    """
    if target.is_dir() and not target.is_symlink():
        base = stat.S_IMODE(target.stat().st_mode)
    else:
        base = 0o777 & ~_process_umask()
    return base | stat.S_IRWXU


class LocalTransport:
    """Deploy directly to a mounted or local Home Assistant config directory."""

    def __init__(self, config_dir: str) -> None:
        if not config_dir.strip() or _CONTROL_CHAR_RE.search(config_dir):
            raise DeployConfigError(f"Invalid local HA config directory: {config_dir!r}")
        path = Path(config_dir)
        if path.is_symlink():
            raise DeployConfigError(
                f"Invalid local HA config directory: symbolic link is not allowed: {path}"
            )
        self._config_dir = path

    def describe_target(self) -> str:
        return f"local:{self._config_dir}"

    def _resolve_required_target(self, parts: tuple[str, ...]) -> Path:
        if self._config_dir.is_symlink():
            raise DeployRuntimeError(f"Refusing symlink HA config directory: {self._config_dir}")
        if not self._config_dir.is_dir():
            raise DeployRuntimeError(f"HA config directory not found: {self._config_dir}")
        cursor = self._config_dir
        for part in parts[:-1]:
            cursor = cursor / part
            if cursor.is_symlink():
                raise DeployRuntimeError(f"Refusing to traverse symlink parent directory: {cursor}")
            if cursor.exists() and not cursor.is_dir():
                raise DeployRuntimeError(f"Parent path exists but is not a directory: {cursor}")
        target = cursor / parts[-1]
        if target.is_symlink():
            raise DeployRuntimeError(f"Refusing to overwrite symlink target: {target}")
        return target

    def _resolve_backup_target(self, parts: tuple[str, ...]) -> Path | None:
        if self._config_dir.is_symlink():
            raise DeployRuntimeError(f"Refusing symlink HA config directory: {self._config_dir}")
        if not self._config_dir.is_dir():
            return None
        cursor = self._config_dir
        for part in parts[:-1]:
            cursor = cursor / part
            if cursor.is_symlink():
                raise DeployRuntimeError(f"Refusing to traverse symlink parent directory: {cursor}")
        target = cursor / parts[-1]
        if target.is_symlink() or not target.is_dir():
            return None
        return target

    def inspect_remote(self, domain: str) -> RemoteState:
        return self.inspect_subdir(f"custom_components/{_validate_domain(domain)}")

    def inspect_subdir(self, rel_subdir: str) -> RemoteState:
        parts = _validate_rel_subdir(rel_subdir)
        target = self._resolve_required_target(parts)
        if not target.exists():
            return RemoteState(installed=False, version=None, files={})
        if not target.is_dir():
            raise DeployRuntimeError(f"Target path exists but is not a directory: {target}")
        version = _read_optional_manifest_version(target / "manifest.json")
        try:
            files = collect_directory_hashes(target, allow_symlinks=True)
        except (DeployConfigError, OSError) as err:
            raise DeployRuntimeError(f"Failed to inspect target directory {target}: {err}") from err
        return RemoteState(installed=True, version=version, files=files)

    def backup_remote(self, domain: str, destination_archive: Path) -> bool:
        return self.backup_subdir(
            f"custom_components/{_validate_domain(domain)}", destination_archive
        )

    def backup_subdir(self, rel_subdir: str, destination_archive: Path) -> bool:
        parts = _validate_rel_subdir(rel_subdir)
        _validate_destination_archive(destination_archive)
        target = self._resolve_backup_target(parts)
        if target is None:
            return False
        try:
            files = {
                rel: digest
                for rel, digest in collect_directory_hashes(target, allow_symlinks=True).items()
                if digest != "symlink"
            }
            if not files:
                # Skip writing an empty un-restorable archive for empty or symlink-only dirs.
                return False
            archive_bytes = build_clean_tar_gz(target, files)
        except (DeployConfigError, OSError) as err:
            raise DeployRuntimeError(f"Failed to create local backup of {target}: {err}") from err
        write_atomic_archive(destination_archive, archive_bytes)
        return True

    def deploy_archive(
        self,
        domain: str,
        archive_bytes: bytes,
        expected_file_count: int,
        manifest_sha256: str,
    ) -> None:
        self.deploy_subdir_archive(
            f"custom_components/{_validate_domain(domain)}",
            archive_bytes,
            expected_file_count,
            "manifest.json",
            manifest_sha256,
        )

    def deploy_subdir_archive(
        self,
        rel_subdir: str,
        archive_bytes: bytes,
        expected_file_count: int,
        check_file: str,
        check_sha256: str,
    ) -> None:
        parts = _validate_deploy_inputs(
            rel_subdir, archive_bytes, expected_file_count, check_file, check_sha256
        )
        target = self._resolve_required_target(parts)
        if target.exists() and not target.is_dir():
            raise DeployRuntimeError(f"Refusing to overwrite non-directory target: {target}")

        slug = _safe_staging_slug(rel_subdir)
        stamp = f"{os.getpid()}-{time.time_ns()}-{secrets.token_hex(6)}"
        # Stage directly under config_dir (never inside custom_components/ or blueprints/) for atomic swap.
        staging = self._config_dir / f".ha-deploy-staging-{slug}-{stamp}"
        prev = self._config_dir / f".ha-deploy-prev-{slug}-{stamp}"
        staging_created = False
        try:
            target.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
            staging.mkdir(mode=0o700, parents=False, exist_ok=False)
            staging_created = True
            safe_extract_tar(io.BytesIO(archive_bytes), staging)
            staged_files = collect_directory_hashes(staging)
            if len(staged_files) != expected_file_count:
                raise DeployRuntimeError(
                    f"Staged file count mismatch: expected {expected_file_count}, got {len(staged_files)}."
                )
            if staged_files.get(check_file) != check_sha256:
                raise DeployRuntimeError(f"Staged {check_file} SHA-256 verification failed.")
            os.chmod(staging, _deployed_dir_mode(target))
            # Re-verify parent and target right before swap to narrow TOCTOU symlink swaps.
            target = self._resolve_required_target(parts)
            self._atomic_swap_dirs(target, staging, prev)
        except (DeployConfigError, OSError) as err:
            raise DeployRuntimeError(f"Local deploy failed: {err}") from err
        finally:
            if staging_created and not staging.is_symlink() and staging.exists():
                shutil.rmtree(staging, ignore_errors=True)

    @staticmethod
    def _atomic_swap_dirs(target: Path, staging: Path, prev: Path) -> None:
        if target.is_symlink():
            raise DeployRuntimeError(f"Refusing to overwrite symlink target: {target}")
        if target.exists() and not target.is_dir():
            raise DeployRuntimeError(f"Refusing to overwrite non-directory target: {target}")
        if prev.is_symlink() or prev.exists():
            raise DeployRuntimeError(f"Refusing to overwrite existing backup path: {prev}")
        had_prev = False
        if target.exists():
            try:
                target.rename(prev)
            except OSError as err:
                raise DeployRuntimeError(
                    f"Failed to move existing integration directory aside: {err}"
                ) from err
            had_prev = True
        try:
            staging.rename(target)
        except OSError as err:
            if not had_prev:
                raise DeployRuntimeError(
                    f"Atomic swap failed (no previous installation was modified): {err}"
                ) from err
            restored = False
            if prev.exists():
                try:
                    prev.rename(target)
                    restored = True
                except OSError:
                    restored = False
            note = (
                "previous integration directory was restored"
                if restored
                else f"manual recovery needed from {prev}"
            )
            raise DeployRuntimeError(f"Atomic swap failed ({note}): {err}") from err
        if had_prev and prev.exists():
            try:
                shutil.rmtree(prev)
            except OSError as err:
                print(
                    f"WARNING: Deployed successfully, but could not remove temporary directory {prev}: {err}",
                    file=sys.stderr,
                )

    def run_ha_cli(
        self, subcommand: Sequence[str], *, timeout: float = SSH_TIMEOUT_SECONDS
    ) -> tuple[int, str, str] | None:
        del subcommand, timeout
        return None


def _read_optional_manifest_version(manifest_path: Path) -> str | None:
    if manifest_path.is_symlink():
        return None
    try:
        fd = os.open(manifest_path, os.O_RDONLY | _O_NOFOLLOW | _O_NONBLOCK)
        with os.fdopen(fd, "rb") as handle:
            if not stat.S_ISREG(os.fstat(handle.fileno()).st_mode):
                return None
            raw = handle.read(_MAX_MANIFEST_BYTES + 1)
    except OSError:
        return None
    if len(raw) > _MAX_MANIFEST_BYTES:
        return None
    try:
        return _parse_manifest_version(raw.decode("utf-8"))
    except UnicodeDecodeError:
        return None


class SshTransport:
    """Deploy over OpenSSH using a piped tar.gz stream and POSIX atomic directory swap."""

    def __init__(self, config: SshConfig) -> None:
        if config.password is not None and "\x00" in config.password:
            raise DeployConfigError("Invalid password in SshConfig: must not contain NUL bytes.")
        self._cfg = config

    def describe_target(self) -> str:
        host_part = f"[{self._cfg.host}]" if ":" in self._cfg.host else self._cfg.host
        return f"ssh://{self._cfg.user}@{host_part}:{self._cfg.port}{self._cfg.config_dir}"

    def _remote_paths(self, domain: str) -> tuple[str, str, str]:
        _validate_domain(domain)
        config_dir = _normalize_posix_dir(self._cfg.config_dir)
        cc_dir = _join_posix(config_dir, "custom_components")
        target = f"{cc_dir}/{domain}"
        return config_dir, cc_dir, target

    def _base_ssh_cmd(self) -> list[str]:
        cmd = [
            "ssh",
            "-T",
            "-o",
            "RequestTTY=no",
            "-o",
            "ForwardAgent=no",
            "-o",
            "ForwardX11=no",
            "-o",
            "ClearAllForwardings=yes",
            "-p",
            str(self._cfg.port),
            "-o",
            f"StrictHostKeyChecking={self._cfg.strict_host_key_checking}",
            "-o",
            "ConnectTimeout=15",
            "-o",
            "ServerAliveInterval=15",
            "-o",
            "ServerAliveCountMax=3",
        ]
        if self._cfg.key_path:
            cmd.extend(["-i", self._cfg.key_path, "-o", "IdentitiesOnly=yes"])
        if self._cfg.password:
            cmd.extend(["-o", "BatchMode=no", "-o", "NumberOfPasswordPrompts=1"])
            if not self._cfg.key_path:
                # Avoid trying unrelated ssh-agent keys or feeding SSH_PASSWORD to a key passphrase.
                cmd.extend(
                    [
                        "-o",
                        "PubkeyAuthentication=no",
                        "-o",
                        "PreferredAuthentications=keyboard-interactive,password",
                    ]
                )
        else:
            cmd.extend(["-o", "BatchMode=yes"])
        cmd.extend(["--", f"{self._cfg.user}@{self._cfg.host}"])
        return cmd

    def _redact(self, text: str) -> str:
        if self._cfg.password and self._cfg.password in text:
            return text.replace(self._cfg.password, "***")
        return text

    @staticmethod
    def _create_askpass_helper(temp_dir: Path) -> Path:
        os.chmod(temp_dir, 0o700)
        helper = temp_dir / "askpass.sh"
        script = (
            "#!/bin/sh\n"
            'case "${1:-}" in\n'
            "  *[Yy][Ee][Ss]/[Nn][Oo]*|*[Ff]ingerprint*|*[Cc]'ontinue connecting'*) exit 1 ;;\n"
            "esac\n"
            '[ -n "${_HA_DEPLOY_SSH_PW:-}" ] || exit 1\n'
            "printf '%s\\n' \"$_HA_DEPLOY_SSH_PW\"\n"
        )
        fd = os.open(helper, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o700)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(script)
        os.chmod(helper, 0o700)
        return helper

    def _run_ssh(
        self,
        remote_command: str,
        *,
        stdin_bytes: bytes | None = None,
        timeout: float = SSH_TIMEOUT_SECONDS,
    ) -> subprocess.CompletedProcess[bytes]:
        _validate_timeout(timeout)
        cmd = [*self._base_ssh_cmd(), remote_command]
        env = os.environ.copy()
        env.pop("_HA_DEPLOY_SSH_PW", None)
        temp_askpass_dir: tempfile.TemporaryDirectory[str] | None = None
        try:
            if self._cfg.password:
                # Native OpenSSH SSH_ASKPASS keeps stdin clean for binary tar.gz streaming.
                temp_askpass_dir = tempfile.TemporaryDirectory(prefix="ha-deploy-askpass-")
                helper = self._create_askpass_helper(Path(temp_askpass_dir.name))
                env["SSH_ASKPASS"] = str(helper)
                env["SSH_ASKPASS_REQUIRE"] = "force"
                env.setdefault("DISPLAY", ":0")
                env["_HA_DEPLOY_SSH_PW"] = self._cfg.password
            else:
                env.pop("SSH_ASKPASS", None)
                env.pop("SSH_ASKPASS_REQUIRE", None)

            return subprocess.run(
                cmd,
                input=stdin_bytes,
                capture_output=True,
                env=env,
                timeout=timeout,
                start_new_session=bool(self._cfg.password) and os.name == "posix",
                check=False,
            )
        except FileNotFoundError as err:
            raise DeployRuntimeError("OpenSSH 'ssh' executable was not found on PATH.") from err
        except subprocess.TimeoutExpired as err:
            raise DeployRuntimeError(
                f"SSH command timed out after {_format_timeout(timeout)}s."
            ) from err
        except OSError as err:
            detail = _sanitize_error_text(self._redact(str(err))) or type(err).__name__
            raise DeployRuntimeError(f"Failed to execute OpenSSH command: {detail}") from err
        finally:
            if temp_askpass_dir is not None:
                temp_askpass_dir.cleanup()

    def _check_ssh_rc(self, proc: subprocess.CompletedProcess[bytes], action: str) -> None:
        if proc.returncode == 0:
            return
        stderr_raw = self._redact(proc.stderr.decode("utf-8", errors="replace"))
        stderr_text = _sanitize_error_text(stderr_raw)[:_MAX_SSH_ERROR_CHARS]
        raise DeployRuntimeError(
            f"SSH {action} failed (exit {proc.returncode}): {stderr_text or 'no details'}"
        )

    def _emit_remote_warnings(self, stderr_bytes: bytes) -> None:
        for line in stderr_bytes.decode("utf-8", errors="replace").splitlines():
            if line.startswith("WARNING:"):
                print(_sanitize_error_text(self._redact(line)), file=sys.stderr)

    def inspect_remote(self, domain: str) -> RemoteState:
        return self.inspect_subdir(f"custom_components/{_validate_domain(domain)}")

    def inspect_subdir(self, rel_subdir: str) -> RemoteState:
        parts = _validate_rel_subdir(rel_subdir)
        config_dir = _normalize_posix_dir(self._cfg.config_dir)
        config_q = shlex.quote(config_dir)
        target_q = shlex.quote(_join_posix(config_dir, rel_subdir))
        ancestor_checks = _build_posix_ancestor_checks(config_dir, parts)
        # Allow HAOS /config -> /homeassistant root symlink while blocking symlinks inside it.
        script = f"""
set -efu
CONFIG_DIR={config_q}
TARGET={target_q}
[ -d "$CONFIG_DIR" ] || {{ echo "CONFIG_DIR_MISSING" >&2; exit 3; }}
{ancestor_checks}
[ ! -L "$TARGET" ] || {{ echo "TARGET_IS_SYMLINK" >&2; exit 4; }}
if [ -e "$TARGET" ] && [ ! -d "$TARGET" ]; then
  echo "TARGET_NOT_DIRECTORY" >&2
  exit 5
fi
if [ ! -e "$TARGET" ]; then
  echo "STATUS=MISSING"
  exit 0
fi
echo "STATUS=PRESENT"
if [ -f "$TARGET/manifest.json" ] && [ ! -L "$TARGET/manifest.json" ]; then
  echo "MANIFEST_BEGIN"
  cat -- "$TARGET/manifest.json"
  echo ""
  echo "MANIFEST_END"
fi
{_POSIX_RESOLVE_HASH_CMD}
echo "FILES_BEGIN"
(
  cd -- "$TARGET"
  RAW_LIST=$(find . \\( -type d \\( -name '__pycache__' -o -name '__MACOSX' \\) -prune \\) -o \\( -type l -o \\( -type f ! -name '*.[Pp][Yy][Cc]' ! -name '*.[Pp][Yy][Oo]' ! -name '.DS_Store' ! -name 'Thumbs.db' ! -name '._*' \\) \\) -print)
  if [ -n "$RAW_LIST" ]; then
    FILE_LIST=$(printf '%s\n' "$RAW_LIST" | sort)
    printf '%s\n' "$FILE_LIST" | while IFS= read -r f; do
      [ -n "$f" ] || continue
      rel="${{f#./}}"
      if [ -L "$f" ]; then
        printf 'symlink\t%s\n' "$rel"
        continue
      fi
      out=$($HASH_CMD < "$f")
      h="${{out%% *}}"
      [ -n "$h" ] || {{ echo "EMPTY_HASH: $rel" >&2; exit 7; }}
      printf '%s\t%s\n' "$h" "$rel"
    done
  fi
)
echo "FILES_END"
"""
        proc = self._run_ssh(f"sh -c {shlex.quote(script)}")
        self._check_ssh_rc(proc, "remote preflight")
        try:
            return parse_remote_inspect_output(proc.stdout.decode("utf-8", errors="replace"))
        except DeployRuntimeError as err:
            raise DeployRuntimeError(self._redact(str(err))) from err

    def backup_remote(self, domain: str, destination_archive: Path) -> bool:
        return self.backup_subdir(
            f"custom_components/{_validate_domain(domain)}", destination_archive
        )

    def backup_subdir(self, rel_subdir: str, destination_archive: Path) -> bool:
        parts = _validate_rel_subdir(rel_subdir)
        _validate_destination_archive(destination_archive)
        config_dir = _normalize_posix_dir(self._cfg.config_dir)
        target_q = shlex.quote(_join_posix(config_dir, rel_subdir))
        ancestor_checks = _build_posix_ancestor_checks(config_dir, parts)
        script = f"""
set -efu
{ancestor_checks}
TARGET={target_q}
[ -d "$TARGET" ] && [ ! -L "$TARGET" ] || exit 10
COPYFILE_DISABLE=1 tar -czf - --exclude='__pycache__' --exclude='__MACOSX' --exclude='*.[Pp][Yy][Cc]' --exclude='*.[Pp][Yy][Oo]' --exclude='.DS_Store' --exclude='Thumbs.db' --exclude='._*' -C "$TARGET" .
"""
        proc = self._run_ssh(f"sh -c {shlex.quote(script)}")
        if proc.returncode == 10:
            return False
        self._check_ssh_rc(proc, "remote backup")
        clean_backup = sanitize_and_validate_tar_gz_backup(proc.stdout)
        write_atomic_archive(destination_archive, clean_backup)
        return True

    def deploy_archive(
        self,
        domain: str,
        archive_bytes: bytes,
        expected_file_count: int,
        manifest_sha256: str,
    ) -> None:
        self.deploy_subdir_archive(
            f"custom_components/{_validate_domain(domain)}",
            archive_bytes,
            expected_file_count,
            "manifest.json",
            manifest_sha256,
        )

    def deploy_subdir_archive(
        self,
        rel_subdir: str,
        archive_bytes: bytes,
        expected_file_count: int,
        check_file: str,
        check_sha256: str,
    ) -> None:
        parts = _validate_deploy_inputs(
            rel_subdir, archive_bytes, expected_file_count, check_file, check_sha256
        )
        config_dir = _normalize_posix_dir(self._cfg.config_dir)
        parent_dir = _join_posix(config_dir, "/".join(parts[:-1])) if len(parts) > 1 else config_dir
        slug = _safe_staging_slug(rel_subdir)
        # Client-generated nanosecond + CSPRNG nonce stays POSIX/BusyBox-compatible and collision-free.
        nonce = f"{time.time_ns()}-{secrets.token_hex(6)}"
        config_q = shlex.quote(config_dir)
        parent_q = shlex.quote(parent_dir)
        target_q = shlex.quote(_join_posix(config_dir, rel_subdir))
        expected_count_q = shlex.quote(str(expected_file_count))
        check_file_q = shlex.quote(check_file)
        sha_q = shlex.quote(check_sha256)
        staging_prefix_q = shlex.quote(_join_posix(config_dir, f".ha-deploy-staging-{slug}-"))
        prev_prefix_q = shlex.quote(_join_posix(config_dir, f".ha-deploy-prev-{slug}-"))
        nonce_q = shlex.quote(nonce)
        ancestor_checks = _build_posix_ancestor_checks(config_dir, parts)
        restore_label = (
            "previous integration directory"
            if rel_subdir.startswith("custom_components/")
            else "previous directory"
        )
        script = f"""
set -efu
CONFIG_DIR={config_q}
PARENT_DIR={parent_q}
TARGET={target_q}
EXPECTED_COUNT={expected_count_q}
CHECK_FILE={check_file_q}
EXPECTED_CHECK_SHA={sha_q}
STAMP="$$-"{nonce_q}
STAGING={staging_prefix_q}"$STAMP"
PREV={prev_prefix_q}"$STAMP"
HAD_PREV=0
SWAP_DONE=0
STAGING_CREATED=0

cleanup() {{
  rc=$?
  trap - EXIT INT TERM HUP
  set +e
  if [ "$HAD_PREV" = "1" ] && [ "$SWAP_DONE" = "0" ] && [ ! -e "$TARGET" ] && [ ! -L "$TARGET" ] && [ -d "$PREV" ]; then
    if mv -- "$PREV" "$TARGET"; then
      echo "Restored {restore_label} after interruption." >&2
    else
      echo "ERROR: Failed to restore previous directory from $PREV" >&2
    fi
  fi
  if [ "$STAGING_CREATED" = "1" ] && {{ [ -e "$STAGING" ] || [ -L "$STAGING" ]; }}; then
    rm -rf -- "$STAGING" >/dev/null 2>&1 || true
  fi
  exit "$rc"
}}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

[ -d "$CONFIG_DIR" ] || {{ echo "Config directory missing: $CONFIG_DIR" >&2; exit 1; }}
{ancestor_checks}
[ ! -L "$TARGET" ] || {{ echo "Refusing to overwrite symlink: $TARGET" >&2; exit 1; }}
if [ -e "$TARGET" ] && [ ! -d "$TARGET" ]; then
  echo "Refusing to overwrite non-directory target: $TARGET" >&2
  exit 1
fi
mkdir -p -- "$PARENT_DIR"
mkdir -m 0700 -- "$STAGING"
STAGING_CREATED=1
tar -xzof - -C "$STAGING"

if [ -n "$(find "$STAGING" ! -type d ! -type f)" ]; then
  echo "Refusing staged archive containing symlinks or special files" >&2
  exit 1
fi
[ -f "$STAGING/$CHECK_FILE" ] && [ ! -L "$STAGING/$CHECK_FILE" ] || {{ echo "Staged archive missing $CHECK_FILE" >&2; exit 1; }}
ACTUAL_COUNT=$(find "$STAGING" -type f | wc -l | tr -d '[:space:]')
if [ "$ACTUAL_COUNT" != "$EXPECTED_COUNT" ]; then
  echo "Staged file count mismatch: expected $EXPECTED_COUNT, got $ACTUAL_COUNT" >&2
  exit 1
fi
{_POSIX_RESOLVE_HASH_CMD}
out=$($HASH_CMD < "$STAGING/$CHECK_FILE")
ACTUAL_SHA="${{out%% *}}"
if [ -z "$ACTUAL_SHA" ] || [ "$ACTUAL_SHA" != "$EXPECTED_CHECK_SHA" ]; then
  echo "Staged $CHECK_FILE SHA-256 mismatch" >&2
  exit 1
fi

chmod 0755 "$STAGING"
[ ! -L "$TARGET" ] || {{ echo "Refusing to overwrite symlink: $TARGET" >&2; exit 1; }}
if [ -d "$TARGET" ]; then
  [ ! -e "$PREV" ] && [ ! -L "$PREV" ] || {{ echo "Temporary path already exists: $PREV" >&2; exit 1; }}
  HAD_PREV=1
  mv -- "$TARGET" "$PREV"
fi
if mv -- "$STAGING" "$TARGET"; then
  SWAP_DONE=1
  if [ "$HAD_PREV" = "1" ]; then
    set +e
    RM_ERR=$(rm -rf -- "$PREV" 2>&1)
    RM_RC=$?
    set -e
    if [ "$RM_RC" -ne 0 ]; then
      RM_ERR=$(printf '%s' "$RM_ERR" | tr '\r\n' '  ')
      echo "WARNING: Deployed successfully, but could not remove temporary directory $PREV: ${{RM_ERR:-unknown error}}" >&2
    fi
  fi
else
  if [ "$HAD_PREV" = "1" ] && [ -d "$PREV" ]; then
    HAD_PREV=0
    if mv -- "$PREV" "$TARGET"; then
      echo "Atomic swap failed; restored {restore_label}" >&2
    else
      echo "Atomic swap failed; FAILED to restore previous directory from $PREV" >&2
    fi
  else
    echo "Atomic swap failed" >&2
  fi
  exit 1
fi
echo "DEPLOY_OK count=$ACTUAL_COUNT"
"""
        proc = self._run_ssh(f"sh -c {shlex.quote(script)}", stdin_bytes=archive_bytes)
        self._check_ssh_rc(proc, "atomic deploy")
        expected_marker = f"DEPLOY_OK count={expected_file_count}"
        stdout_lines = [
            line.strip() for line in proc.stdout.decode("utf-8", errors="replace").splitlines()
        ]
        if expected_marker not in stdout_lines:
            raise DeployRuntimeError(
                "SSH deploy exited 0 without confirming 'DEPLOY_OK'; check SSH ForceCommand or shell config."
            )
        self._emit_remote_warnings(proc.stderr)

    def run_ha_cli(
        self, subcommand: Sequence[str], *, timeout: float = SSH_TIMEOUT_SECONDS
    ) -> tuple[int, str, str] | None:
        if (
            isinstance(subcommand, str)
            or not subcommand
            or any(not arg or _CONTROL_CHAR_RE.search(arg) for arg in subcommand)
        ):
            raise DeployConfigError(
                "Invalid ha CLI subcommand: expected a non-empty sequence of NUL-free arguments."
            )
        args_str = " ".join(shlex.quote(arg) for arg in subcommand)
        # Non-login SSH sessions on HAOS add-ons miss SUPERVISOR_TOKEN unless loaded from profile/s6.
        script = (
            "[ -r /etc/profile ] && . /etc/profile >/dev/null 2>&1 || true; "
            'if [ -z "${SUPERVISOR_TOKEN:-}" ] && [ -r /run/s6/container_environment/SUPERVISOR_TOKEN ]; then '
            "SUPERVISOR_TOKEN=$(cat /run/s6/container_environment/SUPERVISOR_TOKEN); export SUPERVISOR_TOKEN; "
            "fi; "
            'if [ -z "${HASSIO_TOKEN:-}" ] && [ -r /run/s6/container_environment/HASSIO_TOKEN ]; then '
            "HASSIO_TOKEN=$(cat /run/s6/container_environment/HASSIO_TOKEN); export HASSIO_TOKEN; "
            "fi; "
            f"command -v ha >/dev/null 2>&1 || exit 127; exec ha {args_str}"
        )
        proc = self._run_ssh(f"sh -c {shlex.quote(script)}", timeout=timeout)
        if proc.returncode == 127:
            return None
        if proc.returncode == 255:
            self._check_ssh_rc(proc, "ha CLI execution")
        return (
            proc.returncode,
            _strip_terminal_escapes(self._redact(proc.stdout.decode("utf-8", errors="replace"))),
            _strip_terminal_escapes(self._redact(proc.stderr.decode("utf-8", errors="replace"))),
        )


def _parse_inspect_file_line(line: str) -> tuple[str, str]:
    digest, sep, rel_path = line.partition("\t")
    cleaned_digest = digest.lstrip("\\").strip().lower()
    if not sep or not cleaned_digest or not rel_path:
        safe_line = _sanitize_error_text(line)[:200]
        raise DeployRuntimeError(f"Malformed file entry in remote inspection output: {safe_line!r}")
    return rel_path, cleaned_digest


def parse_remote_inspect_output(output: str) -> RemoteState:
    """Parse structured stdout emitted by ``SshTransport.inspect_subdir``."""
    lines = output.splitlines()
    if not lines:
        raise DeployRuntimeError(
            "Remote inspection returned empty output; check SSH ForceCommand or shell configuration."
        )
    status = lines[0].strip()
    if status == "STATUS=MISSING":
        return RemoteState(installed=False, version=None, files={})
    if status != "STATUS=PRESENT":
        safe_status = _sanitize_error_text(lines[0])[:200]
        raise DeployRuntimeError(f"Unexpected remote inspection output: {safe_status!r}")

    manifest_lines: list[str] = []
    files: dict[str, str] = {}
    section: str | None = None
    saw_manifest = False
    saw_files = False
    for line in lines[1:]:
        if section == "manifest":
            if line == "MANIFEST_END":
                section = None
            else:
                manifest_lines.append(line)
        elif section == "files":
            if line == "FILES_END":
                section = None
                saw_files = True
            else:
                rel_path, digest = _parse_inspect_file_line(line)
                files[rel_path] = digest
        elif line == "MANIFEST_BEGIN" and not saw_manifest:
            section = "manifest"
            saw_manifest = True
        elif line == "FILES_BEGIN" and not saw_files:
            section = "files"
        elif line.strip():
            safe_line = _sanitize_error_text(line)[:200]
            raise DeployRuntimeError(
                f"Unexpected marker in remote inspection output: {safe_line!r}"
            )

    if section is not None or not saw_files:
        raise DeployRuntimeError(
            "Remote inspection output was truncated before completing file listing."
        )

    version = _parse_manifest_version("\n".join(manifest_lines).strip())
    return RemoteState(installed=True, version=version, files=files)


def _parse_manifest_version(manifest_text: str) -> str | None:
    if not manifest_text:
        return None
    try:
        parsed = json.loads(manifest_text)
    except json.JSONDecodeError:
        return None
    if isinstance(parsed, dict) and isinstance(parsed.get("version"), str):
        raw_version = parsed["version"]
        if _CONTROL_CHAR_RE.search(raw_version):
            return None
        return raw_version.strip() or None
    return None
