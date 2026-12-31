"""In-memory WebSocket builders for unit settings, weekly schedules, and device config hub."""

from __future__ import annotations

from collections import Counter
from collections.abc import Hashable, Mapping
from datetime import datetime
from types import MappingProxyType
from typing import TYPE_CHECKING, Final

from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from ..coercion import is_finite_number, is_strict_int, opt_int_or_none, parse_iso_utc
from ..const import (
    APP_PROGRAM_OPERATION_MODES,
    CONTROL_SETTING_LIMITS,
    DEVICE_SETTING_WRITE_PREFIX,
    EXTERNAL_INPUT_LIMITS,
    HUMIDITY_PROFILES,
    OPERATION_MODE_TEMPERATURE_PROGRAM,
    SCHEDULE_MAX_PER_DAY,
    SCHEDULE_MAX_SLOTS,
    profile_label,
    profile_max_airflow,
)
from ..device_settings import (
    device_setting_step,
    device_settings_for_profile,
)
from ..diagnostics import SecretTarget
from ..i18n import normalize_language
from ..models import (
    EMPTY_ROOM_STATE,
    RoomConfig,
    ScheduleSwitchPoint,
    gateway_connected,
    room_has_entity,
)
from ..schedule import schedule_modes_for_profile, schedule_point_signature
from ..write_confirmation import CONTROL_SETTING_WRITE_PREFIX, EXTERNAL_INPUT_WRITE_PREFIX
from ._widget_common import (
    entry_secret,
    resolve_entry_entity_index,
    resolve_loaded_coordinator,
    resolve_room,
    room_view_path,
    setting_write_status,
)
from .schemas import (
    DeviceConfigHubPayload,
    DeviceConfigHubUnitPayload,
    PresetAirflowsPayload,
    ScheduleCopyTargetPayload,
    ScheduleModeKind,
    ScheduleSwitchPointPayload,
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
    "build_unit_schedule_response",
    "build_unit_settings_response",
]

_HUMIDITY_CONTROL_FIELDS: Final[tuple[tuple[str, SettingUnitKind], ...]] = (
    ("humidity_starting_point", "%"),
    ("humidity_min_level", "%"),
    ("humidity_max_level", "%"),
)

_CO2_CONTROL_FIELDS: Final[tuple[tuple[str, SettingUnitKind], ...]] = (
    ("co2_starting_point", "ppm"),
    ("co2_min_level", "%"),
    ("co2_max_level", "%"),
)

_EXTERNAL_INPUT_FIELDS: Final[tuple[tuple[str, SettingUnitKind], ...]] = (
    ("external_input_level", "%"),
    ("external_input_on_delay", "min"),
    ("external_input_run_on", "min"),
)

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

_SCHEDULE_MODE_WIRE: Final[Mapping[str, ScheduleModeKind]] = MappingProxyType(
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


def _device_url(device_id: str | None, *, is_admin: bool) -> str | None:
    return f"/config/devices/device/{device_id}" if is_admin and device_id else None


def _cached_int_setting(
    coordinator: MeltemDataUpdateCoordinator, room_key: str, key: str
) -> int | None:
    val = coordinator.device_setting_value(room_key, key)
    return val if is_strict_int(val) else None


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


def _latest_iso_timestamp(timestamps: list[str]) -> str | None:
    best_iso: str | None = None
    best_dt: datetime | None = None
    for raw in timestamps:
        parsed = parse_iso_utc(raw, require_tz=True)
        if parsed is None:
            continue
        if best_dt is None or parsed > best_dt:
            best_dt = parsed
            best_iso = raw
    return best_iso


def _resolved_time_program_active(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    *,
    available: bool,
) -> bool | None:
    if not available:
        return None
    opt = coordinator.optimistic_time_program(room_key)
    if opt is not None:
        return opt
    if not coordinator.read_group_fresh(room_key, "flow_control"):
        return None
    return coordinator.safe_data.get(room_key, EMPTY_ROOM_STATE).time_program_active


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
    str | None,
    int,
    int,
]:
    specs = device_settings_for_profile(room.profile)
    number_fields: dict[str, SettingFieldPayload] = {}
    switch_fields: dict[str, SwitchSettingFieldPayload] = {}
    synced_timestamps: list[str] = []
    synced_count = 0

    for spec in specs:
        field_entity_id = entities.get(spec.key)
        unsupported = coordinator.device_setting_unsupported(room.key, spec.key)
        synced_at = coordinator.device_setting_synced_at(room.key, spec.key)
        write_key = f"{DEVICE_SETTING_WRITE_PREFIX}{spec.key}"
        is_enabled = not unsupported

        if spec.domain == "switch":
            bool_val = _cached_bool_setting(coordinator, room.key, spec.key)
            is_synced = not unsupported and synced_at is not None and bool_val is not None
            if is_synced and synced_at is not None:
                synced_count += 1
                synced_timestamps.append(synced_at)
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
        if is_synced and synced_at is not None:
            synced_count += 1
            synced_timestamps.append(synced_at)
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

    return (
        number_fields,
        switch_fields,
        _latest_iso_timestamp(synced_timestamps),
        synced_count,
        len(specs),
    )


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
            "profile": other.profile,
            "profile_label": profile_label(other.profile),
            "available": coordinator.last_update_success and coordinator.room_available(other.key),
        }
        for other in coordinator.rooms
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
        "profile": "",
        "profile_label": "",
        "max_airflow": 100,
        "available": False,
        "initializing": False,
        "gateway_connected": None,
        "can_manage": False,
        "operation_mode": None,
        "active_operation_mode": None,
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
        "device_settings_synced_at": None,
        "device_settings_synced_count": 0,
        "device_settings_total_count": 0,
        "copy_targets": [],
        "entities": {},
    }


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

    lang = normalize_language(language or hass.config.language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(
        hass, entity_id=entity_id, unit=unit, entry_id=entry_id
    )
    room = (
        None
        if coordinator is None
        else resolve_room(hass, coordinator, unit=unit, entity_id=entity_id)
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

    supports_humidity = any(room_has_entity(room, key) for key, _ in _HUMIDITY_CONTROL_FIELDS)
    supports_co2 = any(room_has_entity(room, key) for key, _ in _CO2_CONTROL_FIELDS)
    secret = entry_secret(hass, coordinator.entry_id)

    def _control_fields(
        specs: tuple[tuple[str, SettingUnitKind], ...],
    ) -> list[SettingFieldPayload]:
        fields: list[SettingFieldPayload] = []
        for key, unit_label in specs:
            field_entity_id = entities.get(key)
            val = opt_int_or_none(getattr(state, key, None)) if ctrl_ok else None
            fields.append(
                _build_setting_field(
                    coordinator,
                    room.key,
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

    humidity_fields = _control_fields(_HUMIDITY_CONTROL_FIELDS) if supports_humidity else []
    co2_fields = _control_fields(_CO2_CONTROL_FIELDS) if supports_co2 else []
    ext_fields: list[SettingFieldPayload] = []
    for key, unit_label in _EXTERNAL_INPUT_FIELDS:
        field_entity_id = entities.get(key)
        is_enabled = field_entity_id is not None
        # Strictly opt-in: only inspect cached value when the entity is enabled and available.
        ext_val = (
            opt_int_or_none(coordinator.external_input_value(room.key, key))
            if is_enabled and available
            else None
        )
        ext_fields.append(
            _build_setting_field(
                coordinator,
                room.key,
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

    (
        device_settings,
        device_switches,
        device_synced_at,
        device_synced_count,
        device_total_count,
    ) = _collect_room_device_settings(
        coordinator,
        room,
        entities,
        lang=lang,
        secret=secret,
        is_admin=is_admin,
    )
    active_mode = state.operation_mode if flow_ctrl_fresh else None
    room_init = coordinator.room_initializing(room.key)
    unit_initializing = room_init or (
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
        "device_url": _device_url(device_id, is_admin=is_admin),
        "name": coordinator.unit_display_name(room),
        "profile": room.profile,
        "profile_label": profile_label(room.profile),
        "max_airflow": profile_max_airflow(room.profile),
        "available": available,
        "initializing": unit_initializing,
        "gateway_connected": gateway_connected(coordinator.client.transport_diagnostics()),
        "can_manage": is_admin,
        "operation_mode": active_mode,
        "active_operation_mode": active_mode,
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
        "device_settings_synced_at": device_synced_at,
        "device_settings_synced_count": device_synced_count,
        "device_settings_total_count": device_total_count,
        "copy_targets": _copy_targets_for_room(coordinator, room.key),
        "entities": {key: entities[key] for key in _UNIT_SETTINGS_ENTITY_KEYS if key in entities},
    }


def _serialize_schedule_point_payload(point: ScheduleSwitchPoint) -> ScheduleSwitchPointPayload:
    return {
        "slot": point.slot,
        "day_of_week": point.day_of_week,
        "hour": point.hour,
        "minute": point.minute,
        "mode": _SCHEDULE_MODE_WIRE[point.mode],
        "supply_airflow": point.supply_airflow,
        "extract_airflow": point.extract_airflow,
    }


def _empty_unit_schedule(
    lang: str, now_iso: str, entry_id: str | None, today: int
) -> UnitSchedulePayload:
    return {
        "found": False,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": entry_id,
        "unit_key": None,
        "unit": None,
        "name": "",
        "profile": "",
        "profile_label": "",
        "available": False,
        "initializing": False,
        "gateway_connected": None,
        "can_manage": False,
        "today_day_of_week": today,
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

    lang = normalize_language(language or hass.config.language)
    now_iso = dt_util.utcnow().isoformat()
    today = dt_util.now().weekday()
    coordinator = resolve_loaded_coordinator(
        hass, entity_id=entity_id, unit=unit, entry_id=entry_id
    )
    room = (
        None
        if coordinator is None
        else resolve_room(hass, coordinator, unit=unit, entity_id=entity_id)
    )
    if coordinator is None or room is None:
        return _empty_unit_schedule(
            lang, now_iso, coordinator.entry_id if coordinator is not None else None, today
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
    for other in coordinator.rooms:
        if other.key == room.key:
            continue
        other_allowed = frozenset(schedule_modes_for_profile(other.profile))
        incompatible = [
            _SCHEDULE_MODE_WIRE[mode] for mode in used_modes if mode not in other_allowed
        ]
        copy_targets.append(
            {
                "key": other.key,
                "name": coordinator.unit_display_name(other),
                "profile": other.profile,
                "profile_label": profile_label(other.profile),
                "available": (
                    coordinator.last_update_success and coordinator.room_available(other.key)
                ),
                "incompatible_modes": incompatible,
            }
        )

    preset_airflows: PresetAirflowsPayload = {
        "low": _cached_int_setting(coordinator, room.key, "keypad_low_airflow"),
        "medium": _cached_int_setting(coordinator, room.key, "keypad_medium_airflow"),
        "high": _cached_int_setting(coordinator, room.key, "keypad_high_airflow"),
    }

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "unit_key": room.key,
        "unit": room.key,
        "name": coordinator.unit_display_name(room),
        "profile": room.profile,
        "profile_label": profile_label(room.profile),
        "available": available,
        "initializing": coordinator.room_initializing(room.key),
        "gateway_connected": gateway_connected(coordinator.client.transport_diagnostics()),
        "can_manage": is_admin,
        "today_day_of_week": today,
        "time_program_active": _resolved_time_program_active(
            coordinator, room.key, available=available
        ),
        "time_program_entity_id": entities.get("time_program"),
        "time_program_write_status": tp_write_status,
        "allowed_modes": [
            _SCHEDULE_MODE_WIRE[mode] for mode in schedule_modes_for_profile(room.profile)
        ],
        "points": [_serialize_schedule_point_payload(point) for point in raw_points],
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


def build_device_config_hub_response(
    hass: HomeAssistant,
    *,
    entry_id: str | None = None,
    language: str | None = None,
    is_admin: bool = False,
) -> DeviceConfigHubPayload:
    """Build the whole-house device-settings and schedule comparison matrix without I/O."""

    lang = normalize_language(language or hass.config.language)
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

    rooms = coordinator.rooms
    entity_index = resolve_entry_entity_index(
        hass, coordinator.entry_id, (room.key for room in rooms)
    )
    rows_with_sigs: list[tuple[DeviceConfigHubUnitPayload, Mapping[str, Hashable | None]]] = []

    for room in rooms:
        room_entities = entity_index.units.get(room.key, {})
        entity_id = room_entities.get("supply_level") or room_entities.get("extract_level")
        available = coordinator.last_update_success and coordinator.room_available(room.key)
        low = _cached_int_setting(coordinator, room.key, "keypad_low_airflow")
        med = _cached_int_setting(coordinator, room.key, "keypad_medium_airflow")
        high = _cached_int_setting(coordinator, room.key, "keypad_high_airflow")
        intensive_flow = _cached_int_setting(coordinator, room.key, "intensive_airflow")
        intensive_dur = _cached_int_setting(coordinator, room.key, "intensive_duration")
        standby_pause = _cached_int_setting(coordinator, room.key, "standby_pause_time")
        standby_flaps = _cached_bool_setting(coordinator, room.key, "standby_close_flaps")
        buzzer = _cached_bool_setting(coordinator, room.key, "filter_buzzer_enabled")

        points = coordinator.room_schedule(room.key)
        schedule_synced = coordinator.room_schedule_synced_at(room.key) is not None

        specs = device_settings_for_profile(room.profile)
        synced_timestamps: list[str] = []
        synced_tag_count = 0
        for spec in specs:
            synced_at = coordinator.device_setting_synced_at(room.key, spec.key)
            val = coordinator.device_setting_value(room.key, spec.key)
            if synced_at is not None and val is not None:
                synced_tag_count += 1
                synced_timestamps.append(synced_at)

        unit_row: DeviceConfigHubUnitPayload = {
            "key": room.key,
            "name": coordinator.unit_display_name(room),
            "profile": room.profile,
            "profile_label": profile_label(room.profile),
            "available": available,
            "initializing": coordinator.room_initializing(room.key),
            "room_path": room_view_path(room.key, rooms=rooms, slave=room.slave),
            "entity_id": entity_id,
            "low_airflow": low,
            "medium_airflow": med,
            "high_airflow": high,
            "intensive_airflow": intensive_flow,
            "intensive_duration": intensive_dur,
            "time_program_active": _resolved_time_program_active(
                coordinator, room.key, available=available
            ),
            "schedule_count": len(points),
            "schedule_synced": schedule_synced,
            "standby_pause_time": standby_pause,
            "standby_close_flaps": standby_flaps,
            "filter_buzzer_enabled": buzzer,
            "synced_tag_count": synced_tag_count,
            "total_tag_count": len(specs),
            "tags_synced_at": _latest_iso_timestamp(synced_timestamps),
            "differs_from_majority": False,
            "differing_columns": [],
        }

        presets_sig = (low, med, high) if any(v is not None for v in (low, med, high)) else None
        intensive_sig = (
            (intensive_flow, intensive_dur)
            if any(v is not None for v in (intensive_flow, intensive_dur))
            else None
        )
        schedule_sig = (
            tuple(sorted(schedule_point_signature(point) for point in points))
            if schedule_synced
            else None
        )
        standby_sig = (
            (standby_pause, standby_flaps, buzzer)
            if any(v is not None for v in (standby_pause, standby_flaps, buzzer))
            else None
        )
        rows_with_sigs.append(
            (
                unit_row,
                {
                    "presets": presets_sig,
                    "intensive": intensive_sig,
                    "schedule": schedule_sig,
                    "standby": standby_sig,
                },
            )
        )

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
