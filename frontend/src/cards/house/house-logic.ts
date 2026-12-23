/**
 * Pure domain/presentation helpers for `custom:meltem-house-control-card`.
 */

import type { CommonUiI18nKey, HouseCardI18nKey } from "../../generated/card_i18n.ts";
import type { AlertItemPayload, HouseOverviewPayload } from "../../generated/ws_types.ts";
import { formatAirflow } from "../../shared/format.ts";
import { type CardTone, type ChipTone, DEFAULT_BALANCED_RETURN_AIRFLOW } from "../shared.ts";

export interface HouseCardConfig {
  type?: string;
  show_header?: boolean;
  cross_ventilation_path?: string;
  language?: string;
}

export type HouseQuickPresetId = "low" | "medium" | "high";

export interface HouseQuickPresetSpec {
  id: HouseQuickPresetId;
  option: "low" | "medium" | "high";
  icon: string;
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
  deltaText: string;
  directionLabel: string;
}

export type HouseLabels = Readonly<Record<HouseCardI18nKey, string>>;
export type CommonLabels = Readonly<Record<CommonUiI18nKey, string>>;

export { DEFAULT_BALANCED_RETURN_AIRFLOW };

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

/** Collect all configured unit `preset_mode` select entity IDs from the house payload. */
export function collectPresetModeEntityIds(data: HouseOverviewPayload): string[] {
  const ids: string[] = [];
  for (const unit of data.units) {
    if (unit.preset_mode_entity_id) {
      ids.push(unit.preset_mode_entity_id);
    }
  }
  return ids;
}

/** Collect all configured unit `intensive` switch entity IDs from the house payload. */
export function collectIntensiveEntityIds(data: HouseOverviewPayload): string[] {
  const ids: string[] = [];
  for (const unit of data.units) {
    if (unit.intensive_entity_id) {
      ids.push(unit.intensive_entity_id);
    }
  }
  return ids;
}

/** Return true when all available intensive-capable units currently have intensive active. */
export function isHouseIntensiveActive(data: HouseOverviewPayload): boolean {
  const capable = data.units.filter((u) => u.available && Boolean(u.intensive_entity_id));
  return capable.length > 0 && capable.every((u) => u.intensive_active === true);
}

/**
 * Determine if all available units currently share a single Meltem quick preset
 * (`low` / `medium` / `high`) or are all turned off (`off`).
 */
export function computeActiveHousePreset(
  data: HouseOverviewPayload,
): HouseQuickPresetId | "off" | null {
  const availableUnits = data.units.filter((u) => u.available);
  if (availableUnits.length === 0) {
    if (
      data.totals_complete &&
      data.total_supply_air_flow === 0 &&
      data.total_extract_air_flow === 0
    ) {
      return "off";
    }
    return null;
  }

  const allOff = availableUnits.every(
    (u) => u.operation_mode === "off" || (u.supply_air_flow === 0 && u.extract_air_flow === 0),
  );
  if (allOff) {
    return "off";
  }

  const firstPreset = availableUnits[0].preset_mode;
  if (
    (firstPreset === "low" || firstPreset === "medium" || firstPreset === "high") &&
    availableUnits.every((u) => u.preset_mode === firstPreset && u.intensive_active !== true)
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
    !data.totals_complete ||
    isHouseIntensiveActive(data)
  ) {
    return "amber";
  }
  if (data.active_cross_ventilation.active) {
    return "blue";
  }
  if ((data.total_supply_air_flow ?? 0) === 0 && (data.total_extract_air_flow ?? 0) === 0) {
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

/** Sort alerts by severity (errors first, then warnings, then info). */
export function sortHouseAlerts(alerts: readonly AlertItemPayload[]): AlertItemPayload[] {
  const rank: Record<AlertItemPayload["severity"], number> = {
    error: 0,
    warning: 1,
    info: 2,
  };
  return [...alerts].sort((a, b) => rank[a.severity] - rank[b.severity]);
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
      deltaText: labels.totals_incomplete,
      directionLabel: labels.totals_incomplete,
    };
  }
  const delta = data.total_airflow_balance;
  const scale = Math.max(
    40,
    Math.abs(delta),
    Math.round(((data.total_supply_air_flow ?? 0) + (data.total_extract_air_flow ?? 0)) / 2),
  );
  const ratio = Math.min(1, Math.abs(delta) / scale);
  const widthPct = Math.round(ratio * 50);

  if (delta > 0) {
    return {
      known: true,
      direction: "positive",
      fillStartPct: 50,
      fillWidthPct: Math.max(4, widthPct),
      deltaText: formatAirflow(delta, true),
      directionLabel: labels.balance_positive,
    };
  }
  if (delta < 0) {
    const w = Math.max(4, widthPct);
    return {
      known: true,
      direction: "negative",
      fillStartPct: 50 - w,
      fillWidthPct: w,
      deltaText: formatAirflow(delta, true),
      directionLabel: labels.balance_negative,
    };
  }
  return {
    known: true,
    direction: "balanced",
    fillStartPct: 50,
    fillWidthPct: 0,
    deltaText: `0 ${common.m3h_unit}`,
    directionLabel: labels.balance_balanced,
  };
}

/** Estimate an initial value for the expandable whole-house custom airflow slider. */
export function defaultHouseCustomAirflow(data: HouseOverviewPayload): number {
  const cap = data.max_common_airflow > 0 ? data.max_common_airflow : 100;
  if (
    data.totals_complete &&
    data.configured_unit_count > 0 &&
    data.total_supply_air_flow !== null &&
    data.total_extract_air_flow !== null
  ) {
    const avg = Math.round(
      (data.total_supply_air_flow + data.total_extract_air_flow) / (2 * data.configured_unit_count),
    );
    return Math.min(cap, Math.max(0, avg));
  }
  return Math.min(cap, DEFAULT_BALANCED_RETURN_AIRFLOW);
}
