"""Diagnostics support for the Meltem integration."""

from __future__ import annotations

import asyncio
import math
import re
from collections.abc import Mapping
from dataclasses import asdict
from functools import lru_cache
from typing import TYPE_CHECKING, Any, Final, overload

from homeassistant.components.diagnostics import REDACTED, async_redact_data
from homeassistant.core import HomeAssistant

from . import read_health
from .coercion import opt_finite_round, opt_str
from .const import CONF_CONNECTION_TYPE, CONF_HOST, CONF_PORT, CONNECTION_SERIAL
from .cumulative_diagnostics import CumulativeDiagnostics
from .gateway_connection import SerialGatewayConnection, gateway_connection_from_data
from .models import (
    MeltemIntegrationConfigEntry,
    MeltemRuntimeData,
    RoomConfig,
    RoomState,
)
from .units import unit_subentries
from .write_confirmation import WriteConfirmations

if TYPE_CHECKING:
    from .coordinator import MeltemDataUpdateCoordinator

TO_REDACT: Final[frozenset[str]] = frozenset({CONF_PORT, CONF_HOST})
_ROOM_TEXT_FIELDS: Final[frozenset[str]] = frozenset({"name", "preview"})
DIAGNOSTICS_PROBE_TIMEOUT_SECONDS = 10.0
# Codes are formatted as R plus six uppercase hex digits, so that form is redacted
# even inside other text; any other casing only as a separate word, which keeps
# ordinary words such as "ReadBack" intact.
_SETUP_CODE: Final = re.compile(r"R[0-9A-F]{6}|(?<![A-Za-z0-9])[Rr][0-9A-Fa-f]{6}(?![A-Za-z0-9])")


def _sanitize_mapping(mapping: Mapping[Any, Any]) -> dict[str, Any]:
    return {
        _sanitize_value(key): (
            REDACTED if key == "app_setup_code" and item is not None else _sanitize_value(item)
        )
        for key, item in mapping.items()
    }


def _sanitize_value(value: Any) -> Any:
    """Redact app setup codes and normalize containers and non-finite floats for JSON."""

    if isinstance(value, str):
        return _SETUP_CODE.sub(REDACTED, value)
    if isinstance(value, float):
        return value + 0.0 if math.isfinite(value) else None
    if isinstance(value, Mapping):
        return _sanitize_mapping(value)
    if isinstance(value, list):
        return [_sanitize_value(item) for item in value]
    if isinstance(value, tuple):
        return tuple(_sanitize_value(item) for item in value)
    if isinstance(value, set | frozenset):
        return [_sanitize_value(item) for item in value]
    return value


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
                if key == CONF_HOST and secret.startswith("[") and secret.endswith("]"):
                    return secret[1:-1].strip() or secret
                return secret
        return ""
    return connection.port if isinstance(connection, SerialGatewayConnection) else connection.host


@lru_cache(maxsize=32)
def _port_pattern(port: str) -> re.Pattern[str]:
    trailing_dot = (
        not port.startswith(("/", "\\")) and port.endswith(".") and bool(port.rstrip("."))
    )
    target = port.rstrip(".") if trailing_dot else port
    prefix = r"(?<![A-Za-z0-9])" if target[0].isalnum() else ""
    suffix = r"(?![A-Za-z0-9])" if target[-1].isalnum() else ""
    escaped = f"{re.escape(target)}\\.?" if trailing_dot else re.escape(target)
    return re.compile(f"{prefix}{escaped}{suffix}", flags=re.IGNORECASE)


@overload
def redact_port(message: None, port: str) -> None: ...


@overload
def redact_port(message: str, port: str) -> str: ...


@overload
def redact_port(message: str | None, port: str) -> str | None: ...


def redact_port(message: str | None, port: str) -> str | None:
    """Replace the serial port path or network host in an error message."""

    if not message or not (cleaned := port.strip()):
        return message
    return _port_pattern(cleaned).sub(REDACTED, message)


@overload
def redact_error(message: None, port: str) -> None: ...


@overload
def redact_error(message: str, port: str) -> str: ...


@overload
def redact_error(message: str | None, port: str) -> str | None: ...


def redact_error(message: str | None, port: str) -> str | None:
    """Redact the connection target and R-codes from an error string."""

    redacted = redact_port(message, port)
    return _SETUP_CODE.sub(REDACTED, redacted) if redacted else redacted


def _redact_room_text_fields(data: dict[str, Any], port: str) -> dict[str, Any]:
    for key in _ROOM_TEXT_FIELDS:
        if isinstance(value := data.get(key), str):
            data[key] = redact_port(value, port)
    return data


def _redact_transport_diagnostics(transport: Mapping[str, Any], port: str) -> dict[str, Any]:
    redacted = dict(async_redact_data(dict(transport), TO_REDACT))
    return {
        key: redact_port(value, port) if isinstance(value, str) else value
        for key, value in redacted.items()
    }


def _serialize_entry(entry: MeltemIntegrationConfigEntry, port: str) -> dict[str, Any]:
    return {
        "entry_id": entry.entry_id,
        "title": redact_port(entry.title, port),
        "version": entry.version,
        "minor_version": entry.minor_version,
        "state": str(entry.state),
        "data": async_redact_data(dict(entry.data), TO_REDACT),
        "options": async_redact_data(dict(entry.options), TO_REDACT),
        "units": [
            {
                "subentry_id": subentry.subentry_id,
                "title": redact_port(subentry.title, port),
                "unique_id": redact_port(subentry.unique_id, port),
                "data": _redact_room_text_fields(
                    dict(async_redact_data(dict(subentry.data), TO_REDACT)), port
                ),
            }
            for subentry in unit_subentries(entry)
        ],
    }


def _serialize_room(room: RoomConfig, port: str) -> dict[str, Any]:
    """Convert a room config to plain diagnostics data.

    ``supported_entity_keys`` is a frozenset, which the diagnostics JSON encoder
    would otherwise render as an opaque type marker.
    """

    data = _redact_room_text_fields(asdict(room), port)
    if room.supported_entity_keys is not None:
        data["supported_entity_keys"] = sorted(room.supported_entity_keys)
    return data


def _serialize_room_state(state: RoomState, port: str) -> dict[str, Any]:
    data = asdict(state)
    if (raw := state.mode_status_raw) is not None:
        data["mode_status_raw"] = {
            "41100": raw[0],
            "41101": raw[1],
            "41102": raw[2],
            "fresh": read_health.group_fresh(state, "flow_control"),
        }
    for _group_key, health in data["group_read_health"]:
        health["last_error"] = redact_port(health["last_error"], port)
        # A monotonic clock reading means nothing outside this process.
        del health["last_success_monotonic"]
    return data


def _snapshot_coordinator(coordinator: MeltemDataUpdateCoordinator, port: str) -> dict[str, Any]:
    """Capture coordinator state before any live diagnostics probe runs."""

    rooms = list(coordinator.rooms)
    transport = _redact_transport_diagnostics(coordinator.client.transport_diagnostics(), port)
    cumulative = getattr(coordinator, "cumulative_diagnostics", None)
    cumulative_snapshot = (
        cumulative.diagnostics() if isinstance(cumulative, CumulativeDiagnostics) else None
    )
    confirmations = getattr(coordinator, "write_confirmations", None)
    write_confirmations = (
        {
            room.key: confirmations.attributes(
                room.key,
                redact_error=lambda message: redact_port(message, port),
            )
            for room in rooms
        }
        if isinstance(confirmations, WriteConfirmations)
        else None
    )
    last_job_error = coordinator.last_job_error
    return {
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
        "last_job_error": (
            redact_port(str(last_job_error), port) if last_job_error is not None else None
        ),
        "last_room_errors": {
            room_key: {
                "error": redact_port(room_error.message, port),
                "at": room_error.at.isoformat(),
            }
            for room_key, room_error in coordinator.last_room_errors.items()
        },
        "unavailable_rooms": [
            room.key for room in rooms if not coordinator.room_available(room.key)
        ],
        "rooms": [_serialize_room(room, port) for room in rooms],
        "room_states": {
            room_key: _serialize_room_state(room_state, port)
            for room_key, room_state in coordinator.safe_data.items()
        },
    }


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
) -> dict[str, Any]:
    """Return diagnostics for a config entry."""

    port = connection_secret(entry.data)
    serialized_entry = _serialize_entry(entry, port)
    runtime_data: MeltemRuntimeData | None = getattr(entry, "runtime_data", None)
    if runtime_data is None:
        return _sanitize_mapping({"entry": serialized_entry, "coordinator": None})

    coordinator = runtime_data.coordinator
    coordinator_snapshot = _snapshot_coordinator(coordinator, port)

    try:
        async with asyncio.timeout(DIAGNOSTICS_PROBE_TIMEOUT_SECONDS):
            coordinator_snapshot["gateway_units"] = await coordinator.async_discover_gateway_units()
    except Exception as err:  # noqa: BLE001 - diagnostics must degrade gracefully
        # A gateway that is down must not break the diagnostics download.
        detail = str(err)
        error_message = f"{type(err).__name__}: {detail}" if detail else type(err).__name__
        coordinator_snapshot["gateway_probe_error"] = redact_port(error_message, port)

    return _sanitize_mapping(
        {
            "entry": serialized_entry,
            "coordinator": coordinator_snapshot,
        }
    )
