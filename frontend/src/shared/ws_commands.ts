/**
 * Shared WebSocket command constants and cross-card coordination events for
 * device settings, weekly schedules, and the device-config hub.
 */

export const WS_COMMANDS = {
  unitSchedule: "meltem_ventilation/unit_schedule",
  subscribeUnitSchedule: "meltem_ventilation/subscribe_unit_schedule",
  deviceConfigHub: "meltem_ventilation/device_config_hub",
  subscribeDeviceConfigHub: "meltem_ventilation/subscribe_device_config_hub",
  setUnitSettings: "meltem_ventilation/set_unit_settings",
  syncDeviceSettings: "meltem_ventilation/sync_device_settings",
  copyDeviceSettings: "meltem_ventilation/copy_device_settings",
  refreshSchedule: "meltem_ventilation/refresh_schedule",
  saveSchedulePoint: "meltem_ventilation/save_schedule_point",
  deleteSchedulePoint: "meltem_ventilation/delete_schedule_point",
  clearSchedule: "meltem_ventilation/clear_schedule",
  copySchedule: "meltem_ventilation/copy_schedule",
} as const;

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
