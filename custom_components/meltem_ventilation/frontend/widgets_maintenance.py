"""In-memory WebSocket builders for filter maintenance and system health cards."""

from __future__ import annotations

import time
from collections.abc import Mapping
from dataclasses import dataclass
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
    DEVICE_SETTING_WRITE_PREFIX,
    DOMAIN,
    MAX_GATEWAY_UNITS,
    OPTIONAL_ROOM_ENTITY_KEYS,
    READ_GROUP_ENTITY_KEYS,
    profile_label,
)
from ..cumulative_diagnostics import CumulativeDiagnostics
from ..device_settings import DEVICE_SETTINGS_BY_KEY
from ..diagnostics import SecretTarget, redact_error
from ..filter_maintenance import (
    FilterCheckConfig,
    FilterMaintenanceStore,
    is_filter_check_recommended,
)
from ..gateway_pairing import GatewayPairingRunner
from ..issue_report import anonymized_unit_labels, build_issue_report_url
from ..modbus_helpers import classify_transport_error
from ..models import (
    EMPTY_READ_HEALTH,
    EMPTY_ROOM_STATE,
    GatewayClockStatus,
    GatewayRfStatistics,
    RoomConfig,
    RoomReadError,
    RoomState,
    gateway_connected,
    read_group_active_for,
)
from ..read_health import group_stale
from ..reference_facts import (
    SeriesMaintenanceGuide,
    maintenance_guides_for_profiles,
)
from ..self_test import SelfTestRunner
from ..write_confirmation import (
    CONTROL_SETTING_WRITE_PREFIX,
    EXTERNAL_INPUT_WRITE_PREFIX,
    confirmation_status,
)
from ._widget_common import (
    CO2_CONTROL_FIELDS,
    EXTERNAL_INPUT_FIELDS,
    HUMIDITY_CONTROL_FIELDS,
    build_gateway_clock_summary,
    coordinator_ordered_rooms,
    device_url,
    entry_secret,
    gateway_free_slaves,
    gateway_identity_fields,
    has_actionable_stale_group,
    optional_room_value,
    resolve_entry_entity_index,
    resolve_language,
    resolve_loaded_coordinator,
    room_view_path,
    serialize_pairing_snapshot,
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
    GatewayPairingPayload,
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
    WriteStatusKind,
)

if TYPE_CHECKING:
    from ..coordinator import MeltemDataUpdateCoordinator

__all__ = [
    "build_filter_maintenance_response",
    "build_gateway_clock_summary",
    "build_system_health_response",
    "serialize_pairing_snapshot",
]

_SECONDS_PER_DAY: Final = 86_400

_SETTING_UNIT_BY_KEY: Final[Mapping[str, SettingUnitKind]] = MappingProxyType(
    {
        **dict(HUMIDITY_CONTROL_FIELDS),
        **dict(CO2_CONTROL_FIELDS),
        **dict(EXTERNAL_INPUT_FIELDS),
    }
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
_ADMIN_ONLY_WRITE_PREFIXES: Final[tuple[str, ...]] = (
    DEVICE_SETTING_WRITE_PREFIX,
    CONTROL_SETTING_WRITE_PREFIX,
    EXTERNAL_INPUT_WRITE_PREFIX,
)


@dataclass(frozen=True, slots=True)
class _GatewayOptionalTelemetry:
    """Strictly opt-in cached gateway diagnostic values."""

    reported_device_count: int | None
    uptime_days: float | None
    rf_load_current_hour: float | None
    rf_messages_current_hour: int | None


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
    if write_key.startswith(DEVICE_SETTING_WRITE_PREFIX):
        spec = DEVICE_SETTINGS_BY_KEY.get(write_key.removeprefix(DEVICE_SETTING_WRITE_PREFIX))
        return spec.unit or "" if spec is not None else ""
    return ""


def _filter_sort_key(
    order_index: int,
    room_key: str,
    item: FilterMaintenanceItemPayload,
) -> tuple[int, int, int, str]:
    days = item["days_until_filter_change"]
    if item["filter_change_due"] is True or (days is not None and days <= 0):
        return (0, 0, order_index, room_key)
    if days is not None:
        return (1, days, order_index, room_key)
    return (2, 0, order_index, room_key)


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


def _build_filter_maintenance_item(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    room_entities: Mapping[str, str],
    *,
    store: FilterMaintenanceStore | None,
    cfg: FilterCheckConfig,
) -> FilterMaintenanceItemPayload:
    """Build filter countdown, acknowledgement, history, and hour counters for one room."""

    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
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

    return {
        "unit_key": room.key,
        "name": coordinator.unit_display_name(room),
        "profile_label": profile_label(room.profile),
        "available": available,
        "initializing": coordinator.room_initializing(room.key)
        or (
            available and not filter_ok and coordinator.room_group_initializing(room.key, "filter")
        ),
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


def build_filter_maintenance_response(
    hass: HomeAssistant,
    *,
    entry_id: str | None = None,
    language: str | None = None,
    is_admin: bool = False,
) -> FilterMaintenancePayload:
    """Build urgency-sorted filter countdowns, lifecycle history, and reference guides."""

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
            "check_threshold_days": None,
            "filters": [],
            "reference_guides": [],
        }

    store = _coordinator_filter_store(coordinator)
    cfg = _coordinator_filter_check_config(coordinator)
    ordered_rooms = coordinator_ordered_rooms(coordinator)
    entity_index = resolve_entry_entity_index(
        hass, coordinator.entry_id, (room.key for room in ordered_rooms)
    )
    sortable_filters = [
        (
            _filter_sort_key(order_index, room.key, item),
            item,
        )
        for order_index, room in enumerate(ordered_rooms)
        for item in (
            _build_filter_maintenance_item(
                coordinator,
                room,
                entity_index.units[room.key],
                store=store,
                cfg=cfg,
            ),
        )
    ]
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
        "gateway_connected": gateway_connected(coordinator.client.transport_diagnostics()),
        "initializing": coordinator.startup_in_progress,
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


def _disabled_optional_room_entities(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    room_entities: Mapping[str, str],
) -> frozenset[str]:
    """Return optional room entity keys that are neither enabled in HA nor polled."""

    enabled_fn = getattr(coordinator, "optional_room_entity_enabled", None)
    return frozenset(
        entity_key
        for entity_key in OPTIONAL_ROOM_ENTITY_KEYS
        if entity_key not in room_entities
        and not (callable(enabled_fn) and enabled_fn(room_key, entity_key) is True)
    )


def _build_unit_read_groups(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    room_entities: Mapping[str, str],
    state: RoomState,
    *,
    secret: SecretTarget,
    include_errors: bool,
) -> list[SystemHealthReadGroupPayload]:
    disabled_entities = _disabled_optional_room_entities(coordinator, room.key, room_entities)
    health_by_group = dict(state.group_read_health)
    read_groups: list[SystemHealthReadGroupPayload] = []
    for group_key in READ_GROUP_ENTITY_KEYS:
        if not read_group_active_for(room, group_key, disabled_entities=disabled_entities):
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
    include_admin_writes: bool = True,
) -> list[SystemHealthWriteItemPayload]:
    room_writes = coordinator.write_confirmations.for_room(room_key)
    if not room_writes:
        return []
    recent_writes: list[SystemHealthWriteItemPayload] = []
    for write_key, confirmation in room_writes.items():
        if not include_admin_writes and write_key.startswith(_ADMIN_ONLY_WRITE_PREFIXES):
            continue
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


def _gateway_optional_telemetry(
    coordinator: MeltemDataUpdateCoordinator,
    gw_entities: Mapping[str, str],
) -> _GatewayOptionalTelemetry:
    """Inspect strictly opt-in gateway telemetry only when its backing entity is enabled."""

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

    return _GatewayOptionalTelemetry(
        reported_device_count=reported_devices,
        uptime_days=uptime_days,
        rf_load_current_hour=rf_load_current,
        rf_messages_current_hour=rf_messages_current,
    )


def _resolved_gateway_job_error(coordinator: MeltemDataUpdateCoordinator) -> Exception | None:
    """Suppress transient startup-warmup room errors on the gateway health summary."""

    last_job_err = coordinator.last_job_error
    if (
        last_job_err is None
        or not coordinator.startup_in_progress
        or coordinator.backoff_seconds is not None
        or (err_room := coordinator.last_job_error_room_key) is None
    ):
        return last_job_err
    if coordinator.room_initializing(err_room):
        return None
    err_state = coordinator.safe_data.get(err_room, EMPTY_ROOM_STATE)
    failing_groups = [
        group_key
        for group_key, health in err_state.group_read_health
        if health.consecutive_failures > 0 or health.last_error is not None
    ]
    if failing_groups and all(
        coordinator.room_group_initializing(err_room, group_key) for group_key in failing_groups
    ):
        return None
    return last_job_err


def _build_system_health_gateway(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    gw_entities: Mapping[str, str],
    *,
    transport: Mapping[str, float | int | None],
    gw_connected: bool | None,
    connection_type: ConnectionKind,
    available_count: int,
    now_utc: datetime,
    secret: SecretTarget,
    is_admin: bool,
) -> SystemHealthGatewayPayload:
    telemetry = _gateway_optional_telemetry(coordinator, gw_entities)
    identity = gateway_identity_fields(coordinator) if is_admin else None
    if is_admin:
        raw_clock = getattr(coordinator, "gateway_clock_status", None)
        cached_clock = raw_clock if isinstance(raw_clock, GatewayClockStatus) else None
        raw_clock_sampled = getattr(coordinator, "gateway_clock_read_at_utc", None)
        cached_clock_sampled = (
            raw_clock_sampled if isinstance(raw_clock_sampled, datetime) else None
        )
        clock_state, *_ = build_gateway_clock_summary(
            hass,
            cached_clock,
            now_utc=now_utc,
            sampled_at_utc=cached_clock_sampled,
        )
        free_slaves = gateway_free_slaves(coordinator)
    else:
        clock_state = "unknown"
        free_slaves = []
    last_job_err = _resolved_gateway_job_error(coordinator) if is_admin else None
    return {
        "connected": gw_connected,
        "initializing": coordinator.startup_in_progress,
        "connection_type": connection_type,
        "configured_unit_count": len(coordinator.rooms),
        "available_unit_count": available_count,
        "reported_device_count": telemetry.reported_device_count,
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
        "last_job_error_kind": (
            classify_transport_error(
                last_job_err,
                connection_type=connection_type,
                is_unit_scope=gw_connected is True and bool(coordinator.rooms),
                gateway_disconnected=gw_connected is False,
            )
            if is_admin
            else None
        ),
        "uptime_days": telemetry.uptime_days,
        "rf_load_current_hour": telemetry.rf_load_current_hour,
        "rf_messages_current_hour": telemetry.rf_messages_current_hour,
        "model_id": identity.model_id if identity is not None else None,
        "sw_version": identity.sw_version if identity is not None else None,
        "sw_build_date": identity.sw_build_date if identity is not None else None,
        "clock_status": clock_state,
        "free_slot_count": len(free_slaves),
        "free_slaves": free_slaves,
        "max_units": MAX_GATEWAY_UNITS,
        "device_url": device_url(coordinator.gateway_device_id, is_admin=is_admin),
        "entities": {
            key: gw_entities[key]
            for key in _SYSTEM_HEALTH_GATEWAY_ENTITY_KEYS
            if key in gw_entities
        },
    }


def _resolved_unit_data_health_stale(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    state: RoomState,
    *,
    initializing: bool,
) -> bool | None:
    """Resolve unit data-health staleness while suppressing startup-warmup false alarms."""

    data_health_stale = coordinator.data_health_stale(room_key)
    if (
        data_health_stale is True
        and coordinator.startup_in_progress
        and not coordinator.write_confirmations.unhealthy(room_key)
        and not has_actionable_stale_group(coordinator, room_key, state)
    ):
        return None if initializing else False
    return data_health_stale


def _resolved_unit_room_error(
    state: RoomState,
    room_err: RoomReadError | None,
    *,
    initializing: bool,
    available: bool,
    data_health_stale: bool | None,
    last_update_dt: datetime | None,
) -> str | None:
    """Return an active room read error, suppressing startup and recovered historical errors."""

    if initializing or room_err is None:
        return None
    if (
        not available
        or data_health_stale is True
        or any(
            health.consecutive_failures > 0 or health.last_error is not None
            for _, health in state.group_read_health
        )
        or last_update_dt is None
        or room_err.at >= last_update_dt
    ):
        return room_err.message
    return None


def _build_system_health_unit(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    room_entities: Mapping[str, str],
    device_id: str | None,
    *,
    available: bool,
    room_err: RoomReadError | None,
    connection_type: ConnectionKind,
    gateway_disconnected: bool,
    now: datetime,
    now_monotonic: float,
    lang: str,
    secret: SecretTarget,
    is_admin: bool,
) -> SystemHealthUnitPayload:
    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    initializing = coordinator.room_initializing(room.key)
    status_ok = available and coordinator.read_group_available(room.key, "status")
    last_update_dt = coordinator.last_successful_room_update(room.key)
    data_health_stale = _resolved_unit_data_health_stale(
        coordinator, room.key, state, initializing=initializing
    )
    # Suppress transient startup errors and historical room errors once recovered;
    # RoomRuntime.last_read_error remains intact for HA Diagnostics downloads.
    room_err_msg = _resolved_unit_room_error(
        state,
        room_err,
        initializing=initializing,
        available=available,
        data_health_stale=data_health_stale,
        last_update_dt=last_update_dt,
    )
    return {
        "key": room.key,
        "name": coordinator.unit_display_name(room),
        "profile_label": profile_label(room.profile),
        # Redact Modbus slave addresses from non-admin payloads (-1 hides the UI badge cleanly).
        "slave": room.slave if is_admin else -1,
        "device_url": device_url(device_id, is_admin=is_admin),
        "navigation_path": room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave),
        "available": available,
        "initializing": initializing,
        "connectivity": coordinator.room_connectivity(room.key),
        "data_health_stale": data_health_stale,
        "last_successful_update": (
            last_update_dt.isoformat() if last_update_dt is not None else None
        ),
        "last_room_error": _redacted_error_or_none(
            room_err_msg,
            secret,
            include_errors=is_admin,
        ),
        "last_room_error_kind": (
            classify_transport_error(
                room_err_msg,
                connection_type=connection_type,
                is_unit_scope=True,
                gateway_disconnected=gateway_disconnected,
            )
            if is_admin
            else None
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
            coordinator,
            room,
            room_entities,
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
            include_admin_writes=is_admin,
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
    raw_pairing = getattr(coordinator, "pairing", None)
    pairing_running = isinstance(raw_pairing, GatewayPairingRunner) and raw_pairing.is_running
    can_run = bool(
        not runner.is_running
        and not pairing_running
        and not coordinator.startup_in_progress
        and coordinator.backoff_seconds is None
        and len(coordinator.rooms) > 0
        and gateway_is_connected is True
    )
    units: list[SystemHealthSelfTestUnitPayload] = []
    for unit in snapshot.units:
        room = coordinator.room_config(unit.room_key)
        name = coordinator.unit_display_name(room) if room is not None else unit.room_key
        steps: list[SystemHealthSelfTestStepPayload] = [
            {
                "step": step.step,
                "target_airflow": step.target_airflow,
                "supply_measured": step.supply_measured,
                "extract_measured": step.extract_measured,
                "supply_deviation": step.supply_deviation,
                "extract_deviation": step.extract_deviation,
                "verdict": step.verdict,
                "detail": step.detail,
            }
            for step in unit.steps
        ]
        units.append(
            {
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

    lang = resolve_language(hass, language)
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
            "can_manage_gateway": False,
            "self_test": None,
            "pairing": None,
        }

    entry = hass.config_entries.async_get_entry(coordinator.entry_id)
    entry_data = entry.data if entry is not None else None
    secret = entry_secret(hass, coordinator.entry_id)
    connection_type = _connection_kind(entry_data)
    transport = coordinator.client.transport_diagnostics()
    gw_connected = gateway_connected(transport)
    gw_disconnected = gw_connected is False
    now_monotonic = time.monotonic()
    ordered_rooms = coordinator_ordered_rooms(coordinator)
    entity_index = resolve_entry_entity_index(
        hass, coordinator.entry_id, (room.key for room in ordered_rooms)
    )
    gw_entities = entity_index.gateway
    last_room_errors = coordinator.last_room_errors
    units: list[SystemHealthUnitPayload] = []
    available_count = 0

    for room in ordered_rooms:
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
                connection_type=connection_type,
                gateway_disconnected=gw_disconnected,
                now=now,
                now_monotonic=now_monotonic,
                lang=lang,
                secret=secret,
                is_admin=is_admin,
            )
        )

    gw_payload = _build_system_health_gateway(
        hass,
        coordinator,
        gw_entities,
        transport=transport,
        gw_connected=gw_connected,
        connection_type=connection_type,
        available_count=available_count,
        now_utc=now,
        secret=secret,
        is_admin=is_admin,
    )
    issue_report_url: str | None = None
    self_test_payload: SystemHealthSelfTestPayload | None = None
    pairing_payload: GatewayPairingPayload | None = None
    if is_admin:
        self_test_payload = _build_self_test_payload(
            coordinator,
            secret=secret,
            gateway_is_connected=gw_payload["connected"],
        )
        raw_pairing = getattr(coordinator, "pairing", None)
        if isinstance(raw_pairing, GatewayPairingRunner):
            pairing_payload = serialize_pairing_snapshot(raw_pairing.snapshot)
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
        "can_manage_gateway": is_admin,
        "self_test": self_test_payload,
        "pairing": pairing_payload,
    }
