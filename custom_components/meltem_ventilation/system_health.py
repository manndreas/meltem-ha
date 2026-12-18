"""Provide info for Home Assistant system health."""

from __future__ import annotations

from typing import Any

from homeassistant.components import system_health
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback

from .const import DOMAIN
from .coordinator import MeltemDataUpdateCoordinator
from .diagnostics import connection_secret, redact_error
from .models import MeltemRuntimeData, RoomConfig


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

    loaded: list[tuple[ConfigEntry[Any], MeltemDataUpdateCoordinator, str]] = []
    for entry in hass.config_entries.async_loaded_entries(DOMAIN):
        runtime_data: MeltemRuntimeData | None = getattr(entry, "runtime_data", None)
        if runtime_data is not None:
            loaded.append((entry, runtime_data.coordinator, connection_secret(entry.data)))
    if not loaded:
        return {"loaded_entries": 0}

    if len(loaded) == 1:
        _entry, coordinator, port = loaded[0]
        last_job_error = coordinator.last_job_error
        return {
            "loaded_entries": 1,
            "configured_units": len(coordinator.rooms),
            "state_units": coordinator.state_room_count,
            "last_update_success": coordinator.last_update_success,
            # The page is often pasted into issues, and by-id paths carry serial numbers.
            "last_job_error": (
                redact_error(str(last_job_error), port) if last_job_error is not None else "none"
            ),
            "last_unit_errors": _last_unit_errors(coordinator, port) or "none",
            "unavailable_units": _unavailable_units(coordinator, port) or "none",
            "stale_read_groups": _stale_read_groups(coordinator, port) or "none",
        }

    job_errors: list[str] = []
    unit_errors: list[str] = []
    unavailable: list[str] = []
    stale_groups: list[str] = []
    for entry, coordinator, port in loaded:
        label = redact_error(entry.title, port) or entry.entry_id
        if coordinator.last_job_error is not None:
            job_errors.append(f"{label}: {redact_error(str(coordinator.last_job_error), port)}")
        if errors := _last_unit_errors(coordinator, port):
            unit_errors.append(f"{label}: {errors}")
        if unavailable_rooms := _unavailable_units(coordinator, port):
            unavailable.append(f"{label}: {unavailable_rooms}")
        if stale := _stale_read_groups(coordinator, port):
            stale_groups.append(f"{label}: {stale}")

    return {
        "loaded_entries": len(loaded),
        "configured_units": sum(len(coordinator.rooms) for _, coordinator, _ in loaded),
        "state_units": sum(coordinator.state_room_count for _, coordinator, _ in loaded),
        "last_update_success": all(coordinator.last_update_success for _, coordinator, _ in loaded),
        # The page is often pasted into issues, and by-id paths carry serial numbers.
        "last_job_error": "; ".join(job_errors) or "none",
        "last_unit_errors": "; ".join(unit_errors) or "none",
        "unavailable_units": "; ".join(unavailable) or "none",
        "stale_read_groups": "; ".join(stale_groups) or "none",
    }


def _unit_label(coordinator: MeltemDataUpdateCoordinator, room: RoomConfig, port: str) -> str:
    """Return a user-facing room label with secrets and R-codes redacted."""

    return redact_error(coordinator.unit_display_name(room), port) or room.key


def _unavailable_units(coordinator: MeltemDataUpdateCoordinator, port: str) -> str:
    return ", ".join(
        _unit_label(coordinator, room, port)
        for room in coordinator.rooms
        if not coordinator.room_available(room.key)
    )


def _last_unit_errors(coordinator: MeltemDataUpdateCoordinator, port: str) -> str:
    """Summarize the most recent failed read of each unit with its time."""

    errors = coordinator.last_room_errors
    return "; ".join(
        f"{_unit_label(coordinator, room, port)}: {redact_error(error.message, port)}"
        f" ({error.at.isoformat(timespec='seconds')})"
        for room in coordinator.rooms
        if (error := errors.get(room.key)) is not None
    )


def _stale_read_groups(coordinator: MeltemDataUpdateCoordinator, port: str) -> str:
    """Summarize stale read groups per unit.

    The system information dialog only renders plain values, not nested dicts.
    """

    units = []
    for room in coordinator.rooms:
        stale = [
            group_key
            for group_key, health in coordinator.data_health_attributes(room.key).items()
            if group_key != "writes" and health.get("stale") is True
        ]
        if stale:
            units.append(f"{_unit_label(coordinator, room, port)}: {', '.join(stale)}")
    return "; ".join(units)
