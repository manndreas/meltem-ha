/**
 * Pure domain/presentation helpers for `custom:meltem-room-card`.
 *
 * Kept Lit-free so every mode derivation, airflow headline, balance calculation,
 * CO₂/filter threshold, and atomic service-call payload is straightforward to
 * unit-test at high branch coverage.
 */

import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { RoomCardI18nKey } from "../../generated/i18n/room.ts";
import type {
  AlertItemPayload,
  HeatRecoveryStatusKind,
  MoldRiskLevel,
  RoomOverviewPayload,
  WriteStatusKind,
} from "../../generated/ws_types.ts";
import { fanPlaybackRate } from "../../shared/flow_motion.ts";
import {
  finiteNumber,
  formatAirflow,
  formatDashSep,
  formatDecimal,
  formatPercent,
  formatTemperature,
} from "../../shared/format.ts";
import type { ChipToneOption, IconBadgeTone } from "../chrome.ts";
import {
  type CardTone,
  type ChipTone,
  co2ChipTone,
  computeWriteStatusBadge,
  formatDehumTooltip,
  interpolateTemplate,
  isAutomatedOperationMode,
  isTerminalWriteIssue,
  type WriteStatusBadge,
} from "../shared.ts";

export interface ModeBadgeInfo {
  readonly label: string;
  readonly tone: ChipToneOption;
  readonly icon: string;
}

export interface UnifiedTriggerInfo {
  readonly icon: string;
  readonly label: string;
  readonly meta: string | null;
  readonly tone: ChipToneOption;
  readonly isPresetActive: boolean;
}

export interface RoomFanVisual {
  readonly icon: string;
  readonly playbackRate: number;
}

export interface RoomHeadline {
  readonly mode: "unavailable" | "unknown" | "balanced" | "pending_balanced" | "split";
  readonly primary: string;
  readonly secondary: string | null;
  readonly supplyText: string | null;
  readonly extractText: string | null;
  readonly supplyValue: number | null;
  readonly extractValue: number | null;
  readonly balanceDelta: string | null;
}

export interface EffectiveTargetPair {
  readonly supply: number | null;
  readonly extract: number | null;
  readonly known: boolean;
}

export type RoomWriteBadge = WriteStatusBadge;

export type RoomCardLayout = "full" | "compact" | "tile";
export type RoomKpiMode = "all" | "overview" | "air_quality" | "none";

export interface TileAlertInfo {
  readonly severity: "error" | "warn" | "info";
  readonly icon: string;
  readonly label: string;
  readonly count: number;
  readonly entityId: string | null;
}

export interface TileKpiItem {
  readonly key: "room_temp" | "humidity" | "co2" | "voc";
  readonly icon: string;
  readonly label: string;
  readonly value: string;
  readonly entityId: string | undefined;
  readonly tone: ChipTone;
  readonly srStatus?: string;
}

export interface MoldRiskChipInfo {
  readonly level: Exclude<MoldRiskLevel, "low">;
  readonly label: string;
  readonly tone: ChipTone;
  readonly stopped: boolean;
  readonly icon: string;
  readonly tooltip: string;
}

export interface AirChangeRateChipInfo {
  readonly heading: string;
  readonly label: string;
  readonly icon: string;
  readonly tooltip: string | null;
}

export interface RoomCardConfig {
  readonly type?: string;
  readonly unit?: string;
  readonly entity?: string;
  readonly layout?: RoomCardLayout;
  readonly show_header?: boolean;
  readonly show_profile_badge?: boolean;
  readonly show_kpis?: boolean;
  readonly kpi_mode?: RoomKpiMode;
  readonly navigation_path?: string;
  readonly settings_path?: string;
  readonly language?: string;
}

export type RoomLabels = Readonly<Record<RoomCardI18nKey, string>>;
export type CommonLabels = Readonly<Record<CommonUiI18nKey, string>>;

export const DEFAULT_RESTORE_AIRFLOW = 40;
const _LAST_AIRFLOW_STORAGE_PREFIX = "meltem_room_last_airflow:";
const _MEASURED_MISMATCH_MIN_DELTA = 2;
const _FILTER_WARN_DAYS = 30;

function _finiteNonNegative(value: number | null | undefined): number | null {
  const finite = finiteNumber(value);
  return finite !== null && finite >= 0 ? finite : null;
}

function _finiteRoundedNonNegative(value: number | null | undefined): number | null {
  const finite = finiteNumber(value);
  return finite !== null ? Math.max(0, Math.round(finite)) : null;
}

function _normalizeMaxAirflow(maxAirflow: number): number {
  if (!Number.isFinite(maxAirflow)) return 100;
  const rounded = Math.round(maxAirflow);
  return rounded > 0 ? rounded : 100;
}

/** Normalize the configured card layout (`full` default, `compact`, or `tile`). */
export function resolveRoomLayout(config: Readonly<RoomCardConfig>): RoomCardLayout {
  if (config.layout === "tile" || config.layout === "compact") {
    return config.layout;
  }
  return "full";
}

/** Resolve effective KPI visibility mode, honoring legacy `show_kpis: false`. */
export function resolveRoomKpiMode(config: Readonly<RoomCardConfig>): RoomKpiMode {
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
  const fallback = clampAirflow(DEFAULT_RESTORE_AIRFLOW, maxAirflow);
  const key = unitKey?.trim();
  if (!key || typeof localStorage === "undefined") {
    return fallback;
  }
  try {
    const raw = localStorage.getItem(`${_LAST_AIRFLOW_STORAGE_PREFIX}${key}`);
    if (raw === null) return fallback;
    const clamped = clampAirflow(Number(raw), maxAirflow);
    return clamped > 0 ? clamped : fallback;
  } catch {
    return fallback;
  }
}

/** Persist the last non-zero airflow for `unitKey` in `localStorage` safely. */
export function saveRememberedAirflow(
  unitKey: string | null | undefined,
  airflow: number,
  maxAirflow: number,
): void {
  const key = unitKey?.trim();
  if (!key || typeof localStorage === "undefined") return;
  const clamped = clampAirflow(airflow, maxAirflow);
  if (clamped <= 0) return;
  try {
    localStorage.setItem(`${_LAST_AIRFLOW_STORAGE_PREFIX}${key}`, String(clamped));
  } catch {
    // Ignore storage quota or private-mode access errors.
  }
}

/** Clamp an airflow value into `0..maxAirflow`. */
export function clampAirflow(value: number, maxAirflow: number): number {
  const hi = _normalizeMaxAirflow(maxAirflow);
  if (!Number.isFinite(value)) return 0;
  return Math.min(hi, Math.max(0, Math.round(value)));
}

/**
 * Convert native `m³/h` airflow to the HA `fan.set_percentage` integer matching
 * Home Assistant's `ranged_value_to_percentage((1, maxAirflow), v)` so backend
 * `math.ceil(percentage_to_ranged_value(...))` round-trips cleanly on 97 and 100 m³/h.
 */
export function airflowToFanPercentage(airflow: number, maxAirflow: number): number {
  const hi = _normalizeMaxAirflow(maxAirflow);
  const clamped = clampAirflow(airflow, hi);
  if (clamped <= 0) return 0;
  if (clamped >= hi) return 100;
  return Math.min(100, Math.max(1, Math.floor((clamped * 100) / hi)));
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
  const { supply, extract, known } = effectiveTargetPair(data);
  return known && supply !== extract;
}

/**
 * Return the active numeric targets for supply and extract without fabricating `0`
 * when the coordinator has not yet received fresh airflow readings (`null`).
 */
export function effectiveTargetPair(data: RoomOverviewPayload): EffectiveTargetPair {
  const rawSupply = finiteNumber(data.supply_level) ?? finiteNumber(data.supply_measured);
  const rawExtract = finiteNumber(data.extract_level) ?? finiteNumber(data.extract_measured);
  const supply = rawSupply !== null ? clampAirflow(rawSupply, data.max_airflow) : null;
  const extract = rawExtract !== null ? clampAirflow(rawExtract, data.max_airflow) : null;
  return { supply, extract, known: supply !== null && extract !== null };
}

/** Compute the single average measured airflow across supply/extract when available. */
export function averageMeasuredAirflow(data: RoomOverviewPayload): number | null {
  const supply = finiteNumber(data.supply_measured);
  const extract = finiteNumber(data.extract_measured);
  if (supply !== null && extract !== null) {
    return Math.max(0, Math.round((supply + extract) / 2));
  }
  const single = supply ?? extract;
  return single !== null ? Math.max(0, Math.round(single)) : null;
}

/** Compute the slider position for the coupled slider even during one-sided operation (e.g. 0/50 -> 25). */
export function coupledSliderValue(target: EffectiveTargetPair): number {
  const supply = finiteNumber(target.supply);
  const extract = finiteNumber(target.extract);
  if (supply !== null && extract !== null) {
    return Math.max(0, Math.round((supply + extract) / 2));
  }
  const single = supply ?? extract;
  return single !== null ? Math.max(0, Math.round(single)) : 0;
}

/**
 * Return true when the unit is explicitly off or idling at 0/0 in manual mode.
 * Intensive overrides, sensor-controlled modes idling at 0 m³/h, and unknown (`null`) airflow are NOT stopped.
 */
export function isRoomStopped(data: RoomOverviewPayload): boolean {
  if (
    data.intensive_active ||
    data.external_override_active ||
    isAutomatedOperationMode(data.operation_mode)
  ) {
    return false;
  }
  if (data.operation_mode?.trim() === "off") {
    return true;
  }
  const { supply, extract, known } = effectiveTargetPair(data);
  return known && supply === 0 && extract === 0;
}

/** Return true when both the unit and its gateway transport link are reachable. */
export function isRoomEffectivelyAvailable(
  data: Pick<RoomOverviewPayload, "available"> & { readonly gateway_connected?: boolean | null },
): boolean {
  return data.available && data.gateway_connected !== false;
}

/** Return true when the unit is in calm post-restart startup warmup (not gateway-offline). */
export function isRoomInitializing(
  data: Pick<RoomOverviewPayload, "available" | "initializing"> & {
    readonly gateway_connected?: boolean | null;
  },
): boolean {
  return data.initializing === true && !data.available && data.gateway_connected !== false;
}

function _hasRoomErrorState(data: RoomOverviewPayload): boolean {
  return (
    !isRoomEffectivelyAvailable(data) ||
    data.write_status === "failed" ||
    data.alerts.some((a) => a.severity === "error")
  );
}

function _isQuietGatewayOffline(data: RoomOverviewPayload, layout: RoomCardLayout): boolean {
  return (
    !isRoomEffectivelyAvailable(data) &&
    data.gateway_connected === false &&
    layout !== "full" &&
    data.write_status !== "failed" &&
    !data.alerts.some((a) => a.severity === "error" && a.code !== "unit_offline")
  );
}

/** Return true when active frost protection blocks an unbalanced airflow write (`supply !== extract`). */
export function isFrostSplitBlocked(
  data: Pick<RoomOverviewPayload, "available" | "frost_protection_active"> & {
    readonly gateway_connected?: boolean | null;
  },
  supply: number,
  extract: number,
): boolean {
  return (
    isRoomEffectivelyAvailable(data) && data.frost_protection_active === true && supply !== extract
  );
}

/** Compute the outer `<ha-card>` semantic status tone. */
export function computeRoomCardTone(
  data: RoomOverviewPayload,
  layout: RoomCardLayout = "full",
): CardTone {
  if (isRoomInitializing(data)) {
    return "grey";
  }
  if (_isQuietGatewayOffline(data, layout)) {
    return "grey";
  }
  if (_hasRoomErrorState(data)) {
    return "red";
  }
  if (data.frost_protection_active) {
    return "blue";
  }
  if (
    data.intensive_active ||
    data.external_override_active ||
    isTerminalWriteIssue(data.write_status) ||
    data.filter_change_due === true ||
    data.alerts.some((a) => a.severity === "warning")
  ) {
    return "amber";
  }
  if (isRoomStopped(data)) {
    return "grey";
  }
  return "green";
}

/** Compute the circular Material 3 header icon-badge tone (`"fan"` when running normally). */
export function computeRoomBadgeTone(
  data: RoomOverviewPayload,
  layout: RoomCardLayout = "full",
): IconBadgeTone {
  if (isRoomInitializing(data)) {
    return "off";
  }
  if (_isQuietGatewayOffline(data, layout)) {
    return "off";
  }
  if (_hasRoomErrorState(data)) {
    return "error";
  }
  if (data.frost_protection_active === true) {
    return "info";
  }
  if (data.intensive_active === true) {
    return "intensive";
  }
  if (
    data.external_override_active === true ||
    isTerminalWriteIssue(data.write_status) ||
    data.filter_change_due === true ||
    data.alerts.some((a) => a.severity === "warning")
  ) {
    return "warn";
  }
  if (isRoomStopped(data)) {
    return "off";
  }
  return "fan";
}

/**
 * Derive the effective airflow (`m³/h`) driving room fan-icon rotation.
 *
 * Strictly uses fresh measured airflow at rest (never fabricating motion for
 * stale/missing readings), falling back to committed/pending targets only while
 * a write is in flight, and aggregating asymmetric/cross-vent sides via `max`.
 */
export function effectiveFanAirflow(
  data: RoomOverviewPayload,
  hasCommittedTarget = false,
): number | null {
  if (_hasRoomErrorState(data) || data.frost_protection_active === true || isRoomStopped(data)) {
    return null;
  }
  const useTarget = data.level_source === "pending" || hasCommittedTarget;
  const supply = useTarget
    ? (_finiteNonNegative(data.supply_level) ?? _finiteNonNegative(data.supply_measured))
    : _finiteNonNegative(data.supply_measured);
  const extract = useTarget
    ? (_finiteNonNegative(data.extract_level) ?? _finiteNonNegative(data.extract_measured))
    : _finiteNonNegative(data.extract_measured);
  if (supply !== null && extract !== null) {
    return Math.max(supply, extract);
  }
  return supply ?? extract;
}

/**
 * Compute the room card fan icon and continuous WAAPI playback rate.
 *
 * Uses the symmetric `mdi:fan` rotor whenever air is actively moving across any
 * normal or sensor-controlled mode (while the mode pill conveys mode identity),
 * falling back to static mode/alert glyphs when stopped, idling, or in fault/frost.
 */
export function computeRoomFanVisual(
  data: RoomOverviewPayload,
  hasCommittedTarget = false,
  layout: RoomCardLayout = "full",
): RoomFanVisual {
  if (isRoomInitializing(data)) {
    return { icon: "mdi:progress-clock", playbackRate: 0 };
  }
  if (_isQuietGatewayOffline(data, layout)) {
    return { icon: "mdi:lan-disconnect", playbackRate: 0 };
  }
  if (_hasRoomErrorState(data)) {
    return { icon: "mdi:fan-alert", playbackRate: 0 };
  }
  if (data.frost_protection_active === true) {
    return { icon: "mdi:snowflake-alert", playbackRate: 0 };
  }
  if (isRoomStopped(data)) {
    return { icon: "mdi:fan-off", playbackRate: 0 };
  }
  const flow = effectiveFanAirflow(data, hasCommittedTarget);
  const playbackRate = fanPlaybackRate(flow, data.max_airflow);
  if (playbackRate > 0) {
    return { icon: "mdi:fan", playbackRate };
  }
  if (data.intensive_active) {
    return { icon: "mdi:fan-plus", playbackRate: 0 };
  }
  if (isAutomatedOperationMode(data.operation_mode)) {
    return { icon: "mdi:fan-auto", playbackRate: 0 };
  }
  return { icon: "mdi:fan", playbackRate: 0 };
}

/** Derive the compact mode pill shown in the room card header. */
export function computeModeBadge(
  data: RoomOverviewPayload,
  common: CommonLabels,
  layout: RoomCardLayout = "full",
): ModeBadgeInfo {
  if (!isRoomEffectivelyAvailable(data)) {
    if (data.gateway_connected === false) {
      return {
        label: common.gateway_offline,
        tone: layout === "full" ? "error" : "neutral",
        icon: "mdi:lan-disconnect",
      };
    }
    if (isRoomInitializing(data)) {
      return {
        label: common.initializing,
        tone: "neutral",
        icon: "mdi:progress-clock",
      };
    }
    return { label: common.unavailable, tone: "error", icon: "mdi:lan-disconnect" };
  }
  if (data.intensive_active) {
    return { label: common.intensive, tone: "intensive", icon: "mdi:fan-plus" };
  }
  if (data.external_override_active) {
    return {
      label: common.external_override,
      tone: "warn",
      icon: "mdi:electric-switch-closed",
    };
  }
  switch (data.operation_mode?.trim()) {
    case "humidity_control":
      return { label: common.humidity, tone: "info", icon: "mdi:water-percent" };
    case "co2_control":
      return { label: common.co2, tone: "info", icon: "mdi:molecule-co2" };
    case "automatic":
      return { label: common.mode_automatic, tone: "info", icon: "mdi:fan-auto" };
    case "interval":
      return { label: common.mode_interval, tone: "info", icon: "mdi:timer-sync-outline" };
    case "temperature_program":
      return {
        label: common.mode_temperature_program,
        tone: "info",
        icon: "mdi:thermometer-auto",
      };
    case "night_ventilation":
      return { label: common.mode_night_ventilation, tone: "info", icon: "mdi:weather-night" };
    case "unbalanced":
      return { label: common.mode_unbalanced, tone: "info", icon: "mdi:swap-horizontal" };
    case "off":
      return { label: common.mode_off, tone: "neutral", icon: "mdi:power" };
    default: {
      const { supply, extract, known } = effectiveTargetPair(data);
      if (supply === null && extract === null) {
        return { label: common.unknown, tone: "neutral", icon: "mdi:help-circle-outline" };
      }
      if (known && supply === 0 && extract === 0) {
        return { label: common.mode_off, tone: "neutral", icon: "mdi:power" };
      }
      if (known && supply !== extract) {
        return { label: common.mode_unbalanced, tone: "info", icon: "mdi:swap-horizontal" };
      }
      return { label: common.mode_manual, tone: "neutral", icon: "mdi:fan" };
    }
  }
}

/** Return true for short-lived write statuses rendered inline in the hero (0 px layout shift). */
export function isTransientWriteStatus(status: WriteStatusKind | null | undefined): boolean {
  return status === "pending" || status === "confirmed";
}

/**
 * Duration (ms) after a confirmed write during which transient divergence between
 * the new target and lagging measured airflow (fan ramp-up + 868 MHz RF poll)
 * is suppressed so the measured-flow note never flickers after slider/preset writes.
 */
export const POST_WRITE_RAMP_GRACE_MS = 30_000;

const _MAX_FUTURE_WRITE_SKEW_MS = 60_000;

/**
 * Return remaining ramp-up grace time in ms after a confirmed write, or `0`
 * when no recent confirmed write is within the grace window.
 */
export function postWriteRampGraceRemainingMs(data: RoomOverviewPayload, nowMs: number): number {
  if (data.write_status !== "confirmed" || !data.write_status_at) return 0;
  const writeAtMs = Date.parse(data.write_status_at);
  if (!Number.isFinite(writeAtMs) || !Number.isFinite(nowMs)) return 0;
  const elapsed = nowMs - writeAtMs;
  if (elapsed < -_MAX_FUTURE_WRITE_SKEW_MS) return 0;
  const remaining = POST_WRITE_RAMP_GRACE_MS - Math.max(0, elapsed);
  return Math.max(0, remaining);
}

/**
 * Return the rounded measured airflow for a single direction when it diverges
 * from that direction's active target by >= 2 m³/h (ramp, frost, or lag).
 */
export function computeSideMeasuredDivergence(
  data: RoomOverviewPayload,
  sideTarget: number | null,
  sideMeasured: number | null | undefined,
  headlineMode: RoomHeadline["mode"],
  isPreviewing: boolean,
  hasInlineWriteBadge: boolean,
): number | null {
  if (
    !isRoomEffectivelyAvailable(data) ||
    isPreviewing ||
    hasInlineWriteBadge ||
    headlineMode === "pending_balanced" ||
    data.level_source === "measured"
  ) {
    return null;
  }
  const measured = _finiteRoundedNonNegative(sideMeasured);
  const target = finiteNumber(sideTarget);
  if (measured === null || target === null) return null;
  return Math.abs(measured - target) >= _MEASURED_MISMATCH_MIN_DELTA ? measured : null;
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
    !isRoomEffectivelyAvailable(data) ||
    isPreviewing ||
    headlineMode === "pending_balanced" ||
    data.level_source === "measured"
  ) {
    return null;
  }
  const measuredSupply = _finiteRoundedNonNegative(data.supply_measured);
  const measuredExtract = _finiteRoundedNonNegative(data.extract_measured);
  const targetSupply = finiteNumber(target.supply);
  const targetExtract = finiteNumber(target.extract);

  const asymmetricMeasured =
    measuredSupply !== null &&
    measuredExtract !== null &&
    Math.abs(measuredSupply - measuredExtract) >= _MEASURED_MISMATCH_MIN_DELTA;
  const isSplit = splitMode || targetSupply !== targetExtract || asymmetricMeasured;
  if (!isSplit) {
    const measuredAvg =
      measuredSupply !== null && measuredExtract !== null
        ? Math.round((measuredSupply + measuredExtract) / 2)
        : (measuredSupply ?? measuredExtract);
    if (measuredAvg === null || targetSupply === null) return null;
    return Math.abs(measuredAvg - targetSupply) >= _MEASURED_MISMATCH_MIN_DELTA
      ? String(measuredAvg)
      : null;
  }
  const supplyDiff =
    measuredSupply !== null &&
    targetSupply !== null &&
    Math.abs(measuredSupply - targetSupply) >= _MEASURED_MISMATCH_MIN_DELTA;
  const extractDiff =
    measuredExtract !== null &&
    targetExtract !== null &&
    Math.abs(measuredExtract - targetExtract) >= _MEASURED_MISMATCH_MIN_DELTA;
  if (!supplyDiff && !extractDiff) return null;
  const s = measuredSupply !== null ? String(measuredSupply) : "—";
  const e = measuredExtract !== null ? String(measuredExtract) : "—";
  return `${s}/${e}`;
}

/**
 * Format the compact measured-airflow value string (e.g. `"28"` or `"28/50"`)
 * whenever either side or the overall mismatch diverges from target.
 */
export function computeMeasuredSummaryValue(
  data: RoomOverviewPayload,
  actualMismatch: string | null,
  supplyDivergence: number | null,
  extractDivergence: number | null,
): string | null {
  if (actualMismatch !== null) {
    return actualMismatch;
  }
  if (supplyDivergence === null && extractDivergence === null) {
    return null;
  }
  const measuredSupply = _finiteRoundedNonNegative(data.supply_measured);
  const measuredExtract = _finiteRoundedNonNegative(data.extract_measured);
  if (measuredSupply !== null && measuredExtract !== null && measuredSupply === measuredExtract) {
    return String(measuredSupply);
  }
  const s = measuredSupply !== null ? String(measuredSupply) : "—";
  const e = measuredExtract !== null ? String(measuredExtract) : "—";
  return `${s}/${e}`;
}

/** Compute the hero airflow display in native `m³/h`. */
export function computeAirflowHeadline(
  data: RoomOverviewPayload,
  preview: Readonly<{ supply: number | null; extract: number | null }>,
  splitMode: boolean,
  common: CommonLabels,
): RoomHeadline {
  if (!isRoomEffectivelyAvailable(data)) {
    return {
      mode: "unavailable",
      primary: "—",
      secondary: common.m3h_unit,
      supplyText: null,
      extractText: null,
      supplyValue: null,
      extractValue: null,
      balanceDelta: null,
    };
  }
  const target = effectiveTargetPair(data);
  const rawPreviewSupply = finiteNumber(preview.supply);
  const rawPreviewExtract = finiteNumber(preview.extract);
  const previewSupply =
    rawPreviewSupply !== null ? clampAirflow(rawPreviewSupply, data.max_airflow) : null;
  const previewExtract =
    rawPreviewExtract !== null ? clampAirflow(rawPreviewExtract, data.max_airflow) : null;
  const activeSupply = previewSupply ?? target.supply;
  const activeExtract = previewExtract ?? target.extract;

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
    // Keep the balance delta anchored to the settled target while dragging so
    // the chip does not strobe through every 1 m³/h intermediate pixel.
    const settledDelta =
      target.supply !== null && target.extract !== null ? target.supply - target.extract : null;
    const balanceDelta =
      settledDelta === null
        ? null
        : settledDelta === 0
          ? common.balanced
          : formatAirflow(settledDelta, true);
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
    previewSupply === null &&
    previewExtract === null &&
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
  return computeWriteStatusBadge(status, detail, common, { showConfirmed });
}

type FilterStatus =
  | { readonly kind: "error" }
  | { readonly kind: "warn"; readonly days: number }
  | { readonly kind: "neutral" };

function _classifyFilterStatus(days: number | null, due: boolean | null): FilterStatus {
  if (due) return { kind: "error" };
  const finite = finiteNumber(days);
  if (finite !== null) {
    const rounded = Math.round(finite);
    if (rounded <= 0) return { kind: "error" };
    if (rounded <= _FILTER_WARN_DAYS) return { kind: "warn", days: rounded };
  }
  return { kind: "neutral" };
}

/** Filter remaining-days tone (`due` or `<= 0 d` -> `error`, `1..30 d` -> `warn`, else `neutral`). */
export function filterChipTone(days: number | null, due: boolean | null): ChipTone {
  return _classifyFilterStatus(days, due).kind;
}

/** Localized explanation when HRV efficiency is unavailable. */
export function hrvStatusTooltip(
  status: HeatRecoveryStatusKind | null,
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

/**
 * Resolve selectable automated operating-mode options (excluding `"inactive"`)
 * from `operation_mode_options`, falling back safely to `sensor_control_options`.
 */
export function resolveModeMenuOptions(
  data: Pick<RoomOverviewPayload, "operation_mode_options" | "sensor_control_options">,
): string[] {
  const raw =
    data.operation_mode_options.length > 0
      ? data.operation_mode_options
      : data.sensor_control_options;
  const seen = new Set<string>();
  const activeOptions: string[] = [];
  for (const entry of raw) {
    const opt = typeof entry === "string" ? entry.trim() : "";
    if (!opt || opt === "inactive" || seen.has(opt)) continue;
    seen.add(opt);
    activeOptions.push(opt);
  }
  return activeOptions;
}

/** Localized menu label for any active `operation_mode` option (sensor mode or app program). */
export function operationModeOptionLabel(option: string, common: CommonLabels): string {
  switch (option) {
    case "humidity_control":
      return common.humidity;
    case "co2_control":
      return common.co2;
    case "automatic":
      return common.mode_automatic;
    case "interval":
      return common.mode_interval;
    case "temperature_program":
      return common.mode_temperature_program;
    case "night_ventilation":
      return common.mode_night_ventilation;
    default:
      return option;
  }
}

/** MDI icon corresponding to any active `operation_mode` option (sensor mode or app program). */
export function operationModeOptionIcon(option: string): string {
  switch (option) {
    case "humidity_control":
      return "mdi:water-percent";
    case "co2_control":
      return "mdi:molecule-co2";
    case "automatic":
      return "mdi:fan-auto";
    case "interval":
      return "mdi:timer-sync-outline";
    case "temperature_program":
      return "mdi:thermometer-auto";
    case "night_ventilation":
      return "mdi:weather-night";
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

/** Format the synced airflow sub-label (`e.g. "30 m³/h"`) for a quick-mode preset, or `null` when unsynced. */
export function presetAirflowMeta(
  option: string,
  data: Pick<
    RoomOverviewPayload,
    "preset_low_airflow" | "preset_medium_airflow" | "preset_high_airflow"
  >,
  common: CommonLabels,
): string | null {
  let raw: number | null | undefined;
  switch (option) {
    case "low":
      raw = data.preset_low_airflow;
      break;
    case "medium":
      raw = data.preset_medium_airflow;
      break;
    case "high":
      raw = data.preset_high_airflow;
      break;
    default:
      return null;
  }
  const airflow = _finiteRoundedNonNegative(raw);
  if (airflow === null) return null;
  return `${airflow}\u00a0${common.m3h_unit}`;
}

/** Format the synced airflow (+ duration) sub-label for the Intensive pill, or `null` when unsynced. */
export function intensivePresetMeta(
  data: Pick<RoomOverviewPayload, "preset_intensive_airflow" | "preset_intensive_duration">,
  room: RoomLabels,
  common: CommonLabels,
): string | null {
  const airflow = _finiteRoundedNonNegative(data.preset_intensive_airflow);
  if (airflow === null) return null;
  const duration = _finiteRoundedNonNegative(data.preset_intensive_duration);
  if (duration !== null && duration > 0) {
    return interpolateTemplate(room.preset_intensive_meta, { airflow, duration });
  }
  return `${airflow}\u00a0${common.m3h_unit}`;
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

/** Return true when the unified room mode/preset/schedule dropdown has at least one section. */
export function hasUnifiedModeMenu(
  data: Pick<RoomOverviewPayload, "preset_options">,
  modeMenuOptions: readonly string[],
  timeProgramEntity: string | undefined,
): boolean {
  return data.preset_options.length > 0 || modeMenuOptions.length > 0 || Boolean(timeProgramEntity);
}

/** Return the active quick-mode preset (`low` / `medium` / `high`) when balanced manual preset matches, else `null`. */
export function resolveActivePreset(
  data: Pick<
    RoomOverviewPayload,
    "preset_options" | "preset_mode" | "intensive_active" | "external_override_active"
  >,
  target: EffectiveTargetPair,
  effectiveAvailable: boolean,
  isStopped: boolean,
  isAutomatedMode: boolean,
): string | null {
  if (
    !effectiveAvailable ||
    isStopped ||
    isAutomatedMode ||
    data.intensive_active ||
    data.external_override_active === true
  ) {
    return null;
  }
  if (target.known && target.supply !== target.extract) {
    return null;
  }
  const preset = data.preset_mode?.trim();
  if (!preset || !data.preset_options.includes(preset)) {
    return null;
  }
  return preset;
}

/** Compute the closed-state icon, label, metadata, and tone for the unified room mode/preset trigger. */
export function computeUnifiedTriggerInfo(
  data: RoomOverviewPayload,
  target: EffectiveTargetPair,
  effectiveAvailable: boolean,
  isStopped: boolean,
  isAutomatedMode: boolean,
  modeBadge: ModeBadgeInfo,
  common: CommonLabels,
): UnifiedTriggerInfo {
  if (!effectiveAvailable) {
    return {
      icon: "mdi:tune-variant",
      label: common.operation_mode,
      meta: null,
      tone: "neutral",
      isPresetActive: false,
    };
  }
  if (data.external_override_active === true) {
    return {
      icon: "mdi:electric-switch-closed",
      label: common.external_override,
      meta: null,
      tone: "warn",
      isPresetActive: false,
    };
  }
  if (isAutomatedMode) {
    return {
      icon: modeBadge.icon,
      label: modeBadge.label,
      meta: null,
      tone: "info",
      isPresetActive: false,
    };
  }
  const activePreset = resolveActivePreset(
    data,
    target,
    effectiveAvailable,
    isStopped,
    isAutomatedMode,
  );
  if (activePreset !== null) {
    return {
      icon: presetOptionIcon(activePreset),
      label: presetOptionLabel(activePreset, common),
      meta: presetAirflowMeta(activePreset, data, common),
      tone: "neutral",
      isPresetActive: true,
    };
  }
  if (isStopped) {
    return {
      icon: "mdi:power",
      label: common.mode_off,
      meta: null,
      tone: "neutral",
      isPresetActive: false,
    };
  }
  if (
    (target.known && target.supply !== target.extract) ||
    data.operation_mode?.trim() === "unbalanced"
  ) {
    return {
      icon: "mdi:swap-horizontal",
      label: common.mode_unbalanced,
      meta: null,
      tone: "info",
      isPresetActive: false,
    };
  }
  if (target.supply === null && target.extract === null && !data.intensive_active) {
    return {
      icon: "mdi:help-circle-outline",
      label: common.unknown,
      meta: null,
      tone: "neutral",
      isPresetActive: false,
    };
  }
  return {
    icon: "mdi:fan",
    label: common.mode_manual,
    meta: null,
    tone: "neutral",
    isPresetActive: false,
  };
}

/** Build a localized dehumidification tooltip with absolute humidity numbers if available. */
export function formatDehumidifyTooltip(
  data: RoomOverviewPayload,
  lang: string,
  template: string,
): string {
  return formatDehumTooltip(
    data.dehumidification_possible,
    data.absolute_humidity_supply_air,
    data.absolute_humidity_extract_air,
    lang,
    template,
  );
}

/** Map room mold-risk status to the semantic humidity KPI tone (shared by full, compact, and tile layouts). */
export function humidityMoldTone(
  moldRisk: MoldRiskLevel | null | undefined,
  extractAirMoving?: boolean | null,
): ChipTone {
  if (moldRisk === "elevated") return "warn";
  if (moldRisk === "high") {
    return extractAirMoving === false ? "warn" : "error";
  }
  return "neutral";
}

/** Format a compact inline dew-point string (`DP 15.6 °C` / `TP 15,6 °C`), or `null` when unavailable. */
export function formatDewPointShort(
  dewPointC: number | null | undefined,
  room: RoomLabels,
  lang: string,
  tempUnit: string | null | undefined = "°C",
): string | null {
  const dewPoint = finiteNumber(dewPointC);
  if (dewPoint === null) return null;
  return room.dew_point_short.replaceAll("{value}", formatTemperature(dewPoint, 1, lang, tempUnit));
}

/** Enrich an optional humidity KPI tooltip with the formatted extract-air dew point. */
export function formatHumidityKpiTooltip(
  dewPointC: number | null | undefined,
  room: RoomLabels,
  lang: string,
  tempUnit: string | null | undefined = "°C",
  existingTooltip?: string | null,
): string | null {
  const base = existingTooltip?.trim() || "";
  const dewPoint = finiteNumber(dewPointC);
  const dewText =
    dewPoint !== null
      ? room.dew_point_label.replaceAll("{value}", formatTemperature(dewPoint, 1, lang, tempUnit))
      : "";
  if (base && dewText) return `${base}${formatDashSep(lang)}${dewText}`;
  return base || dewText || null;
}

/**
 * Build the calm mold-risk indicator chip and concise orientation tooltip for `elevated`
 * or `high` states while the room is online, or `null` when risk is `low`, unknown, or offline.
 */
export function computeMoldRiskChip(
  data: RoomOverviewPayload,
  room: RoomLabels,
  lang: string,
  tempUnit: string | null | undefined = "°C",
): MoldRiskChipInfo | null {
  if (
    !isRoomEffectivelyAvailable(data) ||
    (data.mold_risk !== "elevated" && data.mold_risk !== "high")
  ) {
    return null;
  }
  const stopped = data.mold_risk_extract_air_moving === false;
  const tone: ChipTone = humidityMoldTone(data.mold_risk, data.mold_risk_extract_air_moving);
  const baseLabel = data.mold_risk === "high" ? room.mold_risk_high : room.mold_risk_elevated;
  const label = stopped
    ? room.mold_risk_stopped_suffix.replaceAll("{label}", baseLabel)
    : baseLabel;
  const dewPointText = formatTemperature(data.dew_point_extract_air, 1, lang, tempUnit);
  const surfaceRh = finiteNumber(data.mold_risk_surface_rh);
  const marginK = finiteNumber(data.mold_risk_dew_point_margin_k);

  let mainTip: string;
  if (data.mold_risk_basis === "surface_temperature" && surfaceRh !== null && marginK !== null) {
    mainTip = interpolateTemplate(room.mold_risk_tooltip_surface, {
      surface_rh: formatPercent(surfaceRh, 0, lang),
      margin: formatDecimal(marginK, 1, lang),
      dew_point: dewPointText,
    });
  } else {
    mainTip = interpolateTemplate(room.mold_risk_tooltip_extract, {
      rh: formatPercent(data.humidity_extract_air, 0, lang),
      dew_point: dewPointText,
    });
  }

  const tooltip = stopped ? `${mainTip} ${room.mold_risk_tooltip_stopped}` : mainTip;

  return {
    level: data.mold_risk,
    label,
    tone,
    stopped,
    icon: "mdi:water-alert-outline",
    tooltip,
  };
}

/**
 * Format the optional labeled air change rate metric (`h⁻¹`) and room-volume tooltip
 * when a finite positive rate is present on an online, running room, or `null` when
 * stopped, offline, zero, or unavailable.
 */
export function computeAirChangeRateChip(
  data: RoomOverviewPayload,
  room: RoomLabels,
  lang: string,
): AirChangeRateChipInfo | null {
  if (!isRoomEffectivelyAvailable(data) || isRoomStopped(data)) return null;
  const rate = _finiteNonNegative(data.air_change_rate);
  if (rate === null || rate <= 0) return null;
  const rateText = formatDecimal(rate, 2, lang);
  const label = room.air_change_rate_label.replaceAll("{rate}", rateText);
  const volume = _finiteNonNegative(data.room_volume_m3);
  const tooltip =
    volume !== null && volume > 0
      ? interpolateTemplate(room.air_change_rate_tooltip, {
          rate: rateText,
          volume: Number.isInteger(volume)
            ? formatDecimal(volume, 0, lang)
            : formatDecimal(volume, 1, lang),
        })
      : null;
  return {
    heading: room.air_change_rate_heading,
    label,
    icon: "mdi:weather-windy",
    tooltip,
  };
}

/** Remove redundant single-room `{unit}: ` prefix from alert titles shown inside that room's card. */
export function stripUnitAlertPrefix(title: string, unitName: string): string {
  const cleanName = unitName.trim();
  if (!cleanName) return title;
  const prefix = `${cleanName}: `;
  return title.startsWith(prefix) ? title.slice(prefix.length) : title;
}

function _tileAlertSeverityRank(severity: TileAlertInfo["severity"]): number {
  if (severity === "error") return 0;
  if (severity === "warn") return 1;
  return 2;
}

function _alertIcon(alert: AlertItemPayload): string {
  if (alert.severity === "error") return "mdi:alert-circle-outline";
  if (alert.code === "unit_frost") return "mdi:snowflake-alert";
  if (alert.code === "unit_filter") return "mdi:air-filter";
  return alert.severity === "warning" ? "mdi:alert-outline" : "mdi:information-outline";
}

/** Summarize active room alerts, write failures, and soon-due filters into one compact tile badge. */
export function computeTileAlert(
  data: RoomOverviewPayload,
  room: RoomLabels,
  common: CommonLabels,
  writeBadge: RoomWriteBadge | null,
): TileAlertInfo | null {
  const issues: Array<{
    readonly severity: TileAlertInfo["severity"];
    readonly icon: string;
    readonly text: string;
    readonly entityId: string | null;
  }> = [];

  for (const alert of data.alerts) {
    if (alert.code === "unit_offline") continue;
    const severity: TileAlertInfo["severity"] =
      alert.severity === "error" ? "error" : alert.severity === "warning" ? "warn" : "info";
    issues.push({
      severity,
      icon: _alertIcon(alert),
      text: stripUnitAlertPrefix(alert.title, data.name),
      entityId: alert.entity_id,
    });
  }

  if (writeBadge && isTerminalWriteIssue(writeBadge.status)) {
    const severity: TileAlertInfo["severity"] = writeBadge.status === "failed" ? "error" : "warn";
    const text = writeBadge.detail ? `${writeBadge.label}: ${writeBadge.detail}` : writeBadge.label;
    const entityId = data.entities.supply_level ?? data.entities.extract_level ?? null;
    issues.push({ severity, icon: writeBadge.icon, text, entityId });
  }

  const hasFilterAlert = data.alerts.some((a) => a.code === "unit_filter");
  if (!hasFilterAlert) {
    const filterStatus = _classifyFilterStatus(
      data.days_until_filter_change,
      data.filter_change_due,
    );
    if (filterStatus.kind !== "neutral") {
      const entityId =
        data.entities.days_until_filter_change ?? data.entities.filter_change_due ?? null;
      issues.push({
        severity: filterStatus.kind,
        icon: "mdi:air-filter",
        text:
          filterStatus.kind === "error"
            ? room.filter_due
            : common.filter_days.replaceAll("{days}", String(filterStatus.days)),
        entityId,
      });
    }
  }

  if (issues.length === 0) return null;

  issues.sort((a, b) => _tileAlertSeverityRank(a.severity) - _tileAlertSeverityRank(b.severity));
  const primary = issues[0];
  const entityId = issues.find((i) => i.entityId !== null)?.entityId ?? null;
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
  tempUnit: string | null | undefined = "°C",
  room?: RoomLabels,
): TileKpiItem[] {
  if (kpiMode === "none") return [];

  const items: TileKpiItem[] = [];
  const includeClimate = kpiMode === "all" || kpiMode === "overview";

  const roomTemp = finiteNumber(data.extract_air_temperature);
  if (includeClimate && roomTemp !== null) {
    items.push({
      key: "room_temp",
      icon: "mdi:home-thermometer-outline",
      label: common.room,
      value: formatTemperature(roomTemp, 1, lang, tempUnit),
      entityId: data.entities.extract_air_temperature,
      tone: "neutral",
    });
  }

  const humidity = finiteNumber(data.humidity_extract_air);
  if (includeClimate && data.supports_humidity && humidity !== null) {
    const humTone = isRoomEffectivelyAvailable(data)
      ? humidityMoldTone(data.mold_risk, data.mold_risk_extract_air_moving)
      : "neutral";
    const humSrStatus =
      humTone !== "neutral" && room
        ? data.mold_risk === "high"
          ? room.mold_risk_high
          : room.mold_risk_elevated
        : undefined;
    items.push({
      key: "humidity",
      icon: humTone !== "neutral" ? "mdi:water-alert-outline" : "mdi:water-percent",
      label: common.humidity,
      value: formatPercent(humidity, 0, lang),
      entityId: data.entities.humidity_extract_air,
      tone: humTone,
      ...(humSrStatus ? { srStatus: humSrStatus } : {}),
    });
  }

  const co2Val = _finiteRoundedNonNegative(data.co2_extract_air);
  if (data.supports_co2 && co2Val !== null) {
    items.push({
      key: "co2",
      icon: "mdi:molecule-co2",
      label: common.co2,
      value: `${co2Val}\u00a0ppm`,
      entityId: data.entities.co2_extract_air,
      tone: co2ChipTone(co2Val),
    });
  }

  const supplyVoc = _finiteRoundedNonNegative(data.voc_supply_air);
  const vocVal = supplyVoc ?? _finiteRoundedNonNegative(data.voc_extract_air);
  const vocEnt = supplyVoc !== null ? data.entities.voc_supply_air : data.entities.voc_extract_air;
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

  return items;
}
