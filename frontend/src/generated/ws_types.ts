/**
 * AUTO-GENERATED from `custom_components/meltem_ventilation/frontend/schemas.py`.
 *
 * Do NOT edit by hand — run `python3 tools/generate_ws_types.py` (or `make ws-types`).
 */

export type AlertSeverity = "error" | "warning" | "info";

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
  total_supply_air_flow: number | null;
  total_extract_air_flow: number | null;
  total_airflow_balance: number | null;
  totals_complete: boolean;
  unknown_units: string[];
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
  name: string;
  profile: string;
  profile_label: string;
  max_airflow: number;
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
  write_status: WriteStatusKind | null;
  alerts: AlertItemPayload[];
  labels?: Record<string, string>;
}
