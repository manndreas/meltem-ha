"""Home Assistant REST API client, log-record filtering, and Core restart polling."""

from __future__ import annotations

import http.client
import json
import re
import ssl
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from typing import Any, override

from .models import (
    HA_API_LONG_TIMEOUT_SECONDS,
    HA_API_TIMEOUT_SECONDS,
    DeployRuntimeError,
    HaApiConfig,
    HaInstanceInfo,
)

_ANSI_ESCAPE_RE = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
_HA_LOG_HEADER_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?\s+"
    r"(DEBUG|INFO|WARNING|ERROR|CRITICAL)\b"
)
_MAX_HA_RESPONSE_BYTES = 10 * 1024 * 1024
_MAX_HA_ERROR_DETAIL_BYTES = 4_096


def _safe_read_http_error(err: urllib.error.HTTPError) -> str:
    try:
        return err.read(_MAX_HA_ERROR_DETAIL_BYTES).decode("utf-8", errors="replace")
    except OSError, http.client.HTTPException:
        return ""


_SHUTDOWN_ERROR_MARKERS = (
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


class NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Block HTTP redirects on authenticated HA API calls to prevent token leakage."""

    @override
    def redirect_request(
        self,
        req: urllib.request.Request,
        fp: Any,
        code: int,
        msg: str,
        headers: Any,
        newurl: str,
    ) -> urllib.request.Request | None:
        del req, fp, msg, headers, newurl
        raise DeployRuntimeError(
            f"Home Assistant API returned unexpected redirect ({code}); refusing to forward token."
        )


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
        context = ssl.create_default_context(cafile=config.ca_bundle)
        if not config.verify_tls:
            context.check_hostname = False
            context.verify_mode = ssl.CERT_NONE
        self._opener = _build_ha_opener(context)

    def _request(
        self,
        method: str,
        path: str,
        *,
        body: dict[str, Any] | None = None,
        timeout: float = HA_API_TIMEOUT_SECONDS,
    ) -> tuple[int, str]:
        url = f"{self._cfg.origin}{path}"
        headers = {"Authorization": f"Bearer {self._cfg.token}"}
        payload: bytes | None = None
        if body is not None:
            payload = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(url, data=payload, headers=headers, method=method)
        try:
            with self._opener.open(req, timeout=timeout) as resp:
                raw = resp.read(_MAX_HA_RESPONSE_BYTES + 1)
                if len(raw) > _MAX_HA_RESPONSE_BYTES:
                    raw = raw[:_MAX_HA_RESPONSE_BYTES]
                return int(resp.status), raw.decode("utf-8", errors="replace")
        except urllib.error.HTTPError as err:
            detail = _safe_read_http_error(err)
            raise DeployRuntimeError(
                f"Home Assistant API {method} {path} returned HTTP {err.code}: {detail[:200]}"
            ) from err
        except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError) as err:
            hint = ""
            err_text = str(err).lower()
            if self._cfg.origin.startswith("https://") and (
                "wrong_version_number" in err_text or "wrong version number" in err_text
            ):
                hint = " (Hint: if your HA instance uses plain HTTP, set HA_SCHEME=http or HA_URL=http://...)"
            raise DeployRuntimeError(
                f"Home Assistant API request {method} {path} failed: {err}{hint}"
            ) from err

    def _request_json_object(
        self,
        method: str,
        path: str,
        *,
        body: dict[str, Any] | None = None,
        timeout: float = HA_API_TIMEOUT_SECONDS,
    ) -> dict[str, Any]:
        _status, raw = self._request(method, path, body=body, timeout=timeout)
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError as err:
            raise DeployRuntimeError(f"Home Assistant {path} returned non-JSON response.") from err
        if not isinstance(parsed, dict):
            raise DeployRuntimeError(
                f"Home Assistant {path} returned unexpected non-object payload."
            )
        return parsed

    def check_api_root(self) -> str:
        """Verify authenticated connectivity against ``GET /api/``."""
        parsed = self._request_json_object("GET", "/api/")
        if parsed.get("message") != "API running.":
            raise DeployRuntimeError("Home Assistant /api/ returned unexpected payload.")
        return str(parsed["message"])

    def get_instance_info(self) -> HaInstanceInfo:
        """Fetch Home Assistant version, location name, state, and loaded components."""
        parsed = self._request_json_object("GET", "/api/config")
        raw_components = parsed.get("components", [])
        components = (
            frozenset(str(c) for c in raw_components)
            if isinstance(raw_components, list)
            else frozenset()
        )
        return HaInstanceInfo(
            version=str(parsed.get("version", "")),
            location_name=str(parsed.get("location_name", "")),
            state=str(parsed.get("state", "")),
            components=components,
        )

    def check_config(self) -> tuple[bool, str | None]:
        """Run ``POST /api/config/core/check_config`` before restarting."""
        parsed = self._request_json_object(
            "POST", "/api/config/core/check_config", body={}, timeout=HA_API_LONG_TIMEOUT_SECONDS
        )
        result = str(parsed.get("result", "")).lower()
        errors = parsed.get("errors")
        return result == "valid", str(errors) if errors else None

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
            lowered = str(err).lower()
            if any(marker in lowered for marker in _SHUTDOWN_ERROR_MARKERS):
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
            if isinstance(err.__cause__, urllib.error.HTTPError) and err.__cause__.code in {
                404,
                410,
            }:
                return None
            raise
        return filter_domain_log_lines(body, domain)


def _group_ha_log_records(error_log: str) -> list[tuple[str, list[str]]]:
    records: list[tuple[str, list[str]]] = []
    current_level: str | None = None
    current_lines: list[str] = []
    for raw_line in _ANSI_ESCAPE_RE.sub("", error_log).splitlines():
        match = _HA_LOG_HEADER_RE.match(raw_line)
        if match:
            if current_level is not None and current_lines:
                records.append((current_level, current_lines))
            current_level = match.group(1).upper()
            current_lines = [raw_line.strip()]
        elif current_level is not None:
            current_lines.append(raw_line.rstrip())
    if current_level is not None and current_lines:
        records.append((current_level, current_lines))
    return records


def filter_domain_log_lines(error_log: str, domain: str) -> list[str]:
    """Filter HA error_log WARNING/ERROR/CRITICAL records mentioning ``domain`` (incl. tracebacks)."""
    needle = domain.lower()
    untested_custom_notice = f"we found a custom integration {needle} which has not been tested"
    matches: list[str] = []
    for level, lines in _group_ha_log_records(error_log):
        if level not in {"WARNING", "ERROR", "CRITICAL"}:
            continue
        joined_lower = "\n".join(lines).lower()
        if needle not in joined_lower:
            continue
        if "[homeassistant.loader]" in joined_lower and untested_custom_notice in joined_lower:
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
    deadline = monotonic_fn() + timeout_seconds

    while monotonic_fn() < deadline:
        sleep_fn(min(0.5, poll_interval) if not saw_down else poll_interval)
        try:
            info = api.get_instance_info()
        except DeployRuntimeError:
            saw_down = True
            continue
        if info.state != "RUNNING":
            saw_down = True
            continue
        if saw_down:
            return info

    if not saw_down:
        raise DeployRuntimeError(
            f"Timed out after {int(timeout_seconds)}s: Home Assistant never left RUNNING state."
        )
    raise DeployRuntimeError(
        f"Timed out after {int(timeout_seconds)}s waiting for Home Assistant to come back online."
    )
