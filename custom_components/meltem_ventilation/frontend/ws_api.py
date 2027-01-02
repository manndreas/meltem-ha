"""Declarative Home Assistant WebSocket API commands for Meltem frontend cards."""

from __future__ import annotations

import logging
import re
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from enum import StrEnum
from types import MappingProxyType
from typing import TYPE_CHECKING, Any, Final, Literal, overload

import probatio as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.util import dt as dt_util

from ..coercion import is_finite_number, is_strict_int, opt_str
from ..const import (
    CONF_MAX_REQUESTS_PER_SECOND,
    CONF_ROOM_ORDER,
    CONF_ROOM_SORT_MODE,
    CONF_SHOW_SIDEBAR_DASHBOARD,
    CONF_SLAVE,
    CONF_UNIT_KEY,
    DOMAIN,
    MAX_UNIT_SLAVE,
    MIN_UNIT_SLAVE,
    MODEL_PROFILES,
    SCHEDULE_MAX_SLOTS,
)
from ..cross_vent_favorites_store import (
    MAX_FAVORITE_FLOW,
    MAX_FAVORITE_ID_LENGTH,
    MAX_FAVORITE_NAME_LENGTH,
    MIN_FAVORITE_FLOW,
    CrossVentFavorite,
)
from ..device_settings import DeviceSettingGroup, device_settings_for_profile
from ..diagnostics import redact_error
from ..filter_maintenance import (
    CONF_FILTER_CHECK_DAYS,
    CONF_FILTER_CHECK_MODE,
    CONF_FILTER_HEATING_SEASON_HINT,
)
from ..gateway_pairing import PairingMode, PairingSeriesChoice
from ..i18n import t
from ..integration_settings import apply_integration_settings_patch
from ..models import DeviceSettingValue, RoomConfig, ScheduleSwitchPoint
from ..schedule import SCHEDULE_MODE_PROFILES
from ..self_test import SelfTestRunner
from ..units import loaded_coordinator, unit_subentries
from ..ventilation_concept import (
    CONF_DIN_INSULATION_LEVEL,
    CONF_LIVING_AREA_M2,
    CONF_OUTDOOR_TEMPERATURE_ENTITY,
    CONF_PLANNER_INTENSIVE,
    CONF_PLANNER_MOISTURE_PROTECTION,
    CONF_PLANNER_NOMINAL,
    CONF_PLANNER_REDUCED,
    CONF_ROOM_VOLUMES,
    CONF_SURFACE_TEMPERATURE_ENTITIES,
)
from ._widget_common import entry_secret, resolve_language, serialize_schedule_point
from .const import (
    CLIMATE_VIEW_PATH,
    CROSS_VENTILATION_VIEW_PATH,
    DEVICE_CONFIG_VIEW_PATH,
    MAINTENANCE_VIEW_PATH,
    OVERVIEW_VIEW_PATH,
    SETTINGS_VIEW_PATH,
    WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
    WS_TYPE_CANCEL_SELF_TEST,
    WS_TYPE_CANCEL_UNIT_PAIRING,
    WS_TYPE_CLEAR_SCHEDULE,
    WS_TYPE_CLIMATE_HISTORY_META,
    WS_TYPE_CLIMATE_MATRIX,
    WS_TYPE_COMPLETE_UNIT_PAIRING,
    WS_TYPE_COPY_DEVICE_SETTINGS,
    WS_TYPE_COPY_SCHEDULE,
    WS_TYPE_CROSS_VENTILATION,
    WS_TYPE_DASHBOARD_CONFIG,
    WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
    WS_TYPE_DELETE_SCHEDULE_POINT,
    WS_TYPE_DEVICE_CONFIG_HUB,
    WS_TYPE_FILTER_MAINTENANCE,
    WS_TYPE_HOUSE_OVERVIEW,
    WS_TYPE_INTEGRATION_SETTINGS,
    WS_TYPE_REBOOT_GATEWAY,
    WS_TYPE_REFRESH_SCHEDULE,
    WS_TYPE_ROOM_OVERVIEW,
    WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
    WS_TYPE_SAVE_SCHEDULE_POINT,
    WS_TYPE_SET_INTEGRATION_SETTINGS,
    WS_TYPE_SET_UNIT_SETTINGS,
    WS_TYPE_START_SELF_TEST,
    WS_TYPE_START_UNIT_PAIRING,
    WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
    WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
    WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
    WS_TYPE_SUBSCRIBE_DEVICE_CONFIG_HUB,
    WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
    WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
    WS_TYPE_SUBSCRIBE_INTEGRATION_SETTINGS,
    WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
    WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
    WS_TYPE_SUBSCRIBE_UNIT_SCHEDULE,
    WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
    WS_TYPE_SYNC_DEVICE_SETTINGS,
    WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
    WS_TYPE_SYSTEM_HEALTH,
    WS_TYPE_UNBIND_UNIT,
    WS_TYPE_UNIT_SCHEDULE,
    WS_TYPE_UNIT_SETTINGS,
)
from .dashboard import build_dashboard_config, build_section_config, build_view_config
from .schemas import (
    AcknowledgeFilterCheckResponsePayload,
    CancelSelfTestResponsePayload,
    CompleteUnitPairingResponsePayload,
    CopyDeviceSettingsResponsePayload,
    CopyScheduleResponsePayload,
    CrossVentFavoritePayload,
    DeleteCrossVentFavoriteResponsePayload,
    GatewayPairingPayload,
    RebootGatewayResponsePayload,
    SaveCrossVentFavoriteResponsePayload,
    SetIntegrationSettingsResponsePayload,
    SetUnitSettingsResponsePayload,
    StartSelfTestResponsePayload,
    SyncDeviceSettingsResponsePayload,
    SyncGatewayTimeSettingsResponsePayload,
    UnbindUnitResponsePayload,
    UnitScheduleMutationResponsePayload,
)
from .subscriptions import (
    ALL_SUBSCRIPTION_TOPICS,
    FRONTEND_TOPIC_CLIMATE,
    FRONTEND_TOPIC_CONFIG,
    FRONTEND_TOPIC_DIAGNOSTICS,
    FRONTEND_TOPIC_FILTERS,
    FRONTEND_TOPIC_FLOW,
    FRONTEND_TOPIC_GATEWAY,
    FRONTEND_TOPIC_HEALTH,
    FRONTEND_TOPIC_ROOM,
    FRONTEND_TOPIC_SCHEDULE,
    FRONTEND_TOPIC_SETTINGS,
    FrontendUpdateTopic,
    SharedStreamKey,
    subscribe_widget_payload,
)
from .widgets import (
    build_climate_history_meta_response,
    build_climate_matrix_response,
    build_cross_ventilation_response,
    build_device_config_hub_response,
    build_filter_maintenance_response,
    build_house_overview_response,
    build_integration_settings_response,
    build_room_overview_response,
    build_system_health_response,
    build_unit_schedule_response,
    build_unit_settings_response,
    resolve_loaded_coordinator,
    resolve_room,
)
from .widgets_maintenance import build_gateway_clock_summary, serialize_pairing_snapshot

if TYPE_CHECKING:
    from ..coordinator import MeltemDataUpdateCoordinator

__all__ = [
    "STATIC_WS_COMMANDS",
    "WIDGET_COMMAND_SPECS",
    "AccessLevel",
    "StaticWsCommandSpec",
    "WidgetCommandSpec",
    "register_ws_commands",
]


class AccessLevel(StrEnum):
    """Declarative access tier enforced on every Meltem WebSocket command."""

    PUBLIC = "public"
    ADMIN = "admin"


_LOGGER: Final = logging.getLogger(__name__)
_TRANSLATED_WS_EXCEPTION_KEYS: Final[Mapping[str, str]] = MappingProxyType(
    {
        "self_test_already_running": "already_running",
        "no_valid_units": "no_valid_units",
        "invalid_unit_device": "invalid_unit",
        "source_equals_target_unit": "source_equals_target_unit",
        "schedule_edit_single_day": "schedule_edit_single_day",
        "incomplete_expected_timestamp": "incomplete_expected_timestamp",
        "pairing_already_running": "pairing_already_running",
        "pairing_not_awaiting_completion": "pairing_not_awaiting_completion",
        "pairing_code_empty": "pairing_code_empty",
        "pairing_code_gateway_code_scanned": "pairing_code_gateway_code_scanned",
        "pairing_code_invalid_format": "pairing_code_invalid_format",
        "pairing_code_invalid_zero_serial": "pairing_code_invalid_zero_serial",
        "invalid_unit_profile": "invalid_unit_profile",
        "unit_slot_already_configured": "unit_slot_already_configured",
        "invalid_slave_address": "invalid_slave_address",
        "invalid_gateway_timezone": "invalid_gateway_timezone",
        "gateway_reboot_timeout": "gateway_reboot_timeout",
        "invalid_planner_order": "invalid_planner_order",
    }
)
_PAIRING_MODES: Final[tuple[PairingMode, ...]] = ("p2p", "broadcast")
_PAIRING_SERIES_CHOICES: Final[tuple[PairingSeriesChoice, ...]] = ("auto", "m_wrg_ii", "m_wrg_s")
_MAX_UNIT_NAME_LENGTH: Final = 128
_MAX_PAIRING_CODE_LENGTH: Final = 256
_CLIMATE_CHART_SCOPES: Final[tuple[str, ...]] = ("room", "house")
_DASHBOARD_VIEWS: Final[frozenset[str]] = frozenset(
    {
        OVERVIEW_VIEW_PATH,
        CROSS_VENTILATION_VIEW_PATH,
        CLIMATE_VIEW_PATH,
        MAINTENANCE_VIEW_PATH,
        SETTINGS_VIEW_PATH,
        DEVICE_CONFIG_VIEW_PATH,
        "room",
    }
)
_DASHBOARD_SECTIONS: Final[frozenset[str]] = frozenset(
    {
        "house",
        "room",
        "hrv",
        "climate_chart",
        "unit_settings",
        "schedule",
        "device_config_hub",
        "integration_settings",
        "system_health",
        "cross_ventilation",
        "climate_matrix",
        "filters",
    }
)
_ALLOWED_INTEGRATION_SETTINGS_KEYS: Final[frozenset[str]] = frozenset(
    {
        CONF_SHOW_SIDEBAR_DASHBOARD,
        CONF_ROOM_SORT_MODE,
        CONF_ROOM_ORDER,
        CONF_LIVING_AREA_M2,
        CONF_DIN_INSULATION_LEVEL,
        CONF_PLANNER_MOISTURE_PROTECTION,
        CONF_PLANNER_REDUCED,
        CONF_PLANNER_NOMINAL,
        CONF_PLANNER_INTENSIVE,
        CONF_OUTDOOR_TEMPERATURE_ENTITY,
        CONF_ROOM_VOLUMES,
        CONF_SURFACE_TEMPERATURE_ENTITIES,
        CONF_FILTER_CHECK_MODE,
        CONF_FILTER_CHECK_DAYS,
        CONF_FILTER_HEATING_SEASON_HINT,
        CONF_MAX_REQUESTS_PER_SECOND,
    }
)
_DEVICE_SETTING_GROUPS: Final[frozenset[DeviceSettingGroup]] = frozenset(
    {
        "intensive",
        "keypad",
        "cross_air",
        "standby",
        "interval",
        "temperature",
        "night",
        "two_sensor",
    }
)
_SCHEDULE_MODES: Final[tuple[str, ...]] = tuple(SCHEDULE_MODE_PROFILES)
_MAX_LANGUAGE_LENGTH: Final = 32
_MAX_IDENTIFIER_LENGTH: Final = 256
_MAX_SELECTOR_LENGTH: Final = 64
_MAX_SETTINGS_BATCH: Final = 64
_MAX_TARGET_UNITS: Final = 64
_CONTROL_CHAR_RE: Final = re.compile(r"[\x00-\x1f\x7f]")


def _bounded_str(max_length: int) -> Callable[[Any], str]:
    def _validate(value: Any) -> str:
        if not isinstance(value, str):
            raise vol.Invalid("Expected a string value")
        if len(value) > max_length:
            raise vol.Invalid(f"String exceeds maximum length of {max_length} characters")
        if _CONTROL_CHAR_RE.search(value):
            raise vol.Invalid("String must not contain control characters")
        return value

    return _validate


def _optional_enum_str(allowed: frozenset[str], label: str) -> Callable[[Any], str]:
    base = _bounded_str(_MAX_SELECTOR_LENGTH)

    def _validate(value: Any) -> str:
        text = base(value)
        cleaned = text.strip()
        if cleaned and cleaned not in allowed:
            raise vol.Invalid(f"Unsupported {label}: {cleaned!r}")
        return text

    return _validate


def _strict_bool(value: Any) -> bool:
    if not isinstance(value, bool):
        raise vol.Invalid("Expected a boolean value")
    return value


def _strict_int_range(min_val: int, max_val: int) -> Callable[[Any], int]:
    def _validate(value: Any) -> int:
        if not is_strict_int(value):
            raise vol.Invalid("Expected an integer value")
        if not min_val <= value <= max_val:
            raise vol.Invalid(f"Value must be between {min_val} and {max_val}")
        return value

    return _validate


def _bounded_str_list(min_len: int, max_len: int, max_item_len: int) -> Callable[[Any], list[str]]:
    item_validator = _bounded_str(max_item_len)

    def _validate(value: Any) -> list[str]:
        if not isinstance(value, list):
            raise vol.Invalid("Expected a list of strings")
        if not min_len <= len(value) <= max_len:
            raise vol.Invalid(f"List length must be between {min_len} and {max_len}")
        return [item_validator(item) for item in value]

    return _validate


def _weekday_list(value: Any) -> list[int]:
    day_validator = _strict_int_range(0, 6)
    if not isinstance(value, list) or not 1 <= len(value) <= 7:
        raise vol.Invalid("Expected a list of 1 to 7 weekday indices")
    return [day_validator(item) for item in value]


def _group_list(value: Any) -> list[str]:
    item_validator = _bounded_str(_MAX_SELECTOR_LENGTH)
    if not isinstance(value, list) or not 1 <= len(value) <= len(_DEVICE_SETTING_GROUPS):
        raise vol.Invalid("Expected a non-empty list of setting groups")
    out: list[str] = []
    for item in value:
        text = item_validator(item)
        if text not in _DEVICE_SETTING_GROUPS:
            raise vol.Invalid(f"Unsupported setting group: {text!r}")
        out.append(text)
    return out


def _settings_map(value: Any) -> dict[str, DeviceSettingValue]:
    key_validator = _bounded_str(_MAX_SELECTOR_LENGTH)
    if not isinstance(value, dict) or not 1 <= len(value) <= _MAX_SETTINGS_BATCH:
        raise vol.Invalid(f"Expected a mapping with 1 to {_MAX_SETTINGS_BATCH} settings")
    validated: dict[str, DeviceSettingValue] = {}
    for raw_key, raw_val in value.items():
        key = key_validator(raw_key).strip()
        if not key:
            raise vol.Invalid("Setting key must not be empty")
        if isinstance(raw_val, bool):
            validated[key] = raw_val
        elif is_strict_int(raw_val):
            validated[key] = raw_val
        elif isinstance(raw_val, float) and is_finite_number(raw_val):
            validated[key] = raw_val
        else:
            raise vol.Invalid(f"Invalid value for setting {key!r}")
    return validated


def _non_empty_name_str(value: Any) -> str:
    """Validate a non-empty trimmed unit name."""

    text = _bounded_str(_MAX_UNIT_NAME_LENGTH)(value).strip()
    if not text:
        raise vol.Invalid("Unit name must not be empty")
    return text


def _integration_settings_patch(value: Any) -> dict[str, Any]:
    """Validate top-level keys of a partial integration-settings patch."""

    if not isinstance(value, dict) or not value:
        raise vol.Invalid("Expected a non-empty settings mapping")
    if len(value) > len(_ALLOWED_INTEGRATION_SETTINGS_KEYS):
        raise vol.Invalid("Too many integration setting keys")
    validated: dict[str, Any] = {}
    for raw_key, raw_val in value.items():
        if not isinstance(raw_key, str) or raw_key not in _ALLOWED_INTEGRATION_SETTINGS_KEYS:
            raise vol.Invalid(f"Unsupported integration setting key: {raw_key!r}")
        validated[raw_key] = raw_val
    return validated


_LANGUAGE_SCHEMA: Final = _bounded_str(_MAX_LANGUAGE_LENGTH)
_IDENTIFIER_SCHEMA: Final = _bounded_str(_MAX_IDENTIFIER_LENGTH)
_SLAVE_SCHEMA: Final = _strict_int_range(MIN_UNIT_SLAVE, MAX_UNIT_SLAVE)
_VIEW_SCHEMA: Final = _optional_enum_str(_DASHBOARD_VIEWS, "view")
_SECTION_SCHEMA: Final = _optional_enum_str(_DASHBOARD_SECTIONS, "section")
_TARGET_UNITS_SCHEMA: Final = _bounded_str_list(1, _MAX_TARGET_UNITS, _MAX_IDENTIFIER_LENGTH)
_DAY_SCHEMA: Final = _strict_int_range(0, 6)
_HOUR_SCHEMA: Final = _strict_int_range(0, 23)
_MINUTE_SCHEMA: Final = _strict_int_range(0, 59)
_AIRFLOW_SCHEMA: Final = _strict_int_range(0, 100)
_SLOT_SCHEMA: Final = _strict_int_range(0, SCHEDULE_MAX_SLOTS - 1)

_DASHBOARD_CONFIG_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_DASHBOARD_CONFIG,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
        vol.Optional("view"): _VIEW_SCHEMA,
        vol.Optional("section"): _SECTION_SCHEMA,
        vol.Optional("unit"): _IDENTIFIER_SCHEMA,
    }
)

_START_SELF_TEST_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_START_SELF_TEST,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
        vol.Optional("unit"): _IDENTIFIER_SCHEMA,
    }
)

_CANCEL_SELF_TEST_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_CANCEL_SELF_TEST,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_START_UNIT_PAIRING_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_START_UNIT_PAIRING,
        vol.Required("mode"): vol.In(_PAIRING_MODES),
        vol.Optional("pairing_code"): object,
        vol.Optional("series", default="auto"): vol.In(_PAIRING_SERIES_CHOICES),
        vol.Optional("target_slave"): _SLAVE_SCHEMA,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_CANCEL_UNIT_PAIRING_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_CANCEL_UNIT_PAIRING,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_COMPLETE_UNIT_PAIRING_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_COMPLETE_UNIT_PAIRING,
        vol.Required("name"): _non_empty_name_str,
        vol.Required("profile"): vol.In(MODEL_PROFILES),
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_UNBIND_UNIT_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_UNBIND_UNIT,
        vol.Required("slave"): _SLAVE_SCHEMA,
        vol.Optional("remove_from_ha", default=True): _strict_bool,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_SYNC_GATEWAY_TIME_SETTINGS_SCHEMA: Final[vol.Schema] = (
    websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
        {
            vol.Required("type"): WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
            vol.Optional("language"): _LANGUAGE_SCHEMA,
            vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
        }
    )
)

_REBOOT_GATEWAY_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_REBOOT_GATEWAY,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_ACKNOWLEDGE_FILTER_CHECK_SCHEMA: Final[vol.Schema] = (
    websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
        {
            vol.Required("type"): WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
            vol.Required("unit"): _IDENTIFIER_SCHEMA,
            vol.Optional("language"): _LANGUAGE_SCHEMA,
            vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
        }
    )
)

_SET_UNIT_SETTINGS_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_SET_UNIT_SETTINGS,
        vol.Required("unit"): _IDENTIFIER_SCHEMA,
        vol.Required("settings"): _settings_map,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_SET_INTEGRATION_SETTINGS_SCHEMA: Final[vol.Schema] = (
    websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
        {
            vol.Required("type"): WS_TYPE_SET_INTEGRATION_SETTINGS,
            vol.Required("settings"): _integration_settings_patch,
            vol.Optional("language"): _LANGUAGE_SCHEMA,
            vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
        }
    )
)

_SYNC_DEVICE_SETTINGS_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_SYNC_DEVICE_SETTINGS,
        vol.Optional("unit"): _IDENTIFIER_SCHEMA,
        vol.Optional("include_schedule", default=True): _strict_bool,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_COPY_DEVICE_SETTINGS_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_COPY_DEVICE_SETTINGS,
        vol.Required("source_unit"): _IDENTIFIER_SCHEMA,
        vol.Required("target_units"): _TARGET_UNITS_SCHEMA,
        vol.Optional("groups"): _group_list,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_REFRESH_SCHEDULE_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_REFRESH_SCHEDULE,
        vol.Required("unit"): _IDENTIFIER_SCHEMA,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_SAVE_SCHEDULE_POINT_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_SAVE_SCHEDULE_POINT,
        vol.Required("unit"): _IDENTIFIER_SCHEMA,
        vol.Required("days"): _weekday_list,
        vol.Required("hour"): _HOUR_SCHEMA,
        vol.Required("minute"): _MINUTE_SCHEMA,
        vol.Required("mode"): vol.In(_SCHEDULE_MODES),
        vol.Optional("supply_airflow"): _AIRFLOW_SCHEMA,
        vol.Optional("extract_airflow"): _AIRFLOW_SCHEMA,
        vol.Optional("slot"): _SLOT_SCHEMA,
        vol.Optional("expected_day"): _DAY_SCHEMA,
        vol.Optional("expected_hour"): _HOUR_SCHEMA,
        vol.Optional("expected_minute"): _MINUTE_SCHEMA,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_DELETE_SCHEDULE_POINT_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_DELETE_SCHEDULE_POINT,
        vol.Required("unit"): _IDENTIFIER_SCHEMA,
        vol.Required("slot"): _SLOT_SCHEMA,
        vol.Optional("expected_day"): _DAY_SCHEMA,
        vol.Optional("expected_hour"): _HOUR_SCHEMA,
        vol.Optional("expected_minute"): _MINUTE_SCHEMA,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_CLEAR_SCHEDULE_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_CLEAR_SCHEDULE,
        vol.Required("unit"): _IDENTIFIER_SCHEMA,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_COPY_SCHEDULE_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_COPY_SCHEDULE,
        vol.Required("source_unit"): _IDENTIFIER_SCHEMA,
        vol.Required("target_units"): _TARGET_UNITS_SCHEMA,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_SAVE_CROSS_VENT_FAVORITE_SCHEMA: Final[vol.Schema] = (
    websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
        {
            vol.Required("type"): WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
            vol.Required("name"): _bounded_str(MAX_FAVORITE_NAME_LENGTH),
            vol.Required("supply_rooms"): _bounded_str_list(
                1, _MAX_TARGET_UNITS, _MAX_IDENTIFIER_LENGTH
            ),
            vol.Required("extract_rooms"): _bounded_str_list(
                1, _MAX_TARGET_UNITS, _MAX_IDENTIFIER_LENGTH
            ),
            vol.Required("flow"): _strict_int_range(MIN_FAVORITE_FLOW, MAX_FAVORITE_FLOW),
            vol.Optional("favorite_id"): _bounded_str(MAX_FAVORITE_ID_LENGTH),
            vol.Optional("language"): _LANGUAGE_SCHEMA,
            vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
        }
    )
)

_DELETE_CROSS_VENT_FAVORITE_SCHEMA: Final[vol.Schema] = (
    websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
        {
            vol.Required("type"): WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
            vol.Required("favorite_id"): _bounded_str(MAX_FAVORITE_ID_LENGTH),
            vol.Optional("language"): _LANGUAGE_SCHEMA,
            vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
        }
    )
)


@dataclass(frozen=True, slots=True)
class StaticWsCommandSpec:
    """Declarative specification for one non-subscription Meltem WebSocket command."""

    ws_type: str
    handler: websocket_api.WebSocketCommandHandler
    schema: vol.Schema
    access_level: AccessLevel

    @property
    def require_admin(self) -> bool:
        """Return whether this command requires an active Home Assistant admin user."""

        return self.access_level is AccessLevel.ADMIN


@dataclass(frozen=True, slots=True)
class WidgetCommandSpec:
    """Declarative specification generating one-shot and push-subscription WS commands."""

    ws_type: str
    subscribe_type: str
    builder: Callable[..., Mapping[str, Any]]
    include_unit: bool = False
    include_entity_id: bool = False
    include_scope: bool = False
    pass_is_admin: bool = False
    access_level: AccessLevel = AccessLevel.PUBLIC
    scope_to_room: bool = False
    topics: frozenset[FrontendUpdateTopic] = ALL_SUBSCRIPTION_TOPICS

    @property
    def require_admin(self) -> bool:
        """Return whether this widget command requires an active admin user."""

        return self.access_level is AccessLevel.ADMIN


_HOUSE_OVERVIEW_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {
        FRONTEND_TOPIC_FLOW,
        FRONTEND_TOPIC_CLIMATE,
        FRONTEND_TOPIC_FILTERS,
        FRONTEND_TOPIC_GATEWAY,
        FRONTEND_TOPIC_HEALTH,
        FRONTEND_TOPIC_ROOM,
        FRONTEND_TOPIC_DIAGNOSTICS,
    }
)
_ROOM_OVERVIEW_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {
        FRONTEND_TOPIC_FLOW,
        FRONTEND_TOPIC_CLIMATE,
        FRONTEND_TOPIC_FILTERS,
        FRONTEND_TOPIC_SETTINGS,
        FRONTEND_TOPIC_SCHEDULE,
        FRONTEND_TOPIC_GATEWAY,
        FRONTEND_TOPIC_HEALTH,
        FRONTEND_TOPIC_ROOM,
        FRONTEND_TOPIC_DIAGNOSTICS,
    }
)
_CROSS_VENTILATION_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {
        FRONTEND_TOPIC_FLOW,
        FRONTEND_TOPIC_GATEWAY,
        FRONTEND_TOPIC_HEALTH,
        FRONTEND_TOPIC_ROOM,
        FRONTEND_TOPIC_DIAGNOSTICS,
    }
)
_CLIMATE_HISTORY_META_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {
        FRONTEND_TOPIC_FLOW,
        FRONTEND_TOPIC_CLIMATE,
        FRONTEND_TOPIC_SETTINGS,
        FRONTEND_TOPIC_GATEWAY,
        FRONTEND_TOPIC_ROOM,
        FRONTEND_TOPIC_DIAGNOSTICS,
    }
)
_CLIMATE_MATRIX_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {
        FRONTEND_TOPIC_FLOW,
        FRONTEND_TOPIC_CLIMATE,
        FRONTEND_TOPIC_GATEWAY,
        FRONTEND_TOPIC_ROOM,
        FRONTEND_TOPIC_DIAGNOSTICS,
    }
)
_UNIT_SETTINGS_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {
        FRONTEND_TOPIC_SETTINGS,
        FRONTEND_TOPIC_GATEWAY,
        FRONTEND_TOPIC_ROOM,
        FRONTEND_TOPIC_DIAGNOSTICS,
    }
)
_UNIT_SCHEDULE_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {
        FRONTEND_TOPIC_SCHEDULE,
        FRONTEND_TOPIC_GATEWAY,
        FRONTEND_TOPIC_ROOM,
        FRONTEND_TOPIC_DIAGNOSTICS,
    }
)
_DEVICE_CONFIG_HUB_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {
        FRONTEND_TOPIC_SETTINGS,
        FRONTEND_TOPIC_SCHEDULE,
        FRONTEND_TOPIC_GATEWAY,
        FRONTEND_TOPIC_ROOM,
        FRONTEND_TOPIC_DIAGNOSTICS,
    }
)
_INTEGRATION_SETTINGS_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {
        FRONTEND_TOPIC_CONFIG,
        FRONTEND_TOPIC_GATEWAY,
        FRONTEND_TOPIC_HEALTH,
        FRONTEND_TOPIC_DIAGNOSTICS,
    }
)
_FILTER_MAINTENANCE_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {
        FRONTEND_TOPIC_FILTERS,
        FRONTEND_TOPIC_GATEWAY,
        FRONTEND_TOPIC_ROOM,
        FRONTEND_TOPIC_DIAGNOSTICS,
    }
)
_SYSTEM_HEALTH_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {
        FRONTEND_TOPIC_HEALTH,
        FRONTEND_TOPIC_GATEWAY,
        FRONTEND_TOPIC_DIAGNOSTICS,
    }
)


WIDGET_COMMAND_SPECS: Final[tuple[WidgetCommandSpec, ...]] = (
    WidgetCommandSpec(
        ws_type=WS_TYPE_HOUSE_OVERVIEW,
        subscribe_type=WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
        builder=build_house_overview_response,
        pass_is_admin=True,
        topics=_HOUSE_OVERVIEW_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_ROOM_OVERVIEW,
        subscribe_type=WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
        builder=build_room_overview_response,
        include_unit=True,
        include_entity_id=True,
        pass_is_admin=True,
        scope_to_room=True,
        topics=_ROOM_OVERVIEW_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_CROSS_VENTILATION,
        subscribe_type=WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
        builder=build_cross_ventilation_response,
        pass_is_admin=True,
        topics=_CROSS_VENTILATION_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_CLIMATE_HISTORY_META,
        subscribe_type=WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
        builder=build_climate_history_meta_response,
        include_unit=True,
        include_entity_id=True,
        include_scope=True,
        # Must stay unscoped even in scope="room" so available_units tracks all rooms.
        scope_to_room=False,
        topics=_CLIMATE_HISTORY_META_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_CLIMATE_MATRIX,
        subscribe_type=WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
        builder=build_climate_matrix_response,
        topics=_CLIMATE_MATRIX_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_UNIT_SETTINGS,
        subscribe_type=WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
        builder=build_unit_settings_response,
        include_unit=True,
        include_entity_id=True,
        pass_is_admin=True,
        scope_to_room=True,
        topics=_UNIT_SETTINGS_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_UNIT_SCHEDULE,
        subscribe_type=WS_TYPE_SUBSCRIBE_UNIT_SCHEDULE,
        builder=build_unit_schedule_response,
        include_unit=True,
        include_entity_id=True,
        pass_is_admin=True,
        scope_to_room=True,
        topics=_UNIT_SCHEDULE_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_DEVICE_CONFIG_HUB,
        subscribe_type=WS_TYPE_SUBSCRIBE_DEVICE_CONFIG_HUB,
        builder=build_device_config_hub_response,
        pass_is_admin=True,
        scope_to_room=False,
        topics=_DEVICE_CONFIG_HUB_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_INTEGRATION_SETTINGS,
        subscribe_type=WS_TYPE_SUBSCRIBE_INTEGRATION_SETTINGS,
        builder=build_integration_settings_response,
        pass_is_admin=True,
        access_level=AccessLevel.ADMIN,
        scope_to_room=False,
        topics=_INTEGRATION_SETTINGS_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_FILTER_MAINTENANCE,
        subscribe_type=WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
        builder=build_filter_maintenance_response,
        pass_is_admin=True,
        topics=_FILTER_MAINTENANCE_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_SYSTEM_HEALTH,
        subscribe_type=WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
        builder=build_system_health_response,
        pass_is_admin=True,
        topics=_SYSTEM_HEALTH_TOPICS,
    ),
)


def _widget_command_schema(ws_type: str, spec: WidgetCommandSpec) -> vol.Schema:
    fields: dict[vol.Marker, Any] = {
        vol.Required("type"): ws_type,
        vol.Optional("language"): _LANGUAGE_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
    if spec.include_unit:
        fields[vol.Optional("unit")] = _IDENTIFIER_SCHEMA
    if spec.include_entity_id:
        fields[vol.Optional("entity_id")] = _IDENTIFIER_SCHEMA
    if spec.include_scope:
        fields[vol.Optional("scope")] = vol.In(_CLIMATE_CHART_SCOPES)
    return websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(fields)


def _connection_is_active(connection: websocket_api.ActiveConnection) -> bool:
    user = getattr(connection, "user", None)
    return user is not None and getattr(user, "is_active", True) is True


def _connection_is_admin(connection: websocket_api.ActiveConnection) -> bool:
    user = getattr(connection, "user", None)
    return getattr(user, "is_admin", False) is True and _connection_is_active(connection)


def _serialize_cross_vent_favorite(favorite: CrossVentFavorite) -> CrossVentFavoritePayload:
    return {
        "id": favorite.id,
        "name": favorite.name,
        "supply_rooms": list(favorite.supply_rooms),
        "extract_rooms": list(favorite.extract_rooms),
        "flow": favorite.flow,
        "created_at": favorite.created_at,
    }


def _resolve_ws_language(hass: HomeAssistant, msg: Mapping[str, Any]) -> str:
    return resolve_language(hass, opt_str(msg.get("language")))


def _send_ws_action_error(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: Mapping[str, Any],
    code: str,
    *,
    command: str,
    err: Exception | None = None,
    entry_id: str | None = None,
) -> None:
    """Send a localized WebSocket error without leaking unexpected internal details."""

    lang = _resolve_ws_language(hass, msg)
    msg_id: int = msg["id"]

    if err is None:
        connection.send_error(msg_id, code, t(lang, f"ws_errors.{code}"))
        return

    if isinstance(err, HomeAssistantError):
        translation_key = opt_str(getattr(err, "translation_key", None))
        if translation_key is not None and (
            mapped := _TRANSLATED_WS_EXCEPTION_KEYS.get(translation_key)
        ):
            connection.send_error(msg_id, code, t(lang, f"ws_errors.{mapped}"))
            return
        raw_message = opt_str(str(err))
        if raw_message is not None and raw_message != t("en", f"ws_errors.{code}"):
            if entry_id is not None:
                raw_message = redact_error(raw_message, entry_secret(hass, entry_id))
            connection.send_error(msg_id, code, raw_message)
            return
        connection.send_error(msg_id, code, t(lang, f"ws_errors.{code}"))
        return

    _LOGGER.error("Unexpected error handling WebSocket command %s", command, exc_info=err)
    connection.send_error(
        msg_id,
        websocket_api.ERR_UNKNOWN_ERROR,
        t(lang, "ws_errors.unknown_error"),
    )


def _extract_widget_kwargs(
    spec: WidgetCommandSpec,
    msg: Mapping[str, Any],
) -> dict[str, str | None]:
    kwargs: dict[str, str | None] = {
        "language": opt_str(msg.get("language")),
        "entry_id": opt_str(msg.get("entry_id")),
    }
    if spec.include_unit:
        kwargs["unit"] = opt_str(msg.get("unit"))
    if spec.include_entity_id:
        kwargs["entity_id"] = opt_str(msg.get("entity_id"))
    if spec.include_scope:
        kwargs["scope"] = opt_str(msg.get("scope"))
    return kwargs


def _build_widget_payload(
    spec: WidgetCommandSpec,
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    kwargs: Mapping[str, str | None],
) -> Mapping[str, Any]:
    if spec.pass_is_admin:
        # Evaluate admin state on every build so permission revocation takes effect on live pushes.
        return spec.builder(hass, **kwargs, is_admin=_connection_is_admin(connection))
    return spec.builder(hass, **kwargs)


def _make_oneshot_handler(
    spec: WidgetCommandSpec,
) -> websocket_api.WebSocketCommandHandler:
    @callback
    def _handler(
        hass: HomeAssistant,
        connection: websocket_api.ActiveConnection,
        msg: dict[str, Any],
    ) -> None:
        if spec.require_admin and not _connection_is_admin(connection):
            _send_ws_action_error(
                hass,
                connection,
                msg,
                websocket_api.ERR_UNAUTHORIZED,
                command=spec.ws_type,
            )
            return
        kwargs = _extract_widget_kwargs(spec, msg)
        connection.send_result(msg["id"], _build_widget_payload(spec, hass, connection, kwargs))

    if spec.require_admin:
        return websocket_api.require_admin(_handler)
    return _handler


def _subscription_scope_key(
    spec: WidgetCommandSpec,
    kwargs: Mapping[str, str | None],
    initial: Mapping[str, Any],
) -> str | None:
    resolved_unit = (
        opt_str(initial.get("unit_key")) or kwargs.get("unit") or kwargs.get("entity_id")
    )
    if spec.include_scope:
        return f"scope={kwargs.get('scope') or ''}|unit={resolved_unit or ''}"
    if spec.include_unit:
        return resolved_unit
    return None


def _make_subscribe_handler(
    spec: WidgetCommandSpec,
) -> websocket_api.WebSocketCommandHandler:
    @callback
    def _handler(
        hass: HomeAssistant,
        connection: websocket_api.ActiveConnection,
        msg: dict[str, Any],
    ) -> None:
        if spec.require_admin and not _connection_is_admin(connection):
            _send_ws_action_error(
                hass,
                connection,
                msg,
                websocket_api.ERR_UNAUTHORIZED,
                command=spec.subscribe_type,
            )
            return
        kwargs = _extract_widget_kwargs(spec, msg)
        canonical_kwargs: dict[str, str | None] = dict(kwargs)
        msg_id: int = msg["id"]
        is_admin = _connection_is_admin(connection) if spec.pass_is_admin else False
        resolved_lang = _resolve_ws_language(hass, msg)

        @callback
        def _build_for_admin(admin_flag: bool) -> Mapping[str, Any]:
            if spec.pass_is_admin:
                return spec.builder(hass, **canonical_kwargs, is_admin=admin_flag)
            return spec.builder(hass, **canonical_kwargs)

        @callback
        def _build_payload() -> Mapping[str, Any]:
            return _build_for_admin(is_admin)

        @callback
        def _resolve_share_key(initial: Mapping[str, Any]) -> SharedStreamKey:
            resolved_entry_id = opt_str(initial.get("entry_id")) or kwargs.get("entry_id")
            resolved_language = opt_str(initial.get("language")) or resolved_lang
            if resolved_entry_id is not None:
                canonical_kwargs["entry_id"] = resolved_entry_id
            canonical_kwargs["language"] = resolved_language
            if (
                spec.include_unit
                and (resolved_unit := opt_str(initial.get("unit_key"))) is not None
            ):
                canonical_kwargs["unit"] = resolved_unit
                if spec.include_entity_id:
                    canonical_kwargs["entity_id"] = None
            return SharedStreamKey(
                widget_type=spec.ws_type,
                entry_id=resolved_entry_id,
                scope_key=_subscription_scope_key(spec, kwargs, initial),
                is_admin=is_admin,
                language=resolved_language,
            )

        subscribe_widget_payload(
            hass,
            connection,
            msg_id,
            build_payload=_build_payload,
            topics=spec.topics,
            scope_to_room=spec.scope_to_room,
            language=kwargs.get("language"),
            share_key=_resolve_share_key,
            is_admin=is_admin,
            check_is_admin=(
                (lambda: _connection_is_admin(connection))
                if (spec.pass_is_admin or spec.require_admin)
                else None
            ),
            require_admin=spec.require_admin,
            build_for_admin=_build_for_admin if spec.pass_is_admin else None,
        )

    if spec.require_admin:
        return websocket_api.require_admin(_handler)
    return _handler


def _parse_expected_timestamp(msg: Mapping[str, Any]) -> tuple[int, int, int] | None:
    day = msg.get("expected_day")
    hour = msg.get("expected_hour")
    minute = msg.get("expected_minute")
    if day is None and hour is None and minute is None:
        return None
    if day is None or hour is None or minute is None:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="incomplete_expected_timestamp",
        )
    return (int(day), int(hour), int(minute))


def _resolve_strict_mutation_coordinator(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: Mapping[str, Any],
    *,
    command: str,
    raw_unit: str | None = None,
    allow_unloaded: bool = False,
) -> tuple[bool, MeltemDataUpdateCoordinator | None]:
    """Resolve one gateway strictly for mutations, rejecting blank or ambiguous entry IDs."""

    has_entry_id = "entry_id" in msg
    entry_id = opt_str(msg.get("entry_id"))
    if has_entry_id and entry_id is None:
        _send_ws_action_error(hass, connection, msg, "invalid_input", command=command)
        return False, None

    if entry_id is None and raw_unit is None:
        loaded = [
            coord
            for entry in hass.config_entries.async_entries(DOMAIN)
            if (coord := loaded_coordinator(entry)) is not None
        ]
        if len(loaded) > 1:
            _send_ws_action_error(hass, connection, msg, "invalid_input", command=command)
            return False, None
        coordinator = loaded[0] if loaded else None
    else:
        coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id, unit=raw_unit)

    if coordinator is None and not allow_unloaded:
        _send_ws_action_error(hass, connection, msg, "not_loaded", command=command)
        return False, None
    return True, coordinator


@overload
def _resolve_admin_target(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: Mapping[str, Any],
    *,
    command: str,
    unit_field: str | None = "unit",
    require_room: bool = True,
    allow_unloaded: Literal[False] = False,
) -> tuple[MeltemDataUpdateCoordinator, RoomConfig | None] | None: ...


@overload
def _resolve_admin_target(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: Mapping[str, Any],
    *,
    command: str,
    unit_field: str | None = "unit",
    require_room: bool = True,
    allow_unloaded: Literal[True],
) -> tuple[MeltemDataUpdateCoordinator | None, RoomConfig | None] | None: ...


def _resolve_admin_target(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: Mapping[str, Any],
    *,
    command: str,
    unit_field: str | None = "unit",
    require_room: bool = True,
    allow_unloaded: bool = False,
) -> tuple[MeltemDataUpdateCoordinator | None, RoomConfig | None] | None:
    """Validate admin auth and resolve the target coordinator and optional room."""

    if not _connection_is_admin(connection):
        _send_ws_action_error(
            hass,
            connection,
            msg,
            websocket_api.ERR_UNAUTHORIZED,
            command=command,
        )
        return None

    raw_unit = opt_str(msg.get(unit_field)) if unit_field is not None else None
    ok, coordinator = _resolve_strict_mutation_coordinator(
        hass,
        connection,
        msg,
        command=command,
        raw_unit=raw_unit,
        allow_unloaded=allow_unloaded,
    )
    if not ok:
        return None
    if coordinator is None:
        return None, None

    if not require_room and raw_unit is None:
        return coordinator, None

    room = resolve_room(hass, coordinator, unit=raw_unit) if raw_unit is not None else None
    if room is None:
        _send_ws_action_error(hass, connection, msg, "invalid_unit", command=command)
        return None
    return coordinator, room


def _resolve_copy_targets(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: Mapping[str, Any],
    coordinator: MeltemDataUpdateCoordinator,
    source_room: RoomConfig,
    *,
    command: str,
) -> list[RoomConfig] | None:
    """Resolve and deduplicate copy target rooms on ``coordinator``."""

    targets: list[RoomConfig] = []
    seen: set[str] = set()
    for raw_target in msg["target_units"]:
        target = resolve_room(hass, coordinator, unit=opt_str(raw_target))
        if target is None:
            _send_ws_action_error(hass, connection, msg, "invalid_unit", command=command)
            return None
        if target.key == source_room.key:
            _send_ws_action_error(
                hass,
                connection,
                msg,
                "invalid_input",
                command=command,
                err=ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="source_equals_target_unit",
                    translation_placeholders={"unit": source_room.name},
                ),
            )
            return None
        if target.key not in seen:
            seen.add(target.key)
            targets.append(target)
    return targets


async def _run_ws_mutation(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: Mapping[str, Any],
    *,
    command: str,
    action: Callable[[], Awaitable[Mapping[str, Any]]],
    entry_id: str | None = None,
    ha_error_code: str = "action_failed",
) -> None:
    """Run an admin WS mutation and map validation/HA/unexpected errors uniformly."""

    try:
        result = await action()
    except ServiceValidationError as err:
        _send_ws_action_error(
            hass,
            connection,
            msg,
            "invalid_input",
            command=command,
            err=err,
            entry_id=entry_id,
        )
        return
    except HomeAssistantError as err:
        _send_ws_action_error(
            hass,
            connection,
            msg,
            ha_error_code,
            command=command,
            err=err,
            entry_id=entry_id,
        )
        return
    except Exception as err:  # noqa: BLE001 - mapped to redacted localized WS error
        _send_ws_action_error(
            hass,
            connection,
            msg,
            websocket_api.ERR_UNKNOWN_ERROR,
            command=command,
            err=err,
            entry_id=entry_id,
        )
        return

    connection.send_result(msg["id"], result)


@callback
def _ws_handle_dashboard_config(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Serve full dashboard, single view, or single section Lovelace configuration."""

    language = opt_str(msg.get("language"))
    unit = opt_str(msg.get("unit"))
    entry_id = opt_str(msg.get("entry_id"))
    if (section := opt_str(msg.get("section"))) is not None:
        result = build_section_config(
            hass, section=section, unit=unit, entry_id=entry_id, language=language
        )
    elif (view := opt_str(msg.get("view"))) is not None:
        result = build_view_config(hass, view=view, unit=unit, entry_id=entry_id, language=language)
    else:
        result = build_dashboard_config(hass, entry_id=entry_id, language=language)
    connection.send_result(msg["id"], result)


@websocket_api.require_admin
@callback
def _ws_handle_start_self_test(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Start an admin-only sequential per-unit self-test in the background."""

    resolved = _resolve_admin_target(
        hass,
        connection,
        msg,
        command=WS_TYPE_START_SELF_TEST,
        require_room=False,
    )
    if resolved is None:
        return
    coordinator, room = resolved
    entry = hass.config_entries.async_get_entry(coordinator.entry_id)
    runner = getattr(coordinator, "self_test", None)
    if entry is None or not isinstance(runner, SelfTestRunner):
        _send_ws_action_error(
            hass,
            connection,
            msg,
            "not_loaded",
            command=WS_TYPE_START_SELF_TEST,
        )
        return

    room_keys = [room.key] if room is not None else None

    try:
        target_keys = runner.start_background(hass, entry, room_keys=room_keys)
    except ServiceValidationError as err:
        _send_ws_action_error(
            hass,
            connection,
            msg,
            "invalid_unit",
            command=WS_TYPE_START_SELF_TEST,
            err=err,
            entry_id=coordinator.entry_id,
        )
        return
    except HomeAssistantError as err:
        translation_key = opt_str(getattr(err, "translation_key", None))
        error_code = (
            "already_running"
            if translation_key in (None, "self_test_already_running")
            else "action_failed"
        )
        _send_ws_action_error(
            hass,
            connection,
            msg,
            error_code,
            command=WS_TYPE_START_SELF_TEST,
            err=err,
            entry_id=coordinator.entry_id,
        )
        return
    except Exception as err:  # noqa: BLE001 - mapped to redacted localized WS error
        _send_ws_action_error(
            hass,
            connection,
            msg,
            websocket_api.ERR_UNKNOWN_ERROR,
            command=WS_TYPE_START_SELF_TEST,
            err=err,
            entry_id=coordinator.entry_id,
        )
        return

    payload: StartSelfTestResponsePayload = {
        "started": True,
        "entry_id": coordinator.entry_id,
        "target_room_keys": list(target_keys),
    }
    connection.send_result(msg["id"], payload)


@websocket_api.require_admin
@callback
def _ws_handle_cancel_self_test(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Request cooperative cancellation of an active admin-only unit self-test."""

    resolved = _resolve_admin_target(
        hass,
        connection,
        msg,
        command=WS_TYPE_CANCEL_SELF_TEST,
        unit_field=None,
        require_room=False,
        allow_unloaded=True,
    )
    if resolved is None:
        return
    coordinator, _ = resolved
    runner = getattr(coordinator, "self_test", None) if coordinator is not None else None
    cancelled = runner.cancel() if isinstance(runner, SelfTestRunner) else False
    payload: CancelSelfTestResponsePayload = {"cancelled": cancelled}
    connection.send_result(msg["id"], payload)


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_acknowledge_filter_check(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Acknowledge an intermediate filter inspection reminder for one unit."""

    resolved = _resolve_admin_target(
        hass,
        connection,
        msg,
        command=WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
        require_room=True,
    )
    if resolved is None:
        return
    coordinator, room = resolved
    assert room is not None
    ack_fn = getattr(coordinator, "async_acknowledge_filter_check", None)
    if not callable(ack_fn):
        _send_ws_action_error(
            hass,
            connection,
            msg,
            "not_loaded",
            command=WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
        )
        return

    async def _action() -> AcknowledgeFilterCheckResponsePayload:
        ack_at = await ack_fn(room.key)
        return {
            "acknowledged": True,
            "unit_key": room.key,
            "acknowledged_at": ack_at if isinstance(ack_at, str) else "",
        }

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
        action=_action,
        entry_id=coordinator.entry_id,
        ha_error_code="store_unavailable",
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_set_unit_settings(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Write a canonical native-unit batch of device, curve, and external-input settings."""

    resolved = _resolve_admin_target(
        hass, connection, msg, command=WS_TYPE_SET_UNIT_SETTINGS, require_room=True
    )
    if resolved is None:
        return
    coordinator, room = resolved
    assert room is not None
    settings: dict[str, DeviceSettingValue] = msg["settings"]

    async def _action() -> SetUnitSettingsResponsePayload:
        applied = await coordinator.async_set_unit_settings(room.key, settings)
        return {"unit_key": room.key, "applied": applied}

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_SET_UNIT_SETTINGS,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_sync_device_settings(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Queue and run a paced device-settings and optional schedule sync."""

    resolved = _resolve_admin_target(
        hass, connection, msg, command=WS_TYPE_SYNC_DEVICE_SETTINGS, require_room=False
    )
    if resolved is None:
        return
    coordinator, room = resolved
    include_schedule: bool = msg["include_schedule"]

    async def _action() -> SyncDeviceSettingsResponsePayload:
        raw = await coordinator.async_sync_device_settings(
            unit=room.key if room is not None else None,
            include_schedule=include_schedule,
        )
        secret = entry_secret(hass, coordinator.entry_id)
        raw_errors = raw.get("errors")
        redacted = (
            {str(k): redact_error(str(v), secret) for k, v in raw_errors.items()}
            if isinstance(raw_errors, Mapping)
            else {}
        )
        raw_rooms = raw.get("synced_rooms")
        raw_tags = raw.get("synced_tags")
        raw_schedules = raw.get("synced_schedules")
        return {
            "synced_rooms": (
                [str(item) for item in raw_rooms] if isinstance(raw_rooms, list) else []
            ),
            "synced_tags": raw_tags if is_strict_int(raw_tags) else 0,
            "synced_schedules": raw_schedules if is_strict_int(raw_schedules) else 0,
            "errors": redacted,
        }

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_SYNC_DEVICE_SETTINGS,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_copy_device_settings(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Copy persistent device settings from one unit to one or more target units."""

    resolved = _resolve_admin_target(
        hass,
        connection,
        msg,
        command=WS_TYPE_COPY_DEVICE_SETTINGS,
        unit_field="source_unit",
        require_room=True,
    )
    if resolved is None:
        return
    coordinator, source_room = resolved
    assert source_room is not None
    targets = _resolve_copy_targets(
        hass, connection, msg, coordinator, source_room, command=WS_TYPE_COPY_DEVICE_SETTINGS
    )
    if targets is None:
        return

    groups: list[str] | None = msg.get("groups")
    setting_keys: list[str] | None = None
    if groups is not None:
        group_set = frozenset(groups)
        setting_keys = [
            spec.key
            for spec in device_settings_for_profile(source_room.profile)
            if spec.group in group_set
        ]

    async def _action() -> CopyDeviceSettingsResponsePayload:
        results = await coordinator.async_copy_device_settings(
            source_room.key,
            [target.key for target in targets],
            setting_keys=setting_keys,
        )
        return {
            "source_unit": source_room.key,
            "results": [
                {
                    "unit": res.room_key,
                    "copied": list(res.copied),
                    "skipped": list(res.skipped),
                    "clamped": list(res.clamped),
                    "unsupported": list(res.unsupported),
                    "aborted": res.aborted,
                }
                for res in results
            ],
        }

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_COPY_DEVICE_SETTINGS,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_refresh_schedule(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Refresh one unit's weekly schedule from the device."""

    resolved = _resolve_admin_target(
        hass, connection, msg, command=WS_TYPE_REFRESH_SCHEDULE, require_room=True
    )
    if resolved is None:
        return
    coordinator, room = resolved
    assert room is not None

    async def _action() -> UnitScheduleMutationResponsePayload:
        points = await coordinator.async_refresh_schedule(room.key)
        return {
            "unit_key": room.key,
            "synced_at": coordinator.room_schedule_synced_at(room.key),
            "points": [serialize_schedule_point(point) for point in points],
        }

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_REFRESH_SCHEDULE,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_save_schedule_point(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Add or edit weekly schedule switchpoints on one unit."""

    resolved = _resolve_admin_target(
        hass, connection, msg, command=WS_TYPE_SAVE_SCHEDULE_POINT, require_room=True
    )
    if resolved is None:
        return
    coordinator, room = resolved
    assert room is not None

    async def _action() -> UnitScheduleMutationResponsePayload:
        days: list[int] = msg["days"]
        slot: int | None = msg.get("slot")
        if slot is not None and len(days) != 1:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="schedule_edit_single_day",
            )
        expected_ts = _parse_expected_timestamp(msg)
        hour: int = msg["hour"]
        minute: int = msg["minute"]
        mode: str = msg["mode"]
        supply_airflow: int | None = msg.get("supply_airflow")
        extract_airflow: int | None = msg.get("extract_airflow")

        if slot is not None:
            point = ScheduleSwitchPoint(
                slot=slot,
                day_of_week=days[0],
                hour=hour,
                minute=minute,
                mode=mode,
                supply_airflow=supply_airflow,
                extract_airflow=extract_airflow,
            )
            points = await coordinator.async_edit_schedule_point(
                room.key, slot, point, expected_timestamp=expected_ts
            )
        else:
            new_points = [
                ScheduleSwitchPoint(
                    slot=0,
                    day_of_week=day,
                    hour=hour,
                    minute=minute,
                    mode=mode,
                    supply_airflow=supply_airflow,
                    extract_airflow=extract_airflow,
                )
                for day in days
            ]
            points = await coordinator.async_add_schedule_points(room.key, new_points)
        return {
            "unit_key": room.key,
            "synced_at": coordinator.room_schedule_synced_at(room.key),
            "points": [serialize_schedule_point(point) for point in points],
        }

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_SAVE_SCHEDULE_POINT,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_delete_schedule_point(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Delete one weekly schedule switchpoint from a unit."""

    resolved = _resolve_admin_target(
        hass, connection, msg, command=WS_TYPE_DELETE_SCHEDULE_POINT, require_room=True
    )
    if resolved is None:
        return
    coordinator, room = resolved
    assert room is not None

    async def _action() -> UnitScheduleMutationResponsePayload:
        expected_ts = _parse_expected_timestamp(msg)
        slot: int = msg["slot"]
        points = await coordinator.async_delete_schedule_point(
            room.key, slot, expected_timestamp=expected_ts
        )
        return {
            "unit_key": room.key,
            "synced_at": coordinator.room_schedule_synced_at(room.key),
            "points": [serialize_schedule_point(point) for point in points],
        }

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_DELETE_SCHEDULE_POINT,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_clear_schedule(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Clear all weekly schedule switchpoints on one unit."""

    resolved = _resolve_admin_target(
        hass, connection, msg, command=WS_TYPE_CLEAR_SCHEDULE, require_room=True
    )
    if resolved is None:
        return
    coordinator, room = resolved
    assert room is not None

    async def _action() -> UnitScheduleMutationResponsePayload:
        points = await coordinator.async_clear_schedule(room.key)
        return {
            "unit_key": room.key,
            "synced_at": coordinator.room_schedule_synced_at(room.key),
            "points": [serialize_schedule_point(point) for point in points],
        }

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_CLEAR_SCHEDULE,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_copy_schedule(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Copy one unit's weekly schedule to one or more target units."""

    resolved = _resolve_admin_target(
        hass,
        connection,
        msg,
        command=WS_TYPE_COPY_SCHEDULE,
        unit_field="source_unit",
        require_room=True,
    )
    if resolved is None:
        return
    coordinator, source_room = resolved
    assert source_room is not None
    targets = _resolve_copy_targets(
        hass, connection, msg, coordinator, source_room, command=WS_TYPE_COPY_SCHEDULE
    )
    if targets is None:
        return

    async def _action() -> CopyScheduleResponsePayload:
        results = await coordinator.async_copy_schedule(
            source_room.key, [target.key for target in targets]
        )
        return {
            "source_unit": source_room.key,
            "results": [
                {
                    "unit": res.room_key,
                    "copied_count": res.copied_count,
                    "skipped": res.skipped,
                    "warnings": list(res.warnings),
                    "rearmed": res.rearmed,
                    "aborted": res.aborted,
                }
                for res in results
            ],
        }

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_COPY_SCHEDULE,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_start_unit_pairing(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Start an admin-only offline RF unit pairing session on the gateway."""

    resolved = _resolve_admin_target(
        hass,
        connection,
        msg,
        command=WS_TYPE_START_UNIT_PAIRING,
        unit_field=None,
        require_room=False,
    )
    if resolved is None:
        return
    coordinator, _ = resolved
    mode: PairingMode = msg["mode"]
    series: PairingSeriesChoice = msg["series"]
    pairing_code: str | None = None
    if "pairing_code" in msg:
        raw_pairing_code = msg["pairing_code"]
        if (
            not isinstance(raw_pairing_code, str)
            or len(raw_pairing_code) > _MAX_PAIRING_CODE_LENGTH
            or _CONTROL_CHAR_RE.search(raw_pairing_code) is not None
        ):
            _send_ws_action_error(
                hass,
                connection,
                msg,
                "invalid_input",
                command=WS_TYPE_START_UNIT_PAIRING,
                err=ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="pairing_code_invalid_format",
                ),
                entry_id=coordinator.entry_id,
            )
            return
        pairing_code = raw_pairing_code
    target_slave: int | None = msg.get("target_slave")

    async def _action() -> GatewayPairingPayload:
        snapshot = await coordinator.async_start_unit_pairing(
            mode=mode,
            series=series,
            pairing_code=pairing_code,
            target_slave=target_slave,
        )
        return serialize_pairing_snapshot(snapshot)

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_START_UNIT_PAIRING,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_cancel_unit_pairing(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Cancel an active or uncommitted admin-only unit pairing session."""

    resolved = _resolve_admin_target(
        hass,
        connection,
        msg,
        command=WS_TYPE_CANCEL_UNIT_PAIRING,
        unit_field=None,
        require_room=False,
    )
    if resolved is None:
        return
    coordinator, _ = resolved

    async def _action() -> GatewayPairingPayload:
        snapshot = await coordinator.async_cancel_unit_pairing()
        return serialize_pairing_snapshot(snapshot)

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_CANCEL_UNIT_PAIRING,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_complete_unit_pairing(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Commit an awaiting-completion paired unit as a Home Assistant subentry."""

    resolved = _resolve_admin_target(
        hass,
        connection,
        msg,
        command=WS_TYPE_COMPLETE_UNIT_PAIRING,
        unit_field=None,
        require_room=False,
    )
    if resolved is None:
        return
    coordinator, _ = resolved
    unit_name: str = msg["name"]
    profile: str = msg["profile"]

    async def _action() -> CompleteUnitPairingResponsePayload:
        subentry = await coordinator.async_complete_unit_pairing(
            name=unit_name,
            profile=profile,
        )
        return {
            "unit_key": str(subentry.data[CONF_UNIT_KEY]),
            "slave": int(subentry.data[CONF_SLAVE]),
            "name": str(subentry.title),
            "reloading": True,
        }

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_COMPLETE_UNIT_PAIRING,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_unbind_unit(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Unbind a unit RF node on the gateway and optionally remove it from Home Assistant."""

    resolved = _resolve_admin_target(
        hass,
        connection,
        msg,
        command=WS_TYPE_UNBIND_UNIT,
        unit_field=None,
        require_room=False,
    )
    if resolved is None:
        return
    coordinator, _ = resolved
    slave: int = msg["slave"]
    remove_from_ha: bool = msg["remove_from_ha"]

    async def _action() -> UnbindUnitResponsePayload:
        entry = hass.config_entries.async_get_entry(coordinator.entry_id)
        had_subentry = entry is not None and any(
            int(sub.data[CONF_SLAVE]) == slave for sub in unit_subentries(entry)
        )
        await coordinator.async_unbind_unit(slave, remove_from_ha=remove_from_ha)
        removed = bool(remove_from_ha and had_subentry)
        return {
            "slave": slave,
            "removed_from_ha": removed,
            "reloading": removed,
        }

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_UNBIND_UNIT,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_sync_gateway_time_settings(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Write Home Assistant's timezone and EU DST rule to the gateway."""

    resolved = _resolve_admin_target(
        hass,
        connection,
        msg,
        command=WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
        unit_field=None,
        require_room=False,
    )
    if resolved is None:
        return
    coordinator, _ = resolved

    async def _action() -> SyncGatewayTimeSettingsResponsePayload:
        status = await coordinator.async_sync_gateway_time_settings()
        (
            clock_state,
            dst_type,
            tz_offset_minutes,
            dst_rule_supported,
            clock_drift_seconds,
        ) = build_gateway_clock_summary(hass, status, now_utc=dt_util.utcnow())
        return {
            "clock_status": clock_state,
            "dst_type": dst_type,
            "tz_offset_minutes": tz_offset_minutes,
            "dst_rule_supported": dst_rule_supported,
            "clock_drift_seconds": clock_drift_seconds,
        }

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_reboot_gateway(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Perform an admin-only non-destructive soft-reboot of the Meltem gateway."""

    resolved = _resolve_admin_target(
        hass,
        connection,
        msg,
        command=WS_TYPE_REBOOT_GATEWAY,
        unit_field=None,
        require_room=False,
    )
    if resolved is None:
        return
    coordinator, _ = resolved

    async def _action() -> RebootGatewayResponsePayload:
        await coordinator.async_soft_reboot_gateway()
        return {"rebooted": True}

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_REBOOT_GATEWAY,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_set_integration_settings(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Validate and update runtime integration and dashboard options."""

    resolved = _resolve_admin_target(
        hass,
        connection,
        msg,
        command=WS_TYPE_SET_INTEGRATION_SETTINGS,
        unit_field=None,
        require_room=False,
    )
    if resolved is None:
        return
    coordinator, _ = resolved

    async def _action() -> SetIntegrationSettingsResponsePayload:
        entry = hass.config_entries.async_get_entry(coordinator.entry_id)
        if entry is None:
            raise HomeAssistantError(t(_resolve_ws_language(hass, msg), "ws_errors.not_loaded"))
        result = apply_integration_settings_patch(
            entry.options,
            msg["settings"],
            rooms=coordinator.rooms,
        )
        if result.changed:
            hass.config_entries.async_update_entry(entry, options=result.options)
            if result.new_request_rate is not None:
                coordinator.update_request_rate(result.new_request_rate)
        payload = build_integration_settings_response(
            hass,
            entry_id=coordinator.entry_id,
            language=opt_str(msg.get("language")),
            is_admin=True,
        )
        return {
            "settings": payload,
            "changed": result.changed,
            "dashboard_reload_recommended": result.dashboard_reload_recommended,
        }

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_SET_INTEGRATION_SETTINGS,
        action=_action,
        entry_id=coordinator.entry_id,
    )


def _resolve_favorite_room_keys(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: Mapping[str, Any],
    coordinator: MeltemDataUpdateCoordinator,
    raw_rooms: list[str],
    *,
    command: str,
) -> list[str] | None:
    keys: list[str] = []
    for raw_room in raw_rooms:
        room = resolve_room(hass, coordinator, unit=opt_str(raw_room))
        if room is None:
            _send_ws_action_error(hass, connection, msg, "invalid_unit", command=command)
            return None
        keys.append(room.key)
    return keys


@websocket_api.async_response
async def _ws_handle_save_cross_vent_favorite(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Create or update a saved per-gateway cross-ventilation favorite."""

    if not _connection_is_active(connection):
        _send_ws_action_error(
            hass,
            connection,
            msg,
            websocket_api.ERR_UNAUTHORIZED,
            command=WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
        )
        return
    ok, coordinator = _resolve_strict_mutation_coordinator(
        hass,
        connection,
        msg,
        command=WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
    )
    if not ok or coordinator is None:
        return
    if coordinator.cross_vent_favorites_store is None:
        _send_ws_action_error(
            hass,
            connection,
            msg,
            "store_unavailable",
            command=WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
        )
        return
    supply_keys = _resolve_favorite_room_keys(
        hass,
        connection,
        msg,
        coordinator,
        msg["supply_rooms"],
        command=WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
    )
    if supply_keys is None:
        return
    extract_keys = _resolve_favorite_room_keys(
        hass,
        connection,
        msg,
        coordinator,
        msg["extract_rooms"],
        command=WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
    )
    if extract_keys is None:
        return

    async def _action() -> SaveCrossVentFavoriteResponsePayload:
        saved = await coordinator.async_save_cross_vent_favorite(
            name=msg["name"],
            supply_rooms=supply_keys,
            extract_rooms=extract_keys,
            flow=msg["flow"],
            favorite_id=opt_str(msg.get("favorite_id")),
        )
        return {
            "favorite": _serialize_cross_vent_favorite(saved),
            "saved_favorites": [
                _serialize_cross_vent_favorite(fav) for fav in coordinator.cross_vent_favorites()
            ],
        }

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
        action=_action,
        entry_id=coordinator.entry_id,
    )


@websocket_api.async_response
async def _ws_handle_delete_cross_vent_favorite(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Delete one saved per-gateway cross-ventilation favorite by ID."""

    if not _connection_is_active(connection):
        _send_ws_action_error(
            hass,
            connection,
            msg,
            websocket_api.ERR_UNAUTHORIZED,
            command=WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
        )
        return
    ok, coordinator = _resolve_strict_mutation_coordinator(
        hass,
        connection,
        msg,
        command=WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
    )
    if not ok or coordinator is None:
        return
    if coordinator.cross_vent_favorites_store is None:
        _send_ws_action_error(
            hass,
            connection,
            msg,
            "store_unavailable",
            command=WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
        )
        return

    async def _action() -> DeleteCrossVentFavoriteResponsePayload:
        fav_id = str(msg["favorite_id"]).strip()
        deleted = await coordinator.async_delete_cross_vent_favorite(fav_id)
        return {
            "deleted": deleted,
            "id": fav_id,
            "saved_favorites": [
                _serialize_cross_vent_favorite(fav) for fav in coordinator.cross_vent_favorites()
            ],
        }

    await _run_ws_mutation(
        hass,
        connection,
        msg,
        command=WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
        action=_action,
        entry_id=coordinator.entry_id,
    )


STATIC_WS_COMMANDS: Final[tuple[StaticWsCommandSpec, ...]] = (
    StaticWsCommandSpec(
        WS_TYPE_DASHBOARD_CONFIG,
        _ws_handle_dashboard_config,
        _DASHBOARD_CONFIG_SCHEMA,
        AccessLevel.PUBLIC,
    ),
    StaticWsCommandSpec(
        WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
        _ws_handle_save_cross_vent_favorite,
        _SAVE_CROSS_VENT_FAVORITE_SCHEMA,
        AccessLevel.PUBLIC,
    ),
    StaticWsCommandSpec(
        WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
        _ws_handle_delete_cross_vent_favorite,
        _DELETE_CROSS_VENT_FAVORITE_SCHEMA,
        AccessLevel.PUBLIC,
    ),
    StaticWsCommandSpec(
        WS_TYPE_START_SELF_TEST,
        _ws_handle_start_self_test,
        _START_SELF_TEST_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_CANCEL_SELF_TEST,
        _ws_handle_cancel_self_test,
        _CANCEL_SELF_TEST_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_START_UNIT_PAIRING,
        _ws_handle_start_unit_pairing,
        _START_UNIT_PAIRING_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_CANCEL_UNIT_PAIRING,
        _ws_handle_cancel_unit_pairing,
        _CANCEL_UNIT_PAIRING_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_COMPLETE_UNIT_PAIRING,
        _ws_handle_complete_unit_pairing,
        _COMPLETE_UNIT_PAIRING_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_UNBIND_UNIT,
        _ws_handle_unbind_unit,
        _UNBIND_UNIT_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
        _ws_handle_sync_gateway_time_settings,
        _SYNC_GATEWAY_TIME_SETTINGS_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_REBOOT_GATEWAY,
        _ws_handle_reboot_gateway,
        _REBOOT_GATEWAY_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
        _ws_handle_acknowledge_filter_check,
        _ACKNOWLEDGE_FILTER_CHECK_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_SET_INTEGRATION_SETTINGS,
        _ws_handle_set_integration_settings,
        _SET_INTEGRATION_SETTINGS_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_SET_UNIT_SETTINGS,
        _ws_handle_set_unit_settings,
        _SET_UNIT_SETTINGS_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_SYNC_DEVICE_SETTINGS,
        _ws_handle_sync_device_settings,
        _SYNC_DEVICE_SETTINGS_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_COPY_DEVICE_SETTINGS,
        _ws_handle_copy_device_settings,
        _COPY_DEVICE_SETTINGS_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_REFRESH_SCHEDULE,
        _ws_handle_refresh_schedule,
        _REFRESH_SCHEDULE_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_SAVE_SCHEDULE_POINT,
        _ws_handle_save_schedule_point,
        _SAVE_SCHEDULE_POINT_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_DELETE_SCHEDULE_POINT,
        _ws_handle_delete_schedule_point,
        _DELETE_SCHEDULE_POINT_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_CLEAR_SCHEDULE,
        _ws_handle_clear_schedule,
        _CLEAR_SCHEDULE_SCHEMA,
        AccessLevel.ADMIN,
    ),
    StaticWsCommandSpec(
        WS_TYPE_COPY_SCHEDULE,
        _ws_handle_copy_schedule,
        _COPY_SCHEDULE_SCHEMA,
        AccessLevel.ADMIN,
    ),
)


@callback
def register_ws_commands(hass: HomeAssistant) -> None:
    """Register all one-shot and push-subscription Meltem WebSocket commands."""

    for static_spec in STATIC_WS_COMMANDS:
        websocket_api.async_register_command(
            hass,
            static_spec.ws_type,
            static_spec.handler,
            static_spec.schema,
        )

    for widget_spec in WIDGET_COMMAND_SPECS:
        websocket_api.async_register_command(
            hass,
            widget_spec.ws_type,
            _make_oneshot_handler(widget_spec),
            _widget_command_schema(widget_spec.ws_type, widget_spec),
        )
        websocket_api.async_register_command(
            hass,
            widget_spec.subscribe_type,
            _make_subscribe_handler(widget_spec),
            _widget_command_schema(widget_spec.subscribe_type, widget_spec),
        )
