"""Built-in Lovelace dashboard strategy and frontend helpers for Meltem Modbus."""

from __future__ import annotations

from homeassistant.core import HomeAssistant

from .dashboard import (
    build_dashboard_config,
    build_section_config,
    build_view_config,
)
from .panel import (
    MeltemLovelaceDashboard,
    async_register_static_assets,
    async_sync_sidebar_dashboard,
)
from .subscriptions import async_notify_frontend_update
from .widgets import (
    build_climate_history_meta_response,
    build_cross_ventilation_response,
    build_house_overview_response,
    build_maintenance_overview_response,
    build_room_overview_response,
    build_unit_settings_response,
)
from .ws_api import register_ws_commands

__all__ = [
    "MeltemLovelaceDashboard",
    "async_notify_frontend_update",
    "async_setup_frontend",
    "async_sync_sidebar_dashboard",
    "build_climate_history_meta_response",
    "build_cross_ventilation_response",
    "build_dashboard_config",
    "build_house_overview_response",
    "build_maintenance_overview_response",
    "build_room_overview_response",
    "build_section_config",
    "build_unit_settings_response",
    "build_view_config",
]

_REGISTERED_KEY = "meltem_ventilation_frontend_registered"


async def async_setup_frontend(hass: HomeAssistant) -> None:
    """Register WebSocket commands and static frontend assets once."""

    if hass.data.get(_REGISTERED_KEY):
        return
    hass.data[_REGISTERED_KEY] = True

    register_ws_commands(hass)
    await async_register_static_assets(hass)
