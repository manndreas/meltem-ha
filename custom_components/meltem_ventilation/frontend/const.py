"""Frontend, Lovelace dashboard, and WebSocket constants for Meltem Modbus."""

from __future__ import annotations

from typing import Final

from ..const import DOMAIN

__all__ = [
    "CLIMATE_VIEW_PATH",
    "CROSS_VENTILATION_VIEW_PATH",
    "DASHBOARD_ICON",
    "DASHBOARD_URL_PATH",
    "FRONTEND_CHUNKS_STATIC_URL",
    "FRONTEND_STATIC_URL",
    "MAINTENANCE_VIEW_PATH",
    "OVERVIEW_VIEW_PATH",
    "SIGNAL_FRONTEND_UPDATE",
    "WS_TYPE_ACKNOWLEDGE_FILTER_CHECK",
    "WS_TYPE_CANCEL_SELF_TEST",
    "WS_TYPE_CLIMATE_HISTORY_META",
    "WS_TYPE_CLIMATE_MATRIX",
    "WS_TYPE_CROSS_VENTILATION",
    "WS_TYPE_DASHBOARD_CONFIG",
    "WS_TYPE_FILTER_MAINTENANCE",
    "WS_TYPE_HOUSE_OVERVIEW",
    "WS_TYPE_ROOM_OVERVIEW",
    "WS_TYPE_START_SELF_TEST",
    "WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META",
    "WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX",
    "WS_TYPE_SUBSCRIBE_CROSS_VENTILATION",
    "WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE",
    "WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW",
    "WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW",
    "WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH",
    "WS_TYPE_SUBSCRIBE_UNIT_SETTINGS",
    "WS_TYPE_SYSTEM_HEALTH",
    "WS_TYPE_UNIT_SETTINGS",
]

# WebSocket API command types (keep in sync with frontend/src/).
WS_TYPE_DASHBOARD_CONFIG: Final = f"{DOMAIN}/dashboard_config"
WS_TYPE_HOUSE_OVERVIEW: Final = f"{DOMAIN}/house_overview"
WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW: Final = f"{DOMAIN}/subscribe_house_overview"
WS_TYPE_ROOM_OVERVIEW: Final = f"{DOMAIN}/room_overview"
WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW: Final = f"{DOMAIN}/subscribe_room_overview"
WS_TYPE_CROSS_VENTILATION: Final = f"{DOMAIN}/cross_ventilation"
WS_TYPE_SUBSCRIBE_CROSS_VENTILATION: Final = f"{DOMAIN}/subscribe_cross_ventilation"
WS_TYPE_CLIMATE_HISTORY_META: Final = f"{DOMAIN}/climate_history_meta"
WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META: Final = f"{DOMAIN}/subscribe_climate_history_meta"
WS_TYPE_CLIMATE_MATRIX: Final = f"{DOMAIN}/climate_matrix"
WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX: Final = f"{DOMAIN}/subscribe_climate_matrix"
WS_TYPE_UNIT_SETTINGS: Final = f"{DOMAIN}/unit_settings"
WS_TYPE_SUBSCRIBE_UNIT_SETTINGS: Final = f"{DOMAIN}/subscribe_unit_settings"
WS_TYPE_FILTER_MAINTENANCE: Final = f"{DOMAIN}/filter_maintenance"
WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE: Final = f"{DOMAIN}/subscribe_filter_maintenance"
WS_TYPE_SYSTEM_HEALTH: Final = f"{DOMAIN}/system_health"
WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH: Final = f"{DOMAIN}/subscribe_system_health"
WS_TYPE_START_SELF_TEST: Final = f"{DOMAIN}/start_self_test"
WS_TYPE_CANCEL_SELF_TEST: Final = f"{DOMAIN}/cancel_self_test"
WS_TYPE_ACKNOWLEDGE_FILTER_CHECK: Final = f"{DOMAIN}/acknowledge_filter_check"

SIGNAL_FRONTEND_UPDATE: Final = f"{DOMAIN}_frontend_update"
FRONTEND_STATIC_URL: Final = f"/{DOMAIN}_static/meltem-ventilation-strategy.js"
FRONTEND_CHUNKS_STATIC_URL: Final = f"/{DOMAIN}_static/chunks"

DASHBOARD_URL_PATH: Final = "meltem-ventilation"
DASHBOARD_ICON: Final = "mdi:fan"

OVERVIEW_VIEW_PATH: Final = "overview"
CROSS_VENTILATION_VIEW_PATH: Final = "cross-ventilation"
CLIMATE_VIEW_PATH: Final = "climate"
MAINTENANCE_VIEW_PATH: Final = "maintenance"
