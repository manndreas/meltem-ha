/**
 * Pure domain and layout helpers for `custom:meltem-climate-matrix-card`.
 */

import type { ClimateMatrixCardI18nKey, CommonUiI18nKey } from "../../generated/card_i18n.ts";
import type { ClimateMatrixUnitPayload } from "../../generated/ws_types.ts";
import { formatDecimal } from "../../shared/format.ts";
import type { CardTone, ChipTone } from "../shared.ts";

export interface ClimateMatrixCardConfig {
  type?: string;
  show_header?: boolean;
  room_navigation_enabled?: boolean;
  language?: string;
}

export type ClimateMatrixLabels = Readonly<Record<ClimateMatrixCardI18nKey, string>>;
export type CommonLabels = Readonly<Record<CommonUiI18nKey, string>>;

export interface MatrixColumns {
  hasTemp: boolean;
  hasHumidity: boolean;
  hasCo2: boolean;
  hasVoc: boolean;
  hasHrv: boolean;
  hasDehum: boolean;
}

export interface MatrixModeBadge {
  label: string;
  tone: ChipTone;
  icon: string;
}

export interface MatrixAirflowDisplay {
  text: string;
  split: boolean;
  known: boolean;
}

export interface MatrixSummary {
  total: number;
  offline: number;
  highCo2: number;
  tone: CardTone;
}

/** Detect which capability-gated climate columns have data or enabled entities across units. */
export function detectMatrixColumns(units: readonly ClimateMatrixUnitPayload[]): MatrixColumns {
  let hasTemp = false;
  let hasHumidity = false;
  let hasCo2 = false;
  let hasVoc = false;
  let hasHrv = false;
  let hasDehum = false;

  for (const unit of units) {
    if (unit.extract_air_temperature !== null || unit.entities.extract_air_temperature) {
      hasTemp = true;
    }
    if (unit.humidity_extract_air !== null || unit.entities.humidity_extract_air) {
      hasHumidity = true;
    }
    if (unit.co2_extract_air !== null || unit.entities.co2_extract_air) {
      hasCo2 = true;
    }
    if (
      unit.voc_supply_air !== null ||
      unit.voc_extract_air !== null ||
      unit.entities.voc_supply_air ||
      unit.entities.voc_extract_air
    ) {
      hasVoc = true;
    }
    if (unit.heat_recovery_efficiency !== null || unit.entities.heat_recovery_efficiency) {
      hasHrv = true;
    }
    if (unit.dehumidification_possible !== null || unit.entities.dehumidification_possible) {
      hasDehum = true;
    }
  }

  return { hasTemp, hasHumidity, hasCo2, hasVoc, hasHrv, hasDehum };
}

/** Count active columns (Room + Airflow + enabled capability columns). */
export function countMatrixColumns(cols: MatrixColumns): number {
  let count = 2;
  if (cols.hasTemp) count += 1;
  if (cols.hasHumidity) count += 1;
  if (cols.hasCo2) count += 1;
  if (cols.hasVoc) count += 1;
  if (cols.hasHrv) count += 1;
  if (cols.hasDehum) count += 1;
  return count;
}

/** Build the desktop CSS grid column template matching active capability columns. */
export function buildMatrixGridTemplate(cols: MatrixColumns): string {
  const tracks = ["minmax(124px, 1.5fr)", "minmax(68px, 0.85fr)"];
  if (cols.hasTemp) tracks.push("minmax(56px, 0.72fr)");
  if (cols.hasHumidity) tracks.push("minmax(52px, 0.64fr)");
  if (cols.hasCo2) tracks.push("minmax(76px, 0.86fr)");
  if (cols.hasVoc) tracks.push("minmax(72px, 0.82fr)");
  if (cols.hasHrv) tracks.push("minmax(56px, 0.72fr)");
  if (cols.hasDehum) tracks.push("minmax(40px, 0.48fr)");
  return tracks.join(" ");
}

/** Calm traffic-light tone for room CO₂ (`< 800`, `800–1200`, `> 1200 ppm`), matching room card. */
export function matrixCo2Tone(ppm: number | null): ChipTone {
  if (ppm === null) return "neutral";
  if (ppm > 1200) return "error";
  if (ppm >= 800) return "warn";
  return "ok";
}

/** Calm traffic-light tone for VOC (`< 500`, `500–999`, `>= 1000 ppm`). */
export function matrixVocTone(ppm: number | null): ChipTone {
  if (ppm === null) return "neutral";
  if (ppm >= 1000) return "error";
  if (ppm >= 500) return "warn";
  return "ok";
}

/** Subtle warning tone for extreme room relative humidity (`< 30%` or `>= 65%`). */
export function matrixHumidityTone(rh: number | null): ChipTone {
  if (rh === null) return "neutral";
  if (rh < 30 || rh >= 65) return "warn";
  return "neutral";
}

/** Format live room supply/extract airflow compactly for matrix rows. */
export function formatMatrixAirflow(
  supply: number | null,
  extract: number | null,
): MatrixAirflowDisplay {
  if (supply === null && extract === null) {
    return { text: "—", split: false, known: false };
  }
  if (supply !== null && extract !== null && supply === extract) {
    return { text: `${supply}\u00a0m³/h`, split: false, known: true };
  }
  const supText = supply !== null ? String(supply) : "—";
  const extText = extract !== null ? String(extract) : "—";
  return { text: `${supText}↑/${extText}↓`, split: true, known: true };
}

/** Compact operating/status chip for one room row. */
export function matrixModeBadge(
  unit: ClimateMatrixUnitPayload,
  labels: ClimateMatrixLabels,
  common: CommonLabels,
): MatrixModeBadge {
  if (!unit.available) {
    return { label: common.unavailable, tone: "error", icon: "mdi:lan-disconnect" };
  }
  if (unit.frost_protection_active === true) {
    return { label: labels.mode_frost, tone: "info", icon: "mdi:snowflake-alert" };
  }
  if (unit.intensive_active === true) {
    return { label: labels.mode_intensive, tone: "warn", icon: "mdi:fan-plus" };
  }
  switch (unit.operation_mode) {
    case "automatic":
      return { label: labels.mode_automatic, tone: "info", icon: "mdi:fan-auto" };
    case "humidity_control":
      return { label: labels.mode_humidity_control, tone: "info", icon: "mdi:water-percent" };
    case "co2_control":
      return { label: labels.mode_co2_control, tone: "info", icon: "mdi:molecule-co2" };
    case "unbalanced":
      return { label: labels.mode_unbalanced, tone: "info", icon: "mdi:swap-horizontal" };
    case "off":
      return { label: labels.mode_off, tone: "neutral", icon: "mdi:power-off" };
    default: {
      const sup = unit.supply_air_flow;
      const ext = unit.extract_air_flow;
      if (sup === null && ext === null) {
        return { label: common.unknown, tone: "neutral", icon: "mdi:help-circle-outline" };
      }
      if (sup === 0 && ext === 0) {
        return { label: labels.mode_off, tone: "neutral", icon: "mdi:power-off" };
      }
      if (sup !== null && ext !== null && sup !== ext) {
        return { label: labels.mode_unbalanced, tone: "info", icon: "mdi:swap-horizontal" };
      }
      return { label: labels.mode_manual, tone: "ok", icon: "mdi:fan" };
    }
  }
}

/** Summarize unit availability and elevated CO₂ across the matrix for card status chrome. */
export function summarizeMatrix(units: readonly ClimateMatrixUnitPayload[]): MatrixSummary {
  let offline = 0;
  let highCo2 = 0;
  for (const unit of units) {
    if (!unit.available) {
      offline += 1;
    } else if (unit.co2_extract_air !== null && unit.co2_extract_air > 1200) {
      highCo2 += 1;
    }
  }
  const tone: CardTone = offline > 0 ? "red" : highCo2 > 0 ? "amber" : "green";
  return { total: units.length, offline, highCo2, tone };
}

/** Format the localized dehumidification tooltip with absolute humidity values. */
export function formatMatrixDehumTooltip(
  unit: ClimateMatrixUnitPayload,
  labels: ClimateMatrixLabels,
  lang: string,
): string {
  const template =
    unit.dehumidification_possible === true ? labels.dehum_tooltip_yes : labels.dehum_tooltip_no;
  const supply =
    unit.absolute_humidity_supply_air !== null
      ? formatDecimal(unit.absolute_humidity_supply_air, 1, lang)
      : "—";
  const extract =
    unit.absolute_humidity_extract_air !== null
      ? formatDecimal(unit.absolute_humidity_extract_air, 1, lang)
      : "—";
  return template.replaceAll("{supply}", supply).replaceAll("{extract}", extract);
}
