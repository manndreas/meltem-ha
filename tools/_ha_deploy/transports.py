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

_VALID_DOMAIN_RE: Final = re.compile(r"^[a-z0-9_]+$")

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


def _validate_domain(domain: str) -> str:
    if not _VALID_DOMAIN_RE.fullmatch(domain):
        raise DeployConfigError(f"Invalid integration domain: {domain!r}")
    return domain


def _validate_expected_file_count(expected_file_count: int) -> int:
    if (
        isinstance(expected_file_count, bool)
        or not isinstance(expected_file_count, int)
        or expected_file_count < 0
    ):
        raise DeployConfigError(
            f"Invalid expected_file_count: {expected_file_count!r} (expected non-negative int)"
        )
    return expected_file_count


def _validate_timeout(timeout: float) -> float:
    if isinstance(timeout, bool) or not math.isfinite(timeout) or timeout <= 0:
        raise DeployConfigError(f"SSH timeout must be a finite positive number, got {timeout!r}.")
    return timeout


def _format_timeout(timeout: float) -> str:
    return f"{int(timeout)}" if float(timeout).is_integer() else f"{timeout:g}"


class LocalTransport:
    """Deploy directly to a mounted or local Home Assistant config directory."""

    def __init__(self, config_dir: str) -> None:
        if not config_dir.strip() or "\x00" in config_dir:
            raise DeployConfigError(f"Invalid local HA config directory: {config_dir!r}")
        self._config_dir = Path(config_dir)

    def describe_target(self) -> str:
        return f"local:{self._config_dir}"

    def _target_dir(self, domain: str) -> Path:
        _validate_domain(domain)
        return self._config_dir / "custom_components" / domain

    def inspect_remote(self, domain: str) -> RemoteState:
        target = self._target_dir(domain)
        if not self._config_dir.is_dir():
            raise DeployRuntimeError(f"HA config directory not found: {self._config_dir}")
        if target.is_symlink():
            raise DeployRuntimeError(f"Refusing to overwrite symlink target: {target}")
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
        target = self._target_dir(domain)
        if not target.is_dir() or target.is_symlink():
            return False
        try:
            files = {
                rel: digest
                for rel, digest in collect_directory_hashes(target, allow_symlinks=True).items()
                if digest != "symlink"
            }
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
        target = self._target_dir(domain)
        _validate_expected_file_count(expected_file_count)
        if not self._config_dir.is_dir():
            raise DeployRuntimeError(f"HA config directory not found: {self._config_dir}")
        cc_dir = self._config_dir / "custom_components"
        if target.is_symlink():
            raise DeployRuntimeError(f"Refusing to overwrite symlink target: {target}")
        if target.exists() and not target.is_dir():
            raise DeployRuntimeError(f"Refusing to overwrite non-directory target: {target}")

        stamp = f"{os.getpid()}-{time.time_ns()}-{secrets.token_hex(4)}"
        # Stage directly under config_dir (not inside custom_components/) for same-FS atomic swap.
        staging = self._config_dir / f".ha-deploy-staging-{domain}-{stamp}"
        prev = self._config_dir / f".ha-deploy-prev-{domain}-{stamp}"
        staging_created = False
        try:
            cc_dir.mkdir(parents=True, exist_ok=True)
            staging.mkdir(parents=False, exist_ok=False)
            staging_created = True
            os.chmod(staging, 0o755)
            safe_extract_tar(io.BytesIO(archive_bytes), staging)
            staged_files = collect_directory_hashes(staging)
            if len(staged_files) != expected_file_count:
                raise DeployRuntimeError(
                    f"Staged file count mismatch: expected {expected_file_count}, got {len(staged_files)}."
                )
            if staged_files.get("manifest.json") != manifest_sha256:
                raise DeployRuntimeError("Staged manifest.json SHA-256 verification failed.")
            self._atomic_swap_dirs(target, staging, prev)
        except (DeployConfigError, OSError) as err:
            raise DeployRuntimeError(f"Local deploy failed: {err}") from err
        finally:
            if staging_created and staging.exists():
                shutil.rmtree(staging, ignore_errors=True)

    @staticmethod
    def _atomic_swap_dirs(target: Path, staging: Path, prev: Path) -> None:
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
    if not manifest_path.is_file() or manifest_path.is_symlink():
        return None
    try:
        return _parse_manifest_version(manifest_path.read_text(encoding="utf-8"))
    except UnicodeDecodeError, OSError:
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
        config_dir = self._cfg.config_dir.rstrip("/") or "/"
        prefix = "" if config_dir == "/" else config_dir
        cc_dir = f"{prefix}/custom_components"
        target = f"{cc_dir}/{domain}"
        return config_dir, cc_dir, target

    def _base_ssh_cmd(self) -> list[str]:
        cmd = [
            "ssh",
            "-T",
            "-o",
            "RequestTTY=no",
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
            raise DeployRuntimeError(
                f"Failed to execute OpenSSH command: {self._redact(str(err))}"
            ) from err
        finally:
            if temp_askpass_dir is not None:
                temp_askpass_dir.cleanup()

    def _check_ssh_rc(self, proc: subprocess.CompletedProcess[bytes], action: str) -> None:
        if proc.returncode == 0:
            return
        stderr_text = self._redact(proc.stderr.decode("utf-8", errors="replace").strip())
        raise DeployRuntimeError(
            f"SSH {action} failed (exit {proc.returncode}): {stderr_text or 'no details'}"
        )

    def _emit_remote_warnings(self, stderr_bytes: bytes) -> None:
        for line in stderr_bytes.decode("utf-8", errors="replace").splitlines():
            if line.startswith("WARNING:"):
                print(self._redact(line), file=sys.stderr)

    def inspect_remote(self, domain: str) -> RemoteState:
        config_dir, _cc_dir, target = self._remote_paths(domain)
        config_q = shlex.quote(config_dir)
        target_q = shlex.quote(target)
        script = f"""
set -efu
CONFIG_DIR={config_q}
TARGET={target_q}
[ -d "$CONFIG_DIR" ] || {{ echo "CONFIG_DIR_MISSING" >&2; exit 3; }}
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
  RAW_LIST=$(find . -name '__pycache__' -type d -prune -o \\( -type l -o \\( -type f ! -name '*.pyc' ! -name '*.pyo' ! -name '.DS_Store' ! -name 'Thumbs.db' ! -name '._*' \\) \\) -print)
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
        return parse_remote_inspect_output(proc.stdout.decode("utf-8", errors="replace"))

    def backup_remote(self, domain: str, destination_archive: Path) -> bool:
        _config_dir, _cc_dir, target = self._remote_paths(domain)
        target_q = shlex.quote(target)
        script = f"""
set -efu
TARGET={target_q}
[ -d "$TARGET" ] && [ ! -L "$TARGET" ] || exit 10
COPYFILE_DISABLE=1 tar -czf - --exclude='__pycache__' --exclude='*.pyc' --exclude='*.pyo' --exclude='.DS_Store' --exclude='Thumbs.db' --exclude='._*' -C "$TARGET" .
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
        config_dir, cc_dir, target = self._remote_paths(domain)
        _validate_expected_file_count(expected_file_count)
        if "\x00" in manifest_sha256:
            raise DeployConfigError("Invalid manifest_sha256: must not contain NUL bytes.")
        prefix = "" if config_dir == "/" else config_dir
        nonce = secrets.token_hex(6)
        config_q = shlex.quote(config_dir)
        cc_dir_q = shlex.quote(cc_dir)
        target_q = shlex.quote(target)
        expected_count_q = shlex.quote(str(expected_file_count))
        sha_q = shlex.quote(manifest_sha256)
        staging_prefix_q = shlex.quote(f"{prefix}/.ha-deploy-staging-{domain}-")
        prev_prefix_q = shlex.quote(f"{prefix}/.ha-deploy-prev-{domain}-")
        nonce_q = shlex.quote(nonce)
        script = f"""
set -efu
CONFIG_DIR={config_q}
CC_DIR={cc_dir_q}
TARGET={target_q}
EXPECTED_COUNT={expected_count_q}
EXPECTED_MANIFEST_SHA={sha_q}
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
      echo "Restored previous integration directory after interruption." >&2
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
[ ! -L "$TARGET" ] || {{ echo "Refusing to overwrite symlink: $TARGET" >&2; exit 1; }}
if [ -e "$TARGET" ] && [ ! -d "$TARGET" ]; then
  echo "Refusing to overwrite non-directory target: $TARGET" >&2
  exit 1
fi
mkdir -p -- "$CC_DIR"
mkdir -- "$STAGING"
STAGING_CREATED=1
chmod 0755 "$STAGING"
tar -xzof - -C "$STAGING"

if [ -n "$(find "$STAGING" ! -type d ! -type f)" ]; then
  echo "Refusing staged archive containing symlinks or special files" >&2
  exit 1
fi
[ -f "$STAGING/manifest.json" ] && [ ! -L "$STAGING/manifest.json" ] || {{ echo "Staged archive missing manifest.json" >&2; exit 1; }}
ACTUAL_COUNT=$(find "$STAGING" -type f | wc -l | tr -d '[:space:]')
if [ "$ACTUAL_COUNT" != "$EXPECTED_COUNT" ]; then
  echo "Staged file count mismatch: expected $EXPECTED_COUNT, got $ACTUAL_COUNT" >&2
  exit 1
fi
{_POSIX_RESOLVE_HASH_CMD}
out=$($HASH_CMD < "$STAGING/manifest.json")
ACTUAL_SHA="${{out%% *}}"
if [ -z "$ACTUAL_SHA" ] || [ "$ACTUAL_SHA" != "$EXPECTED_MANIFEST_SHA" ]; then
  echo "Staged manifest.json SHA-256 mismatch" >&2
  exit 1
fi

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
      echo "Atomic swap failed; restored previous integration directory" >&2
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
            or any("\x00" in arg for arg in subcommand)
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
            self._redact(proc.stdout.decode("utf-8", errors="replace")),
            self._redact(proc.stderr.decode("utf-8", errors="replace")),
        )


def _parse_inspect_file_line(line: str) -> tuple[str, str]:
    digest, sep, rel_path = line.partition("\t")
    cleaned_digest = digest.lstrip("\\").strip().lower()
    if not sep or not cleaned_digest or not rel_path:
        raise DeployRuntimeError(f"Malformed file entry in remote inspection output: {line!r}")
    return rel_path, cleaned_digest


def parse_remote_inspect_output(output: str) -> RemoteState:
    """Parse structured stdout emitted by ``SshTransport.inspect_remote``."""
    lines = output.splitlines()
    if not lines:
        raise DeployRuntimeError(
            "Remote inspection returned empty output; check SSH ForceCommand or shell configuration."
        )
    status = lines[0].strip()
    if status == "STATUS=MISSING":
        return RemoteState(installed=False, version=None, files={})
    if status != "STATUS=PRESENT":
        raise DeployRuntimeError(f"Unexpected remote inspection output: {lines[0]!r}")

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
            raise DeployRuntimeError(f"Unexpected marker in remote inspection output: {line!r}")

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
        return parsed["version"].strip() or None
    return None
