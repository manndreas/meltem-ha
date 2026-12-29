"""Declarative Home Assistant WebSocket API commands for Meltem frontend cards."""

from __future__ import annotations

import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Final

import probatio as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.util import dt as dt_util

from ..coercion import opt_str
from ..filter_maintenance import (
    MAX_ARTICLE_NUMBER_LENGTH,
    MAX_NOTE_LENGTH,
)
from ..self_test import SelfTestRunner
from .const import (
    CLIMATE_VIEW_PATH,
    CROSS_VENTILATION_VIEW_PATH,
    MAINTENANCE_VIEW_PATH,
    OVERVIEW_VIEW_PATH,
    WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
    WS_TYPE_CANCEL_SELF_TEST,
    WS_TYPE_CLIMATE_HISTORY_META,
    WS_TYPE_CLIMATE_MATRIX,
    WS_TYPE_CROSS_VENTILATION,
    WS_TYPE_DASHBOARD_CONFIG,
    WS_TYPE_FILTER_MAINTENANCE,
    WS_TYPE_HOUSE_OVERVIEW,
    WS_TYPE_LOG_FILTER_CHANGE,
    WS_TYPE_ROOM_OVERVIEW,
    WS_TYPE_START_SELF_TEST,
    WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
    WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
    WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
    WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
    WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
    WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
    WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
    WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
    WS_TYPE_SYSTEM_HEALTH,
    WS_TYPE_UNIT_SETTINGS,
)
from .dashboard import build_dashboard_config, build_section_config, build_view_config
from .subscriptions import (
    ALL_SUBSCRIPTION_TOPICS,
    FRONTEND_TOPIC_ROOM,
    FrontendUpdateTopic,
    subscribe_widget_payload,
)
from .widgets import (
    build_climate_history_meta_response,
    build_climate_matrix_response,
    build_cross_ventilation_response,
    build_filter_maintenance_response,
    build_house_overview_response,
    build_room_overview_response,
    build_system_health_response,
    build_unit_settings_response,
    resolve_loaded_coordinator,
    resolve_room,
)

_CLIMATE_CHART_SCOPES: Final[tuple[str, ...]] = ("room", "house")
_DASHBOARD_VIEWS: Final[frozenset[str]] = frozenset(
    {
        OVERVIEW_VIEW_PATH,
        CROSS_VENTILATION_VIEW_PATH,
        CLIMATE_VIEW_PATH,
        MAINTENANCE_VIEW_PATH,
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
        "system_health",
        "cross_ventilation",
        "climate_matrix",
        "filters",
    }
)
_MAX_LANGUAGE_LENGTH: Final = 32
_MAX_IDENTIFIER_LENGTH: Final = 256
_MAX_SELECTOR_LENGTH: Final = 64
_CONTROL_CHAR_RE: Final = re.compile(r"[\x00-\x1f\x7f]")
_ROOM_ONLY_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset({FRONTEND_TOPIC_ROOM})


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


_LANGUAGE_SCHEMA: Final = _bounded_str(_MAX_LANGUAGE_LENGTH)
_IDENTIFIER_SCHEMA: Final = _bounded_str(_MAX_IDENTIFIER_LENGTH)
_VIEW_SCHEMA: Final = _optional_enum_str(_DASHBOARD_VIEWS, "view")
_SECTION_SCHEMA: Final = _optional_enum_str(_DASHBOARD_SECTIONS, "section")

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
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
        vol.Optional("unit"): _IDENTIFIER_SCHEMA,
    }
)

_CANCEL_SELF_TEST_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_CANCEL_SELF_TEST,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
    }
)

_ACKNOWLEDGE_FILTER_CHECK_SCHEMA: Final[vol.Schema] = (
    websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
        {
            vol.Required("type"): WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
            vol.Required("unit"): _IDENTIFIER_SCHEMA,
            vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
        }
    )
)

_LOG_FILTER_CHANGE_SCHEMA: Final[vol.Schema] = websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
    {
        vol.Required("type"): WS_TYPE_LOG_FILTER_CHANGE,
        vol.Required("unit"): _IDENTIFIER_SCHEMA,
        vol.Optional("entry_id"): _IDENTIFIER_SCHEMA,
        vol.Optional("changed_at"): _bounded_str(64),
        vol.Optional("article_number"): _bounded_str(MAX_ARTICLE_NUMBER_LENGTH),
        vol.Optional("note"): _bounded_str(MAX_NOTE_LENGTH),
        vol.Optional("annotate_latest"): bool,
    }
)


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
    scope_to_room: bool = False
    topics: frozenset[FrontendUpdateTopic] = ALL_SUBSCRIPTION_TOPICS


WIDGET_COMMAND_SPECS: Final[tuple[WidgetCommandSpec, ...]] = (
    WidgetCommandSpec(
        ws_type=WS_TYPE_HOUSE_OVERVIEW,
        subscribe_type=WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
        builder=build_house_overview_response,
        pass_is_admin=True,
        topics=ALL_SUBSCRIPTION_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_ROOM_OVERVIEW,
        subscribe_type=WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
        builder=build_room_overview_response,
        include_unit=True,
        include_entity_id=True,
        pass_is_admin=True,
        scope_to_room=True,
        topics=ALL_SUBSCRIPTION_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_CROSS_VENTILATION,
        subscribe_type=WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
        builder=build_cross_ventilation_response,
        pass_is_admin=True,
        topics=ALL_SUBSCRIPTION_TOPICS,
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
        topics=_ROOM_ONLY_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_CLIMATE_MATRIX,
        subscribe_type=WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
        builder=build_climate_matrix_response,
        topics=_ROOM_ONLY_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_UNIT_SETTINGS,
        subscribe_type=WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
        builder=build_unit_settings_response,
        include_unit=True,
        include_entity_id=True,
        pass_is_admin=True,
        scope_to_room=True,
        topics=ALL_SUBSCRIPTION_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_FILTER_MAINTENANCE,
        subscribe_type=WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
        builder=build_filter_maintenance_response,
        pass_is_admin=True,
        topics=ALL_SUBSCRIPTION_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_SYSTEM_HEALTH,
        subscribe_type=WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
        builder=build_system_health_response,
        pass_is_admin=True,
        topics=ALL_SUBSCRIPTION_TOPICS,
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


def _connection_is_admin(connection: websocket_api.ActiveConnection) -> bool:
    return getattr(getattr(connection, "user", None), "is_admin", False) is True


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
        kwargs = _extract_widget_kwargs(spec, msg)
        connection.send_result(msg["id"], _build_widget_payload(spec, hass, connection, kwargs))

    return _handler


def _make_subscribe_handler(
    spec: WidgetCommandSpec,
) -> websocket_api.WebSocketCommandHandler:
    @callback
    def _handler(
        hass: HomeAssistant,
        connection: websocket_api.ActiveConnection,
        msg: dict[str, Any],
    ) -> None:
        kwargs = _extract_widget_kwargs(spec, msg)

        @callback
        def _build_payload() -> Mapping[str, Any]:
            return _build_widget_payload(spec, hass, connection, kwargs)

        subscribe_widget_payload(
            hass,
            connection,
            msg["id"],
            build_payload=_build_payload,
            topics=spec.topics,
            scope_to_room=spec.scope_to_room,
        )

    return _handler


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

    if not _connection_is_admin(connection):
        connection.send_error(msg["id"], websocket_api.ERR_UNAUTHORIZED, "Unauthorized")
        return

    entry_id = opt_str(msg.get("entry_id"))
    unit = opt_str(msg.get("unit"))
    coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id, unit=unit)
    entry = (
        hass.config_entries.async_get_entry(coordinator.entry_id)
        if coordinator is not None
        else None
    )
    runner = getattr(coordinator, "self_test", None)
    if coordinator is None or entry is None or not isinstance(runner, SelfTestRunner):
        connection.send_error(msg["id"], "not_loaded", "Meltem integration is not loaded")
        return

    room_keys: list[str] | None
    if unit is not None:
        room = resolve_room(hass, coordinator, unit=unit)
        if room is None:
            connection.send_error(msg["id"], "invalid_unit", "Meltem unit not found")
            return
        room_keys = [room.key]
    else:
        room_keys = None

    try:
        target_keys = runner.start_background(hass, entry, room_keys=room_keys)
    except ServiceValidationError as err:
        connection.send_error(msg["id"], "invalid_unit", str(err) or "Invalid unit")
        return
    except HomeAssistantError as err:
        connection.send_error(
            msg["id"],
            "already_running",
            str(err) or "Self-test already running",
        )
        return

    connection.send_result(
        msg["id"],
        {
            "started": True,
            "entry_id": coordinator.entry_id,
            "target_room_keys": list(target_keys),
        },
    )


@websocket_api.require_admin
@callback
def _ws_handle_cancel_self_test(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Request cooperative cancellation of an active admin-only unit self-test."""

    if not _connection_is_admin(connection):
        connection.send_error(msg["id"], websocket_api.ERR_UNAUTHORIZED, "Unauthorized")
        return

    entry_id = opt_str(msg.get("entry_id"))
    coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id)
    runner = getattr(coordinator, "self_test", None) if coordinator is not None else None
    cancelled = runner.cancel() if isinstance(runner, SelfTestRunner) else False
    connection.send_result(msg["id"], {"cancelled": cancelled})


def _parse_changed_at(raw: object) -> tuple[datetime | None, bool]:
    """Parse an optional ISO datetime or date string into UTC, returning ``(dt, valid)``."""

    cleaned = opt_str(raw)
    if cleaned is None:
        return None, True
    parsed_dt = dt_util.parse_datetime(cleaned)
    if parsed_dt is not None:
        if parsed_dt.tzinfo is None:
            parsed_dt = parsed_dt.replace(tzinfo=UTC)
        else:
            parsed_dt = parsed_dt.astimezone(UTC)
        return parsed_dt, True
    parsed_date = dt_util.parse_date(cleaned)
    if parsed_date is not None:
        return datetime(parsed_date.year, parsed_date.month, parsed_date.day, tzinfo=UTC), True
    return None, False


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_acknowledge_filter_check(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Acknowledge an intermediate filter inspection reminder for one unit."""

    if not _connection_is_admin(connection):
        connection.send_error(msg["id"], websocket_api.ERR_UNAUTHORIZED, "Unauthorized")
        return

    entry_id = opt_str(msg.get("entry_id"))
    unit = opt_str(msg.get("unit"))
    coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id, unit=unit)
    ack_fn = getattr(coordinator, "async_acknowledge_filter_check", None)
    if coordinator is None or not callable(ack_fn):
        connection.send_error(msg["id"], "not_loaded", "Meltem integration is not loaded")
        return

    room = resolve_room(hass, coordinator, unit=unit) if unit is not None else None
    if room is None:
        connection.send_error(msg["id"], "invalid_unit", "Meltem unit not found")
        return

    try:
        ack_at = await ack_fn(room.key)
    except ServiceValidationError as err:
        connection.send_error(msg["id"], "invalid_input", str(err) or "Invalid input")
        return
    except HomeAssistantError as err:
        connection.send_error(
            msg["id"],
            "store_unavailable",
            str(err) or "Filter maintenance store is unavailable",
        )
        return

    connection.send_result(
        msg["id"],
        {
            "acknowledged": True,
            "unit_key": room.key,
            "acknowledged_at": ack_at if isinstance(ack_at, str) else "",
        },
    )


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_log_filter_change(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Record a manual filter replacement or annotate the latest history entry."""

    if not _connection_is_admin(connection):
        connection.send_error(msg["id"], websocket_api.ERR_UNAUTHORIZED, "Unauthorized")
        return

    entry_id = opt_str(msg.get("entry_id"))
    unit = opt_str(msg.get("unit"))
    coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id, unit=unit)
    log_fn = getattr(coordinator, "async_log_filter_change", None)
    if coordinator is None or not callable(log_fn):
        connection.send_error(msg["id"], "not_loaded", "Meltem integration is not loaded")
        return

    room = resolve_room(hass, coordinator, unit=unit) if unit is not None else None
    if room is None:
        connection.send_error(msg["id"], "invalid_unit", "Meltem unit not found")
        return

    changed_at, valid_date = _parse_changed_at(msg.get("changed_at"))
    if not valid_date:
        connection.send_error(msg["id"], "invalid_date", "Invalid changed_at date or timestamp")
        return

    raw_article = msg.get("article_number")
    article_number = raw_article if isinstance(raw_article, str) else None
    raw_note = msg.get("note")
    note = raw_note if isinstance(raw_note, str) else None
    annotate_latest = bool(msg.get("annotate_latest", False))

    try:
        record = await log_fn(
            room.key,
            changed_at=changed_at,
            article_number=article_number,
            note=note,
            annotate_latest=annotate_latest,
        )
    except ServiceValidationError as err:
        connection.send_error(msg["id"], "invalid_input", str(err) or "Invalid input")
        return
    except HomeAssistantError as err:
        connection.send_error(
            msg["id"],
            "store_unavailable",
            str(err) or "Filter maintenance store is unavailable",
        )
        return

    connection.send_result(
        msg["id"],
        {
            "logged": True,
            "unit_key": room.key,
            "changed_at": record.changed_at,
            "source": record.source,
        },
    )


@callback
def register_ws_commands(hass: HomeAssistant) -> None:
    """Register all one-shot and push-subscription Meltem WebSocket commands."""

    websocket_api.async_register_command(
        hass,
        WS_TYPE_DASHBOARD_CONFIG,
        _ws_handle_dashboard_config,
        _DASHBOARD_CONFIG_SCHEMA,
    )
    websocket_api.async_register_command(
        hass,
        WS_TYPE_START_SELF_TEST,
        _ws_handle_start_self_test,
        _START_SELF_TEST_SCHEMA,
    )
    websocket_api.async_register_command(
        hass,
        WS_TYPE_CANCEL_SELF_TEST,
        _ws_handle_cancel_self_test,
        _CANCEL_SELF_TEST_SCHEMA,
    )
    websocket_api.async_register_command(
        hass,
        WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
        _ws_handle_acknowledge_filter_check,
        _ACKNOWLEDGE_FILTER_CHECK_SCHEMA,
    )
    websocket_api.async_register_command(
        hass,
        WS_TYPE_LOG_FILTER_CHANGE,
        _ws_handle_log_filter_change,
        _LOG_FILTER_CHANGE_SCHEMA,
    )

    for spec in WIDGET_COMMAND_SPECS:
        websocket_api.async_register_command(
            hass,
            spec.ws_type,
            _make_oneshot_handler(spec),
            _widget_command_schema(spec.ws_type, spec),
        )
        websocket_api.async_register_command(
            hass,
            spec.subscribe_type,
            _make_subscribe_handler(spec),
            _widget_command_schema(spec.subscribe_type, spec),
        )
