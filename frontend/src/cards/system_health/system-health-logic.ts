/**
 * Pure formatting and health-classification helpers for `meltem-system-health-card`.
 */

import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  SYSTEM_HEALTH_CARD_I18N,
  type SystemHealthCardI18nKey,
} from "../../generated/i18n/system_health.ts";
import { UNIT_SETTINGS_CARD_I18N } from "../../generated/i18n/unit_settings.ts";
import type {
  ConnectionKind,
  GatewayClockStateKind,
  GatewayPairingPayload,
  PairingStatusKind,
  SelfTestStepKey,
  SelfTestStepVerdict,
  SelfTestUnitVerdict,
  SystemHealthGatewayPayload,
  SystemHealthPayload,
  SystemHealthReadGroupPayload,
  SystemHealthSelfTestPayload,
  SystemHealthUnitPayload,
  TransportErrorKind,
  UnitSeriesKind,
  WriteStatusKind,
} from "../../generated/ws_types.ts";
import { formatDateTime, formatInteger, isFiniteNumber, ownGet } from "../../shared/format.ts";
import type { IconBadgeTone } from "../chrome.ts";
import {
  computeWriteStatusBadge,
  isTerminalWriteIssue,
  normalizeCardLocale,
  resolveCardLabels,
  tCard,
} from "../shared.ts";

const _SUCCESS_RATE_OK_MIN = 98;
const _SUCCESS_RATE_WARN_MIN = 90;
const _JUST_NOW_THRESHOLD_SECONDS = 5;
const _SECONDS_PER_MINUTE = 60;
const _SECONDS_PER_HOUR = 3600;
const _SECONDS_PER_DAY = 86_400;
const _MAX_DATE_MS = 8_640_000_000_000_000;
const _CONTROL_SETTING_PREFIX = "control_setting:";
const _EXTERNAL_INPUT_PREFIX = "external_input:";
const _DEVICE_SETTING_PREFIX = "device_setting:";
const _SHORT_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  dateStyle: "medium",
  timeStyle: "short",
};
const _URL_CONTROL_CHAR_RE = /\p{Cc}/u;
const _SELFTEST_STEPS_PER_UNIT = 3;

const _SELFTEST_STEP_ORDER: Readonly<Record<SelfTestStepKey, number>> = {
  low: 0,
  medium: 1,
  high: 2,
};

const _SELFTEST_STEP_TARGETS: Readonly<Record<SelfTestStepKey, number>> = {
  low: 20,
  medium: 50,
  high: 80,
};

const _SELFTEST_STEP_LABEL_KEYS: Readonly<Record<SelfTestStepKey, CommonUiI18nKey>> = {
  low: "preset_low",
  medium: "preset_medium",
  high: "preset_high",
};

const _SELFTEST_VERDICT_TONES: Readonly<
  Record<SelfTestUnitVerdict | SelfTestStepVerdict, BadgeTone>
> = {
  pass: "ok",
  warn: "warn",
  fail: "error",
  aborted: "warn",
  skipped: "muted",
};

const _SELFTEST_VERDICT_LABEL_KEYS: Readonly<
  Record<SelfTestUnitVerdict | SelfTestStepVerdict, SystemHealthCardI18nKey>
> = {
  pass: "selftest_verdict_pass",
  warn: "selftest_verdict_warn",
  fail: "selftest_verdict_fail",
  aborted: "selftest_verdict_aborted",
  skipped: "selftest_verdict_skipped",
};

const _SELFTEST_REASON_KEY_MAP: Readonly<Record<string, SystemHealthCardI18nKey>> = {
  unit_unavailable: "selftest_reason_unit_unavailable",
  frost_protection_active: "selftest_reason_frost_protection_active",
  unit_fault_active: "selftest_reason_unit_fault_active",
  intensive_active: "selftest_reason_intensive_active",
  state_unknown: "selftest_reason_state_unknown",
  cancelled: "selftest_reason_cancelled",
  write_failed: "selftest_reason_write_failed",
  read_failed: "selftest_reason_read_failed",
  missing_measurement: "selftest_reason_missing_measurement",
  tolerance_warning: "selftest_reason_tolerance_warning",
  tolerance_exceeded: "selftest_reason_tolerance_exceeded",
};

const _OPTIONAL_DIAGNOSTIC_READ_GROUPS: ReadonlySet<string> = new Set([
  "rf_last_seen",
  "rf_signal",
  "device_fault",
  "value_error",
  "fan_hours",
]);

export type OverallHealthKind = "offline" | "attention" | "initializing" | "waiting" | "healthy";
export type UnitHealthKind = "offline" | "fault" | "stale" | "initializing" | "ok" | "unknown";
export type ReadGroupStateKind = "stale" | "retrying" | "unsupported" | "waiting" | "fresh";
export type BadgeTone = "ok" | "warn" | "error" | "info" | "muted";

export interface ReadGroupClassification {
  readonly state: ReadGroupStateKind;
  readonly tone: BadgeTone;
  readonly isIssue: boolean;
  readonly isWarnRow: boolean;
}

export interface PartitionedReadGroups {
  readonly issueGroups: readonly SystemHealthReadGroupPayload[];
  readonly waitingGroups: readonly SystemHealthReadGroupPayload[];
  readonly healthyGroups: readonly SystemHealthReadGroupPayload[];
}

export interface SystemHealthWriteBadge {
  readonly label: string;
  readonly tone: BadgeTone;
}

interface DurationKeys {
  readonly seconds: SystemHealthCardI18nKey;
  readonly minutes: SystemHealthCardI18nKey;
  readonly hours: SystemHealthCardI18nKey;
  readonly days: SystemHealthCardI18nKey;
}

const _READ_GROUP_CLASSIFICATION: Readonly<Record<ReadGroupStateKind, ReadGroupClassification>> = {
  stale: { state: "stale", tone: "warn", isIssue: true, isWarnRow: true },
  retrying: { state: "retrying", tone: "warn", isIssue: true, isWarnRow: true },
  unsupported: { state: "unsupported", tone: "muted", isIssue: false, isWarnRow: false },
  waiting: { state: "waiting", tone: "muted", isIssue: false, isWarnRow: false },
  fresh: { state: "fresh", tone: "ok", isIssue: false, isWarnRow: false },
};

const _AGO_DURATION_KEYS: DurationKeys = {
  seconds: "ago_seconds",
  minutes: "ago_minutes",
  hours: "ago_hours",
  days: "ago_days",
};

const _AGE_DURATION_KEYS: DurationKeys = {
  seconds: "age_seconds",
  minutes: "age_minutes",
  hours: "age_hours",
  days: "age_days",
};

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

const _WRITE_KEY_COMMON_MAP: Readonly<Record<string, CommonUiI18nKey>> = {
  airflow_levels: "airflow",
  operation_mode: "operation_mode",
  preset_mode: "quick_mode",
  intensive: "intensive",
  time_program: "time_program",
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

function _isPositiveFinite(value: number | null | undefined): boolean {
  return isFiniteNumber(value) && value > 0;
}

function _hasNonEmptyText(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function _ownLookup<T>(map: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(map, key) ? map[key] : undefined;
}

function _isValidTimestampMs(ts: number): boolean {
  return Number.isFinite(ts) && Math.abs(ts) <= _MAX_DATE_MS;
}

function _parseIsoTimestamp(iso: string | null | undefined): number | null {
  if (typeof iso !== "string") return null;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
}

function _formatDurationBuckets(
  totalSeconds: number,
  lang: string | null | undefined,
  keys: DurationKeys,
): string {
  if (totalSeconds < _SECONDS_PER_MINUTE) {
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, keys.seconds, {
      value: formatInteger(totalSeconds, lang),
    });
  }
  if (totalSeconds < _SECONDS_PER_HOUR) {
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, keys.minutes, {
      value: formatInteger(Math.floor(totalSeconds / _SECONDS_PER_MINUTE), lang),
    });
  }
  if (totalSeconds < _SECONDS_PER_DAY) {
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, keys.hours, {
      value: formatInteger(Math.floor(totalSeconds / _SECONDS_PER_HOUR), lang),
    });
  }
  return tCard(SYSTEM_HEALTH_CARD_I18N, lang, keys.days, {
    value: formatInteger(Math.floor(totalSeconds / _SECONDS_PER_DAY), lang),
  });
}

const _GATEWAY_TRANSPORT_ERROR_KINDS: ReadonlySet<TransportErrorKind> = new Set([
  "serial_open",
  "tcp_connect",
  "gateway_timeout",
]);

const _TRANSPORT_ERROR_LABEL_MAP: Readonly<Record<TransportErrorKind, SystemHealthCardI18nKey>> = {
  serial_open: "err_serial_open",
  tcp_connect: "err_tcp_connect",
  gateway_timeout: "err_gateway_timeout",
  unit_timeout: "err_unit_timeout",
  read_quarantined: "err_read_quarantined",
  modbus_error: "err_modbus_error",
};

/** Return true when `kind` represents a gateway-level transport outage rather than a single unit issue. */
export function isGatewayTransportErrorKind(kind: TransportErrorKind | null | undefined): boolean {
  return kind != null && _GATEWAY_TRANSPORT_ERROR_KINDS.has(kind);
}

/** Map a structured transport error kind to its localized System Health i18n key. */
export function transportErrorLabelKey(
  kind: TransportErrorKind | null | undefined,
  scope: "gateway" | "unit",
): SystemHealthCardI18nKey | null {
  if (kind == null) return null;
  if (kind === "unit_timeout" && scope === "unit") {
    return "err_unit_timeout_single";
  }
  return _ownLookup(_TRANSPORT_ERROR_LABEL_MAP, kind) ?? null;
}

/**
 * Suppress redundant per-unit error callouts that merely echo an active
 * gateway outage already explained once in the gateway section.
 */
export function shouldSuppressUnitErrorCallout(
  unit: Readonly<SystemHealthUnitPayload>,
  gw: Readonly<SystemHealthGatewayPayload> | null | undefined,
): boolean {
  const gwOffline = gw?.connected === false;
  if (
    gw?.connected === true &&
    unitHealthStatus(unit, gwOffline) === "ok" &&
    isGatewayTransportErrorKind(unit.last_room_error_kind)
  ) {
    return true;
  }
  if (!gwOffline) return false;
  if (isGatewayTransportErrorKind(unit.last_room_error_kind)) {
    return true;
  }
  const roomErr = _hasNonEmptyText(unit.last_room_error) ? unit.last_room_error.trim() : "";
  if (!roomErr) return false;
  const jobErr = _hasNonEmptyText(gw.last_job_error) ? gw.last_job_error.trim() : "";
  if (jobErr && roomErr === jobErr) {
    return true;
  }
  return (
    unit.last_room_error_kind == null && roomErr.toLowerCase().includes("lost the meltem gateway")
  );
}

/**
 * Suppress raw per-read-group error text when the gateway is disconnected or
 * when the text merely duplicates the unit- or gateway-level error message.
 */
export function shouldShowReadGroupError(
  grp: Readonly<SystemHealthReadGroupPayload>,
  unit: Readonly<SystemHealthUnitPayload>,
  gw: Readonly<SystemHealthGatewayPayload> | null | undefined,
): boolean {
  const grpErr = _hasNonEmptyText(grp.last_error) ? grp.last_error.trim() : "";
  if (!grpErr) return false;
  const gwOffline = gw?.connected === false;
  if (gwOffline) return false;
  const unitStatus = unitHealthStatus(unit, gwOffline);
  if (unitStatus === "offline" || unitStatus === "initializing") return false;
  const roomErr = _hasNonEmptyText(unit.last_room_error) ? unit.last_room_error.trim() : "";
  if (roomErr && grpErr === roomErr) return false;
  const jobErr = _hasNonEmptyText(gw?.last_job_error) ? gw.last_job_error.trim() : "";
  if (jobErr && grpErr === jobErr) return false;
  return true;
}

/** Return true when any active hardware, value, or RF fault flag is raised on the unit. */
export function unitHasFault(unit: Readonly<SystemHealthUnitPayload>): boolean {
  return (
    unit.error_status === true ||
    unit.device_fault === true ||
    unit.value_error_status === true ||
    unit.rf_comm_status === true
  );
}

/** Return true when any recent command on the unit ended in a failed, mismatch, or unconfirmed state. */
export function unitHasWriteIssue(unit: Readonly<SystemHealthUnitPayload>): boolean {
  return unit.recent_writes.some((wr) => isTerminalWriteIssue(wr.status));
}

/** Map a unit's worst terminal recent-write issue to `"error"` / `"warn"`, or `null` when none. */
export function unitWriteIssueTone(
  unit: Readonly<SystemHealthUnitPayload>,
): "error" | "warn" | null {
  let hasWarn = false;
  for (const wr of unit.recent_writes) {
    if (wr.status === "failed") return "error";
    if (wr.status === "mismatch" || wr.status === "unconfirmed") {
      hasWarn = true;
    }
  }
  return hasWarn ? "warn" : null;
}

/**
 * Return true when a unit has an active connectivity, hardware fault, command
 * write issue, or stale-read condition warranting immediate triage attention.
 */
export function unitNeedsAttention(
  unit: Readonly<SystemHealthUnitPayload>,
  gatewayOffline = false,
): boolean {
  const status = unitHealthStatus(unit, gatewayOffline);
  return (
    status === "offline" ||
    status === "fault" ||
    status === "stale" ||
    unitHasFault(unit) ||
    unitHasWriteIssue(unit) ||
    unit.data_health_stale === true
  );
}

/**
 * Map one unit to a sortable urgency tier (lower = higher priority):
 * `0` offline, `1` fault, `2` write issue, `3` stale, `4` waiting/unknown, `5` ok.
 */
export function unitUrgencyRank(
  unit: Readonly<SystemHealthUnitPayload>,
  gatewayOffline = false,
): number {
  const status = unitHealthStatus(unit, gatewayOffline);
  if (status === "offline") return 0;
  if (status === "fault" || unitHasFault(unit)) return 1;
  if (unitHasWriteIssue(unit)) return 2;
  if (status === "stale" || unit.data_health_stale === true) return 3;
  if (status === "unknown" || status === "initializing") return 4;
  return 5;
}

/**
 * Sort units by descending triage urgency (`offline` -> `fault` ->
 * `write_issue` -> `stale` -> `unknown` -> `ok`), preserving original order
 * within each severity tier.
 */
export function sortUnitsByUrgency(
  units: readonly SystemHealthUnitPayload[],
  gatewayOffline = false,
): SystemHealthUnitPayload[] {
  return [...units].sort(
    (a, b) => unitUrgencyRank(a, gatewayOffline) - unitUrgencyRank(b, gatewayOffline),
  );
}

/** Summarize gateway transport telemetry and unit health into the card's top-level status. */
export function overallSystemHealth(data: Readonly<SystemHealthPayload>): OverallHealthKind {
  const gw = data.gateway;
  if (!gw) return "waiting";
  if (gw.connected === false) return "offline";

  let hasWaitingUnit = false;
  let hasInitializingUnit = false;
  for (const unit of data.units) {
    if (unitHasWriteIssue(unit)) {
      return "attention";
    }
    const status = unitHealthStatus(unit, false);
    if (status === "ok") continue;
    if (status === "initializing" && !unitHasFault(unit) && unit.data_health_stale !== true) {
      hasInitializingUnit = true;
      continue;
    }
    if (status === "unknown" && !unitHasFault(unit) && unit.data_health_stale !== true) {
      hasWaitingUnit = true;
      continue;
    }
    return "attention";
  }

  const rateTone = successRateTone(gw.request_success_rate);
  const hasLowSuccess = rateTone === "warn" || rateTone === "error";
  const hasCountMismatch =
    isFiniteNumber(gw.reported_device_count) &&
    isFiniteNumber(gw.configured_unit_count) &&
    gw.reported_device_count !== gw.configured_unit_count;
  const calmStartup = gw.initializing === true && !_isPositiveFinite(gw.backoff_seconds);
  if (
    _isPositiveFinite(gw.backoff_seconds) ||
    (!calmStartup && _isPositiveFinite(gw.consecutive_timeouts)) ||
    _hasNonEmptyText(gw.last_job_error) ||
    gw.last_job_error_kind != null ||
    (!calmStartup && hasLowSuccess) ||
    hasCountMismatch
  ) {
    return "attention";
  }
  if (gw.initializing === true || hasInitializingUnit) {
    return "initializing";
  }
  if (gw.connected === null || hasWaitingUnit) {
    return "waiting";
  }
  return "healthy";
}

/** Map overall system health to the circular header icon badge tone. */
export function systemHealthBadgeTone(overall: OverallHealthKind): IconBadgeTone {
  switch (overall) {
    case "offline":
      return "error";
    case "attention":
      return "warn";
    case "initializing":
    case "waiting":
      return "info";
    case "healthy":
      return "primary";
  }
}

/** Map the 5-minute Modbus request success rate (%) to a semantic badge tone. */
export function successRateTone(rate: number | null | undefined): BadgeTone {
  if (!isFiniteNumber(rate)) return "muted";
  if (rate >= _SUCCESS_RATE_OK_MIN) return "ok";
  if (rate >= _SUCCESS_RATE_WARN_MIN) return "warn";
  return "error";
}

/** Classify one unit's primary communication and fault state. */
export function unitHealthStatus(
  unit: Readonly<SystemHealthUnitPayload>,
  gatewayOffline = false,
): UnitHealthKind {
  if (unit.connectivity === false) return "offline";
  if (!unit.available) {
    if (!gatewayOffline && unit.initializing === true) return "initializing";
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

/** Classify one polled read group's freshness, retry, or optional-unsupported state. */
export function classifyReadGroup(
  grp: Readonly<SystemHealthReadGroupPayload>,
): ReadGroupClassification {
  if (grp.stale === true) {
    return _READ_GROUP_CLASSIFICATION.stale;
  }
  const hasFailure =
    _isPositiveFinite(grp.consecutive_failures) || _hasNonEmptyText(grp.last_error);
  if (grp.stale === false) {
    return hasFailure ? _READ_GROUP_CLASSIFICATION.retrying : _READ_GROUP_CLASSIFICATION.fresh;
  }
  if (!hasFailure) {
    return _READ_GROUP_CLASSIFICATION.waiting;
  }
  if (
    _OPTIONAL_DIAGNOSTIC_READ_GROUPS.has(grp.group) &&
    !_hasNonEmptyText(grp.last_successful_read) &&
    _hasNonEmptyText(grp.last_attempt)
  ) {
    return _READ_GROUP_CLASSIFICATION.unsupported;
  }
  return _READ_GROUP_CLASSIFICATION.retrying;
}

/** Partition a unit's read groups into issue, waiting/unsupported, and fresh buckets while preserving order. */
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

/** Map gateway transport connection kind to its localized label key. */
export function transportLabelKey(kind: ConnectionKind): SystemHealthCardI18nKey {
  switch (kind) {
    case "rtu_over_tcp":
      return "transport_rtu_over_tcp";
    case "modbus_tcp":
      return "transport_modbus_tcp";
    default:
      return "transport_serial";
  }
}

/** Return the localized display label for a read-group identifier, falling back to the raw key. */
export function readGroupLabel(group: string, lang: string | null | undefined): string {
  const commonKey = _ownLookup(_GROUP_COMMON_KEY_MAP, group);
  if (commonKey) return tCard(COMMON_UI_I18N, lang, commonKey);
  const key = _ownLookup(_GROUP_KEY_MAP, group);
  return key ? tCard(SYSTEM_HEALTH_CARD_I18N, lang, key) : group;
}

/** Return the localized display label for a coordinator write-confirmation key. */
export function formatWriteKeyLabel(writeKey: string, lang: string | null | undefined): string {
  const commonKey = _ownLookup(_WRITE_KEY_COMMON_MAP, writeKey);
  if (commonKey) {
    return tCard(COMMON_UI_I18N, lang, commonKey);
  }
  if (writeKey.startsWith(_CONTROL_SETTING_PREFIX)) {
    const rawKey = writeKey.slice(_CONTROL_SETTING_PREFIX.length).trim();
    if (!rawKey) return writeKey;
    const labelKey = _ownLookup(_CONTROL_SETTING_LABEL_MAP, rawKey);
    const friendly = labelKey ? tCard(SYSTEM_HEALTH_CARD_I18N, lang, labelKey) : rawKey;
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "write_control_setting", {
      key: friendly,
    });
  }
  if (writeKey.startsWith(_EXTERNAL_INPUT_PREFIX)) {
    const rawKey = writeKey.slice(_EXTERNAL_INPUT_PREFIX.length).trim();
    if (!rawKey) return writeKey;
    const labelKey = _ownLookup(_EXTERNAL_INPUT_LABEL_MAP, rawKey);
    const friendly = labelKey ? tCard(COMMON_UI_I18N, lang, labelKey) : rawKey;
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "write_external_input", {
      key: friendly,
    });
  }
  if (writeKey.startsWith(_DEVICE_SETTING_PREFIX)) {
    const rawKey = writeKey.slice(_DEVICE_SETTING_PREFIX.length).trim();
    if (!rawKey) return writeKey;
    const catalog = UNIT_SETTINGS_CARD_I18N[normalizeCardLocale(lang)];
    const friendly = ownGet(catalog, `field_${rawKey}`) ?? rawKey;
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "write_device_setting", {
      key: friendly,
    });
  }
  return writeKey;
}

/** Map a write-confirmation status to a localized badge label and tone. */
export function writeStatusBadge(
  status: WriteStatusKind,
  lang: string | null | undefined,
): SystemHealthWriteBadge {
  if (status === "superseded") {
    return {
      label: tCard(SYSTEM_HEALTH_CARD_I18N, lang, "write_status_superseded"),
      tone: "muted",
    };
  }
  const badge = computeWriteStatusBadge(status, null, resolveCardLabels(COMMON_UI_I18N, lang), {
    showConfirmed: true,
  });
  if (!badge) {
    return { label: status, tone: "muted" };
  }
  const tone: BadgeTone =
    status === "unverifiable" || badge.tone === "neutral" ? "muted" : badge.tone;
  return { label: badge.label, tone };
}

/** Format an ISO-8601 timestamp as a localized relative age against `nowMs`, clamping future skew to "just now". */
export function formatRelativeAge(
  iso: string | null | undefined,
  nowMs: number,
  lang: string | null | undefined,
): string {
  if (!_isValidTimestampMs(nowMs)) return "—";
  const parsed = _parseIsoTimestamp(iso);
  if (parsed === null) return "—";
  const diffSec = Math.max(0, Math.round((nowMs - parsed) / 1000));
  if (diffSec < _JUST_NOW_THRESHOLD_SECONDS) {
    return tCard(SYSTEM_HEALTH_CARD_I18N, lang, "ago_just_now");
  }
  return _formatDurationBuckets(diffSec, lang, _AGO_DURATION_KEYS);
}

/** Format a non-negative duration in seconds into compact localized units (`s`, `min`, `h`, `d`). */
export function formatAgeSeconds(
  seconds: number | null | undefined,
  lang: string | null | undefined,
): string {
  if (!isFiniteNumber(seconds) || seconds < 0) return "—";
  const totalSeconds = Math.round(seconds) || 0;
  return _formatDurationBuckets(totalSeconds, lang, _AGE_DURATION_KEYS);
}

/** Format an ISO-8601 timestamp as a localized medium date + short time, or `—` when invalid. */
export function formatShortDate(
  iso: string | null | undefined,
  lang: string | null | undefined,
): string {
  const parsed = _parseIsoTimestamp(iso);
  if (parsed === null) return "—";
  return formatDateTime(parsed, _SHORT_DATE_OPTIONS, lang);
}

/** Validate and return an `https://github.com/...` issue URL, or `null` when absent or unsafe. */
export function normalizeSafeGitHubIssueUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string" || _URL_CONTROL_CHAR_RE.test(raw)) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("\\") || !trimmed.startsWith("https://")) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.hostname !== "github.com" ||
    parsed.username !== "" ||
    parsed.password !== ""
  ) {
    return null;
  }
  return trimmed;
}

/** Map the unit self-test payload's status and unit outcomes to a compact header badge tone. */
export function selfTestOverallTone(st: Readonly<SystemHealthSelfTestPayload>): BadgeTone | null {
  if (st.status === "running") return "info";
  if (st.status === "failed") return "error";
  if (st.status === "cancelled") {
    return st.units.some((u) => u.verdict === "fail" || !u.restored) ? "error" : "warn";
  }
  if (st.status === "completed" && st.units.length > 0) {
    if (st.units.some((u) => u.verdict === "fail" || !u.restored)) return "error";
    if (st.units.some((u) => u.verdict === "warn" || u.verdict === "aborted")) return "warn";
    if (st.units.every((u) => u.verdict === "skipped")) return "muted";
    return "ok";
  }
  return null;
}

/** Return the localized summary chip label key for the self-test disclosure header, or `null` when idle. */
export function selfTestSummaryBadgeKey(
  st: Readonly<SystemHealthSelfTestPayload>,
): SystemHealthCardI18nKey | null {
  if (st.status === "running") return "selftest_status_running";
  if (st.status === "failed") return "selftest_status_failed";
  if (st.status === "cancelled") return "selftest_status_cancelled";
  if (st.status === "completed" && st.units.length > 0) {
    if (st.units.some((u) => u.verdict === "fail" || !u.restored)) return "selftest_verdict_fail";
    if (st.units.some((u) => u.verdict === "warn" || u.verdict === "aborted")) {
      return "selftest_verdict_warn";
    }
    if (st.units.every((u) => u.verdict === "skipped")) return "selftest_verdict_skipped";
    return "selftest_verdict_pass";
  }
  return null;
}

/** Map a self-test unit or step verdict to a semantic badge tone. */
export function selfTestVerdictTone(verdict: SelfTestUnitVerdict | SelfTestStepVerdict): BadgeTone {
  return _ownLookup(_SELFTEST_VERDICT_TONES, verdict) ?? "muted";
}

/** Map a self-test unit or step verdict to its localized label key. */
export function selfTestVerdictLabelKey(
  verdict: SelfTestUnitVerdict | SelfTestStepVerdict,
): SystemHealthCardI18nKey {
  return _ownLookup(_SELFTEST_VERDICT_LABEL_KEYS, verdict) ?? "selftest_verdict_skipped";
}

/** Map a self-test step key (`low` / `medium` / `high`) to its shared preset label key. */
export function selfTestStepLabelKey(step: SelfTestStepKey): CommonUiI18nKey {
  return _ownLookup(_SELFTEST_STEP_LABEL_KEYS, step) ?? "preset_low";
}

/** Return the balanced target airflow in m³/h for one self-test step. */
export function selfTestStepTargetAirflow(step: SelfTestStepKey): number {
  return _ownLookup(_SELFTEST_STEP_TARGETS, step) ?? 0;
}

/** Compute deterministic step progress and 1-based current unit index for `<progress>`. */
export function selfTestProgress(st: Readonly<SystemHealthSelfTestPayload>): {
  readonly completedSteps: number;
  readonly totalSteps: number;
  readonly currentUnitIndex: number;
} {
  const totalUnits = _isPositiveFinite(st.total_units) ? Math.trunc(st.total_units) : 1;
  const totalSteps = totalUnits * _SELFTEST_STEPS_PER_UNIT;
  const completedUnits = isFiniteNumber(st.completed_units)
    ? Math.max(0, Math.min(totalUnits, Math.trunc(st.completed_units)))
    : 0;
  const stepOffset = st.current_step ? (_ownLookup(_SELFTEST_STEP_ORDER, st.current_step) ?? 0) : 0;
  const completedSteps = Math.min(
    totalSteps,
    completedUnits * _SELFTEST_STEPS_PER_UNIT + stepOffset,
  );
  const currentUnitIndex = Math.min(totalUnits, completedUnits + 1);
  return { completedSteps, totalSteps, currentUnitIndex };
}

/** Map a known self-test skip, abort, or step detail code to its localized label key. */
export function selfTestReasonLabelKey(
  reason: string | null | undefined,
): SystemHealthCardI18nKey | null {
  if (typeof reason !== "string") return null;
  const trimmed = reason.trim();
  if (!trimmed) return null;
  return _ownLookup(_SELFTEST_REASON_KEY_MAP, trimmed) ?? null;
}

/** Format an integer airflow deviation with explicit `+` / typographic `−` sign, or `""` when invalid. */
export function formatSignedDeviation(
  deviation: number | null | undefined,
  lang: string | null | undefined,
): string {
  if (!isFiniteNumber(deviation)) return "";
  const rounded = Math.round(deviation) || 0;
  if (rounded === 0) return formatInteger(0, lang);
  if (rounded > 0) return `+${formatInteger(rounded, lang)}`;
  return `−${formatInteger(Math.abs(rounded), lang)}`;
}

/** Return true when a completed or interrupted self-test contains warnings, failures, aborts, or restore errors. */
export function selfTestHasIssues(
  st: Readonly<SystemHealthSelfTestPayload> | null | undefined,
): boolean {
  if (!st || st.status === "running") return false;
  return st.units.some(
    (unit) =>
      unit.verdict === "warn" ||
      unit.verdict === "fail" ||
      unit.verdict === "aborted" ||
      !unit.restored,
  );
}

// ---------------------------------------------------------------------------
// Offline gateway pairing, QR/R-code parsing, and gateway clock helpers
// ---------------------------------------------------------------------------

export type PairingCodeErrorCode =
  "empty" | "gateway_code_scanned" | "invalid_format" | "invalid_zero_serial";

export type ParsedPairingCodeResult =
  | {
      readonly ok: true;
      readonly serialInt: number;
      readonly serialHex: string;
      readonly appSetupCode: string;
      readonly detectedSeries: UnitSeriesKind | null;
    }
  | {
      readonly ok: false;
      readonly errorCode: PairingCodeErrorCode;
    };

export interface PairingCountdownState {
  readonly remainingSeconds: number | null;
  readonly progressValue: number | null;
  readonly progressMax: number;
}

export interface PairingProfileOption {
  readonly value: string;
  readonly label: string;
}

export interface GatewayClockChipSpec {
  readonly labelKey: SystemHealthCardI18nKey;
  readonly tone: BadgeTone;
  readonly icon: string;
}

const _PAIRING_R_TOKEN_RE = /^R([0-9A-F]{6})$/;
const _PAIRING_BARE_SERIAL_RE = /^R?([0-9A-F]{6})$/;
const _PAIRING_DEFAULT_PASS_SECONDS = 45;

function _stripAsciiControlChars(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code > 0x1f && code !== 0x7f) {
      out += raw[i];
    }
  }
  return out;
}

const _PAIRING_CODE_ERROR_LABEL_KEYS: Readonly<
  Record<PairingCodeErrorCode, SystemHealthCardI18nKey>
> = {
  empty: "pairing_code_err_empty",
  gateway_code_scanned: "pairing_code_err_gateway_code_scanned",
  invalid_format: "pairing_code_err_invalid_format",
  invalid_zero_serial: "pairing_code_err_invalid_zero_serial",
};

const _PAIRING_STATUS_LABEL_KEYS: Readonly<Record<PairingStatusKind, SystemHealthCardI18nKey>> = {
  idle: "pairing_status_idle",
  running: "pairing_status_running",
  verifying: "pairing_status_verifying",
  awaiting_completion: "pairing_status_awaiting_completion",
  cancelled: "pairing_status_cancelled",
  failed: "pairing_status_failed",
};

const _PAIRING_STATUS_TONES: Readonly<Record<PairingStatusKind, BadgeTone>> = {
  idle: "muted",
  running: "info",
  verifying: "info",
  awaiting_completion: "ok",
  cancelled: "warn",
  failed: "error",
};

const _PAIRING_ERROR_LABEL_KEYS: Readonly<Record<string, SystemHealthCardI18nKey>> = {
  power_cycle_retry_s: "pairing_err_power_cycle_retry_s",
  no_answer: "pairing_err_no_answer",
  timeout: "pairing_err_timeout",
  gateway_full: "pairing_err_gateway_full",
  node_list_full: "pairing_err_gateway_full",
  binding_error_102: "pairing_err_gateway_full",
  binding_error_103: "pairing_err_address_in_use",
  binding_error_105: "pairing_err_invalid_serial",
  binding_error_201: "pairing_err_invalid_serial",
  invalid_serial: "pairing_err_invalid_serial",
  slot_occupied: "pairing_err_slot_occupied",
  no_free_slot: "pairing_err_no_free_slot",
  verification_timeout: "pairing_err_verification_timeout",
  unexpected_gateway_product_id: "pairing_err_unexpected_gateway_product_id",
  connection_lost: "pairing_err_connection_lost",
  modbus_error: "pairing_err_modbus_error",
  pairing_failed: "pairing_err_generic",
};

const _GATEWAY_CLOCK_CHIP_SPECS: Readonly<
  Record<Exclude<GatewayClockStateKind, "unknown">, GatewayClockChipSpec>
> = {
  synced: { labelKey: "clock_synced", tone: "ok", icon: "mdi:clock-check-outline" },
  no_ntp: { labelKey: "clock_no_ntp", tone: "warn", icon: "mdi:clock-alert-outline" },
  tz_mismatch: { labelKey: "clock_tz_mismatch", tone: "warn", icon: "mdi:clock-edit-outline" },
  clock_drift: { labelKey: "clock_drift", tone: "warn", icon: "mdi:clock-alert-outline" },
};

const _II_PROFILE_OPTIONS: readonly PairingProfileOption[] = [
  { value: "ii_plain", label: "M-WRG-II" },
  { value: "ii_f", label: "M-WRG-II (-F)" },
  { value: "ii_fc", label: "M-WRG-II (-FC)" },
  { value: "ii_fc_voc", label: "M-WRG-II (O/VOC-AUL)" },
];

const _S_PROFILE_OPTIONS: readonly PairingProfileOption[] = [
  { value: "s_plain", label: "M-WRG-S" },
  { value: "s_f", label: "M-WRG-S (-F)" },
  { value: "s_fc", label: "M-WRG-S (-FC)" },
];

/**
 * Strip ASCII control characters (`[\x00-\x1f\x7f]`) and surrounding whitespace
 * from a scanned or pasted pairing code without altering case.
 */
export function sanitizePairingCodeInput(raw: string): string {
  return _stripAsciiControlChars(raw).trim();
}

/**
 * Parse a Meltem ventilation unit DataMatrix string or 6-digit hex R-code.
 * Maintains strict 1:1 parity with Python `parse_pairing_code`, never echoing raw input.
 */
export function parsePairingCode(raw: string): ParsedPairingCodeResult {
  const cleaned = sanitizePairingCodeInput(raw).toUpperCase();
  if (!cleaned) {
    return { ok: false, errorCode: "empty" };
  }
  if (cleaned.includes("BRDG-") || cleaned.includes("?P")) {
    return { ok: false, errorCode: "gateway_code_scanned" };
  }

  let detectedSeries: UnitSeriesKind | null = null;
  if (cleaned.includes("VMD-22RPS44")) {
    detectedSeries = "m_wrg_ii";
  } else if (cleaned.includes("VMD-22RES22")) {
    detectedSeries = "m_wrg_s";
  }

  let serialHex: string | null = null;
  if (cleaned.includes("?")) {
    for (const token of cleaned.split("?")) {
      const match = _PAIRING_R_TOKEN_RE.exec(token.trim());
      if (match) {
        serialHex = match[1];
        break;
      }
    }
  } else {
    const match = _PAIRING_BARE_SERIAL_RE.exec(cleaned);
    if (match) {
      serialHex = match[1];
    }
  }

  if (serialHex === null) {
    return { ok: false, errorCode: "invalid_format" };
  }

  const serialInt = Number.parseInt(serialHex, 16);
  if (serialInt === 0) {
    return { ok: false, errorCode: "invalid_zero_serial" };
  }

  return {
    ok: true,
    serialInt,
    serialHex,
    appSetupCode: `R${serialHex}`,
    detectedSeries,
  };
}

/** Map a structured pairing code error to its localized System Health i18n key. */
export function pairingCodeErrorLabelKey(code: PairingCodeErrorCode): SystemHealthCardI18nKey {
  return _PAIRING_CODE_ERROR_LABEL_KEYS[code];
}

/** Map a backend pairing failure error code to localized user-facing text. */
export function pairingErrorMessage(
  errorCode: string | null | undefined,
  lang: string | null | undefined,
): string {
  const code = typeof errorCode === "string" ? errorCode.trim() : "";
  const mappedKey = code ? _ownLookup(_PAIRING_ERROR_LABEL_KEYS, code) : undefined;
  return tCard(SYSTEM_HEALTH_CARD_I18N, lang, mappedKey ?? "pairing_err_generic");
}

/** Map a pairing lifecycle status to its localized System Health i18n key. */
export function pairingStatusLabelKey(status: PairingStatusKind): SystemHealthCardI18nKey {
  return _ownLookup(_PAIRING_STATUS_LABEL_KEYS, status) ?? "pairing_status_idle";
}

/** Map a pairing lifecycle status to its semantic badge tone. */
export function pairingStatusTone(status: PairingStatusKind): BadgeTone {
  return _ownLookup(_PAIRING_STATUS_TONES, status) ?? "muted";
}

/** Return true while the gateway is actively executing RF binding or post-bind verification. */
export function isPairingActive(
  pairing: Readonly<GatewayPairingPayload> | null | undefined,
): boolean {
  return pairing?.status === "running" || pairing?.status === "verifying";
}

/** Return true when a pairing session can be resumed in the wizard dialog. */
export function isPairingResumable(
  pairing: Readonly<GatewayPairingPayload> | null | undefined,
): boolean {
  return isPairingActive(pairing) || pairing?.status === "awaiting_completion";
}

/** Return a stable key identifying a failed pairing snapshot, or `null` when not failed. */
export function pairingFailureKey(
  pairing: Readonly<GatewayPairingPayload> | null | undefined,
): string | null {
  if (pairing?.status !== "failed") return null;
  return `${pairing.started_at ?? ""}|${pairing.finished_at ?? ""}|${pairing.error_code ?? ""}|${pairing.slave ?? ""}`;
}

/** Compute live remaining seconds and `<progress>` value/max for the active 45 s pass window. */
export function pairingCountdown(
  pairing: Readonly<GatewayPairingPayload>,
  serverNowMs: number,
): PairingCountdownState {
  if (pairing.status !== "running" || !_isValidTimestampMs(serverNowMs)) {
    return { remainingSeconds: null, progressValue: null, progressMax: 100 };
  }
  const expiresMs = _parseIsoTimestamp(pairing.expires_at_utc);
  if (expiresMs === null) {
    return { remainingSeconds: null, progressValue: null, progressMax: 100 };
  }
  const remainingSeconds = Math.max(0, Math.ceil((expiresMs - serverNowMs) / 1000));
  const totalSeconds = Math.max(_PAIRING_DEFAULT_PASS_SECONDS, remainingSeconds);
  const progressValue = Math.max(0, Math.min(totalSeconds, totalSeconds - remainingSeconds));
  return { remainingSeconds, progressValue, progressMax: totalSeconds };
}

/** Return selectable model profile options filtered to `detectedSeries` when known. */
export function pairingProfileOptions(
  detectedSeries: UnitSeriesKind | null | undefined,
): readonly PairingProfileOption[] {
  if (detectedSeries === "m_wrg_ii") return _II_PROFILE_OPTIONS;
  if (detectedSeries === "m_wrg_s") return _S_PROFILE_OPTIONS;
  return [..._II_PROFILE_OPTIONS, ..._S_PROFILE_OPTIONS];
}

/** Map a gateway clock state to its chip icon/tone/label key, or `null` when unknown. */
export function gatewayClockChipSpec(
  status: GatewayClockStateKind | null | undefined,
): GatewayClockChipSpec | null {
  if (!status || status === "unknown") return null;
  return _ownLookup(_GATEWAY_CLOCK_CHIP_SPECS, status) ?? null;
}

/** Format a compact hardware/firmware subtitle (`BRDG-02EM23 · FW 65332 (2023-10-18)`) when available. */
export function formatGatewayHardwareSubtitle(
  gw: Readonly<SystemHealthGatewayPayload>,
  lang: string | null | undefined,
): string | null {
  const model = _hasNonEmptyText(gw.model_id) ? gw.model_id.trim() : null;
  const version = _hasNonEmptyText(gw.sw_version) ? gw.sw_version.trim() : null;
  const buildDate = _hasNonEmptyText(gw.sw_build_date) ? gw.sw_build_date.trim() : null;
  const parts: string[] = [];
  if (model) parts.push(model);
  if (version) {
    parts.push(
      buildDate
        ? tCard(SYSTEM_HEALTH_CARD_I18N, lang, "gateway_hw_fw_dated", {
            version,
            date: buildDate,
          })
        : tCard(SYSTEM_HEALTH_CARD_I18N, lang, "gateway_hw_fw", { version }),
    );
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}
