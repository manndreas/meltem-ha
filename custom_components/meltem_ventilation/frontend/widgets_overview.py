"""In-memory WebSocket builders for house overview, room overview, and cross-ventilation cards."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from types import MappingProxyType
from typing import TYPE_CHECKING, Final

from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from ..coercion import is_finite_number, opt_finite_round, opt_int_or_none
from ..const import (
    PRESET_MODE_INACTIVE,
    PRESET_MODE_OPTIONS,
    profile_label,
    profile_max_airflow,
)
from ..diagnostics import SecretTarget
from ..environment import room_air_change_rate
from ..i18n import t
from ..mode_codec import operation_mode_options
from ..models import (
    EMPTY_ROOM_STATE,
    RoomConfig,
    RoomState,
    gateway_connected,
    room_has_entity,
    sensor_control_options,
)
from ._widget_common import (
    WRITE_ISSUE_STATUSES,
    EntryEntityIndex,
    avg_outdoor_temp,
    cached_int_setting,
    coordinator_external_outdoor_temperature,
    coordinator_ordered_rooms,
    coordinator_room_volume,
    coordinator_ventilation_concept_config,
    coordinator_ventilation_concept_evaluation,
    detect_active_cross_ventilation,
    empty_cross_ventilation,
    entry_secret,
    float_opt,
    latest_write_status,
    level_source_wire,
    optional_house_thermal_power,
    optional_room_thermal_power,
    resolve_entry_entity_index,
    resolve_language,
    resolve_loaded_coordinator,
    resolve_room,
    resolved_live_mode,
    resolved_time_program_active,
    room_climate_snapshot,
    room_view_path,
    setting_write_status,
    state_float,
    unit_alerts,
    unit_live_flows,
    unit_sensor_mode_target,
)
from .const import MAINTENANCE_VIEW_PATH
from .schemas import (
    AlertItemPayload,
    AlertSeverity,
    CrossVentFavoritePayload,
    CrossVentilationPayload,
    CrossVentilationUnitPayload,
    HouseOverviewPayload,
    HouseUnitSummaryPayload,
    LevelSourceKind,
    RoomOverviewPayload,
    VentilationConceptPayload,
    WriteStatusKind,
)

if TYPE_CHECKING:
    from ..coordinator import MeltemDataUpdateCoordinator

__all__ = [
    "build_cross_ventilation_response",
    "build_house_overview_response",
    "build_room_overview_response",
]

_HOUSE_GATEWAY_ENTITY_KEYS: Final[tuple[str, ...]] = (
    "gateway_connectivity",
    "gateway_supply_air_flow",
    "gateway_extract_air_flow",
    "gateway_airflow_delta",
    "gateway_heat_recovery_power",
    "gateway_heat_recovery_energy",
    "gateway_heat_loss_power",
    "gateway_heat_loss_energy",
    "gateway_din_ventilation_coverage",
)

_ROOM_OVERVIEW_ENTITY_KEYS: Final[tuple[str, ...]] = (
    "supply_level",
    "extract_level",
    "link_airflow",
    "operation_mode",
    "preset_mode",
    "intensive",
    "time_program",
    "connectivity",
    "error_status",
    "device_fault",
    "value_error_status",
    "data_health",
    "frost_protection_active",
    "days_until_filter_change",
    "filter_change_due",
    "supply_air_flow",
    "extract_air_flow",
    "airflow_balance",
    "extract_air_temperature",
    "supply_air_temperature",
    "outdoor_air_temperature",
    "exhaust_temperature",
    "humidity_extract_air",
    "humidity_supply_air",
    "absolute_humidity_extract_air",
    "absolute_humidity_supply_air",
    "dehumidification_possible",
    "dew_point_extract_air",
    "mold_risk",
    "air_change_rate",
    "co2_extract_air",
    "voc_supply_air",
    "voc_extract_air",
    "heat_recovery_efficiency",
    "heat_recovery_power",
    "heat_recovery_energy",
    "heat_loss_power",
    "heat_loss_energy",
)

_CROSS_VENT_GATEWAY_ENTITY_KEYS: Final[tuple[str, ...]] = ("gateway_connectivity",)

_CROSS_VENT_UNIT_ENTITY_KEYS: Final[tuple[str, ...]] = (
    "supply_level",
    "extract_level",
    "supply_air_flow",
    "extract_air_flow",
    "frost_protection_active",
    "connectivity",
    "extract_air_temperature",
    "outdoor_air_temperature",
    "humidity_extract_air",
    "co2_extract_air",
)

_ACTIVE_PRESET_OPTIONS: Final[tuple[str, ...]] = tuple(
    str(opt) for opt in PRESET_MODE_OPTIONS if opt != PRESET_MODE_INACTIVE
)

_ALERT_SEVERITY_RANK: Final[Mapping[AlertSeverity, int]] = MappingProxyType(
    {
        "error": 0,
        "warning": 1,
        "info": 2,
    }
)


@dataclass(frozen=True, slots=True)
class _RoomControlSnapshot:
    """Resolved live control, flow, write status, and sensor target for one room."""

    available: bool
    level_source: LevelSourceKind | None
    supply: int | None
    extract: int | None
    operation_mode: str | None
    preset_mode: str | None
    intensive_active: bool | None
    write_status: WriteStatusKind | None
    write_status_detail: str | None
    operation_mode_entity_id: str | None
    default_sensor_mode: str | None


@dataclass(frozen=True, slots=True)
class _HouseUnitContribution:
    """Per-unit house summary payload plus aggregate contributions for house totals."""

    summary: HouseUnitSummaryPayload
    available: bool
    supply: int | None
    extract: int | None
    pending: bool
    write_issue: bool
    outdoor_temp: float | None
    outdoor_temp_entity_id: str | None


@dataclass(frozen=True, slots=True)
class _RoomPresetSettings:
    """Cached keypad and intensive preset airflows for one room overview payload."""

    low: int | None
    medium: int | None
    high: int | None
    intensive_airflow: int | None
    intensive_duration: int | None


def _select_entities(entities: Mapping[str, str], keys: tuple[str, ...]) -> dict[str, str]:
    """Return the subset of enabled ``entities`` permitted by ``keys``."""

    return {key: entities[key] for key in keys if key in entities}


def _optional_energy_kwh(
    hass: HomeAssistant,
    entity_id: str | None,
    *,
    available: bool,
) -> float | None:
    """Return optional cumulative thermal energy in kWh only while its source is available."""

    if not available:
        return None
    return state_float(hass, entity_id, energy_unit=True)


def _finite_outdoor_temperature(
    room: RoomConfig,
    state: RoomState,
    *,
    temp_ok: bool,
) -> float | None:
    """Return a finite outdoor air temperature when ``room`` has a fresh outdoor sensor."""

    if (
        temp_ok
        and room_has_entity(room, "outdoor_air_temperature")
        and is_finite_number(state.outdoor_air_temperature)
    ):
        return float(state.outdoor_air_temperature)
    return None


def _room_control_snapshot(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    state: RoomState,
    room_entities: Mapping[str, str],
    *,
    lang: str,
    is_admin: bool,
    secret: SecretTarget,
) -> _RoomControlSnapshot:
    """Resolve live flows, operating mode, write status, and sensor target for one room."""

    available = coordinator.last_update_success and coordinator.room_available(room.key)
    level_source = level_source_wire(coordinator.level_source(room.key)) if available else None
    supply, extract = unit_live_flows(coordinator, room.key, available)
    operation_mode, preset_mode, intensive_active = resolved_live_mode(
        coordinator,
        room.key,
        state,
        available=available,
        supply=supply,
        extract=extract,
        level_source=level_source,
    )
    write_status, write_status_detail, _write_at = latest_write_status(
        hass, coordinator, room.key, lang=lang, include_errors=is_admin, secret=secret
    )
    default_sensor_mode = unit_sensor_mode_target(room, room_entities)
    operation_mode_entity_id = room_entities.get("operation_mode")
    return _RoomControlSnapshot(
        available=available,
        level_source=level_source,
        supply=supply,
        extract=extract,
        operation_mode=operation_mode,
        preset_mode=preset_mode,
        intensive_active=intensive_active,
        write_status=write_status,
        write_status_detail=write_status_detail,
        operation_mode_entity_id=operation_mode_entity_id,
        default_sensor_mode=default_sensor_mode,
    )


def _gateway_offline_alert(lang: str, gw_entities: Mapping[str, str]) -> AlertItemPayload:
    """Build the gateway-offline error alert for house overview cards."""

    return {
        "code": "gateway_offline",
        "severity": "error",
        "title": t(lang, "alerts.gateway_offline_title"),
        "detail": t(lang, "alerts.gateway_offline_detail"),
        "unit_key": None,
        "entity_id": gw_entities.get("gateway_connectivity"),
        "navigation_path": MAINTENANCE_VIEW_PATH,
    }


def _ventilation_concept_payload(
    coordinator: MeltemDataUpdateCoordinator,
    gw_entities: Mapping[str, str],
) -> VentilationConceptPayload | None:
    """Build the DIN 1946-6 ventilation concept payload when configured."""

    evaluation = coordinator_ventilation_concept_evaluation(coordinator)
    if evaluation is None:
        return None
    config = coordinator_ventilation_concept_config(coordinator)
    targets = evaluation.targets
    return {
        "source": targets.source,
        "living_area_m2": (
            opt_finite_round(config.living_area_m2, 1) if config is not None else None
        ),
        "area_outside_standard_range": targets.area_outside_standard_range,
        "moisture_protection_m3h": float_opt(targets.moisture_protection_m3h),
        "reduced_m3h": float_opt(targets.reduced_m3h),
        "nominal_m3h": float_opt(targets.nominal_m3h),
        "intensive_m3h": float_opt(targets.intensive_m3h),
        "current_airflow_m3h": opt_int_or_none(evaluation.current_airflow_m3h),
        "moisture_protection_coverage_pct": opt_finite_round(
            evaluation.moisture_protection_coverage_pct, 1
        ),
        "nominal_coverage_pct": opt_finite_round(evaluation.nominal_coverage_pct, 1),
        "level_reached": evaluation.level_reached,
        "below_moisture_protection_hours": opt_finite_round(
            evaluation.below_moisture_protection_hours, 1
        ),
        "under_ventilation_hint": evaluation.under_ventilation_hint,
        "total_room_volume_m3": opt_finite_round(evaluation.total_room_volume_m3, 1),
        "house_air_change_rate": opt_finite_round(evaluation.house_air_change_rate, 2),
        "entity_id": gw_entities.get("gateway_din_ventilation_coverage"),
    }


def _din_under_ventilation_alert(lang: str, gw_entities: Mapping[str, str]) -> AlertItemPayload:
    """Build the calm sustained under-ventilation warning alert for house overview cards."""

    return {
        "code": "din_under_ventilation",
        "severity": "warning",
        "title": t(lang, "alerts.din_under_ventilation_title"),
        "detail": t(lang, "alerts.din_under_ventilation_detail"),
        "unit_key": None,
        "entity_id": gw_entities.get("gateway_din_ventilation_coverage"),
        "navigation_path": None,
    }


def _serialized_cross_vent_favorites(
    coordinator: MeltemDataUpdateCoordinator,
) -> list[CrossVentFavoritePayload]:
    """Serialize persisted cross-ventilation favorites from ``coordinator``."""

    getter = getattr(coordinator, "cross_vent_favorites", None)
    if not callable(getter):
        return []
    return [
        {
            "id": fav.id,
            "name": fav.name,
            "supply_rooms": list(fav.supply_rooms),
            "extract_rooms": list(fav.extract_rooms),
            "flow": fav.flow,
            "created_at": fav.created_at,
        }
        for fav in getter()
    ]


def _empty_house_overview(lang: str, now_iso: str) -> HouseOverviewPayload:
    """Return an empty house-overview payload when no loaded gateway is available."""

    return {
        "found": False,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": None,
        "gateway_device_id": None,
        "gateway_connected": None,
        "initializing": False,
        "configured_unit_count": 0,
        "available_unit_count": 0,
        "pending_unit_count": 0,
        "write_issue_unit_count": 0,
        "max_common_airflow": 100,
        "total_supply_air_flow": None,
        "total_extract_air_flow": None,
        "total_airflow_balance": None,
        "totals_complete": False,
        "unknown_units": [],
        "outdoor_air_temperature": None,
        "outdoor_temperature_entity_id": None,
        "heat_recovery_power_w": None,
        "heat_recovery_energy_kwh": None,
        "heat_loss_power_w": None,
        "heat_loss_energy_kwh": None,
        "ventilation_concept": None,
        "active_cross_ventilation": empty_cross_ventilation(),
        "saved_favorites": [],
        "gateway_entities": {},
        "alerts": [],
        "units": [],
    }


def _room_flow_initializing(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    *,
    available: bool,
    supply: int | None,
    extract: int | None,
) -> bool:
    """Return True while the room or its initial airflow read group is still warming up."""

    return coordinator.room_initializing(room_key) or (
        available
        and supply is None
        and extract is None
        and coordinator.room_group_initializing(room_key, "flow")
    )


def _room_preset_settings(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
) -> _RoomPresetSettings:
    """Read cached keypad and intensive preset airflows for one room."""

    return _RoomPresetSettings(
        low=cached_int_setting(coordinator, room_key, "keypad_low_airflow"),
        medium=cached_int_setting(coordinator, room_key, "keypad_medium_airflow"),
        high=cached_int_setting(coordinator, room_key, "keypad_high_airflow"),
        intensive_airflow=cached_int_setting(coordinator, room_key, "intensive_airflow"),
        intensive_duration=cached_int_setting(coordinator, room_key, "intensive_duration"),
    )


def _empty_room_overview(lang: str, now_iso: str, entry_id: str | None) -> RoomOverviewPayload:
    """Return an empty room-overview payload when no matching gateway or room exists."""

    return {
        "found": False,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": entry_id,
        "unit_key": None,
        "device_id": None,
        "name": "",
        "profile_label": "",
        "max_airflow": 100,
        "navigation_path": "",
        "available": False,
        "initializing": False,
        "gateway_connected": None,
        "supply_level": None,
        "extract_level": None,
        "supply_measured": None,
        "extract_measured": None,
        "level_source": None,
        "airflow_linked": False,
        "operation_mode": None,
        "preset_mode": None,
        "intensive_active": None,
        "external_override_active": None,
        "time_program_active": None,
        "time_program_entity_id": None,
        "time_program_write_status": None,
        "frost_protection_active": None,
        "write_status": None,
        "write_status_detail": None,
        "write_status_at": None,
        "operation_mode_options": [],
        "sensor_control_options": [],
        "preset_options": [],
        "preset_low_airflow": None,
        "preset_medium_airflow": None,
        "preset_high_airflow": None,
        "preset_intensive_airflow": None,
        "preset_intensive_duration": None,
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
        "dew_point_extract_air": None,
        "mold_risk": None,
        "mold_risk_basis": None,
        "mold_risk_surface_rh": None,
        "mold_risk_dew_point_margin_k": None,
        "mold_risk_extract_air_moving": None,
        "room_volume_m3": None,
        "air_change_rate": None,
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


def _empty_cross_ventilation_payload(lang: str, now_iso: str) -> CrossVentilationPayload:
    """Return an empty cross-ventilation payload when no loaded gateway is available."""

    return {
        "found": False,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": None,
        "gateway_device_id": None,
        "gateway_connected": None,
        "initializing": False,
        "max_common_airflow": 100,
        "outdoor_air_temperature": None,
        "active_cross_ventilation": empty_cross_ventilation(),
        "saved_favorites": [],
        "gateway_entities": {},
        "units": [],
    }


def _build_house_unit_contribution(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    entity_index: EntryEntityIndex,
    *,
    lang: str,
    is_admin: bool,
    secret: SecretTarget,
) -> _HouseUnitContribution:
    """Build one house unit summary row and its aggregate metrics."""

    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    display_name = coordinator.unit_display_name(room)
    room_entities = entity_index.units[room.key]
    ctrl = _room_control_snapshot(
        hass,
        coordinator,
        room,
        state,
        room_entities,
        lang=lang,
        is_admin=is_admin,
        secret=secret,
    )
    filter_ok = ctrl.available and coordinator.read_group_available(room.key, "filter")
    flow_ok = ctrl.available and coordinator.read_group_available(room.key, "flow")
    temp_ok = ctrl.available and coordinator.read_group_available(room.key, "temperature")
    outdoor_temp = _finite_outdoor_temperature(room, state, temp_ok=temp_ok)
    room_vol = coordinator_room_volume(coordinator, room.key)
    unit_ach = (
        opt_finite_round(room_air_change_rate(state, room_vol), 2)
        if flow_ok and room_vol is not None
        else None
    )
    summary: HouseUnitSummaryPayload = {
        "key": room.key,
        "name": display_name,
        "device_id": entity_index.unit_device_ids[room.key],
        "max_airflow": profile_max_airflow(room.profile),
        "available": ctrl.available,
        "initializing": _room_flow_initializing(
            coordinator,
            room.key,
            available=ctrl.available,
            supply=ctrl.supply,
            extract=ctrl.extract,
        ),
        "supply_air_flow": ctrl.supply,
        "extract_air_flow": ctrl.extract,
        "air_change_rate": unit_ach,
        "air_change_rate_entity_id": room_entities.get("air_change_rate"),
        "operation_mode": ctrl.operation_mode,
        "operation_mode_entity_id": ctrl.operation_mode_entity_id,
        "default_sensor_mode": ctrl.default_sensor_mode,
        "operation_mode_options": (
            operation_mode_options(room)
            if ctrl.operation_mode_entity_id is not None and room_has_entity(room, "operation_mode")
            else []
        ),
        "preset_mode": ctrl.preset_mode,
        "preset_mode_entity_id": room_entities.get("preset_mode"),
        "intensive_active": ctrl.intensive_active,
        "intensive_entity_id": room_entities.get("intensive"),
        "filter_change_due": state.filter_change_due if filter_ok else None,
        "days_until_filter_change": state.days_until_filter_change if filter_ok else None,
        "write_status": ctrl.write_status,
        "write_status_detail": ctrl.write_status_detail,
        "navigation_path": room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave),
    }
    return _HouseUnitContribution(
        summary=summary,
        available=ctrl.available,
        supply=ctrl.supply,
        extract=ctrl.extract,
        pending=ctrl.level_source == "pending" or ctrl.write_status == "pending",
        write_issue=ctrl.write_status in WRITE_ISSUE_STATUSES,
        outdoor_temp=outdoor_temp,
        outdoor_temp_entity_id=(
            room_entities.get("outdoor_air_temperature") if outdoor_temp is not None else None
        ),
    )


def build_house_overview_response(
    hass: HomeAssistant,
    *,
    entry_id: str | None = None,
    language: str | None = None,
    is_admin: bool = False,
) -> HouseOverviewPayload:
    """Build the whole-house overview payload strictly from in-memory coordinator data."""

    lang = resolve_language(hass, language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id)
    if coordinator is None:
        return _empty_house_overview(lang, now_iso)

    rooms = coordinator_ordered_rooms(coordinator)
    gw_connected = gateway_connected(coordinator.client.transport_diagnostics())
    entity_index = resolve_entry_entity_index(
        hass, coordinator.entry_id, (room.key for room in rooms)
    )
    gw_entities = entity_index.gateway
    alerts: list[AlertItemPayload] = []
    if gw_connected is False:
        alerts.append(_gateway_offline_alert(lang, gw_entities))

    units: list[HouseUnitSummaryPayload] = []
    supply_total = 0
    extract_total = 0
    unknown_units: list[str] = []
    outdoor_temps: list[float] = []
    outdoor_temp_entity_id: str | None = None
    available_count = 0
    pending_unit_count = 0
    write_issue_unit_count = 0
    secret = entry_secret(hass, coordinator.entry_id)

    for room in rooms:
        contrib = _build_house_unit_contribution(
            hass,
            coordinator,
            room,
            entity_index,
            lang=lang,
            is_admin=is_admin,
            secret=secret,
        )
        if contrib.available:
            available_count += 1
        if contrib.supply is not None and contrib.extract is not None:
            supply_total += contrib.supply
            extract_total += contrib.extract
        else:
            unknown_units.append(contrib.summary["name"])
        if contrib.pending:
            pending_unit_count += 1
        if contrib.write_issue:
            write_issue_unit_count += 1
        if contrib.outdoor_temp is not None:
            outdoor_temps.append(contrib.outdoor_temp)
            if outdoor_temp_entity_id is None:
                outdoor_temp_entity_id = contrib.outdoor_temp_entity_id

        units.append(contrib.summary)
        alerts.extend(
            unit_alerts(
                hass,
                coordinator,
                room,
                lang,
                entities=entity_index.units[room.key],
                gateway_offline=gw_connected is False,
            )
        )

    ventilation_concept = _ventilation_concept_payload(coordinator, gw_entities)
    if ventilation_concept is not None and ventilation_concept["under_ventilation_hint"]:
        alerts.append(_din_under_ventilation_alert(lang, gw_entities))

    # Stable severity sort keeps gateway_offline first and prioritizes errors across all rooms.
    alerts.sort(key=lambda alert: _ALERT_SEVERITY_RANK[alert["severity"]])

    totals_complete = bool(units) and not unknown_units
    max_common = min((unit["max_airflow"] for unit in units), default=100)
    avg_outdoor = avg_outdoor_temp(outdoor_temps)
    if avg_outdoor is None:
        ext_outdoor, ext_outdoor_eid = coordinator_external_outdoor_temperature(coordinator)
        if ext_outdoor is not None:
            avg_outdoor = ext_outdoor
            outdoor_temp_entity_id = ext_outdoor_eid
    energy_available = coordinator.last_update_success
    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "gateway_device_id": coordinator.gateway_device_id,
        "gateway_connected": gw_connected,
        "initializing": coordinator.startup_in_progress,
        "configured_unit_count": len(units),
        "available_unit_count": available_count,
        "pending_unit_count": pending_unit_count,
        "write_issue_unit_count": write_issue_unit_count,
        "max_common_airflow": max_common,
        "total_supply_air_flow": supply_total if totals_complete else None,
        "total_extract_air_flow": extract_total if totals_complete else None,
        "total_airflow_balance": supply_total - extract_total if totals_complete else None,
        "totals_complete": totals_complete,
        "unknown_units": unknown_units,
        "outdoor_air_temperature": avg_outdoor,
        "outdoor_temperature_entity_id": (
            outdoor_temp_entity_id if avg_outdoor is not None else None
        ),
        "heat_recovery_power_w": optional_house_thermal_power(
            hass, coordinator, gw_entities, "gateway_heat_recovery_power", is_loss=False
        ),
        "heat_recovery_energy_kwh": _optional_energy_kwh(
            hass,
            gw_entities.get("gateway_heat_recovery_energy"),
            available=energy_available,
        ),
        "heat_loss_power_w": optional_house_thermal_power(
            hass, coordinator, gw_entities, "gateway_heat_loss_power", is_loss=True
        ),
        "heat_loss_energy_kwh": _optional_energy_kwh(
            hass,
            gw_entities.get("gateway_heat_loss_energy"),
            available=energy_available,
        ),
        "ventilation_concept": ventilation_concept,
        "active_cross_ventilation": detect_active_cross_ventilation(
            (unit["name"], unit["supply_air_flow"], unit["extract_air_flow"]) for unit in units
        ),
        "saved_favorites": _serialized_cross_vent_favorites(coordinator),
        "gateway_entities": _select_entities(gw_entities, _HOUSE_GATEWAY_ENTITY_KEYS),
        "alerts": alerts,
        "units": units,
    }


def _build_room_overview_payload(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    *,
    lang: str,
    now_iso: str,
    is_admin: bool,
) -> RoomOverviewPayload:
    """Assemble the resolved single-room overview payload from in-memory state."""

    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    gw_connected = gateway_connected(coordinator.client.transport_diagnostics())
    entity_index = resolve_entry_entity_index(hass, coordinator.entry_id, (room.key,))
    entities = entity_index.units[room.key]
    available = coordinator.last_update_success and coordinator.room_available(room.key)
    supply_level, extract_level = (
        coordinator.effective_levels(room.key) if available else (None, None)
    )
    status_ok = available and coordinator.read_group_available(room.key, "status")
    filter_ok = available and coordinator.read_group_available(room.key, "filter")
    level_source = level_source_wire(coordinator.level_source(room.key)) if available else None
    flow_ctrl_fresh = available and coordinator.read_group_fresh(room.key, "flow_control")
    operation_mode, preset_mode, intensive_active = resolved_live_mode(
        coordinator,
        room.key,
        state,
        available=available,
        supply=supply_level,
        extract=extract_level,
        level_source=level_source,
    )
    secret = entry_secret(hass, coordinator.entry_id)
    write_status, write_status_detail, write_status_at = latest_write_status(
        hass, coordinator, room.key, lang=lang, include_errors=is_admin, secret=secret
    )
    tp_write_status, _tp_detail = setting_write_status(
        coordinator,
        room.key,
        "time_program",
        lang=lang,
        secret=secret,
        include_errors=is_admin,
    )
    snap = room_climate_snapshot(coordinator, room, state, entities, available=available)
    thermal_ok = snap.temp_ok and snap.flow_ok
    room_vol = coordinator_room_volume(coordinator, room.key)
    room_ach = (
        opt_finite_round(room_air_change_rate(state, room_vol), 2)
        if snap.flow_ok and room_vol is not None
        else None
    )
    supply_measured = state.supply_air_flow if snap.flow_ok else None
    extract_measured = state.extract_air_flow if snap.flow_ok else None
    presets = _room_preset_settings(coordinator, room.key)

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "unit_key": room.key,
        "device_id": entity_index.unit_device_ids[room.key],
        "name": coordinator.unit_display_name(room),
        "profile_label": profile_label(room.profile),
        "max_airflow": profile_max_airflow(room.profile),
        "navigation_path": room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave),
        "available": available,
        "initializing": _room_flow_initializing(
            coordinator,
            room.key,
            available=available,
            supply=supply_measured,
            extract=extract_measured,
        ),
        "gateway_connected": gw_connected,
        "supply_level": supply_level,
        "extract_level": extract_level,
        "supply_measured": supply_measured,
        "extract_measured": extract_measured,
        "level_source": level_source,
        "airflow_linked": coordinator.airflow_linked(room.key),
        "operation_mode": operation_mode,
        "preset_mode": preset_mode,
        "intensive_active": intensive_active,
        "external_override_active": state.external_override_active if flow_ctrl_fresh else None,
        "time_program_active": resolved_time_program_active(
            coordinator, room.key, available=available
        ),
        "time_program_entity_id": entities.get("time_program"),
        "time_program_write_status": tp_write_status,
        "frost_protection_active": state.frost_protection_active if status_ok else None,
        "write_status": write_status,
        "write_status_detail": write_status_detail,
        "write_status_at": write_status_at,
        "operation_mode_options": (
            operation_mode_options(room)
            if "operation_mode" in entities and room_has_entity(room, "operation_mode")
            else []
        ),
        "sensor_control_options": sensor_control_options(room),
        "preset_options": (
            list(_ACTIVE_PRESET_OPTIONS) if room_has_entity(room, "preset_mode") else []
        ),
        "preset_low_airflow": presets.low,
        "preset_medium_airflow": presets.medium,
        "preset_high_airflow": presets.high,
        "preset_intensive_airflow": presets.intensive_airflow,
        "preset_intensive_duration": presets.intensive_duration,
        "supports_intensive": room_has_entity(room, "intensive"),
        "supports_humidity": snap.caps.humidity,
        "supports_co2": snap.caps.co2,
        "supports_voc": snap.caps.voc,
        "supports_hrv": snap.caps.hrv,
        "extract_air_temperature": snap.extract_air_temperature,
        "supply_air_temperature": snap.supply_air_temperature,
        "outdoor_air_temperature": snap.outdoor_air_temperature,
        "exhaust_temperature": snap.exhaust_temperature,
        "humidity_extract_air": snap.humidity_extract_air,
        "humidity_supply_air": snap.humidity_supply_air,
        "absolute_humidity_extract_air": snap.absolute_humidity_extract_air,
        "absolute_humidity_supply_air": snap.absolute_humidity_supply_air,
        "dehumidification_possible": snap.dehumidification_possible,
        "dew_point_extract_air": snap.dew_point_extract_air,
        "mold_risk": snap.mold_risk,
        "mold_risk_basis": snap.mold_risk_basis,
        "mold_risk_surface_rh": snap.mold_risk_surface_rh,
        "mold_risk_dew_point_margin_k": snap.mold_risk_dew_point_margin_k,
        "mold_risk_extract_air_moving": snap.mold_risk_extract_air_moving,
        "room_volume_m3": room_vol,
        "air_change_rate": room_ach,
        "co2_extract_air": snap.co2_extract_air,
        "voc_supply_air": snap.voc_supply_air,
        "voc_extract_air": snap.voc_extract_air,
        "heat_recovery_efficiency": snap.heat_recovery_efficiency,
        "heat_recovery_status": snap.heat_recovery_status,
        "heat_recovery_power_w": optional_room_thermal_power(
            hass,
            entities,
            "heat_recovery_power",
            temp_ok=snap.temp_ok,
            flow_ok=snap.flow_ok,
            state=state,
            is_loss=False,
        ),
        "heat_recovery_energy_kwh": _optional_energy_kwh(
            hass, entities.get("heat_recovery_energy"), available=thermal_ok
        ),
        "heat_loss_power_w": optional_room_thermal_power(
            hass,
            entities,
            "heat_loss_power",
            temp_ok=snap.temp_ok,
            flow_ok=snap.flow_ok,
            state=state,
            is_loss=True,
        ),
        "heat_loss_energy_kwh": _optional_energy_kwh(
            hass, entities.get("heat_loss_energy"), available=thermal_ok
        ),
        "days_until_filter_change": state.days_until_filter_change if filter_ok else None,
        "filter_change_due": state.filter_change_due if filter_ok else None,
        "entities": _select_entities(entities, _ROOM_OVERVIEW_ENTITY_KEYS),
        "alerts": unit_alerts(
            hass,
            coordinator,
            room,
            lang,
            entities=entities,
            gateway_offline=gw_connected is False,
        ),
    }


def build_room_overview_response(
    hass: HomeAssistant,
    *,
    unit: str | None = None,
    entity_id: str | None = None,
    entry_id: str | None = None,
    language: str | None = None,
    is_admin: bool = False,
) -> RoomOverviewPayload:
    """Build the single-room overview payload strictly from in-memory coordinator data."""

    lang = resolve_language(hass, language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(
        hass, entity_id=entity_id, unit=unit, entry_id=entry_id
    )
    room = (
        None
        if coordinator is None
        else resolve_room(
            hass, coordinator, unit=unit, entity_id=entity_id, allow_first_fallback=True
        )
    )
    if coordinator is None or room is None:
        return _empty_room_overview(
            lang, now_iso, coordinator.entry_id if coordinator is not None else None
        )
    return _build_room_overview_payload(
        hass,
        coordinator,
        room,
        lang=lang,
        now_iso=now_iso,
        is_admin=is_admin,
    )


def build_cross_ventilation_response(
    hass: HomeAssistant,
    *,
    entry_id: str | None = None,
    language: str | None = None,
    is_admin: bool = False,
) -> CrossVentilationPayload:
    """Build the cross-ventilation studio payload strictly from in-memory data."""

    lang = resolve_language(hass, language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id)
    if coordinator is None:
        return _empty_cross_ventilation_payload(lang, now_iso)

    rooms = coordinator_ordered_rooms(coordinator)
    entity_index = resolve_entry_entity_index(
        hass, coordinator.entry_id, (room.key for room in rooms)
    )
    cv_gw_entities = _select_entities(entity_index.gateway, _CROSS_VENT_GATEWAY_ENTITY_KEYS)
    units: list[CrossVentilationUnitPayload] = []
    outdoor_temps: list[float] = []
    secret = entry_secret(hass, coordinator.entry_id)

    for room in rooms:
        state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
        room_entities = entity_index.units[room.key]
        ctrl = _room_control_snapshot(
            hass,
            coordinator,
            room,
            state,
            room_entities,
            lang=lang,
            is_admin=is_admin,
            secret=secret,
        )
        status_ok = ctrl.available and coordinator.read_group_available(room.key, "status")
        snap = room_climate_snapshot(
            coordinator, room, state, room_entities, available=ctrl.available
        )
        if (
            outdoor_temp := _finite_outdoor_temperature(room, state, temp_ok=snap.temp_ok)
        ) is not None:
            outdoor_temps.append(outdoor_temp)

        units.append(
            {
                "key": room.key,
                "name": coordinator.unit_display_name(room),
                "device_id": entity_index.unit_device_ids[room.key],
                "max_airflow": profile_max_airflow(room.profile),
                "available": ctrl.available,
                "initializing": coordinator.room_initializing(room.key),
                "frost_protection_active": state.frost_protection_active if status_ok else None,
                "supply_air_flow": ctrl.supply,
                "extract_air_flow": ctrl.extract,
                "level_source": ctrl.level_source,
                "operation_mode": ctrl.operation_mode,
                "operation_mode_entity_id": ctrl.operation_mode_entity_id,
                "default_sensor_mode": ctrl.default_sensor_mode,
                "write_status": ctrl.write_status,
                "write_status_detail": ctrl.write_status_detail,
                "extract_air_temperature": snap.extract_air_temperature,
                "humidity_extract_air": snap.humidity_extract_air,
                "co2_extract_air": snap.co2_extract_air,
                "entities": _select_entities(room_entities, _CROSS_VENT_UNIT_ENTITY_KEYS),
            }
        )

    max_common = min((unit["max_airflow"] for unit in units), default=100)
    cv_outdoor = avg_outdoor_temp(outdoor_temps)
    if cv_outdoor is None:
        cv_outdoor = coordinator_external_outdoor_temperature(coordinator)[0]
    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "gateway_device_id": coordinator.gateway_device_id,
        "gateway_connected": gateway_connected(coordinator.client.transport_diagnostics()),
        "initializing": coordinator.startup_in_progress,
        "max_common_airflow": max_common,
        "outdoor_air_temperature": cv_outdoor,
        "active_cross_ventilation": detect_active_cross_ventilation(
            (unit["name"], unit["supply_air_flow"], unit["extract_air_flow"]) for unit in units
        ),
        "saved_favorites": _serialized_cross_vent_favorites(coordinator),
        "gateway_entities": cv_gw_entities,
        "units": units,
    }
