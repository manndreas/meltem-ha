/**
 * Pure formatting and health-classification helpers for `meltem-health-maintenance-card`.
 */

import {
  type CardLocale,
  COMMON_UI_I18N,
  MAINTENANCE_CARD_I18N,
  type MaintenanceCardI18nKey,
  UNIT_SETTINGS_CARD_I18N,
  type UnitSettingsCardI18nKey,
} from "../../generated/card_i18n.ts";
import type {
  ConnectionKind,
  MaintenanceFilterItemPayload,
  MaintenanceOverviewPayload,
  MaintenanceUnitHealthPayload,
  WriteStatusKind,
} from "../../generated/ws_types.ts";
import { tCard } from "../shared.ts";

export const FILTER_SCALE_DAYS = 180;
export const FILTER_WARN_DAYS = 30;

export type OverallHealthKind = "offline" | "attention" | "healthy";
export type FilterUrgencyKind = "due" | "soon" | "ok" | "unknown";
export type UnitHealthKind = "offline" | "stale" | "ok" | "unknown";
export type BadgeTone = "ok" | "warn" | "error" | "info" | "muted";

const _GROUP_KEY_MAP: Readonly<Record<string, MaintenanceCardI18nKey>> = {
  flow: "group_flow",
  flow_control: "group_flow_control",
  status: "group_status",
  temperature: "group_temperature",
  air_quality: "group_air_quality",
  filter: "group_filter",
  hours: "group_hours",
  fan_hours: "group_fan_hours",
  control_settings: "group_control_settings",
  intensive: "group_intensive",
  rf_last_seen: "group_rf_last_seen",
  rf_signal: "group_rf_signal",
  device_fault: "group_device_fault",
  value_error: "group_value_error",
};

const _SETTING_LABEL_MAP: Readonly<Record<string, UnitSettingsCardI18nKey>> = {
  humidity_starting_point: "field_humidity_starting_point",
  humidity_min_level: "field_humidity_min_level",
  humidity_max_level: "field_humidity_max_level",
  co2_starting_point: "field_co2_starting_point",
  co2_min_level: "field_co2_min_level",
  co2_max_level: "field_co2_max_level",
  external_input_level: "field_external_input_level",
  external_input_on_delay: "field_external_input_on_delay",
  external_input_run_on: "field_external_input_run_on",
};

export function overallSystemHealth(data: MaintenanceOverviewPayload): OverallHealthKind {
  const gw = data.gateway;
  if (!gw) return "healthy";
  if (gw.connected === false) return "offline";
  const hasDueFilter = data.filters.some((f) => filterUrgency(f) === "due");
  const hasUnitProblem = data.units.some((u) => {
    const status = unitHealthStatus(u);
    return status === "offline" || status === "stale";
  });
  const hasLowSuccess = gw.request_success_rate !== null && gw.request_success_rate < 95;
  const hasCountMismatch =
    gw.reported_device_count !== null && gw.reported_device_count !== gw.configured_unit_count;
  if (
    hasDueFilter ||
    hasUnitProblem ||
    gw.backoff_seconds !== null ||
    gw.last_job_error !== null ||
    hasLowSuccess ||
    hasCountMismatch
  ) {
    return "attention";
  }
  return "healthy";
}

export function filterUrgency(item: MaintenanceFilterItemPayload): FilterUrgencyKind {
  if (item.filter_change_due === true) return "due";
  if (item.days_until_filter_change !== null) {
    if (item.days_until_filter_change <= 0) return "due";
    if (item.days_until_filter_change <= FILTER_WARN_DAYS) return "soon";
    return "ok";
  }
  return "unknown";
}

export function filterBarPercent(item: MaintenanceFilterItemPayload): number {
  const urgency = filterUrgency(item);
  if (urgency === "due") return 100;
  if (urgency === "unknown" || item.days_until_filter_change === null) return 0;
  const ratio = Math.max(0.04, Math.min(1, item.days_until_filter_change / FILTER_SCALE_DAYS));
  return Math.round(ratio * 100);
}

export function countDueFilters(filters: readonly MaintenanceFilterItemPayload[]): number {
  let due = 0;
  for (const item of filters) {
    if (filterUrgency(item) === "due") due += 1;
  }
  return due;
}

export function countSoonFilters(filters: readonly MaintenanceFilterItemPayload[]): number {
  let soon = 0;
  for (const item of filters) {
    if (filterUrgency(item) === "soon") soon += 1;
  }
  return soon;
}

export function successRateTone(rate: number | null): BadgeTone {
  if (rate === null) return "muted";
  if (rate >= 98) return "ok";
  if (rate >= 90) return "warn";
  return "error";
}

export function unitHealthStatus(unit: MaintenanceUnitHealthPayload): UnitHealthKind {
  if (unit.connectivity === false) return "offline";
  if (!unit.available) {
    return unit.connectivity === null ? "unknown" : "offline";
  }
  if (
    unit.data_health_stale === true ||
    unit.device_fault === true ||
    unit.value_error_status === true ||
    unit.rf_comm_status === true
  ) {
    return "stale";
  }
  return "ok";
}

export function transportLabelKey(kind: ConnectionKind): MaintenanceCardI18nKey {
  if (kind === "rtu_over_tcp") return "transport_rtu_over_tcp";
  if (kind === "modbus_tcp") return "transport_modbus_tcp";
  return "transport_serial";
}

export function readGroupLabel(group: string, lang: CardLocale): string {
  const key = _GROUP_KEY_MAP[group];
  return key ? tCard(MAINTENANCE_CARD_I18N, lang, key) : group;
}

export function formatWriteKeyLabel(writeKey: string, lang: CardLocale): string {
  if (writeKey === "airflow_levels") {
    return tCard(MAINTENANCE_CARD_I18N, lang, "write_airflow_levels");
  }
  if (writeKey === "operation_mode") {
    return tCard(MAINTENANCE_CARD_I18N, lang, "write_operation_mode");
  }
  if (writeKey === "preset_mode") {
    return tCard(MAINTENANCE_CARD_I18N, lang, "write_preset_mode");
  }
  if (writeKey === "intensive") {
    return tCard(MAINTENANCE_CARD_I18N, lang, "write_intensive");
  }
  if (writeKey.startsWith("control_setting:")) {
    const rawKey = writeKey.slice("control_setting:".length);
    const labelKey = _SETTING_LABEL_MAP[rawKey];
    const friendly = labelKey ? tCard(UNIT_SETTINGS_CARD_I18N, lang, labelKey) : rawKey;
    return tCard(MAINTENANCE_CARD_I18N, lang, "write_control_setting", undefined, {
      key: friendly,
    });
  }
  if (writeKey.startsWith("external_input:")) {
    const rawKey = writeKey.slice("external_input:".length);
    const labelKey = _SETTING_LABEL_MAP[rawKey];
    const friendly = labelKey ? tCard(UNIT_SETTINGS_CARD_I18N, lang, labelKey) : rawKey;
    return tCard(MAINTENANCE_CARD_I18N, lang, "write_external_input", undefined, {
      key: friendly,
    });
  }
  return writeKey;
}

export function writeStatusBadge(
  status: WriteStatusKind,
  lang: CardLocale,
): { label: string; tone: BadgeTone } {
  switch (status) {
    case "confirmed":
      return { label: tCard(COMMON_UI_I18N, lang, "confirmed"), tone: "ok" };
    case "pending":
      return { label: tCard(COMMON_UI_I18N, lang, "pending"), tone: "info" };
    case "unverifiable":
      return { label: tCard(COMMON_UI_I18N, lang, "unverifiable"), tone: "muted" };
    case "superseded":
      return {
        label: tCard(MAINTENANCE_CARD_I18N, lang, "write_status_superseded"),
        tone: "muted",
      };
    case "mismatch":
      return { label: tCard(COMMON_UI_I18N, lang, "mismatch"), tone: "warn" };
    case "unconfirmed":
      return { label: tCard(COMMON_UI_I18N, lang, "unconfirmed"), tone: "warn" };
    case "failed":
      return { label: tCard(COMMON_UI_I18N, lang, "failed"), tone: "error" };
  }
}

export function formatRelativeAge(iso: string | null, nowMs: number, lang: CardLocale): string {
  if (!iso) return "—";
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return "—";
  const diffSec = Math.max(0, Math.round((nowMs - parsed) / 1000));
  if (diffSec < 5) return tCard(MAINTENANCE_CARD_I18N, lang, "ago_just_now");
  if (diffSec < 60) {
    return tCard(MAINTENANCE_CARD_I18N, lang, "ago_seconds", undefined, { value: diffSec });
  }
  if (diffSec < 3600) {
    return tCard(MAINTENANCE_CARD_I18N, lang, "ago_minutes", undefined, {
      value: Math.floor(diffSec / 60),
    });
  }
  if (diffSec < 86_400) {
    return tCard(MAINTENANCE_CARD_I18N, lang, "ago_hours", undefined, {
      value: Math.floor(diffSec / 3600),
    });
  }
  return tCard(MAINTENANCE_CARD_I18N, lang, "ago_days", undefined, {
    value: Math.floor(diffSec / 86_400),
  });
}

export function formatAgeSeconds(seconds: number | null, lang: CardLocale): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  if (s < 3600) return lang === "de" ? `${Math.floor(s / 60)} Min.` : `${Math.floor(s / 60)} min`;
  if (s < 86_400) {
    return lang === "de" ? `${Math.floor(s / 3600)} Std.` : `${Math.floor(s / 3600)} h`;
  }
  return lang === "de" ? `${Math.floor(s / 86_400)} T.` : `${Math.floor(s / 86_400)} d`;
}

export function formatShortDate(iso: string | null, lang: CardLocale): string {
  if (!iso) return "—";
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return "—";
  try {
    return new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(parsed));
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}

export function formatEstimatedDueDate(
  daysLeft: number | null,
  nowMs: number,
  lang: CardLocale,
): string | null {
  if (daysLeft === null || !Number.isFinite(daysLeft) || daysLeft <= 0) return null;
  const targetMs = nowMs + daysLeft * 86_400_000;
  try {
    return new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-US", {
      month: "short",
      day: "numeric",
    }).format(new Date(targetMs));
  } catch {
    return null;
  }
}
