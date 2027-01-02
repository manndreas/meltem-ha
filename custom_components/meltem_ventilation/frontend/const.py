"""Frontend, Lovelace dashboard, and WebSocket constants for Meltem Modbus."""

from __future__ import annotations

from typing import Final

from ..const import DOMAIN

__all__ = [
    "CARD_TYPE_CLIMATE_CHART",
    "CARD_TYPE_CLIMATE_MATRIX",
    "CARD_TYPE_CROSS_VENTILATION",
    "CARD_TYPE_DEVICE_CONFIG_HUB",
    "CARD_TYPE_FILTER_MAINTENANCE",
    "CARD_TYPE_HEAT_RECOVERY",
    "CARD_TYPE_HOUSE_CONTROL",
    "CARD_TYPE_INTEGRATION_SETTINGS",
    "CARD_TYPE_ROOM",
    "CARD_TYPE_SCHEDULE",
    "CARD_TYPE_SYSTEM_HEALTH",
    "CARD_TYPE_UNIT_SETTINGS",
    "CLIMATE_VIEW_PATH",
    "CROSS_VENTILATION_VIEW_PATH",
    "DASHBOARD_ICON",
    "DASHBOARD_URL_PATH",
    "DEVICE_CONFIG_VIEW_PATH",
    "FRONTEND_CHUNKS_STATIC_URL",
    "FRONTEND_STATIC_URL",
    "MAINTENANCE_VIEW_PATH",
    "OVERVIEW_VIEW_PATH",
    "SETTINGS_VIEW_PATH",
    "SIGNAL_FRONTEND_UPDATE",
    "WS_TYPE_ACKNOWLEDGE_FILTER_CHECK",
    "WS_TYPE_CANCEL_SELF_TEST",
    "WS_TYPE_CANCEL_UNIT_PAIRING",
    "WS_TYPE_CLEAR_SCHEDULE",
    "WS_TYPE_CLIMATE_HISTORY_META",
    "WS_TYPE_CLIMATE_MATRIX",
    "WS_TYPE_COMPLETE_UNIT_PAIRING",
    "WS_TYPE_COPY_DEVICE_SETTINGS",
    "WS_TYPE_COPY_SCHEDULE",
    "WS_TYPE_CROSS_VENTILATION",
    "WS_TYPE_DASHBOARD_CONFIG",
    "WS_TYPE_DELETE_CROSS_VENT_FAVORITE",
    "WS_TYPE_DELETE_SCHEDULE_POINT",
    "WS_TYPE_DEVICE_CONFIG_HUB",
    "WS_TYPE_FILTER_MAINTENANCE",
    "WS_TYPE_HOUSE_OVERVIEW",
    "WS_TYPE_INTEGRATION_SETTINGS",
    "WS_TYPE_REBOOT_GATEWAY",
    "WS_TYPE_REFRESH_SCHEDULE",
    "WS_TYPE_ROOM_OVERVIEW",
    "WS_TYPE_SAVE_CROSS_VENT_FAVORITE",
    "WS_TYPE_SAVE_SCHEDULE_POINT",
    "WS_TYPE_SET_INTEGRATION_SETTINGS",
    "WS_TYPE_SET_UNIT_SETTINGS",
    "WS_TYPE_START_SELF_TEST",
    "WS_TYPE_START_UNIT_PAIRING",
    "WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META",
    "WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX",
    "WS_TYPE_SUBSCRIBE_CROSS_VENTILATION",
    "WS_TYPE_SUBSCRIBE_DEVICE_CONFIG_HUB",
    "WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE",
    "WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW",
    "WS_TYPE_SUBSCRIBE_INTEGRATION_SETTINGS",
    "WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW",
    "WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH",
    "WS_TYPE_SUBSCRIBE_UNIT_SCHEDULE",
    "WS_TYPE_SUBSCRIBE_UNIT_SETTINGS",
    "WS_TYPE_SYNC_DEVICE_SETTINGS",
    "WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS",
    "WS_TYPE_SYSTEM_HEALTH",
    "WS_TYPE_UNBIND_UNIT",
    "WS_TYPE_UNIT_SCHEDULE",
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
WS_TYPE_SAVE_CROSS_VENT_FAVORITE: Final = f"{DOMAIN}/save_cross_vent_favorite"
WS_TYPE_DELETE_CROSS_VENT_FAVORITE: Final = f"{DOMAIN}/delete_cross_vent_favorite"
WS_TYPE_CLIMATE_HISTORY_META: Final = f"{DOMAIN}/climate_history_meta"
WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META: Final = f"{DOMAIN}/subscribe_climate_history_meta"
WS_TYPE_CLIMATE_MATRIX: Final = f"{DOMAIN}/climate_matrix"
WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX: Final = f"{DOMAIN}/subscribe_climate_matrix"
WS_TYPE_UNIT_SETTINGS: Final = f"{DOMAIN}/unit_settings"
WS_TYPE_SUBSCRIBE_UNIT_SETTINGS: Final = f"{DOMAIN}/subscribe_unit_settings"
WS_TYPE_UNIT_SCHEDULE: Final = f"{DOMAIN}/unit_schedule"
WS_TYPE_SUBSCRIBE_UNIT_SCHEDULE: Final = f"{DOMAIN}/subscribe_unit_schedule"
WS_TYPE_DEVICE_CONFIG_HUB: Final = f"{DOMAIN}/device_config_hub"
WS_TYPE_SUBSCRIBE_DEVICE_CONFIG_HUB: Final = f"{DOMAIN}/subscribe_device_config_hub"
WS_TYPE_INTEGRATION_SETTINGS: Final = f"{DOMAIN}/integration_settings"
WS_TYPE_SUBSCRIBE_INTEGRATION_SETTINGS: Final = f"{DOMAIN}/subscribe_integration_settings"
WS_TYPE_SET_INTEGRATION_SETTINGS: Final = f"{DOMAIN}/set_integration_settings"
WS_TYPE_FILTER_MAINTENANCE: Final = f"{DOMAIN}/filter_maintenance"
WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE: Final = f"{DOMAIN}/subscribe_filter_maintenance"
WS_TYPE_SYSTEM_HEALTH: Final = f"{DOMAIN}/system_health"
WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH: Final = f"{DOMAIN}/subscribe_system_health"
WS_TYPE_START_SELF_TEST: Final = f"{DOMAIN}/start_self_test"
WS_TYPE_CANCEL_SELF_TEST: Final = f"{DOMAIN}/cancel_self_test"
WS_TYPE_START_UNIT_PAIRING: Final = f"{DOMAIN}/start_unit_pairing"
WS_TYPE_CANCEL_UNIT_PAIRING: Final = f"{DOMAIN}/cancel_unit_pairing"
WS_TYPE_COMPLETE_UNIT_PAIRING: Final = f"{DOMAIN}/complete_unit_pairing"
WS_TYPE_UNBIND_UNIT: Final = f"{DOMAIN}/unbind_unit"
WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS: Final = f"{DOMAIN}/sync_gateway_time_settings"
WS_TYPE_REBOOT_GATEWAY: Final = f"{DOMAIN}/reboot_gateway"
WS_TYPE_ACKNOWLEDGE_FILTER_CHECK: Final = f"{DOMAIN}/acknowledge_filter_check"
WS_TYPE_SET_UNIT_SETTINGS: Final = f"{DOMAIN}/set_unit_settings"
WS_TYPE_SYNC_DEVICE_SETTINGS: Final = f"{DOMAIN}/sync_device_settings"
WS_TYPE_COPY_DEVICE_SETTINGS: Final = f"{DOMAIN}/copy_device_settings"
WS_TYPE_REFRESH_SCHEDULE: Final = f"{DOMAIN}/refresh_schedule"
WS_TYPE_SAVE_SCHEDULE_POINT: Final = f"{DOMAIN}/save_schedule_point"
WS_TYPE_DELETE_SCHEDULE_POINT: Final = f"{DOMAIN}/delete_schedule_point"
WS_TYPE_CLEAR_SCHEDULE: Final = f"{DOMAIN}/clear_schedule"
WS_TYPE_COPY_SCHEDULE: Final = f"{DOMAIN}/copy_schedule"

SIGNAL_FRONTEND_UPDATE: Final = f"{DOMAIN}_frontend_update"
FRONTEND_STATIC_URL: Final = f"/{DOMAIN}_static/meltem-ventilation-strategy.js"
FRONTEND_CHUNKS_STATIC_URL: Final = f"/{DOMAIN}_static/chunks"

DASHBOARD_URL_PATH: Final = "meltem-ventilation"
DASHBOARD_ICON: Final = "mdi:fan"

OVERVIEW_VIEW_PATH: Final = "overview"
CROSS_VENTILATION_VIEW_PATH: Final = "cross-ventilation"
CLIMATE_VIEW_PATH: Final = "climate"
MAINTENANCE_VIEW_PATH: Final = "maintenance"
SETTINGS_VIEW_PATH: Final = "settings"
DEVICE_CONFIG_VIEW_PATH: Final = "device-config"

CARD_TYPE_CLIMATE_CHART: Final = "custom:meltem-climate-chart-card"
CARD_TYPE_CLIMATE_MATRIX: Final = "custom:meltem-climate-matrix-card"
CARD_TYPE_CROSS_VENTILATION: Final = "custom:meltem-cross-ventilation-card"
CARD_TYPE_DEVICE_CONFIG_HUB: Final = "custom:meltem-device-config-hub-card"
CARD_TYPE_FILTER_MAINTENANCE: Final = "custom:meltem-filter-maintenance-card"
CARD_TYPE_HEAT_RECOVERY: Final = "custom:meltem-heat-recovery-card"
CARD_TYPE_HOUSE_CONTROL: Final = "custom:meltem-house-control-card"
CARD_TYPE_INTEGRATION_SETTINGS: Final = "custom:meltem-integration-settings-card"
CARD_TYPE_ROOM: Final = "custom:meltem-room-card"
CARD_TYPE_SCHEDULE: Final = "custom:meltem-schedule-card"
CARD_TYPE_SYSTEM_HEALTH: Final = "custom:meltem-system-health-card"
CARD_TYPE_UNIT_SETTINGS: Final = "custom:meltem-unit-settings-card"
