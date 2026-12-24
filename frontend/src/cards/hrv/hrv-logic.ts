/**
 * Pure domain/presentation helpers for `custom:meltem-heat-recovery-card`.
 */

import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { HrvCardI18nKey } from "../../generated/i18n/hrv.ts";
import type { RoomOverviewPayload } from "../../generated/ws_types.ts";
import {
  formatDecimal,
  formatPercent,
  formatSignedDecimal,
  formatSignedTemperatureDelta,
  formatTemperature,
} from "../../shared/format.ts";
import type { CardTone, ChipTone } from "../shared.ts";

export interface HrvCardConfig {
  type?: string;
  unit?: string;
  entity?: string;
  show_header?: boolean;
  show_unit_badge?: boolean;
  room_navigation_enabled?: boolean;
  chart_sync_enabled?: boolean;
  language?: string;
}

export type HrvFlowMode =
  "balanced" | "unbalanced" | "supply_only" | "extract_only" | "stopped" | "unavailable";

export type HrvLabels = Readonly<Record<HrvCardI18nKey, string>>;
export type CommonLabels = Readonly<Record<CommonUiI18nKey, string>>;

const _FLOW_DURATION_BUCKETS_S = [2.8, 2.3, 1.8, 1.3, 0.8] as const;

/**
 * Effective live supply/extract airflows used by the schematic.
 *
 * Uses target levels only while a Modbus write is `pending` (matching backend
 * `_unit_live_flows`); otherwise relies strictly on fresh measured readings so
 * stale/missing `flow` telemetry renders honestly as unavailable/idle.
 */
export function schematicAirflows(data: RoomOverviewPayload): {
  supply: number | null;
  extract: number | null;
} {
  if (!data.available) {
    return { supply: null, extract: null };
  }
  if (data.level_source === "pending") {
    return {
      supply: data.supply_level ?? data.supply_measured,
      extract: data.extract_level ?? data.extract_measured,
    };
  }
  return {
    supply: data.supply_measured,
    extract: data.extract_measured,
  };
}

/** Classify current heat-exchanger airflow state honestly. */
export function computeHrvFlowMode(data: RoomOverviewPayload): HrvFlowMode {
  if (!data.available) return "unavailable";
  const { supply, extract } = schematicAirflows(data);
  if (supply === null && extract === null) return "unavailable";
  const s = supply ?? 0;
  const e = extract ?? 0;
  if (s <= 0 && e <= 0) return "stopped";
  if (s > 0 && e <= 0) return "supply_only";
  if (e > 0 && s <= 0) return "extract_only";
  if (s === e) return "balanced";
  return "unbalanced";
}

/** Map flow mode to localized pill label, icon, and semantic tone. */
export function hrvFlowModeBadge(
  mode: HrvFlowMode,
  labels: HrvLabels,
  common: CommonLabels,
  balancedFlow: number | null = null,
  m3hUnit = "",
): { label: string; tone: ChipTone; icon: string } {
  switch (mode) {
    case "balanced": {
      const flowSuffix =
        balancedFlow !== null && Number.isFinite(balancedFlow) && balancedFlow > 0 && m3hUnit
          ? ` · ${balancedFlow}\u00a0${m3hUnit}`
          : "";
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
      return { label: common.unavailable, tone: "error", icon: "mdi:lan-disconnect" };
  }
}

/**
 * Compute quantized flow animation duration in seconds proportional to airflow.
 *
 * Quantizes into 5 speed buckets so minor sensor-control fluctuations do not
 * trigger jarring CSS animation phase jumps. Returns `null` when flow is
 * unknown or zero (stopped duct stays static).
 */
export function flowAnimationDurationSeconds(
  flow: number | null,
  maxAirflow: number,
): number | null {
  if (flow === null || !Number.isFinite(flow) || flow <= 0) return null;
  const cap = Number.isFinite(maxAirflow) && maxAirflow > 0 ? maxAirflow : 100;
  const ratio = Math.min(1, Math.max(0, flow / cap));
  const bucket = Math.min(
    _FLOW_DURATION_BUCKETS_S.length - 1,
    Math.max(0, Math.floor(ratio * (_FLOW_DURATION_BUCKETS_S.length - 1) + 0.5)),
  );
  return _FLOW_DURATION_BUCKETS_S[bucket];
}

/** Sensible temperature delta `ΔT = T_supply − T_outdoor` while supply fan moves air. */
export function computeTempGain(data: RoomOverviewPayload): number | null {
  if (!data.available) return null;
  const { supply } = schematicAirflows(data);
  if (supply === null || !Number.isFinite(supply) || supply <= 0) return null;
  if (
    typeof data.supply_air_temperature !== "number" ||
    !Number.isFinite(data.supply_air_temperature) ||
    typeof data.outdoor_air_temperature !== "number" ||
    !Number.isFinite(data.outdoor_air_temperature)
  ) {
    return null;
  }
  return Math.round((data.supply_air_temperature - data.outdoor_air_temperature) * 10) / 10;
}

/** Comfort delta `T_supply − T_extract` showing how close incoming air is to room temperature. */
export function computeSupplyRoomDelta(data: RoomOverviewPayload): number | null {
  if (!data.available) return null;
  const { supply } = schematicAirflows(data);
  if (supply === null || !Number.isFinite(supply) || supply <= 0) return null;
  if (
    typeof data.supply_air_temperature !== "number" ||
    !Number.isFinite(data.supply_air_temperature) ||
    typeof data.extract_air_temperature !== "number" ||
    !Number.isFinite(data.extract_air_temperature)
  ) {
    return null;
  }
  return Math.round((data.supply_air_temperature - data.extract_air_temperature) * 10) / 10;
}

/** Moisture delta `supply − extract` in `g/m³` (negative = ventilating dries the room). */
export function computeDehumidifyDelta(data: RoomOverviewPayload): number | null {
  if (
    !data.available ||
    typeof data.absolute_humidity_supply_air !== "number" ||
    !Number.isFinite(data.absolute_humidity_supply_air) ||
    typeof data.absolute_humidity_extract_air !== "number" ||
    !Number.isFinite(data.absolute_humidity_extract_air)
  ) {
    return null;
  }
  return (
    Math.round((data.absolute_humidity_supply_air - data.absolute_humidity_extract_air) * 10) / 10
  );
}

/**
 * Outer `<ha-card>` status stripe tone for the heat recovery card.
 *
 * Follows `UI_STYLE_GUIDE.md` §3 and `room-card` conventions: omit the stripe
 * (`green`) during normal balanced/unbalanced operation (including mild-weather
 * `< 2 °C` spread), reserve `blue` for frost protection or one-sided flow,
 * `grey` for stopped/missing flow, and `red` for offline units.
 */
export function computeHrvCardTone(data: RoomOverviewPayload): CardTone {
  if (!data.available) return "red";
  if (data.frost_protection_active === true) return "blue";
  const mode = computeHrvFlowMode(data);
  if (mode === "stopped" || mode === "unavailable") return "grey";
  if (mode === "supply_only" || mode === "extract_only") return "blue";
  return "green";
}

/** Map backend `heat_recovery_status` + unit availability to a clear user-facing tooltip explanation. */
export function hrvExplanationText(
  status: string | null,
  labels: HrvLabels,
  common: CommonLabels,
  available = true,
): string {
  if (!available) return labels.status_unavailable;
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
  status: string | null,
  labels: HrvLabels,
  available = true,
): string {
  if (!available) return "";
  if (status === "temperature_spread_too_small") return labels.core_sub_spread_small;
  if (status === "fans_stopped") return labels.core_sub_stopped;
  return "";
}

/** Format a signed temperature delta (`+15.1\u00a0°C`, `−2.4\u00a0°C`, `0.0\u00a0°C`), or `—` when non-finite. */
export function formatSignedTemp(delta: number, lang: string, unit = "°C"): string {
  return formatSignedTemperatureDelta(delta, 1, lang, unit);
}

/** Format a signed moisture difference (`−3.5`, `+1.2`, `0.0`), or `—` when non-finite. */
export function formatSignedMoisture(delta: number, lang: string): string {
  if (!Number.isFinite(delta)) return "—";
  return formatSignedDecimal(delta, 1, lang);
}

/** Format moisture delta as human-friendly directional copy (`2.1 g/m³ drier`, `0.8 g/m³ moister`). */
export function formatDehumidifyDeltaLabel(delta: number, labels: HrvLabels, lang: string): string {
  if (!Number.isFinite(delta)) return "";
  if (delta < -0.05) {
    return labels.dehumidify_drier.replaceAll("{delta}", formatDecimal(Math.abs(delta), 1, lang));
  }
  if (delta > 0.05) {
    return labels.dehumidify_moister.replaceAll("{delta}", formatDecimal(Math.abs(delta), 1, lang));
  }
  return labels.dehumidify_equal;
}

/** Build a clear screen-reader summary of the 4-airstream exchanger schematic. */
export function buildSchematicAriaLabel(
  data: RoomOverviewPayload,
  labels: HrvLabels,
  lang: string,
  tempUnit = "°C",
): string {
  const fmtTemp = (val: number | null): string => formatTemperature(val, 1, lang, tempUnit);
  const hrv =
    typeof data.heat_recovery_efficiency === "number" &&
    Number.isFinite(data.heat_recovery_efficiency)
      ? formatPercent(data.heat_recovery_efficiency, 0, lang)
      : "—";
  return labels.aria_schematic
    .replaceAll("{outdoor}", fmtTemp(data.outdoor_air_temperature))
    .replaceAll("{supply}", fmtTemp(data.supply_air_temperature))
    .replaceAll("{extract}", fmtTemp(data.extract_air_temperature))
    .replaceAll("{exhaust}", fmtTemp(data.exhaust_temperature))
    .replaceAll("{hrv}", hrv);
}
