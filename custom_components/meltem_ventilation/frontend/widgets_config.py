"""In-memory WebSocket builders for unit settings, weekly schedules, and device config hub."""

from __future__ import annotations

from collections import Counter
from collections.abc import Hashable, Mapping
from datetime import datetime
from types import MappingProxyType
from typing import TYPE_CHECKING, Final

from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.util import dt as dt_util

from ..coercion import is_finite_number, opt_finite_round, opt_int_or_none
from ..const import (
    APP_PROGRAM_OPERATION_MODES,
    CONF_MAX_REQUESTS_PER_SECOND,
    CONF_ROOM_ORDER,
    CONF_ROOM_SORT_MODE,
    CONF_SHOW_SIDEBAR_DASHBOARD,
    CONTROL_SETTING_LIMITS,
    DEFAULT_MAX_REQUESTS_PER_SECOND,
    DEFAULT_ROOM_SORT_MODE,
    DEFAULT_SHOW_SIDEBAR_DASHBOARD,
    DOMAIN,
    EXTERNAL_INPUT_LIMITS,
    HUMIDITY_PROFILES,
    MAX_GATEWAY_UNITS,
    MAX_MAX_REQUESTS_PER_SECOND,
    MIN_MAX_REQUESTS_PER_SECOND,
    OPERATION_MODE_TEMPERATURE_PROGRAM,
    SCHEDULE_MAX_PER_DAY,
    SCHEDULE_MAX_SLOTS,
    profile_label,
    profile_max_airflow,
)
from ..device_settings import (
    device_setting_step,
    device_setting_write_key,
    device_settings_for_profile,
)
from ..diagnostics import SecretTarget
from ..filter_maintenance import (
    DEFAULT_FILTER_CHECK_DAYS,
    DEFAULT_FILTER_CHECK_MODE,
    DEFAULT_FILTER_HEATING_SEASON_HINT,
    FilterCheckConfig,
)
from ..gateway_pairing import GatewayPairingRunner
from ..identifiers import room_identifier
from ..models import (
    EMPTY_ROOM_STATE,
    GatewayClockStatus,
    RoomConfig,
    RoomState,
    gateway_connected,
    room_has_entity,
)
from ..schedule import schedule_modes_for_profile, schedule_point_signature
from ..units import device_floor_info, parse_room_order, parse_room_sort_mode
from ..ventilation_concept import (
    DEFAULT_DIN_INSULATION_LEVEL,
    VentilationConceptConfig,
    resolve_ventilation_targets,
)
from ..write_confirmation import CONTROL_SETTING_WRITE_PREFIX, EXTERNAL_INPUT_WRITE_PREFIX
from ._widget_common import (
    CO2_CONTROL_FIELDS,
    EXTERNAL_INPUT_FIELDS,
    HUMIDITY_CONTROL_FIELDS,
    SCHEDULE_MODE_WIRE,
    build_gateway_clock_summary,
    cached_int_setting,
    coordinator_ordered_rooms,
    device_url,
    entry_secret,
    gateway_free_slaves,
    gateway_identity_fields,
    is_self_test_running,
    resolve_entry_entity_index,
    resolve_language,
    resolve_loaded_coordinator,
    resolve_room,
    resolved_time_program_active,
    room_view_path,
    serialize_pairing_snapshot,
    serialize_schedule_point,
    setting_write_status,
)
from .schemas import (
    DeviceConfigHubPayload,
    DeviceConfigHubUnitPayload,
    GatewayPairingPayload,
    IntegrationSettingsGatewayPayload,
    IntegrationSettingsPayload,
    IntegrationSettingsRoomPayload,
    PresetAirflowsPayload,
    ScheduleCopyTargetPayload,
    SettingFieldPayload,
    SettingUnitKind,
    SwitchSettingFieldPayload,
    UnitSchedulePayload,
    UnitSettingsPayload,
    UnitTargetPayload,
)

if TYPE_CHECKING:
    from ..coordinator import MeltemDataUpdateCoordinator

__all__ = [
    "build_device_config_hub_response",
    "build_integration_settings_response",
    "build_unit_schedule_response",
    "build_unit_settings_response",
]

_INTEGRATION_URL: Final = f"/config/integrations/integration/{DOMAIN}"

_UNIT_SETTINGS_ENTITY_KEYS: Final[tuple[str, ...]] = (
    "connectivity",
    "operation_mode",
    "humidity_extract_air",
    "co2_extract_air",
)

_SETTING_UNIT_WIRE: Final[Mapping[str, SettingUnitKind]] = MappingProxyType(
    {
        "%": "%",
        "ppm": "ppm",
        "min": "min",
        "s": "s",
        "m³/h": "m³/h",
        "°C": "°C",
    }
)


def _cached_bool_setting(
    coordinator: MeltemDataUpdateCoordinator, room_key: str, key: str
) -> bool | None:
    val = coordinator.device_setting_value(room_key, key)
    return val if isinstance(val, bool) else None


def _cached_numeric_setting(
    coordinator: MeltemDataUpdateCoordinator, room_key: str, key: str
) -> int | float | None:
    val = coordinator.device_setting_value(room_key, key)
    if isinstance(val, bool):
        return None
    return val if is_finite_number(val) else None


def _build_setting_field(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    key: str,
    unit: SettingUnitKind,
    *,
    entity_id: str | None,
    enabled: bool,
    limits: tuple[float, float, float],
    value: float | None,
    synced: bool,
    write_key: str | None,
    lang: str,
    secret: SecretTarget,
    include_errors: bool = False,
) -> SettingFieldPayload:
    min_val, max_val, step = limits
    write_status, write_detail = (
        setting_write_status(
            coordinator,
            room_key,
            write_key,
            lang=lang,
            secret=secret,
            unit=unit,
            include_errors=include_errors,
        )
        if write_key is not None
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
        "synced": synced,
        "write_status": write_status,
        "write_status_detail": write_detail,
    }


def _collect_room_device_settings(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    entities: Mapping[str, str],
    *,
    lang: str,
    secret: SecretTarget,
    is_admin: bool,
) -> tuple[
    dict[str, SettingFieldPayload],
    dict[str, SwitchSettingFieldPayload],
    int,
    int,
]:
    specs = device_settings_for_profile(room.profile)
    number_fields: dict[str, SettingFieldPayload] = {}
    switch_fields: dict[str, SwitchSettingFieldPayload] = {}
    synced_count = 0

    for spec in specs:
        field_entity_id = entities.get(spec.key)
        unsupported = coordinator.device_setting_unsupported(room.key, spec.key)
        synced_at = coordinator.device_setting_synced_at(room.key, spec.key)
        write_key = device_setting_write_key(spec.key)
        is_enabled = not unsupported

        if spec.domain == "switch":
            bool_val = _cached_bool_setting(coordinator, room.key, spec.key)
            is_synced = not unsupported and synced_at is not None and bool_val is not None
            if is_synced:
                synced_count += 1
            write_status, write_detail = setting_write_status(
                coordinator,
                room.key,
                write_key,
                lang=lang,
                secret=secret,
                include_errors=is_admin,
            )
            switch_fields[spec.key] = {
                "key": spec.key,
                "entity_id": field_entity_id if is_admin else None,
                "enabled": is_enabled,
                "value": bool_val,
                "synced": is_synced,
                "write_status": write_status,
                "write_status_detail": write_detail,
            }
            continue

        num_val = _cached_numeric_setting(coordinator, room.key, spec.key)
        is_synced = not unsupported and synced_at is not None and num_val is not None
        if is_synced:
            synced_count += 1
        unit_kind = _SETTING_UNIT_WIRE.get(spec.unit or "", "m³/h")
        number_fields[spec.key] = _build_setting_field(
            coordinator,
            room.key,
            spec.key,
            unit_kind,
            entity_id=field_entity_id if is_admin else None,
            enabled=is_enabled,
            limits=(
                spec.write_min,
                spec.write_max,
                device_setting_step(spec, room.profile),
            ),
            value=num_val,
            synced=is_synced,
            write_key=write_key,
            lang=lang,
            secret=secret,
            include_errors=is_admin,
        )

    return number_fields, switch_fields, synced_count, len(specs)


def _available_programs_for_room(room: RoomConfig) -> list[str]:
    return [
        str(mode)
        for mode in APP_PROGRAM_OPERATION_MODES
        if mode != OPERATION_MODE_TEMPERATURE_PROGRAM or room.profile in HUMIDITY_PROFILES
    ]


def _copy_targets_for_room(
    coordinator: MeltemDataUpdateCoordinator, room_key: str
) -> list[UnitTargetPayload]:
    return [
        {
            "key": other.key,
            "name": coordinator.unit_display_name(other),
            "profile_label": profile_label(other.profile),
            "available": coordinator.last_update_success and coordinator.room_available(other.key),
        }
        for other in coordinator_ordered_rooms(coordinator)
        if other.key != room_key
    ]


def _empty_unit_settings(lang: str, now_iso: str, entry_id: str | None) -> UnitSettingsPayload:
    return {
        "found": False,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": entry_id,
        "unit_key": None,
        "device_url": None,
        "name": "",
        "profile_label": "",
        "max_airflow": 100,
        "available": False,
        "initializing": False,
        "gateway_connected": None,
        "can_manage": False,
        "operation_mode": None,
        "available_programs": [],
        "control_settings_available": False,
        "supports_humidity_control": False,
        "supports_co2_control": False,
        "humidity_extract_air": None,
        "co2_extract_air": None,
        "humidity_settings": [],
        "co2_settings": [],
        "external_input_enabled": False,
        "external_input_settings": [],
        "device_settings": {},
        "device_switches": {},
        "device_settings_synced_count": 0,
        "device_settings_total_count": 0,
        "copy_targets": [],
        "entities": {},
    }


def _build_control_setting_fields(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    state: RoomState,
    entities: Mapping[str, str],
    specs: tuple[tuple[str, SettingUnitKind], ...],
    *,
    ctrl_ok: bool,
    lang: str,
    secret: SecretTarget,
    is_admin: bool,
) -> list[SettingFieldPayload]:
    """Build sensor control-curve field payloads for humidity or CO2 specs."""

    fields: list[SettingFieldPayload] = []
    for key, unit_label in specs:
        field_entity_id = entities.get(key)
        val = opt_int_or_none(getattr(state, key, None)) if ctrl_ok else None
        fields.append(
            _build_setting_field(
                coordinator,
                room_key,
                key,
                unit_label,
                entity_id=field_entity_id if is_admin else None,
                enabled=True,
                limits=CONTROL_SETTING_LIMITS[key],
                value=val,
                synced=ctrl_ok and val is not None,
                write_key=f"{CONTROL_SETTING_WRITE_PREFIX}{key}",
                lang=lang,
                secret=secret,
                include_errors=is_admin,
            )
        )
    return fields


def _build_external_input_fields(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    entities: Mapping[str, str],
    *,
    available: bool,
    lang: str,
    secret: SecretTarget,
    is_admin: bool,
) -> list[SettingFieldPayload]:
    """Build strictly opt-in external-input setting field payloads."""

    ext_fields: list[SettingFieldPayload] = []
    for key, unit_label in EXTERNAL_INPUT_FIELDS:
        field_entity_id = entities.get(key)
        is_enabled = field_entity_id is not None
        # Strictly opt-in: only inspect cached value when the entity is enabled and available.
        ext_val = (
            opt_int_or_none(coordinator.external_input_value(room_key, key))
            if is_enabled and available
            else None
        )
        ext_fields.append(
            _build_setting_field(
                coordinator,
                room_key,
                key,
                unit_label,
                entity_id=field_entity_id if is_admin else None,
                enabled=is_enabled,
                limits=EXTERNAL_INPUT_LIMITS[key],
                value=ext_val,
                synced=is_enabled and available and ext_val is not None,
                write_key=f"{EXTERNAL_INPUT_WRITE_PREFIX}{key}" if is_enabled else None,
                lang=lang,
                secret=secret,
                include_errors=is_admin,
            )
        )
    return ext_fields


def build_unit_settings_response(
    hass: HomeAssistant,
    *,
    unit: str | None = None,
    entity_id: str | None = None,
    entry_id: str | None = None,
    language: str | None = None,
    is_admin: bool = False,
) -> UnitSettingsPayload:
    """Build persistent device settings, sensor curves, and external-input metadata without I/O."""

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
        return _empty_unit_settings(
            lang, now_iso, coordinator.entry_id if coordinator is not None else None
        )

    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    entity_index = resolve_entry_entity_index(hass, coordinator.entry_id, (room.key,))
    entities = entity_index.units[room.key]
    device_id = entity_index.unit_device_ids[room.key]
    available = coordinator.last_update_success and coordinator.room_available(room.key)
    aq_ok = available and coordinator.read_group_available(room.key, "air_quality")
    ctrl_ok = available and coordinator.read_group_available(room.key, "control_settings")
    flow_ctrl_fresh = available and coordinator.read_group_fresh(room.key, "flow_control")

    supports_humidity = any(room_has_entity(room, key) for key, _ in HUMIDITY_CONTROL_FIELDS)
    supports_co2 = any(room_has_entity(room, key) for key, _ in CO2_CONTROL_FIELDS)
    secret = entry_secret(hass, coordinator.entry_id)

    humidity_fields = (
        _build_control_setting_fields(
            coordinator,
            room.key,
            state,
            entities,
            HUMIDITY_CONTROL_FIELDS,
            ctrl_ok=ctrl_ok,
            lang=lang,
            secret=secret,
            is_admin=is_admin,
        )
        if supports_humidity
        else []
    )
    co2_fields = (
        _build_control_setting_fields(
            coordinator,
            room.key,
            state,
            entities,
            CO2_CONTROL_FIELDS,
            ctrl_ok=ctrl_ok,
            lang=lang,
            secret=secret,
            is_admin=is_admin,
        )
        if supports_co2
        else []
    )
    ext_fields = _build_external_input_fields(
        coordinator,
        room.key,
        entities,
        available=available,
        lang=lang,
        secret=secret,
        is_admin=is_admin,
    )
    device_settings, device_switches, device_synced_count, device_total_count = (
        _collect_room_device_settings(
            coordinator,
            room,
            entities,
            lang=lang,
            secret=secret,
            is_admin=is_admin,
        )
    )
    unit_initializing = coordinator.room_initializing(room.key) or (
        available
        and (supports_humidity or supports_co2)
        and not ctrl_ok
        and coordinator.room_group_initializing(room.key, "control_settings")
    )

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "unit_key": room.key,
        "device_url": device_url(device_id, is_admin=is_admin),
        "name": coordinator.unit_display_name(room),
        "profile_label": profile_label(room.profile),
        "max_airflow": profile_max_airflow(room.profile),
        "available": available,
        "initializing": unit_initializing,
        "gateway_connected": gateway_connected(coordinator.client.transport_diagnostics()),
        "can_manage": is_admin,
        "operation_mode": state.operation_mode if flow_ctrl_fresh else None,
        "available_programs": _available_programs_for_room(room),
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
        "device_settings": device_settings,
        "device_switches": device_switches,
        "device_settings_synced_count": device_synced_count,
        "device_settings_total_count": device_total_count,
        "copy_targets": _copy_targets_for_room(coordinator, room.key),
        "entities": {key: entities[key] for key in _UNIT_SETTINGS_ENTITY_KEYS if key in entities},
    }


def _empty_unit_schedule(
    lang: str,
    now_iso: str,
    entry_id: str | None,
    today: int,
    today_minute_of_day: int,
) -> UnitSchedulePayload:
    return {
        "found": False,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": entry_id,
        "unit_key": None,
        "name": "",
        "profile_label": "",
        "available": False,
        "initializing": False,
        "gateway_connected": None,
        "can_manage": False,
        "today_day_of_week": today,
        "today_minute_of_day": today_minute_of_day,
        "time_program_active": None,
        "time_program_entity_id": None,
        "time_program_write_status": None,
        "allowed_modes": [],
        "points": [],
        "synced_at": None,
        "max_slots": SCHEDULE_MAX_SLOTS,
        "max_per_day": SCHEDULE_MAX_PER_DAY,
        "preset_airflows": {"low": None, "medium": None, "high": None},
        "copy_targets": [],
    }


def build_unit_schedule_response(
    hass: HomeAssistant,
    *,
    unit: str | None = None,
    entity_id: str | None = None,
    entry_id: str | None = None,
    language: str | None = None,
    is_admin: bool = False,
) -> UnitSchedulePayload:
    """Build the weekly schedule and time-program payload strictly from in-memory data."""

    lang = resolve_language(hass, language)
    now_iso = dt_util.utcnow().isoformat()
    now_local = dt_util.now()
    today = now_local.weekday()
    today_minute_of_day = now_local.hour * 60 + now_local.minute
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
        return _empty_unit_schedule(
            lang,
            now_iso,
            coordinator.entry_id if coordinator is not None else None,
            today,
            today_minute_of_day,
        )

    entity_index = resolve_entry_entity_index(hass, coordinator.entry_id, (room.key,))
    entities = entity_index.units[room.key]
    available = coordinator.last_update_success and coordinator.room_available(room.key)
    secret = entry_secret(hass, coordinator.entry_id)
    tp_write_status, _tp_detail = setting_write_status(
        coordinator,
        room.key,
        "time_program",
        lang=lang,
        secret=secret,
        include_errors=is_admin,
    )
    raw_points = sorted(
        coordinator.room_schedule(room.key),
        key=lambda p: (p.slot, p.day_of_week, p.hour, p.minute),
    )
    used_modes = tuple(dict.fromkeys(point.mode for point in raw_points))

    copy_targets: list[ScheduleCopyTargetPayload] = []
    for other in coordinator_ordered_rooms(coordinator):
        if other.key == room.key:
            continue
        other_allowed = frozenset(schedule_modes_for_profile(other.profile))
        incompatible = [
            SCHEDULE_MODE_WIRE[mode] for mode in used_modes if mode not in other_allowed
        ]
        copy_targets.append(
            {
                "key": other.key,
                "name": coordinator.unit_display_name(other),
                "profile_label": profile_label(other.profile),
                "available": (
                    coordinator.last_update_success and coordinator.room_available(other.key)
                ),
                "incompatible_modes": incompatible,
            }
        )

    preset_airflows: PresetAirflowsPayload = {
        "low": cached_int_setting(coordinator, room.key, "keypad_low_airflow"),
        "medium": cached_int_setting(coordinator, room.key, "keypad_medium_airflow"),
        "high": cached_int_setting(coordinator, room.key, "keypad_high_airflow"),
    }

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "unit_key": room.key,
        "name": coordinator.unit_display_name(room),
        "profile_label": profile_label(room.profile),
        "available": available,
        "initializing": coordinator.room_initializing(room.key),
        "gateway_connected": gateway_connected(coordinator.client.transport_diagnostics()),
        "can_manage": is_admin,
        "today_day_of_week": today,
        "today_minute_of_day": today_minute_of_day,
        "time_program_active": resolved_time_program_active(
            coordinator, room.key, available=available
        ),
        "time_program_entity_id": entities.get("time_program"),
        "time_program_write_status": tp_write_status,
        "allowed_modes": [
            SCHEDULE_MODE_WIRE[mode] for mode in schedule_modes_for_profile(room.profile)
        ],
        "points": [serialize_schedule_point(point) for point in raw_points],
        "synced_at": coordinator.room_schedule_synced_at(room.key),
        "max_slots": SCHEDULE_MAX_SLOTS,
        "max_per_day": SCHEDULE_MAX_PER_DAY,
        "preset_airflows": preset_airflows,
        "copy_targets": copy_targets,
    }


def _compute_majority_differences(
    rows: list[tuple[DeviceConfigHubUnitPayload, Mapping[str, Hashable | None]]],
) -> None:
    """Annotate each hub unit row with columns that diverge from the majority value."""

    columns = ("presets", "intensive", "schedule", "standby")
    majorities: dict[str, Hashable] = {}
    for col in columns:
        observed = [sig[col] for _, sig in rows if sig[col] is not None]
        counts = Counter(observed)
        if len(counts) > 1:
            majorities[col] = counts.most_common(1)[0][0]

    for unit_row, sig in rows:
        differing = [
            col
            for col, majority in majorities.items()
            if sig[col] is not None and sig[col] != majority
        ]
        unit_row["differing_columns"] = differing
        unit_row["differs_from_majority"] = bool(differing)


def _build_device_config_hub_unit(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    room_entities: Mapping[str, str],
) -> tuple[DeviceConfigHubUnitPayload, Mapping[str, Hashable | None]]:
    """Build one device-config-hub unit row and its column signatures for majority comparison."""

    entity_id = room_entities.get("supply_level") or room_entities.get("extract_level")
    available = coordinator.last_update_success and coordinator.room_available(room.key)
    low = cached_int_setting(coordinator, room.key, "keypad_low_airflow")
    med = cached_int_setting(coordinator, room.key, "keypad_medium_airflow")
    high = cached_int_setting(coordinator, room.key, "keypad_high_airflow")
    intensive_flow = cached_int_setting(coordinator, room.key, "intensive_airflow")
    intensive_dur = cached_int_setting(coordinator, room.key, "intensive_duration")
    standby_pause = cached_int_setting(coordinator, room.key, "standby_pause_time")
    standby_flaps = _cached_bool_setting(coordinator, room.key, "standby_close_flaps")
    buzzer = _cached_bool_setting(coordinator, room.key, "filter_buzzer_enabled")

    points = coordinator.room_schedule(room.key)
    schedule_synced = coordinator.room_schedule_synced_at(room.key) is not None

    specs = device_settings_for_profile(room.profile)
    synced_tag_count = sum(
        1
        for spec in specs
        if coordinator.device_setting_synced_at(room.key, spec.key) is not None
        and coordinator.device_setting_value(room.key, spec.key) is not None
    )

    unit_row: DeviceConfigHubUnitPayload = {
        "key": room.key,
        "name": coordinator.unit_display_name(room),
        "profile": room.profile,
        "profile_label": profile_label(room.profile),
        "available": available,
        "initializing": coordinator.room_initializing(room.key),
        "room_path": room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave),
        "entity_id": entity_id,
        "low_airflow": low,
        "medium_airflow": med,
        "high_airflow": high,
        "intensive_airflow": intensive_flow,
        "intensive_duration": intensive_dur,
        "time_program_active": resolved_time_program_active(
            coordinator, room.key, available=available
        ),
        "schedule_count": len(points),
        "schedule_synced": schedule_synced,
        "standby_pause_time": standby_pause,
        "standby_close_flaps": standby_flaps,
        "filter_buzzer_enabled": buzzer,
        "synced_tag_count": synced_tag_count,
        "total_tag_count": len(specs),
        "differs_from_majority": False,
        "differing_columns": [],
    }
    signatures: Mapping[str, Hashable | None] = {
        "presets": (low, med, high) if any(v is not None for v in (low, med, high)) else None,
        "intensive": (
            (intensive_flow, intensive_dur)
            if any(v is not None for v in (intensive_flow, intensive_dur))
            else None
        ),
        "schedule": (
            tuple(sorted(schedule_point_signature(point) for point in points))
            if schedule_synced
            else None
        ),
        "standby": (
            (standby_pause, standby_flaps, buzzer)
            if any(v is not None for v in (standby_pause, standby_flaps, buzzer))
            else None
        ),
    }
    return unit_row, signatures


def build_device_config_hub_response(
    hass: HomeAssistant,
    *,
    entry_id: str | None = None,
    language: str | None = None,
    is_admin: bool = False,
) -> DeviceConfigHubPayload:
    """Build the whole-house device-settings and schedule comparison matrix without I/O."""

    lang = resolve_language(hass, language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id)
    if coordinator is None:
        return {
            "found": False,
            "language": lang,
            "server_now_utc": now_iso,
            "entry_id": None,
            "gateway_connected": None,
            "initializing": False,
            "can_manage": False,
            "units": [],
        }

    ordered_rooms = coordinator_ordered_rooms(coordinator)
    entity_index = resolve_entry_entity_index(
        hass, coordinator.entry_id, (room.key for room in ordered_rooms)
    )
    rows_with_sigs = [
        _build_device_config_hub_unit(coordinator, room, entity_index.units.get(room.key, {}))
        for room in ordered_rooms
    ]
    _compute_majority_differences(rows_with_sigs)

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "gateway_connected": gateway_connected(coordinator.client.transport_diagnostics()),
        "initializing": coordinator.startup_in_progress,
        "can_manage": is_admin,
        "units": [row for row, _ in rows_with_sigs],
    }


def _empty_integration_settings(
    lang: str,
    now_iso: str,
    *,
    is_admin: bool,
) -> IntegrationSettingsPayload:
    return {
        "found": False,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": None,
        "can_manage": False,
        "integration_url": _INTEGRATION_URL if is_admin else None,
        "gateway_device_url": None,
        "show_sidebar_dashboard": DEFAULT_SHOW_SIDEBAR_DASHBOARD,
        "room_sort_mode": DEFAULT_ROOM_SORT_MODE,
        "room_order": [],
        "living_area_m2": None,
        "din_insulation_level": DEFAULT_DIN_INSULATION_LEVEL,
        "planner_moisture_protection_m3h": None,
        "planner_reduced_m3h": None,
        "planner_nominal_m3h": None,
        "planner_intensive_m3h": None,
        "resolved_nominal_m3h": None,
        "outdoor_temperature_entity": None,
        "filter_check_mode": DEFAULT_FILTER_CHECK_MODE,
        "filter_check_days": DEFAULT_FILTER_CHECK_DAYS,
        "filter_heating_season_hint": DEFAULT_FILTER_HEATING_SEASON_HINT,
        "max_requests_per_second": DEFAULT_MAX_REQUESTS_PER_SECOND,
        "min_requests_per_second": MIN_MAX_REQUESTS_PER_SECOND,
        "max_requests_per_second_limit": MAX_MAX_REQUESTS_PER_SECOND,
        "rooms": [],
        "gateway": None,
        "pairing": None,
    }


def build_integration_settings_response(
    hass: HomeAssistant,
    *,
    entry_id: str | None = None,
    language: str | None = None,
    is_admin: bool = False,
) -> IntegrationSettingsPayload:
    """Build runtime integration and dashboard options payload without performing I/O."""

    lang = resolve_language(hass, language)
    now = dt_util.utcnow()
    now_iso = now.isoformat()
    coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id)
    if coordinator is None:
        return _empty_integration_settings(lang, now_iso, is_admin=is_admin)

    entry = hass.config_entries.async_get_entry(coordinator.entry_id)
    options: Mapping[str, object] = entry.options if entry is not None else {}
    concept = VentilationConceptConfig.from_options(options)
    targets = resolve_ventilation_targets(concept)
    filter_cfg = FilterCheckConfig.from_options(options)
    sort_mode = parse_room_sort_mode(options.get(CONF_ROOM_SORT_MODE))
    ordered_rooms = coordinator_ordered_rooms(coordinator)
    known_keys = {room.key for room in ordered_rooms}
    room_order = [
        key for key in parse_room_order(options.get(CONF_ROOM_ORDER)) if key in known_keys
    ]

    raw_rate = options.get(CONF_MAX_REQUESTS_PER_SECOND, DEFAULT_MAX_REQUESTS_PER_SECOND)
    request_rate = (
        float(raw_rate)
        if is_finite_number(raw_rate)
        and MIN_MAX_REQUESTS_PER_SECOND <= float(raw_rate) <= MAX_MAX_REQUESTS_PER_SECOND
        else DEFAULT_MAX_REQUESTS_PER_SECOND
    )
    raw_sidebar = options.get(CONF_SHOW_SIDEBAR_DASHBOARD, DEFAULT_SHOW_SIDEBAR_DASHBOARD)
    show_sidebar = raw_sidebar if isinstance(raw_sidebar, bool) else DEFAULT_SHOW_SIDEBAR_DASHBOARD

    dev_reg = dr.async_get(hass)
    rooms_payload: list[IntegrationSettingsRoomPayload] = []
    for room in ordered_rooms:
        device = dev_reg.async_get_device_by_identifier(
            room_identifier(room.key), coordinator.entry_id
        )
        _level, floor_name = device_floor_info(hass, device)
        rooms_payload.append(
            {
                "key": room.key,
                "name": coordinator.unit_display_name(room),
                "profile_label": profile_label(room.profile),
                "slave": room.slave,
                "floor_name": floor_name,
                "has_humidity_sensor": room.profile in HUMIDITY_PROFILES,
                "volume_m3": concept.room_volume(room.key),
                "surface_temperature_entity": concept.surface_temperature_entity(room.key),
                "device_url": device_url(
                    device.id if device is not None else None,
                    is_admin=is_admin,
                ),
            }
        )

    identity = gateway_identity_fields(coordinator)
    raw_clock = getattr(coordinator, "gateway_clock_status", None)
    cached_clock = raw_clock if isinstance(raw_clock, GatewayClockStatus) else None
    raw_clock_sampled = getattr(coordinator, "gateway_clock_read_at_utc", None)
    cached_clock_sampled = raw_clock_sampled if isinstance(raw_clock_sampled, datetime) else None
    clock_state, *_ = build_gateway_clock_summary(
        hass,
        cached_clock,
        now_utc=now,
        sampled_at_utc=cached_clock_sampled,
    )
    free_slaves = gateway_free_slaves(coordinator)
    gw_payload: IntegrationSettingsGatewayPayload = {
        "connected": gateway_connected(coordinator.client.transport_diagnostics()),
        "model_id": identity.model_id,
        "sw_version": identity.sw_version,
        "sw_build_date": identity.sw_build_date,
        "clock_status": clock_state,
        "free_slot_count": len(free_slaves),
        "free_slaves": free_slaves,
        "max_units": MAX_GATEWAY_UNITS,
        "self_test_running": is_self_test_running(coordinator),
    }
    raw_pairing = getattr(coordinator, "pairing", None)
    pairing_payload: GatewayPairingPayload | None = (
        serialize_pairing_snapshot(raw_pairing.snapshot)
        if is_admin and isinstance(raw_pairing, GatewayPairingRunner)
        else None
    )

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "can_manage": is_admin,
        "integration_url": _INTEGRATION_URL if is_admin else None,
        "gateway_device_url": device_url(coordinator.gateway_device_id, is_admin=is_admin),
        "show_sidebar_dashboard": show_sidebar,
        "room_sort_mode": sort_mode,
        "room_order": room_order,
        "living_area_m2": concept.living_area_m2,
        "din_insulation_level": concept.insulation_level,
        "planner_moisture_protection_m3h": concept.planner_moisture_protection_m3h,
        "planner_reduced_m3h": concept.planner_reduced_m3h,
        "planner_nominal_m3h": concept.planner_nominal_m3h,
        "planner_intensive_m3h": concept.planner_intensive_m3h,
        "resolved_nominal_m3h": (
            opt_finite_round(targets.nominal_m3h, 1) if targets is not None else None
        ),
        "outdoor_temperature_entity": concept.outdoor_temperature_entity,
        "filter_check_mode": filter_cfg.mode,
        "filter_check_days": filter_cfg.threshold_days,
        "filter_heating_season_hint": filter_cfg.heating_season_hint,
        "max_requests_per_second": request_rate,
        "min_requests_per_second": MIN_MAX_REQUESTS_PER_SECOND,
        "max_requests_per_second_limit": MAX_MAX_REQUESTS_PER_SECOND,
        "rooms": rooms_payload,
        "gateway": gw_payload,
        "pairing": pairing_payload,
    }
