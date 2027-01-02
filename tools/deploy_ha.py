"""Deploy Meltem Modbus (local working tree or official GitHub Release) to Home Assistant."""

from __future__ import annotations

import argparse
import contextlib
import hashlib
import http.client
import io
import json
import os
import re
import shlex
import shutil
import ssl
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
import zipfile
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import IO, Final, Literal, override
from urllib import error as urlerror
from urllib import parse as urlparse
from urllib import request as urlreq

REPO_ROOT: Final = Path(__file__).resolve().parent.parent
DOMAIN: Final = "meltem_ventilation"
GITHUB_REPO: Final = "manndreas/meltem-ha"
INTEGRATION_RELPATH: Final = f"custom_components/{DOMAIN}"
BLUEPRINTS_RELPATH: Final = f"blueprints/automation/{DOMAIN}"
ENV_KEYS: Final[frozenset[str]] = frozenset(
    (
        "DEPLOY_TRANSPORT HA_CONFIG_DIR SSH_HOST SSH_PORT SSH_USER SSH_KEY_PATH SSH_PASSWORD "
        "SSH_STRICT_HOST_KEY_CHECKING HA_HOST HA_PORT HA_SCHEME HA_URL HA_TOKEN HA_VERIFY_TLS "
        "HA_CA_BUNDLE GITHUB_TOKEN GH_TOKEN"
    ).split()
)
_SHUTDOWN_EXCS: Final = (
    http.client.RemoteDisconnected,
    ConnectionResetError,
    BrokenPipeError,
    urlerror.URLError,
)
_HA_LOG_RE: Final = re.compile(
    r"^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}\S*\s+(DEBUG|INFO|WARNING|ERROR|CRITICAL)\b"
)


class DeployConfigError(ValueError):
    """Invalid configuration, CLI flag, or .env setting."""


class DeployRuntimeError(RuntimeError):
    """Runtime failure during source preparation, transfer, or HA API interaction."""


@dataclass(frozen=True, slots=True)
class SshConfig:
    host: str
    port: int
    user: str
    config_dir: str
    key_path: str | None
    password: str | None
    strict_host_key_checking: Literal["yes", "accept-new"]


@dataclass(frozen=True, slots=True)
class HaApiConfig:
    origin: str
    token: str
    verify_tls: bool
    ca_bundle: str | None


@dataclass(frozen=True, slots=True)
class DeployConfig:
    transport: Literal["ssh", "local"]
    config_dir: str
    ssh: SshConfig | None
    ha_api: HaApiConfig | None


@dataclass(frozen=True, slots=True)
class FileDiff:
    added: tuple[str, ...]
    modified: tuple[str, ...]
    removed: tuple[str, ...]

    @property
    def has_changes(self) -> bool:
        return bool(self.added or self.modified or self.removed)


def parse_env_text(text: str) -> dict[str, str]:
    """Parse KEY=VALUE pairs from a POSIX-style .env file."""
    out: dict[str, str] = {}
    esc = {"n": "\n", "r": "\r", "t": "\t", '"': '"', "\\": "\\"}
    dq = re.compile(r'^"((?:[^"\\]|\\.)*)"(?:[ \t]*(?:#.*)?)?$')
    sq = re.compile(r"^'([^']*)'(?:[ \t]*(?:#.*)?)?$")
    for lineno, raw in enumerate(text.removeprefix("\ufeff").splitlines(), start=1):
        line = raw.strip(" \t")
        if not line or line.startswith("#"):
            continue
        if line.startswith(("export ", "export\t")):
            line = line[6:].lstrip(" \t")
        if "=" not in line:
            raise DeployConfigError(f"Invalid .env syntax at line {lineno}: missing '='.")
        key, raw_val = (p.strip(" \t") for p in line.split("=", 1))
        if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key):
            raise DeployConfigError(f"Invalid .env variable name at line {lineno}: {key!r}.")
        if raw_val.startswith('"'):
            if (m := dq.match(raw_val)) is None:
                raise DeployConfigError(f"Malformed double-quoted value at line {lineno}.")
            out[key] = re.sub(r'\\([nrt"\\])', lambda g: esc[g.group(1)], m.group(1))
        elif raw_val.startswith("'"):
            if (m := sq.match(raw_val)) is None:
                raise DeployConfigError(f"Malformed single-quoted value at line {lineno}.")
            out[key] = m.group(1)
        else:
            out[key] = re.split(r"[ \t]+#", line.split("=", 1)[1], maxsplit=1)[0].strip(" \t")
    return out


def load_env_values(
    env_file: Path, *, explicit: bool = False, base_env: Mapping[str, str] | None = None
) -> dict[str, str]:
    """Load .env over ``base_env`` (or ``os.environ``); keys in .env override shell vars."""
    merged = dict(os.environ if base_env is None else base_env)
    path = env_file.expanduser()
    if path.is_symlink():
        raise DeployConfigError(f"Refusing symlink env file: {path}")
    if not path.exists():
        if explicit:
            raise DeployConfigError(f"Specified env file does not exist: {path}")
        return merged
    st = path.lstat()
    if not stat.S_ISREG(st.st_mode):
        raise DeployConfigError(f"Env file is not a regular file: {path}")
    if sys.platform != "win32" and (st.st_mode & stat.S_IWOTH):
        raise DeployConfigError(f"Refusing world-writable env file (run chmod 600): {path}")
    merged.update(parse_env_text(path.read_text(encoding="utf-8")))
    return merged


def _port(raw: str | None, default: int, name: str) -> int:
    if not (v := (raw or "").strip()):
        return default
    if not v.isdigit() or not (1 <= int(v) <= 65535):
        raise DeployConfigError(f"{name} must be 1..65535, got {raw!r}.")
    return int(v)


def _file_opt(raw: str, name: str) -> str | None:
    if not (v := raw.strip()):
        return None
    if not (p := Path(v).expanduser()).is_file():
        raise DeployConfigError(f"{name} does not exist: {p}")
    return str(p)


def _build_api_config(env: Mapping[str, str]) -> HaApiConfig | None:
    if not (token := env.get("HA_TOKEN", "").strip()):
        return None
    if raw_url := env.get("HA_URL", "").strip():
        try:
            u = urlparse.urlsplit(raw_url)
            port_num = u.port
        except ValueError as exc:
            raise DeployConfigError("HA_URL must be a plain http:// or https:// origin.") from exc
        host = u.hostname or ""
        if (
            u.scheme not in {"http", "https"}
            or not host
            or u.username is not None
            or u.password is not None
            or u.path not in {"", "/"}
            or u.query
            or u.fragment
            or (port_num is not None and not (1 <= port_num <= 65535))
        ):
            raise DeployConfigError("HA_URL must be a plain http:// or https:// origin.")
        h = f"[{host}]" if ":" in host else host
        origin = f"{u.scheme}://{h}:{port_num}" if port_num else f"{u.scheme}://{h}"
    else:
        if not (raw_host := env.get("HA_HOST", "").strip()):
            raise DeployConfigError("HA_TOKEN is set; set HA_URL or HA_HOST in .env.")
        scheme = (env.get("HA_SCHEME", "https").strip() or "https").lower()
        if scheme not in {"http", "https"}:
            raise DeployConfigError("HA_SCHEME must be 'http' or 'https'.")
        bare = raw_host.strip("[]")
        h = f"[{bare}]" if ":" in bare else bare
        origin = f"{scheme}://{h}:{_port(env.get('HA_PORT'), 8123, 'HA_PORT')}"
    tls = env.get("HA_VERIFY_TLS", "").strip().lower()
    if tls not in {"", "1", "true", "yes", "on", "0", "false", "no", "off"}:
        raise DeployConfigError(f"Invalid boolean for HA_VERIFY_TLS: {tls!r}")
    return HaApiConfig(
        origin,
        token,
        tls not in {"0", "false", "no", "off"},
        _file_opt(env.get("HA_CA_BUNDLE", ""), "HA_CA_BUNDLE"),
    )


def build_config(
    env: Mapping[str, str],
    *,
    transport_override: str | None = None,
    config_dir_override: str | None = None,
    no_api: bool = False,
) -> DeployConfig:
    """Validate and construct ``DeployConfig`` from merged env values and CLI overrides."""
    raw_k = env.get("DEPLOY_TRANSPORT", "ssh") if transport_override is None else transport_override
    if (kind := raw_k.strip().lower() or "ssh") not in {"ssh", "local"}:
        raise DeployConfigError("DEPLOY_TRANSPORT must be 'ssh' or 'local'.")
    raw_dir = (
        env.get("HA_CONFIG_DIR", "") if config_dir_override is None else config_dir_override
    ).strip()
    ha_api = None if no_api else _build_api_config(env)
    if kind == "local":
        p = Path(raw_dir).expanduser() if raw_dir else None
        if p is None or p.is_symlink() or not p.is_dir():
            raise DeployConfigError(
                "Local transport requires an existing non-symlink HA_CONFIG_DIR."
            )
        return DeployConfig("local", str(p.resolve()), None, ha_api)
    rdir = (raw_dir or "/config").rstrip("/") or "/"
    if not rdir.startswith("/") or ".." in rdir.split("/"):
        raise DeployConfigError("HA_CONFIG_DIR for SSH must be an absolute POSIX path.")
    host = (env.get("SSH_HOST", "").strip() or env.get("HA_HOST", "").strip()).strip("[]")
    if not host or any(c.isspace() for c in host):
        raise DeployConfigError("Set SSH_HOST (or HA_HOST) in .env for SSH transport.")
    user = env.get("SSH_USER", "root").strip() or "root"
    if any(c.isspace() for c in user) or user.startswith("-"):
        raise DeployConfigError(f"Invalid SSH_USER: {user!r}")
    strict_raw = (env.get("SSH_STRICT_HOST_KEY_CHECKING", "yes").strip() or "yes").lower()
    if strict_raw not in {"yes", "accept-new"}:
        raise DeployConfigError("SSH_STRICT_HOST_KEY_CHECKING must be 'yes' or 'accept-new'.")
    strict: Literal["yes", "accept-new"] = "accept-new" if strict_raw == "accept-new" else "yes"
    pw = env.get("SSH_PASSWORD", "") or None
    if pw is not None and any(c in pw for c in ("\x00", "\r", "\n")):
        raise DeployConfigError("SSH_PASSWORD must not contain NUL or newline characters.")
    ssh = SshConfig(
        host,
        _port(env.get("SSH_PORT"), 22, "SSH_PORT"),
        user,
        rdir,
        _file_opt(env.get("SSH_KEY_PATH", ""), "SSH_KEY_PATH"),
        pw,
        strict,
    )
    return DeployConfig("ssh", rdir, ssh, ha_api)


def _hash_tree(root: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for dp, dirs, files in os.walk(root, followlinks=False):
        cur = Path(dp)
        dirs[:] = sorted(
            d for d in dirs if d not in {"__pycache__", "__MACOSX"} and not (cur / d).is_symlink()
        )
        for name in sorted(files):
            if (
                name in {".DS_Store", "Thumbs.db"}
                or name.startswith("._")
                or name.lower().endswith((".pyc", ".pyo"))
            ):
                continue
            if not (p := cur / name).is_symlink() and p.is_file():
                out[p.relative_to(root).as_posix()] = hashlib.sha256(p.read_bytes()).hexdigest()
    return out


def _read_version(root: Path) -> str | None:
    if (m := root / "manifest.json").is_file() and not m.is_symlink():
        with contextlib.suppress(OSError, json.JSONDecodeError):
            data: object = json.loads(m.read_text(encoding="utf-8"))
            if isinstance(data, dict) and isinstance(data.get("version"), str):
                return str(data["version"])
    return None


def compute_diff(local: Mapping[str, str], remote: Mapping[str, str]) -> FileDiff:
    """Compute sorted added, modified, and removed relative paths."""
    return FileDiff(
        tuple(sorted(p for p in local if p not in remote)),
        tuple(sorted(p for p in local if p in remote and local[p] != remote[p])),
        tuple(sorted(p for p in remote if p not in local)),
    )


def _build_tar_gz(root: Path, files: Mapping[str, str]) -> bytes:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        for rel in sorted(files):
            data = (root / rel).read_bytes()
            info = tarfile.TarInfo(name=rel)
            info.size, info.mode, info.mtime = len(data), 0o644, 0
            tf.addfile(info, io.BytesIO(data))
    return buf.getvalue()


class _RedirectPolicy(urlreq.HTTPRedirectHandler):
    def __init__(self, *, block_all: bool) -> None:
        super().__init__()
        self._block_all = block_all

    @override
    def redirect_request(
        self,
        req: urlreq.Request,
        fp: IO[bytes],
        code: int,
        msg: str,
        headers: http.client.HTTPMessage,
        newurl: str,
    ) -> urlreq.Request | None:
        del msg, headers
        with contextlib.suppress(OSError):
            fp.close()
        if self._block_all:
            raise DeployRuntimeError(f"HA API returned unexpected redirect ({code}); refusing.")
        target = urlparse.urljoin(req.full_url, newurl)
        u = urlparse.urlsplit(target)
        if u.scheme != "https" or not u.hostname:
            raise DeployRuntimeError(f"Refusing non-HTTPS redirect: {target}")
        old = (urlparse.urlsplit(req.full_url).hostname or "").lower()
        hdrs = {
            k: v
            for k, v in req.header_items()
            if u.hostname.lower() == old or k.lower() != "authorization"
        }
        return urlreq.Request(target, headers=hdrs, method=req.get_method())


def _safe_extract_zip(zip_bytes: bytes, dest: Path) -> None:
    try:
        ctx = zipfile.ZipFile(io.BytesIO(zip_bytes), "r")
    except zipfile.BadZipFile as exc:
        raise DeployRuntimeError(f"Invalid release ZIP archive: {exc}") from exc
    with ctx as zf:
        for info in zf.infolist():
            if ((info.external_attr >> 16) & 0o170000) == stat.S_IFLNK:
                raise DeployRuntimeError(f"Refusing symlink in release ZIP: {info.filename}")
            parts = Path(info.filename).parts
            if info.filename.startswith("/") or "\\" in info.filename or ".." in parts:
                raise DeployRuntimeError(f"Refusing unsafe path in release ZIP: {info.filename}")
            if not info.is_dir():
                out = dest / Path(*parts)
                out.parent.mkdir(parents=True, exist_ok=True)
                out.write_bytes(zf.read(info))


def _find_extracted(root: Path, relpath: str) -> Path | None:
    if (direct := root / relpath).is_dir():
        return direct
    return next(
        (c / relpath for c in sorted(root.iterdir()) if c.is_dir() and (c / relpath).is_dir()), None
    )


def _prepare_release_source(
    tag: str,
    temp_dir: Path,
    env: Mapping[str, str],
    *,
    include_blueprints: bool,
    fetch_bytes: Callable[[urlreq.Request, float], bytes] | None = None,
) -> tuple[str, str, Path, Path | None]:
    if tag != "latest" and not re.fullmatch(r"v[0-9A-Za-z._-]+", tag):
        raise DeployConfigError(f"Invalid release tag: {tag!r}")
    slug = "latest" if tag == "latest" else f"tags/{tag}"
    headers = {"Accept": "application/vnd.github+json", "User-Agent": f"meltem-deploy/{DOMAIN}"}
    if tok := (env.get("GITHUB_TOKEN", "").strip() or env.get("GH_TOKEN", "").strip()):
        headers["Authorization"] = f"Bearer {tok}"
    opener = urlreq.build_opener(
        urlreq.HTTPSHandler(context=ssl.create_default_context()), _RedirectPolicy(block_all=False)
    )

    def _get(url: str, timeout: float) -> bytes:
        req = urlreq.Request(url, headers=headers)
        if fetch_bytes is not None:
            return fetch_bytes(req, timeout)
        try:
            with opener.open(req, timeout=timeout) as resp:
                return bytes(resp.read())
        except (urlerror.URLError, OSError, http.client.HTTPException) as exc:
            raise DeployRuntimeError(f"GitHub request failed ({url}): {exc}") from exc

    try:
        meta: object = json.loads(
            _get(f"https://api.github.com/repos/{GITHUB_REPO}/releases/{slug}", 30.0).decode()
        )
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise DeployRuntimeError(f"Invalid JSON from GitHub releases API: {exc}") from exc
    if not isinstance(meta, dict):
        raise DeployRuntimeError("Unexpected GitHub release response.")
    tag_name, zip_url = str(meta.get("tag_name") or tag), str(meta.get("zipball_url") or "")
    raw_assets = meta.get("assets")
    if isinstance(raw_assets, list):
        for a in raw_assets:
            if (
                isinstance(a, dict)
                and str(a.get("name", "")).endswith(".zip")
                and isinstance(a.get("browser_download_url"), str)
            ):
                zip_url = str(a["browser_download_url"])
                break
    if not zip_url.startswith("https://"):
        raise DeployRuntimeError(f"No HTTPS ZIP asset found for release {tag_name}.")
    ext = temp_dir / "release"
    ext.mkdir(parents=True, exist_ok=True)
    _safe_extract_zip(_get(zip_url, 60.0), ext)
    if (found := _find_extracted(ext, INTEGRATION_RELPATH)) is None:
        raise DeployRuntimeError(f"Release {tag_name} is missing {INTEGRATION_RELPATH}.")
    bp = _find_extracted(ext, BLUEPRINTS_RELPATH) if include_blueprints else None
    return (
        f"GitHub Release {tag_name}",
        _read_version(found) or tag_name.removeprefix("v"),
        found,
        bp,
    )


def _prepare_local_source(
    repo_root: Path, *, run_build: bool, skip_build_check: bool, include_blueprints: bool
) -> tuple[str, str, Path, Path | None]:
    src = repo_root / INTEGRATION_RELPATH
    if not (ver := _read_version(src)):
        raise DeployConfigError(f"Missing valid manifest.json in {src}")
    if not skip_build_check:
        cmd = ["npm", "run", "--silent", "build" if run_build else "build:check"]
        try:
            proc = subprocess.run(cmd, cwd=repo_root, capture_output=True, text=True, check=False)
        except FileNotFoundError as exc:
            raise DeployRuntimeError("npm not found (pass --skip-build-check to bypass).") from exc
        if proc.returncode != 0:
            raise DeployRuntimeError(
                f"`{' '.join(cmd)}` failed: {(proc.stderr or proc.stdout).strip()}"
            )
    bp = repo_root / BLUEPRINTS_RELPATH
    return ("local working tree", ver, src, bp if include_blueprints and bp.is_dir() else None)


class LocalTransport:
    """Sync directly into a mounted or local Home Assistant config directory."""

    def __init__(self, config_dir: str) -> None:
        self._root = Path(config_dir)

    def describe(self) -> str:
        return f"local:{self._root}"

    def inspect(self, rel_subdir: str) -> tuple[bool, str | None, dict[str, str]]:
        target = self._root / rel_subdir
        if target.is_symlink():
            raise DeployRuntimeError(f"Refusing symlink target directory: {target}")
        return (
            (True, _read_version(target), _hash_tree(target))
            if target.exists()
            else (False, None, {})
        )

    def deploy(self, rel_subdir: str, src_dir: Path, files: Mapping[str, str]) -> None:
        target = self._root / rel_subdir
        if target.is_symlink():
            raise DeployRuntimeError(f"Refusing symlink target directory: {target}")
        target.parent.mkdir(parents=True, exist_ok=True)
        stage = Path(tempfile.mkdtemp(prefix=f".{target.name}.stage-", dir=target.parent))
        backup = target.parent / f".{target.name}.old-{os.getpid()}"
        try:
            for rel in sorted(files):
                dst = stage / rel
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src_dir / rel, dst)
            shutil.copymode(target if target.exists() else target.parent, stage)
            if target.exists():
                shutil.rmtree(backup, ignore_errors=True)
                target.rename(backup)
            stage.rename(target)
        except OSError as exc:
            if backup.exists() and not target.exists():
                with contextlib.suppress(OSError):
                    backup.rename(target)
            raise DeployRuntimeError(f"Local deploy failed for {target}: {exc}") from exc
        finally:
            shutil.rmtree(stage, ignore_errors=True)
            shutil.rmtree(backup, ignore_errors=True)


class SshTransport:
    """Sync to a remote Home Assistant host via OpenSSH + ``tar | ssh``."""

    def __init__(self, cfg: SshConfig) -> None:
        self._cfg = cfg

    def describe(self) -> str:
        return f"ssh://{self._cfg.user}@{self._cfg.host}:{self._cfg.port}{self._cfg.config_dir}"

    def _remote_path(self, rel_subdir: str) -> str:
        prefix = "" if self._cfg.config_dir == "/" else self._cfg.config_dir.rstrip("/")
        return f"{prefix}/{rel_subdir}"

    def _run_ssh(
        self, script: str, *, stdin_bytes: bytes | None = None, timeout: float = 60.0
    ) -> subprocess.CompletedProcess[bytes]:
        c = self._cfg
        cmd = [
            "ssh",
            "-p",
            str(c.port),
            "-o",
            f"StrictHostKeyChecking={c.strict_host_key_checking}",
            "-o",
            "ConnectTimeout=15",
        ]
        cmd += ["-o", "BatchMode=yes"] if not c.password else []
        cmd += ["-i", c.key_path, "-o", "IdentitiesOnly=yes"] if c.key_path else []
        cmd += ["--", f"{c.user}@{c.host}", f"sh -c {shlex.quote(script)}"]
        env = os.environ.copy()
        askpass: tempfile.TemporaryDirectory[str] | None = None
        try:
            if c.password:
                askpass = tempfile.TemporaryDirectory(prefix="meltem-askpass-")
                helper = Path(askpass.name) / "askpass.sh"
                helper.write_text('#!/bin/sh\nprintf "%s\\n" "$_MELTEM_SSH_PW"\n', encoding="utf-8")
                os.chmod(helper, 0o700)
                env.update(
                    {
                        "SSH_ASKPASS": str(helper),
                        "SSH_ASKPASS_REQUIRE": "force",
                        "DISPLAY": env.get("DISPLAY", ":0"),
                        "_MELTEM_SSH_PW": c.password,
                    }
                )
            return subprocess.run(
                cmd,
                input=stdin_bytes,
                capture_output=True,
                env=env,
                timeout=timeout,
                start_new_session=bool(c.password) and os.name == "posix",
                check=False,
            )
        except FileNotFoundError as exc:
            raise DeployRuntimeError("OpenSSH 'ssh' executable not found on PATH.") from exc
        except subprocess.TimeoutExpired as exc:
            raise DeployRuntimeError(f"SSH command timed out after {int(timeout)}s.") from exc
        finally:
            if askpass is not None:
                askpass.cleanup()

    def inspect(self, rel_subdir: str) -> tuple[bool, str | None, dict[str, str]]:
        tq = shlex.quote(self._remote_path(rel_subdir))
        script = (
            f'set -eu; T={tq}; [ ! -L "$T" ] || {{ echo "TARGET_IS_SYMLINK" >&2; exit 4; }}; '
            '[ -e "$T" ] || { echo "STATUS=MISSING"; exit 0; }; echo "STATUS=PRESENT"; '
            'if [ -f "$T/manifest.json" ]; then echo "MANIFEST_BEGIN"; cat -- "$T/manifest.json"; echo ""; echo "MANIFEST_END"; fi; '
            'if command -v sha256sum >/dev/null 2>&1; then H="sha256sum"; elif command -v shasum >/dev/null 2>&1; then H="shasum -a 256"; else H="openssl dgst -sha256 -r"; fi; '
            "echo \"FILES_BEGIN\"; cd -- \"$T\"; find . \\( -type d \\( -name '__pycache__' -o -name '__MACOSX' \\) -prune \\) -o "
            "\\( -type f ! -name '*.pyc' ! -name '*.pyo' ! -name '.DS_Store' ! -name '._*' \\) -print "
            '| sort | while IFS= read -r f; do rel="${f#./}"; out=$($H < "$f"); printf "%s\\t%s\\n" "${out%% *}" "$rel"; done; echo "FILES_END"'
        )
        p = self._run_ssh(script)
        if p.returncode != 0:
            raise DeployRuntimeError(
                f"SSH inspect failed (exit {p.returncode}): {p.stderr.decode('utf-8', 'replace').strip()}"
            )
        return _parse_remote_inspect(p.stdout.decode("utf-8", "replace"))

    def deploy(self, rel_subdir: str, src_dir: Path, files: Mapping[str, str]) -> None:
        target = self._remote_path(rel_subdir)
        parent = target.rsplit("/", 1)[0] or "/"
        script = (
            f"set -eu; P={shlex.quote(parent)}; T={shlex.quote(target)}; "
            'mkdir -p -- "$P"; [ ! -L "$T" ] || { echo "TARGET_IS_SYMLINK" >&2; exit 4; }; '
            'S=$(mktemp -d "$P/.meltem-stage.XXXXXX"); OLD="$P/.meltem-old.$$"; '
            'trap \'rm -rf -- "$S"\' EXIT; tar -xzf - -C "$S"; chmod 755 "$S"; '
            'if [ -e "$T" ]; then rm -rf -- "$OLD"; mv -- "$T" "$OLD"; fi; '
            'if ! mv -- "$S" "$T"; then [ -e "$OLD" ] && mv -- "$OLD" "$T" || true; exit 1; fi; rm -rf -- "$OLD"'
        )
        p = self._run_ssh(script, stdin_bytes=_build_tar_gz(src_dir, files))
        if p.returncode != 0:
            raise DeployRuntimeError(
                f"SSH deploy failed (exit {p.returncode}): {p.stderr.decode('utf-8', 'replace').strip()}"
            )


def _parse_remote_inspect(output: str) -> tuple[bool, str | None, dict[str, str]]:
    lines = output.splitlines()
    if not lines or lines[0] == "STATUS=MISSING":
        return (False, None, {})
    manifest_lines: list[str] = []
    files: dict[str, str] = {}
    sec = ""
    for line in lines:
        if line in {"MANIFEST_BEGIN", "FILES_BEGIN", "MANIFEST_END", "FILES_END"}:
            sec = line if line.endswith("_BEGIN") else ""
        elif sec == "MANIFEST_BEGIN":
            manifest_lines.append(line)
        elif sec == "FILES_BEGIN" and "\t" in line:
            digest, rel = line.split("\t", 1)
            files[rel] = digest.strip()
    ver: str | None = None
    if manifest_lines:
        with contextlib.suppress(json.JSONDecodeError):
            parsed: object = json.loads("\n".join(manifest_lines))
            if isinstance(parsed, dict) and isinstance(parsed.get("version"), str):
                ver = str(parsed["version"])
    return (True, ver, files)


def filter_domain_log_lines(log_text: str, domain: str) -> list[str]:
    """Return WARNING/ERROR/CRITICAL log entries mentioning ``domain``."""
    matched: list[str] = []
    in_alert = False
    for line in log_text.splitlines():
        if m := _HA_LOG_RE.match(line):
            in_alert = m.group(1) in {"WARNING", "ERROR", "CRITICAL"} and domain in line
        if in_alert and domain in line:
            matched.append(line)
    return matched


class HaApiClient:
    """Minimal stdlib urllib client for Home Assistant config, restart, and logs."""

    def __init__(self, cfg: HaApiConfig) -> None:
        self._cfg = cfg
        ctx = ssl.create_default_context(cafile=cfg.ca_bundle)
        if not cfg.verify_tls:
            ctx.check_hostname, ctx.verify_mode = False, ssl.CERT_NONE
        self._opener = urlreq.build_opener(
            urlreq.HTTPHandler(), urlreq.HTTPSHandler(context=ctx), _RedirectPolicy(block_all=True)
        )

    def _request(self, method: str, path: str, *, timeout: float = 15.0) -> bytes:
        hdrs = {"Authorization": f"Bearer {self._cfg.token}", "Content-Type": "application/json"}
        req = urlreq.Request(
            f"{self._cfg.origin}{path}",
            method=method,
            data=b"{}" if method == "POST" else None,
            headers=hdrs,
        )
        try:
            with self._opener.open(req, timeout=timeout) as resp:
                return bytes(resp.read())
        except urlerror.HTTPError as exc:
            raise DeployRuntimeError(
                f"HA API {method} {path} returned HTTP {exc.code}: {exc.read(2048).decode('utf-8', 'replace').strip()}"
            ) from exc
        except (urlerror.URLError, OSError, http.client.HTTPException) as exc:
            raise DeployRuntimeError(f"HA API {method} {path} failed: {exc}") from exc

    def _json(self, method: str, path: str, *, timeout: float = 15.0) -> dict[str, object]:
        try:
            data: object = json.loads(self._request(method, path, timeout=timeout).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise DeployRuntimeError(f"Invalid JSON response from {path}: {exc}") from exc
        if not isinstance(data, dict):
            raise DeployRuntimeError(f"Unexpected non-object response from {path}.")
        return data

    def get_config(self) -> dict[str, object]:
        return self._json("GET", "/api/config")

    def check_config(self) -> tuple[bool, str]:
        data = self._json("POST", "/api/config/core/check_config", timeout=60.0)
        return (data.get("result") == "valid", str(data.get("errors") or ""))

    def trigger_restart(self) -> bool:
        try:
            self._request("POST", "/api/services/homeassistant/restart")
            return False
        except DeployRuntimeError as exc:
            c = exc.__cause__
            if (isinstance(c, urlerror.HTTPError) and c.code in {502, 503, 504}) or isinstance(
                c, _SHUTDOWN_EXCS
            ):
                return True
            raise

    def wait_for_restart(
        self,
        *,
        timeout: float,
        saw_down: bool = False,
        sleep: Callable[[float], None] = time.sleep,
        monotonic: Callable[[], float] = time.monotonic,
    ) -> dict[str, object]:
        deadline, down = monotonic() + timeout, saw_down
        while monotonic() < deadline:
            try:
                cfg = self.get_config()
                if down and cfg.get("state") == "RUNNING":
                    return cfg
                if not down and cfg.get("state") in {"STOPPING", "FINAL_WRITE", "NOT_RUNNING"}:
                    down = True
            except DeployRuntimeError:
                down = True
            sleep(min(2.0, max(0.1, deadline - monotonic())))
        raise DeployRuntimeError(f"Home Assistant did not return within {int(timeout)}s.")

    def get_domain_error_lines(self, domain: str) -> list[str] | None:
        try:
            raw = self._request("GET", "/api/error_log")
        except DeployRuntimeError as exc:
            if isinstance(exc.__cause__, urlerror.HTTPError) and exc.__cause__.code in {404, 410}:
                return None
            raise
        return filter_domain_log_lines(raw.decode("utf-8", "replace"), domain)


def _restart_and_verify(
    api: HaApiClient | None, transport: LocalTransport | SshTransport, *, timeout: float
) -> int:
    if api is None:
        if isinstance(transport, SshTransport):
            res = transport._run_ssh(
                "command -v ha >/dev/null 2>&1 || exit 127; ha core check && ha core restart",
                timeout=max(60.0, timeout),
            )
            if res.returncode == 0:
                print("==> Triggered 'ha core restart' over SSH.")
                return 0
            if res.returncode != 127:
                print(
                    f"ERROR: 'ha core check/restart' failed: {res.stderr.decode('utf-8', 'replace').strip()}",
                    file=sys.stderr,
                )
                return 1
        print("NOTE: HA_TOKEN not configured (or --no-api set); restart Home Assistant manually.")
        return 0
    valid, errors = api.check_config()
    if not valid:
        print(f"ERROR: Config check failed; aborting restart: {errors}", file=sys.stderr)
        return 1
    info = api.wait_for_restart(timeout=timeout, saw_down=api.trigger_restart())
    print(f"==> Home Assistant v{info.get('version', '?')} is back online.")
    logs = api.get_domain_error_lines(DOMAIN)
    if logs:
        print(
            f"WARNING: {len(logs)} warning/error log line(s) for {DOMAIN}:\n"
            + "\n".join(f"  {ln}" for ln in logs[-15:])
        )
    elif logs is not None:
        print(f"==> Error log check clean for {DOMAIN}.")
    return 0


def _print_diff(label: str, diff: FileDiff) -> None:
    print(
        f"{label:12}: +{len(diff.added)} added, ~{len(diff.modified)} modified, -{len(diff.removed)} removed"
    )
    for pfx, items in (("+", diff.added), ("~", diff.modified), ("-", diff.removed)):
        for path in items[:10]:
            print(f"  {pfx} {path}")
        if len(items) > 10:
            print(f"  {pfx} ... and {len(items) - 10} more")


def _apply(
    args: argparse.Namespace,
    ver: str,
    src: Path,
    files: Mapping[str, str],
    bp_dir: Path | None,
    bp_files: Mapping[str, str] | None,
    diff: FileDiff,
    bp_diff: FileDiff | None,
    transport: LocalTransport | SshTransport,
    api: HaApiClient | None,
) -> int:
    if not (diff.has_changes or (bp_diff is not None and bp_diff.has_changes)) and not args.force:
        print("\nTarget is already up to date (0 file differences). Pass --force to redeploy.")
        return 0
    if not args.yes:
        if not sys.stdin.isatty():
            raise DeployConfigError("Live --apply requires a TTY or --yes.")
        if input(
            f"Deploy {DOMAIN} v{ver} to {transport.describe()}? [y/N]: "
        ).strip().lower() not in {"y", "yes"}:
            print("Aborted.")
            return 1
    if diff.has_changes or args.force:
        print(f"==> Deploying {len(files)} files to {INTEGRATION_RELPATH}...", flush=True)
        transport.deploy(INTEGRATION_RELPATH, src, files)
    if bp_diff is not None and bp_dir and bp_files and (bp_diff.has_changes or args.force):
        print(f"==> Syncing {len(bp_files)} blueprint(s)...", flush=True)
        transport.deploy(BLUEPRINTS_RELPATH, bp_dir, bp_files)
    if args.restart:
        return _restart_and_verify(api, transport, timeout=float(args.timeout))
    print("==> Deploy complete. Restart Home Assistant Core to load changes.")
    return 0


def _run(args: argparse.Namespace, env: Mapping[str, str], *, repo_root: Path) -> int:
    if (args.yes or args.restart or args.force) and not args.apply:
        raise DeployConfigError("--yes, --restart, and --force require --apply.")
    if args.build and (args.release is not None or args.skip_build_check):
        raise DeployConfigError("--build cannot be combined with --release or --skip-build-check.")
    if args.timeout <= 0:
        raise DeployConfigError("--timeout must be positive.")
    cfg = build_config(
        env,
        transport_override=args.transport,
        config_dir_override=args.config_dir,
        no_api=bool(args.no_api),
    )
    transport: LocalTransport | SshTransport
    if cfg.transport == "local":
        transport = LocalTransport(cfg.config_dir)
    else:
        assert cfg.ssh is not None
        transport = SshTransport(cfg.ssh)
    api = HaApiClient(cfg.ha_api) if cfg.ha_api is not None else None
    with tempfile.TemporaryDirectory(prefix="meltem-deploy-") as tmp:
        label, ver, src, bp_dir = (
            _prepare_release_source(
                str(args.release), Path(tmp), env, include_blueprints=bool(args.blueprints)
            )
            if args.release is not None
            else _prepare_local_source(
                repo_root,
                run_build=bool(args.build),
                skip_build_check=bool(args.skip_build_check),
                include_blueprints=bool(args.blueprints),
            )
        )
        files = _hash_tree(src)
        bp_files = _hash_tree(bp_dir) if bp_dir is not None else None
        installed, remote_ver, remote_files = transport.inspect(INTEGRATION_RELPATH)
        diff = compute_diff(files, remote_files)
        bp_diff = (
            compute_diff(bp_files, transport.inspect(BLUEPRINTS_RELPATH)[2]) if bp_files else None
        )
        print(
            f"Integration : Meltem Modbus ({DOMAIN})\nSource      : {label} — v{ver} ({len(files)} files)\nTarget      : {transport.describe()}\nInstalled   : {'v' + (remote_ver or 'unknown') if installed else 'not installed'}"
        )
        if api is not None:
            info = api.get_config()
            print(
                f"HA Instance : {info.get('location_name', 'HA')} v{info.get('version', '?')} ({info.get('state', '?')})"
            )
        _print_diff("File diff", diff)
        if bp_diff is not None:
            _print_diff("Blueprints", bp_diff)
        if not args.apply:
            print("\nDry run complete — pass --apply to deploy (add --restart to restart HA).")
            return 0
        return _apply(args, ver, src, files, bp_dir, bp_files, diff, bp_diff, transport, api)


def main(argv: Sequence[str] | None = None, *, repo_root: Path = REPO_ROOT) -> int:
    """CLI entrypoint for ``python -m tools.deploy_ha``."""
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--env-file", default=None, help="Path to .env file (default: .env).")
    p.add_argument("--transport", choices=("ssh", "local"), default=None)
    p.add_argument("--config-dir", default=None, help="Override HA_CONFIG_DIR.")
    p.add_argument("--release", nargs="?", const="latest", default=None, metavar="TAG")
    p.add_argument("--timeout", type=float, default=180.0)
    for flag in (
        "--apply",
        "--yes",
        "--restart",
        "--force",
        "--build",
        "--skip-build-check",
        "--blueprints",
        "--no-api",
    ):
        p.add_argument(flag, action="store_true")
    env: dict[str, str] = {}
    try:
        args = p.parse_args(argv)
        env = load_env_values(
            Path(args.env_file) if args.env_file else (repo_root / ".env"),
            explicit=args.env_file is not None,
        )
        return _run(args, env, repo_root=repo_root)
    except KeyboardInterrupt:
        print("\nAborted.", file=sys.stderr)
        return 130
    except (DeployConfigError, DeployRuntimeError) as exc:
        msg = str(exc)
        for key in ("HA_TOKEN", "SSH_PASSWORD", "GITHUB_TOKEN", "GH_TOKEN"):
            if secret := env.get(key, "").strip():
                msg = msg.replace(secret, "***")
        print(
            f"{'CONFIG ERROR' if isinstance(exc, DeployConfigError) else 'ERROR'}: {msg}",
            file=sys.stderr,
        )
        return 2 if isinstance(exc, DeployConfigError) else 1


if __name__ == "__main__":
    if __package__ in {None, ""} and str(REPO_ROOT) not in sys.path:
        sys.path.insert(0, str(REPO_ROOT))
    raise SystemExit(main())
