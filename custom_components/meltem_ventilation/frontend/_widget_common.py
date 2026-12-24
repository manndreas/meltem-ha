"""Shared registry, climate, write-status, and alert helpers for Meltem WS widget builders."""

from __future__ import annotations

import math
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from homeassistant.const import UnitOfEnergy, UnitOfPower
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from homeassistant.util import slugify
from homeassistant.util.unit_conversion import EnergyConverter, PowerConverter

from ..const import (
    CO2_PROFILES,
    DOMAIN,
    ENTITY_DOMAIN_BY_KEY,
    EXTERNAL_INPUT_REGISTERS,
    GATEWAY_ENTITY_DOMAIN_BY_KEY,
    HUMIDITY_PROFILES,
    LEVEL_SOURCE_PENDING,
    OPERATION_MODE_AUTOMATIC,
    OPERATION_MODE_CO2_CONTROL,
    OPERATION_MODE_HUMIDITY_CONTROL,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_OFF,
    OPERATION_MODE_UNBALANCED,
    PRESET_MODE_INACTIVE,
    VOC_PROFILES,
    WRITE_HEALTH_RETENTION_SECONDS,
)
from ..diagnostics import connection_secret, redact_error
from ..environment import (
    dehumidification_possible,
    room_heat_loss_power,
    room_heat_recovery_efficiency,
    room_heat_recovery_efficiency_status,
    room_heat_recovery_power,
)
from ..i18n import t
from ..identifiers import gateway_entity_unique_id
from ..models import (
    EMPTY_ROOM_STATE,
    RoomConfig,
    RoomState,
    room_has_entity,
    sensor_control_options,
)
from ..units import loaded_coordinator
from .schemas import (
    ActiveCrossVentilationPayload,
    AlertItemPayload,
    AlertSeverity,
    LevelSourceKind,
    WriteStatusKind,
)

if TYPE_CHECKING:
    from ..coordinator import MeltemDataUpdateCoordinator

WRITE_STATUS_MAP: dict[str, WriteStatusKind] = {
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

WRITE_ISSUE_STATUSES: frozenset[WriteStatusKind] = frozenset({"failed", "mismatch", "unconfirmed"})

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


@dataclass(frozen=True, slots=True)
class EntryEntityIndex:
    """Single-pass registry lookup for one config entry's gateway and room entities."""

    gateway: dict[str, str]
    units: dict[str, dict[str, str]]
    unit_device_ids: dict[str, str | None]


@dataclass(frozen=True, slots=True)
class RoomCapabilities:
    """Profile-derived climate and sensor capabilities for one room."""

    humidity: bool
    co2: bool
    voc: bool
    hrv: bool

    @classmethod
    def for_room(cls, room: RoomConfig) -> RoomCapabilities:
        """Build capabilities from a room's profile and supported entities."""

        return cls(
            humidity=room.profile in HUMIDITY_PROFILES,
            co2=room.profile in CO2_PROFILES,
            voc=room.profile in VOC_PROFILES,
            hrv=room_has_entity(room, "heat_recovery_efficiency"),
        )


@dataclass(frozen=True, slots=True)
class RoomClimateSnapshot:
    """Gated in-memory climate, air-quality, and HRV readings for one room."""

    caps: RoomCapabilities
    flow_ok: bool
    temp_ok: bool
    aq_ok: bool
    extract_air_temperature: float | None
    supply_air_temperature: float | None
    outdoor_air_temperature: float | None
    exhaust_temperature: float | None
    humidity_extract_air: int | None
    humidity_supply_air: int | None
    absolute_humidity_extract_air: float | None
    absolute_humidity_supply_air: float | None
    dehumidification_possible: bool | None
    co2_extract_air: int | None
    voc_supply_air: int | None
    voc_extract_air: int | None
    heat_recovery_efficiency: float | None
    heat_recovery_status: str | None


def round_opt(value: float | None, ndigits: int = 1) -> float | None:
    """Round an optional float value when present."""

    return round(value, ndigits) if value is not None else None


def float_opt(value: int | float | None) -> float | None:
    """Convert an optional numeric value to float when present."""

    return float(value) if value is not None else None


def opt_int(value: object, default: int = 0) -> int:
    """Return ``value`` if it is a non-bool ``int``, else ``default``."""

    return value if isinstance(value, int) and not isinstance(value, bool) else default


def opt_int_or_none(value: object) -> int | None:
    """Return ``value`` if it is a non-bool ``int``, else ``None``."""

    return value if isinstance(value, int) and not isinstance(value, bool) else None


def opt_finite_round(value: object, ndigits: int = 1) -> float | None:
    """Return ``round(float(value), ndigits)`` for finite non-bool numbers, else ``None``."""

    if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value):
        return round(float(value), ndigits)
    return None


def avg_outdoor_temp(outdoor_temps: Sequence[float]) -> float | None:
    """Return the mean outdoor temperature rounded to 0.1 °C, or ``None`` when empty."""

    return round(sum(outdoor_temps) / len(outdoor_temps), 1) if outdoor_temps else None


def opt_str(value: Any) -> str | None:
    """Normalize an optional string WebSocket parameter."""

    if not isinstance(value, str):
        return None
    stripped = value.strip()
    return stripped or None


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
        if (coordinator := loaded_coordinator(entry)) is not None:
            return coordinator
    return None


def _entry_candidate_rooms(
    device_id: str | None,
    all_rooms: list[str],
    rooms_by_device_id: dict[str, list[str]],
    deviceless_rooms: list[str],
) -> list[str]:
    if device_id is None:
        return all_rooms
    matched = rooms_by_device_id.get(device_id)
    if matched is None:
        return deviceless_rooms
    return [*matched, *deviceless_rooms]


def resolve_entry_entity_index(
    hass: HomeAssistant,
    entry_id: str,
    room_keys: Iterable[str],
    *,
    entries: Iterable[er.RegistryEntry] | None = None,
) -> EntryEntityIndex:
    """Resolve gateway and all room entity mappings in a single entity-registry pass."""

    dev_reg = dr.async_get(hass)
    gateway_dev = dev_reg.async_get_device_by_identifier((DOMAIN, entry_id), entry_id)
    gateway_device_id = gateway_dev.id if gateway_dev is not None else None

    keys = list(room_keys)
    units: dict[str, dict[str, str]] = {key: {} for key in keys}
    unit_device_ids: dict[str, str | None] = {}
    room_prefixes: dict[str, str] = {}
    rooms_by_device_id: dict[str, list[str]] = {}
    deviceless_rooms: list[str] = []

    for key in keys:
        dev = dev_reg.async_get_device_by_identifier((DOMAIN, key), entry_id)
        dev_id = dev.id if dev is not None else None
        unit_device_ids[key] = dev_id
        room_prefixes[key] = f"{key}_"
        if dev_id is None:
            deviceless_rooms.append(key)
        else:
            rooms_by_device_id.setdefault(dev_id, []).append(key)

    entry_prefix = gateway_entity_unique_id(entry_id, "")
    registry_entries = (
        entries
        if entries is not None
        else er.async_entries_for_config_entry(er.async_get(hass), entry_id)
    )
    gateway: dict[str, str] = {}
    for entry in registry_entries:
        if entry.disabled_by is not None or not entry.unique_id.startswith(entry_prefix):
            continue
        tail = entry.unique_id.removeprefix(entry_prefix)
        if tail in GATEWAY_ENTITY_DOMAIN_BY_KEY and (
            gateway_device_id is None or entry.device_id in (None, gateway_device_id)
        ):
            gateway[tail] = entry.entity_id
        for room_key in _entry_candidate_rooms(
            entry.device_id, keys, rooms_by_device_id, deviceless_rooms
        ):
            room_prefix = room_prefixes[room_key]
            if not tail.startswith(room_prefix):
                continue
            object_key = tail.removeprefix(room_prefix)
            if object_key in ENTITY_DOMAIN_BY_KEY:
                units[room_key][object_key] = entry.entity_id

    return EntryEntityIndex(
        gateway=gateway,
        units=units,
        unit_device_ids=unit_device_ids,
    )


def resolve_unit_entity_ids(
    hass: HomeAssistant,
    entry_id: str,
    room_key: str,
    *,
    entries: Iterable[er.RegistryEntry] | None = None,
) -> dict[str, str]:
    """Return enabled ``{entity_key: entity_id}`` mappings for one room."""

    return resolve_entry_entity_index(hass, entry_id, (room_key,), entries=entries).units[room_key]


def has_enabled_external_input_entities(
    hass: HomeAssistant,
    entry_id: str,
    room_key: str,
) -> bool:
    """Return True if at least one optional external-input number entity is enabled for ``room_key``."""

    entities = resolve_unit_entity_ids(hass, entry_id, room_key)
    return any(key in entities for key in EXTERNAL_INPUT_REGISTERS)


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


def entry_secret(hass: HomeAssistant, entry_id: str) -> str:
    """Return the connection secret used to redact sensitive details for ``entry_id``."""

    entry = hass.config_entries.async_get_entry(entry_id)
    return connection_secret(entry.data) if entry is not None else ""


def state_float(
    hass: HomeAssistant,
    entity_id: str | None,
    *,
    power_unit: bool = False,
    energy_unit: bool = False,
) -> float | None:
    """Read a finite float state from HA, converting display power/energy units back to W/kWh."""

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


def room_climate_snapshot(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    state: RoomState,
    entities: Mapping[str, str],
    *,
    available: bool,
    caps: RoomCapabilities | None = None,
) -> RoomClimateSnapshot:
    """Collect gated in-memory climate, air-quality, and HRV values for one room."""

    resolved_caps = caps if caps is not None else RoomCapabilities.for_room(room)
    flow_ok = available and coordinator.read_group_available(room.key, "flow")
    temp_ok = available and coordinator.read_group_available(room.key, "temperature")
    aq_ok = available and coordinator.read_group_available(room.key, "air_quality")

    hum_temp_ok = resolved_caps.humidity and temp_ok
    hum_aq_ok = resolved_caps.humidity and aq_ok
    hum_both_ok = hum_temp_ok and aq_ok

    hrv_eff: float | None = None
    hrv_status: str | None = None
    if resolved_caps.hrv:
        if temp_ok and flow_ok:
            hrv_eff = round_opt(room_heat_recovery_efficiency(state))
            hrv_status = room_heat_recovery_efficiency_status(state)
        elif available:
            hrv_status = "missing_readings"

    return RoomClimateSnapshot(
        caps=resolved_caps,
        flow_ok=flow_ok,
        temp_ok=temp_ok,
        aq_ok=aq_ok,
        extract_air_temperature=round_opt(state.extract_air_temperature) if hum_temp_ok else None,
        supply_air_temperature=round_opt(state.supply_air_temperature) if hum_temp_ok else None,
        outdoor_air_temperature=round_opt(state.outdoor_air_temperature) if hum_temp_ok else None,
        exhaust_temperature=round_opt(state.exhaust_temperature) if temp_ok else None,
        humidity_extract_air=state.humidity_extract_air if hum_aq_ok else None,
        humidity_supply_air=state.humidity_supply_air if hum_aq_ok else None,
        absolute_humidity_extract_air=(
            round_opt(state.absolute_humidity_extract_air) if hum_both_ok else None
        ),
        absolute_humidity_supply_air=(
            round_opt(state.absolute_humidity_supply_air) if hum_both_ok else None
        ),
        dehumidification_possible=(
            dehumidification_possible(
                state.absolute_humidity_extract_air,
                state.absolute_humidity_supply_air,
            )
            if hum_both_ok
            else None
        ),
        co2_extract_air=state.co2_extract_air if aq_ok and resolved_caps.co2 else None,
        voc_supply_air=state.voc_supply_air if aq_ok and resolved_caps.voc else None,
        voc_extract_air=(
            state.voc_extract_air
            if aq_ok and resolved_caps.voc and "voc_extract_air" in entities
            else None
        ),
        heat_recovery_efficiency=hrv_eff,
        heat_recovery_status=hrv_status,
    )


def optional_room_thermal_power(
    hass: HomeAssistant,
    entities: Mapping[str, str],
    entity_key: str,
    *,
    temp_ok: bool,
    flow_ok: bool,
    state: RoomState,
    is_loss: bool,
) -> float | None:
    """Return optional per-room thermal power only when that entity is enabled."""

    entity_id = entities.get(entity_key)
    if entity_id is None or not (temp_ok and flow_ok):
        return None
    if (from_state := state_float(hass, entity_id, power_unit=True)) is not None:
        return round(from_state, 1)
    power_fn = room_heat_loss_power if is_loss else room_heat_recovery_power
    return round_opt(power_fn(state))


def optional_house_thermal_power(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    gw_entities: Mapping[str, str],
    entity_key: str,
    *,
    is_loss: bool,
) -> float | None:
    """Return optional house thermal power only when the gateway entity is enabled."""

    entity_id = gw_entities.get(entity_key)
    if entity_id is None or not coordinator.last_update_success:
        return None
    if (from_state := state_float(hass, entity_id, power_unit=True)) is not None:
        return round(from_state, 1)
    room_key_needed = "heat_loss_power" if is_loss else "heat_recovery_power"
    power_fn = room_heat_loss_power if is_loss else room_heat_recovery_power
    total = 0.0
    count = 0
    for room in coordinator.rooms:
        if not room_has_entity(room, room_key_needed):
            continue
        state = coordinator.safe_data.get(room.key)
        if (
            state is None
            or not coordinator.room_available(room.key)
            or not coordinator.read_group_available(room.key, "temperature")
            or not coordinator.read_group_available(room.key, "flow")
            or (value := power_fn(state)) is None
        ):
            return None
        total += value
        count += 1
    return round(total, 1) if count > 0 else None


def optional_room_read_available(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    entity_key: str,
    *,
    requires_room_available: bool,
) -> bool:
    """Return True if an optional room entity's read group is currently available."""

    if not coordinator.last_update_success:
        return False
    if requires_room_available and not coordinator.room_available(room_key):
        return False
    group = coordinator.read_group_for_entity(entity_key)
    return group is not None and coordinator.read_group_available(room_key, group)


def optional_room_value[T](
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    room_entities: Mapping[str, str],
    entity_key: str,
    value: T | None,
    *,
    requires_room_available: bool,
) -> T | None:
    """Return ``value`` only when the optional entity is enabled and its read group is available."""

    if entity_key not in room_entities or not optional_room_read_available(
        coordinator,
        room_key,
        entity_key,
        requires_room_available=requires_room_available,
    ):
        return None
    return value


def unit_sensor_mode_target(
    room: RoomConfig,
    room_entities: Mapping[str, str],
) -> tuple[str | None, str | None]:
    """Return ``(operation_mode_entity_id, default_sensor_mode)`` for sensor-capable units."""

    options = sensor_control_options(room)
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


def unit_live_flows(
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


def resolved_live_mode(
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


def empty_cross_ventilation() -> ActiveCrossVentilationPayload:
    """Return an inactive cross-ventilation summary payload."""

    return {
        "active": False,
        "supply_units": [],
        "extract_units": [],
        "supply_flow": 0,
        "extract_flow": 0,
    }


def detect_active_cross_ventilation(
    room_flows: Iterable[tuple[str, int | None, int | None]],
) -> ActiveCrossVentilationPayload:
    """Detect active opposing one-sided airflow from pre-collected ``(name, supply, extract)``."""

    supply_units: list[str] = []
    extract_units: list[str] = []
    supply_flow = 0
    extract_flow = 0
    for name, supply, extract in room_flows:
        if supply is None or extract is None:
            continue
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


def _parse_started_at(entry: Mapping[str, Any]) -> datetime | None:
    raw = entry.get("started_at")
    if not isinstance(raw, str) or not raw:
        return None
    parsed = dt_util.parse_datetime(raw)
    if parsed is None:
        return None
    return parsed if parsed.tzinfo is not None else parsed.replace(tzinfo=UTC)


def parse_write_entry(
    entry: object,
    *,
    now: datetime | None = None,
) -> tuple[WriteStatusKind, Mapping[str, Any], datetime | None] | None:
    """Parse a raw write-confirmation dict and optionally filter expired entries."""

    if not isinstance(entry, Mapping):
        return None
    raw_status = entry.get("status")
    mapped = WRITE_STATUS_MAP.get(raw_status) if isinstance(raw_status, str) else None
    if mapped is None:
        return None
    started = _parse_started_at(entry)
    if (
        now is not None
        and mapped != "pending"
        and started is not None
        and (now - started).total_seconds() > WRITE_HEALTH_RETENTION_SECONDS
    ):
        return None
    return mapped, entry, started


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


def write_status_detail(
    entry: Mapping[str, Any],
    mapped: WriteStatusKind,
    *,
    lang: str,
    secret: str,
    unit: str = "",
    include_errors: bool = True,
) -> str | None:
    """Format a user-facing, redacted write confirmation detail string."""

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


def latest_write_status(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    *,
    lang: str,
    include_errors: bool = True,
) -> tuple[WriteStatusKind | None, str | None, str | None]:
    """Return the highest-priority active write status across control keys for one room."""

    attrs = coordinator.write_confirmations.attributes(room_key)
    secret = entry_secret(hass, coordinator.entry_id)
    now = dt_util.utcnow()
    best_status: WriteStatusKind | None = None
    best_detail: str | None = None
    best_started_at: str | None = None
    best_key: tuple[int, float] | None = None
    for key in ("airflow_levels", "operation_mode", "preset_mode", "intensive"):
        parsed = parse_write_entry(attrs.get(key), now=now)
        if parsed is None:
            continue
        mapped, entry, started = parsed
        recency = -started.timestamp() if started is not None else 0.0
        candidate_key = (_WRITE_STATUS_PRIORITY[mapped], recency)
        if best_key is None or candidate_key < best_key:
            best_key = candidate_key
            best_status = mapped
            best_detail = write_status_detail(
                entry, mapped, lang=lang, secret=secret, include_errors=include_errors
            )
            raw_started = entry.get("started_at")
            best_started_at = raw_started if isinstance(raw_started, str) and raw_started else None
    return best_status, best_detail, best_started_at


def setting_write_status(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    write_key: str,
    *,
    lang: str,
    secret: str,
    unit: str = "",
    include_errors: bool = True,
) -> tuple[WriteStatusKind | None, str | None]:
    """Return the active write status and detail for one setting write key."""

    attrs = coordinator.write_confirmations.attributes(room_key)
    parsed = parse_write_entry(attrs.get(write_key), now=dt_util.utcnow())
    if parsed is None:
        return None, None
    mapped, entry, _started = parsed
    detail = write_status_detail(
        entry,
        mapped,
        lang=lang,
        secret=secret,
        unit=unit,
        include_errors=include_errors,
    )
    return mapped, detail


def unit_alerts(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    lang: str,
    entities: Mapping[str, str] | None = None,
) -> list[AlertItemPayload]:
    """Build prioritized alerts for one ventilation unit from in-memory state."""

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

    def _add(code: str, severity: AlertSeverity, entity_key: str) -> None:
        alerts.append(
            {
                "code": code,
                "severity": severity,
                "title": t(lang, f"alerts.{code}_title", unit=display_name),
                "detail": t(lang, f"alerts.{code}_detail"),
                "unit_key": room.key,
                "entity_id": resolved_entities.get(entity_key),
                "navigation_path": nav_path,
            }
        )

    offline = coordinator.room_connectivity(room.key) is False
    if offline:
        _add("unit_offline", "error", "connectivity")
    if status_ok and state.error_status is True:
        _add("unit_error", "error", "error_status")
    if (
        "device_fault" in resolved_entities
        and coordinator.last_update_success
        and coordinator.read_group_available(room.key, "device_fault")
        and state.device_fault is True
    ):
        _add("unit_device_fault", "error", "device_fault")
    if (
        "value_error_status" in resolved_entities
        and coordinator.last_update_success
        and coordinator.read_group_available(room.key, "value_error")
        and state.value_error_status is True
    ):
        _add("unit_value_error", "warning", "value_error_status")
    if not offline and coordinator.data_health_stale(room.key) is True:
        _add("unit_data_health", "warning", "data_health")
    if status_ok and state.frost_protection_active is True:
        _add("unit_frost", "warning", "frost_protection_active")
    if filter_ok and state.filter_change_due is True:
        _add("unit_filter", "warning", "filter_change_due")
    return alerts
