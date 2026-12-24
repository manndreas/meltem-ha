/**
 * Pure domain/presentation helpers for `custom:meltem-house-control-card`.
 */

import type { CommonUiI18nKey, HouseCardI18nKey } from "../../generated/card_i18n.ts";
import type { AlertItemPayload, HouseOverviewPayload } from "../../generated/ws_types.ts";
import { isGermanLang } from "../../shared/format.ts";
import {
  type CardTone,
  type ChipTone,
  DEFAULT_BALANCED_RETURN_AIRFLOW,
  isSensorCapableUnit,
  type PlainBalancedTarget,
  planSensorReturn,
  type SensorModeTarget,
  type SensorReturnPlan,
} from "../shared.ts";

export interface HouseCardConfig {
  type?: string;
  show_header?: boolean;
  cross_ventilation_path?: string;
  room_navigation_enabled?: boolean;
  language?: string;
}

export type HouseQuickPresetId = "low" | "medium" | "high";

export interface HouseQuickPresetSpec {
  id: HouseQuickPresetId;
  option: "low" | "medium" | "high";
  icon: string;
}

export interface HouseEntityTarget {
  entityId: string;
  unitName: string;
}

export interface HouseAirflowTarget {
  target: { device_id: string | string[] };
  targetCount: number;
}

export interface HouseIntensiveState {
  state: "all" | "partial" | "none";
  activeCount: number;
  onlineCapableCount: number;
  allOnlineActive: boolean;
}

export interface HouseSensorState {
  state: "all" | "partial" | "none";
  activeCount: number;
  onlineCapableCount: number;
  configuredCapableCount: number;
  allOnlineActive: boolean;
  allUnitsCapable: boolean;
}

export interface HouseWriteStatusInfo {
  kind: "pending" | "issue";
  tone: ChipTone;
  icon: string;
  label: string;
  tooltip: string;
}

export const HOUSE_QUICK_PRESETS: readonly HouseQuickPresetSpec[] = [
  { id: "low", option: "low", icon: "mdi:fan-speed-1" },
  { id: "medium", option: "medium", icon: "mdi:fan-speed-2" },
  { id: "high", option: "high", icon: "mdi:fan-speed-3" },
];

export interface BalanceGaugeGeometry {
  known: boolean;
  direction: "negative" | "balanced" | "positive";
  fillStartPct: number;
  fillWidthPct: number;
  deltaValue: string;
  deltaText: string;
  directionLabel: string;
}

export interface HouseAirflowCapacity {
  maxTotalAirflow: number;
  supplyPct: number | null;
  extractPct: number | null;
  supplyFillPct: number;
  extractFillPct: number;
}

export interface HouseFilterSoonInfo {
  count: number;
  minDays: number;
  label: string;
  tooltip: string;
  navigationPath: string;
}

export const HOUSE_FILTER_SOON_DAYS = 30;

export type HouseLabels = Readonly<Record<HouseCardI18nKey, string>>;
export type CommonLabels = Readonly<Record<CommonUiI18nKey, string>>;

export {
  DEFAULT_BALANCED_RETURN_AIRFLOW,
  type PlainBalancedTarget,
  planSensorReturn,
  type SensorModeTarget,
  type SensorReturnPlan,
};

const _SENSOR_CONTROL_MODES = new Set(["humidity_control", "co2_control", "automatic"]);

/** Return true when `operation_mode` is an active sensor-driven control mode. */
export function isSensorControlledOperationMode(mode: string | null | undefined): boolean {
  return typeof mode === "string" && _SENSOR_CONTROL_MODES.has(mode);
}

/** Return the sanitized whole-house maximum airflow cap (`> 0`, fallback `100`). */
export function resolveHouseAirflowCap(data: HouseOverviewPayload): number {
  return Number.isFinite(data.max_common_airflow) && data.max_common_airflow > 0
    ? Math.round(data.max_common_airflow)
    : 100;
}

/** Return the localized preset button title for a whole-house preset or All Off. */
export function housePresetLabel(id: HouseQuickPresetId | "off", labels: HouseLabels): string {
  switch (id) {
    case "off":
      return labels.preset_all_off;
    case "low":
      return labels.preset_low;
    case "medium":
      return labels.preset_medium;
    case "high":
      return labels.preset_high;
  }
}

/** Return true when at least one configured unit exposes an `intensive` switch entity. */
export function hasIntensiveCapableUnits(data: HouseOverviewPayload): boolean {
  return data.units.some((u) => Boolean(u.intensive_entity_id));
}

/** Return true when at least one configured unit supports automatic sensor control. */
export function hasSensorCapableUnits(data: HouseOverviewPayload): boolean {
  return data.units.some((u) => isSensorCapableUnit(u));
}

/**
 * Collect online sensor-capable unit `operation_mode` targets, skipping units
 * that are already running in their default target sensor mode.
 */
export function collectSensorModeTargets(data: HouseOverviewPayload): SensorModeTarget[] {
  const targets: SensorModeTarget[] = [];
  for (const unit of data.units) {
    if (!unit.available || !unit.operation_mode_entity_id || !unit.default_sensor_mode) {
      continue;
    }
    if (unit.operation_mode === unit.default_sensor_mode) continue;
    targets.push({
      entityId: unit.operation_mode_entity_id,
      unitName: unit.name,
      option: unit.default_sensor_mode,
    });
  }
  return targets;
}

/** Compute whole-house sensor control state (`all`, `partial`, `none`) across sensor-capable units. */
export function computeHouseSensorState(data: HouseOverviewPayload): HouseSensorState {
  const configuredCapable = data.units.filter((u) => isSensorCapableUnit(u));
  const onlineCapable = configuredCapable.filter((u) => u.available);
  const activeCount = onlineCapable.filter((u) =>
    isSensorControlledOperationMode(u.operation_mode),
  ).length;
  const allOnlineActive = onlineCapable.length > 0 && activeCount === onlineCapable.length;
  const allUnitsCapable =
    data.configured_unit_count > 0 && configuredCapable.length === data.configured_unit_count;

  if (activeCount === 0) {
    return {
      state: "none",
      activeCount: 0,
      onlineCapableCount: onlineCapable.length,
      configuredCapableCount: configuredCapable.length,
      allOnlineActive: false,
      allUnitsCapable,
    };
  }
  const allConfiguredOnline = onlineCapable.length === configuredCapable.length;
  return {
    state: allOnlineActive && allConfiguredOnline ? "all" : "partial",
    activeCount,
    onlineCapableCount: onlineCapable.length,
    configuredCapableCount: configuredCapable.length,
    allOnlineActive,
    allUnitsCapable,
  };
}

/** Collect available unit `preset_mode` targets (skipping offline units). */
export function collectPresetModeTargets(data: HouseOverviewPayload): HouseEntityTarget[] {
  const targets: HouseEntityTarget[] = [];
  for (const unit of data.units) {
    if (unit.available && unit.preset_mode_entity_id) {
      targets.push({ entityId: unit.preset_mode_entity_id, unitName: unit.name });
    }
  }
  return targets;
}

/**
 * Collect available unit `intensive` switch targets.
 * When `activate` is true, skips units already running Intensive so partial
 * overrides do not needlessly re-write active units.
 */
export function collectIntensiveTargets(
  data: HouseOverviewPayload,
  activate: boolean,
): HouseEntityTarget[] {
  const targets: HouseEntityTarget[] = [];
  for (const unit of data.units) {
    if (!unit.available || !unit.intensive_entity_id) continue;
    if (activate && unit.intensive_active === true) continue;
    targets.push({ entityId: unit.intensive_entity_id, unitName: unit.name });
  }
  return targets;
}

/**
 * Resolve the safest service target for `meltem_ventilation.set_airflow`.
 *
 * - Returns `null` when the gateway is offline or zero units are available.
 * - During a partial outage, targets only the online unit `device_id`s so
 *   offline units do not abort sequential writes mid-batch.
 * - When all configured units are online, targets `gateway_device_id` (falling
 *   back to online unit `device_id`s if `gateway_device_id` is absent).
 */
export function resolveHouseAirflowTarget(data: HouseOverviewPayload): HouseAirflowTarget | null {
  if (data.gateway_connected === false || data.available_unit_count <= 0) {
    return null;
  }
  const onlineDeviceIds = data.units
    .filter((u) => u.available && Boolean(u.device_id))
    .map((u) => u.device_id as string);

  if (data.available_unit_count < data.configured_unit_count && onlineDeviceIds.length > 0) {
    return {
      target: { device_id: onlineDeviceIds },
      targetCount: onlineDeviceIds.length,
    };
  }
  if (data.gateway_device_id) {
    return {
      target: { device_id: data.gateway_device_id },
      targetCount: data.available_unit_count,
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
export function hasAnyHouseIntensive(data: HouseOverviewPayload): boolean {
  return data.units.some((u) => u.available && u.intensive_active === true);
}

/** Compute whole-house intensive state (`all`, `partial`, `none`) and online counts. */
export function computeHouseIntensiveState(data: HouseOverviewPayload): HouseIntensiveState {
  const configuredCapable = data.units.filter((u) => Boolean(u.intensive_entity_id));
  const onlineCapable = configuredCapable.filter((u) => u.available);
  const activeCount = onlineCapable.filter((u) => u.intensive_active === true).length;
  const allOnlineActive = onlineCapable.length > 0 && activeCount === onlineCapable.length;

  if (activeCount === 0) {
    return {
      state: "none",
      activeCount: 0,
      onlineCapableCount: onlineCapable.length,
      allOnlineActive: false,
    };
  }
  const allConfiguredOnline = onlineCapable.length === configuredCapable.length;
  return {
    state: allOnlineActive && allConfiguredOnline ? "all" : "partial",
    activeCount,
    onlineCapableCount: onlineCapable.length,
    allOnlineActive,
  };
}

/**
 * Determine if all configured units are online and share a single Meltem quick
 * preset (`low` / `medium` / `high`) or are all turned off (`off`).
 */
export function computeActiveHousePreset(
  data: HouseOverviewPayload,
): HouseQuickPresetId | "off" | null {
  if (data.configured_unit_count <= 0) {
    return null;
  }
  const availableUnits = data.units.filter((u) => u.available);
  if (data.units.length === 0) {
    if (
      data.totals_complete &&
      data.available_unit_count === data.configured_unit_count &&
      data.total_supply_air_flow === 0 &&
      data.total_extract_air_flow === 0
    ) {
      return "off";
    }
    return null;
  }

  // Require all configured units to be online before declaring a unanimous house preset.
  if (availableUnits.length < data.configured_unit_count) {
    return null;
  }

  const allOff = availableUnits.every(
    (u) =>
      u.intensive_active !== true &&
      !isSensorControlledOperationMode(u.operation_mode) &&
      (u.operation_mode === "off" || (u.supply_air_flow === 0 && u.extract_air_flow === 0)),
  );
  if (allOff) {
    return "off";
  }

  const firstPreset = availableUnits[0].preset_mode;
  if (
    (firstPreset === "low" || firstPreset === "medium" || firstPreset === "high") &&
    availableUnits.every(
      (u) =>
        u.preset_mode === firstPreset &&
        u.intensive_active !== true &&
        !isSensorControlledOperationMode(u.operation_mode),
    )
  ) {
    return firstPreset;
  }
  return null;
}

/** Compute the outer `<ha-card>` semantic status stripe tone. */
export function computeHouseCardTone(data: HouseOverviewPayload): CardTone {
  if (data.gateway_connected === false || data.alerts.some((a) => a.severity === "error")) {
    return "red";
  }
  if (
    data.alerts.some((a) => a.severity === "warning") ||
    data.available_unit_count < data.configured_unit_count ||
    data.write_issue_unit_count > 0 ||
    !data.totals_complete ||
    hasAnyHouseIntensive(data)
  ) {
    return "amber";
  }
  if (data.active_cross_ventilation.active) {
    return "blue";
  }
  if (
    (data.total_supply_air_flow ?? 0) === 0 &&
    (data.total_extract_air_flow ?? 0) === 0 &&
    !data.units.some((u) => u.available && isSensorControlledOperationMode(u.operation_mode))
  ) {
    return "grey";
  }
  return "green";
}

/** Compute the gateway/unit availability badge in the header. */
export function computeHouseStatusPill(
  data: HouseOverviewPayload,
  labels: HouseLabels,
): { label: string; tone: ChipTone; icon: string } {
  if (data.gateway_connected === false) {
    return { label: labels.gateway_offline, tone: "error", icon: "mdi:lan-disconnect" };
  }
  const label = labels.units_online
    .replaceAll("{available}", String(data.available_unit_count))
    .replaceAll("{total}", String(data.configured_unit_count));
  if (data.available_unit_count < data.configured_unit_count) {
    return { label, tone: "warn", icon: "mdi:alert-outline" };
  }
  return { label, tone: "ok", icon: "mdi:check-circle-outline" };
}

/** Compute aggregate write-confirmation badge from backend pending/issue counts. */
export function computeHouseWriteStatus(
  data: HouseOverviewPayload,
  labels: HouseLabels,
): HouseWriteStatusInfo | null {
  if (data.write_issue_unit_count > 0) {
    const issueDetails = data.units
      .filter(
        (u) =>
          u.write_status === "failed" ||
          u.write_status === "mismatch" ||
          u.write_status === "unconfirmed",
      )
      .map((u) => (u.write_status_detail ? `${u.name}: ${u.write_status_detail}` : u.name));
    return {
      kind: "issue",
      tone: "warn",
      icon: "mdi:alert-outline",
      label: labels.write_issue_units.replaceAll("{count}", String(data.write_issue_unit_count)),
      tooltip: issueDetails.length > 0 ? issueDetails.join(" · ") : labels.write_issue_tooltip,
    };
  }
  if (data.pending_unit_count > 0) {
    return {
      kind: "pending",
      tone: "info",
      icon: "mdi:progress-clock",
      label: labels.write_pending_units.replaceAll("{count}", String(data.pending_unit_count)),
      tooltip: labels.write_pending_tooltip,
    };
  }
  return null;
}

/** Sort alerts by severity (errors first, then warnings, then info). */
export function sortHouseAlerts(alerts: readonly AlertItemPayload[]): AlertItemPayload[] {
  const rank: Record<AlertItemPayload["severity"], number> = {
    error: 0,
    warning: 1,
    info: 2,
  };
  return [...alerts].sort((a, b) => rank[a.severity] - rank[b.severity]);
}

/** Compute total house airflow capacity and supply/extract utilization percentages from configured units. */
export function computeHouseAirflowCapacity(data: HouseOverviewPayload): HouseAirflowCapacity {
  const maxTotalAirflow = data.units.reduce(
    (sum, u) =>
      sum + (Number.isFinite(u.max_airflow) && u.max_airflow > 0 ? Math.round(u.max_airflow) : 0),
    0,
  );
  if (!data.totals_complete || maxTotalAirflow <= 0) {
    return {
      maxTotalAirflow,
      supplyPct: null,
      extractPct: null,
      supplyFillPct: 0,
      extractFillPct: 0,
    };
  }
  const calc = (flow: number | null): { pct: number | null; fillPct: number } => {
    if (flow === null || !Number.isFinite(flow)) {
      return { pct: null, fillPct: 0 };
    }
    const clampedFlow = Math.max(0, flow);
    const pct = Math.min(100, Math.round((clampedFlow / maxTotalAirflow) * 100));
    const fillPct = clampedFlow <= 0 ? 0 : Math.min(100, Math.max(3, pct));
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
  data: HouseOverviewPayload,
  labels: HouseLabels,
  lang: string,
): HouseFilterSoonInfo | null {
  const soonUnits = data.units
    .filter(
      (u): u is typeof u & { days_until_filter_change: number } =>
        u.filter_change_due !== true &&
        typeof u.days_until_filter_change === "number" &&
        Number.isFinite(u.days_until_filter_change) &&
        u.days_until_filter_change <= HOUSE_FILTER_SOON_DAYS,
    )
    .sort(
      (a, b) =>
        a.days_until_filter_change - b.days_until_filter_change || a.name.localeCompare(b.name),
    );
  if (soonUnits.length === 0) {
    return null;
  }
  const minDays = Math.max(0, Math.round(soonUnits[0].days_until_filter_change));
  const label =
    soonUnits.length === 1
      ? labels.filter_soon_single.replaceAll("{days}", String(minDays))
      : labels.filter_soon_multi.replaceAll("{count}", String(soonUnits.length));
  const de = isGermanLang(lang);
  const details = soonUnits
    .map((u) => {
      const days = Math.max(0, Math.round(u.days_until_filter_change));
      return de ? `${u.name} (${days}\u00a0T.)` : `${u.name} (${days} d)`;
    })
    .join(", ");
  const tooltip = labels.filter_soon_tooltip.replaceAll("{details}", details);
  const navigationPath = soonUnits.length === 1 ? soonUnits[0].navigation_path : "maintenance";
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
  data: HouseOverviewPayload,
  labels: HouseLabels,
  common: CommonLabels,
): BalanceGaugeGeometry {
  if (!data.totals_complete || data.total_airflow_balance === null) {
    return {
      known: false,
      direction: "balanced",
      fillStartPct: 50,
      fillWidthPct: 0,
      deltaValue: labels.totals_incomplete,
      deltaText: labels.totals_incomplete,
      directionLabel: labels.totals_incomplete,
    };
  }
  const delta = Math.round(data.total_airflow_balance);
  const scale = Math.max(
    40,
    Math.abs(delta),
    Math.round(((data.total_supply_air_flow ?? 0) + (data.total_extract_air_flow ?? 0)) / 2),
  );
  const ratio = Math.min(1, Math.abs(delta) / scale);
  const widthPct = Math.round(ratio * 50);

  if (delta > 0) {
    const deltaValue = `+${delta}`;
    return {
      known: true,
      direction: "positive",
      fillStartPct: 50,
      fillWidthPct: Math.max(6, widthPct),
      deltaValue,
      deltaText: `${deltaValue} ${common.m3h_unit}`,
      directionLabel: labels.balance_positive,
    };
  }
  if (delta < 0) {
    const w = Math.max(6, widthPct);
    const deltaValue = `−${Math.abs(delta)}`;
    return {
      known: true,
      direction: "negative",
      fillStartPct: 50 - w,
      fillWidthPct: w,
      deltaValue,
      deltaText: `${deltaValue} ${common.m3h_unit}`,
      directionLabel: labels.balance_negative,
    };
  }
  return {
    known: true,
    direction: "balanced",
    fillStartPct: 50,
    fillWidthPct: 0,
    deltaValue: "0",
    deltaText: `0 ${common.m3h_unit}`,
    directionLabel: labels.balance_balanced,
  };
}

/** Estimate an initial non-zero value (`1..cap`) for the expandable whole-house custom airflow slider. */
export function defaultHouseCustomAirflow(data: HouseOverviewPayload): number {
  const cap = resolveHouseAirflowCap(data);
  if (
    data.totals_complete &&
    data.configured_unit_count > 0 &&
    data.total_supply_air_flow !== null &&
    data.total_extract_air_flow !== null
  ) {
    const avg = Math.round(
      (data.total_supply_air_flow + data.total_extract_air_flow) / (2 * data.configured_unit_count),
    );
    if (avg > 0) {
      return Math.min(cap, avg);
    }
  }
  return Math.min(cap, Math.max(1, DEFAULT_BALANCED_RETURN_AIRFLOW));
}
