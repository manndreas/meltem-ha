"""Provide info for Home Assistant system health."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from homeassistant.components import system_health
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback

from .coercion import opt_str
from .const import DOMAIN
from .coordinator import MeltemDataUpdateCoordinator
from .diagnostics import connection_secrets, redact_error
from .models import RoomConfig
from .units import loaded_coordinator

__all__ = [
    "async_register",
    "system_health_info",
]


@dataclass(frozen=True, slots=True)
class _LoadedEntry:
    entry: ConfigEntry[Any]
    coordinator: MeltemDataUpdateCoordinator
    secrets: tuple[str, ...]


@callback
def async_register(
    hass: HomeAssistant,
    register: system_health.SystemHealthRegistration,
) -> None:
    """Register system health callbacks."""

    register.async_register_info(system_health_info)


async def system_health_info(hass: HomeAssistant) -> dict[str, Any]:
    """Return info for the system health page.

    The page is rendered on demand, so it only reports what the running
    coordinator already knows instead of putting extra load on the gateway.
    """

    loaded = [
        _LoadedEntry(entry, coordinator, connection_secrets(entry.data))
        for entry in hass.config_entries.async_loaded_entries(DOMAIN)
        if (coordinator := loaded_coordinator(entry)) is not None
    ]
    if not loaded:
        return {"loaded_entries": 0}

    job_errors: list[str] = []
    unit_errors: list[str] = []
    unavailable: list[str] = []
    stale_groups: list[str] = []
    multi_entry = len(loaded) > 1
    for item in loaded:
        prefix = f"{_entry_label(item.entry, item.secrets)}: " if multi_entry else ""
        if (last_job_error := item.coordinator.last_job_error) is not None:
            error_text = _format_error(
                str(last_job_error),
                item.secrets,
                fallback=type(last_job_error).__name__,
            )
            job_errors.append(f"{prefix}{error_text}")
        _collect_room_issues(
            item.coordinator,
            item.secrets,
            prefix,
            unit_errors=unit_errors,
            unavailable=unavailable,
            stale_groups=stale_groups,
        )

    return {
        "loaded_entries": len(loaded),
        "configured_units": sum(len(item.coordinator.rooms) for item in loaded),
        "state_units": sum(item.coordinator.state_room_count for item in loaded),
        "last_update_success": all(item.coordinator.last_update_success for item in loaded),
        # The page is often pasted into issues; redact endpoints and R-codes.
        "last_job_error": "; ".join(job_errors) or "none",
        "last_unit_errors": "; ".join(unit_errors) or "none",
        "unavailable_units": "; ".join(unavailable) or "none",
        "stale_read_groups": "; ".join(stale_groups) or "none",
    }


def _entry_label(entry: ConfigEntry[Any], secrets: tuple[str, ...]) -> str:
    """Return a user-facing entry label with secrets and R-codes redacted."""

    title = opt_str(entry.title)
    return redact_error(title, secrets) if title is not None else entry.entry_id


def _format_error(message: str, secrets: tuple[str, ...], *, fallback: str) -> str:
    """Return a single-line redacted error summary, or ``fallback`` when blank."""

    return " ".join(redact_error(message, secrets).split()) or fallback


def _unit_label(
    coordinator: MeltemDataUpdateCoordinator, room: RoomConfig, secrets: tuple[str, ...]
) -> str:
    """Return a user-facing room label with secrets and R-codes redacted."""

    return redact_error(opt_str(coordinator.unit_display_name(room)) or room.key, secrets)


def _stale_groups_for_room(coordinator: MeltemDataUpdateCoordinator, room_key: str) -> list[str]:
    """Return stale read group names for one room."""

    return [
        group_key
        for group_key, health in coordinator.data_health_attributes(room_key).items()
        if group_key != "writes" and health.get("stale") is True
    ]


def _collect_room_issues(
    coordinator: MeltemDataUpdateCoordinator,
    secrets: tuple[str, ...],
    prefix: str,
    *,
    unit_errors: list[str],
    unavailable: list[str],
    stale_groups: list[str],
) -> None:
    """Collect per-unit errors, unavailable rooms, and stale read groups for one entry.

    The system information dialog only renders plain values, not nested dicts.
    """

    room_errors = coordinator.last_room_errors
    entry_unavailable: list[str] = []
    for room in coordinator.rooms:
        error = room_errors.get(room.key)
        is_unavailable = not coordinator.room_available(room.key)
        stale = _stale_groups_for_room(coordinator, room.key)
        if error is None and not is_unavailable and not stale:
            continue
        label = _unit_label(coordinator, room, secrets)
        if error is not None:
            message = _format_error(error.message, secrets, fallback="unknown error")
            unit_errors.append(
                f"{prefix}{label}: {message} ({error.at.isoformat(timespec='seconds')})"
            )
        if is_unavailable:
            entry_unavailable.append(label)
        if stale:
            stale_groups.append(f"{prefix}{label}: {', '.join(stale)}")
    if entry_unavailable:
        unavailable.append(f"{prefix}{', '.join(entry_unavailable)}")
