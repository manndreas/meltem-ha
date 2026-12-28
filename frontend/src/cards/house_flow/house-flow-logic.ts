/**
 * Pure domain helpers for the architectural house airflow graphic shared by
 * `meltem-house-control-card` and `meltem-cross-ventilation-card`.
 */

import type { HouseUnitSummaryPayload } from "../../generated/ws_types.ts";
import { flowAnimationDurationSeconds, flowPlaybackRate } from "../../shared/flow_motion.ts";
import { resolveIntlLocale } from "../../shared/format.ts";

/** Seamless WAAPI `strokeDashoffset` cycle length matching `stroke-dasharray: 7 5` (`2 * 12`). */
export const HOUSE_FLOW_DASH_PERIOD = 24;

export interface HouseFlowAnimationDurationOptions {
  readonly supplyFlow: number | null;
  readonly extractFlow: number | null;
  readonly supplyMax: number;
  readonly extractMax: number;
  readonly active: boolean;
}

export interface HouseFlowAnimationDurations {
  readonly supplyDur: number | null;
  readonly extractDur: number | null;
  readonly interiorDur: number | null;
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

export type CrossVentPressureKind = "balanced" | "overpressure" | "underpressure";

export interface CrossVentPressureSummary {
  readonly delta: number;
  readonly deltaText: string;
  readonly kind: CrossVentPressureKind;
}

const _DEFAULT_STROKE_WIDTH = 2.4;
const _DOMINANT_STROKE_WIDTH = 3.1;
const _MINOR_STROKE_WIDTH = 2.0;
const _MAX_VISIBLE_BREAKDOWN_ENTRIES = 2;

const _DEFAULT_AIRFLOW_CAP = 100;

function _isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function _positiveCap(value: number): number | null {
  return _isFiniteNumber(value) && value > 0 ? value : null;
}

function _resolveInteriorMax(supplyMax: number, extractMax: number): number {
  const supplyCap = _positiveCap(supplyMax);
  const extractCap = _positiveCap(extractMax);
  return supplyCap !== null && extractCap !== null
    ? Math.min(supplyCap, extractCap)
    : (supplyCap ?? extractCap ?? _DEFAULT_AIRFLOW_CAP);
}

/**
 * Compute quantized SVG flow animation durations for supply intake, extract
 * exhaust, and interior cross-flow streamlines.
 */
export function computeHouseFlowAnimationDurations(
  opts: HouseFlowAnimationDurationOptions,
): HouseFlowAnimationDurations {
  if (!opts.active) {
    return { supplyDur: null, extractDur: null, interiorDur: null };
  }
  const supplyDur = flowAnimationDurationSeconds(opts.supplyFlow, opts.supplyMax);
  const extractDur = flowAnimationDurationSeconds(opts.extractFlow, opts.extractMax);
  const interiorMax = _resolveInteriorMax(opts.supplyMax, opts.extractMax);
  const interiorDur =
    supplyDur !== null && extractDur !== null
      ? flowAnimationDurationSeconds(
          Math.min(opts.supplyFlow as number, opts.extractFlow as number),
          interiorMax,
        )
      : null;
  return { supplyDur, extractDur, interiorDur };
}

/**
 * Compute continuous WAAPI `playbackRate` values for supply intake, extract
 * exhaust, and interior cross-flow dash streamlines (`0` when stopped/inactive).
 */
export function computeHouseFlowAnimationRates(
  opts: HouseFlowAnimationDurationOptions,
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
 * Compute subtle asymmetric arrow stroke widths when unbalanced airflow makes
 * one side dominant over the other.
 */
export function computeImbalanceStrokeWidths(
  supplyFlow: number | null,
  extractFlow: number | null,
  unbalanced: boolean,
): ImbalanceStrokeWidths {
  if (!unbalanced || !_isFiniteNumber(supplyFlow) || !_isFiniteNumber(extractFlow)) {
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
    const roundedSupply = _isFiniteNumber(unit.supply_air_flow)
      ? Math.round(unit.supply_air_flow)
      : null;
    const roundedExtract = _isFiniteNumber(unit.extract_air_flow)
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
  const safeSupply = _isFiniteNumber(supplyTotal) ? supplyTotal : 0;
  const safeExtract = _isFiniteNumber(extractTotal) ? extractTotal : 0;
  const delta = Math.round(safeSupply - safeExtract);
  if (delta === 0) {
    return { delta: 0, deltaText: "0", kind: "balanced" };
  }
  if (delta > 0) {
    return { delta, deltaText: `+${delta}`, kind: "overpressure" };
  }
  return { delta, deltaText: `\u2212${Math.abs(delta)}`, kind: "underpressure" };
}
