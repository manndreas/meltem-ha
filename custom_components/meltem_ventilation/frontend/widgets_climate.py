"""In-memory WebSocket builders for climate history chart and climate matrix cards."""

from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING

from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from ..const import profile_label
from ..i18n import normalize_language, t
from ..models import EMPTY_ROOM_STATE, RoomConfig, RoomState
from ._widget_common import (
    RoomCapabilities,
    RoomClimateSnapshot,
    avg_outdoor_temp,
    float_opt,
    optional_house_thermal_power,
    optional_room_thermal_power,
    resolve_entry_entity_index,
    resolve_loaded_coordinator,
    resolve_room,
    resolve_unit_entity_ids,
    resolved_live_mode,
    room_climate_snapshot,
    room_view_path,
    unit_live_flows,
)
from .schemas import (
    ClimateChartScope,
    ClimateCompareUnitPayload,
    ClimateHistoryMetaPayload,
    ClimateHistoryUnitOptionPayload,
    ClimateMatrixPayload,
    ClimateMatrixUnitPayload,
    LevelSourceKind,
)

if TYPE_CHECKING:
    from ..coordinator import MeltemDataUpdateCoordinator

_ROOM_CHART_ENTITY_KEYS: tuple[str, ...] = (
    "supply_air_flow",
    "extract_air_flow",
    "airflow_balance",
    "extract_air_temperature",
    "supply_air_temperature",
    "outdoor_air_temperature",
    "exhaust_temperature",
    "co2_extract_air",
    "voc_supply_air",
    "voc_extract_air",
    "humidity_extract_air",
    "humidity_supply_air",
    "absolute_humidity_extract_air",
    "absolute_humidity_supply_air",
    "heat_recovery_efficiency",
    "heat_recovery_power",
    "heat_loss_power",
    "operation_mode",
)

_HOUSE_CHART_ENTITY_MAP: tuple[tuple[str, str], ...] = (
    ("supply_air_flow", "gateway_supply_air_flow"),
    ("extract_air_flow", "gateway_extract_air_flow"),
    ("airflow_balance", "gateway_airflow_delta"),
    ("heat_recovery_power", "gateway_heat_recovery_power"),
    ("heat_loss_power", "gateway_heat_loss_power"),
)

_MATRIX_ENTITY_KEYS: tuple[str, ...] = (
    "supply_air_flow",
    "extract_air_flow",
    "supply_level",
    "extract_level",
    "operation_mode",
    "intensive",
    "frost_protection_active",
    "extract_air_temperature",
    "supply_air_temperature",
    "outdoor_air_temperature",
    "humidity_extract_air",
    "humidity_supply_air",
    "absolute_humidity_extract_air",
    "absolute_humidity_supply_air",
    "dehumidification_possible",
    "co2_extract_air",
    "voc_supply_air",
    "voc_extract_air",
    "heat_recovery_efficiency",
    "heat_recovery_power",
    "connectivity",
)


def _empty_climate_history_meta(
    *,
    lang: str,
    now_iso: str,
    entry_id: str | None,
    scope: ClimateChartScope,
    available_units: list[ClimateHistoryUnitOptionPayload] | None = None,
) -> ClimateHistoryMetaPayload:
    return {
        "found": False,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": entry_id,
        "scope": scope,
        "unit_key": None,
        "name": "",
        "profile_label": "",
        "available": False,
        "operation_mode": None,
        "humidity_starting_point": None,
        "co2_starting_point": None,
        "entities": {},
        "live": {},
        "available_units": available_units if available_units is not None else [],
        "compare_units": [],
    }


def _available_chart_units(
    coordinator: MeltemDataUpdateCoordinator,
) -> list[ClimateHistoryUnitOptionPayload]:
    return [
        {
            "key": room.key,
            "name": coordinator.unit_display_name(room),
            "available": coordinator.last_update_success and coordinator.room_available(room.key),
        }
        for room in coordinator.rooms
    ]


def _compare_unit_entities(
    caps: RoomCapabilities,
    room_entities: Mapping[str, str],
) -> dict[str, str]:
    """Select enabled entity IDs eligible for whole-house multi-room comparison."""

    candidate_keys: list[str] = []
    if caps.humidity:
        candidate_keys.extend(
            ("extract_air_temperature", "humidity_extract_air", "absolute_humidity_extract_air")
        )
    if caps.co2:
        candidate_keys.append("co2_extract_air")
    if caps.voc:
        candidate_keys.extend(("voc_supply_air", "voc_extract_air"))
    if caps.hrv:
        candidate_keys.append("heat_recovery_efficiency")
    return {key: room_entities[key] for key in candidate_keys if key in room_entities}


def _build_compare_unit(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    room_entities: Mapping[str, str],
) -> ClimateCompareUnitPayload | None:
    """Build per-room comparison entities and live values for whole-house multi-room charts."""

    caps = RoomCapabilities.for_room(room)
    compare_entities = _compare_unit_entities(caps, room_entities)
    if not compare_entities:
        return None
    available = coordinator.last_update_success and coordinator.room_available(room.key)
    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    snap = room_climate_snapshot(
        coordinator, room, state, room_entities, available=available, caps=caps
    )
    raw_values: dict[str, float | None] = {
        "extract_air_temperature": snap.extract_air_temperature,
        "humidity_extract_air": float_opt(snap.humidity_extract_air),
        "absolute_humidity_extract_air": snap.absolute_humidity_extract_air,
        "co2_extract_air": float_opt(snap.co2_extract_air),
        "voc_supply_air": float_opt(snap.voc_supply_air),
        "voc_extract_air": float_opt(snap.voc_extract_air),
        "heat_recovery_efficiency": snap.heat_recovery_efficiency,
    }
    return {
        "key": room.key,
        "name": coordinator.unit_display_name(room),
        "available": available,
        "entities": compare_entities,
        "live": {key: raw_values[key] for key in compare_entities},
    }


def _build_house_climate_history_meta(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    *,
    lang: str,
    now_iso: str,
    unit_options: list[ClimateHistoryUnitOptionPayload],
) -> ClimateHistoryMetaPayload:
    """Build whole-house airflow, opt-in thermal, and per-room comparison chart metadata."""

    entity_index = resolve_entry_entity_index(
        hass, coordinator.entry_id, (room.key for room in coordinator.rooms)
    )
    gw_entities = entity_index.gateway
    chart_entities = {
        chart_key: gw_entities[gw_key]
        for chart_key, gw_key in _HOUSE_CHART_ENTITY_MAP
        if gw_key in gw_entities
    }
    supply_total = 0
    extract_total = 0
    complete = True
    any_available = False
    compare_units: list[ClimateCompareUnitPayload] = []
    for house_room in coordinator.rooms:
        available = coordinator.last_update_success and coordinator.room_available(house_room.key)
        any_available = any_available or available
        flow_ok = available and coordinator.read_group_available(house_room.key, "flow")
        state = coordinator.safe_data.get(house_room.key, EMPTY_ROOM_STATE)
        if flow_ok and state.supply_air_flow is not None and state.extract_air_flow is not None:
            supply_total += state.supply_air_flow
            extract_total += state.extract_air_flow
        else:
            complete = False
        if (
            compare_item := _build_compare_unit(
                coordinator, house_room, entity_index.units[house_room.key]
            )
        ) is not None:
            compare_units.append(compare_item)

    live: dict[str, float | None] = {
        "supply_air_flow": float(supply_total) if complete else None,
        "extract_air_flow": float(extract_total) if complete else None,
        "airflow_balance": float(supply_total - extract_total) if complete else None,
    }
    if "gateway_heat_recovery_power" in gw_entities:
        live["heat_recovery_power"] = optional_house_thermal_power(
            hass, coordinator, gw_entities, "gateway_heat_recovery_power", is_loss=False
        )
    if "gateway_heat_loss_power" in gw_entities:
        live["heat_loss_power"] = optional_house_thermal_power(
            hass, coordinator, gw_entities, "gateway_heat_loss_power", is_loss=True
        )

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "scope": "house",
        "unit_key": None,
        "name": t(lang, "house_card.title"),
        "profile_label": "",
        "available": any_available,
        "operation_mode": None,
        "humidity_starting_point": None,
        "co2_starting_point": None,
        "entities": chart_entities,
        "live": live,
        "available_units": unit_options,
        "compare_units": compare_units,
    }


def _room_climate_live_map(
    hass: HomeAssistant,
    state: RoomState,
    all_entities: Mapping[str, str],
    snap: RoomClimateSnapshot,
) -> dict[str, float | None]:
    """Build in-memory live values for a single room's climate history chart."""

    supply = state.supply_air_flow if snap.flow_ok else None
    extract = state.extract_air_flow if snap.flow_ok else None
    balance = supply - extract if supply is not None and extract is not None else None
    live_map: dict[str, float | None] = {
        "supply_air_flow": float_opt(supply),
        "extract_air_flow": float_opt(extract),
        "airflow_balance": float_opt(balance),
        "exhaust_temperature": snap.exhaust_temperature,
    }
    if snap.caps.humidity:
        live_map["extract_air_temperature"] = snap.extract_air_temperature
        live_map["supply_air_temperature"] = snap.supply_air_temperature
        live_map["outdoor_air_temperature"] = snap.outdoor_air_temperature
        live_map["humidity_extract_air"] = float_opt(snap.humidity_extract_air)
        live_map["humidity_supply_air"] = float_opt(snap.humidity_supply_air)
        if "absolute_humidity_extract_air" in all_entities:
            live_map["absolute_humidity_extract_air"] = snap.absolute_humidity_extract_air
        if "absolute_humidity_supply_air" in all_entities:
            live_map["absolute_humidity_supply_air"] = snap.absolute_humidity_supply_air
    if snap.caps.co2:
        live_map["co2_extract_air"] = float_opt(snap.co2_extract_air)
    if snap.caps.voc:
        live_map["voc_supply_air"] = float_opt(snap.voc_supply_air)
        if "voc_extract_air" in all_entities:
            live_map["voc_extract_air"] = float_opt(snap.voc_extract_air)
    if snap.caps.hrv:
        live_map["heat_recovery_efficiency"] = snap.heat_recovery_efficiency
    for entity_key, is_loss in (("heat_recovery_power", False), ("heat_loss_power", True)):
        if entity_key in all_entities:
            live_map[entity_key] = optional_room_thermal_power(
                hass,
                all_entities,
                entity_key,
                temp_ok=snap.temp_ok,
                flow_ok=snap.flow_ok,
                state=state,
                is_loss=is_loss,
            )
    return live_map


def build_climate_history_meta_response(
    hass: HomeAssistant,
    *,
    scope: str | None = None,
    unit: str | None = None,
    entity_id: str | None = None,
    entry_id: str | None = None,
    language: str | None = None,
) -> ClimateHistoryMetaPayload:
    """Build in-memory chart entity IDs, thresholds, and live readings for Recorder charts."""

    lang = normalize_language(language or hass.config.language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(
        hass, entity_id=entity_id, unit=unit, entry_id=entry_id
    )
    resolved_scope: ClimateChartScope = "house" if scope == "house" else "room"
    if coordinator is None or not coordinator.rooms:
        return _empty_climate_history_meta(
            lang=lang,
            now_iso=now_iso,
            entry_id=coordinator.entry_id if coordinator is not None else None,
            scope=resolved_scope,
        )

    unit_options = _available_chart_units(coordinator)
    use_house = scope == "house" or (
        scope is None and unit is None and entity_id is None and len(coordinator.rooms) >= 2
    )
    if use_house:
        return _build_house_climate_history_meta(
            hass,
            coordinator,
            lang=lang,
            now_iso=now_iso,
            unit_options=unit_options,
        )

    room = resolve_room(hass, coordinator, unit=unit, entity_id=entity_id)
    if room is None:
        return _empty_climate_history_meta(
            lang=lang,
            now_iso=now_iso,
            entry_id=coordinator.entry_id,
            scope="room",
            available_units=unit_options,
        )

    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    all_entities = resolve_unit_entity_ids(hass, coordinator.entry_id, room.key)
    chart_entities = {
        key: all_entities[key] for key in _ROOM_CHART_ENTITY_KEYS if key in all_entities
    }
    available = coordinator.last_update_success and coordinator.room_available(room.key)
    flow_ctrl_fresh = available and coordinator.read_group_fresh(room.key, "flow_control")
    ctrl_ok = available and coordinator.read_group_available(room.key, "control_settings")
    snap = room_climate_snapshot(coordinator, room, state, all_entities, available=available)

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "scope": "room",
        "unit_key": room.key,
        "name": coordinator.unit_display_name(room),
        "profile_label": profile_label(room.profile),
        "available": available,
        "operation_mode": state.operation_mode if flow_ctrl_fresh else None,
        "humidity_starting_point": (
            state.humidity_starting_point if snap.caps.humidity and ctrl_ok else None
        ),
        "co2_starting_point": state.co2_starting_point if snap.caps.co2 and ctrl_ok else None,
        "entities": chart_entities,
        "live": _room_climate_live_map(hass, state, all_entities, snap),
        "available_units": unit_options,
        "compare_units": [],
    }


def build_climate_matrix_response(
    hass: HomeAssistant,
    *,
    entry_id: str | None = None,
    language: str | None = None,
) -> ClimateMatrixPayload:
    """Build compact multi-room live climate comparison rows strictly from memory."""

    lang = normalize_language(language or hass.config.language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id)
    if coordinator is None or not coordinator.rooms:
        return {
            "found": False,
            "language": lang,
            "server_now_utc": now_iso,
            "entry_id": coordinator.entry_id if coordinator is not None else None,
            "outdoor_air_temperature": None,
            "outdoor_temperature_entity_id": None,
            "units": [],
        }

    entity_index = resolve_entry_entity_index(
        hass, coordinator.entry_id, (room.key for room in coordinator.rooms)
    )
    units: list[ClimateMatrixUnitPayload] = []
    outdoor_temps: list[float] = []
    outdoor_temp_entity_id: str | None = None

    for room in coordinator.rooms:
        state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
        room_entities = entity_index.units[room.key]
        available = coordinator.last_update_success and coordinator.room_available(room.key)
        level_source: LevelSourceKind | None = (
            coordinator.level_source(room.key) if available else None
        )
        supply, extract = unit_live_flows(coordinator, room.key, available)
        operation_mode, _preset_mode, intensive_active = resolved_live_mode(
            coordinator,
            room.key,
            state,
            available=available,
            supply=supply,
            extract=extract,
            level_source=level_source,
        )
        status_ok = available and coordinator.read_group_available(room.key, "status")
        snap = room_climate_snapshot(coordinator, room, state, room_entities, available=available)

        if snap.temp_ok and snap.caps.humidity and state.outdoor_air_temperature is not None:
            outdoor_temps.append(state.outdoor_air_temperature)
            if outdoor_temp_entity_id is None:
                outdoor_temp_entity_id = room_entities.get("outdoor_air_temperature")

        units.append(
            {
                "key": room.key,
                "name": coordinator.unit_display_name(room),
                "available": available,
                "operation_mode": operation_mode,
                "intensive_active": intensive_active,
                "frost_protection_active": state.frost_protection_active if status_ok else None,
                "supply_air_flow": supply,
                "extract_air_flow": extract,
                "extract_air_temperature": snap.extract_air_temperature,
                "humidity_extract_air": snap.humidity_extract_air,
                "absolute_humidity_extract_air": snap.absolute_humidity_extract_air,
                "absolute_humidity_supply_air": snap.absolute_humidity_supply_air,
                "dehumidification_possible": snap.dehumidification_possible,
                "co2_extract_air": snap.co2_extract_air,
                "voc_supply_air": snap.voc_supply_air,
                "voc_extract_air": snap.voc_extract_air,
                "heat_recovery_efficiency": snap.heat_recovery_efficiency,
                "heat_recovery_power_w": optional_room_thermal_power(
                    hass,
                    room_entities,
                    "heat_recovery_power",
                    temp_ok=snap.temp_ok,
                    flow_ok=snap.flow_ok,
                    state=state,
                    is_loss=False,
                ),
                "navigation_path": room_view_path(
                    room.key, rooms=coordinator.rooms, slave=room.slave
                ),
                "entities": {
                    key: room_entities[key] for key in _MATRIX_ENTITY_KEYS if key in room_entities
                },
            }
        )

    avg_outdoor = avg_outdoor_temp(outdoor_temps)
    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "outdoor_air_temperature": avg_outdoor,
        "outdoor_temperature_entity_id": (
            outdoor_temp_entity_id if avg_outdoor is not None else None
        ),
        "units": units,
    }
