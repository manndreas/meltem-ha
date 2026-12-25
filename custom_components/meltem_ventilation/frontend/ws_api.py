"""Declarative Home Assistant WebSocket API commands for Meltem frontend cards."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any

import probatio as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback

from ..coercion import opt_str
from .const import (
    WS_TYPE_CLIMATE_HISTORY_META,
    WS_TYPE_CLIMATE_MATRIX,
    WS_TYPE_CROSS_VENTILATION,
    WS_TYPE_DASHBOARD_CONFIG,
    WS_TYPE_FILTER_MAINTENANCE,
    WS_TYPE_HOUSE_OVERVIEW,
    WS_TYPE_ROOM_OVERVIEW,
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
    scope_to_room: bool = True
    topics: frozenset[FrontendUpdateTopic] = ALL_SUBSCRIPTION_TOPICS


WIDGET_COMMAND_SPECS: tuple[WidgetCommandSpec, ...] = (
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
        scope_to_room=False,
        topics=frozenset({FRONTEND_TOPIC_ROOM}),
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_CLIMATE_MATRIX,
        subscribe_type=WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
        builder=build_climate_matrix_response,
        scope_to_room=False,
        topics=frozenset({FRONTEND_TOPIC_ROOM}),
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_UNIT_SETTINGS,
        subscribe_type=WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
        builder=build_unit_settings_response,
        include_unit=True,
        include_entity_id=True,
        pass_is_admin=True,
        topics=ALL_SUBSCRIPTION_TOPICS,
    ),
    WidgetCommandSpec(
        ws_type=WS_TYPE_FILTER_MAINTENANCE,
        subscribe_type=WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
        builder=build_filter_maintenance_response,
        topics=frozenset({FRONTEND_TOPIC_ROOM}),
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
    fields: dict[Any, Any] = {
        vol.Required("type"): ws_type,
        vol.Optional("language"): str,
        vol.Optional("entry_id"): str,
    }
    if spec.include_unit:
        fields[vol.Optional("unit")] = str
    if spec.include_entity_id:
        fields[vol.Optional("entity_id")] = str
    if spec.include_scope:
        fields[vol.Optional("scope")] = vol.In(("room", "house"))
    return websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(fields)


def _connection_is_admin(connection: websocket_api.ActiveConnection) -> bool:
    user = getattr(connection, "user", None)
    return bool(user is not None and getattr(user, "is_admin", False))


def _extract_widget_kwargs(
    spec: WidgetCommandSpec,
    msg: Mapping[str, Any],
    connection: websocket_api.ActiveConnection,
) -> dict[str, Any]:
    kwargs: dict[str, Any] = {
        "language": opt_str(msg.get("language")),
        "entry_id": opt_str(msg.get("entry_id")),
    }
    if spec.include_unit:
        kwargs["unit"] = opt_str(msg.get("unit"))
    if spec.include_entity_id:
        kwargs["entity_id"] = opt_str(msg.get("entity_id"))
    if spec.include_scope:
        kwargs["scope"] = opt_str(msg.get("scope"))
    if spec.pass_is_admin:
        kwargs["is_admin"] = _connection_is_admin(connection)
    return kwargs


def _make_oneshot_handler(
    spec: WidgetCommandSpec,
) -> websocket_api.WebSocketCommandHandler:
    @callback
    def _handler(
        hass: HomeAssistant,
        connection: websocket_api.ActiveConnection,
        msg: dict[str, Any],
    ) -> None:
        kwargs = _extract_widget_kwargs(spec, msg, connection)
        connection.send_result(msg["id"], spec.builder(hass, **kwargs))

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
        kwargs = _extract_widget_kwargs(spec, msg, connection)
        subscribe_widget_payload(
            hass,
            connection,
            msg["id"],
            build_payload=lambda: spec.builder(hass, **kwargs),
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
        connection.send_result(
            msg["id"],
            build_section_config(
                hass, section=section, unit=unit, entry_id=entry_id, language=language
            ),
        )
        return
    if (view := opt_str(msg.get("view"))) is not None:
        connection.send_result(
            msg["id"],
            build_view_config(hass, view=view, unit=unit, entry_id=entry_id, language=language),
        )
        return
    connection.send_result(
        msg["id"], build_dashboard_config(hass, entry_id=entry_id, language=language)
    )


def register_ws_commands(hass: HomeAssistant) -> None:
    """Register all one-shot and push-subscription Meltem WebSocket commands."""

    websocket_api.async_register_command(
        hass,
        WS_TYPE_DASHBOARD_CONFIG,
        _ws_handle_dashboard_config,
        websocket_api.BASE_COMMAND_MESSAGE_SCHEMA.extend(
            {
                vol.Required("type"): WS_TYPE_DASHBOARD_CONFIG,
                vol.Optional("language"): str,
                vol.Optional("entry_id"): str,
                vol.Optional("view"): str,
                vol.Optional("section"): str,
                vol.Optional("unit"): str,
            }
        ),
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
