/**
 * Pure domain/presentation helpers for `custom:meltem-room-card`.
 *
 * Kept Lit-free so every mode derivation, airflow headline, balance calculation,
 * CO₂/filter threshold, and atomic service-call payload is straightforward to
 * unit-test at high branch coverage.
 */

import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { RoomCardI18nKey } from "../../generated/i18n/room.ts";
import type { RoomOverviewPayload, WriteStatusKind } from "../../generated/ws_types.ts";
import {
  formatAirflow,
  formatDecimal,
  formatPercent,
  formatTemperature,
} from "../../shared/format.ts";
import type { CardTone, ChipTone } from "../shared.ts";

export type { CardTone, ChipTone };

export interface ModeBadgeInfo {
  label: string;
  tone: ChipTone;
  icon: string;
}

export interface RoomHeadline {
  mode: "unavailable" | "unknown" | "balanced" | "pending_balanced" | "split";
  primary: string;
  secondary: string | null;
  supplyText: string | null;
  extractText: string | null;
  supplyValue: number | null;
  extractValue: number | null;
  balanceDelta: string | null;
}

export interface EffectiveTargetPair {
  supply: number | null;
  extract: number | null;
  known: boolean;
}

export interface RoomWriteBadge {
  label: string;
  tone: ChipTone;
  icon: string;
  detail: string | null;
}

export type RoomCardLayout = "full" | "compact" | "tile";
export type RoomKpiMode = "all" | "overview" | "air_quality" | "none";

export interface TileAlertInfo {
  severity: "error" | "warn" | "info";
  icon: string;
  label: string;
  count: number;
  entityId: string | null;
}

export interface TileKpiItem {
  key: "room_temp" | "humidity" | "co2" | "voc";
  icon: string;
  label: string;
  value: string;
  entityId: string | undefined;
  tone: ChipTone;
}

export interface RoomCardConfig {
  type?: string;
  unit?: string;
  entity?: string;
  layout?: RoomCardLayout;
  show_header?: boolean;
  show_profile_badge?: boolean;
  show_kpis?: boolean;
  kpi_mode?: RoomKpiMode;
  navigation_path?: string;
  language?: string;
}

export type RoomLabels = Readonly<Record<RoomCardI18nKey, string>>;
export type CommonLabels = Readonly<Record<CommonUiI18nKey, string>>;

export const DEFAULT_RESTORE_AIRFLOW = 40;
const _LAST_AIRFLOW_STORAGE_PREFIX = "meltem_room_last_airflow:";

/** Normalize the configured card layout (`full` default, `compact`, or `tile`). */
export function resolveRoomLayout(config: RoomCardConfig): RoomCardLayout {
  if (config.layout === "tile" || config.layout === "compact") {
    return config.layout;
  }
  return "full";
}

/** Resolve effective KPI visibility mode, honoring legacy `show_kpis: false`. */
export function resolveRoomKpiMode(config: RoomCardConfig): RoomKpiMode {
  if (
    config.kpi_mode === "all" ||
    config.kpi_mode === "overview" ||
    config.kpi_mode === "air_quality" ||
    config.kpi_mode === "none"
  ) {
    return config.kpi_mode;
  }
  return config.show_kpis === false ? "none" : "all";
}

/** Load the last remembered non-zero airflow for `unitKey` from `localStorage` safely. */
export function loadRememberedAirflow(
  unitKey: string | null | undefined,
  maxAirflow: number,
): number {
  if (!unitKey || typeof localStorage === "undefined") {
    return clampAirflow(DEFAULT_RESTORE_AIRFLOW, maxAirflow);
  }
  try {
    const raw = localStorage.getItem(`${_LAST_AIRFLOW_STORAGE_PREFIX}${unitKey}`);
    if (raw === null) return clampAirflow(DEFAULT_RESTORE_AIRFLOW, maxAirflow);
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return clampAirflow(DEFAULT_RESTORE_AIRFLOW, maxAirflow);
    }
    return clampAirflow(parsed, maxAirflow);
  } catch {
    return clampAirflow(DEFAULT_RESTORE_AIRFLOW, maxAirflow);
  }
}

/** Persist the last non-zero airflow for `unitKey` in `localStorage` safely. */
export function saveRememberedAirflow(
  unitKey: string | null | undefined,
  airflow: number,
  maxAirflow: number,
): void {
  if (!unitKey || typeof localStorage === "undefined") return;
  const clamped = clampAirflow(airflow, maxAirflow);
  if (clamped <= 0) return;
  try {
    localStorage.setItem(`${_LAST_AIRFLOW_STORAGE_PREFIX}${unitKey}`, String(clamped));
  } catch {
    // Ignore storage quota or private-mode access errors.
  }
}

/** Clamp an airflow value into `0..maxAirflow`. */
export function clampAirflow(value: number, maxAirflow: number): number {
  const hi = Number.isFinite(maxAirflow) && maxAirflow > 0 ? Math.round(maxAirflow) : 100;
  if (!Number.isFinite(value)) return 0;
  return Math.min(hi, Math.max(0, Math.round(value)));
}

/**
 * Convert native `m³/h` airflow to the HA `fan.set_percentage` integer matching
 * Home Assistant's `ranged_value_to_percentage((1, maxAirflow), v)` so backend
 * `math.ceil(percentage_to_ranged_value(...))` round-trips cleanly on 97 and 100 m³/h.
 */
export function airflowToFanPercentage(airflow: number, maxAirflow: number): number {
  const hi = Number.isFinite(maxAirflow) && maxAirflow > 0 ? Math.round(maxAirflow) : 100;
  const clamped = clampAirflow(airflow, hi);
  if (clamped <= 0) return 0;
  if (clamped >= hi) return 100;
  return Math.min(100, Math.max(1, Math.floor((clamped * 100) / hi)));
}

/** Return true when `operation_mode` delegates airflow regulation to an on-unit sensor curve. */
export function isSensorControlledMode(mode: string | null | undefined): boolean {
  return mode === "humidity_control" || mode === "co2_control" || mode === "automatic";
}

/** Decide whether the card should display two split sliders or one coupled slider. */
export function resolveSplitMode(
  data: RoomOverviewPayload,
  localOverride: boolean | null,
): boolean {
  if (localOverride !== null) {
    return localOverride;
  }
  if (data.airflow_linked) {
    return false;
  }
  if (
    data.supply_level !== null &&
    data.extract_level !== null &&
    data.supply_level !== data.extract_level
  ) {
    return true;
  }
  return false;
}

/**
 * Return the active numeric targets for supply and extract without fabricating `0`
 * when the coordinator has not yet received fresh airflow readings (`null`).
 */
export function effectiveTargetPair(data: RoomOverviewPayload): EffectiveTargetPair {
  const rawSupply = data.supply_level ?? data.supply_measured;
  const rawExtract = data.extract_level ?? data.extract_measured;
  const supply = rawSupply !== null ? clampAirflow(rawSupply, data.max_airflow) : null;
  const extract = rawExtract !== null ? clampAirflow(rawExtract, data.max_airflow) : null;
  return { supply, extract, known: supply !== null && extract !== null };
}

/** Compute the single average measured airflow across supply/extract when available. */
export function averageMeasuredAirflow(data: RoomOverviewPayload): number | null {
  if (data.supply_measured !== null && data.extract_measured !== null) {
    return Math.round((data.supply_measured + data.extract_measured) / 2);
  }
  return data.supply_measured ?? data.extract_measured;
}

/** Compute the slider position for the coupled slider even during one-sided operation (e.g. 0/50 -> 25). */
export function coupledSliderValue(target: EffectiveTargetPair): number {
  if (target.supply !== null && target.extract !== null) {
    return Math.round((target.supply + target.extract) / 2);
  }
  return target.supply ?? target.extract ?? 0;
}

/**
 * Return true when the unit is explicitly off or idling at 0/0 in manual mode.
 * Sensor-controlled modes idling at 0 m³/h and unknown (`null`) airflow are NOT stopped.
 */
export function isRoomStopped(data: RoomOverviewPayload): boolean {
  if (data.operation_mode === "off") return true;
  if (isSensorControlledMode(data.operation_mode) || data.intensive_active) return false;
  const { supply, extract, known } = effectiveTargetPair(data);
  if (!known) return false;
  return supply === 0 && extract === 0;
}

/** Compute the outer `<ha-card>` semantic status stripe tone. */
export function computeRoomCardTone(data: RoomOverviewPayload): CardTone {
  if (!data.available || data.alerts.some((a) => a.severity === "error")) {
    return "red";
  }
  if (data.frost_protection_active) {
    return "blue";
  }
  if (data.intensive_active || data.alerts.some((a) => a.severity === "warning")) {
    return "amber";
  }
  if (isRoomStopped(data)) {
    return "grey";
  }
  return "green";
}

/** Pick the dynamic MDI icon for the room card header. */
export function computeRoomHeaderIcon(data: RoomOverviewPayload): string {
  if (!data.available || data.alerts.some((a) => a.severity === "error")) {
    return "mdi:fan-alert";
  }
  if (data.frost_protection_active) {
    return "mdi:snowflake-alert";
  }
  if (data.intensive_active) {
    return "mdi:fan-plus";
  }
  if (isSensorControlledMode(data.operation_mode)) {
    return "mdi:fan-auto";
  }
  if (isRoomStopped(data)) {
    return "mdi:fan-off";
  }
  return "mdi:fan";
}

/** Derive the compact mode pill shown in the room card header. */
export function computeModeBadge(
  data: RoomOverviewPayload,
  _room: RoomLabels,
  common: CommonLabels,
): ModeBadgeInfo {
  if (!data.available) {
    return { label: common.unavailable, tone: "error", icon: "mdi:lan-disconnect" };
  }
  if (data.intensive_active) {
    return { label: common.intensive, tone: "warn", icon: "mdi:fan-plus" };
  }
  switch (data.operation_mode) {
    case "humidity_control":
      return { label: common.humidity, tone: "info", icon: "mdi:water-percent" };
    case "co2_control":
      return { label: common.co2, tone: "info", icon: "mdi:molecule-co2" };
    case "automatic":
      return { label: common.mode_automatic, tone: "info", icon: "mdi:fan-auto" };
    case "unbalanced":
      return { label: common.mode_unbalanced, tone: "info", icon: "mdi:swap-horizontal" };
    case "off":
      return { label: common.mode_off, tone: "neutral", icon: "mdi:power-off" };
    default: {
      const { supply, extract, known } = effectiveTargetPair(data);
      if (supply === null && extract === null) {
        return { label: common.unknown, tone: "neutral", icon: "mdi:help-circle-outline" };
      }
      if (known && supply === 0 && extract === 0) {
        return { label: common.mode_off, tone: "neutral", icon: "mdi:power-off" };
      }
      if (known && supply !== extract) {
        return { label: common.mode_unbalanced, tone: "info", icon: "mdi:swap-horizontal" };
      }
      return { label: common.mode_manual, tone: "ok", icon: "mdi:fan" };
    }
  }
}

/** Return true for short-lived write statuses rendered inline in the hero (0 px layout shift). */
export function isTransientWriteStatus(status: WriteStatusKind | null): boolean {
  return status === "pending" || status === "confirmed";
}

/**
 * Return a compact measured-flow divergence string (e.g. `"28"` or `"28/35"`) when live
 * measured airflow differs from the displayed target by >= 2 m³/h (ramp, frost, or lag).
 */
export function computeActualMismatchText(
  data: RoomOverviewPayload,
  target: EffectiveTargetPair,
  splitMode: boolean,
  headlineMode: RoomHeadline["mode"],
  isPreviewing: boolean,
): string | null {
  if (
    !data.available ||
    isPreviewing ||
    headlineMode === "pending_balanced" ||
    data.level_source === "measured"
  ) {
    return null;
  }
  const isSplit = splitMode || target.supply !== target.extract;
  if (!isSplit) {
    const measuredAvg = averageMeasuredAirflow(data);
    if (measuredAvg === null || target.supply === null) return null;
    return Math.abs(measuredAvg - target.supply) >= 2 ? String(measuredAvg) : null;
  }
  const supplyDiff =
    data.supply_measured !== null &&
    target.supply !== null &&
    Math.abs(data.supply_measured - target.supply) >= 2;
  const extractDiff =
    data.extract_measured !== null &&
    target.extract !== null &&
    Math.abs(data.extract_measured - target.extract) >= 2;
  if (!supplyDiff && !extractDiff) return null;
  const s = data.supply_measured !== null ? String(Math.round(data.supply_measured)) : "—";
  const e = data.extract_measured !== null ? String(Math.round(data.extract_measured)) : "—";
  return `${s}/${e}`;
}

/** Compute the hero airflow display in native `m³/h`. */
export function computeAirflowHeadline(
  data: RoomOverviewPayload,
  preview: { supply: number | null; extract: number | null },
  splitMode: boolean,
  common: CommonLabels,
): RoomHeadline {
  if (!data.available) {
    return {
      mode: "unavailable",
      primary: common.unavailable,
      secondary: null,
      supplyText: null,
      extractText: null,
      supplyValue: null,
      extractValue: null,
      balanceDelta: null,
    };
  }
  const target = effectiveTargetPair(data);
  const activeSupply = preview.supply ?? target.supply;
  const activeExtract = preview.extract ?? target.extract;

  if (activeSupply === null && activeExtract === null) {
    return {
      mode: "unknown",
      primary: "—",
      secondary: common.m3h_unit,
      supplyText: null,
      extractText: null,
      supplyValue: null,
      extractValue: null,
      balanceDelta: null,
    };
  }

  if (splitMode || activeSupply !== activeExtract) {
    const delta =
      activeSupply !== null && activeExtract !== null ? activeSupply - activeExtract : null;
    const balanceDelta =
      delta === null ? null : delta === 0 ? common.balanced : formatAirflow(delta, true);
    const sText = activeSupply !== null ? String(activeSupply) : "—";
    const eText = activeExtract !== null ? String(activeExtract) : "—";
    return {
      mode: "split",
      primary: `${sText}/${eText}`,
      secondary: common.m3h_unit,
      supplyText: `${sText} ↑`,
      extractText: `${eText} ↓`,
      supplyValue: activeSupply,
      extractValue: activeExtract,
      balanceDelta,
    };
  }

  const measuredAvg = averageMeasuredAirflow(data);
  if (
    preview.supply === null &&
    data.level_source === "pending" &&
    measuredAvg !== null &&
    measuredAvg !== activeSupply
  ) {
    return {
      mode: "pending_balanced",
      primary: `${measuredAvg} → ${activeSupply}`,
      secondary: common.m3h_unit,
      supplyText: null,
      extractText: null,
      supplyValue: activeSupply,
      extractValue: activeExtract,
      balanceDelta: null,
    };
  }

  return {
    mode: "balanced",
    primary: String(activeSupply),
    secondary: common.m3h_unit,
    supplyText: null,
    extractText: null,
    supplyValue: activeSupply,
    extractValue: activeExtract,
    balanceDelta: null,
  };
}

/** Map coordinator `write_status` to an honest user-facing status badge. */
export function computeWriteBadge(
  status: WriteStatusKind | null,
  detail: string | null,
  showConfirmed: boolean,
  common: CommonLabels,
): RoomWriteBadge | null {
  if (!status || status === "superseded") {
    return null;
  }
  if (status === "confirmed") {
    if (!showConfirmed) return null;
    return { label: common.confirmed, tone: "ok", icon: "mdi:check-circle-outline", detail: null };
  }
  switch (status) {
    case "pending":
      return { label: common.pending, tone: "info", icon: "mdi:progress-clock", detail: null };
    case "mismatch":
      return { label: common.mismatch, tone: "warn", icon: "mdi:alert-outline", detail };
    case "unconfirmed":
      return { label: common.unconfirmed, tone: "warn", icon: "mdi:clock-alert-outline", detail };
    case "unverifiable":
      return {
        label: common.unverifiable,
        tone: "info",
        icon: "mdi:information-outline",
        detail,
      };
    case "failed":
      return { label: common.failed, tone: "error", icon: "mdi:alert-circle-outline", detail };
  }
}

/** CO₂ calm traffic-light orientation (`< 800`, `800–1200`, `> 1200 ppm`). */
export function co2ChipTone(ppm: number | null): ChipTone {
  if (ppm === null) return "neutral";
  if (ppm > 1200) return "error";
  if (ppm >= 800) return "warn";
  return "ok";
}

/** Filter remaining-days tone. */
export function filterChipTone(days: number | null, due: boolean | null): ChipTone {
  if (due) return "error";
  if (days !== null && days <= 30) return "warn";
  return "neutral";
}

/** Localized explanation when HRV efficiency is unavailable. */
export function hrvStatusTooltip(
  status: string | null,
  room: RoomLabels,
  common: CommonLabels,
): string | null {
  switch (status) {
    case "fans_stopped":
      return room.hrv_fans_stopped;
    case "temperature_spread_too_small":
      return common.hrv_spread_small;
    case "missing_readings":
      return room.hrv_missing;
    default:
      return null;
  }
}

/** Localized sensor-control button label for an `operation_mode` option. */
export function sensorOptionLabel(option: string, common: CommonLabels): string {
  switch (option) {
    case "humidity_control":
      return common.humidity;
    case "co2_control":
      return common.co2;
    case "automatic":
      return common.mode_automatic;
    default:
      return option;
  }
}

/** MDI icon corresponding to a sensor-control `operation_mode` option. */
export function sensorOptionIcon(option: string): string {
  switch (option) {
    case "humidity_control":
      return "mdi:water-percent";
    case "co2_control":
      return "mdi:molecule-co2";
    case "automatic":
      return "mdi:fan-auto";
    default:
      return "mdi:tune-variant";
  }
}

/** Localized preset button label for `low` / `medium` / `high`. */
export function presetOptionLabel(option: string, common: CommonLabels): string {
  switch (option) {
    case "low":
      return common.preset_low;
    case "medium":
      return common.preset_medium;
    case "high":
      return common.preset_high;
    default:
      return option;
  }
}

/** MDI icon matching Whole-House presets (`low` / `medium` / `high`). */
export function presetOptionIcon(option: string): string {
  switch (option) {
    case "low":
      return "mdi:fan-speed-1";
    case "medium":
      return "mdi:fan-speed-2";
    case "high":
      return "mdi:fan-speed-3";
    default:
      return "mdi:fan";
  }
}

/** Build a localized dehumidification tooltip with absolute humidity numbers if available. */
export function formatDehumidifyTooltip(
  data: RoomOverviewPayload,
  lang: string,
  template: string,
): string {
  const supply =
    data.absolute_humidity_supply_air !== null
      ? formatDecimal(data.absolute_humidity_supply_air, 1, lang)
      : "—";
  const extract =
    data.absolute_humidity_extract_air !== null
      ? formatDecimal(data.absolute_humidity_extract_air, 1, lang)
      : "—";
  return template.replaceAll("{supply}", supply).replaceAll("{extract}", extract);
}

function _tileAlertSeverityRank(severity: TileAlertInfo["severity"]): number {
  if (severity === "error") return 0;
  if (severity === "warn") return 1;
  return 2;
}

/** Summarize active room alerts, write failures, and soon-due filters into one compact tile badge. */
export function computeTileAlert(
  data: RoomOverviewPayload,
  room: RoomLabels,
  common: CommonLabels,
  writeBadge: RoomWriteBadge | null,
): TileAlertInfo | null {
  const issues: Array<{
    severity: TileAlertInfo["severity"];
    icon: string;
    text: string;
    entityId: string | null;
  }> = [];

  for (const alert of data.alerts) {
    const severity: TileAlertInfo["severity"] =
      alert.severity === "error" ? "error" : alert.severity === "warning" ? "warn" : "info";
    const icon =
      alert.severity === "error"
        ? "mdi:alert-circle-outline"
        : alert.code === "unit_frost"
          ? "mdi:snowflake-alert"
          : alert.code === "unit_filter"
            ? "mdi:air-filter"
            : alert.severity === "warning"
              ? "mdi:alert-outline"
              : "mdi:information-outline";
    issues.push({ severity, icon, text: alert.title, entityId: alert.entity_id });
  }

  if (
    writeBadge &&
    (data.write_status === "failed" ||
      data.write_status === "mismatch" ||
      data.write_status === "unconfirmed")
  ) {
    const severity: TileAlertInfo["severity"] = data.write_status === "failed" ? "error" : "warn";
    const text = writeBadge.detail ? `${writeBadge.label}: ${writeBadge.detail}` : writeBadge.label;
    const entityId = data.entities.supply_level ?? data.entities.extract_level ?? null;
    issues.push({ severity, icon: writeBadge.icon, text, entityId });
  }

  const hasFilterAlert = data.alerts.some((a) => a.code === "unit_filter");
  if (!hasFilterAlert) {
    const filterTone = filterChipTone(data.days_until_filter_change, data.filter_change_due);
    if (filterTone !== "neutral") {
      const text = data.filter_change_due
        ? room.filter_due
        : common.filter_days.replaceAll("{days}", String(data.days_until_filter_change ?? 0));
      const entityId =
        data.entities.days_until_filter_change ?? data.entities.filter_change_due ?? null;
      issues.push({
        severity: filterTone === "error" ? "error" : "warn",
        icon: "mdi:air-filter",
        text,
        entityId,
      });
    }
  }

  if (issues.length === 0) return null;

  let primary = issues[0];
  for (let i = 1; i < issues.length; i++) {
    if (_tileAlertSeverityRank(issues[i].severity) < _tileAlertSeverityRank(primary.severity)) {
      primary = issues[i];
    }
  }
  const entityId = primary.entityId ?? issues.find((i) => i.entityId !== null)?.entityId ?? null;
  return {
    severity: primary.severity,
    icon: primary.icon,
    label: issues.map((i) => i.text).join(" · "),
    count: issues.length,
    entityId,
  };
}

/** Select at most 3 core climate KPIs (`Room °C`, `Humidity %`, `CO₂` / `VOC`) for `layout: "tile"`. */
export function buildTileKpis(
  data: RoomOverviewPayload,
  common: CommonLabels,
  kpiMode: RoomKpiMode,
  lang: string,
  tempUnit = "°C",
): TileKpiItem[] {
  if (kpiMode === "none") return [];

  const items: TileKpiItem[] = [];
  const includeClimate = kpiMode === "all" || kpiMode === "overview";

  if (includeClimate && data.extract_air_temperature !== null) {
    items.push({
      key: "room_temp",
      icon: "mdi:home-thermometer-outline",
      label: common.room,
      value: formatTemperature(data.extract_air_temperature, 1, lang, tempUnit),
      entityId: data.entities.extract_air_temperature,
      tone: "neutral",
    });
  }

  if (includeClimate && data.supports_humidity && data.humidity_extract_air !== null) {
    items.push({
      key: "humidity",
      icon: "mdi:water-percent",
      label: common.humidity,
      value: formatPercent(data.humidity_extract_air, 0, lang),
      entityId: data.entities.humidity_extract_air,
      tone: "neutral",
    });
  }

  if (data.supports_co2 && data.co2_extract_air !== null) {
    items.push({
      key: "co2",
      icon: "mdi:molecule-co2",
      label: common.co2,
      value: `${data.co2_extract_air}\u00a0ppm`,
      entityId: data.entities.co2_extract_air,
      tone: co2ChipTone(data.co2_extract_air),
    });
  }

  const useSupplyVoc = data.voc_supply_air !== null;
  const vocVal = useSupplyVoc ? data.voc_supply_air : data.voc_extract_air;
  const vocEnt = useSupplyVoc ? data.entities.voc_supply_air : data.entities.voc_extract_air;
  if (items.length < 3 && data.supports_voc && vocVal !== null) {
    items.push({
      key: "voc",
      icon: "mdi:air-purifier",
      label: common.voc,
      value: `${vocVal}\u00a0ppm`,
      entityId: vocEnt,
      tone: "neutral",
    });
  }

  return items.slice(0, 3);
}
