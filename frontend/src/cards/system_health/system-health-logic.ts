/**
 * Pure formatting and health-classification helpers for `meltem-system-health-card`.
 */

import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  SYSTEM_HEALTH_CARD_I18N,
  type SystemHealthCardI18nKey,
} from "../../generated/i18n/system_health.ts";
import type {
  ConnectionKind,
  SystemHealthPayload,
  SystemHealthReadGroupPayload,
  SystemHealthUnitPayload,
  WriteStatusKind,
} from "../../generated/ws_types.ts";
import { formatDateTime } from "../../shared/format.ts";
import { type CardTone, tCard } from "../shared.ts";

export const SUCCESS_RATE_OK_MIN = 98;
export const SUCCESS_RATE_WARN_MIN = 90;

export const OPTIONAL_DIAGNOSTIC_READ_GROUPS: ReadonlySet<string> = new Set([
  "rf_last_seen",
  "rf_signal",
  "device_fault",
  "value_error",
  "fan_hours",
]);

export type OverallHealthKind = "offline" | "attention" | "waiting" | "healthy";
export type UnitHealthKind = "offline" | "fault" | "stale" | "ok" | "unknown";
export type ReadGroupStateKind = "stale" | "retrying" | "unsupported" | "waiting" | "fresh";
export type BadgeTone = "ok" | "warn" | "error" | "info" | "muted";

export interface ReadGroupClassification {
  state: ReadGroupStateKind;
  tone: BadgeTone;
  isIssue: boolean;
  isWarnRow: boolean;
}

export interface PartitionedReadGroups {
  issueGroups: SystemHealthReadGroupPayload[];
  waitingGroups: SystemHealthReadGroupPayload[];
  healthyGroups: SystemHealthReadGroupPayload[];
}

const _GROUP_KEY_MAP: Readonly<Record<string, SystemHealthCardI18nKey>> = {
  flow_control: "group_flow_control",
  status: "group_status",
  temperature: "group_temperature",
  air_quality: "group_air_quality",
  filter: "group_filter",
  hours: "group_hours",
  fan_hours: "group_fan_hours",
  control_settings: "group_control_settings",
  rf_last_seen: "group_rf_last_seen",
  rf_signal: "group_rf_signal",
  device_fault: "device_fault",
  value_error: "value_error",
};

const _GROUP_COMMON_KEY_MAP: Readonly<Record<string, CommonUiI18nKey>> = {
  flow: "airflow",
  intensive: "intensive",
};

const _CONTROL_SETTING_LABEL_MAP: Readonly<Record<string, SystemHealthCardI18nKey>> = {
  humidity_starting_point: "write_setting_humidity_starting_point",
  humidity_min_level: "write_setting_humidity_min_level",
  humidity_max_level: "write_setting_humidity_max_level",
  co2_starting_point: "write_setting_co2_starting_point",
  co2_min_level: "write_setting_co2_min_level",
  co2_max_level: "write_setting_co2_max_level",
};

const _EXTERNAL_INPUT_LABEL_MAP: Readonly<Record<string, CommonUiI18nKey>> = {
  external_input_level: "field_external_input_level",
  external_input_on_delay: "field_external_input_on_delay",
  external_input_run_on: "field_external_input_run_on",
};

export function unitHasFault(unit: SystemHealthUnitPayload): boolean {
  return (
    unit.error_status === true ||
    unit.device_fault === true ||
    unit.value_error_status === true ||
    unit.rf_comm_status === true
  );
}

export function overallSystemHealth(data: SystemHealthPayload): OverallHealthKind {
  const gw = data.gateway;
  if (!gw) return "waiting";
  if (gw.connected === false) return "offline";
  const hasUnitProblem = data.units.some((u) => {
    const status = unitHealthStatus(u);
    return status === "offline" || status === "fault" || status === "stale";
  });
  const hasLowSuccess =
    gw.request_success_rate !== null && gw.request_success_rate < SUCCESS_RATE_OK_MIN;
  const hasCountMismatch =
    gw.reported_device_count !== null && gw.reported_device_count !== gw.configured_unit_count;
  const hasBackoff = gw.backoff_seconds !== null && gw.backoff_seconds > 0;
  const hasTimeouts = gw.consecutive_timeouts > 0;
  if (
    hasUnitProblem ||
    hasBackoff ||
    hasTimeouts ||
    gw.last_job_error !== null ||
    hasLowSuccess ||
    hasCountMismatch
  ) {
    return "attention";
  }
  const hasWaitingUnit = data.units.some((u) => unitHealthStatus(u) === "unknown");
  if (gw.connected === null || hasWaitingUnit) {
    return "waiting";
  }
  return "healthy";
}

export function systemHealthCardTone(overall: OverallHealthKind): CardTone {
  switch (overall) {
    case "offline":
      return "red";
    case "attention":
      return "amber";
    case "waiting":
      return "blue";
    case "healthy":
      return "green";
  }
}

export function successRateTone(rate: number | null): BadgeTone {
  if (rate === null) return "muted";
  if (rate >= SUCCESS_RATE_OK_MIN) return "ok";
  if (rate >= SUCCESS_RATE_WARN_MIN) return "warn";
  return "error";
}

export function unitHealthStatus(unit: SystemHealthUnitPayload): UnitHealthKind {
  if (unit.connectivity === false) return "offline";
  if (!unit.available) {
    return unit.connectivity === null ? "unknown" : "offline";
  }
  if (unitHasFault(unit)) {
    return "fault";
  }
  if (unit.data_health_stale === true) {
    return "stale";
  }
  return "ok";
}

export function classifyReadGroup(grp: SystemHealthReadGroupPayload): ReadGroupClassification {
  if (grp.stale === true) {
    return { state: "stale", tone: "warn", isIssue: true, isWarnRow: true };
  }
  const hasFailure = grp.consecutive_failures > 0 || grp.last_error !== null;
  if (grp.stale === false) {
    if (hasFailure) {
      return { state: "retrying", tone: "warn", isIssue: true, isWarnRow: true };
    }
    return { state: "fresh", tone: "ok", isIssue: false, isWarnRow: false };
  }
  if (hasFailure) {
    if (
      OPTIONAL_DIAGNOSTIC_READ_GROUPS.has(grp.group) &&
      grp.last_successful_read === null &&
      grp.last_attempt !== null
    ) {
      return { state: "unsupported", tone: "muted", isIssue: false, isWarnRow: false };
    }
    return { state: "retrying", tone: "warn", isIssue: true, isWarnRow: true };
  }
  return { state: "waiting", tone: "muted", isIssue: false, isWarnRow: false };
}

export function partitionReadGroups(
  groups: readonly SystemHealthReadGroupPayload[],
): PartitionedReadGroups {
  const issueGroups: SystemHealthReadGroupPayload[] = [];
  const waitingGroups: SystemHealthReadGroupPayload[] = [];
  const healthyGroups: SystemHealthReadGroupPayload[] = [];
  for (const grp of groups) {
    const cls = classifyReadGroup(grp);
    if (cls.isIssue) {
      issueGroups.push(grp);
    } else if (cls.state === "fresh") {
      healthyGroups.push(grp);
    } else {
      waitingGroups.push(grp);
    }
  }
  return { issueGroups, waitingGroups, healthyGroups };
}

export function transportLabelKey(kind: ConnectionKind): SystemHealthCardI18nKey {
  if (kind === "rtu_over_tcp") return "transport_rtu_over_tcp";
  if (kind === "modbus_tcp") return "transport_modbus_tcp";
  return "transport_serial";
}

export function readGroupLabel(group: string, lang: string): string {
  const commonKey = _GROUP_COMMON_KEY_MAP[group];
  if (commonKey) return tCard(COMMON_UI_I18N, lang, commonKey);
  const key = _GROUP_KEY_MAP[group];
  return key ? tCard(SYSTEM_HEALTH_CARD_I18N, lang, key) : group;
}

export function formatWriteKeyLabel(writeKey: string, lang: string): string {
  if (writeKey === "airflow_levels") {
    return tCard(COMMON_UI_I18N, lang, "airflow");
  }
  if (writeKey === "operation_mode") {
    return tCard(COMMON_UI_I18N, lang, "sensor_control");
  }
  if (writeKey === "preset_mode") {
    return tCard(COMMON_UI_I18N, lang, "quick_mode");
  }
  if (writeKey === "intensive") {
    return tCard(COMMON_UI_I18N, lang, "intensive");
  }
  if (writeKey.startsWith("control_setting:")) {
    const rawKey = writeKey.slice("control_setting:".length);
    const labelKey = _CONTROL_SETTING_LABEL_MAP[rawKey];
    const friendly = labelKey ? tCard(SYSTEM_HEALTH_CARD_I18N, lang, labelKey) : rawKey;
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "write_control_setting", {
      key: friendly,
    });
  }
  if (writeKey.startsWith("external_input:")) {
    const rawKey = writeKey.slice("external_input:".length);
    const labelKey = _EXTERNAL_INPUT_LABEL_MAP[rawKey];
    const friendly = labelKey ? tCard(COMMON_UI_I18N, lang, labelKey) : rawKey;
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "write_external_input", {
      key: friendly,
    });
  }
  return writeKey;
}

export function writeStatusBadge(
  status: WriteStatusKind,
  lang: string,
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
        label: tCard(SYSTEM_HEALTH_CARD_I18N, lang, "write_status_superseded"),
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

export function formatRelativeAge(iso: string | null, nowMs: number, lang: string): string {
  if (!iso) return "—";
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return "—";
  const diffSec = Math.max(0, Math.round((nowMs - parsed) / 1000));
  if (diffSec < 5) return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "ago_just_now");
  if (diffSec < 60) {
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "ago_seconds", { value: diffSec });
  }
  if (diffSec < 3600) {
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "ago_minutes", {
      value: Math.floor(diffSec / 60),
    });
  }
  if (diffSec < 86_400) {
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "ago_hours", {
      value: Math.floor(diffSec / 3600),
    });
  }
  return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "ago_days", {
    value: Math.floor(diffSec / 86_400),
  });
}

export function formatAgeSeconds(seconds: number | null, lang: string): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const s = Math.round(seconds);
  if (s < 60) {
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "age_seconds", { value: s });
  }
  if (s < 3600) {
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "age_minutes", {
      value: Math.floor(s / 60),
    });
  }
  if (s < 86_400) {
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "age_hours", {
      value: Math.floor(s / 3600),
    });
  }
  return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "age_days", {
    value: Math.floor(s / 86_400),
  });
}

export function formatShortDate(iso: string | null, lang: string): string {
  if (!iso) return "—";
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return "—";
  return formatDateTime(parsed, { dateStyle: "medium", timeStyle: "short" }, lang);
}
