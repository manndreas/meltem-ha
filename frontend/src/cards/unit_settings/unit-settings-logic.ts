/**
 * Pure validation, safe Modbus write-ordering, and SVG control-curve geometry
 * helpers for `custom:meltem-unit-settings-card`.
 */

import type { SettingFieldPayload, UnitSettingsPayload, WriteStatusKind } from "../../types.ts";

export type CurveKind = "humidity" | "co2";

export interface UnitSettingsCardConfig {
  type?: string;
  unit?: string;
  entity?: string;
  show_header?: boolean;
  show_unit_badge?: boolean;
  show_profile_badge?: boolean;
  default_expand_curves?: boolean;
  language?: string;
}

export interface SettingValidationIssue {
  kind: "min_exceeds_max" | "out_of_range";
  curve?: "humidity" | "co2";
  fieldKey?: string;
  min: number;
  max: number;
  unit: string;
}

export interface OrderedSettingWrite {
  key: string;
  entity_id: string;
  value: number;
}

export interface CurveSvgGeometry {
  width: number;
  height: number;
  padLeft: number;
  padRight: number;
  padTop: number;
  padBottom: number;
  xDomainMin: number;
  xDomainMax: number;
  rampEndVal: number;
  loPct: number;
  hiPct: number;
  xStart: number;
  xRampEnd: number;
  yMin: number;
  yMax: number;
  linePath: string;
  areaPath: string;
  liveX: number | null;
  liveY: number | null;
  liveActive: boolean;
}

export const CURVE_W = 300;
export const CURVE_H = 128;

const _LEVEL_PAIRS: ReadonlyArray<{
  curve: "humidity" | "co2";
  minKey: string;
  maxKey: string;
}> = [
  { curve: "humidity", minKey: "humidity_min_level", maxKey: "humidity_max_level" },
  { curve: "co2", minKey: "co2_min_level", maxKey: "co2_max_level" },
];

export function allSettingFields(payload: UnitSettingsPayload): SettingFieldPayload[] {
  return [
    ...payload.humidity_settings,
    ...payload.co2_settings,
    ...payload.external_input_settings,
  ];
}

export function findField(
  payload: UnitSettingsPayload,
  key: string,
): SettingFieldPayload | undefined {
  return allSettingFields(payload).find((f) => f.key === key);
}

export type TerminalWriteIssue = "failed" | "mismatch" | "unconfirmed";

/** Return true when a write status represents a terminal readback or transport issue. */
export function isTerminalWriteIssue(
  status: WriteStatusKind | null | undefined,
): status is TerminalWriteIssue {
  return status === "failed" || status === "mismatch" || status === "unconfirmed";
}

/** Return true when the unit's live operating mode actively evaluates the given curve. */
export function isCurveModeActive(
  kind: CurveKind,
  operationMode: string | null | undefined,
): boolean {
  if (operationMode === "automatic") return true;
  return kind === "humidity"
    ? operationMode === "humidity_control"
    : operationMode === "co2_control";
}

/**
 * Return true when `field` can currently be written safely over Modbus.
 *
 * Blocks writes when the unit is unreachable, when the owning read group is
 * unavailable, or when a curve min/max partner's effective value is unknown
 * (`null`) so `min <= max` invariants cannot be bypassed.
 */
export function isSettingFieldWritable(
  payload: UnitSettingsPayload,
  field: SettingFieldPayload,
  drafts: Readonly<Record<string, number>> = {},
  applied: Readonly<Record<string, number>> = {},
): boolean {
  if (!payload.found || !payload.available || !field.enabled || !field.entity_id) {
    return false;
  }
  const isExternal = payload.external_input_settings.some((f) => f.key === field.key);
  if (isExternal) {
    return payload.external_input_enabled && (field.value !== null || field.key in applied);
  }
  if (!payload.control_settings_available) {
    return false;
  }
  for (const pair of _LEVEL_PAIRS) {
    if (field.key === pair.minKey || field.key === pair.maxKey) {
      const partnerKey = field.key === pair.minKey ? pair.maxKey : pair.minKey;
      const partner = findField(payload, partnerKey);
      if (partner && effectiveSettingValue(partner, drafts, applied) === null) {
        return false;
      }
    }
  }
  return true;
}

/** Return the effective displayed integer value for `field`, preferring local unsaved drafts then session applied values. */
export function effectiveSettingValue(
  field: SettingFieldPayload,
  drafts: Readonly<Record<string, number>>,
  applied: Readonly<Record<string, number>> = {},
): number | null {
  if (field.key in drafts) {
    return drafts[field.key];
  }
  if (field.key in applied) {
    return applied[field.key];
  }
  return field.value;
}

/** Compute next stepped value clamped within `[field.min_value, field.max_value]`. */
export function stepSettingValue(
  field: SettingFieldPayload,
  current: number | null,
  direction: -1 | 1,
): number {
  const base = current ?? field.min_value;
  const snapped =
    field.step > 1
      ? Math.round((base - field.min_value) / field.step) * field.step + field.min_value
      : Math.round(base);
  const next = snapped + direction * field.step;
  return Math.max(field.min_value, Math.min(field.max_value, next));
}

/** Snap an arbitrary finite value to the field's step grid relative to `field.min_value`. */
export function normalizeSettingInput(field: SettingFieldPayload, rawValue: number): number {
  const rounded = Math.round(rawValue);
  if (field.step <= 1) return rounded;
  return Math.round((rounded - field.min_value) / field.step) * field.step + field.min_value;
}

/** Return keys that have an unsaved draft differing from the effective baseline value. */
export function computeDirtyKeys(
  payload: UnitSettingsPayload,
  drafts: Readonly<Record<string, number>>,
  applied: Readonly<Record<string, number>> = {},
): string[] {
  const dirty: string[] = [];
  for (const field of allSettingFields(payload)) {
    if (!field.enabled || !field.entity_id) continue;
    if (!(field.key in drafts)) continue;
    const draftVal = drafts[field.key];
    const baseline = field.key in applied ? applied[field.key] : field.value;
    if (draftVal !== baseline) {
      dirty.push(field.key);
    }
  }
  return dirty;
}

/**
 * Validate range bounds and `min <= max` invariants across humidity and CO₂ control curves
 * matching backend `CONTROL_SETTING_LIMITS` and `CONTROL_LEVEL_RANGES`.
 */
export function validateSettingDrafts(
  payload: UnitSettingsPayload,
  drafts: Readonly<Record<string, number>>,
  applied: Readonly<Record<string, number>> = {},
): SettingValidationIssue[] {
  const issues: SettingValidationIssue[] = [];

  for (const field of allSettingFields(payload)) {
    if (!field.enabled || !(field.key in drafts)) continue;
    const val = drafts[field.key];
    if (!Number.isFinite(val) || val < field.min_value || val > field.max_value) {
      issues.push({
        kind: "out_of_range",
        fieldKey: field.key,
        min: field.min_value,
        max: field.max_value,
        unit: field.unit,
      });
    }
  }

  for (const pair of _LEVEL_PAIRS) {
    const minField = findField(payload, pair.minKey);
    const maxField = findField(payload, pair.maxKey);
    if (!minField || !maxField) continue;
    const minVal = effectiveSettingValue(minField, drafts, applied);
    const maxVal = effectiveSettingValue(maxField, drafts, applied);
    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      issues.push({
        kind: "min_exceeds_max",
        curve: pair.curve,
        min: minVal,
        max: maxVal,
        unit: "%",
      });
    }
  }

  return issues;
}

/**
 * Build a sequentially safe write order so raising both `min` and `max` writes `max`
 * before `min` (avoiding transient `min > max` rejection by the coordinator), while
 * lowering both writes `min` before `max`.
 */
export function buildOrderedSettingWrites(
  payload: UnitSettingsPayload,
  drafts: Readonly<Record<string, number>>,
  applied: Readonly<Record<string, number>> = {},
): OrderedSettingWrite[] {
  const dirtySet = new Set(computeDirtyKeys(payload, drafts, applied));
  if (dirtySet.size === 0) return [];

  const writes: OrderedSettingWrite[] = [];
  const emitted = new Set<string>();

  const pushKey = (key: string): void => {
    if (!dirtySet.has(key) || emitted.has(key)) return;
    const field = findField(payload, key);
    if (!field?.entity_id || !isSettingFieldWritable(payload, field, drafts, applied)) return;
    const value = drafts[key];
    if (!Number.isFinite(value)) return;
    writes.push({ key, entity_id: field.entity_id, value });
    emitted.add(key);
  };

  for (const pair of _LEVEL_PAIRS) {
    const minDirty = dirtySet.has(pair.minKey);
    const maxDirty = dirtySet.has(pair.maxKey);
    if (minDirty && maxDirty) {
      const maxField = findField(payload, pair.maxKey);
      const liveMax = (pair.maxKey in applied ? applied[pair.maxKey] : maxField?.value) ?? 0;
      const nextMin = drafts[pair.minKey];
      const nextMax = drafts[pair.maxKey];
      if (nextMax > liveMax || nextMin > liveMax) {
        pushKey(pair.maxKey);
        pushKey(pair.minKey);
      } else {
        pushKey(pair.minKey);
        pushKey(pair.maxKey);
      }
    } else {
      pushKey(pair.minKey);
      pushKey(pair.maxKey);
    }
  }

  for (const field of allSettingFields(payload)) {
    pushKey(field.key);
  }

  return writes;
}

/** Convert a 0–100 % level step into approximate airflow in m³/h for a unit's max airflow. */
export function percentToApproxAirflow(pct: number | null, maxAirflow: number): number | null {
  if (pct === null || !Number.isFinite(pct) || !Number.isFinite(maxAirflow) || maxAirflow <= 0) {
    return null;
  }
  return Math.round((Math.max(0, Math.min(100, pct)) / 100) * maxAirflow);
}

/** Build SVG coordinates for the piecewise humidity or CO₂ sensor control ramp. */
export function buildControlCurveGeometry(
  kind: "humidity" | "co2",
  startPoint: number | null,
  minPct: number | null,
  maxPct: number | null,
  liveValue: number | null,
): CurveSvgGeometry {
  const padLeft = 44;
  const padRight = 46;
  const padTop = 14;
  const padBottom = 24;
  const plotW = CURVE_W - padLeft - padRight;
  const plotH = CURVE_H - padTop - padBottom;

  const xDomainMin = kind === "humidity" ? 35 : 400;
  const xDomainMax = kind === "humidity" ? 95 : 1600;
  const rampWidth = kind === "humidity" ? 18 : 300;
  const start = startPoint ?? (kind === "humidity" ? 60 : 800);
  const lo = Math.max(0, Math.min(100, minPct ?? 20));
  const hi = Math.max(lo, Math.min(100, maxPct ?? 80));

  const xOf = (v: number): number => {
    const clamped = Math.max(xDomainMin, Math.min(xDomainMax, v));
    return padLeft + ((clamped - xDomainMin) / (xDomainMax - xDomainMin)) * plotW;
  };
  const yOf = (pct: number): number => {
    const clamped = Math.max(0, Math.min(100, pct));
    return padTop + (1 - clamped / 100) * plotH;
  };

  const rampEndVal = Math.min(xDomainMax - (kind === "humidity" ? 3 : 60), start + rampWidth);
  const x0 = padLeft;
  const x1 = xOf(start);
  const x3 = CURVE_W - padRight;
  const x2 = Math.min(x3, Math.max(x1, Math.min(x3, Math.max(x1 + 10, xOf(rampEndVal)))));
  const yMin = yOf(lo);
  const yMax = yOf(hi);
  const yBase = padTop + plotH;

  const linePath = `M${x0.toFixed(1)},${yMin.toFixed(1)} L${x1.toFixed(1)},${yMin.toFixed(1)} L${x2.toFixed(1)},${yMax.toFixed(1)} L${x3.toFixed(1)},${yMax.toFixed(1)}`;
  const areaPath = `${linePath} L${x3.toFixed(1)},${yBase.toFixed(1)} L${x0.toFixed(1)},${yBase.toFixed(1)} Z`;

  let liveX: number | null = null;
  let liveY: number | null = null;
  let liveActive = false;
  if (liveValue !== null && Number.isFinite(liveValue)) {
    liveX = xOf(liveValue);
    let livePct = lo;
    if (liveValue <= start) {
      livePct = lo;
      liveActive = false;
    } else if (liveValue >= rampEndVal) {
      livePct = hi;
      liveActive = true;
    } else {
      const t = (liveValue - start) / Math.max(1, rampEndVal - start);
      livePct = lo + t * (hi - lo);
      liveActive = true;
    }
    liveY = yOf(livePct);
  }

  return {
    width: CURVE_W,
    height: CURVE_H,
    padLeft,
    padRight,
    padTop,
    padBottom,
    xDomainMin,
    xDomainMax,
    rampEndVal,
    loPct: lo,
    hiPct: hi,
    xStart: x1,
    xRampEnd: x2,
    yMin,
    yMax,
    linePath,
    areaPath,
    liveX,
    liveY,
    liveActive,
  };
}
