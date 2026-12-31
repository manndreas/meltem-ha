"""Diagnostics support for the Meltem integration."""

from __future__ import annotations

import asyncio
import ipaddress
import math
import re
from collections.abc import Iterable, Mapping
from dataclasses import fields, is_dataclass
from datetime import datetime
from functools import lru_cache
from typing import TYPE_CHECKING, Any, Final, overload

from homeassistant.components.diagnostics import REDACTED, async_redact_data
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from . import read_health
from .coercion import is_strict_int, opt_finite_round, opt_str
from .const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_PORT,
    CONF_ROOM_ORDER,
    CONF_ROOM_SORT_MODE,
    CONNECTION_SERIAL,
)
from .cumulative_diagnostics import CumulativeDiagnostics
from .filter_maintenance import FilterMaintenanceStore
from .gateway_connection import SerialGatewayConnection, gateway_connection_from_data
from .gateway_pairing import evaluate_gateway_clock
from .models import (
    GatewayClockStatus,
    GatewayIdentityInfo,
    MeltemIntegrationConfigEntry,
    MeltemRuntimeData,
    RoomConfig,
    RoomState,
)
from .self_test import SelfTestRunner
from .units import coordinator_stopping, parse_room_order, parse_room_sort_mode, unit_subentries
from .ventilation_concept import (
    CONF_OUTDOOR_TEMPERATURE_ENTITY,
    CONF_SURFACE_TEMPERATURE_ENTITIES,
    VentilationConceptConfig,
)
from .write_confirmation import WriteConfirmations

if TYPE_CHECKING:
    from .coordinator import MeltemDataUpdateCoordinator

__all__ = [
    "DIAGNOSTICS_PROBE_TIMEOUT_SECONDS",
    "TO_REDACT",
    "SecretTarget",
    "async_get_config_entry_diagnostics",
    "connection_secret",
    "connection_secrets",
    "redact_error",
    "redact_port",
]

TO_REDACT: Final[frozenset[str]] = frozenset(
    {CONF_PORT, CONF_HOST, CONF_SURFACE_TEMPERATURE_ENTITIES, CONF_OUTDOOR_TEMPERATURE_ENTITY}
)
_ROOM_TEXT_FIELDS: Final[frozenset[str]] = frozenset({"name", "preview"})
_CYCLE_MARKER: Final = "<cycle>"
DIAGNOSTICS_PROBE_TIMEOUT_SECONDS = 10.0
# Codes are formatted as R plus six uppercase hex digits, so that form is redacted
# even inside other text; any other casing only as a separate word, which keeps
# ordinary words such as "ReadBack" intact.
_SETUP_CODE: Final = re.compile(r"R[0-9A-F]{6}|(?<![A-Za-z0-9])[Rr][0-9A-Fa-f]{6}(?![A-Za-z0-9])")

# Match Python/asyncio/pymodbus socket endpoint literals so resolved IPs are
# redacted even when CONF_HOST is configured as a DNS hostname.
_SOCKET_TUPLE_RE: Final = re.compile(
    r"(\(\s*(['\"]))([0-9A-Fa-f.:]+(?:%[A-Za-z0-9_.-]+)?)(\2\s*,\s*(\d{1,5})(?:\s*,\s*\d+\s*,\s*\d+)?\s*\))"
)
_BRACKETED_IPV6_RE: Final = re.compile(
    r"\[([0-9A-Fa-f:.]+(?:%[A-Za-z0-9_.-]+)?)\](?::(\d{1,5})(?![A-Za-z0-9]))?"
)
_IPV4_PORT_RE: Final = re.compile(
    r"(?<![A-Za-z0-9.])(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})(?![A-Za-z0-9])"
)

type SecretTarget = str | Iterable[str]


def _valid_tcp_port(port_text: str | None) -> bool:
    return port_text is None or 0 <= int(port_text) <= 65535


def _replace_socket_tuple(match: re.Match[str]) -> str:
    if not _valid_tcp_port(match.group(5)):
        return match.group(0)
    try:
        ipaddress.ip_address(match.group(3))
    except ValueError:
        return match.group(0)
    return f"{match.group(1)}{REDACTED}{match.group(4)}"


def _replace_bracketed_ipv6(match: re.Match[str]) -> str:
    port_text = match.group(2)
    if not _valid_tcp_port(port_text):
        return match.group(0)
    try:
        addr = ipaddress.ip_address(match.group(1))
    except ValueError:
        return match.group(0)
    if not isinstance(addr, ipaddress.IPv6Address):
        return match.group(0)
    suffix = f":{port_text}" if port_text is not None else ""
    return f"[{REDACTED}]{suffix}"


def _replace_ipv4_port(match: re.Match[str]) -> str:
    port_text = match.group(2)
    if not _valid_tcp_port(port_text):
        return match.group(0)
    try:
        addr = ipaddress.ip_address(match.group(1))
    except ValueError:
        return match.group(0)
    if not isinstance(addr, ipaddress.IPv4Address):
        return match.group(0)
    return f"{REDACTED}:{port_text}"


def _redact_socket_endpoints(message: str) -> str:
    """Redact validated IPv4/IPv6 socket endpoint literals from error messages."""

    redacted = _SOCKET_TUPLE_RE.sub(_replace_socket_tuple, message)
    redacted = _BRACKETED_IPV6_RE.sub(_replace_bracketed_ipv6, redacted)
    return _IPV4_PORT_RE.sub(_replace_ipv4_port, redacted)


def _dataclass_value(value: Any, seen: set[int]) -> Any:
    """Walk dataclasses and containers without ``copy.deepcopy`` while breaking cycles."""

    is_dc = is_dataclass(value) and not isinstance(value, type)
    if not (is_dc or isinstance(value, Mapping | list | tuple | set | frozenset)):
        return value

    obj_id = id(value)
    if obj_id in seen:
        return _CYCLE_MARKER
    seen.add(obj_id)
    try:
        if is_dc:
            return {
                field.name: _dataclass_value(getattr(value, field.name), seen)
                for field in fields(value)
            }
        if isinstance(value, Mapping):
            return {
                _dataclass_value(key, seen): _dataclass_value(item, seen)
                for key, item in value.items()
            }
        if isinstance(value, tuple):
            return tuple(_dataclass_value(item, seen) for item in value)
        return [_dataclass_value(item, seen) for item in value]
    finally:
        seen.discard(obj_id)


def _dataclass_to_dict(obj: Any) -> dict[str, Any]:
    """Convert a dataclass instance to plain diagnostics containers safely."""

    return {
        field.name: _dataclass_value(getattr(obj, field.name), {id(obj)}) for field in fields(obj)
    }


def _sanitize_mapping_entries(
    mapping: Mapping[Any, Any],
    secrets: tuple[str, ...],
    seen: set[int],
) -> dict[str, Any]:
    return {
        _sanitize_value(key, secrets, seen): (
            REDACTED
            if key == "app_setup_code" and item is not None
            else _sanitize_value(item, secrets, seen)
        )
        for key, item in mapping.items()
    }


def _sanitize_mapping(
    mapping: Mapping[Any, Any],
    secrets: tuple[str, ...] = (),
) -> dict[str, Any]:
    return _sanitize_mapping_entries(mapping, secrets, {id(mapping)})


def _sanitize_value(
    value: Any,
    secrets: tuple[str, ...] = (),
    seen: set[int] | None = None,
) -> Any:
    """Redact endpoints/setup codes and normalize containers and non-finite floats for JSON."""

    if isinstance(value, str):
        return redact_error(str(value), secrets)
    if isinstance(value, float):
        return value + 0.0 if math.isfinite(value) else None
    if not isinstance(value, Mapping | list | tuple | set | frozenset):
        return value

    active = set() if seen is None else seen
    obj_id = id(value)
    if obj_id in active:
        return _CYCLE_MARKER
    active.add(obj_id)
    try:
        if isinstance(value, Mapping):
            return _sanitize_mapping_entries(value, secrets, active)
        if isinstance(value, tuple):
            return tuple(_sanitize_value(item, secrets, active) for item in value)
        return [_sanitize_value(item, secrets, active) for item in value]
    finally:
        active.discard(obj_id)


def _strip_brackets(value: str) -> str:
    if value.startswith("[") and value.endswith("]"):
        return value[1:-1].strip() or value
    return value


def _expand_endpoint_variants(candidate: str) -> list[str]:
    """Return raw, normalized/expanded IPv6, and Unicode/punycode IDN host variants."""

    cleaned = _strip_brackets(candidate.strip())
    if not cleaned:
        return []
    variants: list[str] = [cleaned]
    if cleaned.startswith(("/", "\\")) or "://" in cleaned:
        return variants

    try:
        address = ipaddress.ip_address(cleaned)
    except ValueError:
        pass
    else:
        compressed = str(address)
        if isinstance(address, ipaddress.IPv6Address) and address.scope_id is not None:
            # Avoid calling .exploded on a scoped IPv6Address; some Python builds reject %scope.
            base_address = ipaddress.IPv6Address(int(address))
            base_compressed = str(base_address)
            base_exploded = base_address.exploded
            variants.extend(
                (
                    compressed,
                    f"{base_exploded}%{address.scope_id}",
                    base_compressed,
                    base_exploded,
                )
            )
        else:
            variants.extend((compressed, address.exploded))
        return variants

    has_trailing_dot = cleaned.endswith(".") and bool(cleaned.rstrip("."))
    bare = cleaned.rstrip(".") if has_trailing_dot else cleaned

    def _add_host_variant(value: str) -> None:
        if not value:
            return
        variants.append(f"{value}." if has_trailing_dot and not value.endswith(".") else value)

    if not bare.isascii():
        try:
            _add_host_variant(bare.encode("idna").decode("ascii").lower())
        except UnicodeError:
            pass
    elif "xn--" in bare.lower():
        try:
            _add_host_variant(bare.encode("ascii").decode("idna"))
        except UnicodeError:
            pass
    return variants


def connection_secret(data: Mapping[str, Any]) -> str:
    """Return the serial device path or network host to redact from messages."""

    try:
        connection = gateway_connection_from_data(data)
    except ValueError:
        connection_type = data.get(CONF_CONNECTION_TYPE, CONNECTION_SERIAL)
        keys = (
            (CONF_PORT, CONF_HOST)
            if connection_type == CONNECTION_SERIAL
            else (CONF_HOST, CONF_PORT)
        )
        for key in keys:
            if (secret := opt_str(data.get(key))) is not None:
                if key == CONF_HOST:
                    return _strip_brackets(secret)
                return secret
        return ""
    return connection.port if isinstance(connection, SerialGatewayConnection) else connection.host


def connection_secrets(data: Mapping[str, Any]) -> tuple[str, ...]:
    """Return all non-empty endpoint forms (raw, IPv6, IDN) to redact from outputs."""

    raw_candidates: list[str] = []
    if normalized := connection_secret(data):
        raw_candidates.append(normalized)
    for key in (CONF_HOST, CONF_PORT):
        if (raw := opt_str(data.get(key))) is not None:
            raw_candidates.append(raw)

    seen: dict[str, str] = {}
    for candidate in raw_candidates:
        for variant in _expand_endpoint_variants(candidate):
            cleaned = variant.strip()
            if not cleaned:
                continue
            trailing_dot = (
                not cleaned.startswith(("/", "\\"))
                and cleaned.endswith(".")
                and bool(cleaned.rstrip("."))
            )
            dedup_key = (cleaned.rstrip(".") if trailing_dot else cleaned).casefold()
            existing = seen.get(dedup_key)
            # Prefer the trailing-dot form when both exist so _port_subpattern matches both.
            if existing is None or (trailing_dot and not existing.endswith(".")):
                seen[dedup_key] = cleaned
    # Longest-first ensures expanded/full forms match before shorter substrings.
    return tuple(sorted(seen.values(), key=len, reverse=True))


def _normalize_secret_targets(port: SecretTarget) -> tuple[str, ...]:
    if isinstance(port, str):
        cleaned = port.strip()
        return (cleaned,) if cleaned else ()
    seen: dict[str, str] = {}
    for item in port:
        cleaned = item.strip()
        if not cleaned:
            continue
        trailing_dot = (
            not cleaned.startswith(("/", "\\"))
            and cleaned.endswith(".")
            and bool(cleaned.rstrip("."))
        )
        dedup_key = (cleaned.rstrip(".") if trailing_dot else cleaned).casefold()
        existing = seen.get(dedup_key)
        if existing is None or (trailing_dot and not existing.endswith(".")):
            seen[dedup_key] = cleaned
    return tuple(sorted(seen.values(), key=len, reverse=True))


def _port_subpattern(port: str) -> str:
    trailing_dot = (
        not port.startswith(("/", "\\")) and port.endswith(".") and bool(port.rstrip("."))
    )
    target = port.rstrip(".") if trailing_dot else port
    prefix = r"(?<![^\W_])" if target[0].isalnum() else ""
    suffix = r"(?![^\W_])" if target[-1].isalnum() else ""
    escaped = f"{re.escape(target)}\\.?" if trailing_dot else re.escape(target)
    return f"{prefix}{escaped}{suffix}"


@lru_cache(maxsize=64)
def _secrets_pattern(targets: tuple[str, ...]) -> re.Pattern[str]:
    return re.compile("|".join(_port_subpattern(target) for target in targets), flags=re.IGNORECASE)


@overload
def redact_port(message: None, port: SecretTarget) -> None: ...


@overload
def redact_port(message: str, port: SecretTarget) -> str: ...


@overload
def redact_port(message: str | None, port: SecretTarget) -> str | None: ...


def redact_port(message: str | None, port: SecretTarget) -> str | None:
    """Replace the serial port path or network host(s) in an error message."""

    if not message:
        return message
    targets = _normalize_secret_targets(port)
    if not targets:
        return message
    return _secrets_pattern(targets).sub(REDACTED, message)


@overload
def redact_error(message: None, port: SecretTarget) -> None: ...


@overload
def redact_error(message: str, port: SecretTarget) -> str: ...


@overload
def redact_error(message: str | None, port: SecretTarget) -> str | None: ...


def redact_error(message: str | None, port: SecretTarget) -> str | None:
    """Redact connection targets, resolved socket endpoints, and R-codes from an error string."""

    if not message:
        return message
    redacted = redact_port(message, port)
    redacted = _redact_socket_endpoints(redacted)
    return _SETUP_CODE.sub(REDACTED, redacted)


def _redact_room_text_fields(data: dict[str, Any], secrets: SecretTarget) -> dict[str, Any]:
    for key in _ROOM_TEXT_FIELDS:
        if isinstance(value := data.get(key), str):
            data[key] = redact_error(value, secrets)
    return data


def _redact_transport_diagnostics(
    transport: Mapping[str, Any], secrets: SecretTarget
) -> dict[str, Any]:
    normalized = _normalize_secret_targets(secrets)
    sanitized = _sanitize_mapping(transport, normalized)
    return async_redact_data(sanitized, TO_REDACT)


def _serialize_entry(entry: MeltemIntegrationConfigEntry, secrets: SecretTarget) -> dict[str, Any]:
    return {
        "entry_id": entry.entry_id,
        "title": redact_error(entry.title, secrets),
        "version": entry.version,
        "minor_version": entry.minor_version,
        "state": str(entry.state),
        "data": async_redact_data(dict(entry.data), TO_REDACT),
        "options": async_redact_data(dict(entry.options), TO_REDACT),
        "room_sort_mode": parse_room_sort_mode(entry.options.get(CONF_ROOM_SORT_MODE)),
        "custom_room_order_count": len(parse_room_order(entry.options.get(CONF_ROOM_ORDER))),
        "units": [
            {
                "subentry_id": subentry.subentry_id,
                "title": redact_error(subentry.title, secrets),
                "unique_id": redact_error(subentry.unique_id, secrets),
                "data": _redact_room_text_fields(
                    dict(async_redact_data(dict(subentry.data), TO_REDACT)), secrets
                ),
            }
            for subentry in unit_subentries(entry)
        ],
    }


def _serialize_room(room: RoomConfig, secrets: SecretTarget) -> dict[str, Any]:
    """Convert a room config to plain diagnostics data.

    ``supported_entity_keys`` is a frozenset, which the diagnostics JSON encoder
    would otherwise render as an opaque type marker.
    """

    data = _redact_room_text_fields(_dataclass_to_dict(room), secrets)
    if room.supported_entity_keys is not None:
        data["supported_entity_keys"] = sorted(room.supported_entity_keys)
    return data


def _serialize_room_state(state: RoomState, secrets: SecretTarget) -> dict[str, Any]:
    data = _dataclass_to_dict(state)
    if (raw := state.mode_status_raw) is not None:
        raw_map: dict[str, int | bool] = {
            "41100": raw[0],
            "41101": raw[1],
            "41102": raw[2],
        }
        if len(raw) >= 7:
            raw_map.update(
                {
                    "41103": raw[3],
                    "41104": raw[4],
                    "41105": raw[5],
                    "41106": raw[6],
                }
            )
        raw_map["fresh"] = read_health.group_fresh(state, "flow_control")
        data["mode_status_raw"] = raw_map
    for _group_key, health in data["group_read_health"]:
        health["last_error"] = redact_error(health["last_error"], secrets)
        # A monotonic clock reading means nothing outside this process.
        del health["last_success_monotonic"]
    return data


def _building_physics_diagnostics(
    coordinator: MeltemDataUpdateCoordinator,
) -> dict[str, Any] | None:
    """Return building-physics configuration and under-ventilation state without secrets."""

    config_fn = getattr(coordinator, "ventilation_concept_config", None)
    if not callable(config_fn):
        return None
    config = config_fn()
    if not isinstance(config, VentilationConceptConfig):
        return None
    uv_fn = getattr(coordinator, "under_ventilation_diagnostics", None)
    uv_raw = uv_fn() if callable(uv_fn) else None
    under_ventilation = uv_raw if isinstance(uv_raw, dict) else None
    return {
        "configured": config.is_configured,
        "living_area_m2": config.living_area_m2,
        "insulation_level": config.insulation_level,
        "planner_targets_m3h": {
            "moisture_protection": config.planner_moisture_protection_m3h,
            "reduced": config.planner_reduced_m3h,
            "nominal": config.planner_nominal_m3h,
            "intensive": config.planner_intensive_m3h,
        },
        "room_volume_count": len(config.room_volumes_m3),
        "surface_sensor_count": len(config.surface_temperature_entities),
        "outdoor_sensor_configured": config.outdoor_temperature_entity is not None,
        "under_ventilation": under_ventilation,
    }


def _gateway_identity_diagnostics(
    coordinator: MeltemDataUpdateCoordinator,
) -> dict[str, Any] | None:
    """Return cached gateway identity registers without raw MAC addresses."""

    identity = getattr(coordinator, "gateway_identity", None)
    if not isinstance(identity, GatewayIdentityInfo):
        return None
    return {
        "model_id": identity.product_name,
        "product_id": identity.product_id,
        "sw_version": (
            str(identity.software_version) if identity.software_version is not None else None
        ),
        "hw_version": str(identity.product_id) if identity.product_id is not None else None,
        "sw_build_date": identity.software_build_date,
        "oem_number": identity.oem_number,
    }


def _gateway_clock_diagnostics(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
) -> dict[str, Any] | None:
    """Return cached gateway clock registers and timezone/drift evaluation."""

    clock = getattr(coordinator, "gateway_clock_status", None)
    if not isinstance(clock, GatewayClockStatus):
        return None
    raw_sampled = getattr(coordinator, "gateway_clock_read_at_utc", None)
    sampled_at_utc = raw_sampled if isinstance(raw_sampled, datetime) else None
    tz_name = str(hass.config.time_zone or "UTC")
    evaluation_dict: dict[str, Any] | None = None
    try:
        evaluation = evaluate_gateway_clock(
            clock,
            tz_name=tz_name,
            now_utc=dt_util.utcnow(),
            sampled_at_utc=sampled_at_utc,
        )
    except ValueError:
        evaluation = None
    if evaluation is not None:
        evaluation_dict = {
            "state": evaluation.state,
            "drift_seconds": evaluation.drift_seconds,
            "expected_dst_type": evaluation.expected.dst_type,
            "expected_tz_offset_minutes": evaluation.expected.tz_offset_minutes,
            "observed_offset_minutes": evaluation.observed_offset_minutes,
            "dst_rule_supported": evaluation.dst_rule_supported,
        }
    return {
        "utc_timestamp": clock.utc_timestamp,
        "local_timestamp": clock.local_timestamp,
        "uptime_seconds": clock.uptime_seconds,
        "dst_type": clock.dst_type,
        "tz_offset_minutes": clock.tz_offset_minutes,
        "evaluation": evaluation_dict,
    }


def _format_available_sensors(raw_value: int | None) -> dict[str, Any] | None:
    if not is_strict_int(raw_value):
        return None
    return {
        "raw": raw_value,
        "bitmask": f"0x{raw_value:X}",
        "set_bits": [bit for bit in range(raw_value.bit_length()) if raw_value & (1 << bit)],
    }


def _unit_hardware_diagnostics(
    coordinator: MeltemDataUpdateCoordinator,
    rooms: list[RoomConfig],
) -> dict[str, dict[str, Any]]:
    """Return 0 ms cached per-unit build date and read-only Tag 33 sensor capability."""

    build_date_fn = getattr(coordinator, "unit_software_build_date", None)
    sensors_fn = getattr(coordinator, "diagnostic_available_sensors", None)
    result: dict[str, dict[str, Any]] = {}
    for room in rooms:
        raw_build = build_date_fn(room.key) if callable(build_date_fn) else None
        raw_sensors = sensors_fn(room.key) if callable(sensors_fn) else None
        result[room.key] = {
            "software_build_date": opt_str(raw_build),
            "available_internal_sensors": _format_available_sensors(
                raw_sensors if is_strict_int(raw_sensors) else None
            ),
        }
    return result


def _snapshot_coordinator(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    secrets: SecretTarget,
) -> dict[str, Any]:
    """Capture coordinator state before any live diagnostics probe runs."""

    rooms = list(coordinator.rooms)
    transport = _redact_transport_diagnostics(coordinator.client.transport_diagnostics(), secrets)
    cumulative = getattr(coordinator, "cumulative_diagnostics", None)
    cumulative_snapshot = (
        cumulative.diagnostics() if isinstance(cumulative, CumulativeDiagnostics) else None
    )
    confirmations = getattr(coordinator, "write_confirmations", None)
    write_confirmations = (
        {
            room.key: confirmations.attributes(
                room.key,
                redact_error=lambda message: redact_error(message, secrets),
            )
            for room in rooms
        }
        if isinstance(confirmations, WriteConfirmations)
        else None
    )
    self_test_runner = getattr(coordinator, "self_test", None)
    self_test_snapshot = (
        self_test_runner.diagnostics(redact_error=lambda message: redact_error(message, secrets))
        if isinstance(self_test_runner, SelfTestRunner)
        else None
    )
    filter_maintenance_store = getattr(coordinator, "filter_maintenance", None)
    filter_maintenance_snapshot = (
        filter_maintenance_store.diagnostics()
        if isinstance(filter_maintenance_store, FilterMaintenanceStore)
        else None
    )
    device_config_fn = getattr(coordinator, "device_config_diagnostics", None)
    raw_device_config = device_config_fn() if callable(device_config_fn) else None
    device_config_snapshot = raw_device_config if isinstance(raw_device_config, dict) else None
    building_physics = _building_physics_diagnostics(coordinator)
    last_job_error = coordinator.last_job_error
    return {
        "building_physics": building_physics,
        "device_config": device_config_snapshot,
        "filter_maintenance": filter_maintenance_snapshot,
        "gateway_clock": _gateway_clock_diagnostics(hass, coordinator),
        "gateway_identity": _gateway_identity_diagnostics(coordinator),
        "last_update_success": coordinator.last_update_success,
        "next_poll_delay_seconds": opt_finite_round(coordinator.next_poll_delay, 3),
        "poll_scheduled": coordinator.poll_scheduled,
        "configured_room_count": len(rooms),
        "state_room_count": coordinator.state_room_count,
        "gateway_units": None,
        "gateway_probe_error": None,
        "transport": transport,
        "cumulative_diagnostics": cumulative_snapshot,
        "write_confirmations": write_confirmations,
        "self_test": self_test_snapshot,
        "last_job_error": (
            redact_error(str(last_job_error), secrets) if last_job_error is not None else None
        ),
        "last_room_errors": {
            room_key: {
                "error": redact_error(room_error.message, secrets),
                "at": room_error.at.isoformat(),
            }
            for room_key, room_error in coordinator.last_room_errors.items()
        },
        "unavailable_rooms": [
            room.key for room in rooms if not coordinator.room_available(room.key)
        ],
        "unit_diagnostics": _unit_hardware_diagnostics(coordinator, rooms),
        "rooms": [_serialize_room(room, secrets) for room in rooms],
        "room_states": {
            room_key: _serialize_room_state(room_state, secrets)
            for room_key, room_state in coordinator.safe_data.items()
        },
    }


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
) -> dict[str, Any]:
    """Return diagnostics for a config entry."""

    secrets = connection_secrets(entry.data)
    serialized_entry = _serialize_entry(entry, secrets)
    runtime_data: MeltemRuntimeData | None = getattr(entry, "runtime_data", None)
    if runtime_data is None:
        return _sanitize_mapping({"entry": serialized_entry, "coordinator": None}, secrets)

    coordinator = runtime_data.coordinator
    coordinator_snapshot = _snapshot_coordinator(hass, coordinator, secrets)

    if not coordinator_stopping(coordinator):
        try:
            async with asyncio.timeout(DIAGNOSTICS_PROBE_TIMEOUT_SECONDS):
                coordinator_snapshot[
                    "gateway_units"
                ] = await coordinator.async_discover_gateway_units()
        except Exception as err:  # noqa: BLE001 - diagnostics must degrade gracefully
            # A gateway that is down must not break the diagnostics download.
            detail = str(err)
            error_message = f"{type(err).__name__}: {detail}" if detail else type(err).__name__
            coordinator_snapshot["gateway_probe_error"] = redact_error(error_message, secrets)

    return _sanitize_mapping(
        {
            "entry": serialized_entry,
            "coordinator": coordinator_snapshot,
        },
        secrets,
    )
