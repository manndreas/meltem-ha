"""In-memory WebSocket widget payload builders for Meltem Modbus frontend cards.

All builders read strictly from coordinator memory and Home Assistant registries;
they never issue Modbus requests or enable optional on-demand polling.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util

from ..const import (
    DOMAIN,
    GATEWAY_SILENT_AFTER_SECONDS,
    profile_label,
    profile_max_airflow,
)
from ..i18n import normalize_language, t
from ..identifiers import gateway_entity_unique_id, room_entity_unique_id
from ..models import (
    EMPTY_ROOM_STATE,
    MeltemIntegrationConfigEntry,
    MeltemRuntimeData,
    RoomConfig,
)
from .schemas import (
    AlertItemPayload,
    HouseOverviewPayload,
    HouseUnitSummaryPayload,
    RoomOverviewPayload,
    WriteStatusKind,
)

if TYPE_CHECKING:
    from ..coordinator import MeltemDataUpdateCoordinator


def room_view_path(room_key: str) -> str:
    """Return the Lovelace subview path slug for one configured room key."""

    slug = "".join(ch if ch.isalnum() else "-" for ch in room_key.lower()).strip("-")
    return f"room-{slug or 'unit'}"


def resolve_loaded_coordinator(hass: HomeAssistant) -> MeltemDataUpdateCoordinator | None:
    """Return the loaded Meltem coordinator, if any."""

    for entry in hass.config_entries.async_entries(DOMAIN):
        if entry.state is not ConfigEntryState.LOADED:
            continue
        typed_entry: MeltemIntegrationConfigEntry = entry
        runtime_data: object = getattr(typed_entry, "runtime_data", None)
        if isinstance(runtime_data, MeltemRuntimeData):
            return runtime_data.coordinator
    return None


def resolve_entity_id(hass: HomeAssistant, unique_id: str) -> str | None:
    """Resolve an enabled entity ID by unique ID across Meltem platforms."""

    registry = er.async_get(hass)
    for entry in registry.entities.values():
        if entry.platform == DOMAIN and entry.unique_id == unique_id and entry.disabled_by is None:
            return entry.entity_id
    return None


def resolve_unit_entity_ids(
    hass: HomeAssistant,
    entry_id: str,
    room_key: str,
) -> dict[str, str]:
    """Return enabled ``{entity_key: entity_id}`` mappings for one room."""

    prefix = room_entity_unique_id(entry_id, room_key, "")
    registry = er.async_get(hass)
    resolved: dict[str, str] = {}
    for entry in er.async_entries_for_config_entry(registry, entry_id):
        if entry.disabled_by is not None or not entry.unique_id.startswith(prefix):
            continue
        object_key = entry.unique_id.removeprefix(prefix)
        resolved[object_key] = entry.entity_id
    return resolved


def resolve_gateway_entity_ids(hass: HomeAssistant, entry_id: str) -> dict[str, str]:
    """Return enabled ``{entity_key: entity_id}`` mappings for the gateway device."""

    prefix = gateway_entity_unique_id(entry_id, "")
    registry = er.async_get(hass)
    dev_reg = dr.async_get(hass)
    gateway_dev = dev_reg.async_get_device_by_identifier((DOMAIN, entry_id), entry_id)
    gateway_device_id = gateway_dev.id if gateway_dev is not None else None
    resolved: dict[str, str] = {}
    for entry in er.async_entries_for_config_entry(registry, entry_id):
        if entry.disabled_by is not None or not entry.unique_id.startswith(prefix):
            continue
        if gateway_device_id is not None and entry.device_id != gateway_device_id:
            continue
        object_key = entry.unique_id.removeprefix(prefix)
        resolved[object_key] = entry.entity_id
    return resolved


def resolve_room(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    *,
    unit: str | None = None,
    entity_id: str | None = None,
) -> RoomConfig | None:
    """Resolve a target room by explicit key/name, device ID, entity ID, or single-unit default."""

    if entity_id:
        ent = er.async_get(hass).async_get(entity_id)
        if ent is not None and ent.device_id is not None:
            dev = dr.async_get(hass).async_get(ent.device_id)
            if dev is not None:
                for id_domain, key in dev.identifiers:
                    if id_domain == DOMAIN and (room := coordinator.room_config(key)) is not None:
                        return room

    if unit:
        cleaned = unit.strip()
        if (direct := coordinator.room_config(cleaned)) is not None:
            return direct
        lowered = cleaned.lower()
        dev_reg = dr.async_get(hass)
        for room in coordinator.rooms:
            if room.key.lower() == lowered or room.name.lower() == lowered:
                return room
            if coordinator.unit_display_name(room).lower() == lowered:
                return room
            dev = dev_reg.async_get_device_by_identifier((DOMAIN, room.key), coordinator.entry_id)
            if dev is not None and dev.id == cleaned:
                return room
        return None

    if len(coordinator.rooms) == 1:
        return coordinator.rooms[0]
    return None


def _unit_device_id(hass: HomeAssistant, entry_id: str, room_key: str) -> str | None:
    dev = dr.async_get(hass).async_get_device_by_identifier((DOMAIN, room_key), entry_id)
    return dev.id if dev is not None else None


def _gateway_connected(coordinator: MeltemDataUpdateCoordinator) -> bool | None:
    age = coordinator.client.transport_diagnostics().get("seconds_since_any_answer")
    if not isinstance(age, (int, float)):
        return None
    return age <= GATEWAY_SILENT_AFTER_SECONDS


def _unit_alerts(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    lang: str,
) -> list[AlertItemPayload]:
    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    display_name = coordinator.unit_display_name(room)
    nav_path = room_view_path(room.key)
    entities = resolve_unit_entity_ids(hass, coordinator.entry_id, room.key)
    alerts: list[AlertItemPayload] = []

    if coordinator.room_connectivity(room.key) is False:
        alerts.append(
            {
                "code": "unit_offline",
                "severity": "error",
                "title": t(lang, "alerts.unit_offline_title", unit=display_name),
                "detail": t(lang, "alerts.unit_offline_detail"),
                "unit_key": room.key,
                "entity_id": entities.get("connectivity"),
                "navigation_path": nav_path,
            }
        )
    if coordinator.read_group_available(room.key, "status") and state.error_status is True:
        alerts.append(
            {
                "code": "unit_error",
                "severity": "error",
                "title": t(lang, "alerts.unit_error_title", unit=display_name),
                "detail": t(lang, "alerts.unit_error_detail"),
                "unit_key": room.key,
                "entity_id": entities.get("error_status"),
                "navigation_path": nav_path,
            }
        )
    if (
        coordinator.read_group_available(room.key, "status")
        and state.frost_protection_active is True
    ):
        alerts.append(
            {
                "code": "unit_frost",
                "severity": "warning",
                "title": t(lang, "alerts.unit_frost_title", unit=display_name),
                "detail": t(lang, "alerts.unit_frost_detail"),
                "unit_key": room.key,
                "entity_id": entities.get("frost_protection_active"),
                "navigation_path": nav_path,
            }
        )
    if coordinator.read_group_available(room.key, "filter") and state.filter_change_due is True:
        alerts.append(
            {
                "code": "unit_filter",
                "severity": "warning",
                "title": t(lang, "alerts.unit_filter_title", unit=display_name),
                "detail": t(lang, "alerts.unit_filter_detail"),
                "unit_key": room.key,
                "entity_id": entities.get("filter_change_due"),
                "navigation_path": nav_path,
            }
        )
    return alerts


_WRITE_STATUS_MAP: dict[str, WriteStatusKind] = {
    "pending": "pending",
    "confirmed": "confirmed",
    "mismatch": "mismatch",
    "unconfirmed": "unconfirmed",
    "unverifiable": "unverifiable",
    "failed": "failed",
    "superseded": "superseded",
}


def _latest_write_status(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
) -> WriteStatusKind | None:
    attrs = coordinator.write_confirmations.attributes(room_key)
    for key in ("airflow_levels", "operation_mode", "preset_mode", "intensive"):
        entry = attrs.get(key)
        if isinstance(entry, dict):
            status = entry.get("status")
            if isinstance(status, str) and (mapped := _WRITE_STATUS_MAP.get(status)) is not None:
                return mapped
    return None


def build_house_overview_response(
    hass: HomeAssistant,
    *,
    language: str | None = None,
) -> HouseOverviewPayload:
    """Build the whole-house overview payload strictly from in-memory coordinator data."""

    lang = normalize_language(language or hass.config.language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(hass)
    if coordinator is None:
        return {
            "found": False,
            "language": lang,
            "server_now_utc": now_iso,
            "entry_id": None,
            "gateway_device_id": None,
            "gateway_connected": None,
            "configured_unit_count": 0,
            "available_unit_count": 0,
            "total_supply_air_flow": None,
            "total_extract_air_flow": None,
            "total_airflow_balance": None,
            "totals_complete": False,
            "unknown_units": [],
            "alerts": [],
            "units": [],
        }

    gw_connected = _gateway_connected(coordinator)
    gw_entities = resolve_gateway_entity_ids(hass, coordinator.entry_id)
    alerts: list[AlertItemPayload] = []
    if gw_connected is False:
        alerts.append(
            {
                "code": "gateway_offline",
                "severity": "error",
                "title": t(lang, "alerts.gateway_offline_title"),
                "detail": t(lang, "alerts.gateway_offline_detail"),
                "unit_key": None,
                "entity_id": gw_entities.get("gateway_connectivity"),
                "navigation_path": None,
            }
        )

    units: list[HouseUnitSummaryPayload] = []
    supply_total = 0
    extract_total = 0
    unknown_units: list[str] = []
    available_count = 0

    for room in coordinator.rooms:
        state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
        display_name = coordinator.unit_display_name(room)
        available = coordinator.last_update_success and coordinator.room_available(room.key)
        if available:
            available_count += 1
        flow_ok = available and coordinator.read_group_available(room.key, "flow")
        supply = state.supply_air_flow if flow_ok else None
        extract = state.extract_air_flow if flow_ok else None
        balance = supply - extract if supply is not None and extract is not None else None
        if supply is not None and extract is not None:
            supply_total += supply
            extract_total += extract
        else:
            unknown_units.append(display_name)

        status_ok = available and coordinator.read_group_available(room.key, "status")
        filter_ok = available and coordinator.read_group_available(room.key, "filter")
        units.append(
            {
                "key": room.key,
                "name": display_name,
                "profile": room.profile,
                "profile_label": profile_label(room.profile),
                "slave": room.slave,
                "device_id": _unit_device_id(hass, coordinator.entry_id, room.key),
                "max_airflow": profile_max_airflow(room.profile),
                "available": available,
                "supply_air_flow": supply,
                "extract_air_flow": extract,
                "airflow_balance": balance,
                "operation_mode": state.operation_mode,
                "preset_mode": coordinator.optimistic_preset_mode(room.key) or state.preset_mode,
                "intensive_active": (
                    opt
                    if (opt := coordinator.optimistic_intensive(room.key)) is not None
                    else state.intensive_active
                ),
                "frost_protection_active": state.frost_protection_active if status_ok else None,
                "error_status": state.error_status if status_ok else None,
                "filter_change_due": state.filter_change_due if filter_ok else None,
                "days_until_filter_change": state.days_until_filter_change if filter_ok else None,
                "navigation_path": room_view_path(room.key),
            }
        )
        alerts.extend(_unit_alerts(hass, coordinator, room, lang))

    totals_complete = bool(units) and not unknown_units
    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "gateway_device_id": coordinator.gateway_device_id,
        "gateway_connected": gw_connected,
        "configured_unit_count": len(units),
        "available_unit_count": available_count,
        "total_supply_air_flow": supply_total if totals_complete else None,
        "total_extract_air_flow": extract_total if totals_complete else None,
        "total_airflow_balance": supply_total - extract_total if totals_complete else None,
        "totals_complete": totals_complete,
        "unknown_units": unknown_units,
        "alerts": alerts,
        "units": units,
    }


def build_room_overview_response(
    hass: HomeAssistant,
    *,
    unit: str | None = None,
    entity_id: str | None = None,
    language: str | None = None,
) -> RoomOverviewPayload:
    """Build the single-room overview payload strictly from in-memory coordinator data."""

    lang = normalize_language(language or hass.config.language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(hass)
    room = (
        None
        if coordinator is None
        else resolve_room(hass, coordinator, unit=unit, entity_id=entity_id)
    )
    if coordinator is None or room is None:
        return {
            "found": False,
            "language": lang,
            "server_now_utc": now_iso,
            "entry_id": coordinator.entry_id if coordinator is not None else None,
            "unit_key": None,
            "name": "",
            "profile": "",
            "profile_label": "",
            "max_airflow": 100,
            "available": False,
            "supply_level": None,
            "extract_level": None,
            "supply_measured": None,
            "extract_measured": None,
            "level_source": None,
            "airflow_linked": False,
            "operation_mode": None,
            "preset_mode": None,
            "intensive_active": None,
            "write_status": None,
            "alerts": [],
        }

    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    available = coordinator.last_update_success and coordinator.room_available(room.key)
    supply_level, extract_level = coordinator.effective_levels(room.key)
    flow_ok = available and coordinator.read_group_available(room.key, "flow")
    intensive_opt = coordinator.optimistic_intensive(room.key)

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "unit_key": room.key,
        "name": coordinator.unit_display_name(room),
        "profile": room.profile,
        "profile_label": profile_label(room.profile),
        "max_airflow": profile_max_airflow(room.profile),
        "available": available,
        "supply_level": supply_level,
        "extract_level": extract_level,
        "supply_measured": state.supply_air_flow if flow_ok else None,
        "extract_measured": state.extract_air_flow if flow_ok else None,
        "level_source": coordinator.level_source(room.key),
        "airflow_linked": coordinator.airflow_linked(room.key),
        "operation_mode": state.operation_mode,
        "preset_mode": coordinator.optimistic_preset_mode(room.key) or state.preset_mode,
        "intensive_active": (
            intensive_opt if intensive_opt is not None else state.intensive_active
        ),
        "write_status": _latest_write_status(coordinator, room.key),
        "alerts": _unit_alerts(hass, coordinator, room, lang),
    }


def opt_str(value: Any) -> str | None:
    """Normalize an optional string WebSocket parameter."""

    if not isinstance(value, str):
        return None
    stripped = value.strip()
    return stripped or None
