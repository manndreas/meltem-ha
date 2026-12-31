/**
 * Pure domain and layout helpers for `custom:meltem-climate-matrix-card`.
 */

import type { ClimateMatrixCardI18nKey } from "../../generated/i18n/climate_matrix.ts";
import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { ClimateMatrixUnitPayload, MoldRiskLevel } from "../../generated/ws_types.ts";
import { formatAirflow, formatTemperature } from "../../shared/format.ts";
import { type CardTone, type ChipTone, co2ChipTone } from "../shared.ts";

export interface ClimateMatrixCardConfig {
  readonly type?: string;
  readonly show_header?: boolean;
  readonly room_navigation_enabled?: boolean;
  readonly language?: string;
}

export type ClimateMatrixLabels = Readonly<Record<ClimateMatrixCardI18nKey, string>>;
export type CommonLabels = Readonly<Record<CommonUiI18nKey, string>>;

export interface MatrixColumns {
  readonly hasTemp: boolean;
  readonly hasHumidity: boolean;
  readonly hasCo2: boolean;
  readonly hasVoc: boolean;
  readonly hasHrv: boolean;
  readonly hasDehum: boolean;
}

export interface MatrixModeBadge {
  readonly label: string;
  readonly tone: ChipTone;
  readonly icon: string;
}

export interface MatrixAirflowDisplay {
  readonly text: string;
  readonly split: boolean;
  readonly known: boolean;
}

export interface MatrixSummary {
  readonly total: number;
  readonly offline: number;
  readonly initializing: number;
  readonly highCo2: number;
  readonly tone: CardTone;
}

const _VOC_WARN_PPM = 500;
const _VOC_ERROR_PPM = 1000;
const _HUMIDITY_LOW_WARN_PCT = 30;
const _HUMIDITY_HIGH_WARN_PCT = 65;

const _BASE_MATRIX_TRACKS = ["minmax(124px, 1.5fr)", "minmax(68px, 0.85fr)"] as const;

const _OPTIONAL_COLUMN_TRACKS: readonly (readonly [keyof MatrixColumns, string])[] = [
  ["hasTemp", "minmax(56px, 0.72fr)"],
  ["hasHumidity", "minmax(68px, 0.78fr)"],
  ["hasCo2", "minmax(76px, 0.86fr)"],
  ["hasVoc", "minmax(72px, 0.82fr)"],
  ["hasHrv", "minmax(56px, 0.72fr)"],
  ["hasDehum", "minmax(40px, 0.48fr)"],
];

function _isFiniteNumber(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function _hasEntity(
  entities: Readonly<Record<string, string>> | null | undefined,
  key: string,
): boolean {
  if (!entities || !Object.hasOwn(entities, key)) return false;
  const entityId = entities[key];
  return typeof entityId === "string" && entityId.trim().length > 0;
}

function _normalizeAirflow(value: number | null | undefined): number | null {
  if (!_isFiniteNumber(value)) return null;
  return Math.round(value) || 0;
}

function _formatAirflowSide(value: number | null): string {
  if (value === null) return "—";
  return value < 0 ? `−${Math.abs(value)}` : String(value);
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
    const entities = unit.entities;
    hasTemp ||=
      _isFiniteNumber(unit.extract_air_temperature) ||
      _hasEntity(entities, "extract_air_temperature");
    hasHumidity ||=
      _isFiniteNumber(unit.humidity_extract_air) || _hasEntity(entities, "humidity_extract_air");
    hasCo2 ||= _isFiniteNumber(unit.co2_extract_air) || _hasEntity(entities, "co2_extract_air");
    hasVoc ||=
      _isFiniteNumber(unit.voc_supply_air) ||
      _isFiniteNumber(unit.voc_extract_air) ||
      _hasEntity(entities, "voc_supply_air") ||
      _hasEntity(entities, "voc_extract_air");
    hasHrv ||=
      _isFiniteNumber(unit.heat_recovery_efficiency) ||
      _isFiniteNumber(unit.heat_recovery_power_w) ||
      _hasEntity(entities, "heat_recovery_efficiency") ||
      _hasEntity(entities, "heat_recovery_power");
    hasDehum ||=
      typeof unit.dehumidification_possible === "boolean" ||
      _hasEntity(entities, "dehumidification_possible");
  }

  return { hasTemp, hasHumidity, hasCo2, hasVoc, hasHrv, hasDehum };
}

/** Return true when `unit` exposes at least one climate sensor reading or entity. */
export function hasClimateSensors(unit: ClimateMatrixUnitPayload): boolean {
  const cols = detectMatrixColumns([unit]);
  return (
    cols.hasTemp || cols.hasHumidity || cols.hasCo2 || cols.hasVoc || cols.hasHrv || cols.hasDehum
  );
}

/**
 * Exclude plain sensorless units when at least one climate-equipped unit exists
 * so mixed setups avoid rows full of `—`, while preserving all units on plain-only setups.
 */
export function selectMatrixUnits(
  units: readonly ClimateMatrixUnitPayload[],
): readonly ClimateMatrixUnitPayload[] {
  const climateUnits = units.filter(hasClimateSensors);
  return climateUnits.length > 0 ? climateUnits : units;
}

/** Count active columns (Room + Airflow + enabled capability columns). */
export function countMatrixColumns(cols: MatrixColumns): number {
  let count = _BASE_MATRIX_TRACKS.length;
  for (const [flag] of _OPTIONAL_COLUMN_TRACKS) {
    if (cols[flag]) count += 1;
  }
  return count;
}

/** Build the desktop CSS grid column template matching active capability columns. */
export function buildMatrixGridTemplate(cols: MatrixColumns): string {
  const tracks: string[] = [..._BASE_MATRIX_TRACKS];
  for (const [flag, track] of _OPTIONAL_COLUMN_TRACKS) {
    if (cols[flag]) tracks.push(track);
  }
  return tracks.join(" ");
}

/** Calm traffic-light tone for VOC (`< 500`, `500–999`, `>= 1000 ppm`). */
export function matrixVocTone(ppm: number | null | undefined): ChipTone {
  if (!_isFiniteNumber(ppm)) return "neutral";
  if (ppm >= _VOC_ERROR_PPM) return "error";
  if (ppm >= _VOC_WARN_PPM) return "warn";
  return "ok";
}

/** Subtle semantic tone for room relative humidity (`< 30%`/`>= 65%` or estimated mold risk). */
export function matrixHumidityTone(
  rh: number | null | undefined,
  moldRisk?: MoldRiskLevel | null,
): ChipTone {
  if (!_isFiniteNumber(rh)) return "neutral";
  if (moldRisk === "high") return "error";
  if (moldRisk === "elevated" || rh < _HUMIDITY_LOW_WARN_PCT || rh >= _HUMIDITY_HIGH_WARN_PCT) {
    return "warn";
  }
  return "neutral";
}

/** Format a compact dew-point tooltip for a matrix humidity cell, or `null` when unavailable. */
export function formatMatrixDewPointTooltip(
  dewPointC: number | null | undefined,
  template: string,
  lang: string,
  tempUnit: string | null | undefined = "°C",
): string | null {
  if (!_isFiniteNumber(dewPointC)) return null;
  return template.replaceAll("{value}", formatTemperature(dewPointC, 1, lang, tempUnit));
}

/** Format live room supply/extract airflow compactly for matrix rows. */
export function formatMatrixAirflow(
  supply: number | null | undefined,
  extract: number | null | undefined,
): MatrixAirflowDisplay {
  const sup = _normalizeAirflow(supply);
  const ext = _normalizeAirflow(extract);
  if (sup === null && ext === null) {
    return { text: "—", split: false, known: false };
  }
  if (sup !== null && ext !== null && sup === ext) {
    return { text: formatAirflow(sup), split: false, known: true };
  }
  return {
    text: `${_formatAirflowSide(sup)}↑/${_formatAirflowSide(ext)}↓`,
    split: true,
    known: true,
  };
}

/**
 * Compact operating/status chip for one room row.
 * Returns `null` for normal balanced manual operation so only non-default or
 * actionable states render a status pill.
 */
export function matrixModeBadge(
  unit: ClimateMatrixUnitPayload,
  labels: ClimateMatrixLabels,
  common: CommonLabels,
  gatewayOffline = false,
): MatrixModeBadge | null {
  if (!unit.available) {
    if (gatewayOffline) return null;
    if (unit.initializing === true) {
      return { label: common.initializing, tone: "neutral", icon: "mdi:progress-clock" };
    }
    return { label: common.unavailable, tone: "error", icon: "mdi:lan-disconnect" };
  }
  if (unit.frost_protection_active === true) {
    return { label: labels.mode_frost, tone: "info", icon: "mdi:snowflake-alert" };
  }
  if (unit.intensive_active === true) {
    return { label: common.intensive, tone: "warn", icon: "mdi:fan-plus" };
  }
  switch (unit.operation_mode?.trim()) {
    case "automatic":
      return { label: common.mode_automatic, tone: "info", icon: "mdi:fan-auto" };
    case "humidity_control":
      return { label: common.humidity, tone: "info", icon: "mdi:water-percent" };
    case "co2_control":
      return { label: common.co2, tone: "info", icon: "mdi:molecule-co2" };
    case "unbalanced":
      return { label: common.mode_unbalanced, tone: "info", icon: "mdi:swap-horizontal" };
    case "off":
      return { label: common.mode_off, tone: "neutral", icon: "mdi:power-off" };
    default: {
      const sup = _normalizeAirflow(unit.supply_air_flow);
      const ext = _normalizeAirflow(unit.extract_air_flow);
      if (sup === null && ext === null) {
        return { label: common.unknown, tone: "neutral", icon: "mdi:help-circle-outline" };
      }
      if (sup === 0 && ext === 0) {
        return { label: common.mode_off, tone: "neutral", icon: "mdi:power-off" };
      }
      if (sup !== null && ext !== null && sup !== ext) {
        return { label: common.mode_unbalanced, tone: "info", icon: "mdi:swap-horizontal" };
      }
      return null;
    }
  }
}

/** Summarize unit availability and elevated CO₂ across the matrix for card status chrome. */
export function summarizeMatrix(units: readonly ClimateMatrixUnitPayload[]): MatrixSummary {
  let offline = 0;
  let initializing = 0;
  let highCo2 = 0;
  for (const unit of units) {
    if (!unit.available) {
      if (unit.initializing === true) {
        initializing += 1;
      } else {
        offline += 1;
      }
    } else if (co2ChipTone(unit.co2_extract_air) === "error") {
      highCo2 += 1;
    }
  }
  const tone: CardTone = offline > 0 ? "red" : highCo2 > 0 ? "amber" : "green";
  return { total: units.length, offline, initializing, highCo2, tone };
}
