"""Declarative Home Assistant WebSocket API commands for Meltem frontend cards."""

from __future__ import annotations

import logging
import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from types import MappingProxyType
from typing import Any, Final

import probatio as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError

from ..coercion import opt_str
from ..i18n import normalize_language, t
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

__all__ = [
    "WIDGET_COMMAND_SPECS",
    "WidgetCommandSpec",
    "register_ws_commands",
]

_LOGGER: Final = logging.getLogger(__name__)
_TRANSLATED_WS_EXCEPTION_KEYS: Final[Mapping[str, str]] = MappingProxyType(
    {
        "self_test_already_running": "already_running",
        "no_valid_units": "no_valid_units",
        "invalid_unit_device": "invalid_unit",
    }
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


def _resolve_ws_language(hass: HomeAssistant, msg: Mapping[str, Any]) -> str:
    return normalize_language(
        opt_str(msg.get("language")) or getattr(hass.config, "language", None)
    )


def _send_ws_action_error(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: Mapping[str, Any],
    code: str,
    *,
    command: str,
    err: Exception | None = None,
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
            language=kwargs.get("language"),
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
        _send_ws_action_error(
            hass,
            connection,
            msg,
            websocket_api.ERR_UNAUTHORIZED,
            command=WS_TYPE_START_SELF_TEST,
        )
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
        _send_ws_action_error(
            hass,
            connection,
            msg,
            "not_loaded",
            command=WS_TYPE_START_SELF_TEST,
        )
        return

    room_keys: list[str] | None
    if unit is not None:
        room = resolve_room(hass, coordinator, unit=unit)
        if room is None:
            _send_ws_action_error(
                hass,
                connection,
                msg,
                "invalid_unit",
                command=WS_TYPE_START_SELF_TEST,
            )
            return
        room_keys = [room.key]
    else:
        room_keys = None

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
        )
        return
    except HomeAssistantError as err:
        _send_ws_action_error(
            hass,
            connection,
            msg,
            "already_running",
            command=WS_TYPE_START_SELF_TEST,
            err=err,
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
        _send_ws_action_error(
            hass,
            connection,
            msg,
            websocket_api.ERR_UNAUTHORIZED,
            command=WS_TYPE_CANCEL_SELF_TEST,
        )
        return

    entry_id = opt_str(msg.get("entry_id"))
    coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id)
    runner = getattr(coordinator, "self_test", None) if coordinator is not None else None
    cancelled = runner.cancel() if isinstance(runner, SelfTestRunner) else False
    connection.send_result(msg["id"], {"cancelled": cancelled})


@websocket_api.require_admin
@websocket_api.async_response
async def _ws_handle_acknowledge_filter_check(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Acknowledge an intermediate filter inspection reminder for one unit."""

    if not _connection_is_admin(connection):
        _send_ws_action_error(
            hass,
            connection,
            msg,
            websocket_api.ERR_UNAUTHORIZED,
            command=WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
        )
        return

    entry_id = opt_str(msg.get("entry_id"))
    unit = opt_str(msg.get("unit"))
    coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id, unit=unit)
    ack_fn = getattr(coordinator, "async_acknowledge_filter_check", None)
    if coordinator is None or not callable(ack_fn):
        _send_ws_action_error(
            hass,
            connection,
            msg,
            "not_loaded",
            command=WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
        )
        return

    room = resolve_room(hass, coordinator, unit=unit) if unit is not None else None
    if room is None:
        _send_ws_action_error(
            hass,
            connection,
            msg,
            "invalid_unit",
            command=WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
        )
        return

    try:
        ack_at = await ack_fn(room.key)
    except ServiceValidationError as err:
        _send_ws_action_error(
            hass,
            connection,
            msg,
            "invalid_input",
            command=WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
            err=err,
        )
        return
    except HomeAssistantError as err:
        _send_ws_action_error(
            hass,
            connection,
            msg,
            "store_unavailable",
            command=WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
            err=err,
        )
        return
    except Exception as err:  # noqa: BLE001 - mapped to redacted localized WS error
        _send_ws_action_error(
            hass,
            connection,
            msg,
            websocket_api.ERR_UNKNOWN_ERROR,
            command=WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
            err=err,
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
