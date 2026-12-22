"""In-memory WebSocket widget payload builders for Meltem Modbus frontend cards.

All builders read strictly from coordinator memory and Home Assistant registries;
they never issue Modbus requests or enable optional on-demand polling.
"""

from __future__ import annotations

import math
from typing import TYPE_CHECKING, Any

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util

from ..const import (
    CO2_PROFILES,
    CONTROL_SETTING_LIMITS,
    DOMAIN,
    EXTERNAL_INPUT_LIMITS,
    EXTERNAL_INPUT_REGISTERS,
    GATEWAY_SILENT_AFTER_SECONDS,
    HUMIDITY_PROFILES,
    LEVEL_SOURCE_PENDING,
    OPERATION_MODE_AUTOMATIC,
    OPERATION_MODE_CO2_CONTROL,
    OPERATION_MODE_HUMIDITY_CONTROL,
    PRESET_MODE_INACTIVE,
    PRESET_MODE_OPTIONS,
    VOC_PROFILES,
    profile_label,
    profile_max_airflow,
)
from ..environment import (
    dehumidification_possible,
    heat_loss_power,
    heat_recovery_efficiency,
    heat_recovery_efficiency_status,
    heat_recovery_power,
)
from ..i18n import normalize_language, t
from ..identifiers import gateway_entity_unique_id, room_entity_unique_id
from ..models import (
    EMPTY_ROOM_STATE,
    MeltemIntegrationConfigEntry,
    MeltemRuntimeData,
    RoomConfig,
    RoomState,
)
from ..write_confirmation import (
    CONTROL_SETTING_WRITE_PREFIX,
    EXTERNAL_INPUT_WRITE_PREFIX,
)
from .schemas import (
    ActiveCrossVentilationPayload,
    AlertItemPayload,
    ClimateChartScope,
    ClimateHistoryMetaPayload,
    ClimateHistoryUnitOptionPayload,
    CrossVentilationPayload,
    CrossVentilationUnitPayload,
    HouseOverviewPayload,
    HouseUnitSummaryPayload,
    RoomOverviewPayload,
    SettingFieldPayload,
    UnitSettingsPayload,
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


def _state_float(hass: HomeAssistant, entity_id: str | None) -> float | None:
    if not entity_id:
        return None
    state = hass.states.get(entity_id)
    if state is None:
        return None
    try:
        parsed = float(state.state)
    except TypeError, ValueError:
        return None
    return parsed if math.isfinite(parsed) else None


def _unit_alerts(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    lang: str,
    entities: dict[str, str] | None = None,
) -> list[AlertItemPayload]:
    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    display_name = coordinator.unit_display_name(room)
    nav_path = room_view_path(room.key)
    resolved_entities = (
        entities
        if entities is not None
        else resolve_unit_entity_ids(hass, coordinator.entry_id, room.key)
    )
    alerts: list[AlertItemPayload] = []

    offline = coordinator.room_connectivity(room.key) is False
    if offline:
        alerts.append(
            {
                "code": "unit_offline",
                "severity": "error",
                "title": t(lang, "alerts.unit_offline_title", unit=display_name),
                "detail": t(lang, "alerts.unit_offline_detail"),
                "unit_key": room.key,
                "entity_id": resolved_entities.get("connectivity"),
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
                "entity_id": resolved_entities.get("error_status"),
                "navigation_path": nav_path,
            }
        )
    if "device_fault" in resolved_entities and state.device_fault is True:
        alerts.append(
            {
                "code": "unit_device_fault",
                "severity": "error",
                "title": t(lang, "alerts.unit_device_fault_title", unit=display_name),
                "detail": t(lang, "alerts.unit_device_fault_detail"),
                "unit_key": room.key,
                "entity_id": resolved_entities.get("device_fault"),
                "navigation_path": nav_path,
            }
        )
    if "value_error_status" in resolved_entities and state.value_error_status is True:
        alerts.append(
            {
                "code": "unit_value_error",
                "severity": "warning",
                "title": t(lang, "alerts.unit_value_error_title", unit=display_name),
                "detail": t(lang, "alerts.unit_value_error_detail"),
                "unit_key": room.key,
                "entity_id": resolved_entities.get("value_error_status"),
                "navigation_path": nav_path,
            }
        )
    if not offline and coordinator.data_health_stale(room.key) is True:
        alerts.append(
            {
                "code": "unit_data_health",
                "severity": "warning",
                "title": t(lang, "alerts.unit_data_health_title", unit=display_name),
                "detail": t(lang, "alerts.unit_data_health_detail"),
                "unit_key": room.key,
                "entity_id": resolved_entities.get("data_health"),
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
                "entity_id": resolved_entities.get("frost_protection_active"),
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
                "entity_id": resolved_entities.get("filter_change_due"),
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
_WRITE_STATUS_PRIORITY: dict[WriteStatusKind, int] = {
    "pending": 0,
    "failed": 1,
    "mismatch": 2,
    "unconfirmed": 3,
    "unverifiable": 4,
    "confirmed": 5,
    "superseded": 6,
}


def _latest_write_status(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
) -> tuple[WriteStatusKind | None, str | None]:
    attrs = coordinator.write_confirmations.attributes(room_key)
    best_status: WriteStatusKind | None = None
    best_detail: str | None = None
    best_rank = 99
    for key in ("airflow_levels", "operation_mode", "preset_mode", "intensive"):
        entry = attrs.get(key)
        if not isinstance(entry, dict):
            continue
        raw_status = entry.get("status")
        if not isinstance(raw_status, str):
            continue
        mapped = _WRITE_STATUS_MAP.get(raw_status)
        if mapped is None:
            continue
        rank = _WRITE_STATUS_PRIORITY[mapped]
        if rank < best_rank:
            best_rank = rank
            best_status = mapped
            raw_error = entry.get("last_error")
            best_detail = raw_error if isinstance(raw_error, str) and raw_error else None
    return best_status, best_detail


def _empty_cross_ventilation() -> ActiveCrossVentilationPayload:
    return {
        "active": False,
        "supply_units": [],
        "extract_units": [],
        "supply_flow": 0,
        "extract_flow": 0,
    }


def _unit_live_flows(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    available: bool,
) -> tuple[int | None, int | None]:
    """Return pending target flows or fresh measured flows for one room."""

    if not available:
        return None, None
    state = coordinator.safe_data.get(room_key, EMPTY_ROOM_STATE)
    if coordinator.level_source(room_key) == LEVEL_SOURCE_PENDING:
        return coordinator.effective_levels(room_key)
    if coordinator.read_group_available(room_key, "flow"):
        return state.supply_air_flow, state.extract_air_flow
    return None, None


def _detect_active_cross_ventilation(
    coordinator: MeltemDataUpdateCoordinator,
) -> ActiveCrossVentilationPayload:
    supply_units: list[str] = []
    extract_units: list[str] = []
    supply_flow = 0
    extract_flow = 0
    for room in coordinator.rooms:
        available = coordinator.last_update_success and coordinator.room_available(room.key)
        supply, extract = _unit_live_flows(coordinator, room.key, available)
        if supply is None or extract is None:
            continue
        name = coordinator.unit_display_name(room)
        if supply > 0 and extract == 0:
            supply_units.append(name)
            supply_flow += supply
        elif extract > 0 and supply == 0:
            extract_units.append(name)
            extract_flow += extract
    active = bool(supply_units) and bool(extract_units)
    return {
        "active": active,
        "supply_units": supply_units if active else [],
        "extract_units": extract_units if active else [],
        "supply_flow": supply_flow if active else 0,
        "extract_flow": extract_flow if active else 0,
    }


def _optional_room_thermal_power(
    hass: HomeAssistant,
    entities: dict[str, str],
    entity_key: str,
    *,
    temp_ok: bool,
    flow_ok: bool,
    state: RoomState,
    is_loss: bool,
) -> float | None:
    """Return optional per-room thermal power only when that entity is enabled."""

    entity_id = entities.get(entity_key)
    if entity_id is None:
        return None
    if (from_state := _state_float(hass, entity_id)) is not None:
        return round(from_state, 1)
    if not (temp_ok and flow_ok):
        return None
    fn = heat_loss_power if is_loss else heat_recovery_power
    computed = fn(
        state.outdoor_air_temperature,
        state.extract_air_temperature,
        state.supply_air_temperature,
        state.supply_air_flow,
        state.extract_air_flow,
    )
    return round(computed, 1) if computed is not None else None


def _room_has_entity(room: RoomConfig, entity_key: str) -> bool:
    """Defer entity.py import to avoid coordinator <-> frontend import cycles."""

    from ..entity import room_has_entity

    return room_has_entity(room, entity_key)


def _optional_house_thermal_power(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    gw_entities: dict[str, str],
    entity_key: str,
    *,
    is_loss: bool,
) -> float | None:
    """Return optional house thermal power only when the gateway entity is enabled."""

    entity_id = gw_entities.get(entity_key)
    if entity_id is None:
        return None
    if (from_state := _state_float(hass, entity_id)) is not None:
        return round(from_state, 1)
    if not coordinator.last_update_success:
        return None
    room_key_needed = "heat_loss_power" if is_loss else "heat_recovery_power"
    fn = heat_loss_power if is_loss else heat_recovery_power
    total = 0.0
    count = 0
    for room in coordinator.rooms:
        if not _room_has_entity(room, room_key_needed):
            continue
        if (
            not coordinator.room_available(room.key)
            or not coordinator.read_group_available(room.key, "temperature")
            or not coordinator.read_group_available(room.key, "flow")
        ):
            return None
        state = coordinator.safe_data.get(room.key)
        value = (
            None
            if state is None
            else fn(
                state.outdoor_air_temperature,
                state.extract_air_temperature,
                state.supply_air_temperature,
                state.supply_air_flow,
                state.extract_air_flow,
            )
        )
        if value is None:
            return None
        total += value
        count += 1
    return round(total, 1) if count > 0 else None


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
            "max_common_airflow": 100,
            "total_supply_air_flow": None,
            "total_extract_air_flow": None,
            "total_airflow_balance": None,
            "totals_complete": False,
            "unknown_units": [],
            "heat_recovery_power_w": None,
            "heat_recovery_energy_kwh": None,
            "heat_loss_power_w": None,
            "heat_loss_energy_kwh": None,
            "active_cross_ventilation": _empty_cross_ventilation(),
            "gateway_entities": {},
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
    max_common = min((unit["max_airflow"] for unit in units), default=100)
    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "gateway_device_id": coordinator.gateway_device_id,
        "gateway_connected": gw_connected,
        "configured_unit_count": len(units),
        "available_unit_count": available_count,
        "max_common_airflow": max_common,
        "total_supply_air_flow": supply_total if totals_complete else None,
        "total_extract_air_flow": extract_total if totals_complete else None,
        "total_airflow_balance": supply_total - extract_total if totals_complete else None,
        "totals_complete": totals_complete,
        "unknown_units": unknown_units,
        "heat_recovery_power_w": _optional_house_thermal_power(
            hass, coordinator, gw_entities, "gateway_heat_recovery_power", is_loss=False
        ),
        "heat_recovery_energy_kwh": _state_float(
            hass, gw_entities.get("gateway_heat_recovery_energy")
        ),
        "heat_loss_power_w": _optional_house_thermal_power(
            hass, coordinator, gw_entities, "gateway_heat_loss_power", is_loss=True
        ),
        "heat_loss_energy_kwh": _state_float(hass, gw_entities.get("gateway_heat_loss_energy")),
        "active_cross_ventilation": _detect_active_cross_ventilation(coordinator),
        "gateway_entities": gw_entities,
        "alerts": alerts,
        "units": units,
    }


def _sensor_control_options(room: RoomConfig) -> list[str]:
    if not _room_has_entity(room, "operation_mode"):
        return []
    options: list[str] = []
    if room.profile in HUMIDITY_PROFILES:
        options.append(OPERATION_MODE_HUMIDITY_CONTROL)
    if room.profile in CO2_PROFILES:
        options.extend((OPERATION_MODE_CO2_CONTROL, OPERATION_MODE_AUTOMATIC))
    return options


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
            "device_id": None,
            "slave": None,
            "name": "",
            "profile": "",
            "profile_label": "",
            "max_airflow": 100,
            "navigation_path": "",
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
            "frost_protection_active": None,
            "data_health_stale": None,
            "write_status": None,
            "write_status_detail": None,
            "sensor_control_options": [],
            "preset_options": [],
            "supports_intensive": False,
            "supports_humidity": False,
            "supports_co2": False,
            "supports_voc": False,
            "supports_hrv": False,
            "extract_air_temperature": None,
            "supply_air_temperature": None,
            "outdoor_air_temperature": None,
            "exhaust_temperature": None,
            "humidity_extract_air": None,
            "humidity_supply_air": None,
            "absolute_humidity_extract_air": None,
            "absolute_humidity_supply_air": None,
            "dehumidification_possible": None,
            "co2_extract_air": None,
            "voc_supply_air": None,
            "voc_extract_air": None,
            "heat_recovery_efficiency": None,
            "heat_recovery_status": None,
            "heat_recovery_power_w": None,
            "heat_recovery_energy_kwh": None,
            "heat_loss_power_w": None,
            "heat_loss_energy_kwh": None,
            "days_until_filter_change": None,
            "filter_change_due": None,
            "entities": {},
            "alerts": [],
        }

    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    entities = resolve_unit_entity_ids(hass, coordinator.entry_id, room.key)
    available = coordinator.last_update_success and coordinator.room_available(room.key)
    supply_level, extract_level = coordinator.effective_levels(room.key)
    flow_ok = available and coordinator.read_group_available(room.key, "flow")
    status_ok = available and coordinator.read_group_available(room.key, "status")
    temp_ok = available and coordinator.read_group_available(room.key, "temperature")
    aq_ok = available and coordinator.read_group_available(room.key, "air_quality")
    filter_ok = available and coordinator.read_group_available(room.key, "filter")
    intensive_opt = coordinator.optimistic_intensive(room.key)
    write_status, write_status_detail = _latest_write_status(coordinator, room.key)

    supports_humidity = room.profile in HUMIDITY_PROFILES
    supports_co2 = room.profile in CO2_PROFILES
    supports_voc = room.profile in VOC_PROFILES
    supports_hrv = _room_has_entity(room, "heat_recovery_efficiency")

    hrv_eff: float | None = None
    hrv_status: str | None = None
    if supports_hrv:
        if temp_ok and flow_ok:
            raw_eff = heat_recovery_efficiency(
                state.outdoor_air_temperature,
                state.extract_air_temperature,
                state.supply_air_temperature,
                state.supply_air_flow,
                state.extract_air_flow,
            )
            hrv_eff = round(raw_eff, 1) if raw_eff is not None else None
            hrv_status = heat_recovery_efficiency_status(
                state.outdoor_air_temperature,
                state.extract_air_temperature,
                state.supply_air_temperature,
                state.supply_air_flow,
                state.extract_air_flow,
            )
        elif available:
            hrv_status = "missing_readings"

    dehum: bool | None = None
    abs_hum_extract: float | None = None
    abs_hum_supply: float | None = None
    if supports_humidity and temp_ok and aq_ok:
        abs_hum_extract = (
            round(state.absolute_humidity_extract_air, 1)
            if state.absolute_humidity_extract_air is not None
            else None
        )
        abs_hum_supply = (
            round(state.absolute_humidity_supply_air, 1)
            if state.absolute_humidity_supply_air is not None
            else None
        )
        dehum = dehumidification_possible(
            state.absolute_humidity_extract_air,
            state.absolute_humidity_supply_air,
        )

    preset_options = (
        [opt for opt in PRESET_MODE_OPTIONS if opt != PRESET_MODE_INACTIVE]
        if _room_has_entity(room, "preset_mode")
        else []
    )

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "unit_key": room.key,
        "device_id": _unit_device_id(hass, coordinator.entry_id, room.key),
        "slave": room.slave,
        "name": coordinator.unit_display_name(room),
        "profile": room.profile,
        "profile_label": profile_label(room.profile),
        "max_airflow": profile_max_airflow(room.profile),
        "navigation_path": room_view_path(room.key),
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
        "frost_protection_active": state.frost_protection_active if status_ok else None,
        "data_health_stale": coordinator.data_health_stale(room.key),
        "write_status": write_status,
        "write_status_detail": write_status_detail,
        "sensor_control_options": _sensor_control_options(room),
        "preset_options": preset_options,
        "supports_intensive": _room_has_entity(room, "intensive"),
        "supports_humidity": supports_humidity,
        "supports_co2": supports_co2,
        "supports_voc": supports_voc,
        "supports_hrv": supports_hrv,
        "extract_air_temperature": (
            round(state.extract_air_temperature, 1)
            if temp_ok and state.extract_air_temperature is not None
            else None
        ),
        "supply_air_temperature": (
            round(state.supply_air_temperature, 1)
            if temp_ok and state.supply_air_temperature is not None
            else None
        ),
        "outdoor_air_temperature": (
            round(state.outdoor_air_temperature, 1)
            if temp_ok and state.outdoor_air_temperature is not None
            else None
        ),
        "exhaust_temperature": (
            round(state.exhaust_temperature, 1)
            if temp_ok and state.exhaust_temperature is not None
            else None
        ),
        "humidity_extract_air": (
            state.humidity_extract_air if aq_ok and supports_humidity else None
        ),
        "humidity_supply_air": (state.humidity_supply_air if aq_ok and supports_humidity else None),
        "absolute_humidity_extract_air": abs_hum_extract,
        "absolute_humidity_supply_air": abs_hum_supply,
        "dehumidification_possible": dehum,
        "co2_extract_air": state.co2_extract_air if aq_ok and supports_co2 else None,
        "voc_supply_air": state.voc_supply_air if aq_ok and supports_voc else None,
        "voc_extract_air": (
            state.voc_extract_air
            if aq_ok and supports_voc and "voc_extract_air" in entities
            else None
        ),
        "heat_recovery_efficiency": hrv_eff,
        "heat_recovery_status": hrv_status,
        "heat_recovery_power_w": _optional_room_thermal_power(
            hass,
            entities,
            "heat_recovery_power",
            temp_ok=temp_ok,
            flow_ok=flow_ok,
            state=state,
            is_loss=False,
        ),
        "heat_recovery_energy_kwh": _state_float(hass, entities.get("heat_recovery_energy")),
        "heat_loss_power_w": _optional_room_thermal_power(
            hass,
            entities,
            "heat_loss_power",
            temp_ok=temp_ok,
            flow_ok=flow_ok,
            state=state,
            is_loss=True,
        ),
        "heat_loss_energy_kwh": _state_float(hass, entities.get("heat_loss_energy")),
        "days_until_filter_change": state.days_until_filter_change if filter_ok else None,
        "filter_change_due": state.filter_change_due if filter_ok else None,
        "entities": entities,
        "alerts": _unit_alerts(hass, coordinator, room, lang, entities=entities),
    }


def build_cross_ventilation_response(
    hass: HomeAssistant,
    *,
    language: str | None = None,
) -> CrossVentilationPayload:
    """Build the cross-ventilation studio payload strictly from in-memory data."""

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
            "max_common_airflow": 100,
            "active_cross_ventilation": _empty_cross_ventilation(),
            "units": [],
        }

    units: list[CrossVentilationUnitPayload] = []
    for room in coordinator.rooms:
        state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
        available = coordinator.last_update_success and coordinator.room_available(room.key)
        supply, extract = _unit_live_flows(coordinator, room.key, available)
        status_ok = available and coordinator.read_group_available(room.key, "status")
        temp_ok = available and coordinator.read_group_available(room.key, "temperature")
        aq_ok = available and coordinator.read_group_available(room.key, "air_quality")
        supports_humidity = room.profile in HUMIDITY_PROFILES
        supports_co2 = room.profile in CO2_PROFILES
        units.append(
            {
                "key": room.key,
                "name": coordinator.unit_display_name(room),
                "profile": room.profile,
                "profile_label": profile_label(room.profile),
                "slave": room.slave,
                "device_id": _unit_device_id(hass, coordinator.entry_id, room.key),
                "max_airflow": profile_max_airflow(room.profile),
                "available": available,
                "frost_protection_active": state.frost_protection_active if status_ok else None,
                "supply_air_flow": supply,
                "extract_air_flow": extract,
                "extract_air_temperature": (
                    round(state.extract_air_temperature, 1)
                    if temp_ok and supports_humidity and state.extract_air_temperature is not None
                    else None
                ),
                "humidity_extract_air": (
                    state.humidity_extract_air if aq_ok and supports_humidity else None
                ),
                "co2_extract_air": state.co2_extract_air if aq_ok and supports_co2 else None,
                "navigation_path": room_view_path(room.key),
            }
        )

    max_common = min((unit["max_airflow"] for unit in units), default=100)
    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "gateway_device_id": coordinator.gateway_device_id,
        "gateway_connected": _gateway_connected(coordinator),
        "max_common_airflow": max_common,
        "active_cross_ventilation": _detect_active_cross_ventilation(coordinator),
        "units": units,
    }


_ROOM_CHART_ENTITY_KEYS: tuple[str, ...] = (
    "supply_air_flow",
    "extract_air_flow",
    "airflow_balance",
    "extract_air_temperature",
    "supply_air_temperature",
    "outdoor_air_temperature",
    "exhaust_temperature",
    "co2_extract_air",
    "humidity_extract_air",
    "humidity_supply_air",
    "heat_recovery_efficiency",
)

_HOUSE_CHART_ENTITY_MAP: tuple[tuple[str, str], ...] = (
    ("supply_air_flow", "gateway_supply_air_flow"),
    ("extract_air_flow", "gateway_extract_air_flow"),
    ("airflow_balance", "gateway_airflow_delta"),
)

_HUMIDITY_CONTROL_FIELDS: tuple[tuple[str, str], ...] = (
    ("humidity_starting_point", "%"),
    ("humidity_min_level", "%"),
    ("humidity_max_level", "%"),
)

_CO2_CONTROL_FIELDS: tuple[tuple[str, str], ...] = (
    ("co2_starting_point", "ppm"),
    ("co2_min_level", "%"),
    ("co2_max_level", "%"),
)

_EXTERNAL_INPUT_FIELDS: tuple[tuple[str, str], ...] = (
    ("external_input_level", "%"),
    ("external_input_on_delay", "min"),
    ("external_input_run_on", "min"),
)


def _available_chart_units(
    coordinator: MeltemDataUpdateCoordinator,
) -> list[ClimateHistoryUnitOptionPayload]:
    return [
        {
            "key": room.key,
            "name": coordinator.unit_display_name(room),
            "profile": room.profile,
            "profile_label": profile_label(room.profile),
            "supports_humidity": room.profile in HUMIDITY_PROFILES,
            "supports_co2": room.profile in CO2_PROFILES,
            "supports_hrv": _room_has_entity(room, "heat_recovery_efficiency"),
            "available": coordinator.last_update_success and coordinator.room_available(room.key),
        }
        for room in coordinator.rooms
    ]


def _setting_write_status(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    write_key: str,
) -> tuple[WriteStatusKind | None, str | None]:
    attrs = coordinator.write_confirmations.attributes(room_key)
    entry = attrs.get(write_key)
    if not isinstance(entry, dict):
        return None, None
    raw_status = entry.get("status")
    mapped = _WRITE_STATUS_MAP.get(raw_status) if isinstance(raw_status, str) else None
    raw_error = entry.get("last_error")
    detail = raw_error if isinstance(raw_error, str) and raw_error else None
    return mapped, detail


def build_climate_history_meta_response(
    hass: HomeAssistant,
    *,
    scope: str | None = None,
    unit: str | None = None,
    entity_id: str | None = None,
    language: str | None = None,
) -> ClimateHistoryMetaPayload:
    """Build in-memory chart entity IDs, thresholds, and live readings for Recorder charts."""

    lang = normalize_language(language or hass.config.language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(hass)
    resolved_scope: ClimateChartScope = "house" if scope == "house" else "room"
    if coordinator is None or not coordinator.rooms:
        return {
            "found": False,
            "language": lang,
            "server_now_utc": now_iso,
            "entry_id": coordinator.entry_id if coordinator is not None else None,
            "scope": resolved_scope,
            "unit_key": None,
            "name": "",
            "profile": "",
            "profile_label": "",
            "available": False,
            "supports_humidity": False,
            "supports_co2": False,
            "supports_hrv": False,
            "humidity_starting_point": None,
            "co2_starting_point": None,
            "entities": {},
            "live": {},
            "available_units": [],
        }

    unit_options = _available_chart_units(coordinator)
    use_house = scope == "house" or (
        scope is None and unit is None and entity_id is None and len(coordinator.rooms) >= 2
    )

    if use_house:
        gw_entities = resolve_gateway_entity_ids(hass, coordinator.entry_id)
        chart_entities = {
            chart_key: gw_entities[gw_key]
            for chart_key, gw_key in _HOUSE_CHART_ENTITY_MAP
            if gw_key in gw_entities
        }
        supply_total = 0
        extract_total = 0
        complete = True
        any_available = False
        for house_room in coordinator.rooms:
            available = coordinator.last_update_success and coordinator.room_available(
                house_room.key
            )
            if available:
                any_available = True
            flow_ok = available and coordinator.read_group_available(house_room.key, "flow")
            state = coordinator.safe_data.get(house_room.key, EMPTY_ROOM_STATE)
            if flow_ok and state.supply_air_flow is not None and state.extract_air_flow is not None:
                supply_total += state.supply_air_flow
                extract_total += state.extract_air_flow
            else:
                complete = False

        live: dict[str, float | None] = {
            "supply_air_flow": float(supply_total) if complete else None,
            "extract_air_flow": float(extract_total) if complete else None,
            "airflow_balance": float(supply_total - extract_total) if complete else None,
        }
        return {
            "found": True,
            "language": lang,
            "server_now_utc": now_iso,
            "entry_id": coordinator.entry_id,
            "scope": "house",
            "unit_key": None,
            "name": t(lang, "house_card.title"),
            "profile": "",
            "profile_label": "",
            "available": any_available,
            "supports_humidity": False,
            "supports_co2": False,
            "supports_hrv": False,
            "humidity_starting_point": None,
            "co2_starting_point": None,
            "entities": chart_entities,
            "live": live,
            "available_units": unit_options,
        }

    room = resolve_room(hass, coordinator, unit=unit, entity_id=entity_id)
    if room is None:
        return {
            "found": False,
            "language": lang,
            "server_now_utc": now_iso,
            "entry_id": coordinator.entry_id,
            "scope": "room",
            "unit_key": None,
            "name": "",
            "profile": "",
            "profile_label": "",
            "available": False,
            "supports_humidity": False,
            "supports_co2": False,
            "supports_hrv": False,
            "humidity_starting_point": None,
            "co2_starting_point": None,
            "entities": {},
            "live": {},
            "available_units": unit_options,
        }

    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    all_entities = resolve_unit_entity_ids(hass, coordinator.entry_id, room.key)
    chart_entities = {
        key: all_entities[key] for key in _ROOM_CHART_ENTITY_KEYS if key in all_entities
    }
    available = coordinator.last_update_success and coordinator.room_available(room.key)
    flow_ok = available and coordinator.read_group_available(room.key, "flow")
    temp_ok = available and coordinator.read_group_available(room.key, "temperature")
    aq_ok = available and coordinator.read_group_available(room.key, "air_quality")
    ctrl_ok = available and coordinator.read_group_available(room.key, "control_settings")

    supports_humidity = room.profile in HUMIDITY_PROFILES
    supports_co2 = room.profile in CO2_PROFILES
    supports_hrv = _room_has_entity(room, "heat_recovery_efficiency")

    supply = state.supply_air_flow if flow_ok else None
    extract = state.extract_air_flow if flow_ok else None
    balance = supply - extract if supply is not None and extract is not None else None
    hrv_eff: float | None = None
    if supports_hrv and temp_ok and flow_ok:
        raw_eff = heat_recovery_efficiency(
            state.outdoor_air_temperature,
            state.extract_air_temperature,
            state.supply_air_temperature,
            state.supply_air_flow,
            state.extract_air_flow,
        )
        hrv_eff = round(raw_eff, 1) if raw_eff is not None else None

    live_map: dict[str, float | None] = {
        "supply_air_flow": float(supply) if supply is not None else None,
        "extract_air_flow": float(extract) if extract is not None else None,
        "airflow_balance": float(balance) if balance is not None else None,
        "exhaust_temperature": (
            round(state.exhaust_temperature, 1)
            if temp_ok and state.exhaust_temperature is not None
            else None
        ),
    }
    if supports_humidity:
        live_map["extract_air_temperature"] = (
            round(state.extract_air_temperature, 1)
            if temp_ok and state.extract_air_temperature is not None
            else None
        )
        live_map["supply_air_temperature"] = (
            round(state.supply_air_temperature, 1)
            if temp_ok and state.supply_air_temperature is not None
            else None
        )
        live_map["outdoor_air_temperature"] = (
            round(state.outdoor_air_temperature, 1)
            if temp_ok and state.outdoor_air_temperature is not None
            else None
        )
        live_map["humidity_extract_air"] = (
            float(state.humidity_extract_air)
            if aq_ok and state.humidity_extract_air is not None
            else None
        )
        live_map["humidity_supply_air"] = (
            float(state.humidity_supply_air)
            if aq_ok and state.humidity_supply_air is not None
            else None
        )
    if supports_co2:
        live_map["co2_extract_air"] = (
            float(state.co2_extract_air) if aq_ok and state.co2_extract_air is not None else None
        )
    if supports_hrv:
        live_map["heat_recovery_efficiency"] = hrv_eff

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "scope": "room",
        "unit_key": room.key,
        "name": coordinator.unit_display_name(room),
        "profile": room.profile,
        "profile_label": profile_label(room.profile),
        "available": available,
        "supports_humidity": supports_humidity,
        "supports_co2": supports_co2,
        "supports_hrv": supports_hrv,
        "humidity_starting_point": (
            state.humidity_starting_point if supports_humidity and ctrl_ok else None
        ),
        "co2_starting_point": state.co2_starting_point if supports_co2 and ctrl_ok else None,
        "entities": chart_entities,
        "live": live_map,
        "available_units": unit_options,
    }


def _build_control_setting_field(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    state: RoomState,
    entities: dict[str, str],
    key: str,
    unit: str,
    *,
    ctrl_ok: bool,
) -> SettingFieldPayload:
    min_val, max_val, step = CONTROL_SETTING_LIMITS[key]
    entity_id = entities.get(key)
    raw_val: int | None = getattr(state, key, None) if ctrl_ok else None
    write_status, write_detail = _setting_write_status(
        coordinator, room_key, f"{CONTROL_SETTING_WRITE_PREFIX}{key}"
    )
    return {
        "key": key,
        "entity_id": entity_id,
        "enabled": entity_id is not None,
        "value": raw_val,
        "min_value": min_val,
        "max_value": max_val,
        "step": step,
        "unit": unit,
        "write_status": write_status,
        "write_status_detail": write_detail,
    }


def _build_external_input_field(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    entities: dict[str, str],
    key: str,
    unit: str,
) -> SettingFieldPayload:
    min_val, max_val, step = EXTERNAL_INPUT_LIMITS[key]
    entity_id = entities.get(key)
    enabled = entity_id is not None
    # Strictly opt-in: only inspect cached value when the entity is already enabled in HA.
    value = coordinator.external_input_value(room_key, key) if enabled else None
    write_status, write_detail = (
        _setting_write_status(coordinator, room_key, f"{EXTERNAL_INPUT_WRITE_PREFIX}{key}")
        if enabled
        else (None, None)
    )
    return {
        "key": key,
        "entity_id": entity_id,
        "enabled": enabled,
        "value": value,
        "min_value": min_val,
        "max_value": max_val,
        "step": step,
        "unit": unit,
        "write_status": write_status,
        "write_status_detail": write_detail,
    }


def has_enabled_external_input_entities(
    hass: HomeAssistant,
    entry_id: str,
    room_key: str,
) -> bool:
    """Return True if at least one optional external-input number entity is enabled for ``room_key``."""

    entities = resolve_unit_entity_ids(hass, entry_id, room_key)
    return any(key in entities for key in EXTERNAL_INPUT_REGISTERS)


def build_unit_settings_response(
    hass: HomeAssistant,
    *,
    unit: str | None = None,
    entity_id: str | None = None,
    language: str | None = None,
) -> UnitSettingsPayload:
    """Build sensor control curves and opt-in external-input metadata without Modbus reads."""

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
            "device_id": None,
            "device_url": None,
            "name": "",
            "profile": "",
            "profile_label": "",
            "max_airflow": 100,
            "available": False,
            "control_settings_available": False,
            "supports_humidity_control": False,
            "supports_co2_control": False,
            "humidity_extract_air": None,
            "co2_extract_air": None,
            "humidity_settings": [],
            "co2_settings": [],
            "external_input_enabled": False,
            "external_input_settings": [],
        }

    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    entities = resolve_unit_entity_ids(hass, coordinator.entry_id, room.key)
    device_id = _unit_device_id(hass, coordinator.entry_id, room.key)
    available = coordinator.last_update_success and coordinator.room_available(room.key)
    aq_ok = available and coordinator.read_group_available(room.key, "air_quality")
    ctrl_ok = available and coordinator.read_group_available(room.key, "control_settings")

    supports_humidity = room.profile in HUMIDITY_PROFILES
    supports_co2 = room.profile in CO2_PROFILES

    humidity_fields = (
        [
            _build_control_setting_field(
                coordinator, room.key, state, entities, key, unit_label, ctrl_ok=ctrl_ok
            )
            for key, unit_label in _HUMIDITY_CONTROL_FIELDS
        ]
        if supports_humidity
        else []
    )
    co2_fields = (
        [
            _build_control_setting_field(
                coordinator, room.key, state, entities, key, unit_label, ctrl_ok=ctrl_ok
            )
            for key, unit_label in _CO2_CONTROL_FIELDS
        ]
        if supports_co2
        else []
    )
    ext_fields = [
        _build_external_input_field(coordinator, room.key, entities, key, unit_label)
        for key, unit_label in _EXTERNAL_INPUT_FIELDS
    ]

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "unit_key": room.key,
        "device_id": device_id,
        "device_url": f"/config/devices/device/{device_id}" if device_id else None,
        "name": coordinator.unit_display_name(room),
        "profile": room.profile,
        "profile_label": profile_label(room.profile),
        "max_airflow": profile_max_airflow(room.profile),
        "available": available,
        "control_settings_available": ctrl_ok,
        "supports_humidity_control": supports_humidity,
        "supports_co2_control": supports_co2,
        "humidity_extract_air": (
            state.humidity_extract_air if aq_ok and supports_humidity else None
        ),
        "co2_extract_air": state.co2_extract_air if aq_ok and supports_co2 else None,
        "humidity_settings": humidity_fields,
        "co2_settings": co2_fields,
        "external_input_enabled": any(item["enabled"] for item in ext_fields),
        "external_input_settings": ext_fields,
    }


def opt_str(value: Any) -> str | None:
    """Normalize an optional string WebSocket parameter."""

    if not isinstance(value, str):
        return None
    stripped = value.strip()
    return stripped or None
