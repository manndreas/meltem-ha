"""In-memory WebSocket builders for unit settings, filter maintenance, and system health cards."""

from __future__ import annotations

import time
from collections.abc import Mapping
from datetime import UTC, datetime
from operator import itemgetter
from types import MappingProxyType
from typing import TYPE_CHECKING, Final

from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from ..coercion import is_finite_number, opt_finite_round, opt_int, opt_int_or_none, opt_str
from ..const import (
    CONF_CONNECTION_TYPE,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    CONNECTION_SERIAL,
    CONTROL_SETTING_LIMITS,
    DOMAIN,
    EXTERNAL_INPUT_LIMITS,
    READ_GROUP_ENTITY_KEYS,
    profile_label,
    profile_max_airflow,
)
from ..cumulative_diagnostics import CumulativeDiagnostics
from ..diagnostics import SecretTarget, connection_secrets, redact_error
from ..filter_maintenance import (
    FilterCheckConfig,
    FilterMaintenanceStore,
    is_filter_check_recommended,
)
from ..i18n import normalize_language
from ..issue_report import anonymized_unit_labels, build_issue_report_url
from ..models import (
    EMPTY_READ_HEALTH,
    EMPTY_ROOM_STATE,
    GatewayRfStatistics,
    RoomConfig,
    RoomReadError,
    RoomState,
    gateway_connected,
    room_has_entity,
)
from ..read_health import group_stale
from ..reference_facts import (
    SeriesMaintenanceGuide,
    maintenance_guides_for_profiles,
    unit_series_for_profile,
)
from ..self_test import SelfTestRunner
from ..write_confirmation import (
    CONTROL_SETTING_WRITE_PREFIX,
    EXTERNAL_INPUT_WRITE_PREFIX,
    confirmation_status,
)
from ._widget_common import (
    entry_secret,
    optional_room_value,
    resolve_entry_entity_index,
    resolve_loaded_coordinator,
    resolve_room,
    room_view_path,
    setting_write_status,
    write_status_detail,
    write_status_wire,
)
from .schemas import (
    ConnectionKind,
    FilterHistoryEntryPayload,
    FilterMaintenanceItemPayload,
    FilterMaintenancePayload,
    FilterReferenceGuidePayload,
    FilterReferenceItemPayload,
    SettingFieldPayload,
    SettingUnitKind,
    SystemHealthCumulativeCountersPayload,
    SystemHealthGatewayPayload,
    SystemHealthPayload,
    SystemHealthReadGroupPayload,
    SystemHealthSelfTestPayload,
    SystemHealthSelfTestStepPayload,
    SystemHealthSelfTestUnitPayload,
    SystemHealthUnitPayload,
    SystemHealthWriteItemPayload,
    UnitSettingsPayload,
    WriteStatusKind,
)

if TYPE_CHECKING:
    from ..coordinator import MeltemDataUpdateCoordinator

__all__ = [
    "build_filter_maintenance_response",
    "build_system_health_response",
    "build_unit_settings_response",
]

_SECONDS_PER_DAY: Final = 86_400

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

_SETTING_UNIT_BY_KEY: Final[Mapping[str, SettingUnitKind]] = MappingProxyType(
    {
        **dict(_HUMIDITY_CONTROL_FIELDS),
        **dict(_CO2_CONTROL_FIELDS),
        **dict(_EXTERNAL_INPUT_FIELDS),
    }
)

_UNIT_SETTINGS_ENTITY_KEYS: Final[tuple[str, ...]] = (
    "connectivity",
    "operation_mode",
    "humidity_extract_air",
    "co2_extract_air",
)

_WRITE_SEVERITY_ORDER: Final[Mapping[WriteStatusKind, int]] = MappingProxyType(
    {
        "failed": 0,
        "mismatch": 1,
        "unconfirmed": 2,
        "pending": 3,
        "unverifiable": 4,
        "confirmed": 5,
        "superseded": 6,
    }
)

_CUMULATIVE_ENTITY_KEYS: Final[tuple[tuple[str, str], ...]] = (
    ("modbus_attempts_total", "gateway_modbus_attempts_total"),
    ("modbus_failures_total", "gateway_modbus_failures_total"),
    ("link_recycles_total", "gateway_link_recycles_total"),
    ("failed_read_groups_total", "gateway_failed_read_groups_total"),
    ("write_issues_total", "gateway_write_issues_total"),
)

_SYSTEM_HEALTH_UNIT_ENTITY_KEYS: Final[tuple[str, ...]] = (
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

_SYSTEM_HEALTH_GATEWAY_ENTITY_KEYS: Final[tuple[str, ...]] = (
    "gateway_connectivity",
    "gateway_connected_devices",
    "gateway_response_time",
    "gateway_success_rate",
    "gateway_last_answer",
    "gateway_uptime",
    "gateway_rf_load_current_hour",
    "gateway_rf_messages_current_hour",
)

_INTEGRATION_URL: Final = f"/config/integrations/integration/{DOMAIN}"
_REPAIRS_URL: Final = "/config/repairs"


def _device_url(device_id: str | None, *, is_admin: bool) -> str | None:
    return f"/config/devices/device/{device_id}" if is_admin and device_id else None


def _redacted_error_or_none(
    message: object,
    secret: SecretTarget,
    *,
    include_errors: bool,
) -> str | None:
    if not include_errors or (cleaned := opt_str(message)) is None:
        return None
    return redact_error(cleaned, secret)


def _timestamp_to_iso(raw_ts: object) -> str | None:
    if not is_finite_number(raw_ts):
        return None
    try:
        return datetime.fromtimestamp(raw_ts, tz=UTC).isoformat()
    except OverflowError, OSError, ValueError:
        return None


def _setting_unit_for_write_key(write_key: str) -> str:
    if write_key.startswith(CONTROL_SETTING_WRITE_PREFIX):
        return _SETTING_UNIT_BY_KEY.get(write_key.removeprefix(CONTROL_SETTING_WRITE_PREFIX), "")
    if write_key.startswith(EXTERNAL_INPUT_WRITE_PREFIX):
        return _SETTING_UNIT_BY_KEY.get(write_key.removeprefix(EXTERNAL_INPUT_WRITE_PREFIX), "")
    return ""


def _build_setting_field(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    key: str,
    unit: SettingUnitKind,
    *,
    entity_id: str | None,
    enabled: bool | None = None,
    limits: tuple[int, int, int],
    value: int | None,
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
        "enabled": entity_id is not None if enabled is None else enabled,
        "value": value,
        "min_value": min_val,
        "max_value": max_val,
        "step": step,
        "unit": unit,
        "write_status": write_status,
        "write_status_detail": write_detail,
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
    """Build sensor control curves and opt-in external-input metadata without Modbus reads."""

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
        return {
            "found": False,
            "language": lang,
            "server_now_utc": now_iso,
            "entry_id": coordinator.entry_id if coordinator is not None else None,
            "unit_key": None,
            "device_url": None,
            "name": "",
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
            fields.append(
                _build_setting_field(
                    coordinator,
                    room.key,
                    key,
                    unit_label,
                    entity_id=field_entity_id if is_admin else None,
                    enabled=field_entity_id is not None,
                    limits=CONTROL_SETTING_LIMITS[key],
                    value=opt_int_or_none(getattr(state, key, None)) if ctrl_ok else None,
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
        ext_fields.append(
            _build_setting_field(
                coordinator,
                room.key,
                key,
                unit_label,
                entity_id=field_entity_id if is_admin else None,
                enabled=is_enabled,
                limits=EXTERNAL_INPUT_LIMITS[key],
                # Strictly opt-in: only inspect cached value when the entity is enabled and available.
                value=(
                    opt_int_or_none(coordinator.external_input_value(room.key, key))
                    if is_enabled and available
                    else None
                ),
                write_key=f"{EXTERNAL_INPUT_WRITE_PREFIX}{key}" if is_enabled else None,
                lang=lang,
                secret=secret,
                include_errors=is_admin,
            )
        )

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "unit_key": room.key,
        "device_url": _device_url(device_id, is_admin=is_admin),
        "name": coordinator.unit_display_name(room),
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
        "entities": {key: entities[key] for key in _UNIT_SETTINGS_ENTITY_KEYS if key in entities},
    }


def _filter_sort_key(
    room_key: str,
    item: FilterMaintenanceItemPayload,
) -> tuple[int, int, str, str]:
    days = item["days_until_filter_change"]
    folded_name = item["name"].casefold()
    if item["filter_change_due"] is True or (days is not None and days <= 0):
        return (0, 0, folded_name, room_key)
    if days is not None:
        return (1, days, folded_name, room_key)
    return (2, 0, folded_name, room_key)


def _coordinator_filter_store(
    coordinator: MeltemDataUpdateCoordinator,
) -> FilterMaintenanceStore | None:
    raw = getattr(coordinator, "filter_maintenance", None)
    return raw if isinstance(raw, FilterMaintenanceStore) else None


def _coordinator_filter_check_config(
    coordinator: MeltemDataUpdateCoordinator,
) -> FilterCheckConfig:
    cfg_fn = getattr(coordinator, "filter_check_config", None)
    if callable(cfg_fn):
        result = cfg_fn()
        if isinstance(result, FilterCheckConfig):
            return result
    return FilterCheckConfig()


def _coordinator_filter_check_recommended(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    *,
    filter_ok: bool,
    days_until_filter_change: int | None,
    filter_change_due: bool | None,
    config: FilterCheckConfig,
    acknowledged: bool,
) -> bool | None:
    rec_fn = getattr(coordinator, "filter_check_recommended", None)
    if callable(rec_fn):
        result = rec_fn(room_key)
        if isinstance(result, bool) or result is None:
            return result
    if not filter_ok:
        return None
    return is_filter_check_recommended(
        days_until_filter_change=days_until_filter_change,
        filter_change_due=filter_change_due,
        config=config,
        acknowledged=acknowledged,
    )


def _coordinator_heating_season_hint(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
) -> bool:
    hint_fn = getattr(coordinator, "filter_heating_season_hint", None)
    if callable(hint_fn):
        return hint_fn(room_key) is True
    return False


def _build_reference_guide(guide: SeriesMaintenanceGuide) -> FilterReferenceGuidePayload:
    filters: list[FilterReferenceItemPayload] = [
        {
            "article_number": spec.article_number,
            "filter_type": spec.filter_type,
            "position": spec.position,
            "filter_class": spec.filter_class,
            "standard": spec.standard,
            "end_disc_color": spec.end_disc_color,
            "note_key": spec.note_key,
            "shop_url": spec.shop_url,
        }
        for spec in guide.filters
    ]
    return {
        "series": guide.series,
        "series_label": guide.series_label,
        "recommended_kit_articles": guide.recommended_kit_articles,
        "heat_exchanger_vacuum_allowed": guide.heat_exchanger_vacuum_allowed,
        "flaps_block_when_powered": guide.flaps_block_when_powered,
        "legacy_soiling_monitor_possible": guide.legacy_soiling_monitor_possible,
        "shop_url": guide.shop_url,
        "filters": filters,
    }


def build_filter_maintenance_response(
    hass: HomeAssistant,
    *,
    entry_id: str | None = None,
    language: str | None = None,
    is_admin: bool = False,
) -> FilterMaintenancePayload:
    """Build urgency-sorted filter countdowns, lifecycle history, and reference guides."""

    lang = normalize_language(language or hass.config.language)
    now_iso = dt_util.utcnow().isoformat()
    coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id)
    if coordinator is None:
        return {
            "found": False,
            "language": lang,
            "server_now_utc": now_iso,
            "entry_id": None,
            "can_manage": False,
            "check_threshold_days": None,
            "filters": [],
            "reference_guides": [],
        }

    store = _coordinator_filter_store(coordinator)
    cfg = _coordinator_filter_check_config(coordinator)
    entity_index = resolve_entry_entity_index(
        hass, coordinator.entry_id, (room.key for room in coordinator.rooms)
    )
    sortable_filters: list[tuple[tuple[int, int, str, str], FilterMaintenanceItemPayload]] = []

    for room in coordinator.rooms:
        state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
        room_entities = entity_index.units[room.key]
        available = coordinator.last_update_success and coordinator.room_available(room.key)
        filter_ok = available and coordinator.read_group_available(room.key, "filter")
        filter_due = state.filter_change_due if filter_ok else None
        days_left = state.days_until_filter_change if filter_ok else None
        check_acknowledged = (
            store.is_check_acknowledged(
                room.key,
                threshold_days=cfg.effective_threshold_days,
                current_days=days_left,
            )
            if store is not None
            else False
        )
        check_recommended = _coordinator_filter_check_recommended(
            coordinator,
            room.key,
            filter_ok=filter_ok,
            days_until_filter_change=days_left,
            filter_change_due=filter_due,
            config=cfg,
            acknowledged=check_acknowledged,
        )
        heating_season_hint = _coordinator_heating_season_hint(coordinator, room.key)
        records = store.history(room.key) if store is not None else ()
        latest = records[0] if records else None
        history: list[FilterHistoryEntryPayload] = [
            {
                "changed_at": record.changed_at,
                "previous_remaining_days": record.previous_remaining_days,
                "new_remaining_days": record.new_remaining_days,
            }
            for record in records
        ]

        item: FilterMaintenanceItemPayload = {
            "unit_key": room.key,
            "name": coordinator.unit_display_name(room),
            "profile_label": profile_label(room.profile),
            "series": unit_series_for_profile(room.profile),
            "available": available,
            "filter_change_due": filter_due,
            "days_until_filter_change": days_left,
            "check_recommended": check_recommended,
            "check_acknowledged": check_acknowledged,
            "heating_season_hint": heating_season_hint,
            "last_changed_at": latest.changed_at if latest is not None else None,
            "history": history,
            "operating_hours": optional_room_value(
                coordinator,
                room.key,
                room_entities,
                "operating_hours",
                state.operating_hours,
                requires_room_available=True,
            ),
            "fan_motor_hours": optional_room_value(
                coordinator,
                room.key,
                room_entities,
                "fan_motor_hours",
                state.fan_motor_hours,
                requires_room_available=True,
            ),
            "filter_entity_id": room_entities.get("filter_change_due"),
            "days_entity_id": room_entities.get("days_until_filter_change"),
            "check_entity_id": room_entities.get("filter_check_recommended"),
            "last_change_entity_id": room_entities.get("last_filter_change"),
            "operating_hours_entity_id": room_entities.get("operating_hours"),
            "fan_motor_hours_entity_id": room_entities.get("fan_motor_hours"),
            "navigation_path": room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave),
        }
        sortable_filters.append((_filter_sort_key(room.key, item), item))

    sortable_filters.sort(key=itemgetter(0))
    reference_guides = [
        _build_reference_guide(guide)
        for guide in maintenance_guides_for_profiles(room.profile for room in coordinator.rooms)
    ]
    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "can_manage": is_admin,
        "check_threshold_days": cfg.effective_threshold_days,
        "filters": [item for _, item in sortable_filters],
        "reference_guides": reference_guides,
    }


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


def _connection_kind(entry_data: Mapping[str, object] | None) -> ConnectionKind:
    raw = (
        entry_data.get(CONF_CONNECTION_TYPE, CONNECTION_SERIAL) if entry_data is not None else None
    )
    if raw == CONNECTION_RTU_OVER_TCP:
        return "rtu_over_tcp"
    if raw == CONNECTION_MODBUS_TCP:
        return "modbus_tcp"
    return "serial"


def _build_unit_read_groups(
    room: RoomConfig,
    state: RoomState,
    *,
    secret: SecretTarget,
    include_errors: bool,
) -> list[SystemHealthReadGroupPayload]:
    health_by_group = dict(state.group_read_health)
    read_groups: list[SystemHealthReadGroupPayload] = []
    for group_key, entity_keys in READ_GROUP_ENTITY_KEYS.items():
        if not room.supports_any(entity_keys):
            continue
        health = health_by_group.get(group_key, EMPTY_READ_HEALTH)
        read_groups.append(
            {
                "group": group_key,
                "stale": group_stale(state, group_key),
                "consecutive_failures": health.consecutive_failures,
                "last_successful_read": (
                    health.last_successful_read.isoformat()
                    if health.last_successful_read is not None
                    else None
                ),
                "last_attempt": (
                    health.last_attempt.isoformat() if health.last_attempt is not None else None
                ),
                "last_error": _redacted_error_or_none(
                    health.last_error, secret, include_errors=include_errors
                ),
            }
        )
    return read_groups


def _build_unit_recent_writes(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    *,
    now: datetime,
    now_monotonic: float,
    lang: str,
    secret: SecretTarget,
    include_errors: bool,
) -> list[SystemHealthWriteItemPayload]:
    room_writes = coordinator.write_confirmations.for_room(room_key)
    if not room_writes:
        return []
    recent_writes: list[SystemHealthWriteItemPayload] = []
    for write_key, confirmation in room_writes.items():
        status = write_status_wire(
            confirmation_status(confirmation, now=now, now_monotonic=now_monotonic)
        )
        recent_writes.append(
            {
                "write_key": write_key,
                "status": status,
                "last_error": write_status_detail(
                    confirmation,
                    status,
                    lang=lang,
                    secret=secret,
                    unit=_setting_unit_for_write_key(write_key),
                    include_errors=include_errors,
                ),
            }
        )
    recent_writes.sort(key=lambda item: (_WRITE_SEVERITY_ORDER[item["status"]], item["write_key"]))
    return recent_writes


def _build_cumulative_payload(
    coordinator: MeltemDataUpdateCoordinator,
    gw_entities: Mapping[str, str],
    *,
    is_admin: bool = False,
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


def _build_system_health_gateway(
    coordinator: MeltemDataUpdateCoordinator,
    gw_entities: Mapping[str, str],
    *,
    connection_type: ConnectionKind,
    available_count: int,
    secret: SecretTarget,
    is_admin: bool,
) -> SystemHealthGatewayPayload:
    transport = coordinator.client.transport_diagnostics()

    # Strictly opt-in gateway observations: inspect cached values only if entity is enabled.
    reported_devices = (
        opt_int_or_none(coordinator.optional_gateway_value("connected_devices"))
        if "gateway_connected_devices" in gw_entities
        else None
    )
    raw_uptime = (
        opt_int_or_none(coordinator.optional_gateway_value("uptime"))
        if "gateway_uptime" in gw_entities
        else None
    )
    uptime_days = (
        opt_finite_round(raw_uptime / _SECONDS_PER_DAY, 1)
        if raw_uptime is not None and raw_uptime >= 0
        else None
    )

    rf_load_current: float | None = None
    rf_messages_current: int | None = None
    want_rf_load = "gateway_rf_load_current_hour" in gw_entities
    want_rf_messages = "gateway_rf_messages_current_hour" in gw_entities
    if (want_rf_load or want_rf_messages) and isinstance(
        rf_stats := coordinator.optional_gateway_value("rf_statistics"),
        GatewayRfStatistics,
    ):
        if want_rf_load:
            rf_load_current = opt_finite_round(rf_stats.load_current_hour, 2)
        if want_rf_messages:
            rf_messages_current = opt_int_or_none(rf_stats.messages_current_hour)

    last_job_err = coordinator.last_job_error
    return {
        "connected": gateway_connected(transport),
        "connection_type": connection_type,
        "configured_unit_count": len(coordinator.rooms),
        "available_unit_count": available_count,
        "reported_device_count": reported_devices,
        "mean_response_time_ms": opt_finite_round(transport.get("mean_response_time_ms")),
        "request_success_rate": opt_finite_round(transport.get("request_success_rate")),
        "last_answer_iso": _timestamp_to_iso(transport.get("last_answer_timestamp")),
        "consecutive_timeouts": max(0, opt_int(transport.get("consecutive_timeouts"))),
        "backoff_seconds": opt_finite_round(coordinator.backoff_seconds),
        "last_job_error": (
            redact_error(opt_str(str(last_job_err)) or type(last_job_err).__name__, secret)
            if is_admin and last_job_err is not None
            else None
        ),
        "uptime_days": uptime_days,
        "rf_load_current_hour": rf_load_current,
        "rf_messages_current_hour": rf_messages_current,
        "device_url": _device_url(coordinator.gateway_device_id, is_admin=is_admin),
        "entities": {
            key: gw_entities[key]
            for key in _SYSTEM_HEALTH_GATEWAY_ENTITY_KEYS
            if key in gw_entities
        },
    }


def _build_system_health_unit(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    room_entities: Mapping[str, str],
    device_id: str | None,
    *,
    available: bool,
    room_err: RoomReadError | None,
    now: datetime,
    now_monotonic: float,
    lang: str,
    secret: SecretTarget,
    is_admin: bool,
) -> SystemHealthUnitPayload:
    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    status_ok = available and coordinator.read_group_available(room.key, "status")
    last_update_dt = coordinator.last_successful_room_update(room.key)
    return {
        "key": room.key,
        "name": coordinator.unit_display_name(room),
        "profile_label": profile_label(room.profile),
        "slave": room.slave,
        "device_url": _device_url(device_id, is_admin=is_admin),
        "navigation_path": room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave),
        "available": available,
        "connectivity": coordinator.room_connectivity(room.key),
        "data_health_stale": coordinator.data_health_stale(room.key),
        "last_successful_update": (
            last_update_dt.isoformat() if last_update_dt is not None else None
        ),
        "last_room_error": _redacted_error_or_none(
            room_err.message if room_err is not None else None,
            secret,
            include_errors=is_admin,
        ),
        "rf_signal_strength": optional_room_value(
            coordinator,
            room.key,
            room_entities,
            "rf_signal_strength",
            state.rf_signal_strength,
            requires_room_available=False,
        ),
        "rf_last_seen_age_seconds": optional_room_value(
            coordinator,
            room.key,
            room_entities,
            "rf_last_seen_age_seconds",
            state.rf_last_seen_age_seconds,
            requires_room_available=False,
        ),
        "rf_comm_status": optional_room_value(
            coordinator,
            room.key,
            room_entities,
            "rf_comm_status",
            state.rf_comm_status,
            requires_room_available=False,
        ),
        "error_status": state.error_status if status_ok else None,
        "device_fault": optional_room_value(
            coordinator,
            room.key,
            room_entities,
            "device_fault",
            state.device_fault,
            requires_room_available=False,
        ),
        "value_error_status": optional_room_value(
            coordinator,
            room.key,
            room_entities,
            "value_error_status",
            state.value_error_status,
            requires_room_available=False,
        ),
        "read_groups": _build_unit_read_groups(
            room,
            state,
            secret=secret,
            include_errors=is_admin,
        ),
        "recent_writes": _build_unit_recent_writes(
            coordinator,
            room.key,
            now=now,
            now_monotonic=now_monotonic,
            lang=lang,
            secret=secret,
            include_errors=is_admin,
        ),
        "entities": {
            key: room_entities[key]
            for key in _SYSTEM_HEALTH_UNIT_ENTITY_KEYS
            if key in room_entities
        },
    }


def _build_self_test_payload(
    coordinator: MeltemDataUpdateCoordinator,
    *,
    secret: SecretTarget,
    gateway_is_connected: bool | None,
) -> SystemHealthSelfTestPayload:
    raw_runner = getattr(coordinator, "self_test", None)
    runner = raw_runner if isinstance(raw_runner, SelfTestRunner) else None
    if runner is None:
        return {
            "status": "idle",
            "can_run": False,
            "started_at": None,
            "finished_at": None,
            "current_room_key": None,
            "current_step": None,
            "completed_units": 0,
            "total_units": 0,
            "units": [],
        }

    snapshot = runner.snapshot()
    can_run = bool(
        not runner.is_running and len(coordinator.rooms) > 0 and gateway_is_connected is not False
    )
    units: list[SystemHealthSelfTestUnitPayload] = []
    for unit in snapshot.units:
        room = coordinator.room_config(unit.room_key)
        name = coordinator.unit_display_name(room) if room is not None else unit.room_key
        steps: list[SystemHealthSelfTestStepPayload] = []
        for step in unit.steps:
            settle = opt_finite_round(step.settle_seconds, 1)
            steps.append(
                {
                    "step": step.step,
                    "target_airflow": step.target_airflow,
                    "supply_measured": step.supply_measured,
                    "extract_measured": step.extract_measured,
                    "supply_deviation": step.supply_deviation,
                    "extract_deviation": step.extract_deviation,
                    "settle_seconds": settle if settle is not None and settle >= 0.0 else 0.0,
                    "verdict": step.verdict,
                    "detail": step.detail,
                }
            )
        units.append(
            {
                "room_key": unit.room_key,
                "name": name,
                "slave": unit.slave,
                "verdict": unit.verdict,
                "restored": unit.restored,
                "restore_error": _redacted_error_or_none(
                    unit.restore_error,
                    secret,
                    include_errors=True,
                ),
                "skip_reason": unit.skip_reason,
                "abort_reason": unit.abort_reason,
                "steps": steps,
            }
        )
    return {
        "status": snapshot.status,
        "can_run": can_run,
        "started_at": snapshot.started_at,
        "finished_at": snapshot.finished_at,
        "current_room_key": snapshot.current_room_key,
        "current_step": snapshot.current_step,
        "completed_units": snapshot.completed_units,
        "total_units": snapshot.total_units,
        "units": units,
    }


def build_system_health_response(
    hass: HomeAssistant,
    *,
    entry_id: str | None = None,
    language: str | None = None,
    is_admin: bool = False,
) -> SystemHealthPayload:
    """Build gateway link telemetry, unit read/write health, and cumulative stats from memory."""

    lang = normalize_language(language or hass.config.language)
    now = dt_util.utcnow()
    now_iso = now.isoformat()
    coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id)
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
            "issue_report_url": None,
            "self_test": None,
        }

    entry = hass.config_entries.async_get_entry(coordinator.entry_id)
    entry_data = entry.data if entry is not None else None
    secret = connection_secrets(entry_data) if entry_data is not None else ()
    connection_type = _connection_kind(entry_data)
    now_monotonic = time.monotonic()
    entity_index = resolve_entry_entity_index(
        hass, coordinator.entry_id, (room.key for room in coordinator.rooms)
    )
    gw_entities = entity_index.gateway
    last_room_errors = coordinator.last_room_errors
    units: list[SystemHealthUnitPayload] = []
    available_count = 0

    for room in coordinator.rooms:
        available = coordinator.last_update_success and coordinator.room_available(room.key)
        if available:
            available_count += 1
        units.append(
            _build_system_health_unit(
                coordinator,
                room,
                entity_index.units[room.key],
                entity_index.unit_device_ids[room.key],
                available=available,
                room_err=last_room_errors.get(room.key),
                now=now,
                now_monotonic=now_monotonic,
                lang=lang,
                secret=secret,
                is_admin=is_admin,
            )
        )

    gw_payload = _build_system_health_gateway(
        coordinator,
        gw_entities,
        connection_type=connection_type,
        available_count=available_count,
        secret=secret,
        is_admin=is_admin,
    )
    issue_report_url: str | None = None
    self_test_payload: SystemHealthSelfTestPayload | None = None
    if is_admin:
        self_test_payload = _build_self_test_payload(
            coordinator,
            secret=secret,
            gateway_is_connected=gw_payload["connected"],
        )
        raw_runner = getattr(coordinator, "self_test", None)
        summary_lines = (
            raw_runner.summary_lines(anonymized_unit_labels(coordinator.rooms))
            if isinstance(raw_runner, SelfTestRunner)
            else ()
        )
        issue_report_url = build_issue_report_url(
            hass,
            coordinator,
            entry,
            self_test_summary_lines=summary_lines,
        )

    return {
        "found": True,
        "language": lang,
        "server_now_utc": now_iso,
        "entry_id": coordinator.entry_id,
        "gateway": gw_payload,
        "units": units,
        "cumulative": _build_cumulative_payload(coordinator, gw_entities, is_admin=is_admin),
        "integration_url": _INTEGRATION_URL if is_admin else None,
        "repairs_url": _REPAIRS_URL if is_admin else None,
        "issue_report_url": issue_report_url,
        "self_test": self_test_payload,
    }
