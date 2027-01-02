"""Shared registry, climate, write-status, and alert helpers for Meltem WS widget builders."""

from __future__ import annotations

import math
import time
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from types import MappingProxyType
from typing import TYPE_CHECKING, Final, cast

from homeassistant.const import UnitOfEnergy, UnitOfPower
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from homeassistant.util import slugify
from homeassistant.util.unit_conversion import EnergyConverter, PowerConverter

from ..coercion import is_finite_number, is_strict_int, opt_finite_round, opt_str
from ..const import (
    CO2_PROFILES,
    DOMAIN,
    ENTITY_DOMAIN_BY_KEY,
    GATEWAY_ENTITY_DOMAIN_BY_KEY,
    HUMIDITY_PROFILES,
    LEVEL_SOURCE_PENDING,
    MAX_UNIT_SLAVE,
    MIN_UNIT_SLAVE,
    OPERATION_MODE_AUTOMATIC,
    OPERATION_MODE_CO2_CONTROL,
    OPERATION_MODE_HUMIDITY_CONTROL,
    OPERATION_MODE_INTERVAL,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_NIGHT_VENTILATION,
    OPERATION_MODE_OFF,
    OPERATION_MODE_TEMPERATURE_PROGRAM,
    OPERATION_MODE_UNBALANCED,
    PRESET_MODE_INACTIVE,
    PRESET_MODE_INTENSIVE,
    VOC_PROFILES,
    LevelSource,
    WriteStatus,
)
from ..diagnostics import SecretTarget, connection_secrets, redact_error
from ..environment import (
    dehumidification_possible,
    room_dew_point,
    room_heat_loss_power,
    room_heat_recovery_efficiency,
    room_heat_recovery_efficiency_status,
    room_heat_recovery_power,
    room_mold_risk,
)
from ..gateway_pairing import (
    PAIRING_PASS_TIMEOUT_SECONDS,
    GatewayPairingRunner,
    PairingSnapshot,
    evaluate_gateway_clock,
)
from ..i18n import format_number, format_percent, normalize_language, t
from ..identifiers import (
    entry_entity_unique_id_prefix,
    gateway_identifier,
    room_entity_unique_id_prefix,
    room_identifier,
)
from ..levels import pending_operation_mode
from ..models import (
    EMPTY_ROOM_STATE,
    GatewayClockStatus,
    GatewayIdentityInfo,
    RoomConfig,
    RoomState,
    ScheduleSwitchPoint,
    WriteConfirmation,
    room_has_entity,
    sensor_control_options,
)
from ..read_health import any_group_stale, group_stale, rf_last_seen_stale
from ..self_test import SelfTestRunner
from ..units import GatewayAggregateKey, gateway_aggregate, loaded_coordinator
from ..ventilation_concept import VentilationConceptConfig, VentilationConceptEvaluation
from ..write_confirmation import confirmation_status, is_recent
from .schemas import (
    ActiveCrossVentilationPayload,
    AlertItemPayload,
    AlertSeverity,
    GatewayClockStateKind,
    GatewayPairingPayload,
    HeatRecoveryStatusKind,
    LevelSourceKind,
    MoldRiskBasis,
    MoldRiskLevel,
    ScheduleModeKind,
    ScheduleSwitchPointPayload,
    SettingUnitKind,
    WriteStatusKind,
)

if TYPE_CHECKING:
    from ..coordinator import MeltemDataUpdateCoordinator

_LEVEL_SOURCE_WIRE: Final[Mapping[LevelSource, LevelSourceKind]] = MappingProxyType(
    {
        LevelSource.PENDING: "pending",
        LevelSource.TARGET: "target",
        LevelSource.MEASURED: "measured",
    }
)

_WRITE_STATUS_WIRE: Final[Mapping[WriteStatus, WriteStatusKind]] = MappingProxyType(
    {
        WriteStatus.PENDING: "pending",
        WriteStatus.CONFIRMED: "confirmed",
        WriteStatus.MISMATCH: "mismatch",
        WriteStatus.UNCONFIRMED: "unconfirmed",
        WriteStatus.UNVERIFIABLE: "unverifiable",
        WriteStatus.FAILED: "failed",
        WriteStatus.SUPERSEDED: "superseded",
    }
)


HUMIDITY_CONTROL_FIELDS: Final[tuple[tuple[str, SettingUnitKind], ...]] = (
    ("humidity_starting_point", "%"),
    ("humidity_min_level", "%"),
    ("humidity_max_level", "%"),
)

CO2_CONTROL_FIELDS: Final[tuple[tuple[str, SettingUnitKind], ...]] = (
    ("co2_starting_point", "ppm"),
    ("co2_min_level", "%"),
    ("co2_max_level", "%"),
)

EXTERNAL_INPUT_FIELDS: Final[tuple[tuple[str, SettingUnitKind], ...]] = (
    ("external_input_level", "%"),
    ("external_input_on_delay", "min"),
    ("external_input_run_on", "min"),
)

SCHEDULE_MODE_WIRE: Final[Mapping[str, ScheduleModeKind]] = MappingProxyType(
    {
        "off": "off",
        "low": "low",
        "medium": "medium",
        "high": "high",
        "manual": "manual",
        "unbalanced": "unbalanced",
        "humidity_control": "humidity_control",
        "co2_control": "co2_control",
        "automatic": "automatic",
    }
)


@dataclass(frozen=True, slots=True)
class GatewayIdentityFields:
    """Cached gateway product identity metadata."""

    model_id: str | None
    sw_version: str | None
    sw_build_date: str | None


def gateway_identity_fields(
    coordinator: MeltemDataUpdateCoordinator,
) -> GatewayIdentityFields:
    """Extract cached gateway model, firmware version, and build date metadata."""

    raw_identity = getattr(coordinator, "gateway_identity", None)
    identity = raw_identity if isinstance(raw_identity, GatewayIdentityInfo) else None
    if identity is None:
        return GatewayIdentityFields(model_id=None, sw_version=None, sw_build_date=None)
    return GatewayIdentityFields(
        model_id=opt_str(identity.product_name),
        sw_version=(
            str(identity.software_version) if identity.software_version is not None else None
        ),
        sw_build_date=opt_str(identity.software_build_date),
    )


def gateway_free_slaves(coordinator: MeltemDataUpdateCoordinator) -> list[int]:
    """Return available Modbus slave addresses excluding configured, discovered, and pairing slots."""

    occupied_slaves: set[int] = {room.slave for room in coordinator.rooms}
    new_unit_issue = getattr(coordinator, "new_unit_issue", None)
    new_units = getattr(new_unit_issue, "new_units", ())
    if isinstance(new_units, (tuple, list, set, frozenset)):
        occupied_slaves.update(slave for slave in new_units if isinstance(slave, int))
    raw_pairing = getattr(coordinator, "pairing", None)
    if (
        isinstance(raw_pairing, GatewayPairingRunner)
        and (reserved_slave := raw_pairing.active_or_pending_slave) is not None
    ):
        occupied_slaves.add(reserved_slave)
    return [
        slave for slave in range(MIN_UNIT_SLAVE, MAX_UNIT_SLAVE + 1) if slave not in occupied_slaves
    ]


def _pairing_expires_at_utc(snapshot: PairingSnapshot) -> str | None:
    if snapshot.status != "running":
        return None
    anchor = snapshot.pass_started_at or snapshot.started_at
    if anchor is None:
        return None
    try:
        anchor_dt = datetime.fromisoformat(anchor)
    except ValueError:
        return None
    if anchor_dt.tzinfo is None:
        anchor_dt = anchor_dt.replace(tzinfo=UTC)
    return (anchor_dt + timedelta(seconds=PAIRING_PASS_TIMEOUT_SECONDS)).astimezone(UTC).isoformat()


def serialize_pairing_snapshot(snapshot: PairingSnapshot) -> GatewayPairingPayload:
    """Serialize a secret-free gateway pairing snapshot for admin WS consumers."""

    return {
        "status": snapshot.status,
        "mode": snapshot.mode,
        "series_choice": snapshot.series_choice,
        "current_pass": snapshot.current_pass,
        "total_passes": snapshot.total_passes,
        "slave": snapshot.slave,
        "detected_series": snapshot.detected_series,
        "sw_version": snapshot.sw_version,
        "sw_build_date": snapshot.sw_build_date,
        "error_code": snapshot.error_code,
        "started_at": snapshot.started_at,
        "finished_at": snapshot.finished_at,
        "expires_at_utc": _pairing_expires_at_utc(snapshot),
    }


def build_gateway_clock_summary(
    hass: HomeAssistant,
    clock_status: GatewayClockStatus | None,
    *,
    now_utc: datetime,
    sampled_at_utc: datetime | None = None,
) -> tuple[GatewayClockStateKind, int | None, int | None, bool | None, int | None]:
    """Evaluate cached gateway clock registers against Home Assistant's timezone and UTC clock."""

    if clock_status is None:
        return ("unknown", None, None, None, None)

    tz_name = opt_str(getattr(hass.config, "time_zone", None)) or "UTC"
    try:
        evaluation = evaluate_gateway_clock(
            clock_status,
            tz_name=tz_name,
            now_utc=now_utc,
            sampled_at_utc=sampled_at_utc,
        )
    except ValueError:
        return (
            "unknown",
            clock_status.dst_type,
            clock_status.tz_offset_minutes,
            False,
            None,
        )

    return (
        evaluation.state,
        clock_status.dst_type,
        clock_status.tz_offset_minutes,
        evaluation.dst_rule_supported,
        evaluation.drift_seconds,
    )


def is_self_test_running(coordinator: MeltemDataUpdateCoordinator) -> bool:
    """Return True when the coordinator's unit self-test runner is currently executing."""

    raw_runner = getattr(coordinator, "self_test", None)
    return isinstance(raw_runner, SelfTestRunner) and raw_runner.is_running


def resolve_language(hass: HomeAssistant, language: str | None) -> str:
    """Normalize an explicit language override, falling back to Home Assistant's language."""

    return normalize_language(opt_str(language) or getattr(hass.config, "language", None))


def device_url(device_id: str | None, *, is_admin: bool) -> str | None:
    """Return the Home Assistant device config URL for admins when a device ID exists."""

    return f"/config/devices/device/{device_id}" if is_admin and device_id else None


def cached_int_setting(
    coordinator: MeltemDataUpdateCoordinator, room_key: str, key: str
) -> int | None:
    """Return one cached integer device setting without touching Modbus or sync timestamps."""

    val = coordinator.device_setting_value(room_key, key)
    return val if is_strict_int(val) else None


def resolved_time_program_active(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    *,
    available: bool,
) -> bool | None:
    """Return the effective time-program active state with optimistic write precedence."""

    if not available:
        return None
    opt = coordinator.optimistic_time_program(room_key)
    if opt is not None:
        return opt
    if not coordinator.read_group_fresh(room_key, "flow_control"):
        return None
    return coordinator.safe_data.get(room_key, EMPTY_ROOM_STATE).time_program_active


def serialize_schedule_point(point: ScheduleSwitchPoint) -> ScheduleSwitchPointPayload:
    """Serialize a weekly schedule switchpoint into its WebSocket wire payload."""

    raw = point.to_dict()
    raw["mode"] = SCHEDULE_MODE_WIRE[point.mode]
    return cast(ScheduleSwitchPointPayload, raw)


def level_source_wire(source: LevelSource | None) -> LevelSourceKind | None:
    """Convert a domain ``LevelSource`` enum into its wire ``LevelSourceKind`` literal."""

    return None if source is None else _LEVEL_SOURCE_WIRE[source]


def write_status_wire(status: WriteStatus) -> WriteStatusKind:
    """Convert a domain ``WriteStatus`` enum into its wire ``WriteStatusKind`` literal."""

    return _WRITE_STATUS_WIRE[status]


_WRITE_STATUS_PRIORITY: Final[Mapping[WriteStatusKind, int]] = MappingProxyType(
    {
        "pending": 0,
        "failed": 1,
        "mismatch": 2,
        "unconfirmed": 3,
        "unverifiable": 4,
        "confirmed": 5,
        "superseded": 6,
    }
)

WRITE_ISSUE_STATUSES: Final[frozenset[WriteStatusKind]] = frozenset(
    {"failed", "mismatch", "unconfirmed"}
)

_CONTROL_WRITE_KEYS: Final[tuple[str, ...]] = (
    "airflow_levels",
    "operation_mode",
    "preset_mode",
    "intensive",
    "time_program",
)

_WRITE_STRING_VALUE_KEYS: Final[Mapping[str, str]] = MappingProxyType(
    {
        OPERATION_MODE_MANUAL: "common_ui.mode_manual",
        OPERATION_MODE_OFF: "common_ui.mode_off",
        OPERATION_MODE_UNBALANCED: "common_ui.mode_unbalanced",
        OPERATION_MODE_HUMIDITY_CONTROL: "common_ui.humidity",
        OPERATION_MODE_CO2_CONTROL: "common_ui.co2",
        OPERATION_MODE_AUTOMATIC: "common_ui.mode_automatic",
        OPERATION_MODE_INTERVAL: "common_ui.mode_interval",
        OPERATION_MODE_TEMPERATURE_PROGRAM: "common_ui.mode_temperature_program",
        OPERATION_MODE_NIGHT_VENTILATION: "common_ui.mode_night_ventilation",
        "low": "common_ui.preset_low",
        "medium": "common_ui.preset_medium",
        "high": "common_ui.preset_high",
        PRESET_MODE_INTENSIVE: "common_ui.intensive",
        PRESET_MODE_INACTIVE: "write_status.value_no_quick_mode",
    }
)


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
    dew_point_extract_air: float | None
    mold_risk: MoldRiskLevel | None
    mold_risk_basis: MoldRiskBasis | None
    mold_risk_surface_rh: float | None
    mold_risk_dew_point_margin_k: float | None
    mold_risk_extract_air_moving: bool | None
    co2_extract_air: int | None
    voc_supply_air: int | None
    voc_extract_air: int | None
    heat_recovery_efficiency: float | None
    heat_recovery_status: HeatRecoveryStatusKind | None


def coordinator_ordered_rooms(
    coordinator: MeltemDataUpdateCoordinator,
) -> list[RoomConfig]:
    """Return rooms in the user's configured display order, falling back to ``coordinator.rooms``."""

    ordered_fn = getattr(coordinator, "ordered_rooms", None)
    if callable(ordered_fn):
        result = ordered_fn()
        if isinstance(result, list):
            return result
    return list(coordinator.rooms)


def coordinator_room_volume(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
) -> float | None:
    """Safely return the configured finite positive room volume in m³, or ``None``."""

    volume_fn = getattr(coordinator, "room_volume_m3", None)
    if not callable(volume_fn):
        return None
    raw = volume_fn(room_key)
    if not is_finite_number(raw) or raw <= 0:
        return None
    return float(raw) + 0.0


def coordinator_room_surface_temp(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
) -> float | None:
    """Safely return the live finite cold-surface temperature in °C for a room, or ``None``."""

    surface_fn = getattr(coordinator, "room_surface_temperature", None)
    if not callable(surface_fn):
        return None
    raw = surface_fn(room_key)
    if not is_finite_number(raw):
        return None
    return float(raw) + 0.0


def coordinator_external_outdoor_temperature(
    coordinator: MeltemDataUpdateCoordinator,
) -> tuple[float | None, str | None]:
    """Safely return ``(temp_c_rounded, entity_id)`` for the optional external outdoor sensor."""

    entity_fn = getattr(coordinator, "external_outdoor_temperature_entity", None)
    entity_id = opt_str(entity_fn()) if callable(entity_fn) else None
    if entity_id is None:
        return None, None
    temp_fn = getattr(coordinator, "external_outdoor_temperature", None)
    raw = temp_fn() if callable(temp_fn) else None
    temp = opt_finite_round(raw, 1) if is_finite_number(raw) else None
    return temp, entity_id


def coordinator_ventilation_concept_config(
    coordinator: MeltemDataUpdateCoordinator,
) -> VentilationConceptConfig | None:
    """Safely return the coordinator's DIN 1946-6 ventilation concept config, or ``None``."""

    cfg_fn = getattr(coordinator, "ventilation_concept_config", None)
    if not callable(cfg_fn):
        return None
    result = cfg_fn()
    return result if isinstance(result, VentilationConceptConfig) else None


def coordinator_ventilation_concept_evaluation(
    coordinator: MeltemDataUpdateCoordinator,
) -> VentilationConceptEvaluation | None:
    """Safely return the coordinator's live DIN 1946-6 ventilation concept evaluation."""

    eval_fn = getattr(coordinator, "ventilation_concept_evaluation", None)
    if not callable(eval_fn):
        return None
    result = eval_fn()
    return result if isinstance(result, VentilationConceptEvaluation) else None


def float_opt(value: int | float | None) -> float | None:
    """Convert an optional finite numeric value to a canonical float."""

    return float(value) + 0.0 if is_finite_number(value) else None


def avg_outdoor_temp(outdoor_temps: Iterable[float]) -> float | None:
    """Return the mean finite outdoor temperature rounded to 0.1 °C, or ``None``."""

    finite = [float(temp) for temp in outdoor_temps if is_finite_number(temp)]
    if not finite:
        return None
    return opt_finite_round(math.fsum(finite) / len(finite), 1)


@lru_cache(maxsize=256)
def _room_base_view_path(room_key: str) -> str:
    return f"room-{slugify(room_key, separator='-') or 'unit'}"


def room_view_path(
    room_key: str,
    *,
    rooms: Iterable[RoomConfig] | None = None,
    slave: int | None = None,
) -> str:
    """Return a unique ASCII Lovelace subview path slug for one configured room key."""

    base = _room_base_view_path(room_key)
    if rooms is None:
        return base
    colliding = [room for room in rooms if _room_base_view_path(room.key) == base]
    if len(colliding) <= 1:
        return base
    if slave is not None:
        return f"{base}-{slave}"
    for room in colliding:
        if room.key == room_key:
            return f"{base}-{room.slave}"
    return base


def _room_for_device(
    coordinator: MeltemDataUpdateCoordinator,
    device: dr.AnyDeviceEntry,
) -> RoomConfig | None:
    """Return the room on ``coordinator`` owned by ``device``, if any."""

    if device.config_entry_id != coordinator.entry_id:
        return None
    for id_domain, key in device.identifiers:
        if id_domain == DOMAIN and (room := coordinator.room_config(key)) is not None:
            return room
    return None


def _loaded_coordinators(hass: HomeAssistant) -> list[MeltemDataUpdateCoordinator]:
    return [
        coordinator
        for entry in hass.config_entries.async_entries(DOMAIN)
        if (coordinator := loaded_coordinator(entry)) is not None
    ]


def _coordinator_for_unit(
    hass: HomeAssistant,
    loaded: Sequence[MeltemDataUpdateCoordinator],
    by_entry_id: Mapping[str, MeltemDataUpdateCoordinator],
    unit: str,
) -> MeltemDataUpdateCoordinator | None:
    for coord in loaded:
        if coord.room_config(unit) is not None:
            return coord
    if (
        (dev := dr.async_get(hass).async_get(unit)) is not None
        and (dev_coord := by_entry_id.get(dev.config_entry_id)) is not None
        and _room_for_device(dev_coord, dev) is not None
    ):
        return dev_coord
    for coord in loaded:
        if resolve_room(hass, coord, unit=unit) is not None:
            return coord
    return None


def resolve_loaded_coordinator(
    hass: HomeAssistant,
    *,
    entity_id: str | None = None,
    unit: str | None = None,
    entry_id: str | None = None,
) -> MeltemDataUpdateCoordinator | None:
    """Return the matching loaded Meltem coordinator, falling back to the first loaded entry."""

    loaded = _loaded_coordinators(hass)
    if not loaded:
        return None

    by_entry_id = {coord.entry_id: coord for coord in loaded}
    if (cleaned_entry := opt_str(entry_id)) is not None:
        return by_entry_id.get(cleaned_entry)

    if (cleaned_entity := opt_str(entity_id)) is not None:
        ent = er.async_get(hass).async_get(cleaned_entity)
        if (
            ent is not None
            and ent.config_entry_id is not None
            and (matched := by_entry_id.get(ent.config_entry_id)) is not None
        ):
            return matched

    if (cleaned_unit := opt_str(unit)) is not None:
        if (matched := _coordinator_for_unit(hass, loaded, by_entry_id, cleaned_unit)) is not None:
            return matched

    return loaded[0]


def _entry_candidate_rooms(
    device_id: str | None,
    all_rooms: Sequence[str],
    rooms_by_device_id: Mapping[str, list[str]],
    deviceless_rooms: Sequence[str],
) -> Sequence[str]:
    if device_id is None:
        return all_rooms
    return rooms_by_device_id.get(device_id, deviceless_rooms)


def resolve_entry_entity_index(
    hass: HomeAssistant,
    entry_id: str,
    room_keys: Iterable[str],
    *,
    entries: Iterable[er.RegistryEntry] | None = None,
) -> EntryEntityIndex:
    """Resolve gateway and all room entity mappings in a single entity-registry pass."""

    dev_reg = dr.async_get(hass)
    gateway_dev = dev_reg.async_get_device_by_identifier(gateway_identifier(entry_id), entry_id)
    gateway_device_id = gateway_dev.id if gateway_dev is not None else None

    keys = list(dict.fromkeys(room_keys))
    units: dict[str, dict[str, str]] = {key: {} for key in keys}
    unit_device_ids: dict[str, str | None] = {}
    room_prefixes: dict[str, str] = {}
    rooms_by_device_id: dict[str, list[str]] = {}
    deviceless_rooms: list[str] = []

    for key in keys:
        dev = dev_reg.async_get_device_by_identifier(room_identifier(key), entry_id)
        dev_id = dev.id if dev is not None else None
        unit_device_ids[key] = dev_id
        room_prefixes[key] = room_entity_unique_id_prefix(entry_id, key)
        if dev_id is None:
            deviceless_rooms.append(key)
        else:
            rooms_by_device_id.setdefault(dev_id, []).append(key)

    entry_prefix = entry_entity_unique_id_prefix(entry_id)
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
        if GATEWAY_ENTITY_DOMAIN_BY_KEY.get(tail) == entry.domain and (
            (gateway_device_id is None and entry.device_id not in rooms_by_device_id)
            or entry.device_id in (None, gateway_device_id)
        ):
            gateway[tail] = entry.entity_id
            continue
        if gateway_device_id is not None and entry.device_id == gateway_device_id:
            continue
        for room_key in _entry_candidate_rooms(
            entry.device_id, keys, rooms_by_device_id, deviceless_rooms
        ):
            room_prefix = room_prefixes[room_key]
            if not entry.unique_id.startswith(room_prefix):
                continue
            object_key = entry.unique_id.removeprefix(room_prefix)
            if ENTITY_DOMAIN_BY_KEY.get(object_key) == entry.domain:
                units[room_key][object_key] = entry.entity_id
                break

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


def resolve_room(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    *,
    unit: str | None = None,
    entity_id: str | None = None,
    allow_first_fallback: bool = False,
) -> RoomConfig | None:
    """Resolve a target room by explicit key/name, device ID, entity ID, or default fallback."""

    cleaned_unit = opt_str(unit)
    if (cleaned_entity := opt_str(entity_id)) is not None:
        ent = er.async_get(hass).async_get(cleaned_entity)
        if (
            ent is not None
            and ent.config_entry_id == coordinator.entry_id
            and ent.device_id is not None
            and (dev := dr.async_get(hass).async_get(ent.device_id)) is not None
            and (room := _room_for_device(coordinator, dev)) is not None
        ):
            return room
        if cleaned_unit is None:
            return None

    if cleaned_unit is not None:
        if (direct := coordinator.room_config(cleaned_unit)) is not None:
            return direct
        if (dev := dr.async_get(hass).async_get(cleaned_unit)) is not None and (
            room := _room_for_device(coordinator, dev)
        ) is not None:
            return room
        folded = cleaned_unit.casefold()
        for room in coordinator.rooms:
            if (
                room.key.casefold() == folded
                or room.name.casefold() == folded
                or coordinator.unit_display_name(room).casefold() == folded
            ):
                return room
        return None

    if len(coordinator.rooms) == 1:
        return coordinator.rooms[0]
    if allow_first_fallback and coordinator.rooms:
        ordered = coordinator_ordered_rooms(coordinator)
        return ordered[0] if ordered else coordinator.rooms[0]
    return None


def entry_secret(hass: HomeAssistant, entry_id: str) -> tuple[str, ...]:
    """Return the connection secrets used to redact sensitive details for ``entry_id``."""

    entry = hass.config_entries.async_get_entry(entry_id)
    return connection_secrets(entry.data) if entry is not None else ()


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
    return parsed + 0.0 if math.isfinite(parsed) else None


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

    dew_point_val: float | None = None
    mold_assessment = None
    if hum_both_ok:
        dew_point_val = opt_finite_round(room_dew_point(state), 1)
        mold_state = state if flow_ok else replace(state, extract_air_flow=None)
        mold_assessment = room_mold_risk(
            mold_state,
            surface_temperature=coordinator_room_surface_temp(coordinator, room.key),
        )

    hrv_eff: float | None = None
    hrv_status: HeatRecoveryStatusKind | None = None
    if resolved_caps.hrv:
        if temp_ok and flow_ok:
            hrv_eff = opt_finite_round(room_heat_recovery_efficiency(state))
            hrv_status = room_heat_recovery_efficiency_status(state)
        elif available:
            hrv_status = "missing_readings"

    return RoomClimateSnapshot(
        caps=resolved_caps,
        flow_ok=flow_ok,
        temp_ok=temp_ok,
        aq_ok=aq_ok,
        extract_air_temperature=(
            opt_finite_round(state.extract_air_temperature) if hum_temp_ok else None
        ),
        supply_air_temperature=(
            opt_finite_round(state.supply_air_temperature) if hum_temp_ok else None
        ),
        outdoor_air_temperature=(
            opt_finite_round(state.outdoor_air_temperature) if hum_temp_ok else None
        ),
        exhaust_temperature=opt_finite_round(state.exhaust_temperature) if temp_ok else None,
        humidity_extract_air=state.humidity_extract_air if hum_aq_ok else None,
        humidity_supply_air=state.humidity_supply_air if hum_aq_ok else None,
        absolute_humidity_extract_air=(
            opt_finite_round(state.absolute_humidity_extract_air) if hum_both_ok else None
        ),
        absolute_humidity_supply_air=(
            opt_finite_round(state.absolute_humidity_supply_air) if hum_both_ok else None
        ),
        dehumidification_possible=(
            dehumidification_possible(
                state.absolute_humidity_extract_air,
                state.absolute_humidity_supply_air,
            )
            if hum_both_ok
            else None
        ),
        dew_point_extract_air=dew_point_val,
        mold_risk=mold_assessment.level if mold_assessment is not None else None,
        mold_risk_basis=mold_assessment.basis if mold_assessment is not None else None,
        mold_risk_surface_rh=(
            opt_finite_round(mold_assessment.surface_relative_humidity, 1)
            if mold_assessment is not None
            else None
        ),
        mold_risk_dew_point_margin_k=(
            opt_finite_round(mold_assessment.dew_point_margin_k, 1)
            if mold_assessment is not None
            else None
        ),
        mold_risk_extract_air_moving=(
            mold_assessment.extract_air_moving if mold_assessment is not None else None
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
        return opt_finite_round(from_state)
    power_fn = room_heat_loss_power if is_loss else room_heat_recovery_power
    return opt_finite_round(power_fn(state))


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
        return opt_finite_round(from_state)
    aggregate_key: GatewayAggregateKey = "heat_loss_power" if is_loss else "heat_recovery_power"
    return opt_finite_round(gateway_aggregate(coordinator, aggregate_key).value)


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
) -> str | None:
    """Return the default sensor-control mode for sensor-capable units with an enabled select."""

    options = sensor_control_options(room)
    if not options or not room_entities.get("operation_mode"):
        return None
    return OPERATION_MODE_AUTOMATIC if OPERATION_MODE_AUTOMATIC in options else options[0]


def unit_live_flows(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    available: bool,
) -> tuple[int | None, int | None]:
    """Return pending target flows or fresh measured flows for one room."""

    if not available:
        return None, None
    if coordinator.level_source(room_key) == LEVEL_SOURCE_PENDING:
        return coordinator.effective_levels(room_key)
    if coordinator.read_group_available(room_key, "flow"):
        state = coordinator.safe_data.get(room_key, EMPTY_ROOM_STATE)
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

    if not available:
        return None, None, None
    flow_ctrl_fresh = coordinator.read_group_fresh(room_key, "flow_control")
    intensive_fresh = coordinator.read_group_fresh(room_key, "intensive")
    is_pending = level_source == "pending"
    opt_preset = coordinator.optimistic_preset_mode(room_key)
    opt_intensive = coordinator.optimistic_intensive(room_key)

    if is_pending and supply is not None and extract is not None:
        operation_mode: str | None = pending_operation_mode(supply, extract)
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
    if not (supply_units and extract_units):
        return empty_cross_ventilation()
    return {
        "active": True,
        "supply_units": supply_units,
        "extract_units": extract_units,
        "supply_flow": supply_flow,
        "extract_flow": extract_flow,
    }


def _format_write_value(value: object, lang: str, *, unit: str = "") -> str:
    if isinstance(value, tuple) and len(value) == 2:
        supply, extract = value
        if supply == extract:
            return f"{supply}\u00a0m³/h"
        return f"{supply}/{extract}\u00a0m³/h"
    if isinstance(value, float):
        formatted = format_number(value, lang, decimals=1)
        if unit == "%":
            return f"{formatted}{t(lang, 'format.percent_space')}%"
        if unit:
            display_unit = "Min." if unit == "min" and normalize_language(lang) == "de" else unit
            return f"{formatted}\u00a0{display_unit}"
        return formatted
    if isinstance(value, bool):
        return t(lang, "write_status.value_on" if value else "write_status.value_off")
    if isinstance(value, int):
        if unit == "%":
            return format_percent(lang, value)
        if unit:
            display_unit = "Min." if unit == "min" and normalize_language(lang) == "de" else unit
            return f"{value}\u00a0{display_unit}"
        return str(value)
    if isinstance(value, str):
        label_key = _WRITE_STRING_VALUE_KEYS.get(value)
        return t(lang, label_key) if label_key is not None else value
    return str(value)


def write_status_detail(
    confirmation: WriteConfirmation,
    status: WriteStatusKind,
    *,
    lang: str,
    secret: SecretTarget,
    unit: str = "",
    include_errors: bool = False,
) -> str | None:
    """Format a user-facing, redacted write confirmation detail string."""

    if include_errors and (last_error := opt_str(confirmation.last_error)) is not None:
        return redact_error(last_error, secret)
    if status == "mismatch" and confirmation.actual_value is not None:
        return t(
            lang,
            "write_status.mismatch_detail",
            expected=_format_write_value(confirmation.expected_value, lang, unit=unit),
            actual=_format_write_value(confirmation.actual_value, lang, unit=unit),
        )
    if status == "unconfirmed":
        return t(lang, "write_status.unconfirmed_timeout")
    return None


def _active_write_status(
    confirmation: WriteConfirmation,
    *,
    now: datetime,
    now_monotonic: float,
) -> WriteStatusKind | None:
    status = confirmation_status(confirmation, now=now, now_monotonic=now_monotonic)
    if status != WriteStatus.PENDING and not is_recent(
        confirmation, now=now, now_monotonic=now_monotonic
    ):
        return None
    return write_status_wire(status)


def latest_write_status(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    *,
    lang: str,
    include_errors: bool = False,
    secret: SecretTarget | None = None,
) -> tuple[WriteStatusKind | None, str | None, str | None]:
    """Return the highest-priority active write status across control keys for one room."""

    room_writes = coordinator.write_confirmations.for_room(room_key)
    if not room_writes:
        return None, None, None
    now = dt_util.utcnow()
    now_monotonic = time.monotonic()
    best: tuple[WriteConfirmation, WriteStatusKind] | None = None
    best_key: tuple[int, float] | None = None
    for key in _CONTROL_WRITE_KEYS:
        confirmation = room_writes.get(key)
        if confirmation is None:
            continue
        status = _active_write_status(confirmation, now=now, now_monotonic=now_monotonic)
        if status is None:
            continue
        candidate_key = (_WRITE_STATUS_PRIORITY[status], -confirmation.started_at.timestamp())
        if best_key is None or candidate_key < best_key:
            best_key = candidate_key
            best = (confirmation, status)
    if best is None:
        return None, None, None
    best_confirmation, best_status = best
    resolved_secret = secret if secret is not None else entry_secret(hass, coordinator.entry_id)
    return (
        best_status,
        write_status_detail(
            best_confirmation,
            best_status,
            lang=lang,
            secret=resolved_secret,
            include_errors=include_errors,
        ),
        best_confirmation.started_at.isoformat(),
    )


def setting_write_status(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    write_key: str,
    *,
    lang: str,
    secret: SecretTarget,
    unit: str = "",
    include_errors: bool = False,
) -> tuple[WriteStatusKind | None, str | None]:
    """Return the active write status and detail for one setting write key."""

    confirmation = coordinator.write_confirmations.get(room_key, write_key)
    if confirmation is None:
        return None, None
    status = _active_write_status(
        confirmation, now=dt_util.utcnow(), now_monotonic=time.monotonic()
    )
    if status is None:
        return None, None
    detail = write_status_detail(
        confirmation,
        status,
        lang=lang,
        secret=secret,
        unit=unit,
        include_errors=include_errors,
    )
    return status, detail


def has_actionable_stale_group(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    state: RoomState,
) -> bool:
    """Return whether ``state`` has any stale group not still in startup warmup."""

    if not coordinator.startup_in_progress:
        return any_group_stale(state)
    if rf_last_seen_stale(state):
        return True
    return any(
        group_stale(state, group_key) is True
        and not coordinator.room_group_initializing(room_key, group_key)
        for group_key, _ in state.group_read_health
    )


def unit_alerts(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    lang: str,
    entities: Mapping[str, str] | None = None,
    *,
    gateway_offline: bool = False,
) -> list[AlertItemPayload]:
    """Build prioritized alerts for one ventilation unit from in-memory state."""

    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    resolved_entities = (
        entities
        if entities is not None
        else resolve_unit_entity_ids(hass, coordinator.entry_id, room.key)
    )
    alerts: list[AlertItemPayload] = []
    display_name: str | None = None
    nav_path: str | None = None

    available = coordinator.last_update_success and coordinator.room_available(room.key)
    flow_ok = available and coordinator.read_group_available(room.key, "flow")
    status_ok = available and coordinator.read_group_available(room.key, "status")
    filter_ok = available and coordinator.read_group_available(room.key, "filter")
    temp_ok = available and coordinator.read_group_available(room.key, "temperature")
    aq_ok = available and coordinator.read_group_available(room.key, "air_quality")

    def _add(code: str, severity: AlertSeverity, entity_key: str) -> None:
        nonlocal display_name, nav_path
        if display_name is None:
            display_name = coordinator.unit_display_name(room)
            nav_path = room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave)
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
    if offline and not gateway_offline:
        _add("unit_offline", "error", "connectivity")
    if status_ok and state.error_status is True:
        _add("unit_error", "error", "error_status")
    if (
        optional_room_value(
            coordinator,
            room.key,
            resolved_entities,
            "device_fault",
            state.device_fault,
            requires_room_available=False,
        )
        is True
    ):
        _add("unit_device_fault", "error", "device_fault")
    if (
        optional_room_value(
            coordinator,
            room.key,
            resolved_entities,
            "value_error_status",
            state.value_error_status,
            requires_room_available=False,
        )
        is True
    ):
        _add("unit_value_error", "warning", "value_error_status")
    if (
        not offline
        and not gateway_offline
        and not coordinator.room_initializing(room.key)
        and has_actionable_stale_group(coordinator, room.key, state)
    ):
        _add("unit_data_health", "warning", "data_health")
    if status_ok and state.frost_protection_active is True:
        _add("unit_frost", "warning", "frost_protection_active")
    if filter_ok and state.filter_change_due is True:
        _add("unit_filter", "warning", "filter_change_due")
    if available and room.profile in HUMIDITY_PROFILES and temp_ok and aq_ok:
        mold_state = state if flow_ok else replace(state, extract_air_flow=None)
        assessment = room_mold_risk(
            mold_state,
            surface_temperature=coordinator_room_surface_temp(coordinator, room.key),
        )
        if (
            assessment is not None
            and assessment.level == "high"
            and assessment.extract_air_moving is not False
        ):
            mold_entity_key = (
                "mold_risk" if "mold_risk" in resolved_entities else "humidity_extract_air"
            )
            _add("unit_mold_risk", "warning", mold_entity_key)
    return alerts
