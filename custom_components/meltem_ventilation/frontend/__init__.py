"""Built-in Lovelace dashboard strategy and frontend helpers for Meltem Modbus."""

from __future__ import annotations

from homeassistant.config_entries import (
    SIGNAL_CONFIG_ENTRY_CHANGED,
    ConfigEntry,
    ConfigEntryChange,
    ConfigEntryState,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.util.hass_dict import HassKey

from ..const import DOMAIN
from .dashboard import (
    build_dashboard_config,
    build_section_config,
    build_view_config,
)
from .panel import (
    MeltemLovelaceDashboard,
    async_register_static_assets,
    async_sync_sidebar_dashboard,
    register_entity_registry_sync,
)
from .subscriptions import async_notify_frontend_update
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
from .ws_api import register_ws_commands

__all__ = [
    "MeltemLovelaceDashboard",
    "async_notify_frontend_update",
    "async_setup_frontend",
    "async_sync_sidebar_dashboard",
    "build_climate_history_meta_response",
    "build_climate_matrix_response",
    "build_cross_ventilation_response",
    "build_dashboard_config",
    "build_filter_maintenance_response",
    "build_house_overview_response",
    "build_room_overview_response",
    "build_section_config",
    "build_system_health_response",
    "build_unit_settings_response",
    "build_view_config",
    "register_entity_registry_sync",
]

_WS_REGISTERED_KEY: HassKey[bool] = HassKey("meltem_ventilation_frontend_ws_registered")
_LIFECYCLE_LISTENER_KEY: HassKey[bool] = HassKey("meltem_ventilation_frontend_lifecycle_listener")
_ER_SYNC_REGISTERED_KEY: HassKey[bool] = HassKey("meltem_ventilation_frontend_er_sync_registered")
_UNLOADED_SYNC_STATES = frozenset(
    {
        ConfigEntryState.NOT_LOADED,
        ConfigEntryState.SETUP_ERROR,
        ConfigEntryState.SETUP_RETRY,
        ConfigEntryState.FAILED_UNLOAD,
    }
)


async def async_setup_frontend(hass: HomeAssistant) -> None:
    """Register WebSocket commands, static frontend assets, and lifecycle hooks idempotently."""

    if not hass.data.get(_WS_REGISTERED_KEY):
        register_ws_commands(hass)
        hass.data[_WS_REGISTERED_KEY] = True

    if not hass.data.get(_LIFECYCLE_LISTENER_KEY):

        @callback
        def _on_config_entry_changed(change: ConfigEntryChange, entry: ConfigEntry) -> None:
            if entry.domain != DOMAIN:
                return
            if change is ConfigEntryChange.UPDATED and entry.state in _UNLOADED_SYNC_STATES:
                hass.async_create_task(async_sync_sidebar_dashboard(hass))

        async_dispatcher_connect(hass, SIGNAL_CONFIG_ENTRY_CHANGED, _on_config_entry_changed)
        hass.data[_LIFECYCLE_LISTENER_KEY] = True

    if not hass.data.get(_ER_SYNC_REGISTERED_KEY):
        register_entity_registry_sync(hass)
        hass.data[_ER_SYNC_REGISTERED_KEY] = True

    await async_register_static_assets(hass)
