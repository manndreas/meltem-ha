/**
 * Pure domain/presentation helpers for `custom:meltem-heat-recovery-card`.
 */

import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { HrvCardI18nKey } from "../../generated/i18n/hrv.ts";
import type { HeatRecoveryStatusKind, RoomOverviewPayload } from "../../generated/ws_types.ts";
import { flowPlaybackRate } from "../../shared/flow_motion.ts";
import {
  formatDecimal,
  formatPercent,
  formatSignedTemperatureDelta,
  formatTemperature,
} from "../../shared/format.ts";
import type { IconBadgeTone } from "../chrome.ts";
import type { CardTone, ChipTone } from "../shared.ts";

export { flowPlaybackRate };

export interface HrvCardConfig {
  readonly type?: string;
  readonly unit?: string;
  readonly entity?: string;
  readonly show_header?: boolean;
  readonly show_unit_badge?: boolean;
  readonly room_navigation_enabled?: boolean;
  readonly chart_sync_enabled?: boolean;
  readonly language?: string;
}

export type HrvFlowMode =
  "balanced" | "unbalanced" | "supply_only" | "extract_only" | "stopped" | "unavailable";

export interface SchematicAirflows {
  readonly supply: number | null;
  readonly extract: number | null;
}

export interface HrvFlowModeBadge {
  readonly label: string;
  readonly tone: ChipTone;
  readonly icon: string;
}

export type HrvLabels = Readonly<Record<HrvCardI18nKey, string>>;
export type CommonLabels = Readonly<Record<CommonUiI18nKey, string>>;

function _finiteNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function _finiteNonNegative(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  return value === 0 ? 0 : value;
}

function _roundTenth(diff: number): number | null {
  const rounded = (Math.sign(diff) * Math.round(Math.abs(diff) * 10)) / 10;
  if (!Number.isFinite(rounded)) return null;
  return rounded === 0 ? 0 : rounded;
}

/**
 * Effective live supply/extract airflows used by the schematic.
 *
 * Uses target levels only while a Modbus write is `pending` (matching backend
 * `unit_live_flows`); otherwise relies strictly on fresh measured readings so
 * stale/missing `flow` telemetry renders honestly as unavailable/idle.
 */
function _isHrvEffectivelyAvailable(data: Readonly<RoomOverviewPayload>): boolean {
  return data.available && data.gateway_connected !== false;
}

export function schematicAirflows(data: Readonly<RoomOverviewPayload>): SchematicAirflows {
  if (!_isHrvEffectivelyAvailable(data)) {
    return { supply: null, extract: null };
  }
  if (data.level_source === "pending") {
    return {
      supply: _finiteNonNegative(data.supply_level) ?? _finiteNonNegative(data.supply_measured),
      extract: _finiteNonNegative(data.extract_level) ?? _finiteNonNegative(data.extract_measured),
    };
  }
  return {
    supply: _finiteNonNegative(data.supply_measured),
    extract: _finiteNonNegative(data.extract_measured),
  };
}

/** Classify current heat-exchanger airflow state honestly without fabricating `0` from `null`. */
export function computeHrvFlowMode(data: Readonly<RoomOverviewPayload>): HrvFlowMode {
  const { supply, extract } = schematicAirflows(data);
  if (supply === null || extract === null) return "unavailable";
  if (supply === 0 && extract === 0) return "stopped";
  if (extract === 0) return "supply_only";
  if (supply === 0) return "extract_only";
  if (supply === extract) return "balanced";
  return "unbalanced";
}

/** Return true when HRV airflow is missing only because the unit or its flow group is still initializing. */
export function isHrvFlowInitializing(data: Readonly<RoomOverviewPayload>): boolean {
  return (
    data.initializing === true &&
    data.gateway_connected !== false &&
    computeHrvFlowMode(data) === "unavailable"
  );
}

/** Map flow mode to localized pill label, icon, and semantic tone. */
export function hrvFlowModeBadge(
  mode: HrvFlowMode,
  labels: HrvLabels,
  common: CommonLabels,
  balancedFlow: number | null = null,
  m3hUnit = "",
  gatewayOffline = false,
  initializing = false,
): HrvFlowModeBadge {
  switch (mode) {
    case "balanced": {
      const roundedFlow =
        balancedFlow !== null && Number.isFinite(balancedFlow) ? Math.round(balancedFlow) : 0;
      const cleanUnit = m3hUnit.trim();
      const flowSuffix = roundedFlow > 0 && cleanUnit ? ` · ${roundedFlow}\u00a0${cleanUnit}` : "";
      return {
        label: `${common.balanced}${flowSuffix}`,
        tone: "ok",
        icon: "mdi:scale-balance",
      };
    }
    case "unbalanced":
      return { label: common.mode_unbalanced, tone: "info", icon: "mdi:scale-unbalanced" };
    case "supply_only":
      return {
        label: labels.state_supply_only,
        tone: "info",
        icon: "mdi:arrow-right-circle-outline",
      };
    case "extract_only":
      return {
        label: labels.state_extract_only,
        tone: "warn",
        icon: "mdi:arrow-left-circle-outline",
      };
    case "stopped":
      return { label: labels.state_stopped, tone: "neutral", icon: "mdi:fan-off" };
    case "unavailable":
      if (gatewayOffline) {
        return { label: common.gateway_offline, tone: "neutral", icon: "mdi:lan-disconnect" };
      }
      if (initializing) {
        return { label: common.initializing, tone: "neutral", icon: "mdi:progress-clock" };
      }
      return { label: common.unavailable, tone: "error", icon: "mdi:lan-disconnect" };
  }
}

function _computeActiveSupplyTempDelta(
  data: Readonly<RoomOverviewPayload>,
  referenceTemp: number | null,
): number | null {
  const { supply } = schematicAirflows(data);
  if (supply === null || supply <= 0) return null;
  const supplyTemp = _finiteNumber(data.supply_air_temperature);
  const refTemp = _finiteNumber(referenceTemp);
  if (supplyTemp === null || refTemp === null) return null;
  return _roundTenth(supplyTemp - refTemp);
}

/** Sensible temperature delta `ΔT = T_supply − T_outdoor` while supply fan moves air. */
export function computeTempGain(data: Readonly<RoomOverviewPayload>): number | null {
  return _computeActiveSupplyTempDelta(data, data.outdoor_air_temperature);
}

/** Comfort delta `T_supply − T_extract` showing how close incoming air is to room temperature. */
export function computeSupplyRoomDelta(data: Readonly<RoomOverviewPayload>): number | null {
  return _computeActiveSupplyTempDelta(data, data.extract_air_temperature);
}

/** Moisture delta `supply − extract` in `g/m³` (negative = ventilating dries the room). */
export function computeDehumidifyDelta(data: Readonly<RoomOverviewPayload>): number | null {
  if (!_isHrvEffectivelyAvailable(data)) return null;
  const supplyAbs = _finiteNonNegative(data.absolute_humidity_supply_air);
  const extractAbs = _finiteNonNegative(data.absolute_humidity_extract_air);
  if (supplyAbs === null || extractAbs === null) return null;
  return _roundTenth(supplyAbs - extractAbs);
}

/**
 * Semantic tone for the heat recovery card status.
 *
 * Returns `green` during normal balanced/unbalanced operation (including
 * mild-weather `< 2 °C` spread), `blue` for frost protection or one-sided flow,
 * `grey` for stopped/missing flow, and `red` for offline units.
 */
export function computeHrvCardTone(data: Readonly<RoomOverviewPayload>): CardTone {
  if (!_isHrvEffectivelyAvailable(data)) {
    return data.gateway_connected === false || data.initializing === true ? "grey" : "red";
  }
  if (data.frost_protection_active === true) return "blue";
  const mode = computeHrvFlowMode(data);
  if (mode === "stopped" || mode === "unavailable") return "grey";
  if (mode === "supply_only" || mode === "extract_only") return "blue";
  return "green";
}

/** Map heat-recovery state to the circular Material 3 header icon-badge tone. */
export function computeHrvBadgeTone(data: Readonly<RoomOverviewPayload>): IconBadgeTone {
  const tone = computeHrvCardTone(data);
  if (tone === "red") return "error";
  if (tone === "blue") return "info";
  if (tone === "grey") return "off";
  return "ok";
}

/** Map backend `heat_recovery_status` + unit availability to a clear user-facing tooltip explanation. */
export function hrvExplanationText(
  status: HeatRecoveryStatusKind | null | undefined,
  labels: HrvLabels,
  common: CommonLabels,
  available = true,
  gatewayOffline = false,
  initializing = false,
): string {
  if (!available) {
    if (gatewayOffline) return labels.status_gateway_offline;
    if (initializing) return common.initializing_detail;
    return labels.status_unavailable;
  }
  switch (status) {
    case "ok":
      return labels.status_ok;
    case "fans_stopped":
      return labels.status_fans_stopped;
    case "temperature_spread_too_small":
      return common.hrv_spread_small;
    default:
      return labels.status_missing;
  }
}

/** Short inline sub-label under `HRV —` so mild-weather or standby states explain themselves immediately. */
export function hrvCoreSubLabel(
  status: HeatRecoveryStatusKind | null | undefined,
  labels: HrvLabels,
  available = true,
): string {
  if (!available) return "";
  if (status === "temperature_spread_too_small") return labels.core_sub_spread_small;
  if (status === "fans_stopped") return labels.core_sub_stopped;
  return "";
}

/** Format a signed temperature delta (`+15.1\u00a0°C`, `−2.4\u00a0°C`, `0.0\u00a0°C`), or `—` when non-finite. */
export function formatSignedTemp(
  delta: number | null | undefined,
  lang: string,
  unit: string | null | undefined = "°C",
): string {
  return formatSignedTemperatureDelta(delta, 1, lang, unit);
}

/** Format moisture delta as human-friendly directional copy (`2.1 g/m³ drier`, `0.8 g/m³ moister`). */
export function formatDehumidifyDeltaLabel(
  delta: number | null | undefined,
  labels: HrvLabels,
  lang: string,
): string {
  if (typeof delta !== "number" || !Number.isFinite(delta)) return "";
  if (delta <= -0.05) {
    return labels.dehumidify_drier.replaceAll("{delta}", formatDecimal(Math.abs(delta), 1, lang));
  }
  if (delta >= 0.05) {
    return labels.dehumidify_moister.replaceAll("{delta}", formatDecimal(Math.abs(delta), 1, lang));
  }
  return labels.dehumidify_equal;
}

/** Build a clear screen-reader summary of the 4-airstream exchanger schematic. */
export function buildSchematicAriaLabel(
  data: Readonly<RoomOverviewPayload>,
  labels: HrvLabels,
  lang: string,
  tempUnit: string | null | undefined = "°C",
): string {
  const fmtTemp = (val: number | null): string => formatTemperature(val, 1, lang, tempUnit);
  const hrv = formatPercent(data.heat_recovery_efficiency, 0, lang);
  return labels.aria_schematic
    .replaceAll("{outdoor}", fmtTemp(data.outdoor_air_temperature))
    .replaceAll("{supply}", fmtTemp(data.supply_air_temperature))
    .replaceAll("{extract}", fmtTemp(data.extract_air_temperature))
    .replaceAll("{exhaust}", fmtTemp(data.exhaust_temperature))
    .replaceAll("{hrv}", hrv);
}
