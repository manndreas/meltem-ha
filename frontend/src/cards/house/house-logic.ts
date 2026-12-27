/**
 * Pure domain/presentation helpers for `custom:meltem-house-control-card`.
 */

import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { HouseCardI18nKey } from "../../generated/i18n/house.ts";
import type {
  AlertItemPayload,
  HouseOverviewPayload,
  HouseUnitSummaryPayload,
} from "../../generated/ws_types.ts";
import { isGermanLang, resolveIntlLocale } from "../../shared/format.ts";
import {
  type CardTone,
  type ChipTone,
  DEFAULT_BALANCED_RETURN_AIRFLOW,
  isSensorCapableUnit,
  isSensorControlledOperationMode,
  isTerminalWriteIssue,
  planSensorReturn,
  type SensorModeTarget,
} from "../shared.ts";

export interface HouseCardConfig {
  readonly type?: string;
  readonly show_header?: boolean;
  readonly cross_ventilation_path?: string;
  readonly room_navigation_enabled?: boolean;
  readonly compact_alerts?: boolean;
  readonly language?: string;
}

export type HouseQuickPresetId = "low" | "medium" | "high";
export type HousePresetId = HouseQuickPresetId | "off";
export type HouseToggleState = "all" | "partial" | "none";

export interface HouseQuickPresetSpec {
  readonly id: HouseQuickPresetId;
  readonly option: HouseQuickPresetId;
  readonly icon: string;
}

export interface HouseEntityTarget {
  readonly entityId: string;
  readonly unitName: string;
}

export interface HouseAirflowTarget {
  readonly target: { readonly device_id: string | readonly string[] };
  readonly targetCount: number;
}

export interface HouseIntensiveState {
  readonly state: HouseToggleState;
  readonly activeCount: number;
  readonly onlineCapableCount: number;
  readonly allOnlineActive: boolean;
}

export interface HouseSensorState {
  readonly state: HouseToggleState;
  readonly activeCount: number;
  readonly onlineCapableCount: number;
  readonly configuredCapableCount: number;
  readonly allOnlineActive: boolean;
  readonly allUnitsCapable: boolean;
}

export interface HouseStatusPill {
  readonly label: string;
  readonly tone: ChipTone;
  readonly icon: string;
}

export interface HouseWriteStatusInfo {
  readonly kind: "pending" | "issue";
  readonly tone: ChipTone;
  readonly icon: string;
  readonly label: string;
  readonly tooltip: string;
}

export const HOUSE_QUICK_PRESETS: readonly [
  HouseQuickPresetSpec,
  HouseQuickPresetSpec,
  HouseQuickPresetSpec,
] = [
  { id: "low", option: "low", icon: "mdi:fan-speed-1" },
  { id: "medium", option: "medium", icon: "mdi:fan-speed-2" },
  { id: "high", option: "high", icon: "mdi:fan-speed-3" },
] as const;

export interface BalanceGaugeGeometry {
  readonly known: boolean;
  readonly direction: "negative" | "balanced" | "positive";
  readonly fillStartPct: number;
  readonly fillWidthPct: number;
  readonly deltaValue: string;
  readonly directionLabel: string;
}

export interface HouseAirflowCapacity {
  readonly maxTotalAirflow: number;
  readonly supplyPct: number | null;
  readonly extractPct: number | null;
  readonly supplyFillPct: number;
  readonly extractFillPct: number;
}

export interface HouseFilterSoonInfo {
  readonly count: number;
  readonly minDays: number;
  readonly label: string;
  readonly tooltip: string;
  readonly navigationPath: string;
}

const _DEFAULT_HOUSE_AIRFLOW_CAP = 100;
const _HOUSE_FILTER_SOON_DAYS = 30;
const _MAINTENANCE_VIEW_PATH = "maintenance";
const _MIN_BALANCE_GAUGE_SCALE = 40;
const _MIN_BALANCE_FILL_PCT = 6;
const _MAX_BALANCE_FILL_PCT = 50;
const _MIN_CAPACITY_FILL_PCT = 3;

const _ALERT_SEVERITY_RANK: Readonly<Record<AlertItemPayload["severity"], number>> = {
  error: 0,
  warning: 1,
  info: 2,
};

export type HouseLabels = Readonly<Record<HouseCardI18nKey, string>>;
export type CommonLabels = Readonly<Record<CommonUiI18nKey, string>>;

function _isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function _cleanId(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function _sanitizeCount(value: number): number {
  return _isFiniteNumber(value) ? Math.max(0, Math.round(value)) : 0;
}

function _positiveRoundedInt(value: number): number | null {
  if (!_isFiniteNumber(value)) return null;
  const rounded = Math.round(value);
  return rounded > 0 ? rounded : null;
}

function _isIntensiveCapableUnit(
  unit: Pick<HouseUnitSummaryPayload, "intensive_entity_id">,
): boolean {
  return _cleanId(unit.intensive_entity_id) !== null;
}

function _isHouseQuickPresetId(value: string | null | undefined): value is HouseQuickPresetId {
  return value === "low" || value === "medium" || value === "high";
}

function _isUnitZeroOrOff(unit: Readonly<HouseUnitSummaryPayload>): boolean {
  return (
    unit.operation_mode === "off" || (unit.supply_air_flow === 0 && unit.extract_air_flow === 0)
  );
}

function _isUnitOneSided(unit: Readonly<HouseUnitSummaryPayload>): boolean {
  return (
    (_isFiniteNumber(unit.supply_air_flow) &&
      unit.supply_air_flow > 0 &&
      unit.extract_air_flow === 0) ||
    (_isFiniteNumber(unit.extract_air_flow) &&
      unit.extract_air_flow > 0 &&
      unit.supply_air_flow === 0)
  );
}

function _hasCompleteFlowTotals(
  data: Readonly<HouseOverviewPayload>,
): data is Readonly<HouseOverviewPayload> & {
  readonly total_supply_air_flow: number;
  readonly total_extract_air_flow: number;
} {
  return (
    data.totals_complete &&
    _isFiniteNumber(data.total_supply_air_flow) &&
    _isFiniteNumber(data.total_extract_air_flow)
  );
}

/** Return the sanitized whole-house maximum airflow cap (`>= 1`, fallback `100`). */
export function resolveHouseAirflowCap(data: Readonly<HouseOverviewPayload>): number {
  return _positiveRoundedInt(data.max_common_airflow) ?? _DEFAULT_HOUSE_AIRFLOW_CAP;
}

/** Return the localized preset button title for a whole-house preset or All Off. */
export function housePresetLabel(
  id: HousePresetId,
  labels: HouseLabels,
  common: CommonLabels,
): string {
  switch (id) {
    case "off":
      return labels.preset_all_off;
    case "low":
      return common.preset_low;
    case "medium":
      return common.preset_medium;
    case "high":
      return common.preset_high;
  }
}

/** Return true when at least one configured unit exposes an `intensive` switch entity. */
export function hasIntensiveCapableUnits(data: Readonly<HouseOverviewPayload>): boolean {
  return data.units.some(_isIntensiveCapableUnit);
}

/** Return true when at least one configured unit supports automatic sensor control. */
export function hasSensorCapableUnits(data: Readonly<HouseOverviewPayload>): boolean {
  return data.units.some((u) => isSensorCapableUnit(u));
}

interface CapabilityToggleSummary {
  readonly state: HouseToggleState;
  readonly activeCount: number;
  readonly onlineCapableCount: number;
  readonly configuredCapableCount: number;
  readonly allOnlineActive: boolean;
}

function _computeCapabilityToggleState<T extends { readonly available: boolean }>(
  units: readonly T[],
  isCapable: (unit: T) => boolean,
  isActive: (unit: T) => boolean,
): CapabilityToggleSummary {
  let configuredCapableCount = 0;
  let onlineCapableCount = 0;
  let activeCount = 0;
  for (const unit of units) {
    if (!isCapable(unit)) continue;
    configuredCapableCount += 1;
    if (!unit.available) continue;
    onlineCapableCount += 1;
    if (isActive(unit)) {
      activeCount += 1;
    }
  }
  const allOnlineActive = onlineCapableCount > 0 && activeCount === onlineCapableCount;
  const allConfiguredOnline = onlineCapableCount === configuredCapableCount;
  const state: HouseToggleState =
    activeCount === 0 ? "none" : allOnlineActive && allConfiguredOnline ? "all" : "partial";
  return {
    state,
    activeCount,
    onlineCapableCount,
    configuredCapableCount,
    allOnlineActive,
  };
}

/**
 * Collect online sensor-capable unit `operation_mode` targets, skipping units
 * that are already running any active sensor-driven control mode
 * (`humidity_control`, `co2_control`, `automatic`).
 */
export function collectSensorModeTargets(data: Readonly<HouseOverviewPayload>): SensorModeTarget[] {
  if (data.gateway_connected === false) {
    return [];
  }
  return planSensorReturn(data.units, DEFAULT_BALANCED_RETURN_AIRFLOW).sensorTargets;
}

/** Compute whole-house sensor control state (`all`, `partial`, `none`) across sensor-capable units. */
export function computeHouseSensorState(data: Readonly<HouseOverviewPayload>): HouseSensorState {
  const summary = _computeCapabilityToggleState(
    data.units,
    (u) => isSensorCapableUnit(u),
    (u) => isSensorControlledOperationMode(u.operation_mode),
  );
  const configuredCount = _sanitizeCount(data.configured_unit_count);
  return {
    ...summary,
    allUnitsCapable: configuredCount > 0 && summary.configuredCapableCount === configuredCount,
  };
}

/** Collect available unit `preset_mode` targets (skipping offline units and disconnected gateways). */
export function collectPresetModeTargets(
  data: Readonly<HouseOverviewPayload>,
): HouseEntityTarget[] {
  if (data.gateway_connected === false) {
    return [];
  }
  const targets: HouseEntityTarget[] = [];
  for (const unit of data.units) {
    if (!unit.available) continue;
    const entityId = _cleanId(unit.preset_mode_entity_id);
    if (entityId) {
      targets.push({ entityId, unitName: unit.name });
    }
  }
  return targets;
}

/**
 * Collect available unit `intensive` switch targets.
 * Skips units whose known `intensive_active` state already matches `activate`
 * so bulk toggles do not issue redundant Modbus writes (unknown `null` states
 * remain targeted).
 */
export function collectIntensiveTargets(
  data: Readonly<HouseOverviewPayload>,
  activate: boolean,
): HouseEntityTarget[] {
  if (data.gateway_connected === false) {
    return [];
  }
  const targets: HouseEntityTarget[] = [];
  for (const unit of data.units) {
    if (!unit.available) continue;
    const entityId = _cleanId(unit.intensive_entity_id);
    if (!entityId) continue;
    if (unit.intensive_active === activate) continue;
    targets.push({ entityId, unitName: unit.name });
  }
  return targets;
}

/**
 * Resolve the safest service target for `meltem_ventilation.set_airflow`.
 *
 * - Returns `null` when the gateway is offline or zero units are available.
 * - During a partial outage, targets only the online unit `device_id`s (never
 *   falling back to `gateway_device_id`) so offline units do not abort
 *   sequential writes mid-batch.
 * - When all configured units are online, targets `gateway_device_id` (falling
 *   back to online unit `device_id`s if `gateway_device_id` is absent).
 */
export function resolveHouseAirflowTarget(
  data: Readonly<HouseOverviewPayload>,
): HouseAirflowTarget | null {
  const configuredCount = _sanitizeCount(data.configured_unit_count);
  const availableCount = Math.min(configuredCount, _sanitizeCount(data.available_unit_count));
  if (data.gateway_connected === false || availableCount <= 0) {
    return null;
  }

  const onlineDeviceIds: string[] = [];
  let hasOfflineUnit = false;
  for (const unit of data.units) {
    if (!unit.available) {
      hasOfflineUnit = true;
      continue;
    }
    const deviceId = _cleanId(unit.device_id);
    if (deviceId) {
      onlineDeviceIds.push(deviceId);
    }
  }

  if (hasOfflineUnit || availableCount < configuredCount) {
    if (onlineDeviceIds.length === 0) {
      return null;
    }
    return {
      target: { device_id: onlineDeviceIds },
      targetCount: onlineDeviceIds.length,
    };
  }

  const gatewayDeviceId = _cleanId(data.gateway_device_id);
  if (gatewayDeviceId) {
    return {
      target: { device_id: gatewayDeviceId },
      targetCount: availableCount,
    };
  }
  if (onlineDeviceIds.length > 0) {
    return {
      target: { device_id: onlineDeviceIds },
      targetCount: onlineDeviceIds.length,
    };
  }
  return null;
}

/** Return true when at least one available unit currently has intensive active. */
export function hasAnyHouseIntensive(data: Readonly<HouseOverviewPayload>): boolean {
  return data.units.some((u) => u.available && u.intensive_active === true);
}

/** Compute whole-house intensive state (`all`, `partial`, `none`) and online counts. */
export function computeHouseIntensiveState(
  data: Readonly<HouseOverviewPayload>,
): HouseIntensiveState {
  const { state, activeCount, onlineCapableCount, allOnlineActive } = _computeCapabilityToggleState(
    data.units,
    _isIntensiveCapableUnit,
    (u) => u.intensive_active === true,
  );
  return { state, activeCount, onlineCapableCount, allOnlineActive };
}

/**
 * Determine if all configured units are online and share a single Meltem quick
 * preset (`low` / `medium` / `high`) or are all turned off (`off`).
 */
export function computeActiveHousePreset(
  data: Readonly<HouseOverviewPayload>,
): HousePresetId | null {
  const configuredCount = _sanitizeCount(data.configured_unit_count);
  if (data.gateway_connected === false || configuredCount <= 0) {
    return null;
  }
  if (data.units.length === 0) {
    if (
      !data.active_cross_ventilation.active &&
      _hasCompleteFlowTotals(data) &&
      _sanitizeCount(data.available_unit_count) === configuredCount &&
      data.total_supply_air_flow === 0 &&
      data.total_extract_air_flow === 0
    ) {
      return "off";
    }
    return null;
  }

  // Require all configured units to be online before declaring a unanimous house preset.
  const availableUnits = data.units.filter((u) => u.available);
  if (availableUnits.length < configuredCount || availableUnits.length < data.units.length) {
    return null;
  }

  const allOff = availableUnits.every(
    (u) =>
      u.intensive_active !== true &&
      !isSensorControlledOperationMode(u.operation_mode) &&
      _isUnitZeroOrOff(u),
  );
  if (allOff) {
    return "off";
  }

  const firstPreset = availableUnits[0].preset_mode;
  if (
    _isHouseQuickPresetId(firstPreset) &&
    availableUnits.every(
      (u) =>
        u.preset_mode === firstPreset &&
        u.intensive_active !== true &&
        u.operation_mode !== "unbalanced" &&
        !isSensorControlledOperationMode(u.operation_mode) &&
        !_isUnitZeroOrOff(u) &&
        !_isUnitOneSided(u),
    )
  ) {
    return firstPreset;
  }
  return null;
}

/** Compute the outer `<ha-card>` semantic status stripe tone. */
export function computeHouseCardTone(data: Readonly<HouseOverviewPayload>): CardTone {
  const configuredCount = _sanitizeCount(data.configured_unit_count);
  const availableCount = Math.min(configuredCount, _sanitizeCount(data.available_unit_count));
  if (
    data.gateway_connected === false ||
    (configuredCount > 0 && availableCount === 0) ||
    data.alerts.some((a) => a.severity === "error")
  ) {
    return "red";
  }
  if (
    data.alerts.some((a) => a.severity === "warning") ||
    availableCount < configuredCount ||
    _sanitizeCount(data.write_issue_unit_count) > 0 ||
    !_hasCompleteFlowTotals(data) ||
    hasAnyHouseIntensive(data)
  ) {
    return "amber";
  }
  if (data.active_cross_ventilation.active) {
    return "blue";
  }
  if (
    data.total_supply_air_flow === 0 &&
    data.total_extract_air_flow === 0 &&
    !data.units.some((u) => u.available && isSensorControlledOperationMode(u.operation_mode))
  ) {
    return "grey";
  }
  return "green";
}

/** Compute the gateway/unit availability badge in the header. */
export function computeHouseStatusPill(
  data: Readonly<HouseOverviewPayload>,
  labels: HouseLabels,
  common: CommonLabels,
): HouseStatusPill {
  if (data.gateway_connected === false) {
    return { label: common.gateway_offline, tone: "error", icon: "mdi:lan-disconnect" };
  }
  const total = _sanitizeCount(data.configured_unit_count);
  const available = Math.min(total, _sanitizeCount(data.available_unit_count));
  const label = labels.units_online
    .replaceAll("{available}", String(available))
    .replaceAll("{total}", String(total));
  if (total > 0 && available === 0) {
    return { label, tone: "error", icon: "mdi:alert-circle-outline" };
  }
  if (available < total) {
    return { label, tone: "warn", icon: "mdi:alert-outline" };
  }
  return { label, tone: "ok", icon: "mdi:check-circle-outline" };
}

/** Compute aggregate write-confirmation badge from backend pending/issue counts. */
export function computeHouseWriteStatus(
  data: Readonly<HouseOverviewPayload>,
  labels: HouseLabels,
): HouseWriteStatusInfo | null {
  const issueCount = _sanitizeCount(data.write_issue_unit_count);
  if (issueCount > 0) {
    let hasFailed = false;
    const issueDetails: string[] = [];
    for (const unit of data.units) {
      if (!isTerminalWriteIssue(unit.write_status)) continue;
      if (unit.write_status === "failed") {
        hasFailed = true;
      }
      const detail = _cleanId(unit.write_status_detail);
      issueDetails.push(detail ? `${unit.name}: ${detail}` : unit.name);
    }
    return {
      kind: "issue",
      tone: hasFailed ? "error" : "warn",
      icon: hasFailed ? "mdi:alert-circle-outline" : "mdi:alert-outline",
      label: (issueCount === 1
        ? labels.write_issue_units_one
        : labels.write_issue_units
      ).replaceAll("{count}", String(issueCount)),
      tooltip: issueDetails.length > 0 ? issueDetails.join(" · ") : labels.write_issue_tooltip,
    };
  }
  const pendingCount = _sanitizeCount(data.pending_unit_count);
  if (pendingCount > 0) {
    return {
      kind: "pending",
      tone: "info",
      icon: "mdi:progress-clock",
      label: (pendingCount === 1
        ? labels.write_pending_units_one
        : labels.write_pending_units
      ).replaceAll("{count}", String(pendingCount)),
      tooltip: labels.write_pending_tooltip,
    };
  }
  return null;
}

/** Sort alerts by severity (errors first, then warnings, then info) without mutating input. */
export function sortHouseAlerts(alerts: readonly AlertItemPayload[]): AlertItemPayload[] {
  return [...alerts].sort(
    (a, b) => (_ALERT_SEVERITY_RANK[a.severity] ?? 3) - (_ALERT_SEVERITY_RANK[b.severity] ?? 3),
  );
}

/** Compute total house airflow capacity and supply/extract utilization percentages from configured units. */
export function computeHouseAirflowCapacity(
  data: Readonly<HouseOverviewPayload>,
): HouseAirflowCapacity {
  let maxTotalAirflow = 0;
  for (const unit of data.units) {
    const cap = _positiveRoundedInt(unit.max_airflow);
    if (cap !== null) {
      maxTotalAirflow += cap;
    }
  }
  if (!data.totals_complete || maxTotalAirflow <= 0) {
    return {
      maxTotalAirflow,
      supplyPct: null,
      extractPct: null,
      supplyFillPct: 0,
      extractFillPct: 0,
    };
  }
  const calc = (flow: number | null): { readonly pct: number | null; readonly fillPct: number } => {
    if (!_isFiniteNumber(flow)) {
      return { pct: null, fillPct: 0 };
    }
    const clampedFlow = Math.max(0, flow);
    const pct = Math.min(100, Math.round((clampedFlow / maxTotalAirflow) * 100));
    const fillPct = clampedFlow <= 0 ? 0 : Math.min(100, Math.max(_MIN_CAPACITY_FILL_PCT, pct));
    return { pct, fillPct };
  };
  const supply = calc(data.total_supply_air_flow);
  const extract = calc(data.total_extract_air_flow);
  return {
    maxTotalAirflow,
    supplyPct: supply.pct,
    extractPct: extract.pct,
    supplyFillPct: supply.fillPct,
    extractFillPct: extract.fillPct,
  };
}

/**
 * Summarize units whose filter change is due soon (`<= 30 d`) without yet being
 * overdue (`filter_change_due === true`, which already produces a full alert row).
 */
export function computeHouseFilterSoon(
  data: Readonly<HouseOverviewPayload>,
  labels: HouseLabels,
  common: CommonLabels,
  lang: string,
): HouseFilterSoonInfo | null {
  const soonUnits = data.units.filter(
    (u): u is HouseUnitSummaryPayload & { readonly days_until_filter_change: number } =>
      u.filter_change_due !== true &&
      _isFiniteNumber(u.days_until_filter_change) &&
      u.days_until_filter_change <= _HOUSE_FILTER_SOON_DAYS,
  );
  if (soonUnits.length === 0) {
    return null;
  }
  const locale = resolveIntlLocale(lang);
  soonUnits.sort(
    (a, b) =>
      a.days_until_filter_change - b.days_until_filter_change ||
      a.name.localeCompare(b.name, locale),
  );
  const minDays = Math.max(0, Math.round(soonUnits[0].days_until_filter_change));
  const label =
    soonUnits.length === 1
      ? common.filter_days.replaceAll("{days}", String(minDays))
      : labels.filter_soon_multi.replaceAll("{count}", String(soonUnits.length));
  const de = isGermanLang(lang);
  const details = soonUnits
    .map((u) => {
      const days = Math.max(0, Math.round(u.days_until_filter_change));
      return de ? `${u.name} (${days}\u00a0T.)` : `${u.name} (${days}\u00a0d)`;
    })
    .join(", ");
  const tooltip = labels.filter_soon_tooltip.replaceAll("{details}", details);
  const navigationPath =
    soonUnits.length === 1
      ? (_cleanId(soonUnits[0].navigation_path) ?? _MAINTENANCE_VIEW_PATH)
      : _MAINTENANCE_VIEW_PATH;
  return {
    count: soonUnits.length,
    minDays,
    label,
    tooltip,
    navigationPath,
  };
}

/** Compute centered bidirectional gauge geometry for house airflow balance. */
export function computeBalanceGauge(
  data: Readonly<HouseOverviewPayload>,
  labels: HouseLabels,
  common: CommonLabels,
): BalanceGaugeGeometry {
  if (!data.totals_complete || !_isFiniteNumber(data.total_airflow_balance)) {
    return {
      known: false,
      direction: "balanced",
      fillStartPct: 50,
      fillWidthPct: 0,
      deltaValue: labels.totals_incomplete,
      directionLabel: labels.totals_incomplete,
    };
  }
  const delta = Math.round(data.total_airflow_balance);
  if (delta === 0) {
    return {
      known: true,
      direction: "balanced",
      fillStartPct: 50,
      fillWidthPct: 0,
      deltaValue: "0",
      directionLabel: common.balanced,
    };
  }
  const safeSupply = _isFiniteNumber(data.total_supply_air_flow)
    ? Math.max(0, data.total_supply_air_flow)
    : 0;
  const safeExtract = _isFiniteNumber(data.total_extract_air_flow)
    ? Math.max(0, data.total_extract_air_flow)
    : 0;
  const scale = Math.max(
    _MIN_BALANCE_GAUGE_SCALE,
    Math.abs(delta),
    Math.round((safeSupply + safeExtract) / 2),
  );
  const ratio = Math.min(1, Math.abs(delta) / scale);
  const widthPct = Math.min(
    _MAX_BALANCE_FILL_PCT,
    Math.max(_MIN_BALANCE_FILL_PCT, Math.round(ratio * _MAX_BALANCE_FILL_PCT)),
  );

  if (delta > 0) {
    return {
      known: true,
      direction: "positive",
      fillStartPct: 50,
      fillWidthPct: widthPct,
      deltaValue: `+${delta}`,
      directionLabel: labels.balance_positive,
    };
  }
  return {
    known: true,
    direction: "negative",
    fillStartPct: 50 - widthPct,
    fillWidthPct: widthPct,
    deltaValue: `−${Math.abs(delta)}`,
    directionLabel: labels.balance_negative,
  };
}

/** Estimate an initial non-zero value (`1..cap`) for the expandable whole-house custom airflow slider. */
export function defaultHouseCustomAirflow(data: Readonly<HouseOverviewPayload>): number {
  const cap = resolveHouseAirflowCap(data);
  const configuredCount = _sanitizeCount(data.configured_unit_count);
  if (_hasCompleteFlowTotals(data) && configuredCount > 0) {
    const supply = Math.max(0, data.total_supply_air_flow);
    const extract = Math.max(0, data.total_extract_air_flow);
    const avg = Math.round((supply + extract) / (2 * configuredCount));
    if (avg > 0) {
      return Math.min(cap, avg);
    }
  }
  return Math.min(cap, Math.max(1, DEFAULT_BALANCED_RETURN_AIRFLOW));
}
