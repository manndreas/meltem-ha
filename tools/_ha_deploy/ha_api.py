"""Home Assistant REST API client, log-record filtering, and Core restart polling."""

from __future__ import annotations

import http.client
import json
import math
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Mapping
from typing import Final, Never, override

from .models import (
    HA_API_LONG_TIMEOUT_SECONDS,
    HA_API_TIMEOUT_SECONDS,
    DeployConfigError,
    DeployRuntimeError,
    HaApiConfig,
    HaInstanceInfo,
)

__all__ = [
    "HaApiClient",
    "NoRedirectHandler",
    "filter_domain_log_lines",
    "wait_for_ha_restart",
]

# Strip 7-bit/8-bit OSC/DCS/SOS/PM/APC, CSI, and 2-byte ESC terminal control sequences.
_ANSI_STRING_RE: Final = re.compile(
    r"(?:\x1b[PX^_\]]|[\x90\x98\x9d-\x9f])[^\x07\x1b\x9c\r\n]*(?:\x07|\x1b\\|\x9c)?"
)
_ANSI_CSI_RE: Final = re.compile(r"(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]")
_ANSI_ESC_RE: Final = re.compile(r"\x1b[\x20-\x2f]*[\x30-\x7e]")
_CONTROL_WHITESPACE_RE: Final = re.compile(r"[\x00-\x1f\x7f-\x9f]+")
_NON_PRINTABLE_LOG_CHAR_RE: Final = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]")
_AUTH_HEADER_RE: Final = re.compile(
    r"(?i)\b((?:proxy-)?authorization\s*[:=]\s*(?:bearer|basic|token)\s+|bearer\s+)[^\s,;\"']+"
)
_HTTP_METHOD_RE: Final = re.compile(r"\A[A-Z]+\Z")
_HA_LOG_HEADER_RE: Final = re.compile(
    r"^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?\s+"
    r"(DEBUG|INFO|WARNING|ERROR|CRITICAL)\b"
)
_MAX_HA_RESPONSE_BYTES: int = 10 * 1024 * 1024
_MAX_HA_ERROR_DETAIL_BYTES: Final[int] = 4_096
_MAX_ERROR_DETAIL_CHARS: Final[int] = 200
_PRE_SHUTDOWN_POLL_INTERVAL_SECONDS: Final[float] = 0.5
_MIN_PROBE_TIMEOUT_SECONDS: Final[float] = 1.0
_ERROR_LOG_UNAVAILABLE_STATUS_CODES: Final[frozenset[int]] = frozenset({404, 410})
_ALERT_LOG_LEVELS: Final[frozenset[str]] = frozenset({"WARNING", "ERROR", "CRITICAL"})
_SHUTDOWN_HTTP_STATUS_CODES: Final[frozenset[int]] = frozenset({502, 503, 504})
_SHUTDOWN_EXCEPTION_TYPES: Final[tuple[type[BaseException], ...]] = (
    http.client.RemoteDisconnected,
    http.client.IncompleteRead,
    http.client.BadStatusLine,
    ConnectionResetError,
    ConnectionAbortedError,
    BrokenPipeError,
    EOFError,
    ssl.SSLEOFError,
)
_SHUTDOWN_ERROR_MARKERS: Final[tuple[str, ...]] = (
    "remote end closed",
    "connection reset",
    "forcibly closed",
    "broken pipe",
    "eof",
    "incompleteread",
    "badstatusline",
    "returned http 502",
    "returned http 503",
    "returned http 504",
)


def _strip_escape_sequences(text: str) -> str:
    without_strings = _ANSI_STRING_RE.sub("", text)
    without_csi = _ANSI_CSI_RE.sub("", without_strings)
    return _ANSI_ESC_RE.sub("", without_csi)


def _strip_terminal_escapes(text: str) -> str:
    """Remove ANSI/VT escapes and unsafe control chars while preserving newlines/tabs."""
    return _NON_PRINTABLE_LOG_CHAR_RE.sub("", _strip_escape_sequences(text))


def _close_quietly(resource: object) -> None:
    close = getattr(resource, "close", None)
    if callable(close):
        try:
            close()
        except OSError, http.client.HTTPException:
            pass


def _safe_read_http_error(err: urllib.error.HTTPError) -> str:
    try:
        return err.read(_MAX_HA_ERROR_DETAIL_BYTES).decode("utf-8", errors="replace")
    except OSError, http.client.HTTPException:
        return ""
    finally:
        _close_quietly(err)


def _validate_positive_finite(value: float, name: str) -> float:
    if isinstance(value, bool) or not math.isfinite(value) or value <= 0:
        raise DeployConfigError(f"{name} must be a finite positive number of seconds.")
    return float(value)


def _validate_api_path(path: str) -> str:
    if (
        not path.startswith("/")
        or path.startswith("//")
        or "\\" in path
        or "?" in path
        or "#" in path
        or any(part in {".", ".."} for part in path.split("/"))
        or any(ch.isspace() or ord(ch) < 0x20 or 0x7F <= ord(ch) <= 0x9F for ch in path)
    ):
        raise DeployConfigError(
            f"Invalid Home Assistant API path {path!r}: must start with a single '/' "
            "without traversal, query, whitespace, or control characters."
        )
    return path


def _format_timeout_seconds(seconds: float) -> str:
    value = float(seconds)
    return str(int(value)) if value.is_integer() else f"{value:g}"


def _optional_str(payload: Mapping[str, object], key: str) -> str:
    value = payload.get(key)
    return value if isinstance(value, str) else ""


def _build_ssl_context(config: HaApiConfig) -> ssl.SSLContext:
    try:
        context = ssl.create_default_context(cafile=config.ca_bundle)
    except (OSError, ssl.SSLError) as err:
        raise DeployRuntimeError(f"Failed to initialize TLS context: {err}") from err
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    if not config.verify_tls:
        context.check_hostname = False
        context.verify_mode = ssl.CERT_NONE
    return context


def _is_shutdown_error(err: DeployRuntimeError) -> bool:
    cause = err.__cause__
    if isinstance(cause, urllib.error.HTTPError):
        return cause.code in _SHUTDOWN_HTTP_STATUS_CODES
    if isinstance(cause, _SHUTDOWN_EXCEPTION_TYPES):
        return True
    if isinstance(cause, urllib.error.URLError) and isinstance(
        cause.reason, _SHUTDOWN_EXCEPTION_TYPES
    ):
        return True
    lowered = str(err).lower()
    return any(marker in lowered for marker in _SHUTDOWN_ERROR_MARKERS)


class NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Block all HTTP redirects on authenticated HA API calls to prevent token leakage."""

    @staticmethod
    def _reject_redirect(fp: object, code: int) -> Never:
        _close_quietly(fp)
        raise DeployRuntimeError(
            f"Home Assistant API returned unexpected redirect ({code}); refusing to forward token."
        )

    @override
    def redirect_request(
        self,
        req: urllib.request.Request,
        fp: object,
        code: int,
        msg: str,
        headers: object,
        newurl: str,
    ) -> Never:
        del req, msg, headers, newurl
        self._reject_redirect(fp, code)

    @override
    def http_error_302(
        self,
        req: urllib.request.Request,
        fp: object,
        code: int,
        msg: str,
        headers: object,
    ) -> Never:
        del req, msg, headers
        self._reject_redirect(fp, code)

    http_error_301 = http_error_303 = http_error_307 = http_error_308 = http_error_302


def _build_ha_opener(context: ssl.SSLContext) -> urllib.request.OpenerDirector:
    """Build an HTTP/HTTPS-only opener (no file:// or ftp://) blocking all redirects."""
    opener = urllib.request.OpenerDirector()
    for handler in (
        urllib.request.ProxyHandler(),
        urllib.request.UnknownHandler(),
        urllib.request.HTTPHandler(),
        urllib.request.HTTPSHandler(context=context),
        urllib.request.HTTPDefaultErrorHandler(),
        NoRedirectHandler(),
        urllib.request.HTTPErrorProcessor(),
    ):
        opener.add_handler(handler)
    return opener


class HaApiClient:
    """Minimal Home Assistant REST API client built strictly on stdlib urllib."""

    def __init__(self, config: HaApiConfig) -> None:
        self._cfg = config
        self._opener = _build_ha_opener(_build_ssl_context(config))

    def __repr__(self) -> str:
        return f"{type(self).__name__}(origin={self._cfg.origin!r})"

    def _redact(self, text: str) -> str:
        token = self._cfg.token
        cleaned = text.replace(token, "***")
        quoted = urllib.parse.quote(token, safe="")
        if quoted != token:
            cleaned = cleaned.replace(quoted, "***")
        return _AUTH_HEADER_RE.sub(r"\1***", cleaned)

    def _sanitize_error_text(self, text: str, *, max_chars: int | None = None) -> str:
        cleaned = _strip_escape_sequences(text)
        cleaned = self._redact(cleaned)
        cleaned = _CONTROL_WHITESPACE_RE.sub(" ", cleaned).strip()
        if max_chars is not None and len(cleaned) > max_chars:
            return cleaned[:max_chars]
        return cleaned

    def _request(
        self,
        method: str,
        path: str,
        *,
        body: Mapping[str, object] | None = None,
        timeout: float = HA_API_TIMEOUT_SECONDS,
        allow_truncate: bool = True,
    ) -> tuple[int, str]:
        if not _HTTP_METHOD_RE.fullmatch(method):
            raise DeployConfigError(f"Invalid HTTP method: {method!r}")
        validated_path = _validate_api_path(path)
        validated_timeout = _validate_positive_finite(timeout, "timeout")
        url = f"{self._cfg.origin}{validated_path}"
        headers = {"Authorization": f"Bearer {self._cfg.token}"}
        payload: bytes | None = None
        if body is not None:
            payload = json.dumps(body, allow_nan=False).encode("utf-8")
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(url, data=payload, headers=headers, method=method)
        try:
            with self._opener.open(req, timeout=validated_timeout) as resp:
                raw = resp.read(_MAX_HA_RESPONSE_BYTES + 1)
                if len(raw) > _MAX_HA_RESPONSE_BYTES:
                    if not allow_truncate:
                        raise DeployRuntimeError(
                            f"Home Assistant {validated_path} response exceeded maximum size "
                            f"({_MAX_HA_RESPONSE_BYTES} bytes)."
                        )
                    raw = raw[:_MAX_HA_RESPONSE_BYTES]
                return int(resp.status), raw.decode("utf-8", errors="replace")
        except urllib.error.HTTPError as err:
            detail = self._sanitize_error_text(
                _safe_read_http_error(err), max_chars=_MAX_ERROR_DETAIL_CHARS
            )
            reason = self._sanitize_error_text(
                str(err.reason or ""), max_chars=_MAX_ERROR_DETAIL_CHARS
            )
            suffix = f": {detail}" if detail else f" ({reason})" if reason else ""
            raise DeployRuntimeError(
                f"Home Assistant API {method} {validated_path} returned HTTP {err.code}{suffix}"
            ) from err
        except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError) as err:
            hint = ""
            err_text = self._sanitize_error_text(str(err))
            err_lower = err_text.lower()
            if self._cfg.origin.startswith("https://") and (
                "wrong_version_number" in err_lower or "wrong version number" in err_lower
            ):
                hint = (
                    " (Hint: if your HA instance uses plain HTTP, "
                    "set HA_SCHEME=http or HA_URL=http://...)"
                )
            raise DeployRuntimeError(
                f"Home Assistant API request {method} {validated_path} failed: {err_text}{hint}"
            ) from err

    def _request_json_object(
        self,
        method: str,
        path: str,
        *,
        body: Mapping[str, object] | None = None,
        timeout: float = HA_API_TIMEOUT_SECONDS,
    ) -> dict[str, object]:
        _status, raw = self._request(method, path, body=body, timeout=timeout, allow_truncate=False)
        try:
            parsed: object = json.loads(raw.removeprefix("\ufeff"))
        except (json.JSONDecodeError, RecursionError) as err:
            raise DeployRuntimeError(f"Home Assistant {path} returned non-JSON response.") from err
        if not isinstance(parsed, dict):
            raise DeployRuntimeError(
                f"Home Assistant {path} returned unexpected non-object payload."
            )
        result: dict[str, object] = {str(key): value for key, value in parsed.items()}
        return result

    def check_api_root(self) -> str:
        """Verify authenticated connectivity against ``GET /api/``."""
        parsed = self._request_json_object("GET", "/api/")
        message = parsed.get("message")
        if not isinstance(message, str) or message != "API running.":
            raise DeployRuntimeError("Home Assistant /api/ returned unexpected payload.")
        return message

    def get_instance_info(self, *, timeout: float = HA_API_TIMEOUT_SECONDS) -> HaInstanceInfo:
        """Fetch Home Assistant version, location name, state, and loaded components."""
        parsed = self._request_json_object("GET", "/api/config", timeout=timeout)
        raw_components = parsed.get("components", [])
        components = (
            frozenset(c for c in raw_components if isinstance(c, str))
            if isinstance(raw_components, list)
            else frozenset()
        )
        return HaInstanceInfo(
            version=_optional_str(parsed, "version"),
            location_name=_optional_str(parsed, "location_name"),
            state=_optional_str(parsed, "state"),
            components=components,
        )

    def check_config(self) -> tuple[bool, str | None]:
        """Run ``POST /api/config/core/check_config`` before restarting."""
        parsed = self._request_json_object(
            "POST", "/api/config/core/check_config", body={}, timeout=HA_API_LONG_TIMEOUT_SECONDS
        )
        result = _optional_str(parsed, "result").strip().lower()
        if result not in {"valid", "invalid"}:
            raise DeployRuntimeError(
                "Home Assistant /api/config/core/check_config returned unexpected payload."
            )
        errors = parsed.get("errors")
        if isinstance(errors, str):
            raw_error = errors
        elif errors:
            raw_error = str(errors)
        else:
            return result == "valid", None
        cleaned = _strip_terminal_escapes(self._redact(raw_error)).strip()
        return result == "valid", cleaned or None

    def trigger_restart(self) -> bool:
        """Trigger ``POST /api/services/homeassistant/restart``; return True if shutdown dropped HTTP."""
        try:
            self._request(
                "POST",
                "/api/services/homeassistant/restart",
                body={},
                timeout=HA_API_LONG_TIMEOUT_SECONDS,
            )
            return False
        except DeployRuntimeError as err:
            # HA or reverse proxies often drop connections or return 502/503/504 mid-shutdown.
            if _is_shutdown_error(err):
                return True
            raise

    def get_domain_error_lines(self, domain: str) -> list[str] | None:
        """Return WARNING/ERROR/CRITICAL records mentioning ``domain`` from ``/api/error_log``.

        Returns ``None`` when ``/api/error_log`` returns HTTP 404 or 410 (for example on
        Home Assistant OS / newer Core builds that log to the journal rather than a file).
        """
        try:
            _status, body = self._request("GET", "/api/error_log")
        except DeployRuntimeError as err:
            if (
                isinstance(err.__cause__, urllib.error.HTTPError)
                and err.__cause__.code in _ERROR_LOG_UNAVAILABLE_STATUS_CODES
            ):
                return None
            raise
        return filter_domain_log_lines(self._redact(body), domain)


def _group_ha_log_records(error_log: str) -> list[tuple[str, list[str]]]:
    records: list[tuple[str, list[str]]] = []
    current_level: str | None = None
    current_lines: list[str] = []
    cleaned = _strip_terminal_escapes(error_log).removeprefix("\ufeff")
    for raw_line in cleaned.splitlines():
        match = _HA_LOG_HEADER_RE.match(raw_line)
        if match:
            if current_level is not None:
                records.append((current_level, current_lines))
            current_level = match.group(1)
            current_lines = [raw_line.strip()]
        elif current_level is not None:
            current_lines.append(raw_line.rstrip())
    if current_level is not None:
        records.append((current_level, current_lines))
    return records


def filter_domain_log_lines(error_log: str, domain: str) -> list[str]:
    """Filter HA error_log WARNING/ERROR/CRITICAL records mentioning ``domain`` (incl. tracebacks)."""
    needle = domain.strip().lower()
    if not needle:
        return []
    untested_custom_notice = f"we found a custom integration {needle} which has not been tested"
    matches: list[str] = []
    for level, lines in _group_ha_log_records(error_log):
        if level not in _ALERT_LOG_LEVELS:
            continue
        joined_lower = "\n".join(lines).lower()
        if needle not in joined_lower:
            continue
        if (
            level == "WARNING"
            and "[homeassistant.loader]" in joined_lower
            and untested_custom_notice in joined_lower
        ):
            continue
        header = lines[0]
        if needle in header.lower():
            matches.append(header)
        else:
            matching_frame = next(
                (line.strip() for line in lines[1:] if needle in line.lower()), ""
            )
            matches.append(f"{header} | {matching_frame}" if matching_frame else header)
    return matches


def wait_for_ha_restart(
    api: HaApiClient,
    *,
    timeout_seconds: float,
    poll_interval: float = 2.0,
    saw_down: bool = False,
    sleep_fn: Callable[[float], None] = time.sleep,
    monotonic_fn: Callable[[], float] = time.monotonic,
) -> HaInstanceInfo:
    """Wait for Home Assistant Core to actually restart and return to ``RUNNING`` state."""
    validated_timeout = _validate_positive_finite(timeout_seconds, "timeout_seconds")
    validated_interval = _validate_positive_finite(poll_interval, "poll_interval")
    deadline = monotonic_fn() + validated_timeout

    while (remaining := deadline - monotonic_fn()) > 0:
        step = (
            min(_PRE_SHUTDOWN_POLL_INTERVAL_SECONDS, validated_interval)
            if not saw_down
            else validated_interval
        )
        sleep_delay = min(step, remaining)
        sleep_fn(sleep_delay)
        probe_timeout = min(
            HA_API_TIMEOUT_SECONDS,
            validated_timeout,
            max(_MIN_PROBE_TIMEOUT_SECONDS, remaining - sleep_delay),
        )
        try:
            info = api.get_instance_info(timeout=probe_timeout)
        except DeployRuntimeError:
            saw_down = True
            continue
        if info.state != "RUNNING":
            saw_down = True
            continue
        if saw_down:
            return info

    timeout_label = _format_timeout_seconds(validated_timeout)
    if not saw_down:
        raise DeployRuntimeError(
            f"Timed out after {timeout_label}s: Home Assistant never left RUNNING state."
        )
    raise DeployRuntimeError(
        f"Timed out after {timeout_label}s waiting for Home Assistant to come back online."
    )
