/**
 * Shared WebSocket command constants and cross-card coordination events for
 * all Meltem Modbus cards, dialogs, and the dashboard strategy.
 *
 * Kept 100% pure and Lit-free so eager entry `meltem-ventilation-strategy.js`
 * can import `WS_COMMANDS` without pulling Lit or card code into the bundle.
 */

export const WS_COMMANDS = {
  dashboardConfig: "meltem_ventilation/dashboard_config",
  houseOverview: "meltem_ventilation/house_overview",
  subscribeHouseOverview: "meltem_ventilation/subscribe_house_overview",
  roomOverview: "meltem_ventilation/room_overview",
  subscribeRoomOverview: "meltem_ventilation/subscribe_room_overview",
  crossVentilation: "meltem_ventilation/cross_ventilation",
  subscribeCrossVentilation: "meltem_ventilation/subscribe_cross_ventilation",
  saveCrossVentFavorite: "meltem_ventilation/save_cross_vent_favorite",
  deleteCrossVentFavorite: "meltem_ventilation/delete_cross_vent_favorite",
  climateMatrix: "meltem_ventilation/climate_matrix",
  subscribeClimateMatrix: "meltem_ventilation/subscribe_climate_matrix",
  climateHistoryMeta: "meltem_ventilation/climate_history_meta",
  subscribeClimateHistoryMeta: "meltem_ventilation/subscribe_climate_history_meta",
  filterMaintenance: "meltem_ventilation/filter_maintenance",
  subscribeFilterMaintenance: "meltem_ventilation/subscribe_filter_maintenance",
  acknowledgeFilterCheck: "meltem_ventilation/acknowledge_filter_check",
  unitSettings: "meltem_ventilation/unit_settings",
  subscribeUnitSettings: "meltem_ventilation/subscribe_unit_settings",
  setUnitSettings: "meltem_ventilation/set_unit_settings",
  syncDeviceSettings: "meltem_ventilation/sync_device_settings",
  copyDeviceSettings: "meltem_ventilation/copy_device_settings",
  unitSchedule: "meltem_ventilation/unit_schedule",
  subscribeUnitSchedule: "meltem_ventilation/subscribe_unit_schedule",
  refreshSchedule: "meltem_ventilation/refresh_schedule",
  saveSchedulePoint: "meltem_ventilation/save_schedule_point",
  deleteSchedulePoint: "meltem_ventilation/delete_schedule_point",
  clearSchedule: "meltem_ventilation/clear_schedule",
  copySchedule: "meltem_ventilation/copy_schedule",
  deviceConfigHub: "meltem_ventilation/device_config_hub",
  subscribeDeviceConfigHub: "meltem_ventilation/subscribe_device_config_hub",
  integrationSettings: "meltem_ventilation/integration_settings",
  subscribeIntegrationSettings: "meltem_ventilation/subscribe_integration_settings",
  setIntegrationSettings: "meltem_ventilation/set_integration_settings",
  systemHealth: "meltem_ventilation/system_health",
  subscribeSystemHealth: "meltem_ventilation/subscribe_system_health",
  startSelfTest: "meltem_ventilation/start_self_test",
  cancelSelfTest: "meltem_ventilation/cancel_self_test",
  startUnitPairing: "meltem_ventilation/start_unit_pairing",
  cancelUnitPairing: "meltem_ventilation/cancel_unit_pairing",
  completeUnitPairing: "meltem_ventilation/complete_unit_pairing",
  unbindUnit: "meltem_ventilation/unbind_unit",
  syncGatewayTimeSettings: "meltem_ventilation/sync_gateway_time_settings",
  rebootGateway: "meltem_ventilation/reboot_gateway",
} as const;

/** Window CustomEvent dispatched by HRV cards to focus the top climate chart on a specific unit. */
export const CLIMATE_CHART_SELECT_UNIT_EVENT = "meltem-climate-chart-select-unit";

export const DEVICE_CONFIG_SELECT_UNIT_EVENT = "meltem-device-config-select-unit";
export const DEVICE_CONFIG_SIBLING_READY_EVENT = "meltem-device-config-sibling-ready";

export interface DeviceConfigSelectUnitDetail {
  readonly unitKey: string;
  readonly entryId: string | null;
  readonly force?: boolean;
  readonly checkOnly?: boolean;
  handled?: boolean;
  blockedByUnitName?: string;
}
