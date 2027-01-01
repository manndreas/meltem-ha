/**
 * Pure domain helpers for the isometric 2.5D glass house airflow graphic shared
 * by `meltem-house-control-card` and `meltem-cross-ventilation-card`.
 */

import type { HouseUnitSummaryPayload } from "../../generated/ws_types.ts";
import { flowPlaybackRate } from "../../shared/flow_motion.ts";
import { isFiniteNumber, resolveIntlLocale } from "../../shared/format.ts";

/** Seamless WAAPI `strokeDashoffset` cycle length matching laminar wave dasharrays (`34 46` / `40 40`). */
export const HOUSE_FLOW_DASH_PERIOD = 80;

/** Seamless WAAPI `strokeDashoffset` cycle length matching X-ray interior dasharrays (`18 22` / `22 18`). */
export const HOUSE_FLOW_INTERIOR_DASH_PERIOD = 40;

export interface HouseFlowAnimationRateOptions {
  readonly supplyFlow: number | null;
  readonly extractFlow: number | null;
  readonly supplyMax: number;
  readonly extractMax: number;
  readonly active: boolean;
}

export interface HouseFlowAnimationRates {
  readonly supplyRate: number;
  readonly extractRate: number;
  readonly interiorRate: number;
}

export interface ImbalanceStrokeWidths {
  readonly supplyWidth: number;
  readonly extractWidth: number;
}

export interface TreeSwayMotion {
  readonly deg: string;
  readonly dur: string;
}

export type PressureBalanceDirection = "negative" | "balanced" | "positive";

export interface PressureBalanceBarGeometry {
  readonly known: boolean;
  readonly direction: PressureBalanceDirection;
  readonly fillStartPct: number;
  readonly fillWidthPct: number;
  readonly markerPct: number;
}

export type CrossVentPressureKind = "balanced" | "overpressure" | "underpressure";

export interface CrossVentPressureSummary {
  readonly delta: number;
  readonly deltaText: string;
  readonly kind: CrossVentPressureKind;
}

const _DEFAULT_STROKE_WIDTH = 2.0;
const _DOMINANT_STROKE_WIDTH = 2.5;
const _MINOR_STROKE_WIDTH = 1.7;
const _MAX_VISIBLE_BREAKDOWN_ENTRIES = 2;
const _DEFAULT_AIRFLOW_CAP = 100;
const _DEFAULT_PRESSURE_SCALE = 140;
const _MIN_PRESSURE_FILL_PCT = 4;

function _positiveCap(value: number): number | null {
  return isFiniteNumber(value) && value > 0 ? value : null;
}

function _resolveInteriorMax(supplyMax: number, extractMax: number): number {
  const supplyCap = _positiveCap(supplyMax);
  const extractCap = _positiveCap(extractMax);
  return supplyCap !== null && extractCap !== null
    ? Math.min(supplyCap, extractCap)
    : (supplyCap ?? extractCap ?? _DEFAULT_AIRFLOW_CAP);
}

/** Normalize an airflow reading to `[0, 1]` relative to `maxFlow` (`0` when stopped/unknown). */
export function computeFlowRatio(flow: number | null, maxFlow: number): number {
  if (!isFiniteNumber(flow) || flow <= 0) return 0;
  const cap = _positiveCap(maxFlow) ?? _DEFAULT_AIRFLOW_CAP;
  return Math.min(1, flow / cap);
}

/** Compute subtle extract-synced tree canopy sway angle & period. */
export function computeTreeSway(extractRatio: number): TreeSwayMotion {
  const norm = isFiniteNumber(extractRatio) && extractRatio > 0 ? Math.min(1, extractRatio) : 0;
  if (norm <= 0) {
    return { deg: "0deg", dur: "6s" };
  }
  return {
    deg: `${(0.8 + norm * 3.0).toFixed(2)}deg`,
    dur: `${(5.2 - norm * 2.8).toFixed(2)}s`,
  };
}

/**
 * Compute center-anchored pressure balance bar fill and marker positions (`-`
 * left, `+` right, `50%` center zero tick).
 */
export function computePressureBalanceBar(
  delta: number | null,
  maxScale: number = _DEFAULT_PRESSURE_SCALE,
): PressureBalanceBarGeometry {
  if (!isFiniteNumber(delta)) {
    return {
      known: false,
      direction: "balanced",
      fillStartPct: 50,
      fillWidthPct: 0,
      markerPct: 50,
    };
  }
  const rounded = Math.round(delta);
  if (rounded === 0) {
    return {
      known: true,
      direction: "balanced",
      fillStartPct: 50,
      fillWidthPct: 0,
      markerPct: 50,
    };
  }
  const safeScale = _positiveCap(maxScale) ?? _DEFAULT_PRESSURE_SCALE;
  const rawHalf = Math.min(1, Math.abs(rounded) / safeScale) * 50;
  const fillWidthPct = Math.round(Math.max(_MIN_PRESSURE_FILL_PCT, rawHalf) * 10) / 10;
  if (rounded < 0) {
    const start = Math.round((50 - fillWidthPct) * 10) / 10;
    return {
      known: true,
      direction: "negative",
      fillStartPct: start,
      fillWidthPct,
      markerPct: start,
    };
  }
  return {
    known: true,
    direction: "positive",
    fillStartPct: 50,
    fillWidthPct,
    markerPct: Math.round((50 + fillWidthPct) * 10) / 10,
  };
}

/**
 * Compute continuous WAAPI `playbackRate` values for supply intake, extract
 * exhaust, and interior cross-flow dash streamlines (`0` when stopped/inactive).
 */
export function computeHouseFlowAnimationRates(
  opts: HouseFlowAnimationRateOptions,
): HouseFlowAnimationRates {
  if (!opts.active) {
    return { supplyRate: 0, extractRate: 0, interiorRate: 0 };
  }
  const supplyRate = flowPlaybackRate(opts.supplyFlow, opts.supplyMax);
  const extractRate = flowPlaybackRate(opts.extractFlow, opts.extractMax);
  const interiorMax = _resolveInteriorMax(opts.supplyMax, opts.extractMax);
  const interiorRate =
    supplyRate > 0 && extractRate > 0
      ? flowPlaybackRate(
          Math.min(opts.supplyFlow as number, opts.extractFlow as number),
          interiorMax,
        )
      : 0;
  return { supplyRate, extractRate, interiorRate };
}

/**
 * Compute subtle asymmetric laminar stroke widths when unbalanced airflow makes
 * one side dominant over the other.
 */
export function computeImbalanceStrokeWidths(
  supplyFlow: number | null,
  extractFlow: number | null,
  unbalanced: boolean,
): ImbalanceStrokeWidths {
  if (!unbalanced || !isFiniteNumber(supplyFlow) || !isFiniteNumber(extractFlow)) {
    return { supplyWidth: _DEFAULT_STROKE_WIDTH, extractWidth: _DEFAULT_STROKE_WIDTH };
  }
  if (supplyFlow > extractFlow) {
    return { supplyWidth: _DOMINANT_STROKE_WIDTH, extractWidth: _MINOR_STROKE_WIDTH };
  }
  if (extractFlow > supplyFlow) {
    return { supplyWidth: _MINOR_STROKE_WIDTH, extractWidth: _DOMINANT_STROKE_WIDTH };
  }
  return { supplyWidth: _DEFAULT_STROKE_WIDTH, extractWidth: _DEFAULT_STROKE_WIDTH };
}

/**
 * Format a compact per-side room summary during active cross-ventilation
 * (e.g. `"Living 30 · Bedroom 30"` or `"Living 30 · Bedroom 30 +1"`).
 *
 * Falls back to `fallbackNames` when individual unit flows are absent, or
 * returns `null` when neither source has any entries.
 */
export function formatCrossVentSideBreakdown(
  units: readonly HouseUnitSummaryPayload[],
  side: "supply" | "extract",
  fallbackNames: readonly string[],
  lang?: string,
): string | null {
  const activeEntries: Array<{ readonly name: string; readonly flow: number }> = [];
  for (const unit of units) {
    const name = unit.name.trim();
    if (!name) continue;
    const roundedSupply = isFiniteNumber(unit.supply_air_flow)
      ? Math.round(unit.supply_air_flow)
      : null;
    const roundedExtract = isFiniteNumber(unit.extract_air_flow)
      ? Math.round(unit.extract_air_flow)
      : null;
    const isSupplyOnly = roundedSupply !== null && roundedSupply > 0 && unit.extract_air_flow === 0;
    const isExtractOnly =
      roundedExtract !== null && roundedExtract > 0 && unit.supply_air_flow === 0;
    if (side === "supply" && isSupplyOnly) {
      activeEntries.push({ name, flow: roundedSupply });
    } else if (side === "extract" && isExtractOnly) {
      activeEntries.push({ name, flow: roundedExtract });
    }
  }

  if (activeEntries.length > 0) {
    const locale = resolveIntlLocale(lang);
    activeEntries.sort((a, b) => b.flow - a.flow || a.name.localeCompare(b.name, locale));
    const head = activeEntries
      .slice(0, _MAX_VISIBLE_BREAKDOWN_ENTRIES)
      .map((entry) => `${entry.name} ${entry.flow}`)
      .join(" · ");
    const rest = activeEntries.length - _MAX_VISIBLE_BREAKDOWN_ENTRIES;
    return rest > 0 ? `${head} +${rest}` : head;
  }

  const cleanedFallback = fallbackNames.map((n) => n.trim()).filter((n) => n.length > 0);
  if (cleanedFallback.length === 0) return null;
  const head = cleanedFallback.slice(0, _MAX_VISIBLE_BREAKDOWN_ENTRIES).join(" · ");
  const rest = cleanedFallback.length - _MAX_VISIBLE_BREAKDOWN_ENTRIES;
  return rest > 0 ? `${head} +${rest}` : head;
}

/**
 * Summarize net cross-ventilation pressure direction (`balanced`,
 * `overpressure`, `underpressure`) and signed delta text using typographic minus.
 */
export function computeCrossVentPressureSummary(
  supplyTotal: number,
  extractTotal: number,
): CrossVentPressureSummary {
  const safeSupply = isFiniteNumber(supplyTotal) ? supplyTotal : 0;
  const safeExtract = isFiniteNumber(extractTotal) ? extractTotal : 0;
  const delta = Math.round(safeSupply - safeExtract);
  if (delta === 0) {
    return { delta: 0, deltaText: "0", kind: "balanced" };
  }
  if (delta > 0) {
    return { delta, deltaText: `+${delta}`, kind: "overpressure" };
  }
  return { delta, deltaText: `\u2212${Math.abs(delta)}`, kind: "underpressure" };
}
