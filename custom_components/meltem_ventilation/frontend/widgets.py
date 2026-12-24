"""In-memory WebSocket widget payload builders for Meltem Modbus frontend cards.

All builders read strictly from coordinator memory and Home Assistant registries;
they never issue Modbus requests or enable optional on-demand polling.
"""

from __future__ import annotations

import math
from collections.abc import Iterable
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import UnitOfEnergy, UnitOfPower
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from homeassistant.util import slugify
from homeassistant.util.unit_conversion import EnergyConverter, PowerConverter

from ..const import (
    CO2_PROFILES,
    CONF_CONNECTION_TYPE,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    CONNECTION_SERIAL,
    CONTROL_SETTING_LIMITS,
    DOMAIN,
    ENTITY_DOMAIN_BY_KEY,
    EXTERNAL_INPUT_LIMITS,
    EXTERNAL_INPUT_REGISTERS,
    GATEWAY_ENTITY_DOMAIN_BY_KEY,
    GATEWAY_SILENT_AFTER_SECONDS,
    HUMIDITY_PROFILES,
    LEVEL_SOURCE_PENDING,
    OPERATION_MODE_AUTOMATIC,
    OPERATION_MODE_CO2_CONTROL,
    OPERATION_MODE_HUMIDITY_CONTROL,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_OFF,
    OPERATION_MODE_UNBALANCED,
    PRESET_MODE_INACTIVE,
    PRESET_MODE_OPTIONS,
    VOC_PROFILES,
    WRITE_HEALTH_RETENTION_SECONDS,
    profile_label,
    profile_max_airflow,
)
from ..cumulative_diagnostics import CumulativeDiagnostics
from ..diagnostics import connection_secret, redact_error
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
    GatewayRfStatistics,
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
    ClimateCompareUnitPayload,
    ClimateHistoryMetaPayload,
    ClimateHistoryUnitOptionPayload,
    ClimateMatrixPayload,
    ClimateMatrixUnitPayload,
    ConnectionKind,
    CrossVentilationPayload,
    CrossVentilationUnitPayload,
    FilterMaintenanceItemPayload,
    FilterMaintenancePayload,
    HouseOverviewPayload,
    HouseUnitSummaryPayload,
    LevelSourceKind,
    RoomOverviewPayload,
    SettingFieldPayload,
    SystemHealthCumulativeCountersPayload,
    SystemHealthGatewayPayload,
    SystemHealthPayload,
    SystemHealthReadGroupPayload,
    SystemHealthUnitPayload,
    SystemHealthWriteItemPayload,
    UnitSettingsPayload,
    WriteStatusKind,
)

if TYPE_CHECKING:
    from ..coordinator import MeltemDataUpdateCoordinator


def room_view_path(
    room_key: str,
    *,
    rooms: Iterable[RoomConfig] | None = None,
    slave: int | None = None,
) -> str:
    """Return a unique ASCII Lovelace subview path slug for one configured room key."""

    base = f"room-{slugify(room_key, separator='-') or 'unit'}"
    if rooms is None:
        return base
    colliding = [
        room for room in rooms if f"room-{slugify(room.key, separator='-') or 'unit'}" == base
    ]
    if len(colliding) <= 1:
        return base
    if slave is not None:
        return f"{base}-{slave}"
    for room in colliding:
        if room.key == room_key:
            return f"{base}-{room.slave}"
    return base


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


def resolve_unit_entity_ids(
    hass: HomeAssistant,
    entry_id: str,
    room_key: str,
    *,
    entries: Iterable[er.RegistryEntry] | None = None,
) -> dict[str, str]:
    """Return enabled ``{entity_key: entity_id}`` mappings for one room."""

    prefix = room_entity_unique_id(entry_id, room_key, "")
    registry_entries = (
        entries
        if entries is not None
        else er.async_entries_for_config_entry(er.async_get(hass), entry_id)
    )
    unit_device_id = _unit_device_id(hass, entry_id, room_key)
    resolved: dict[str, str] = {}
    for entry in registry_entries:
        if entry.disabled_by is not None or not entry.unique_id.startswith(prefix):
            continue
        if unit_device_id is not None and entry.device_id not in (None, unit_device_id):
            continue
        object_key = entry.unique_id.removeprefix(prefix)
        if object_key not in ENTITY_DOMAIN_BY_KEY:
            continue
        resolved[object_key] = entry.entity_id
    return resolved


def resolve_gateway_entity_ids(
    hass: HomeAssistant,
    entry_id: str,
    *,
    entries: Iterable[er.RegistryEntry] | None = None,
) -> dict[str, str]:
    """Return enabled ``{entity_key: entity_id}`` mappings for the gateway device."""

    prefix = gateway_entity_unique_id(entry_id, "")
    registry_entries = (
        entries
        if entries is not None
        else er.async_entries_for_config_entry(er.async_get(hass), entry_id)
    )
    dev_reg = dr.async_get(hass)
    gateway_dev = dev_reg.async_get_device_by_identifier((DOMAIN, entry_id), entry_id)
    gateway_device_id = gateway_dev.id if gateway_dev is not None else None
    resolved: dict[str, str] = {}
    for entry in registry_entries:
        if entry.disabled_by is not None or not entry.unique_id.startswith(prefix):
            continue
        if gateway_device_id is not None and entry.device_id not in (None, gateway_device_id):
            continue
        object_key = entry.unique_id.removeprefix(prefix)
        if object_key not in GATEWAY_ENTITY_DOMAIN_BY_KEY:
            continue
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
        if not unit:
            return None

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


def _state_float(
    hass: HomeAssistant,
    entity_id: str | None,
    *,
    power_unit: bool = False,
    energy_unit: bool = False,
) -> float | None:
    if not entity_id:
        return None
    state = hass.states.get(entity_id)
    if state is None:
        return None
    try:
        parsed = float(state.state)
    except TypeError, ValueError:
        return None
    if not math.isfinite(parsed):
        return None
    unit = state.attributes.get("unit_of_measurement")
    if isinstance(unit, str):
        if power_unit and unit != UnitOfPower.WATT and unit in PowerConverter.VALID_UNITS:
            parsed = float(PowerConverter.convert(parsed, unit, UnitOfPower.WATT))
        elif (
            energy_unit
            and unit != UnitOfEnergy.KILO_WATT_HOUR
            and unit in EnergyConverter.VALID_UNITS
        ):
            parsed = float(EnergyConverter.convert(parsed, unit, UnitOfEnergy.KILO_WATT_HOUR))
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
    nav_path = room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave)
    resolved_entities = (
        entities
        if entities is not None
        else resolve_unit_entity_ids(hass, coordinator.entry_id, room.key)
    )
    alerts: list[AlertItemPayload] = []

    available = coordinator.last_update_success and coordinator.room_available(room.key)
    status_ok = available and coordinator.read_group_available(room.key, "status")
    filter_ok = available and coordinator.read_group_available(room.key, "filter")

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
    if status_ok and state.error_status is True:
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
    if (
        "device_fault" in resolved_entities
        and coordinator.last_update_success
        and coordinator.read_group_available(room.key, "device_fault")
        and state.device_fault is True
    ):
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
    if (
        "value_error_status" in resolved_entities
        and coordinator.last_update_success
        and coordinator.read_group_available(room.key, "value_error")
        and state.value_error_status is True
    ):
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
    if status_ok and state.frost_protection_active is True:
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
    if filter_ok and state.filter_change_due is True:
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


_WRITE_ISSUE_STATUSES: frozenset[WriteStatusKind] = frozenset({"failed", "mismatch", "unconfirmed"})
_WRITE_STRING_VALUE_KEYS: dict[str, str] = {
    OPERATION_MODE_MANUAL: "write_status.mode_manual",
    OPERATION_MODE_OFF: "room_card.mode_off",
    OPERATION_MODE_UNBALANCED: "room_card.mode_unbalanced",
    OPERATION_MODE_HUMIDITY_CONTROL: "room_card.mode_humidity_control",
    OPERATION_MODE_CO2_CONTROL: "room_card.mode_co2_control",
    OPERATION_MODE_AUTOMATIC: "room_card.mode_automatic",
    "low": "room_card.preset_low",
    "medium": "room_card.preset_medium",
    "high": "room_card.preset_high",
    PRESET_MODE_INACTIVE: "write_status.value_off",
}


def _parse_started_at(entry: dict[str, Any]) -> datetime | None:
    raw = entry.get("started_at")
    if not isinstance(raw, str) or not raw:
        return None
    parsed = dt_util.parse_datetime(raw)
    if parsed is None:
        return None
    return parsed if parsed.tzinfo is not None else parsed.replace(tzinfo=UTC)


def _format_write_value(value: Any, lang: str, *, unit: str = "") -> str:
    if isinstance(value, tuple) and len(value) == 2:
        supply, extract = value
        if supply == extract:
            return f"{supply}\u00a0m³/h"
        return f"{supply}/{extract}\u00a0m³/h"
    if isinstance(value, bool):
        return t(lang, "write_status.value_on" if value else "write_status.value_off")
    if isinstance(value, int):
        if unit == "%":
            return f"{value}\u00a0%" if lang == "de" else f"{value}%"
        return f"{value}\u00a0{unit}" if unit else str(value)
    if isinstance(value, str):
        label_key = _WRITE_STRING_VALUE_KEYS.get(value)
        return t(lang, label_key) if label_key is not None else value
    return str(value)


def _write_status_detail(
    entry: dict[str, Any],
    mapped: WriteStatusKind,
    *,
    lang: str,
    secret: str,
    unit: str = "",
    include_errors: bool = True,
) -> str | None:
    raw_error = entry.get("last_error")
    if include_errors and isinstance(raw_error, str) and raw_error:
        return redact_error(raw_error, secret)
    if mapped == "mismatch":
        expected = entry.get("expected_value")
        actual = entry.get("actual_value")
        if expected is not None and actual is not None:
            return t(
                lang,
                "write_status.mismatch_detail",
                expected=_format_write_value(expected, lang, unit=unit),
                actual=_format_write_value(actual, lang, unit=unit),
            )
    if mapped == "unconfirmed":
        return t(lang, "write_status.unconfirmed_timeout")
    return None


def _latest_write_status(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    *,
    lang: str,
    include_errors: bool = True,
) -> tuple[WriteStatusKind | None, str | None, str | None]:
    attrs = coordinator.write_confirmations.attributes(room_key)
    secret = _entry_secret(hass, coordinator.entry_id)
    now = dt_util.utcnow()
    best_status: WriteStatusKind | None = None
    best_detail: str | None = None
    best_started_at: str | None = None
    best_key: tuple[int, float] | None = None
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
        started = _parse_started_at(entry)
        if (
            mapped != "pending"
            and started is not None
            and (now - started).total_seconds() > WRITE_HEALTH_RETENTION_SECONDS
        ):
            continue
        recency = -started.timestamp() if started is not None else 0.0
        candidate_key = (_WRITE_STATUS_PRIORITY[mapped], recency)
        if best_key is None or candidate_key < best_key:
            best_key = candidate_key
            best_status = mapped
            best_detail = _write_status_detail(
                entry, mapped, lang=lang, secret=secret, include_errors=include_errors
            )
            raw_started = entry.get("started_at")
            best_started_at = raw_started if isinstance(raw_started, str) and raw_started else None
    return best_status, best_detail, best_started_at


def _resolved_live_mode(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    state: RoomState,
    *,
    available: bool,
    supply: int | None,
    extract: int | None,
    level_source: LevelSourceKind | None,
) -> tuple[str | None, str | None, bool | None]:
    """Return (operation_mode, preset_mode, intensive_active) without leaking stale state on pending writes."""

    flow_ctrl_fresh = available and coordinator.read_group_fresh(room_key, "flow_control")
    intensive_fresh = available and coordinator.read_group_fresh(room_key, "intensive")
    is_pending = level_source == LEVEL_SOURCE_PENDING
    opt_preset = coordinator.optimistic_preset_mode(room_key)
    opt_intensive = coordinator.optimistic_intensive(room_key)

    if is_pending and supply is not None and extract is not None:
        if supply == 0 and extract == 0:
            operation_mode: str | None = OPERATION_MODE_OFF
        elif supply != extract:
            operation_mode = OPERATION_MODE_UNBALANCED
        else:
            operation_mode = OPERATION_MODE_MANUAL
    else:
        operation_mode = state.operation_mode if flow_ctrl_fresh else None

    if opt_preset is not None:
        preset_mode: str | None = opt_preset
    elif is_pending:
        preset_mode = None
    else:
        preset_mode = state.preset_mode if flow_ctrl_fresh else None

    if opt_intensive is not None:
        intensive_active: bool | None = opt_intensive
    elif is_pending and supply == 0 and extract == 0:
        intensive_active = False
    else:
        intensive_active = state.intensive_active if intensive_fresh else None

    return operation_mode, preset_mode, intensive_active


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
    if not (temp_ok and flow_ok):
        return None
    if (from_state := _state_float(hass, entity_id, power_unit=True)) is not None:
        return round(from_state, 1)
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
    if not coordinator.last_update_success:
        return None
    if (from_state := _state_float(hass, entity_id, power_unit=True)) is not None:
        return round(from_state, 1)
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


_HOUSE_GATEWAY_ENTITY_KEYS: tuple[str, ...] = (
    "gateway_connectivity",
    "gateway_supply_air_flow",
    "gateway_extract_air_flow",
    "gateway_airflow_delta",
    "gateway_heat_recovery_power",
    "gateway_heat_recovery_energy",
    "gateway_heat_loss_power",
    "gateway_heat_loss_energy",
)

_ROOM_OVERVIEW_ENTITY_KEYS: tuple[str, ...] = (
    "supply_level",
    "extract_level",
    "link_airflow",
    "operation_mode",
    "preset_mode",
    "intensive",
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
    "co2_extract_air",
    "voc_supply_air",
    "voc_extract_air",
    "heat_recovery_efficiency",
    "heat_recovery_power",
    "heat_recovery_energy",
    "heat_loss_power",
    "heat_loss_energy",
)

_CROSS_VENT_UNIT_ENTITY_KEYS: tuple[str, ...] = (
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


def build_house_overview_response(
    hass: HomeAssistant,
    *,
    language: str | None = None,
    is_admin: bool = True,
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
            "active_cross_ventilation": _empty_cross_ventilation(),
            "gateway_entities": {},
            "alerts": [],
            "units": [],
        }

    gw_connected = _gateway_connected(coordinator)
    entry_entities = er.async_entries_for_config_entry(er.async_get(hass), coordinator.entry_id)
    gw_entities = resolve_gateway_entity_ids(hass, coordinator.entry_id, entries=entry_entities)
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
    outdoor_temps: list[float] = []
    outdoor_temp_entity_id: str | None = None
    available_count = 0
    pending_unit_count = 0
    write_issue_unit_count = 0

    for room in coordinator.rooms:
        state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
        display_name = coordinator.unit_display_name(room)
        available = coordinator.last_update_success and coordinator.room_available(room.key)
        if available:
            available_count += 1
        level_source: LevelSourceKind | None = (
            coordinator.level_source(room.key) if available else None
        )
        supply, extract = _unit_live_flows(coordinator, room.key, available)
        balance = supply - extract if supply is not None and extract is not None else None
        if supply is not None and extract is not None:
            supply_total += supply
            extract_total += extract
        else:
            unknown_units.append(display_name)

        status_ok = available and coordinator.read_group_available(room.key, "status")
        filter_ok = available and coordinator.read_group_available(room.key, "filter")
        temp_ok = available and coordinator.read_group_available(room.key, "temperature")
        operation_mode, preset_mode, intensive_active = _resolved_live_mode(
            coordinator,
            room.key,
            state,
            available=available,
            supply=supply,
            extract=extract,
            level_source=level_source,
        )
        write_status, write_status_detail, _write_at = _latest_write_status(
            hass, coordinator, room.key, lang=lang, include_errors=is_admin
        )
        if level_source == LEVEL_SOURCE_PENDING or write_status == "pending":
            pending_unit_count += 1
        if write_status in _WRITE_ISSUE_STATUSES:
            write_issue_unit_count += 1
        room_entities = resolve_unit_entity_ids(
            hass, coordinator.entry_id, room.key, entries=entry_entities
        )
        operation_mode_entity_id, default_sensor_mode = _unit_sensor_mode_target(
            room, room_entities
        )
        if (
            temp_ok
            and room.profile in HUMIDITY_PROFILES
            and state.outdoor_air_temperature is not None
        ):
            outdoor_temps.append(state.outdoor_air_temperature)
            if outdoor_temp_entity_id is None:
                outdoor_temp_entity_id = room_entities.get("outdoor_air_temperature")
        nav_path = room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave)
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
                "level_source": level_source,
                "operation_mode": operation_mode,
                "operation_mode_entity_id": operation_mode_entity_id,
                "default_sensor_mode": default_sensor_mode,
                "preset_mode": preset_mode,
                "preset_mode_entity_id": room_entities.get("preset_mode"),
                "intensive_active": intensive_active,
                "intensive_entity_id": room_entities.get("intensive"),
                "frost_protection_active": state.frost_protection_active if status_ok else None,
                "error_status": state.error_status if status_ok else None,
                "filter_change_due": state.filter_change_due if filter_ok else None,
                "days_until_filter_change": state.days_until_filter_change if filter_ok else None,
                "write_status": write_status,
                "write_status_detail": write_status_detail,
                "navigation_path": nav_path,
            }
        )
        alerts.extend(_unit_alerts(hass, coordinator, room, lang, entities=room_entities))

    totals_complete = bool(units) and not unknown_units
    max_common = min((unit["max_airflow"] for unit in units), default=100)
    avg_outdoor_temp = round(sum(outdoor_temps) / len(outdoor_temps), 1) if outdoor_temps else None
    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "gateway_device_id": coordinator.gateway_device_id,
        "gateway_connected": gw_connected,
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
        "outdoor_air_temperature": avg_outdoor_temp,
        "outdoor_temperature_entity_id": outdoor_temp_entity_id
        if avg_outdoor_temp is not None
        else None,
        "heat_recovery_power_w": _optional_house_thermal_power(
            hass, coordinator, gw_entities, "gateway_heat_recovery_power", is_loss=False
        ),
        "heat_recovery_energy_kwh": _state_float(
            hass, gw_entities.get("gateway_heat_recovery_energy"), energy_unit=True
        ),
        "heat_loss_power_w": _optional_house_thermal_power(
            hass, coordinator, gw_entities, "gateway_heat_loss_power", is_loss=True
        ),
        "heat_loss_energy_kwh": _state_float(
            hass, gw_entities.get("gateway_heat_loss_energy"), energy_unit=True
        ),
        "active_cross_ventilation": _detect_active_cross_ventilation(coordinator),
        "gateway_entities": {
            key: gw_entities[key] for key in _HOUSE_GATEWAY_ENTITY_KEYS if key in gw_entities
        },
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


def _unit_sensor_mode_target(
    room: RoomConfig,
    room_entities: dict[str, str],
) -> tuple[str | None, str | None]:
    """Return ``(operation_mode_entity_id, default_sensor_mode)`` for sensor-capable units."""

    options = _sensor_control_options(room)
    if not options:
        return None, None
    entity_id = room_entities.get("operation_mode")
    if not entity_id:
        return None, None
    default_mode = (
        OPERATION_MODE_AUTOMATIC
        if OPERATION_MODE_AUTOMATIC in options
        else OPERATION_MODE_HUMIDITY_CONTROL
    )
    return entity_id, default_mode


def build_room_overview_response(
    hass: HomeAssistant,
    *,
    unit: str | None = None,
    entity_id: str | None = None,
    language: str | None = None,
    is_admin: bool = True,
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
            "write_status_at": None,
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
    supply_level, extract_level = (
        coordinator.effective_levels(room.key) if available else (None, None)
    )
    flow_ok = available and coordinator.read_group_available(room.key, "flow")
    status_ok = available and coordinator.read_group_available(room.key, "status")
    temp_ok = available and coordinator.read_group_available(room.key, "temperature")
    aq_ok = available and coordinator.read_group_available(room.key, "air_quality")
    filter_ok = available and coordinator.read_group_available(room.key, "filter")
    level_source: LevelSourceKind | None = coordinator.level_source(room.key) if available else None
    operation_mode, preset_mode, intensive_active = _resolved_live_mode(
        coordinator,
        room.key,
        state,
        available=available,
        supply=supply_level,
        extract=extract_level,
        level_source=level_source,
    )
    write_status, write_status_detail, write_status_at = _latest_write_status(
        hass, coordinator, room.key, lang=lang, include_errors=is_admin
    )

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
        "navigation_path": room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave),
        "available": available,
        "supply_level": supply_level,
        "extract_level": extract_level,
        "supply_measured": state.supply_air_flow if flow_ok else None,
        "extract_measured": state.extract_air_flow if flow_ok else None,
        "level_source": level_source,
        "airflow_linked": coordinator.airflow_linked(room.key),
        "operation_mode": operation_mode,
        "preset_mode": preset_mode,
        "intensive_active": intensive_active,
        "frost_protection_active": state.frost_protection_active if status_ok else None,
        "data_health_stale": coordinator.data_health_stale(room.key),
        "write_status": write_status,
        "write_status_detail": write_status_detail,
        "write_status_at": write_status_at,
        "sensor_control_options": _sensor_control_options(room),
        "preset_options": preset_options,
        "supports_intensive": _room_has_entity(room, "intensive"),
        "supports_humidity": supports_humidity,
        "supports_co2": supports_co2,
        "supports_voc": supports_voc,
        "supports_hrv": supports_hrv,
        "extract_air_temperature": (
            round(state.extract_air_temperature, 1)
            if temp_ok and supports_humidity and state.extract_air_temperature is not None
            else None
        ),
        "supply_air_temperature": (
            round(state.supply_air_temperature, 1)
            if temp_ok and supports_humidity and state.supply_air_temperature is not None
            else None
        ),
        "outdoor_air_temperature": (
            round(state.outdoor_air_temperature, 1)
            if temp_ok and supports_humidity and state.outdoor_air_temperature is not None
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
        "heat_recovery_energy_kwh": _state_float(
            hass, entities.get("heat_recovery_energy"), energy_unit=True
        ),
        "heat_loss_power_w": _optional_room_thermal_power(
            hass,
            entities,
            "heat_loss_power",
            temp_ok=temp_ok,
            flow_ok=flow_ok,
            state=state,
            is_loss=True,
        ),
        "heat_loss_energy_kwh": _state_float(
            hass, entities.get("heat_loss_energy"), energy_unit=True
        ),
        "days_until_filter_change": state.days_until_filter_change if filter_ok else None,
        "filter_change_due": state.filter_change_due if filter_ok else None,
        "entities": {key: entities[key] for key in _ROOM_OVERVIEW_ENTITY_KEYS if key in entities},
        "alerts": _unit_alerts(hass, coordinator, room, lang, entities=entities),
    }


def build_cross_ventilation_response(
    hass: HomeAssistant,
    *,
    language: str | None = None,
    is_admin: bool = True,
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
            "outdoor_air_temperature": None,
            "active_cross_ventilation": _empty_cross_ventilation(),
            "gateway_entities": {},
            "units": [],
        }

    entry_entities = er.async_entries_for_config_entry(er.async_get(hass), coordinator.entry_id)
    gw_entities = resolve_gateway_entity_ids(hass, coordinator.entry_id, entries=entry_entities)
    cv_gw_entities = {
        key: gw_entities[key] for key in ("gateway_connectivity",) if key in gw_entities
    }
    units: list[CrossVentilationUnitPayload] = []
    outdoor_temps: list[float] = []
    for room in coordinator.rooms:
        state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
        available = coordinator.last_update_success and coordinator.room_available(room.key)
        level_source: LevelSourceKind | None = (
            coordinator.level_source(room.key) if available else None
        )
        supply, extract = _unit_live_flows(coordinator, room.key, available)
        operation_mode, _preset_mode, _intensive_active = _resolved_live_mode(
            coordinator,
            room.key,
            state,
            available=available,
            supply=supply,
            extract=extract,
            level_source=level_source,
        )
        write_status, write_status_detail, _write_at = _latest_write_status(
            hass, coordinator, room.key, lang=lang, include_errors=is_admin
        )
        room_entities = resolve_unit_entity_ids(
            hass, coordinator.entry_id, room.key, entries=entry_entities
        )
        operation_mode_entity_id, default_sensor_mode = _unit_sensor_mode_target(
            room, room_entities
        )
        status_ok = available and coordinator.read_group_available(room.key, "status")
        temp_ok = available and coordinator.read_group_available(room.key, "temperature")
        aq_ok = available and coordinator.read_group_available(room.key, "air_quality")
        supports_humidity = room.profile in HUMIDITY_PROFILES
        supports_co2 = room.profile in CO2_PROFILES
        if temp_ok and supports_humidity and state.outdoor_air_temperature is not None:
            outdoor_temps.append(state.outdoor_air_temperature)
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
                "level_source": level_source,
                "operation_mode": operation_mode,
                "operation_mode_entity_id": operation_mode_entity_id,
                "default_sensor_mode": default_sensor_mode,
                "write_status": write_status,
                "write_status_detail": write_status_detail,
                "extract_air_temperature": (
                    round(state.extract_air_temperature, 1)
                    if temp_ok and supports_humidity and state.extract_air_temperature is not None
                    else None
                ),
                "humidity_extract_air": (
                    state.humidity_extract_air if aq_ok and supports_humidity else None
                ),
                "co2_extract_air": state.co2_extract_air if aq_ok and supports_co2 else None,
                "entities": {
                    key: room_entities[key]
                    for key in _CROSS_VENT_UNIT_ENTITY_KEYS
                    if key in room_entities
                },
                "navigation_path": room_view_path(
                    room.key, rooms=coordinator.rooms, slave=room.slave
                ),
            }
        )

    max_common = min((unit["max_airflow"] for unit in units), default=100)
    avg_outdoor_temp = round(sum(outdoor_temps) / len(outdoor_temps), 1) if outdoor_temps else None
    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "gateway_device_id": coordinator.gateway_device_id,
        "gateway_connected": _gateway_connected(coordinator),
        "max_common_airflow": max_common,
        "outdoor_air_temperature": avg_outdoor_temp,
        "active_cross_ventilation": _detect_active_cross_ventilation(coordinator),
        "gateway_entities": cv_gw_entities,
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

_SETTING_UNIT_BY_KEY: dict[str, str] = {
    **dict(_HUMIDITY_CONTROL_FIELDS),
    **dict(_CO2_CONTROL_FIELDS),
    **dict(_EXTERNAL_INPUT_FIELDS),
}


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
            "supports_voc": room.profile in VOC_PROFILES,
            "supports_hrv": _room_has_entity(room, "heat_recovery_efficiency"),
            "available": coordinator.last_update_success and coordinator.room_available(room.key),
        }
        for room in coordinator.rooms
    ]


def _setting_write_status(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    write_key: str,
    *,
    lang: str,
    secret: str,
    unit: str = "",
    include_errors: bool = True,
) -> tuple[WriteStatusKind | None, str | None]:
    attrs = coordinator.write_confirmations.attributes(room_key)
    entry = attrs.get(write_key)
    if not isinstance(entry, dict):
        return None, None
    raw_status = entry.get("status")
    mapped = _WRITE_STATUS_MAP.get(raw_status) if isinstance(raw_status, str) else None
    if mapped is None:
        return None, None
    started = _parse_started_at(entry)
    if (
        mapped != "pending"
        and started is not None
        and (dt_util.utcnow() - started).total_seconds() > WRITE_HEALTH_RETENTION_SECONDS
    ):
        return None, None
    detail = _write_status_detail(
        entry,
        mapped,
        lang=lang,
        secret=secret,
        unit=unit,
        include_errors=include_errors,
    )
    return mapped, detail


def _compare_unit_entities(
    room: RoomConfig,
    room_entities: dict[str, str],
) -> dict[str, str]:
    """Select enabled entity IDs eligible for whole-house multi-room comparison."""

    candidate_keys: list[str] = []
    if room.profile in HUMIDITY_PROFILES:
        candidate_keys.extend(
            ("extract_air_temperature", "humidity_extract_air", "absolute_humidity_extract_air")
        )
    if room.profile in CO2_PROFILES:
        candidate_keys.append("co2_extract_air")
    if room.profile in VOC_PROFILES:
        candidate_keys.extend(("voc_supply_air", "voc_extract_air"))
    if _room_has_entity(room, "heat_recovery_efficiency"):
        candidate_keys.append("heat_recovery_efficiency")
    return {key: room_entities[key] for key in candidate_keys if key in room_entities}


def _compare_unit_live(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    compare_entities: dict[str, str],
    *,
    available: bool,
) -> dict[str, float | None]:
    """Build live fallback values for a room's enabled multi-room comparison entities."""

    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    temp_ok = available and coordinator.read_group_available(room.key, "temperature")
    aq_ok = available and coordinator.read_group_available(room.key, "air_quality")
    flow_ok = available and coordinator.read_group_available(room.key, "flow")

    raw_values: dict[str, float | None] = {
        "extract_air_temperature": (
            round(state.extract_air_temperature, 1)
            if temp_ok and state.extract_air_temperature is not None
            else None
        ),
        "humidity_extract_air": (
            float(state.humidity_extract_air)
            if aq_ok and state.humidity_extract_air is not None
            else None
        ),
        "absolute_humidity_extract_air": (
            round(state.absolute_humidity_extract_air, 1)
            if temp_ok and aq_ok and state.absolute_humidity_extract_air is not None
            else None
        ),
        "co2_extract_air": (
            float(state.co2_extract_air) if aq_ok and state.co2_extract_air is not None else None
        ),
        "voc_supply_air": (
            float(state.voc_supply_air) if aq_ok and state.voc_supply_air is not None else None
        ),
        "voc_extract_air": (
            float(state.voc_extract_air) if aq_ok and state.voc_extract_air is not None else None
        ),
    }
    if "heat_recovery_efficiency" in compare_entities:
        raw_eff = (
            heat_recovery_efficiency(
                state.outdoor_air_temperature,
                state.extract_air_temperature,
                state.supply_air_temperature,
                state.supply_air_flow,
                state.extract_air_flow,
            )
            if temp_ok and flow_ok
            else None
        )
        raw_values["heat_recovery_efficiency"] = round(raw_eff, 1) if raw_eff is not None else None

    return {key: raw_values[key] for key in compare_entities}


def _build_compare_unit(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    entry_entities: list[er.RegistryEntry],
) -> ClimateCompareUnitPayload | None:
    """Build per-room comparison entities and live values for whole-house multi-room charts."""

    room_entities = resolve_unit_entity_ids(
        hass, coordinator.entry_id, room.key, entries=entry_entities
    )
    compare_entities = _compare_unit_entities(room, room_entities)
    if not compare_entities:
        return None
    available = coordinator.last_update_success and coordinator.room_available(room.key)
    return {
        "key": room.key,
        "name": coordinator.unit_display_name(room),
        "profile": room.profile,
        "available": available,
        "entities": compare_entities,
        "live": _compare_unit_live(coordinator, room, compare_entities, available=available),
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

    entry_entities = er.async_entries_for_config_entry(er.async_get(hass), coordinator.entry_id)
    gw_entities = resolve_gateway_entity_ids(hass, coordinator.entry_id, entries=entry_entities)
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
            compare_item := _build_compare_unit(hass, coordinator, house_room, entry_entities)
        ) is not None:
            compare_units.append(compare_item)

    live: dict[str, float | None] = {
        "supply_air_flow": float(supply_total) if complete else None,
        "extract_air_flow": float(extract_total) if complete else None,
        "airflow_balance": float(supply_total - extract_total) if complete else None,
    }
    if "gateway_heat_recovery_power" in gw_entities:
        live["heat_recovery_power"] = _optional_house_thermal_power(
            hass, coordinator, gw_entities, "gateway_heat_recovery_power", is_loss=False
        )
    if "gateway_heat_loss_power" in gw_entities:
        live["heat_loss_power"] = _optional_house_thermal_power(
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
        "profile": "",
        "profile_label": "",
        "available": any_available,
        "operation_mode": None,
        "supports_humidity": any(
            "humidity_extract_air" in u["entities"]
            or "absolute_humidity_extract_air" in u["entities"]
            for u in compare_units
        ),
        "supports_co2": any("co2_extract_air" in u["entities"] for u in compare_units),
        "supports_voc": any(
            "voc_supply_air" in u["entities"] or "voc_extract_air" in u["entities"]
            for u in compare_units
        ),
        "supports_hrv": any("heat_recovery_efficiency" in u["entities"] for u in compare_units),
        "humidity_starting_point": None,
        "co2_starting_point": None,
        "entities": chart_entities,
        "live": live,
        "available_units": unit_options,
        "compare_units": compare_units,
    }


def _room_climate_live_map(
    hass: HomeAssistant,
    room: RoomConfig,
    state: RoomState,
    all_entities: dict[str, str],
    *,
    flow_ok: bool,
    temp_ok: bool,
    aq_ok: bool,
    supports_humidity: bool,
    supports_co2: bool,
    supports_voc: bool,
    supports_hrv: bool,
) -> dict[str, float | None]:
    """Build in-memory live values for a single room's climate history chart."""

    supply = state.supply_air_flow if flow_ok else None
    extract = state.extract_air_flow if flow_ok else None
    balance = supply - extract if supply is not None and extract is not None else None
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
        if "absolute_humidity_extract_air" in all_entities:
            live_map["absolute_humidity_extract_air"] = (
                round(state.absolute_humidity_extract_air, 1)
                if temp_ok and aq_ok and state.absolute_humidity_extract_air is not None
                else None
            )
        if "absolute_humidity_supply_air" in all_entities:
            live_map["absolute_humidity_supply_air"] = (
                round(state.absolute_humidity_supply_air, 1)
                if temp_ok and aq_ok and state.absolute_humidity_supply_air is not None
                else None
            )
    if supports_co2:
        live_map["co2_extract_air"] = (
            float(state.co2_extract_air) if aq_ok and state.co2_extract_air is not None else None
        )
    if supports_voc:
        live_map["voc_supply_air"] = (
            float(state.voc_supply_air) if aq_ok and state.voc_supply_air is not None else None
        )
        if "voc_extract_air" in all_entities:
            live_map["voc_extract_air"] = (
                float(state.voc_extract_air)
                if aq_ok and state.voc_extract_air is not None
                else None
            )
    if supports_hrv:
        raw_eff = (
            heat_recovery_efficiency(
                state.outdoor_air_temperature,
                state.extract_air_temperature,
                state.supply_air_temperature,
                state.supply_air_flow,
                state.extract_air_flow,
            )
            if temp_ok and flow_ok
            else None
        )
        live_map["heat_recovery_efficiency"] = round(raw_eff, 1) if raw_eff is not None else None
    for entity_key, is_loss in (("heat_recovery_power", False), ("heat_loss_power", True)):
        if entity_key in all_entities:
            live_map[entity_key] = _optional_room_thermal_power(
                hass,
                all_entities,
                entity_key,
                temp_ok=temp_ok,
                flow_ok=flow_ok,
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
            "operation_mode": None,
            "supports_humidity": False,
            "supports_co2": False,
            "supports_voc": False,
            "supports_hrv": False,
            "humidity_starting_point": None,
            "co2_starting_point": None,
            "entities": {},
            "live": {},
            "available_units": [],
            "compare_units": [],
        }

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
            "operation_mode": None,
            "supports_humidity": False,
            "supports_co2": False,
            "supports_voc": False,
            "supports_hrv": False,
            "humidity_starting_point": None,
            "co2_starting_point": None,
            "entities": {},
            "live": {},
            "available_units": unit_options,
            "compare_units": [],
        }

    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    all_entities = resolve_unit_entity_ids(hass, coordinator.entry_id, room.key)
    chart_entities = {
        key: all_entities[key] for key in _ROOM_CHART_ENTITY_KEYS if key in all_entities
    }
    available = coordinator.last_update_success and coordinator.room_available(room.key)
    flow_ok = available and coordinator.read_group_available(room.key, "flow")
    flow_ctrl_fresh = available and coordinator.read_group_fresh(room.key, "flow_control")
    temp_ok = available and coordinator.read_group_available(room.key, "temperature")
    aq_ok = available and coordinator.read_group_available(room.key, "air_quality")
    ctrl_ok = available and coordinator.read_group_available(room.key, "control_settings")

    supports_humidity = room.profile in HUMIDITY_PROFILES
    supports_co2 = room.profile in CO2_PROFILES
    supports_voc = room.profile in VOC_PROFILES
    supports_hrv = _room_has_entity(room, "heat_recovery_efficiency")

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
        "operation_mode": state.operation_mode if flow_ctrl_fresh else None,
        "supports_humidity": supports_humidity,
        "supports_co2": supports_co2,
        "supports_voc": supports_voc,
        "supports_hrv": supports_hrv,
        "humidity_starting_point": (
            state.humidity_starting_point if supports_humidity and ctrl_ok else None
        ),
        "co2_starting_point": state.co2_starting_point if supports_co2 and ctrl_ok else None,
        "entities": chart_entities,
        "live": _room_climate_live_map(
            hass,
            room,
            state,
            all_entities,
            flow_ok=flow_ok,
            temp_ok=temp_ok,
            aq_ok=aq_ok,
            supports_humidity=supports_humidity,
            supports_co2=supports_co2,
            supports_voc=supports_voc,
            supports_hrv=supports_hrv,
        ),
        "available_units": unit_options,
        "compare_units": [],
    }


def build_climate_matrix_response(
    hass: HomeAssistant,
    *,
    language: str | None = None,
) -> ClimateMatrixPayload:
    """Build compact multi-room live climate comparison rows strictly from memory."""

    lang = normalize_language(language or hass.config.language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(hass)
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

    entry_entities = er.async_entries_for_config_entry(er.async_get(hass), coordinator.entry_id)
    units: list[ClimateMatrixUnitPayload] = []
    outdoor_temps: list[float] = []
    outdoor_temp_entity_id: str | None = None

    for room in coordinator.rooms:
        state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
        room_entities = resolve_unit_entity_ids(
            hass, coordinator.entry_id, room.key, entries=entry_entities
        )
        available = coordinator.last_update_success and coordinator.room_available(room.key)
        level_source: LevelSourceKind | None = (
            coordinator.level_source(room.key) if available else None
        )
        supply, extract = _unit_live_flows(coordinator, room.key, available)
        operation_mode, _preset_mode, intensive_active = _resolved_live_mode(
            coordinator,
            room.key,
            state,
            available=available,
            supply=supply,
            extract=extract,
            level_source=level_source,
        )
        flow_ok = available and coordinator.read_group_available(room.key, "flow")
        status_ok = available and coordinator.read_group_available(room.key, "status")
        temp_ok = available and coordinator.read_group_available(room.key, "temperature")
        aq_ok = available and coordinator.read_group_available(room.key, "air_quality")

        supports_humidity = room.profile in HUMIDITY_PROFILES
        supports_co2 = room.profile in CO2_PROFILES
        supports_voc = room.profile in VOC_PROFILES
        supports_hrv = _room_has_entity(room, "heat_recovery_efficiency")

        if temp_ok and supports_humidity and state.outdoor_air_temperature is not None:
            outdoor_temps.append(state.outdoor_air_temperature)
            if outdoor_temp_entity_id is None:
                outdoor_temp_entity_id = room_entities.get("outdoor_air_temperature")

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

        abs_hum_extract: float | None = None
        abs_hum_supply: float | None = None
        dehum: bool | None = None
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

        units.append(
            {
                "key": room.key,
                "name": coordinator.unit_display_name(room),
                "profile": room.profile,
                "profile_label": profile_label(room.profile),
                "available": available,
                "operation_mode": operation_mode,
                "intensive_active": intensive_active,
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
                "absolute_humidity_extract_air": abs_hum_extract,
                "absolute_humidity_supply_air": abs_hum_supply,
                "dehumidification_possible": dehum,
                "co2_extract_air": state.co2_extract_air if aq_ok and supports_co2 else None,
                "voc_supply_air": state.voc_supply_air if aq_ok and supports_voc else None,
                "voc_extract_air": (
                    state.voc_extract_air
                    if aq_ok and supports_voc and "voc_extract_air" in room_entities
                    else None
                ),
                "heat_recovery_efficiency": hrv_eff,
                "heat_recovery_power_w": _optional_room_thermal_power(
                    hass,
                    room_entities,
                    "heat_recovery_power",
                    temp_ok=temp_ok,
                    flow_ok=flow_ok,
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

    avg_outdoor_temp = round(sum(outdoor_temps) / len(outdoor_temps), 1) if outdoor_temps else None
    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "outdoor_air_temperature": avg_outdoor_temp,
        "outdoor_temperature_entity_id": (
            outdoor_temp_entity_id if avg_outdoor_temp is not None else None
        ),
        "units": units,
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
    lang: str,
    secret: str,
    include_errors: bool = True,
) -> SettingFieldPayload:
    min_val, max_val, step = CONTROL_SETTING_LIMITS[key]
    entity_id = entities.get(key)
    raw_val: int | None = getattr(state, key, None) if ctrl_ok else None
    write_status, write_detail = _setting_write_status(
        coordinator,
        room_key,
        f"{CONTROL_SETTING_WRITE_PREFIX}{key}",
        lang=lang,
        secret=secret,
        unit=unit,
        include_errors=include_errors,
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
    *,
    available: bool,
    lang: str,
    secret: str,
    include_errors: bool = True,
) -> SettingFieldPayload:
    min_val, max_val, step = EXTERNAL_INPUT_LIMITS[key]
    entity_id = entities.get(key)
    enabled = entity_id is not None
    # Strictly opt-in: only inspect cached value when the entity is enabled and unit available.
    value = coordinator.external_input_value(room_key, key) if (enabled and available) else None
    write_status, write_detail = (
        _setting_write_status(
            coordinator,
            room_key,
            f"{EXTERNAL_INPUT_WRITE_PREFIX}{key}",
            lang=lang,
            secret=secret,
            unit=unit,
            include_errors=include_errors,
        )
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
    is_admin: bool = True,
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
            "operation_mode": None,
            "control_settings_available": False,
            "supports_humidity_control": False,
            "supports_co2_control": False,
            "humidity_extract_air": None,
            "co2_extract_air": None,
            "humidity_settings": [],
            "co2_settings": [],
            "external_input_enabled": False,
            "external_input_settings": [],
            "entities": {},
        }

    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    entities = resolve_unit_entity_ids(hass, coordinator.entry_id, room.key)
    device_id = _unit_device_id(hass, coordinator.entry_id, room.key)
    available = coordinator.last_update_success and coordinator.room_available(room.key)
    aq_ok = available and coordinator.read_group_available(room.key, "air_quality")
    ctrl_ok = available and coordinator.read_group_available(room.key, "control_settings")
    flow_ctrl_fresh = available and coordinator.read_group_fresh(room.key, "flow_control")

    supports_humidity = room.profile in HUMIDITY_PROFILES
    supports_co2 = room.profile in CO2_PROFILES

    secret = _entry_secret(hass, coordinator.entry_id)
    humidity_fields = (
        [
            _build_control_setting_field(
                coordinator,
                room.key,
                state,
                entities,
                key,
                unit_label,
                ctrl_ok=ctrl_ok,
                lang=lang,
                secret=secret,
                include_errors=is_admin,
            )
            for key, unit_label in _HUMIDITY_CONTROL_FIELDS
        ]
        if supports_humidity
        else []
    )
    co2_fields = (
        [
            _build_control_setting_field(
                coordinator,
                room.key,
                state,
                entities,
                key,
                unit_label,
                ctrl_ok=ctrl_ok,
                lang=lang,
                secret=secret,
                include_errors=is_admin,
            )
            for key, unit_label in _CO2_CONTROL_FIELDS
        ]
        if supports_co2
        else []
    )
    ext_fields = [
        _build_external_input_field(
            coordinator,
            room.key,
            entities,
            key,
            unit_label,
            available=available,
            lang=lang,
            secret=secret,
            include_errors=is_admin,
        )
        for key, unit_label in _EXTERNAL_INPUT_FIELDS
    ]

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "unit_key": room.key,
        "device_id": device_id,
        "device_url": f"/config/devices/device/{device_id}" if is_admin and device_id else None,
        "name": coordinator.unit_display_name(room),
        "profile": room.profile,
        "profile_label": profile_label(room.profile),
        "max_airflow": profile_max_airflow(room.profile),
        "available": available,
        "operation_mode": state.operation_mode if flow_ctrl_fresh else None,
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
        "entities": {
            key: entities[key]
            for key in (
                "connectivity",
                "operation_mode",
                "humidity_extract_air",
                "co2_extract_air",
            )
            if key in entities
        },
    }


_WRITE_SEVERITY_ORDER: dict[WriteStatusKind, int] = {
    "failed": 0,
    "mismatch": 1,
    "unconfirmed": 2,
    "pending": 3,
    "unverifiable": 4,
    "confirmed": 5,
    "superseded": 6,
}

_CUMULATIVE_ENTITY_KEYS: tuple[tuple[str, str], ...] = (
    ("modbus_attempts_total", "gateway_modbus_attempts_total"),
    ("modbus_failures_total", "gateway_modbus_failures_total"),
    ("link_recycles_total", "gateway_link_recycles_total"),
    ("failed_read_groups_total", "gateway_failed_read_groups_total"),
    ("write_issues_total", "gateway_write_issues_total"),
)

_INTEGRATION_URL = f"/config/integrations/integration/{DOMAIN}"
_REPAIRS_URL = "/config/repairs"


def _empty_cumulative_payload() -> SystemHealthCumulativeCountersPayload:
    return {
        "any_enabled": False,
        "period_started_at": None,
        "modbus_attempts_total": None,
        "modbus_failures_total": None,
        "link_recycles_total": None,
        "failed_read_groups_total": None,
        "write_issues_total": None,
        "reset_button_entity_id": None,
        "entities": {},
    }


def _connection_kind(hass: HomeAssistant, entry_id: str) -> ConnectionKind:
    entry = hass.config_entries.async_get_entry(entry_id)
    raw = entry.data.get(CONF_CONNECTION_TYPE, CONNECTION_SERIAL) if entry is not None else None
    if raw == CONNECTION_RTU_OVER_TCP:
        return "rtu_over_tcp"
    if raw == CONNECTION_MODBUS_TCP:
        return "modbus_tcp"
    return "serial"


def _entry_secret(hass: HomeAssistant, entry_id: str) -> str:
    entry = hass.config_entries.async_get_entry(entry_id)
    return connection_secret(entry.data) if entry is not None else ""


def _optional_room_read_available(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    entity_key: str,
    *,
    requires_room_available: bool,
) -> bool:
    if not coordinator.last_update_success:
        return False
    if requires_room_available and not coordinator.room_available(room_key):
        return False
    group = coordinator.read_group_for_entity(entity_key)
    return group is not None and coordinator.read_group_available(room_key, group)


def _filter_sort_key(item: FilterMaintenanceItemPayload) -> tuple[int, int, str, str]:
    days = item["days_until_filter_change"]
    if item["filter_change_due"] is True or (days is not None and days <= 0):
        return (0, 0, item["name"].lower(), item["unit_key"])
    if days is not None:
        return (1, days, item["name"].lower(), item["unit_key"])
    return (2, 0, item["name"].lower(), item["unit_key"])


def _build_unit_read_groups_and_writes(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    *,
    lang: str,
    secret: str,
    include_errors: bool = True,
) -> tuple[list[SystemHealthReadGroupPayload], list[SystemHealthWriteItemPayload]]:
    attrs = coordinator.data_health_attributes(room_key)
    read_groups: list[SystemHealthReadGroupPayload] = []
    recent_writes: list[SystemHealthWriteItemPayload] = []

    for key, details in attrs.items():
        if key == "writes":
            for write_key, raw_entry in details.items():
                if not isinstance(raw_entry, dict):
                    continue
                raw_status = raw_entry.get("status")
                mapped = _WRITE_STATUS_MAP.get(raw_status) if isinstance(raw_status, str) else None
                if mapped is None:
                    continue
                setting_key = write_key.removeprefix(CONTROL_SETTING_WRITE_PREFIX).removeprefix(
                    EXTERNAL_INPUT_WRITE_PREFIX
                )
                write_detail = _write_status_detail(
                    raw_entry,
                    mapped,
                    lang=lang,
                    secret=secret,
                    unit=_SETTING_UNIT_BY_KEY.get(setting_key, ""),
                    include_errors=include_errors,
                )
                raw_time = raw_entry.get("completed_at") or raw_entry.get("started_at")
                recent_writes.append(
                    {
                        "write_key": write_key,
                        "status": mapped,
                        "last_error": write_detail,
                        "completed_at": raw_time if isinstance(raw_time, str) else None,
                    }
                )
            continue

        stale_raw = details.get("stale")
        failures_raw = details.get("consecutive_failures")
        last_ok = details.get("last_successful_read")
        last_att = details.get("last_attempt")
        last_err = details.get("last_error") if include_errors else None
        read_groups.append(
            {
                "group": key,
                "stale": stale_raw if isinstance(stale_raw, bool) else None,
                "consecutive_failures": (
                    failures_raw
                    if isinstance(failures_raw, int) and not isinstance(failures_raw, bool)
                    else 0
                ),
                "last_successful_read": last_ok if isinstance(last_ok, str) else None,
                "last_attempt": last_att if isinstance(last_att, str) else None,
                "last_error": last_err if isinstance(last_err, str) and last_err else None,
            }
        )

    recent_writes.sort(key=lambda item: (_WRITE_SEVERITY_ORDER[item["status"]], item["write_key"]))
    return read_groups, recent_writes


def _build_cumulative_payload(
    coordinator: MeltemDataUpdateCoordinator,
    gw_entities: dict[str, str],
    *,
    is_admin: bool = True,
) -> SystemHealthCumulativeCountersPayload:
    cumulative = getattr(coordinator, "cumulative_diagnostics", None)
    cum = cumulative if isinstance(cumulative, CumulativeDiagnostics) else None
    reset_entity = gw_entities.get("gateway_reset_diagnostics") if is_admin else None
    enabled_entities: dict[str, str] = {}
    values: dict[str, int | None] = {}

    for field_name, entity_key in _CUMULATIVE_ENTITY_KEYS:
        entity_id = gw_entities.get(entity_key)
        if entity_id is not None:
            enabled_entities[entity_key] = entity_id
            values[field_name] = cum.sensor_value(entity_key) if cum is not None else None
        else:
            values[field_name] = None

    if reset_entity is not None:
        enabled_entities["gateway_reset_diagnostics"] = reset_entity

    any_enabled = bool(enabled_entities)
    return {
        "any_enabled": any_enabled,
        "period_started_at": cum.period_started_at if any_enabled and cum is not None else None,
        "modbus_attempts_total": values["modbus_attempts_total"],
        "modbus_failures_total": values["modbus_failures_total"],
        "link_recycles_total": values["link_recycles_total"],
        "failed_read_groups_total": values["failed_read_groups_total"],
        "write_issues_total": values["write_issues_total"],
        "reset_button_entity_id": reset_entity,
        "entities": enabled_entities,
    }


def build_filter_maintenance_response(
    hass: HomeAssistant,
    *,
    language: str | None = None,
) -> FilterMaintenancePayload:
    """Build urgency-sorted filter countdowns and opt-in hours strictly from memory."""

    lang = normalize_language(language or hass.config.language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(hass)
    if coordinator is None:
        return {
            "found": False,
            "language": lang,
            "server_now_utc": now_iso,
            "entry_id": None,
            "filters": [],
        }

    entry_entities = er.async_entries_for_config_entry(er.async_get(hass), coordinator.entry_id)
    filters: list[FilterMaintenanceItemPayload] = []

    for room in coordinator.rooms:
        state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
        room_entities = resolve_unit_entity_ids(
            hass, coordinator.entry_id, room.key, entries=entry_entities
        )
        nav_path = room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave)
        display_name = coordinator.unit_display_name(room)
        prof_label = profile_label(room.profile)
        available = coordinator.last_update_success and coordinator.room_available(room.key)
        filter_ok = available and coordinator.read_group_available(room.key, "filter")
        op_hours = (
            state.operating_hours
            if "operating_hours" in room_entities
            and _optional_room_read_available(
                coordinator, room.key, "operating_hours", requires_room_available=True
            )
            else None
        )
        fan_hours = (
            state.fan_motor_hours
            if "fan_motor_hours" in room_entities
            and _optional_room_read_available(
                coordinator, room.key, "fan_motor_hours", requires_room_available=True
            )
            else None
        )
        filters.append(
            {
                "unit_key": room.key,
                "name": display_name,
                "profile_label": prof_label,
                "available": available,
                "filter_change_due": state.filter_change_due if filter_ok else None,
                "days_until_filter_change": state.days_until_filter_change if filter_ok else None,
                "operating_hours": op_hours,
                "fan_motor_hours": fan_hours,
                "filter_entity_id": room_entities.get("filter_change_due"),
                "days_entity_id": room_entities.get("days_until_filter_change"),
                "operating_hours_entity_id": room_entities.get("operating_hours"),
                "fan_motor_hours_entity_id": room_entities.get("fan_motor_hours"),
                "navigation_path": nav_path,
            }
        )

    filters.sort(key=_filter_sort_key)
    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "filters": filters,
    }


def build_system_health_response(
    hass: HomeAssistant,
    *,
    language: str | None = None,
    is_admin: bool = True,
) -> SystemHealthPayload:
    """Build gateway link telemetry, unit read/write health, and cumulative stats from memory."""

    lang = normalize_language(language or hass.config.language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(hass)
    if coordinator is None:
        return {
            "found": False,
            "language": lang,
            "server_now_utc": now_iso,
            "entry_id": None,
            "gateway": None,
            "units": [],
            "cumulative": _empty_cumulative_payload(),
            "integration_url": _INTEGRATION_URL if is_admin else None,
            "repairs_url": _REPAIRS_URL if is_admin else None,
        }

    secret = _entry_secret(hass, coordinator.entry_id)
    entry_entities = er.async_entries_for_config_entry(er.async_get(hass), coordinator.entry_id)
    gw_entities = resolve_gateway_entity_ids(hass, coordinator.entry_id, entries=entry_entities)
    gw_device_id = coordinator.gateway_device_id
    transport = coordinator.client.transport_diagnostics()

    raw_ts = transport.get("last_answer_timestamp")
    last_answer_iso = (
        datetime.fromtimestamp(raw_ts, tz=UTC).isoformat()
        if isinstance(raw_ts, (int, float)) and math.isfinite(raw_ts)
        else None
    )
    raw_resp_ms = transport.get("mean_response_time_ms")
    mean_response_ms = (
        round(float(raw_resp_ms), 1)
        if isinstance(raw_resp_ms, (int, float)) and math.isfinite(raw_resp_ms)
        else None
    )
    raw_rate = transport.get("request_success_rate")
    success_rate = (
        round(float(raw_rate), 1)
        if isinstance(raw_rate, (int, float)) and math.isfinite(raw_rate)
        else None
    )
    raw_samples = transport.get("request_sample_count")
    sample_count = (
        raw_samples if isinstance(raw_samples, int) and not isinstance(raw_samples, bool) else 0
    )
    raw_timeouts = transport.get("consecutive_timeouts")
    consecutive_timeouts = (
        raw_timeouts if isinstance(raw_timeouts, int) and not isinstance(raw_timeouts, bool) else 0
    )
    raw_recycles = transport.get("link_recycles")
    link_recycles = (
        raw_recycles if isinstance(raw_recycles, int) and not isinstance(raw_recycles, bool) else 0
    )

    # Strictly opt-in gateway observations: inspect cached values only if entity is enabled.
    reported_devices: int | None = None
    if "gateway_connected_devices" in gw_entities:
        raw_count = coordinator.optional_gateway_value("connected_devices")
        if isinstance(raw_count, int) and not isinstance(raw_count, bool):
            reported_devices = raw_count

    uptime_days: float | None = None
    if "gateway_uptime" in gw_entities:
        raw_uptime = coordinator.optional_gateway_value("uptime")
        if isinstance(raw_uptime, int) and not isinstance(raw_uptime, bool):
            uptime_days = round(raw_uptime / 86_400, 1)

    rf_load_current: float | None = None
    rf_messages_current: int | None = None
    rf_stats = coordinator.optional_gateway_value("rf_statistics")
    if isinstance(rf_stats, GatewayRfStatistics):
        if "gateway_rf_load_current_hour" in gw_entities and rf_stats.load_current_hour is not None:
            rf_load_current = round(float(rf_stats.load_current_hour), 2)
        if "gateway_rf_messages_current_hour" in gw_entities:
            rf_messages_current = rf_stats.messages_current_hour

    last_job_err = coordinator.last_job_error
    redacted_job_err = (
        redact_error(str(last_job_err), secret) if is_admin and last_job_err is not None else None
    )
    raw_backoff = coordinator.backoff_seconds
    backoff_s = (
        round(float(raw_backoff), 1)
        if isinstance(raw_backoff, (int, float)) and math.isfinite(raw_backoff)
        else None
    )

    last_room_errors = coordinator.last_room_errors
    units: list[SystemHealthUnitPayload] = []
    available_count = 0

    for room in coordinator.rooms:
        state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
        room_entities = resolve_unit_entity_ids(
            hass, coordinator.entry_id, room.key, entries=entry_entities
        )
        device_id = _unit_device_id(hass, coordinator.entry_id, room.key)
        nav_path = room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave)
        display_name = coordinator.unit_display_name(room)
        prof_label = profile_label(room.profile)
        available = coordinator.last_update_success and coordinator.room_available(room.key)
        if available:
            available_count += 1

        read_groups, recent_writes = _build_unit_read_groups_and_writes(
            coordinator,
            room.key,
            lang=lang,
            secret=secret,
            include_errors=is_admin,
        )
        status_ok = available and coordinator.read_group_available(room.key, "status")
        last_update_dt = coordinator.last_successful_room_update(room.key)
        room_err = last_room_errors.get(room.key)
        rf_signal = (
            state.rf_signal_strength
            if "rf_signal_strength" in room_entities
            and _optional_room_read_available(
                coordinator, room.key, "rf_signal_strength", requires_room_available=False
            )
            else None
        )
        rf_age = (
            state.rf_last_seen_age_seconds
            if "rf_last_seen_age_seconds" in room_entities
            and _optional_room_read_available(
                coordinator, room.key, "rf_last_seen_age_seconds", requires_room_available=False
            )
            else None
        )
        rf_comm = (
            state.rf_comm_status
            if "rf_comm_status" in room_entities
            and _optional_room_read_available(
                coordinator, room.key, "rf_comm_status", requires_room_available=True
            )
            else None
        )
        dev_fault = (
            state.device_fault
            if "device_fault" in room_entities
            and _optional_room_read_available(
                coordinator, room.key, "device_fault", requires_room_available=False
            )
            else None
        )
        val_err = (
            state.value_error_status
            if "value_error_status" in room_entities
            and _optional_room_read_available(
                coordinator, room.key, "value_error_status", requires_room_available=False
            )
            else None
        )

        units.append(
            {
                "key": room.key,
                "name": display_name,
                "profile": room.profile,
                "profile_label": prof_label,
                "slave": room.slave,
                "device_id": device_id,
                "device_url": (
                    f"/config/devices/device/{device_id}" if is_admin and device_id else None
                ),
                "navigation_path": nav_path,
                "available": available,
                "connectivity": coordinator.room_connectivity(room.key),
                "data_health_stale": coordinator.data_health_stale(room.key),
                "last_successful_update": (
                    last_update_dt.isoformat() if last_update_dt is not None else None
                ),
                "last_room_error": (
                    redact_error(room_err.message, secret)
                    if is_admin and room_err is not None
                    else None
                ),
                "last_room_error_at": (
                    room_err.at.isoformat() if is_admin and room_err is not None else None
                ),
                "rf_signal_strength": rf_signal,
                "rf_last_seen_age_seconds": rf_age,
                "rf_comm_status": rf_comm,
                "error_status": state.error_status if status_ok else None,
                "device_fault": dev_fault,
                "value_error_status": val_err,
                "read_groups": read_groups,
                "recent_writes": recent_writes,
                "entities": {
                    key: room_entities[key]
                    for key in (
                        "connectivity",
                        "data_health",
                        "last_successful_update",
                        "error_status",
                        "rf_signal_strength",
                        "rf_last_seen_age_seconds",
                        "rf_comm_status",
                        "device_fault",
                        "value_error_status",
                    )
                    if key in room_entities
                },
            }
        )

    gateway_payload: SystemHealthGatewayPayload = {
        "connected": _gateway_connected(coordinator),
        "connection_type": _connection_kind(hass, coordinator.entry_id),
        "configured_unit_count": len(coordinator.rooms),
        "available_unit_count": available_count,
        "reported_device_count": reported_devices,
        "mean_response_time_ms": mean_response_ms,
        "request_success_rate": success_rate,
        "request_sample_count": sample_count,
        "last_answer_iso": last_answer_iso,
        "consecutive_timeouts": consecutive_timeouts,
        "link_recycles": link_recycles,
        "backoff_seconds": backoff_s,
        "last_job_error": redacted_job_err,
        "uptime_days": uptime_days,
        "rf_load_current_hour": rf_load_current,
        "rf_messages_current_hour": rf_messages_current,
        "device_url": (
            f"/config/devices/device/{gw_device_id}" if is_admin and gw_device_id else None
        ),
        "entities": {
            key: gw_entities[key]
            for key in (
                "gateway_connectivity",
                "gateway_connected_devices",
                "gateway_response_time",
                "gateway_success_rate",
                "gateway_last_answer",
                "gateway_uptime",
                "gateway_rf_load_current_hour",
                "gateway_rf_messages_current_hour",
            )
            if key in gw_entities
        },
    }

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "gateway": gateway_payload,
        "units": units,
        "cumulative": _build_cumulative_payload(coordinator, gw_entities, is_admin=is_admin),
        "integration_url": _INTEGRATION_URL if is_admin else None,
        "repairs_url": _REPAIRS_URL if is_admin else None,
    }


def opt_str(value: Any) -> str | None:
    """Normalize an optional string WebSocket parameter."""

    if not isinstance(value, str):
        return None
    stripped = value.strip()
    return stripped or None
