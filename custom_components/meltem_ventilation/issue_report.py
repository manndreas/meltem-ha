"""Build strictly redacted GitHub bug-report URLs from in-memory runtime state."""

from __future__ import annotations

import json
import platform
import re
import time
from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from functools import lru_cache
from pathlib import Path
from typing import TYPE_CHECKING, Any, Final
from urllib.parse import quote, urlencode, urlsplit

from homeassistant.components.diagnostics import REDACTED
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import __version__ as HA_VERSION
from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers import system_info
from homeassistant.util import dt as dt_util

from .coercion import (
    CONTROL_CHAR_RE,
    coerce_non_negative_float,
    is_finite_number,
    opt_finite_round,
    opt_int,
    opt_int_or_none,
    opt_str,
)
from .const import (
    CONF_CONNECTION_TYPE,
    CONF_MAX_REQUESTS_PER_SECOND,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    CONNECTION_SERIAL,
    DEFAULT_MAX_REQUESTS_PER_SECOND,
    DOMAIN,
    INTEGRATION_NAME,
    OPTIONAL_DIAGNOSTIC_READ_GROUPS,
    READ_GROUP_ENTITY_KEYS,
    profile_label,
)
from .diagnostics import connection_secrets, redact_error
from .gateway_pairing import evaluate_gateway_clock
from .models import (
    EMPTY_READ_HEALTH,
    EMPTY_ROOM_STATE,
    GatewayClockStatus,
    GatewayIdentityInfo,
    RoomConfig,
    RoomState,
    WriteStatus,
    gateway_connected,
)
from .read_health import group_stale
from .write_confirmation import confirmation_status

if TYPE_CHECKING:
    from .coordinator import MeltemDataUpdateCoordinator

__all__ = [
    "MAX_ISSUE_URL_LENGTH",
    "anonymized_unit_labels",
    "async_cache_installation_type",
    "build_issue_report_url",
    "cached_issue_new_url",
    "cached_manifest_metadata",
    "cached_manifest_version",
    "get_cached_installation_type",
]

MAX_ISSUE_URL_LENGTH: Final = 4096

_INSTALLATION_TYPE_DATA_KEY: Final = f"{DOMAIN}_installation_type"
_DEFAULT_ISSUE_NEW_URL: Final = "https://github.com/manndreas/meltem-ha/issues/new"
_ISSUE_TEMPLATE: Final = "bug_report.yml"
_ATTACH_DIAGNOSTICS_REMINDER: Final = (
    "Attach the full Diagnostics download "
    "(Settings -> Devices & services -> Meltem Modbus -> Download diagnostics) "
    "after reviewing it."
)
_TRUNCATED_MARKER: Final = "... (truncated)"

_CONNECTION_LABELS: Final[Mapping[str, str]] = {
    CONNECTION_SERIAL: "USB serial",
    CONNECTION_RTU_OVER_TCP: "RTU over TCP",
    CONNECTION_MODBUS_TCP: "Modbus TCP (MBAP)",
}
_WRITE_ISSUE_STATUSES: Final[frozenset[WriteStatus]] = frozenset(
    {WriteStatus.FAILED, WriteStatus.MISMATCH, WriteStatus.UNCONFIRMED}
)

_FULL_JOB_ERROR_LIMIT: Final = 140
_COMPACT_JOB_ERROR_LIMIT: Final = 80
_FULL_UNIT_ERROR_LIMIT: Final = 120
_COMPACT_UNIT_ERROR_LIMIT: Final = 60
_COMPACT_AFFECTED_UNIT_LIMIT: Final = 6

# Matches generic anonymized unit labels so they are not treated as private room names.
_GENERIC_UNIT_NAME_RE: Final = re.compile(r"^Unit \d+$", re.IGNORECASE)
_GENERIC_ENTRY_TITLES: Final[frozenset[str]] = frozenset({"meltem", INTEGRATION_NAME.casefold()})
# Defensive fallback to scrub serial device paths even when no config entry is available.
_SERIAL_PATH_RE: Final = re.compile(
    r"/dev/(?:serial/by-[A-Za-z0-9_-]+/[^\s,;'\"\)\]}]+|(?:tty|cu\.)[A-Za-z0-9._-]+)"
)
_SELF_TEST_PASS_RE: Final = re.compile(r"\bPASS\b")
_SELF_TEST_NON_PASS_RE: Final = re.compile(r"\b(?:FAIL|WARN|ERROR)\b")


@dataclass(frozen=True, slots=True)
class _UnitSnapshot:
    """Anonymized, precomputed view of one configured ventilation unit."""

    room: RoomConfig
    label: str
    online: bool
    healthy: bool
    unit_line: str
    stale_groups: tuple[str, ...]
    failed_groups: tuple[str, ...]
    write_issues: tuple[str, ...]
    raw_error: str | None


def _normalize_issue_new_url(raw_url: object) -> str:
    """Validate and normalize a GitHub issue tracker URL to ``.../issues/new``."""

    if not isinstance(raw_url, str) or CONTROL_CHAR_RE.search(raw_url) is not None:
        return _DEFAULT_ISSUE_NEW_URL
    cleaned = raw_url.strip()
    if not cleaned:
        return _DEFAULT_ISSUE_NEW_URL
    parsed = urlsplit(cleaned)
    if (
        parsed.scheme.lower() != "https"
        or parsed.netloc.lower() != "github.com"
        or parsed.query
        or parsed.fragment
    ):
        return _DEFAULT_ISSUE_NEW_URL

    segments = [segment for segment in parsed.path.split("/") if segment]
    if any(segment in {".", ".."} for segment in segments):
        return _DEFAULT_ISSUE_NEW_URL
    if len(segments) == 3 and segments[2] == "issues":
        return f"https://github.com/{segments[0]}/{segments[1]}/issues/new"
    if len(segments) == 4 and segments[2] == "issues" and segments[3] == "new":
        return f"https://github.com/{segments[0]}/{segments[1]}/issues/new"
    return _DEFAULT_ISSUE_NEW_URL


@lru_cache(maxsize=1)
def cached_manifest_metadata() -> tuple[str, str]:
    """Read and cache ``(version, issue_new_url)`` from ``manifest.json``."""

    manifest_path = Path(__file__).with_name("manifest.json")
    try:
        raw = json.loads(manifest_path.read_text(encoding="utf-8"))
    except OSError, ValueError:
        return ("unknown", _DEFAULT_ISSUE_NEW_URL)
    if not isinstance(raw, Mapping):
        return ("unknown", _DEFAULT_ISSUE_NEW_URL)
    version = opt_str(raw.get("version")) or "unknown"
    issue_url = _normalize_issue_new_url(raw.get("issue_tracker"))
    return (version, issue_url)


def cached_manifest_version() -> str:
    """Return the cached integration version string from ``manifest.json``."""

    return cached_manifest_metadata()[0]


def cached_issue_new_url() -> str:
    """Return the validated GitHub ``.../issues/new`` URL from ``manifest.json``."""

    return cached_manifest_metadata()[1]


def _normalize_installation_type(value: object) -> str | None:
    cleaned = opt_str(value)
    if cleaned is None or cleaned.casefold() == "unknown":
        return None
    return cleaned


async def async_cache_installation_type(hass: HomeAssistant) -> str | None:
    """Fetch and cache the Home Assistant installation type without ever raising."""

    try:
        info = await system_info.async_get_system_info(hass)
    except Exception:  # noqa: BLE001 - optional metadata lookup must never break setup
        return None
    install_type = (
        _normalize_installation_type(info.get("installation_type"))
        if isinstance(info, Mapping)
        else None
    )
    if install_type is not None:
        hass.data[_INSTALLATION_TYPE_DATA_KEY] = install_type
    else:
        hass.data.pop(_INSTALLATION_TYPE_DATA_KEY, None)
    return install_type


def get_cached_installation_type(hass: HomeAssistant) -> str | None:
    """Return the previously cached Home Assistant installation type with zero I/O."""

    return _normalize_installation_type(hass.data.get(_INSTALLATION_TYPE_DATA_KEY))


def anonymized_unit_labels(rooms: Sequence[RoomConfig]) -> dict[str, str]:
    """Map room keys to deterministic anonymized labels sorted by ``(slave, key)``."""

    ordered = sorted(rooms, key=lambda room: (room.slave, room.key))
    return {room.key: f"Unit {idx} (#{room.slave})" for idx, room in enumerate(ordered, start=1)}


def _format_number(value: float) -> str:
    """Format a positive finite float without trailing zeros."""

    return f"{round(value, 2):.2f}".rstrip("0").rstrip(".")


def _collect_error_secrets(
    coordinator: MeltemDataUpdateCoordinator,
    entry: ConfigEntry[Any] | None,
) -> tuple[str, ...]:
    """Collect endpoint, setup-code, and private unit-name strings to scrub from snippets."""

    candidates: list[str] = []
    if entry is not None:
        candidates.extend(connection_secrets(entry.data))
        if (
            title := opt_str(entry.title)
        ) is not None and title.casefold() not in _GENERIC_ENTRY_TITLES:
            candidates.append(title)
    for room in coordinator.rooms:
        if (setup_code := opt_str(room.app_setup_code)) is not None:
            candidates.append(setup_code)
        for name_candidate in (room.name, coordinator.unit_display_name(room)):
            cleaned = opt_str(name_candidate)
            if (
                cleaned is not None
                and _GENERIC_UNIT_NAME_RE.match(cleaned) is None
                and cleaned.casefold() not in _GENERIC_ENTRY_TITLES
            ):
                candidates.append(cleaned)
    # Deduplicate case-insensitively while preferring longer targets first.
    seen: dict[str, str] = {}
    for item in candidates:
        key = item.casefold()
        if key not in seen or len(item) > len(seen[key]):
            seen[key] = item
    return tuple(sorted(seen.values(), key=len, reverse=True))


def _sanitize_single_line(
    text: str,
    secrets: tuple[str, ...],
    *,
    max_length: int | None = None,
) -> str:
    """Redact secrets/endpoints/setup codes, strip control chars, and collapse whitespace."""

    redacted = redact_error(text, secrets)
    redacted = _SERIAL_PATH_RE.sub(REDACTED, redacted)
    collapsed = " ".join(CONTROL_CHAR_RE.sub(" ", redacted).split())
    if max_length is not None and len(collapsed) > max_length:
        return f"{collapsed[: max_length - 3].rstrip()}..."
    return collapsed


def _format_gateway_identity(identity: GatewayIdentityInfo | None) -> str:
    """Format cached gateway model, firmware version, and build date without PII."""

    if identity is None:
        return "unknown"
    parts: list[str] = []
    if (name := opt_str(identity.product_name)) is not None:
        parts.append(name)
    fw = opt_int_or_none(identity.software_version)
    build_date = opt_str(identity.software_build_date)
    if fw is not None and build_date is not None:
        parts.append(f"FW {fw} ({build_date})")
    elif fw is not None:
        parts.append(f"FW {fw}")
    elif build_date is not None:
        parts.append(f"({build_date})")
    return ", ".join(parts) if parts else "unknown"


def _build_environment_section(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    entry: ConfigEntry[Any] | None,
) -> str:
    """Build the redacted ``environment`` issue form field."""

    install_type = get_cached_installation_type(hass)
    ha_line = (
        f"Home Assistant: {HA_VERSION} ({install_type})"
        if install_type is not None
        else f"Home Assistant: {HA_VERSION}"
    )
    if entry is None:
        connection_label = "unknown"
        rate_label = "unknown"
    else:
        raw_conn = entry.data.get(CONF_CONNECTION_TYPE, CONNECTION_SERIAL)
        connection_label = (
            _CONNECTION_LABELS.get(raw_conn, "unknown") if isinstance(raw_conn, str) else "unknown"
        )
        raw_rate = entry.options.get(CONF_MAX_REQUESTS_PER_SECOND, DEFAULT_MAX_REQUESTS_PER_SECOND)
        parsed_rate = coerce_non_negative_float(raw_rate)
        rate_value = (
            parsed_rate
            if parsed_rate is not None and parsed_rate > 0.0
            else DEFAULT_MAX_REQUESTS_PER_SECOND
        )
        rate_label = f"{_format_number(rate_value)} req/s"

    gateway_fw = _format_gateway_identity(coordinator.gateway_identity)
    return "\n".join(
        (
            ha_line,
            f"Python: {platform.python_version()}",
            f"Meltem Modbus: {cached_manifest_version()}",
            f"Gateway firmware: {gateway_fw}",
            f"Gateway connection: {connection_label}",
            f"Request rate cap: {rate_label}",
        )
    )


def _unit_fault_flags(state: RoomState) -> list[str]:
    flags: list[str] = []
    if state.error_status is True:
        flags.append("err")
    if state.device_fault is True:
        flags.append("device-fault")
    if state.value_error_status is True:
        flags.append("val-err")
    if state.rf_comm_status is True:
        flags.append("rf-err")
    return flags


def _collect_unit_snapshots(
    coordinator: MeltemDataUpdateCoordinator,
    *,
    now: datetime,
    now_monotonic: float,
) -> list[_UnitSnapshot]:
    """Capture anonymized per-unit status, read health, and write issues from memory."""

    ordered_rooms = sorted(coordinator.rooms, key=lambda room: (room.slave, room.key))
    labels = anonymized_unit_labels(ordered_rooms)
    safe_data = coordinator.safe_data
    last_room_errors = coordinator.last_room_errors
    snapshots: list[_UnitSnapshot] = []

    for room in ordered_rooms:
        label = labels[room.key]
        state = safe_data.get(room.key, EMPTY_ROOM_STATE)
        online = coordinator.last_update_success and coordinator.room_available(room.key)
        stale_flag = coordinator.data_health_stale(room.key) is True

        stale_groups: list[str] = []
        failed_groups: list[str] = []
        health_by_group = dict(state.group_read_health)
        for group_key, entity_keys in READ_GROUP_ENTITY_KEYS.items():
            if not room.supports_any(entity_keys):
                continue
            if group_stale(state, group_key) is True:
                stale_groups.append(group_key)
                continue
            health = health_by_group.get(group_key, EMPTY_READ_HEALTH)
            unsupported_optional = (
                group_key in OPTIONAL_DIAGNOSTIC_READ_GROUPS
                and health.last_successful_read is None
                and not health.last_error_timed_out
            )
            if health.consecutive_failures > 0 and not unsupported_optional:
                failed_groups.append(f"{group_key}({health.consecutive_failures})")

        write_issues: list[str] = []
        for write_key, confirmation in sorted(
            coordinator.write_confirmations.for_room(room.key).items()
        ):
            status = confirmation_status(confirmation, now=now, now_monotonic=now_monotonic)
            if status in _WRITE_ISSUE_STATUSES:
                write_issues.append(f"{write_key}:{status}")

        extra_flags = _unit_fault_flags(state)
        if state.frost_protection_active is True:
            extra_flags.append("frost")
        if stale_flag:
            extra_flags.append("stale")
        if write_issues:
            extra_flags.append("write-issue")

        parts: list[str] = [profile_label(room.profile)]
        if (pid := opt_int_or_none(room.product_id)) is not None:
            parts.append(f"PID {pid}")
        if (fw := opt_int_or_none(state.software_version)) is not None:
            parts.append(f"FW {fw}")
        parts.append("online" if online else "offline")
        if (op_mode := opt_str(state.operation_mode)) is not None:
            parts.append(f"mode={op_mode}")
        if (rf_dbm := opt_int_or_none(state.rf_signal_strength)) is not None:
            parts.append(f"RF {rf_dbm} dBm")
        parts.extend(extra_flags)

        room_error = last_room_errors.get(room.key)
        raw_error = room_error.message if room_error is not None else None
        healthy = (
            online
            and not extra_flags
            and not stale_groups
            and not failed_groups
            and raw_error is None
        )
        snapshots.append(
            _UnitSnapshot(
                room=room,
                label=label,
                online=online,
                healthy=healthy,
                unit_line=f"- {label}: {', '.join(parts)}",
                stale_groups=tuple(stale_groups),
                failed_groups=tuple(failed_groups),
                write_issues=tuple(write_issues),
                raw_error=raw_error,
            )
        )
    return snapshots


def _render_unit_section(
    snapshots: Sequence[_UnitSnapshot],
    *,
    collapse_healthy: bool,
) -> str:
    """Render the anonymized ``unit`` form field, optionally collapsing healthy units."""

    available_count = sum(1 for item in snapshots if item.online)
    lines = [f"Configured units: {available_count}/{len(snapshots)} online"]
    if not collapse_healthy:
        lines.extend(item.unit_line for item in snapshots)
        return "\n".join(lines)

    healthy_profiles: Counter[str] = Counter()
    for item in snapshots:
        if item.healthy:
            healthy_profiles[profile_label(item.room.profile)] += 1
        else:
            lines.append(item.unit_line)
    healthy_count = sum(healthy_profiles.values())
    if healthy_count > 0:
        unit_word = "unit" if healthy_count == 1 else "units"
        profile_parts = [
            f"{count}x {label}" if count > 1 else label
            for label, count in sorted(healthy_profiles.items())
        ]
        lines.append(
            f"+ {healthy_count} healthy {unit_word} omitted (profiles: {', '.join(profile_parts)})"
        )
    return "\n".join(lines)


def _format_uptime(uptime_seconds: int) -> str:
    """Format non-negative uptime seconds into a compact human string."""

    if uptime_seconds < 60:
        return "<1m"
    minutes = uptime_seconds // 60
    hours, rem_minutes = divmod(minutes, 60)
    days, rem_hours = divmod(hours, 24)
    if days > 0:
        return f"{days}d {rem_hours}h" if rem_hours > 0 else f"{days}d"
    if hours > 0:
        return f"{hours}h {rem_minutes}m" if rem_minutes > 0 else f"{hours}h"
    return f"{rem_minutes}m"


def _format_gateway_clock_parts(
    hass: HomeAssistant,
    status: GatewayClockStatus | None,
    *,
    now: datetime,
    sampled_at_utc: datetime | None,
) -> list[str]:
    """Summarize cached gateway uptime and clock alignment without I/O."""

    if status is None:
        return []
    parts: list[str] = []
    if (uptime := opt_int_or_none(status.uptime_seconds)) is not None and uptime >= 0:
        parts.append(f"uptime: {_format_uptime(uptime)}")
    tz_name = opt_str(getattr(hass.config, "time_zone", None)) or "UTC"
    try:
        evaluation = evaluate_gateway_clock(
            status,
            tz_name=tz_name,
            now_utc=now,
            sampled_at_utc=sampled_at_utc,
        )
    except ValueError:
        return parts
    if evaluation.state == "synced":
        parts.append("clock: synced")
    elif evaluation.state == "no_ntp":
        parts.append("clock: unset")
    elif evaluation.state == "tz_mismatch":
        parts.append("clock: tz-mismatch")
    else:
        drift = evaluation.drift_seconds
        drift_suffix = f" {drift:+d}s" if drift is not None else ""
        parts.append(f"clock: drift{drift_suffix}")
    return parts


def _build_gateway_line(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    *,
    now: datetime,
) -> str:
    """Summarize link telemetry, active backoff, and cached clock/uptime from memory."""

    transport = coordinator.client.transport_diagnostics()
    connected = gateway_connected(transport)
    status_label = (
        "connected" if connected is True else ("disconnected" if connected is False else "unknown")
    )
    parts = [status_label]

    raw_rate = transport.get("request_success_rate")
    if is_finite_number(raw_rate):
        parts.append(f"success 5m: {round(raw_rate)}%")
    raw_mean = transport.get("mean_response_time_ms")
    if is_finite_number(raw_mean):
        parts.append(f"mean: {round(raw_mean)} ms")

    timeouts = max(0, opt_int(transport.get("consecutive_timeouts")))
    parts.append(f"timeouts: {timeouts}")
    recycles = max(0, opt_int(transport.get("link_recycles")))
    if recycles > 0:
        parts.append(f"recycles: {recycles}")

    backoff = opt_finite_round(coordinator.backoff_seconds, 1)
    if backoff is not None and backoff > 0.0:
        parts.append(f"backoff: {_format_number(backoff)} s")

    parts.extend(
        _format_gateway_clock_parts(
            hass,
            coordinator.gateway_clock_status,
            now=now,
            sampled_at_utc=coordinator.gateway_clock_read_at_utc,
        )
    )
    return f"Gateway: {', '.join(parts)}"


def _build_cumulative_line(coordinator: MeltemDataUpdateCoordinator) -> str | None:
    """Summarize persistent cumulative request errors when non-zero."""

    cumulative = coordinator.cumulative_diagnostics
    if cumulative is None:
        return None
    snapshot = cumulative.diagnostics()
    transport = snapshot.get("transport")
    if not isinstance(transport, Mapping):
        return None
    attempts = max(0, opt_int(transport.get("request_attempts")))
    failures = max(0, opt_int(transport.get("request_failures")))
    recycles = max(0, opt_int(transport.get("link_recycles")))
    if attempts == 0 or (failures == 0 and recycles == 0):
        return None
    ok_pct = 100.0 * max(0, attempts - failures) / attempts
    detail_parts = [f"{ok_pct:.1f}% ok"]
    by_cat = transport.get("request_failures_by_category")
    if isinstance(by_cat, Mapping):
        for key, label in (
            ("no_answer", "no-answer"),
            ("modbus_exception", "modbus-exc"),
            ("other", "other-err"),
        ):
            count = max(0, opt_int(by_cat.get(key)))
            if count > 0:
                detail_parts.append(f"{count} {label}")
    if recycles > 0:
        detail_parts.append(f"{recycles} recycles")
    return f"Cumulative: {attempts} req ({', '.join(detail_parts)})"


def _build_active_repairs_line(
    hass: HomeAssistant,
    entry: ConfigEntry[Any] | None,
) -> str | None:
    """Aggregate active non-ignored Meltem repair issues by translation key only."""

    registry = ir.async_get(hass)
    counts: Counter[str] = Counter()
    for issue in registry.issues.values():
        if issue.domain != DOMAIN or not issue.active or issue.dismissed_version is not None:
            continue
        if (
            entry is not None
            and issue.config_entry_id is not None
            and issue.config_entry_id != entry.entry_id
        ):
            continue
        key = opt_str(issue.translation_key) or "unknown"
        counts[key] += 1
    if not counts:
        return None
    summary = ", ".join(f"{key} ({count})" for key, count in sorted(counts.items()))
    return f"Active repairs: {summary}"


def _render_unit_issue_lines(
    snapshots: Sequence[_UnitSnapshot],
    secrets: tuple[str, ...],
    *,
    error_limit: int,
    max_units: int | None,
) -> list[str]:
    """Render per-unit diagnostic issue lines for affected units only."""

    issue_lines: list[str] = []
    for item in snapshots:
        parts: list[str] = []
        if item.stale_groups:
            parts.append(f"stale={','.join(item.stale_groups)}")
        if item.failed_groups:
            parts.append(f"failed={','.join(item.failed_groups)}")
        if item.write_issues:
            parts.append(f"writes={','.join(item.write_issues)}")
        if item.raw_error is not None:
            cleaned_error = _sanitize_single_line(item.raw_error, secrets, max_length=error_limit)
            if cleaned_error:
                parts.append(f"last_error={cleaned_error}")
        if parts:
            issue_lines.append(f"- {item.label}: {'; '.join(parts)}")

    if max_units is not None and len(issue_lines) > max_units:
        omitted = len(issue_lines) - max_units
        return [*issue_lines[:max_units], f"... (+{omitted} more)"]
    return issue_lines


def _is_pass_self_test_line(line: str) -> bool:
    return (
        _SELF_TEST_PASS_RE.search(line) is not None and _SELF_TEST_NON_PASS_RE.search(line) is None
    )


def _render_self_test_lines(
    cleaned_lines: Sequence[str],
    *,
    compact_pass: bool,
) -> list[str]:
    """Format sanitized self-test lines, optionally collapsing passing units."""

    if not cleaned_lines:
        return []
    if cleaned_lines[0].startswith("Self-test"):
        header = cleaned_lines[0]
        body_lines = cleaned_lines[1:]
    else:
        header = "Self-test:"
        body_lines = cleaned_lines
    if not compact_pass:
        return [
            header,
            *(line if line.startswith("- ") else f"- {line}" for line in body_lines),
        ]

    kept: list[str] = []
    passed_count = 0
    for line in body_lines:
        if _is_pass_self_test_line(line):
            passed_count += 1
        else:
            kept.append(line if line.startswith("- ") else f"- {line}")
    if passed_count > 0:
        unit_word = "unit" if passed_count == 1 else "units"
        kept.append(f"+ {passed_count} {unit_word} passed")
    return [header, *kept]


def _render_diagnostics_body(
    gateway_line: str,
    cumulative_line: str | None,
    last_job_error_line: str | None,
    repairs_line: str | None,
    unit_issue_lines: Sequence[str],
    self_test_lines: Sequence[str],
) -> str:
    """Assemble the diagnostics body placed before the closing reminder line."""

    lines: list[str] = [gateway_line]
    if cumulative_line is not None:
        lines.append(cumulative_line)
    if last_job_error_line is not None:
        lines.append(last_job_error_line)
    if repairs_line is not None:
        lines.append(repairs_line)
    lines.extend(unit_issue_lines)
    lines.extend(self_test_lines)
    return "\n".join(lines)


def _encode_issue_url(
    base_url: str,
    *,
    environment: str,
    unit: str,
    diagnostics: str,
) -> str:
    query = urlencode(
        (
            ("template", _ISSUE_TEMPLATE),
            ("environment", environment),
            ("unit", unit),
            ("diagnostics", diagnostics),
        ),
        quote_via=quote,
    )
    return f"{base_url}?{query}"


def _binary_search_prefix(text: str, fits: Callable[[str], bool]) -> int:
    """Return the largest prefix length ``k`` in ``0..len(text)`` where ``fits(text[:k])``."""

    lo = 0
    hi = len(text)
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if fits(text[:mid]):
            lo = mid
        else:
            hi = mid - 1
    return lo


def _format_trimmed_prefix(prefix: str, suffix: str) -> str:
    trimmed = prefix.rstrip()
    return f"{trimmed}\n{suffix}" if trimmed else suffix


def _fit_trimmed_field(
    text: str,
    *,
    suffix: str,
    encode: Callable[[str], str],
) -> str | None:
    """Binary-search the longest prefix of ``text`` + ``suffix`` that fits the URL limit."""

    if len(encode(suffix)) > MAX_ISSUE_URL_LENGTH:
        return None
    best_len = _binary_search_prefix(
        text,
        lambda prefix: (
            len(encode(f"{prefix}\n{suffix}" if prefix else suffix)) <= MAX_ISSUE_URL_LENGTH
        ),
    )
    return encode(_format_trimmed_prefix(text[:best_len], suffix))


def _hard_trim_to_limit(
    base_url: str,
    *,
    environment: str,
    unit: str,
    diagnostics_body: str,
) -> str:
    """Trim diagnostics (then unit/environment if needed) so the URL never exceeds the limit."""

    diag_suffix = f"{_TRUNCATED_MARKER}\n{_ATTACH_DIAGNOSTICS_REMINDER}"
    trimmed_diag_url = _fit_trimmed_field(
        diagnostics_body,
        suffix=diag_suffix,
        encode=lambda candidate: _encode_issue_url(
            base_url, environment=environment, unit=unit, diagnostics=candidate
        ),
    )
    if trimmed_diag_url is not None:
        return trimmed_diag_url

    reminder_only = _encode_issue_url(
        base_url,
        environment=environment,
        unit=unit,
        diagnostics=_ATTACH_DIAGNOSTICS_REMINDER,
    )
    if len(reminder_only) <= MAX_ISSUE_URL_LENGTH:
        return reminder_only

    # If the unit block alone pushes the URL past the ceiling, trim it while keeping the reminder.
    trimmed_unit_url = _fit_trimmed_field(
        unit,
        suffix=_TRUNCATED_MARKER,
        encode=lambda candidate: _encode_issue_url(
            base_url,
            environment=environment,
            unit=candidate,
            diagnostics=_ATTACH_DIAGNOSTICS_REMINDER,
        ),
    )
    if trimmed_unit_url is not None:
        return trimmed_unit_url

    # Last-resort safeguard if environment metadata itself is unexpectedly huge.
    best_env_len = _binary_search_prefix(
        environment,
        lambda prefix: (
            len(
                _encode_issue_url(
                    base_url,
                    environment=prefix,
                    unit=_TRUNCATED_MARKER,
                    diagnostics=_ATTACH_DIAGNOSTICS_REMINDER,
                )
            )
            <= MAX_ISSUE_URL_LENGTH
        ),
    )
    return _encode_issue_url(
        base_url,
        environment=environment[:best_env_len].rstrip(),
        unit=_TRUNCATED_MARKER,
        diagnostics=_ATTACH_DIAGNOSTICS_REMINDER,
    )


@dataclass(frozen=True, slots=True)
class _CompactionPlan:
    """Progressive compaction level tried before falling back to hard URL trimming."""

    collapse_healthy: bool
    job_error_limit: int
    unit_error_limit: int
    max_affected_units: int | None
    compact_self_test: bool


_COMPACTION_PLANS: Final[tuple[_CompactionPlan, ...]] = (
    _CompactionPlan(False, _FULL_JOB_ERROR_LIMIT, _FULL_UNIT_ERROR_LIMIT, None, False),
    _CompactionPlan(
        False,
        _COMPACT_JOB_ERROR_LIMIT,
        _COMPACT_UNIT_ERROR_LIMIT,
        _COMPACT_AFFECTED_UNIT_LIMIT,
        False,
    ),
    _CompactionPlan(
        True,
        _COMPACT_JOB_ERROR_LIMIT,
        _COMPACT_UNIT_ERROR_LIMIT,
        _COMPACT_AFFECTED_UNIT_LIMIT,
        False,
    ),
    _CompactionPlan(
        True,
        _COMPACT_JOB_ERROR_LIMIT,
        _COMPACT_UNIT_ERROR_LIMIT,
        _COMPACT_AFFECTED_UNIT_LIMIT,
        True,
    ),
)


def _format_job_error_line(
    raw_job_error: str | None,
    secrets: tuple[str, ...],
    *,
    limit: int,
) -> str | None:
    if raw_job_error is None:
        return None
    snippet = _sanitize_single_line(raw_job_error, secrets, max_length=limit)
    return f"Last scheduler error: {snippet}" if snippet else None


def _render_compacted_report(
    base_url: str,
    *,
    environment: str,
    snapshots: Sequence[_UnitSnapshot],
    gateway_line: str,
    cumulative_line: str | None,
    repairs_line: str | None,
    raw_job_error: str | None,
    cleaned_self_test: Sequence[str],
    secrets: tuple[str, ...],
    plan: _CompactionPlan,
) -> tuple[str, str, str]:
    unit_text = _render_unit_section(snapshots, collapse_healthy=plan.collapse_healthy)
    diag_body = _render_diagnostics_body(
        gateway_line,
        cumulative_line,
        _format_job_error_line(raw_job_error, secrets, limit=plan.job_error_limit),
        repairs_line,
        _render_unit_issue_lines(
            snapshots,
            secrets,
            error_limit=plan.unit_error_limit,
            max_units=plan.max_affected_units,
        ),
        _render_self_test_lines(cleaned_self_test, compact_pass=plan.compact_self_test),
    )
    diag_text = f"{diag_body}\n{_ATTACH_DIAGNOSTICS_REMINDER}"
    url = _encode_issue_url(
        base_url,
        environment=environment,
        unit=unit_text,
        diagnostics=diag_text,
    )
    return url, unit_text, diag_body


def build_issue_report_url(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    entry: ConfigEntry[Any] | None,
    *,
    self_test_summary_lines: Sequence[str] = (),
) -> str:
    """Build a strictly redacted, length-bounded GitHub bug-report URL with zero Modbus I/O."""

    base_url = cached_issue_new_url()
    now = dt_util.utcnow()
    now_monotonic = time.monotonic()

    secrets = _collect_error_secrets(coordinator, entry)
    environment = _build_environment_section(hass, coordinator, entry)
    snapshots = _collect_unit_snapshots(coordinator, now=now, now_monotonic=now_monotonic)
    gateway_line = _build_gateway_line(hass, coordinator, now=now)
    cumulative_line = _build_cumulative_line(coordinator)
    repairs_line = _build_active_repairs_line(hass, entry)

    last_job_err = coordinator.last_job_error
    raw_job_error = (
        opt_str(str(last_job_err)) or type(last_job_err).__name__
        if last_job_err is not None
        else None
    )

    cleaned_self_test = [
        cleaned
        for line in self_test_summary_lines
        if (cleaned := _sanitize_single_line(line, secrets))
    ]

    unit_text = ""
    diag_body = ""
    for plan in _COMPACTION_PLANS:
        url, unit_text, diag_body = _render_compacted_report(
            base_url,
            environment=environment,
            snapshots=snapshots,
            gateway_line=gateway_line,
            cumulative_line=cumulative_line,
            repairs_line=repairs_line,
            raw_job_error=raw_job_error,
            cleaned_self_test=cleaned_self_test,
            secrets=secrets,
            plan=plan,
        )
        if len(url) <= MAX_ISSUE_URL_LENGTH:
            return url

    return _hard_trim_to_limit(
        base_url,
        environment=environment,
        unit=unit_text,
        diagnostics_body=diag_body,
    )


# Warm the manifest cache during module import (executor thread in HA) so runtime calls
# on the event loop never perform blocking disk I/O.
cached_manifest_metadata()
