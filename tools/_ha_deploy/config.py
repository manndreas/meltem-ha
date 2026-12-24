"""Environment parsing, deployment config validation, and version comparison helpers."""

from __future__ import annotations

import ipaddress
import os
import re
import urllib.parse
from pathlib import Path
from typing import Literal

from .models import DeployConfig, DeployConfigError, HaApiConfig, SshConfig

_VALID_HOST_LABEL_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$", re.IGNORECASE)
_VALID_TOKEN_RE = re.compile(r"^[A-Za-z0-9._-]+$")
# Disallow leading '-' so SSH destinations cannot be parsed as OpenSSH CLI flags.
_VALID_SSH_USER_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9._-]*$")
_DOUBLE_QUOTE_ESCAPE_RE = re.compile(r'\\([nrt"\\])')
# Accepts SemVer ("6.1.0-rc.2+build") and HA PEP 440 calendar betas ("2026.12.3b1").
_VERSION_RE = re.compile(
    r"^v?(\d+)\.(\d+)\.(\d+)(?:[-.]([0-9A-Za-z.-]+)|([A-Za-z][0-9A-Za-z.-]*))?(?:\+[0-9A-Za-z.-]+)?$"
)
_ESCAPE_MAP = {"n": "\n", "r": "\r", "t": "\t", '"': '"', "\\": "\\"}


def parse_env_text(text: str) -> dict[str, str]:
    """Parse a .env file using POSIX-compatible KEY=VALUE rules without external packages."""
    values: dict[str, str] = {}
    for line_no, raw_line in enumerate(text.removeprefix("\ufeff").splitlines(), start=1):
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].strip()
        if "=" not in line:
            raise DeployConfigError(f"Invalid .env syntax at line {line_no}: missing '='.")
        key, raw_value = line.split("=", 1)
        key = key.strip()
        if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key):
            raise DeployConfigError(f"Invalid .env variable name at line {line_no}: {key!r}.")
        values[key] = _unquote_env_value(raw_value.strip(), line_no)
    return values


def _parse_quoted_env_value(value: str, line_no: int) -> str:
    quote = value[0]
    escaped = False
    end_idx: int | None = None
    for idx in range(1, len(value)):
        ch = value[idx]
        if quote == '"' and escaped:
            escaped = False
            continue
        if quote == '"' and ch == "\\":
            escaped = True
            continue
        if ch == quote:
            end_idx = idx
            break
    if end_idx is None:
        raise DeployConfigError(f"Unterminated quote in .env at line {line_no}.")
    trailing = value[end_idx + 1 :]
    if trailing and not re.fullmatch(r"\s*(?:#.*)?", trailing):
        raise DeployConfigError(f"Unexpected trailing characters in .env at line {line_no}.")
    inner = value[1:end_idx]
    if quote == '"':
        return _DOUBLE_QUOTE_ESCAPE_RE.sub(lambda m: _ESCAPE_MAP[m.group(1)], inner)
    return inner


def _unquote_env_value(value: str, line_no: int) -> str:
    if not value:
        return ""
    if value[0] in {"'", '"'}:
        return _parse_quoted_env_value(value, line_no)
    return re.split(r"\s+#", value, maxsplit=1)[0].strip()


def load_env_values(
    env_file: Path,
    *,
    explicit_env_file: bool,
    fallback_environ: dict[str, str] | None = None,
) -> dict[str, str]:
    """Load configuration from ``env_file`` (preferred) falling back to process environment."""
    base = dict(os.environ if fallback_environ is None else fallback_environ)
    if env_file.is_file():
        parsed = parse_env_text(env_file.read_text(encoding="utf-8-sig"))
        # Any key present in .env (even when empty) overrides stale shell environment values.
        base.update(parsed)
        return base
    if explicit_env_file:
        raise DeployConfigError(f"Specified env file does not exist: {env_file}")
    return base


def _parse_bool(value: str | None, *, default: bool, name: str) -> bool:
    if value is None or value.strip() == "":
        return default
    normalized = value.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    raise DeployConfigError(f"Invalid boolean for {name}: expected true/false.")


def _validate_hostname(host: str, name: str) -> str:
    cleaned = host.strip()
    if not cleaned:
        raise DeployConfigError(f"Set {name} in .env (or pass --env-file).")
    has_left = cleaned.startswith("[")
    has_right = cleaned.endswith("]")
    if has_left != has_right:
        raise DeployConfigError(f"Set {name} to a valid hostname or IP address in .env.")
    bare = cleaned[1:-1] if has_left else cleaned
    if ":" in bare:
        try:
            ip = ipaddress.ip_address(bare)
        except ValueError as err:
            raise DeployConfigError(
                f"Set {name} to a valid hostname or IP address (without port) in .env."
            ) from err
        return str(ip)
    if has_left:
        raise DeployConfigError(f"Set {name} to a valid hostname or IP address in .env.")
    if re.fullmatch(r"[0-9.]+", bare):
        try:
            return str(ipaddress.IPv4Address(bare))
        except ValueError as err:
            raise DeployConfigError(
                f"Set {name} to a valid hostname or IP address in .env."
            ) from err
    labels = bare.rstrip(".").split(".")
    if len(bare) > 253 or any(
        not label or len(label) > 63 or not _VALID_HOST_LABEL_RE.fullmatch(label)
        for label in labels
    ):
        raise DeployConfigError(f"Set {name} to a valid hostname or IP address in .env.")
    return bare


def _validate_port(raw_port: str | None, *, default: int, name: str) -> int:
    if raw_port is None or raw_port.strip() == "":
        return default
    text = raw_port.strip()
    if not re.fullmatch(r"\d{1,5}", text):
        raise DeployConfigError(f"Set {name} to an integer from 1 to 65535.")
    port = int(text)
    if port < 1 or port > 65535:
        raise DeployConfigError(f"Set {name} to an integer from 1 to 65535.")
    return port


def _parse_ha_url_origin(raw_url: str) -> str:
    parsed = urllib.parse.urlsplit(raw_url)
    try:
        parsed_port = parsed.port
    except ValueError as err:
        raise DeployConfigError(f"Invalid port in HA_URL: {err}") from err
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise DeployConfigError("HA_URL must be a plain http:// or https:// origin.")
    if (
        "@" in parsed.netloc
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path not in {"", "/"}
        or parsed.query
        or parsed.fragment
    ):
        raise DeployConfigError("HA_URL must not contain credentials, path, query, or hash.")
    if parsed_port is not None and not (1 <= parsed_port <= 65535):
        raise DeployConfigError("HA_URL port must be an integer from 1 to 65535.")
    validated_host = _validate_hostname(parsed.hostname, "HA_URL")
    port_part = f":{parsed_port}" if parsed_port is not None else ""
    host_part = f"[{validated_host}]" if ":" in validated_host else validated_host
    return f"{parsed.scheme}://{host_part}{port_part}"


def _build_ha_api_config(env: dict[str, str]) -> HaApiConfig | None:
    token = env.get("HA_TOKEN", "").strip()
    raw_url = env.get("HA_URL", "").strip()
    raw_host = env.get("HA_HOST", "").strip()
    if not token:
        return None
    if not _VALID_TOKEN_RE.fullmatch(token):
        raise DeployConfigError("HA_TOKEN contains characters not valid in a Home Assistant token.")
    if not raw_url and not raw_host:
        raise DeployConfigError("HA_TOKEN is set, so set either HA_URL or HA_HOST in .env.")

    if raw_url:
        origin = _parse_ha_url_origin(raw_url)
    else:
        host = _validate_hostname(raw_host, "HA_HOST")
        port = _validate_port(env.get("HA_PORT"), default=8123, name="HA_PORT")
        scheme = env.get("HA_SCHEME", "https").strip().lower() or "https"
        if scheme not in {"http", "https"}:
            raise DeployConfigError("HA_SCHEME must be 'http' or 'https'.")
        host_part = f"[{host}]" if ":" in host else host
        origin = f"{scheme}://{host_part}:{port}"

    verify_tls = _parse_bool(env.get("HA_VERIFY_TLS"), default=True, name="HA_VERIFY_TLS")
    raw_ca = env.get("HA_CA_BUNDLE", "").strip()
    ca_bundle: str | None = None
    if raw_ca:
        expanded_ca = Path(raw_ca).expanduser()
        if not expanded_ca.is_file():
            raise DeployConfigError(f"HA_CA_BUNDLE file does not exist: {expanded_ca}")
        ca_bundle = str(expanded_ca)
    return HaApiConfig(origin=origin, token=token, verify_tls=verify_tls, ca_bundle=ca_bundle)


def _build_ssh_config(env: dict[str, str], remote_config_dir: str) -> SshConfig:
    if not remote_config_dir.startswith("/"):
        raise DeployConfigError("HA_CONFIG_DIR for SSH transport must be an absolute POSIX path.")
    ssh_host_raw = env.get("SSH_HOST", "").strip() or env.get("HA_HOST", "").strip()
    ssh_host = _validate_hostname(ssh_host_raw, "SSH_HOST")
    ssh_port = _validate_port(env.get("SSH_PORT"), default=22, name="SSH_PORT")
    ssh_user = env.get("SSH_USER", "root").strip() or "root"
    if not _VALID_SSH_USER_RE.fullmatch(ssh_user):
        raise DeployConfigError("SSH_USER contains invalid characters.")
    ssh_key = env.get("SSH_KEY_PATH", "").strip() or None
    if ssh_key:
        expanded_key = Path(ssh_key).expanduser()
        if not expanded_key.is_file():
            raise DeployConfigError(f"SSH_KEY_PATH does not exist: {expanded_key}")
        ssh_key = str(expanded_key)
    ssh_password = env.get("SSH_PASSWORD", "") or None
    strict_host = env.get("SSH_STRICT_HOST_KEY_CHECKING", "yes").strip().lower() or "yes"
    if strict_host not in {"yes", "accept-new"}:
        raise DeployConfigError(
            "SSH_STRICT_HOST_KEY_CHECKING must be 'yes' (recommended) or 'accept-new'; "
            "disabling host-key verification is not permitted."
        )
    return SshConfig(
        host=ssh_host,
        port=ssh_port,
        user=ssh_user,
        config_dir=remote_config_dir.rstrip("/") or "/",
        key_path=ssh_key,
        password=ssh_password,
        strict_host_key_checking=strict_host,
    )


def build_deploy_config(
    env: dict[str, str],
    *,
    transport_override: str | None = None,
    config_dir_override: str | None = None,
    disable_api: bool = False,
) -> DeployConfig:
    """Validate and assemble the full deployment configuration."""
    raw_transport = (
        transport_override or env.get("DEPLOY_TRANSPORT", "ssh")
    ).strip().lower() or "ssh"
    if raw_transport not in {"ssh", "local"}:
        raise DeployConfigError("DEPLOY_TRANSPORT must be 'ssh' or 'local'.")
    transport: Literal["ssh", "local"] = "local" if raw_transport == "local" else "ssh"

    config_dir = (config_dir_override or env.get("HA_CONFIG_DIR", "")).strip()
    ha_api = None if disable_api else _build_ha_api_config(env)

    if transport == "local":
        if not config_dir:
            raise DeployConfigError(
                "Local transport requires HA_CONFIG_DIR (or --config-dir) pointing to HA's config folder."
            )
        return DeployConfig(
            transport="local",
            config_dir=str(Path(config_dir).expanduser()),
            ssh=None,
            ha_api=ha_api,
        )

    ssh = _build_ssh_config(env, config_dir or "/config")
    return DeployConfig(transport="ssh", config_dir=ssh.config_dir, ssh=ssh, ha_api=ha_api)


def _tokenize_prerelease(raw: str) -> tuple[tuple[int, int | str], ...]:
    return tuple(
        (0, int(part)) if part.isdigit() else (1, part)
        for part in re.findall(r"\d+|[A-Za-z]+", raw.lower())
    )


def parse_semver(version: str) -> tuple[int, int, int, int, tuple[tuple[int, int | str], ...]]:
    """Convert SemVer or HA PEP 440 calendar version into a sortable tuple (stable > prerelease)."""
    match = _VERSION_RE.fullmatch(version.strip())
    if not match:
        raise DeployConfigError(f"Unrecognized version: {version!r}")
    major, minor, patch = int(match.group(1)), int(match.group(2)), int(match.group(3))
    prerelease = match.group(4) or match.group(5) or ""
    return (major, minor, patch, 0 if prerelease else 1, _tokenize_prerelease(prerelease))


def compare_versions(target: str, installed: str) -> int:
    """Compare two version strings, returning -1, 0, or 1 (falls back to lexicographical)."""
    try:
        t_key = parse_semver(target)
        i_key = parse_semver(installed)
    except DeployConfigError:
        if target == installed:
            return 0
        return -1 if target < installed else 1
    if t_key == i_key:
        return 0
    return -1 if t_key < i_key else 1
