"""In-memory WebSocket builders for climate history chart and climate matrix cards."""

from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Final

from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from ..coercion import is_finite_number, opt_int_or_none, opt_str
from ..const import profile_label
from ..i18n import t
from ..models import EMPTY_ROOM_STATE, RoomConfig, RoomState, gateway_connected, room_has_entity
from ._widget_common import (
    RoomClimateSnapshot,
    avg_outdoor_temp,
    coordinator_external_outdoor_temperature,
    coordinator_ordered_rooms,
    coordinator_ventilation_concept_evaluation,
    float_opt,
    level_source_wire,
    optional_house_thermal_power,
    optional_room_thermal_power,
    resolve_entry_entity_index,
    resolve_language,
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

__all__ = [
    "build_climate_history_meta_response",
    "build_climate_matrix_response",
]

_ROOM_CHART_ENTITY_KEYS: Final[tuple[str, ...]] = (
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

_COMPARE_UNIT_ENTITY_KEYS: Final[tuple[str, ...]] = (
    "supply_air_flow",
    "extract_air_flow",
    "extract_air_temperature",
    "supply_air_temperature",
    "outdoor_air_temperature",
    "exhaust_temperature",
    "humidity_extract_air",
    "absolute_humidity_extract_air",
    "co2_extract_air",
    "voc_supply_air",
    "voc_extract_air",
    "heat_recovery_efficiency",
)

_STATUS_BAND_ENTITY_KEYS: Final[tuple[str, ...]] = (
    "intensive",
    "frost_protection_active",
)

_HOUSE_CHART_ENTITY_MAP: Final[tuple[tuple[str, str], ...]] = (
    ("supply_air_flow", "gateway_supply_air_flow"),
    ("extract_air_flow", "gateway_extract_air_flow"),
    ("airflow_balance", "gateway_airflow_delta"),
    ("heat_recovery_power", "gateway_heat_recovery_power"),
    ("heat_loss_power", "gateway_heat_loss_power"),
)

_HOUSE_THERMAL_POWER_SPECS: Final[tuple[tuple[str, str, bool], ...]] = (
    ("heat_recovery_power", "gateway_heat_recovery_power", False),
    ("heat_loss_power", "gateway_heat_loss_power", True),
)

_ROOM_THERMAL_POWER_SPECS: Final[tuple[tuple[str, bool], ...]] = (
    ("heat_recovery_power", False),
    ("heat_loss_power", True),
)

_MATRIX_ENTITY_KEYS: Final[tuple[str, ...]] = (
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
    "dew_point_extract_air",
    "mold_risk",
    "co2_extract_air",
    "voc_supply_air",
    "voc_extract_air",
    "heat_recovery_efficiency",
    "heat_recovery_power",
    "connectivity",
)


def _filter_room_entities(
    room: RoomConfig,
    room_entities: Mapping[str, str],
    allowed_keys: tuple[str, ...],
) -> dict[str, str]:
    """Return enabled entity IDs for ``room`` restricted to supported ``allowed_keys``."""

    return {
        key: room_entities[key]
        for key in allowed_keys
        if key in room_entities and room_has_entity(room, key)
    }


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
        "initializing": False,
        "gateway_connected": None,
        "operation_mode": None,
        "humidity_starting_point": None,
        "co2_starting_point": None,
        "din_moisture_protection_m3h": None,
        "din_nominal_m3h": None,
        "status_entities": {},
        "entities": {},
        "live": {},
        "available_units": available_units if available_units is not None else [],
        "compare_units": [],
    }


def _available_chart_units(
    coordinator: MeltemDataUpdateCoordinator,
) -> list[ClimateHistoryUnitOptionPayload]:
    update_ok = coordinator.last_update_success
    return [
        {
            "key": room.key,
            "name": coordinator.unit_display_name(room),
            "available": update_ok and coordinator.room_available(room.key),
        }
        for room in coordinator_ordered_rooms(coordinator)
    ]


def _build_compare_unit(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    room_entities: Mapping[str, str],
    *,
    display_name: str,
    available: bool,
) -> ClimateCompareUnitPayload | None:
    """Build per-room comparison entities and live values for whole-house multi-room charts."""

    compare_entities = _filter_room_entities(room, room_entities, _COMPARE_UNIT_ENTITY_KEYS)
    if not compare_entities:
        return None
    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    snap = room_climate_snapshot(coordinator, room, state, compare_entities, available=available)
    raw_values: dict[str, float | None] = {
        "supply_air_flow": float_opt(state.supply_air_flow) if snap.flow_ok else None,
        "extract_air_flow": float_opt(state.extract_air_flow) if snap.flow_ok else None,
        "extract_air_temperature": snap.extract_air_temperature,
        "supply_air_temperature": snap.supply_air_temperature,
        "outdoor_air_temperature": snap.outdoor_air_temperature,
        "exhaust_temperature": snap.exhaust_temperature,
        "humidity_extract_air": float_opt(snap.humidity_extract_air),
        "absolute_humidity_extract_air": snap.absolute_humidity_extract_air,
        "co2_extract_air": float_opt(snap.co2_extract_air),
        "voc_supply_air": float_opt(snap.voc_supply_air),
        "voc_extract_air": float_opt(snap.voc_extract_air),
        "heat_recovery_efficiency": snap.heat_recovery_efficiency,
    }
    return {
        "key": room.key,
        "name": display_name,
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

    ordered_rooms = coordinator_ordered_rooms(coordinator)
    entity_index = resolve_entry_entity_index(
        hass, coordinator.entry_id, (room.key for room in ordered_rooms)
    )
    gw_entities = entity_index.gateway
    chart_entities = {
        chart_key: gw_entities[gw_key]
        for chart_key, gw_key in _HOUSE_CHART_ENTITY_MAP
        if gw_key in gw_entities
    }
    supply_total = 0
    extract_total = 0
    supply_complete = True
    extract_complete = True
    any_available = False
    compare_units: list[ClimateCompareUnitPayload] = []
    status_entities: dict[str, list[str]] = {}
    for house_room, unit_option in zip(ordered_rooms, unit_options, strict=True):
        available = unit_option["available"]
        any_available = any_available or available
        flow_ok = available and coordinator.read_group_available(house_room.key, "flow")
        state = coordinator.safe_data.get(house_room.key, EMPTY_ROOM_STATE)
        supply = opt_int_or_none(state.supply_air_flow) if flow_ok else None
        extract = opt_int_or_none(state.extract_air_flow) if flow_ok else None
        if supply is not None:
            supply_total += supply
        else:
            supply_complete = False
        if extract is not None:
            extract_total += extract
        else:
            extract_complete = False
        unit_entities = entity_index.units[house_room.key]
        for status_key in _STATUS_BAND_ENTITY_KEYS:
            if (
                room_has_entity(house_room, status_key)
                and (status_eid := unit_entities.get(status_key)) is not None
            ):
                status_entities.setdefault(status_key, []).append(status_eid)
        if (
            compare_item := _build_compare_unit(
                coordinator,
                house_room,
                unit_entities,
                display_name=unit_option["name"],
                available=available,
            )
        ) is not None:
            compare_units.append(compare_item)

    live: dict[str, float | None] = {
        "supply_air_flow": float(supply_total) if supply_complete else None,
        "extract_air_flow": float(extract_total) if extract_complete else None,
        "airflow_balance": (
            float(supply_total - extract_total) if supply_complete and extract_complete else None
        ),
    }
    if not any("outdoor_air_temperature" in unit["entities"] for unit in compare_units):
        ext_outdoor_temp, ext_outdoor_eid = coordinator_external_outdoor_temperature(coordinator)
        if ext_outdoor_eid is not None:
            chart_entities["outdoor_air_temperature"] = ext_outdoor_eid
            live["outdoor_air_temperature"] = ext_outdoor_temp
    for chart_key, gw_key, is_loss in _HOUSE_THERMAL_POWER_SPECS:
        if gw_key in gw_entities:
            live[chart_key] = (
                optional_house_thermal_power(
                    hass, coordinator, gw_entities, gw_key, is_loss=is_loss
                )
                if any_available
                else None
            )

    evaluation = coordinator_ventilation_concept_evaluation(coordinator)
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
        "initializing": coordinator.startup_in_progress,
        "gateway_connected": gateway_connected(coordinator.client.transport_diagnostics()),
        "operation_mode": None,
        "humidity_starting_point": None,
        "co2_starting_point": None,
        "din_moisture_protection_m3h": (
            float_opt(evaluation.targets.moisture_protection_m3h)
            if evaluation is not None
            else None
        ),
        "din_nominal_m3h": (
            float_opt(evaluation.targets.nominal_m3h) if evaluation is not None else None
        ),
        "status_entities": status_entities,
        "entities": chart_entities,
        "live": live,
        "available_units": unit_options,
        "compare_units": compare_units,
    }


def _room_climate_live_map(
    hass: HomeAssistant,
    state: RoomState,
    chart_entities: Mapping[str, str],
    snap: RoomClimateSnapshot,
) -> dict[str, float | None]:
    """Build in-memory live values for a single room's climate history chart."""

    supply = opt_int_or_none(state.supply_air_flow) if snap.flow_ok else None
    extract = opt_int_or_none(state.extract_air_flow) if snap.flow_ok else None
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
        if "absolute_humidity_extract_air" in chart_entities:
            live_map["absolute_humidity_extract_air"] = snap.absolute_humidity_extract_air
        if "absolute_humidity_supply_air" in chart_entities:
            live_map["absolute_humidity_supply_air"] = snap.absolute_humidity_supply_air
    if snap.caps.co2:
        live_map["co2_extract_air"] = float_opt(snap.co2_extract_air)
    if snap.caps.voc:
        live_map["voc_supply_air"] = float_opt(snap.voc_supply_air)
        if "voc_extract_air" in chart_entities:
            live_map["voc_extract_air"] = float_opt(snap.voc_extract_air)
    if snap.caps.hrv:
        live_map["heat_recovery_efficiency"] = snap.heat_recovery_efficiency
    for entity_key, is_loss in _ROOM_THERMAL_POWER_SPECS:
        if entity_key in chart_entities:
            live_map[entity_key] = optional_room_thermal_power(
                hass,
                chart_entities,
                entity_key,
                temp_ok=snap.temp_ok,
                flow_ok=snap.flow_ok,
                state=state,
                is_loss=is_loss,
            )
    return live_map


def _build_room_climate_history_meta(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    *,
    lang: str,
    now_iso: str,
    unit_options: list[ClimateHistoryUnitOptionPayload],
) -> ClimateHistoryMetaPayload:
    """Build single-room chart entity IDs, thresholds, and live readings."""

    unit_option = {option["key"]: option for option in unit_options}[room.key]
    available = unit_option["available"]
    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    all_entities = resolve_unit_entity_ids(hass, coordinator.entry_id, room.key)
    chart_entities = _filter_room_entities(room, all_entities, _ROOM_CHART_ENTITY_KEYS)
    flow_ctrl_fresh = available and coordinator.read_group_fresh(room.key, "flow_control")
    ctrl_ok = available and coordinator.read_group_available(room.key, "control_settings")
    snap = room_climate_snapshot(coordinator, room, state, chart_entities, available=available)
    live_map = _room_climate_live_map(hass, state, chart_entities, snap)
    if "outdoor_air_temperature" not in chart_entities:
        ext_outdoor_temp, ext_outdoor_eid = coordinator_external_outdoor_temperature(coordinator)
        if ext_outdoor_eid is not None:
            chart_entities["outdoor_air_temperature"] = ext_outdoor_eid
            live_map["outdoor_air_temperature"] = ext_outdoor_temp
    status_entities: dict[str, list[str]] = {}
    for status_key in _STATUS_BAND_ENTITY_KEYS:
        if (
            room_has_entity(room, status_key)
            and (status_eid := all_entities.get(status_key)) is not None
        ):
            status_entities[status_key] = [status_eid]

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "scope": "room",
        "unit_key": room.key,
        "name": unit_option["name"],
        "profile_label": profile_label(room.profile),
        "available": available,
        "initializing": coordinator.room_initializing(room.key),
        "gateway_connected": gateway_connected(coordinator.client.transport_diagnostics()),
        "operation_mode": state.operation_mode if flow_ctrl_fresh else None,
        "humidity_starting_point": (
            opt_int_or_none(state.humidity_starting_point)
            if ctrl_ok and room_has_entity(room, "humidity_starting_point")
            else None
        ),
        "co2_starting_point": (
            opt_int_or_none(state.co2_starting_point)
            if ctrl_ok and room_has_entity(room, "co2_starting_point")
            else None
        ),
        "din_moisture_protection_m3h": None,
        "din_nominal_m3h": None,
        "status_entities": status_entities,
        "entities": chart_entities,
        "live": live_map,
        "available_units": unit_options,
        "compare_units": [],
    }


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

    lang = resolve_language(hass, language)
    now_iso = dt_util.utcnow().isoformat()
    cleaned_scope = opt_str(scope)
    cleaned_unit = opt_str(unit)
    cleaned_entity_id = opt_str(entity_id)
    cleaned_entry_id = opt_str(entry_id)
    coordinator = resolve_loaded_coordinator(
        hass,
        entity_id=cleaned_entity_id,
        unit=cleaned_unit,
        entry_id=cleaned_entry_id,
    )
    resolved_scope: ClimateChartScope = "house" if cleaned_scope == "house" else "room"
    if coordinator is None or not coordinator.rooms:
        return _empty_climate_history_meta(
            lang=lang,
            now_iso=now_iso,
            entry_id=coordinator.entry_id if coordinator is not None else None,
            scope=resolved_scope,
        )

    unit_options = _available_chart_units(coordinator)
    use_house = cleaned_scope == "house" or (
        cleaned_scope is None
        and cleaned_unit is None
        and cleaned_entity_id is None
        and len(coordinator.rooms) >= 2
    )
    if use_house:
        return _build_house_climate_history_meta(
            hass,
            coordinator,
            lang=lang,
            now_iso=now_iso,
            unit_options=unit_options,
        )

    room = resolve_room(
        hass,
        coordinator,
        unit=cleaned_unit,
        entity_id=cleaned_entity_id,
        allow_first_fallback=True,
    )
    if room is None:
        return _empty_climate_history_meta(
            lang=lang,
            now_iso=now_iso,
            entry_id=coordinator.entry_id,
            scope="room",
            available_units=unit_options,
        )

    return _build_room_climate_history_meta(
        hass,
        coordinator,
        room,
        lang=lang,
        now_iso=now_iso,
        unit_options=unit_options,
    )


def build_climate_matrix_response(
    hass: HomeAssistant,
    *,
    entry_id: str | None = None,
    language: str | None = None,
) -> ClimateMatrixPayload:
    """Build compact multi-room live climate comparison rows strictly from memory."""

    lang = resolve_language(hass, language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(hass, entry_id=opt_str(entry_id))
    if coordinator is None or not coordinator.rooms:
        return {
            "found": False,
            "language": lang,
            "server_now_utc": now_iso,
            "entry_id": coordinator.entry_id if coordinator is not None else None,
            "gateway_connected": None,
            "initializing": False,
            "outdoor_air_temperature": None,
            "outdoor_temperature_entity_id": None,
            "units": [],
        }

    ordered_rooms = coordinator_ordered_rooms(coordinator)
    entity_index = resolve_entry_entity_index(
        hass, coordinator.entry_id, (room.key for room in ordered_rooms)
    )
    update_ok = coordinator.last_update_success
    units: list[ClimateMatrixUnitPayload] = []
    outdoor_temps: list[float] = []
    outdoor_temp_entity_id: str | None = None

    for room in ordered_rooms:
        state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
        matrix_entities = _filter_room_entities(
            room, entity_index.units[room.key], _MATRIX_ENTITY_KEYS
        )
        available = update_ok and coordinator.room_available(room.key)
        level_source: LevelSourceKind | None = (
            level_source_wire(coordinator.level_source(room.key)) if available else None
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
        snap = room_climate_snapshot(coordinator, room, state, matrix_entities, available=available)

        if snap.temp_ok and snap.caps.humidity and is_finite_number(state.outdoor_air_temperature):
            outdoor_temps.append(float(state.outdoor_air_temperature))
            if outdoor_temp_entity_id is None:
                outdoor_temp_entity_id = matrix_entities.get("outdoor_air_temperature")

        units.append(
            {
                "key": room.key,
                "name": coordinator.unit_display_name(room),
                "available": available,
                "initializing": coordinator.room_initializing(room.key),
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
                "dew_point_extract_air": snap.dew_point_extract_air,
                "mold_risk": snap.mold_risk,
                "co2_extract_air": snap.co2_extract_air,
                "voc_supply_air": snap.voc_supply_air,
                "voc_extract_air": snap.voc_extract_air,
                "heat_recovery_efficiency": snap.heat_recovery_efficiency,
                "heat_recovery_power_w": optional_room_thermal_power(
                    hass,
                    matrix_entities,
                    "heat_recovery_power",
                    temp_ok=snap.temp_ok,
                    flow_ok=snap.flow_ok,
                    state=state,
                    is_loss=False,
                ),
                "navigation_path": room_view_path(
                    room.key, rooms=coordinator.rooms, slave=room.slave
                ),
                "entities": matrix_entities,
            }
        )

    avg_outdoor = avg_outdoor_temp(outdoor_temps)
    if avg_outdoor is None:
        ext_outdoor, ext_outdoor_eid = coordinator_external_outdoor_temperature(coordinator)
        if ext_outdoor is not None:
            avg_outdoor = ext_outdoor
            outdoor_temp_entity_id = ext_outdoor_eid
    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "gateway_connected": gateway_connected(coordinator.client.transport_diagnostics()),
        "initializing": coordinator.startup_in_progress,
        "outdoor_air_temperature": avg_outdoor,
        "outdoor_temperature_entity_id": (
            outdoor_temp_entity_id if avg_outdoor is not None else None
        ),
        "units": units,
    }
