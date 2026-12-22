/**
 * AUTO-GENERATED from `custom_components/meltem_ventilation/frontend/schemas.py`.
 *
 * Do NOT edit by hand — run `python3 tools/generate_ws_types.py` (or `make ws-types`).
 */

export type AlertSeverity = "error" | "warning" | "info";

export type ClimateChartScope = "room" | "house";

export type LevelSourceKind = "pending" | "target" | "measured";

export type WriteStatusKind = "pending" | "confirmed" | "mismatch" | "unconfirmed" | "unverifiable" | "failed" | "superseded";

export interface AlertItemPayload {
  code: string;
  severity: AlertSeverity;
  title: string;
  detail: string;
  unit_key: string | null;
  entity_id: string | null;
  navigation_path: string | null;
}

export interface ActiveCrossVentilationPayload {
  active: boolean;
  supply_units: string[];
  extract_units: string[];
  supply_flow: number;
  extract_flow: number;
}

export interface HouseUnitSummaryPayload {
  key: string;
  name: string;
  profile: string;
  profile_label: string;
  slave: number;
  device_id: string | null;
  max_airflow: number;
  available: boolean;
  supply_air_flow: number | null;
  extract_air_flow: number | null;
  airflow_balance: number | null;
  operation_mode: string | null;
  preset_mode: string | null;
  intensive_active: boolean | null;
  frost_protection_active: boolean | null;
  error_status: boolean | null;
  filter_change_due: boolean | null;
  days_until_filter_change: number | null;
  navigation_path: string;
}

export interface HouseOverviewPayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  gateway_device_id: string | null;
  gateway_connected: boolean | null;
  configured_unit_count: number;
  available_unit_count: number;
  max_common_airflow: number;
  total_supply_air_flow: number | null;
  total_extract_air_flow: number | null;
  total_airflow_balance: number | null;
  totals_complete: boolean;
  unknown_units: string[];
  heat_recovery_power_w: number | null;
  heat_recovery_energy_kwh: number | null;
  heat_loss_power_w: number | null;
  heat_loss_energy_kwh: number | null;
  active_cross_ventilation: ActiveCrossVentilationPayload;
  gateway_entities: Record<string, string>;
  alerts: AlertItemPayload[];
  units: HouseUnitSummaryPayload[];
  labels?: Record<string, string>;
}

export interface RoomOverviewPayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  unit_key: string | null;
  device_id: string | null;
  slave: number | null;
  name: string;
  profile: string;
  profile_label: string;
  max_airflow: number;
  navigation_path: string;
  available: boolean;
  supply_level: number | null;
  extract_level: number | null;
  supply_measured: number | null;
  extract_measured: number | null;
  level_source: LevelSourceKind | null;
  airflow_linked: boolean;
  operation_mode: string | null;
  preset_mode: string | null;
  intensive_active: boolean | null;
  frost_protection_active: boolean | null;
  data_health_stale: boolean | null;
  write_status: WriteStatusKind | null;
  write_status_detail: string | null;
  sensor_control_options: string[];
  preset_options: string[];
  supports_intensive: boolean;
  supports_humidity: boolean;
  supports_co2: boolean;
  supports_voc: boolean;
  supports_hrv: boolean;
  extract_air_temperature: number | null;
  supply_air_temperature: number | null;
  outdoor_air_temperature: number | null;
  exhaust_temperature: number | null;
  humidity_extract_air: number | null;
  humidity_supply_air: number | null;
  absolute_humidity_extract_air: number | null;
  absolute_humidity_supply_air: number | null;
  dehumidification_possible: boolean | null;
  co2_extract_air: number | null;
  voc_supply_air: number | null;
  voc_extract_air: number | null;
  heat_recovery_efficiency: number | null;
  heat_recovery_status: string | null;
  heat_recovery_power_w: number | null;
  heat_recovery_energy_kwh: number | null;
  heat_loss_power_w: number | null;
  heat_loss_energy_kwh: number | null;
  days_until_filter_change: number | null;
  filter_change_due: boolean | null;
  entities: Record<string, string>;
  alerts: AlertItemPayload[];
  labels?: Record<string, string>;
}

export interface CrossVentilationUnitPayload {
  key: string;
  name: string;
  profile: string;
  profile_label: string;
  slave: number;
  device_id: string | null;
  max_airflow: number;
  available: boolean;
  frost_protection_active: boolean | null;
  supply_air_flow: number | null;
  extract_air_flow: number | null;
  extract_air_temperature: number | null;
  humidity_extract_air: number | null;
  co2_extract_air: number | null;
  navigation_path: string;
}

export interface CrossVentilationPayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  gateway_device_id: string | null;
  gateway_connected: boolean | null;
  max_common_airflow: number;
  active_cross_ventilation: ActiveCrossVentilationPayload;
  units: CrossVentilationUnitPayload[];
  labels?: Record<string, string>;
}

export interface ClimateHistoryUnitOptionPayload {
  key: string;
  name: string;
  profile: string;
  profile_label: string;
  supports_humidity: boolean;
  supports_co2: boolean;
  supports_hrv: boolean;
  available: boolean;
}

export interface ClimateHistoryMetaPayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  scope: ClimateChartScope;
  unit_key: string | null;
  name: string;
  profile: string;
  profile_label: string;
  available: boolean;
  supports_humidity: boolean;
  supports_co2: boolean;
  supports_hrv: boolean;
  humidity_starting_point: number | null;
  co2_starting_point: number | null;
  entities: Record<string, string>;
  live: Record<string, number | null>;
  available_units: ClimateHistoryUnitOptionPayload[];
  labels?: Record<string, string>;
}

export interface SettingFieldPayload {
  key: string;
  entity_id: string | null;
  enabled: boolean;
  value: number | null;
  min_value: number;
  max_value: number;
  step: number;
  unit: string;
  write_status: WriteStatusKind | null;
  write_status_detail: string | null;
}

export interface UnitSettingsPayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  unit_key: string | null;
  device_id: string | null;
  device_url: string | null;
  name: string;
  profile: string;
  profile_label: string;
  max_airflow: number;
  available: boolean;
  control_settings_available: boolean;
  supports_humidity_control: boolean;
  supports_co2_control: boolean;
  humidity_extract_air: number | null;
  co2_extract_air: number | null;
  humidity_settings: SettingFieldPayload[];
  co2_settings: SettingFieldPayload[];
  external_input_enabled: boolean;
  external_input_settings: SettingFieldPayload[];
  labels?: Record<string, string>;
}
