/**
 * AUTO-GENERATED from `custom_components/meltem_ventilation/frontend/schemas.py`.
 *
 * Do NOT edit by hand — run `python3 tools/generate_ws_types.py` (or `make ws-types`).
 */

export type AlertSeverity = "error" | "warning" | "info";

export type ClimateChartScope = "room" | "house";

export type ConnectionKind = "serial" | "rtu_over_tcp" | "modbus_tcp";

export type DeviceSettingScalarKind = boolean | number;

export type DinInsulationLevelKind = "high" | "low";

export type FilterCheckModeKind = "off" | "half_year" | "custom";

export type FilterEndDiscColorKind = "turquoise" | "yellow";

export type FilterNoteKeyKind = "outdoor_standard" | "outdoor_carbon" | "extract_standard" | "s_standard_both" | "s_outdoor_allergy" | "s_outdoor_carbon";

export type FilterPositionKind = "outdoor" | "extract" | "both";

export type GatewayClockStateKind = "synced" | "no_ntp" | "tz_mismatch" | "clock_drift" | "unknown";

export type HeatRecoveryStatusKind = "ok" | "missing_readings" | "fans_stopped" | "temperature_spread_too_small";

export type LevelSourceKind = "pending" | "target" | "measured";

export type MoldRiskBasis = "extract_air" | "surface_temperature";

export type MoldRiskLevel = "low" | "elevated" | "high";

export type PairingModeKind = "p2p" | "broadcast";

export type PairingSeriesKind = "auto" | "m_wrg_ii" | "m_wrg_s";

export type PairingStatusKind = "idle" | "running" | "verifying" | "awaiting_completion" | "cancelled" | "failed";

export type RoomSortModeKind = "floor_and_name" | "name" | "slave" | "custom";

export type ScheduleModeKind = "off" | "low" | "medium" | "high" | "manual" | "unbalanced" | "humidity_control" | "co2_control" | "automatic";

export type SelfTestStepKey = "low" | "medium" | "high";

export type SelfTestStepVerdict = "pass" | "warn" | "fail" | "aborted";

export type SelfTestUnitVerdict = "pass" | "warn" | "fail" | "skipped" | "aborted";

export type SelfTestRunStatus = "idle" | "running" | "completed" | "cancelled" | "failed";

export type SettingUnitKind = "%" | "ppm" | "min" | "s" | "m\u00b3/h" | "\u00b0C";

export type TransportErrorKind = "serial_open" | "tcp_connect" | "gateway_timeout" | "unit_timeout" | "read_quarantined" | "modbus_error";

export type UnitSeriesKind = "m_wrg_ii" | "m_wrg_s";

export type VentilationConceptSource = "din_formula" | "planner" | "mixed";

export type VentilationLevelReached = "below_moisture_protection" | "moisture_protection" | "reduced" | "nominal" | "intensive";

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

export interface CrossVentFavoritePayload {
  id: string;
  name: string;
  supply_rooms: string[];
  extract_rooms: string[];
  flow: number;
  created_at: string;
}

export interface SaveCrossVentFavoriteResponsePayload {
  favorite: CrossVentFavoritePayload;
  saved_favorites: CrossVentFavoritePayload[];
}

export interface DeleteCrossVentFavoriteResponsePayload {
  deleted: boolean;
  id: string;
  saved_favorites: CrossVentFavoritePayload[];
}

export interface VentilationConceptPayload {
  source: VentilationConceptSource;
  living_area_m2: number | null;
  area_outside_standard_range: boolean;
  moisture_protection_m3h: number | null;
  reduced_m3h: number | null;
  nominal_m3h: number | null;
  intensive_m3h: number | null;
  current_airflow_m3h: number | null;
  moisture_protection_coverage_pct: number | null;
  nominal_coverage_pct: number | null;
  level_reached: VentilationLevelReached | null;
  below_moisture_protection_hours: number | null;
  under_ventilation_hint: boolean;
  total_room_volume_m3: number | null;
  house_air_change_rate: number | null;
  entity_id: string | null;
}

export interface HouseUnitSummaryPayload {
  key: string;
  name: string;
  device_id: string | null;
  max_airflow: number;
  available: boolean;
  initializing: boolean;
  supply_air_flow: number | null;
  extract_air_flow: number | null;
  air_change_rate: number | null;
  air_change_rate_entity_id: string | null;
  operation_mode: string | null;
  operation_mode_entity_id: string | null;
  default_sensor_mode: string | null;
  operation_mode_options: string[];
  preset_mode: string | null;
  preset_mode_entity_id: string | null;
  intensive_active: boolean | null;
  intensive_entity_id: string | null;
  filter_change_due: boolean | null;
  days_until_filter_change: number | null;
  write_status: WriteStatusKind | null;
  write_status_detail: string | null;
  navigation_path: string;
}

export interface HouseOverviewPayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  gateway_device_id: string | null;
  gateway_connected: boolean | null;
  initializing: boolean;
  configured_unit_count: number;
  available_unit_count: number;
  pending_unit_count: number;
  write_issue_unit_count: number;
  max_common_airflow: number;
  total_supply_air_flow: number | null;
  total_extract_air_flow: number | null;
  total_airflow_balance: number | null;
  totals_complete: boolean;
  unknown_units: string[];
  outdoor_air_temperature: number | null;
  outdoor_temperature_entity_id: string | null;
  heat_recovery_power_w: number | null;
  heat_recovery_energy_kwh: number | null;
  heat_loss_power_w: number | null;
  heat_loss_energy_kwh: number | null;
  ventilation_concept: VentilationConceptPayload | null;
  active_cross_ventilation: ActiveCrossVentilationPayload;
  saved_favorites?: CrossVentFavoritePayload[];
  gateway_entities: Record<string, string>;
  alerts: AlertItemPayload[];
  units: HouseUnitSummaryPayload[];
}

export interface RoomOverviewPayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  unit_key: string | null;
  device_id: string | null;
  name: string;
  profile_label: string;
  max_airflow: number;
  navigation_path: string;
  available: boolean;
  initializing: boolean;
  gateway_connected: boolean | null;
  supply_level: number | null;
  extract_level: number | null;
  supply_measured: number | null;
  extract_measured: number | null;
  level_source: LevelSourceKind | null;
  airflow_linked: boolean;
  operation_mode: string | null;
  preset_mode: string | null;
  intensive_active: boolean | null;
  external_override_active: boolean | null;
  time_program_active: boolean | null;
  time_program_entity_id: string | null;
  time_program_write_status: WriteStatusKind | null;
  frost_protection_active: boolean | null;
  write_status: WriteStatusKind | null;
  write_status_detail: string | null;
  write_status_at: string | null;
  operation_mode_options: string[];
  sensor_control_options: string[];
  preset_options: string[];
  preset_low_airflow: number | null;
  preset_medium_airflow: number | null;
  preset_high_airflow: number | null;
  preset_intensive_airflow: number | null;
  preset_intensive_duration: number | null;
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
  dew_point_extract_air: number | null;
  mold_risk: MoldRiskLevel | null;
  mold_risk_basis: MoldRiskBasis | null;
  mold_risk_surface_rh: number | null;
  mold_risk_dew_point_margin_k: number | null;
  mold_risk_extract_air_moving: boolean | null;
  room_volume_m3: number | null;
  air_change_rate: number | null;
  co2_extract_air: number | null;
  voc_supply_air: number | null;
  voc_extract_air: number | null;
  heat_recovery_efficiency: number | null;
  heat_recovery_status: HeatRecoveryStatusKind | null;
  heat_recovery_power_w: number | null;
  heat_recovery_energy_kwh: number | null;
  heat_loss_power_w: number | null;
  heat_loss_energy_kwh: number | null;
  days_until_filter_change: number | null;
  filter_change_due: boolean | null;
  entities: Record<string, string>;
  alerts: AlertItemPayload[];
}

export interface CrossVentilationUnitPayload {
  key: string;
  name: string;
  device_id: string | null;
  max_airflow: number;
  available: boolean;
  initializing: boolean;
  frost_protection_active: boolean | null;
  supply_air_flow: number | null;
  extract_air_flow: number | null;
  level_source: LevelSourceKind | null;
  operation_mode: string | null;
  operation_mode_entity_id: string | null;
  default_sensor_mode: string | null;
  write_status: WriteStatusKind | null;
  write_status_detail: string | null;
  extract_air_temperature: number | null;
  humidity_extract_air: number | null;
  co2_extract_air: number | null;
  entities: Record<string, string>;
}

export interface CrossVentilationPayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  gateway_device_id: string | null;
  gateway_connected: boolean | null;
  initializing: boolean;
  max_common_airflow: number;
  outdoor_air_temperature: number | null;
  active_cross_ventilation: ActiveCrossVentilationPayload;
  saved_favorites?: CrossVentFavoritePayload[];
  gateway_entities: Record<string, string>;
  units: CrossVentilationUnitPayload[];
}

export interface ClimateHistoryUnitOptionPayload {
  key: string;
  name: string;
  available: boolean;
}

export interface ClimateCompareUnitPayload {
  key: string;
  name: string;
  available: boolean;
  entities: Record<string, string>;
  live: Record<string, number | null>;
}

export interface ClimateHistoryMetaPayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  scope: ClimateChartScope;
  unit_key: string | null;
  name: string;
  profile_label: string;
  available: boolean;
  initializing: boolean;
  gateway_connected: boolean | null;
  operation_mode: string | null;
  humidity_starting_point: number | null;
  co2_starting_point: number | null;
  din_moisture_protection_m3h: number | null;
  din_nominal_m3h: number | null;
  status_entities: Record<string, string[]>;
  entities: Record<string, string>;
  live: Record<string, number | null>;
  available_units: ClimateHistoryUnitOptionPayload[];
  compare_units: ClimateCompareUnitPayload[];
}

export interface ClimateMatrixUnitPayload {
  key: string;
  name: string;
  available: boolean;
  initializing: boolean;
  operation_mode: string | null;
  intensive_active: boolean | null;
  frost_protection_active: boolean | null;
  supply_air_flow: number | null;
  extract_air_flow: number | null;
  extract_air_temperature: number | null;
  humidity_extract_air: number | null;
  absolute_humidity_extract_air: number | null;
  absolute_humidity_supply_air: number | null;
  dehumidification_possible: boolean | null;
  dew_point_extract_air: number | null;
  mold_risk: MoldRiskLevel | null;
  co2_extract_air: number | null;
  voc_supply_air: number | null;
  voc_extract_air: number | null;
  heat_recovery_efficiency: number | null;
  heat_recovery_power_w: number | null;
  navigation_path: string;
  entities: Record<string, string>;
}

export interface ClimateMatrixPayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  gateway_connected: boolean | null;
  initializing: boolean;
  outdoor_air_temperature: number | null;
  outdoor_temperature_entity_id: string | null;
  units: ClimateMatrixUnitPayload[];
}

export interface SettingFieldPayload {
  key: string;
  entity_id: string | null;
  enabled: boolean;
  value: number | null;
  min_value: number;
  max_value: number;
  step: number;
  unit: SettingUnitKind;
  synced: boolean;
  write_status: WriteStatusKind | null;
  write_status_detail: string | null;
}

export interface SwitchSettingFieldPayload {
  key: string;
  entity_id: string | null;
  enabled: boolean;
  value: boolean | null;
  synced: boolean;
  write_status: WriteStatusKind | null;
  write_status_detail: string | null;
}

export interface UnitTargetPayload {
  key: string;
  name: string;
  profile_label: string;
  available: boolean;
}

export interface UnitSettingsPayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  unit_key: string | null;
  device_url: string | null;
  name: string;
  profile_label: string;
  max_airflow: number;
  available: boolean;
  initializing: boolean;
  gateway_connected: boolean | null;
  can_manage: boolean;
  operation_mode: string | null;
  available_programs: string[];
  control_settings_available: boolean;
  supports_humidity_control: boolean;
  supports_co2_control: boolean;
  humidity_extract_air: number | null;
  co2_extract_air: number | null;
  humidity_settings: SettingFieldPayload[];
  co2_settings: SettingFieldPayload[];
  external_input_enabled: boolean;
  external_input_settings: SettingFieldPayload[];
  device_settings: Record<string, SettingFieldPayload>;
  device_switches: Record<string, SwitchSettingFieldPayload>;
  device_settings_synced_count: number;
  device_settings_total_count: number;
  copy_targets: UnitTargetPayload[];
  entities: Record<string, string>;
}

export interface ScheduleSwitchPointPayload {
  slot: number;
  day_of_week: number;
  hour: number;
  minute: number;
  mode: ScheduleModeKind;
  supply_airflow: number | null;
  extract_airflow: number | null;
}

export interface PresetAirflowsPayload {
  low: number | null;
  medium: number | null;
  high: number | null;
}

export interface ScheduleCopyTargetPayload {
  key: string;
  name: string;
  profile_label: string;
  available: boolean;
  incompatible_modes: ScheduleModeKind[];
}

export interface UnitSchedulePayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  unit_key: string | null;
  name: string;
  profile_label: string;
  available: boolean;
  initializing: boolean;
  gateway_connected: boolean | null;
  can_manage: boolean;
  today_day_of_week: number;
  today_minute_of_day: number;
  time_program_active: boolean | null;
  time_program_entity_id: string | null;
  time_program_write_status: WriteStatusKind | null;
  allowed_modes: ScheduleModeKind[];
  points: ScheduleSwitchPointPayload[];
  synced_at: string | null;
  max_slots: number;
  max_per_day: number;
  preset_airflows: PresetAirflowsPayload;
  copy_targets: ScheduleCopyTargetPayload[];
}

export interface DeviceConfigHubUnitPayload {
  key: string;
  name: string;
  profile: string;
  profile_label: string;
  available: boolean;
  initializing: boolean;
  room_path: string;
  entity_id: string | null;
  low_airflow: number | null;
  medium_airflow: number | null;
  high_airflow: number | null;
  intensive_airflow: number | null;
  intensive_duration: number | null;
  time_program_active: boolean | null;
  schedule_count: number;
  schedule_synced: boolean;
  standby_pause_time: number | null;
  standby_close_flaps: boolean | null;
  filter_buzzer_enabled: boolean | null;
  synced_tag_count: number;
  total_tag_count: number;
  differs_from_majority: boolean;
  differing_columns: string[];
}

export interface DeviceConfigHubPayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  gateway_connected: boolean | null;
  initializing: boolean;
  can_manage: boolean;
  units: DeviceConfigHubUnitPayload[];
}

export interface IntegrationSettingsRoomPayload {
  key: string;
  name: string;
  profile_label: string;
  slave: number;
  floor_name: string | null;
  has_humidity_sensor: boolean;
  volume_m3: number | null;
  surface_temperature_entity: string | null;
  device_url: string | null;
}

export interface IntegrationSettingsGatewayPayload {
  connected: boolean | null;
  model_id: string | null;
  sw_version: string | null;
  sw_build_date: string | null;
  clock_status: GatewayClockStateKind;
  free_slot_count: number;
  free_slaves: number[];
  max_units: number;
  self_test_running: boolean;
}

export interface IntegrationSettingsPayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  can_manage: boolean;
  integration_url: string | null;
  gateway_device_url: string | null;
  show_sidebar_dashboard: boolean;
  room_sort_mode: RoomSortModeKind;
  room_order: string[];
  living_area_m2: number | null;
  din_insulation_level: DinInsulationLevelKind;
  planner_moisture_protection_m3h: number | null;
  planner_reduced_m3h: number | null;
  planner_nominal_m3h: number | null;
  planner_intensive_m3h: number | null;
  resolved_nominal_m3h: number | null;
  outdoor_temperature_entity: string | null;
  filter_check_mode: FilterCheckModeKind;
  filter_check_days: number;
  filter_heating_season_hint: boolean;
  max_requests_per_second: number;
  min_requests_per_second: number;
  max_requests_per_second_limit: number;
  rooms: IntegrationSettingsRoomPayload[];
  gateway: IntegrationSettingsGatewayPayload | null;
  pairing: GatewayPairingPayload | null;
}

export interface SetIntegrationSettingsResponsePayload {
  settings: IntegrationSettingsPayload;
  changed: boolean;
  dashboard_reload_recommended: boolean;
}

export interface FilterHistoryEntryPayload {
  changed_at: string;
  previous_remaining_days: number | null;
  new_remaining_days: number | null;
}

export interface FilterReferenceItemPayload {
  article_number: string;
  filter_type: string;
  position: FilterPositionKind;
  filter_class: string;
  standard: boolean;
  end_disc_color: FilterEndDiscColorKind | null;
  note_key: FilterNoteKeyKind;
  shop_url: string;
}

export interface FilterReferenceGuidePayload {
  series: UnitSeriesKind;
  series_label: string;
  recommended_kit_articles: string;
  heat_exchanger_vacuum_allowed: boolean;
  flaps_block_when_powered: boolean;
  legacy_soiling_monitor_possible: boolean;
  shop_url: string;
  filters: FilterReferenceItemPayload[];
}

export interface FilterMaintenanceItemPayload {
  unit_key: string;
  name: string;
  profile_label: string;
  available: boolean;
  initializing: boolean;
  filter_change_due: boolean | null;
  days_until_filter_change: number | null;
  check_recommended: boolean | null;
  check_acknowledged: boolean;
  heating_season_hint: boolean;
  last_changed_at: string | null;
  history: FilterHistoryEntryPayload[];
  operating_hours: number | null;
  fan_motor_hours: number | null;
  filter_entity_id: string | null;
  days_entity_id: string | null;
  check_entity_id: string | null;
  last_change_entity_id: string | null;
  operating_hours_entity_id: string | null;
  fan_motor_hours_entity_id: string | null;
  navigation_path: string;
}

export interface FilterMaintenancePayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  gateway_connected: boolean | null;
  initializing: boolean;
  can_manage: boolean;
  check_threshold_days: number | null;
  filters: FilterMaintenanceItemPayload[];
  reference_guides: FilterReferenceGuidePayload[];
}

export interface SystemHealthReadGroupPayload {
  group: string;
  stale: boolean | null;
  consecutive_failures: number;
  last_successful_read: string | null;
  last_attempt: string | null;
  last_error: string | null;
}

export interface SystemHealthWriteItemPayload {
  write_key: string;
  status: WriteStatusKind;
  last_error: string | null;
}

export interface SystemHealthUnitPayload {
  key: string;
  name: string;
  profile_label: string;
  slave: number;
  device_url: string | null;
  navigation_path: string;
  available: boolean;
  initializing: boolean;
  connectivity: boolean | null;
  data_health_stale: boolean | null;
  last_successful_update: string | null;
  last_room_error: string | null;
  last_room_error_kind: TransportErrorKind | null;
  rf_signal_strength: number | null;
  rf_last_seen_age_seconds: number | null;
  rf_comm_status: boolean | null;
  error_status: boolean | null;
  device_fault: boolean | null;
  value_error_status: boolean | null;
  read_groups: SystemHealthReadGroupPayload[];
  recent_writes: SystemHealthWriteItemPayload[];
  entities: Record<string, string>;
}

export interface SystemHealthGatewayPayload {
  connected: boolean | null;
  initializing: boolean;
  connection_type: ConnectionKind;
  configured_unit_count: number;
  available_unit_count: number;
  reported_device_count: number | null;
  mean_response_time_ms: number | null;
  request_success_rate: number | null;
  last_answer_iso: string | null;
  consecutive_timeouts: number;
  backoff_seconds: number | null;
  last_job_error: string | null;
  last_job_error_kind: TransportErrorKind | null;
  uptime_days: number | null;
  rf_load_current_hour: number | null;
  rf_messages_current_hour: number | null;
  model_id: string | null;
  sw_version: string | null;
  sw_build_date: string | null;
  clock_status: GatewayClockStateKind;
  free_slot_count: number;
  free_slaves: number[];
  max_units: number;
  device_url: string | null;
  entities: Record<string, string>;
}

export interface SystemHealthCumulativeCountersPayload {
  any_enabled: boolean;
  period_started_at: string | null;
  modbus_attempts_total: number | null;
  modbus_failures_total: number | null;
  link_recycles_total: number | null;
  failed_read_groups_total: number | null;
  write_issues_total: number | null;
  reset_button_entity_id: string | null;
  entities: Record<string, string>;
}

export interface SystemHealthSelfTestStepPayload {
  step: SelfTestStepKey;
  target_airflow: number;
  supply_measured: number | null;
  extract_measured: number | null;
  supply_deviation: number | null;
  extract_deviation: number | null;
  verdict: SelfTestStepVerdict;
  detail: string | null;
}

export interface SystemHealthSelfTestUnitPayload {
  name: string;
  slave: number;
  verdict: SelfTestUnitVerdict;
  restored: boolean;
  restore_error: string | null;
  skip_reason: string | null;
  abort_reason: string | null;
  steps: SystemHealthSelfTestStepPayload[];
}

export interface SystemHealthSelfTestPayload {
  status: SelfTestRunStatus;
  can_run: boolean;
  started_at: string | null;
  finished_at: string | null;
  current_room_key: string | null;
  current_step: SelfTestStepKey | null;
  completed_units: number;
  total_units: number;
  units: SystemHealthSelfTestUnitPayload[];
}

export interface GatewayPairingPayload {
  status: PairingStatusKind;
  mode: PairingModeKind | null;
  series_choice: PairingSeriesKind | null;
  current_pass: number;
  total_passes: number;
  slave: number | null;
  detected_series: UnitSeriesKind | null;
  sw_version: number | null;
  sw_build_date: string | null;
  error_code: string | null;
  started_at: string | null;
  finished_at: string | null;
  expires_at_utc: string | null;
}

export interface SystemHealthPayload {
  found: boolean;
  language: string;
  server_now_utc: string;
  entry_id: string | null;
  gateway: SystemHealthGatewayPayload | null;
  units: SystemHealthUnitPayload[];
  cumulative: SystemHealthCumulativeCountersPayload;
  integration_url: string | null;
  repairs_url: string | null;
  issue_report_url: string | null;
  can_manage_gateway: boolean;
  self_test: SystemHealthSelfTestPayload | null;
  pairing: GatewayPairingPayload | null;
}

export interface StartSelfTestResponsePayload {
  started: boolean;
  entry_id: string;
  target_room_keys: string[];
}

export interface CancelSelfTestResponsePayload {
  cancelled: boolean;
}

export interface AcknowledgeFilterCheckResponsePayload {
  acknowledged: boolean;
  unit_key: string;
  acknowledged_at: string;
}

export interface SetUnitSettingsResponsePayload {
  unit_key: string;
  applied: Record<string, DeviceSettingScalarKind>;
}

export interface SyncDeviceSettingsResponsePayload {
  synced_rooms: string[];
  synced_tags: number;
  synced_schedules: number;
  errors: Record<string, string>;
}

export interface CopyDeviceSettingsUnitResultPayload {
  unit: string;
  copied: string[];
  skipped: string[];
  clamped: string[];
  unsupported: string[];
  aborted: boolean;
}

export interface CopyDeviceSettingsResponsePayload {
  source_unit: string;
  results: CopyDeviceSettingsUnitResultPayload[];
}

export interface UnitScheduleMutationResponsePayload {
  unit_key: string;
  synced_at: string | null;
  points: ScheduleSwitchPointPayload[];
}

export interface CopyScheduleUnitResultPayload {
  unit: string;
  copied_count: number;
  skipped: boolean;
  warnings: string[];
  rearmed: boolean;
  aborted: boolean;
}

export interface CopyScheduleResponsePayload {
  source_unit: string;
  results: CopyScheduleUnitResultPayload[];
}

export interface CompleteUnitPairingResponsePayload {
  unit_key: string;
  slave: number;
  name: string;
  reloading: boolean;
}

export interface UnbindUnitResponsePayload {
  slave: number;
  removed_from_ha: boolean;
  reloading: boolean;
}

export interface SyncGatewayTimeSettingsResponsePayload {
  clock_status: GatewayClockStateKind;
  dst_type: number | null;
  tz_offset_minutes: number | null;
  dst_rule_supported: boolean | null;
  clock_drift_seconds: number | null;
}

export interface RebootGatewayResponsePayload {
  rebooted: boolean;
}
