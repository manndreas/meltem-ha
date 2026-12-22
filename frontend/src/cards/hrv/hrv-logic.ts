/**
 * Pure domain/presentation helpers for `custom:meltem-heat-recovery-card`.
 */

import type { CommonUiI18nKey, HrvCardI18nKey } from "../../generated/card_i18n.ts";
import type { RoomOverviewPayload } from "../../generated/ws_types.ts";
import { formatDecimal } from "../../shared/format.ts";
import type { CardTone, ChipTone } from "../room/room-logic.ts";

export interface HrvCardConfig {
  type?: string;
  unit?: string;
  entity?: string;
  show_header?: boolean;
  show_unit_badge?: boolean;
  language?: string;
}

export type HrvFlowMode =
  "balanced" | "unbalanced" | "supply_only" | "extract_only" | "stopped" | "unavailable";

export type HrvLabels = Readonly<Record<HrvCardI18nKey, string>>;
export type CommonLabels = Readonly<Record<CommonUiI18nKey, string>>;

/** Effective live supply/extract airflows used by the schematic (measured preferred). */
export function schematicAirflows(data: RoomOverviewPayload): {
  supply: number | null;
  extract: number | null;
} {
  if (!data.available) {
    return { supply: null, extract: null };
  }
  return {
    supply: data.supply_measured ?? data.supply_level,
    extract: data.extract_measured ?? data.extract_level,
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
): { label: string; tone: ChipTone; icon: string } {
  switch (mode) {
    case "balanced":
      return { label: labels.state_balanced, tone: "ok", icon: "mdi:scale-balance" };
    case "unbalanced":
      return { label: labels.state_unbalanced, tone: "info", icon: "mdi:scale-unbalanced" };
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
 * Compute flow animation duration in seconds proportional to airflow.
 *
 * Returns `null` when flow is unknown or zero (stopped duct stays static).
 */
export function flowAnimationDurationSeconds(
  flow: number | null,
  maxAirflow: number,
): number | null {
  if (flow === null || !Number.isFinite(flow) || flow <= 0) return null;
  const cap = Number.isFinite(maxAirflow) && maxAirflow > 0 ? maxAirflow : 100;
  const ratio = Math.min(1, Math.max(0.1, flow / cap));
  return Number((3.2 - ratio * 2.4).toFixed(2));
}

/** Sensible temperature gain `ΔT = T_supply − T_outdoor` while supply fan moves air. */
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

/** Moisture delta `supply − extract` in `g/m³` (negative = ventilating dries the room). */
export function computeDehumidifyDelta(data: RoomOverviewPayload): number | null {
  if (
    !data.available ||
    data.absolute_humidity_supply_air === null ||
    data.absolute_humidity_extract_air === null
  ) {
    return null;
  }
  return (
    Math.round((data.absolute_humidity_supply_air - data.absolute_humidity_extract_air) * 10) / 10
  );
}

/** Outer `<ha-card>` status stripe tone for the heat recovery card. */
export function computeHrvCardTone(data: RoomOverviewPayload): CardTone {
  if (!data.available) return "grey";
  if (data.frost_protection_active === true) return "amber";
  const mode = computeHrvFlowMode(data);
  if (mode === "stopped") return "grey";
  if (data.heat_recovery_efficiency !== null) {
    return data.heat_recovery_efficiency >= 70 ? "green" : "blue";
  }
  return "blue";
}

/** Map backend `heat_recovery_status` to a clear user-facing tooltip explanation. */
export function hrvExplanationText(status: string | null, labels: HrvLabels): string {
  switch (status) {
    case "ok":
      return labels.status_ok;
    case "fans_stopped":
      return labels.status_fans_stopped;
    case "temperature_spread_too_small":
      return labels.status_spread_small;
    default:
      return labels.status_missing;
  }
}

/** Format a signed temperature delta (`+15.1 °C`, `−2.4 °C`, `0.0 °C`). */
export function formatSignedTemp(delta: number, lang: string): string {
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
  return `${sign}${formatDecimal(Math.abs(delta), 1, lang)} °C`;
}

/** Format a signed moisture difference (`−3.5 g/m³`, `+1.2 g/m³`). */
export function formatSignedMoisture(delta: number, lang: string): string {
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
  return `${sign}${formatDecimal(Math.abs(delta), 1, lang)}`;
}

/** Build a clear screen-reader summary of the 4-airstream exchanger schematic. */
export function buildSchematicAriaLabel(
  data: RoomOverviewPayload,
  labels: HrvLabels,
  lang: string,
): string {
  const fmtTemp = (val: number | null): string =>
    val !== null ? `${formatDecimal(val, 1, lang)} °C` : "—";
  const hrv =
    data.heat_recovery_efficiency !== null
      ? `${formatDecimal(data.heat_recovery_efficiency, 0, lang)} %`
      : "—";
  return labels.aria_schematic
    .replaceAll("{outdoor}", fmtTemp(data.outdoor_air_temperature))
    .replaceAll("{supply}", fmtTemp(data.supply_air_temperature))
    .replaceAll("{extract}", fmtTemp(data.extract_air_temperature))
    .replaceAll("{exhaust}", fmtTemp(data.exhaust_temperature))
    .replaceAll("{hrv}", hrv);
}
