"""Diagnostics support for the Meltem integration."""

from __future__ import annotations

import asyncio
import re
from collections.abc import Mapping
from dataclasses import asdict
from typing import Any, cast

from homeassistant.components.diagnostics import REDACTED, async_redact_data
from homeassistant.core import HomeAssistant

from . import read_health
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

TO_REDACT: set[str] = {CONF_PORT, CONF_HOST}
DIAGNOSTICS_PROBE_TIMEOUT_SECONDS = 10.0
# Codes are formatted as R plus six uppercase hex digits, so that form is redacted
# even inside other text; any other casing only as a separate word, which keeps
# ordinary words such as "ReadBack" intact.
_SETUP_CODE = re.compile(r"R[0-9A-F]{6}|(?<![A-Za-z0-9])[Rr][0-9A-Fa-f]{6}(?![A-Za-z0-9])")


def _redact_setup_codes(value: Any) -> Any:
    if isinstance(value, str):
        return _SETUP_CODE.sub(REDACTED, value)
    if isinstance(value, dict):
        return {
            _redact_setup_codes(key): (
                REDACTED
                if key == "app_setup_code" and item is not None
                else _redact_setup_codes(item)
            )
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [_redact_setup_codes(item) for item in value]
    if isinstance(value, tuple):
        return tuple(_redact_setup_codes(item) for item in value)
    return value


def connection_secret(data: Mapping[str, Any]) -> str:
    """Return the serial device path or network host to redact from messages."""

    try:
        connection = gateway_connection_from_data(data)
    except KeyError, ValueError:
        connection_type = data.get(CONF_CONNECTION_TYPE, CONNECTION_SERIAL)
        keys = (
            (CONF_PORT, CONF_HOST)
            if connection_type == CONNECTION_SERIAL
            else (CONF_HOST, CONF_PORT)
        )
        for key in keys:
            raw = data.get(key)
            if isinstance(raw, str) and (secret := raw.strip()):
                return secret
        return ""
    return connection.port if isinstance(connection, SerialGatewayConnection) else connection.host


def redact_port(message: str | None, port: str) -> str | None:
    """Replace the serial port path or network host in an error message."""

    if not message or not port:
        return message
    trailing_dot = (
        not port.startswith(("/", "\\")) and port.endswith(".") and bool(port.rstrip("."))
    )
    target = port.rstrip(".") if trailing_dot else port
    prefix = r"(?<![A-Za-z0-9])" if target[0].isalnum() else ""
    suffix = r"(?![A-Za-z0-9])" if target[-1].isalnum() else ""
    escaped = f"{re.escape(target)}\\.?" if trailing_dot else re.escape(target)
    return re.sub(f"{prefix}{escaped}{suffix}", REDACTED, message, flags=re.IGNORECASE)


def redact_error(message: str | None, port: str) -> str | None:
    """Redact the connection target and R-codes from an error string."""

    redacted = redact_port(message, port)
    return _SETUP_CODE.sub(REDACTED, redacted) if redacted else redacted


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
                "title": subentry.title,
                "unique_id": subentry.unique_id,
                "data": dict(subentry.data),
            }
            for subentry in unit_subentries(entry)
        ],
    }


def _serialize_room(room: RoomConfig) -> dict[str, Any]:
    """Convert a room config to plain diagnostics data.

    ``supported_entity_keys`` is a frozenset, which the diagnostics JSON encoder
    would otherwise render as an opaque type marker.
    """

    data = asdict(room)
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


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
) -> dict[str, Any]:
    """Return diagnostics for a config entry."""

    port = connection_secret(entry.data)
    serialized_entry = _serialize_entry(entry, port)
    runtime_data: MeltemRuntimeData | None = getattr(entry, "runtime_data", None)
    if runtime_data is None:
        return cast(
            dict[str, Any],
            _redact_setup_codes({"entry": serialized_entry, "coordinator": None}),
        )

    coordinator = runtime_data.coordinator
    rooms = list(coordinator.rooms)
    transport = coordinator.client.transport_diagnostics()
    cumulative = getattr(coordinator, "cumulative_diagnostics", None)
    cumulative_snapshot = (
        cumulative.diagnostics() if isinstance(cumulative, CumulativeDiagnostics) else None
    )
    confirmations = getattr(coordinator, "write_confirmations", None)
    write_confirmations = (
        {
            room.key: {
                write_key: {
                    **details,
                    "last_error": redact_port(cast(str | None, details.get("last_error")), port),
                }
                for write_key, details in confirmations.attributes(room.key).items()
                if isinstance(details, dict)
            }
            for room in rooms
        }
        if isinstance(confirmations, WriteConfirmations)
        else None
    )
    last_job_error = coordinator.last_job_error
    coordinator_snapshot: dict[str, Any] = {
        "last_update_success": coordinator.last_update_success,
        "next_poll_delay_seconds": round(coordinator.next_poll_delay, 3),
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
        "rooms": [_serialize_room(room) for room in rooms],
        "room_states": {
            room_key: _serialize_room_state(room_state, port)
            for room_key, room_state in coordinator.safe_data.items()
        },
    }

    try:
        async with asyncio.timeout(DIAGNOSTICS_PROBE_TIMEOUT_SECONDS):
            coordinator_snapshot["gateway_units"] = await coordinator.async_discover_gateway_units()
    except Exception as err:  # noqa: BLE001 - diagnostics must degrade gracefully
        # A gateway that is down must not break the diagnostics download.
        detail = str(err)
        error_message = f"{type(err).__name__}: {detail}" if detail else type(err).__name__
        coordinator_snapshot["gateway_probe_error"] = redact_port(error_message, port)

    return cast(
        dict[str, Any],
        _redact_setup_codes(
            {
                "entry": serialized_entry,
                "coordinator": coordinator_snapshot,
            }
        ),
    )
