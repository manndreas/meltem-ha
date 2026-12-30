/**
 * Pure validation, safe Modbus write-ordering, and SVG control-curve geometry
 * helpers for `custom:meltem-unit-settings-card`.
 */

import type {
  SettingFieldPayload,
  SettingUnitKind,
  UnitSettingsPayload,
} from "../../generated/ws_types.ts";
import { ownGet } from "../../shared/format.ts";

export type CurveKind = "humidity" | "co2";

export interface UnitSettingsCardConfig {
  readonly type?: string;
  readonly unit?: string;
  readonly entity?: string;
  readonly show_header?: boolean;
  readonly show_unit_badge?: boolean;
  readonly show_profile_badge?: boolean;
  readonly default_expand_curves?: boolean;
  readonly language?: string;
}

export type SettingValidationIssue =
  | {
      readonly kind: "min_exceeds_max";
      readonly curve: CurveKind;
      readonly min: number;
      readonly max: number;
      readonly unit: "%";
    }
  | {
      readonly kind: "out_of_range";
      readonly fieldKey: string;
      readonly min: number;
      readonly max: number;
      readonly unit: SettingUnitKind;
    };

export interface OrderedSettingWrite {
  readonly key: string;
  readonly entity_id: string;
  readonly value: number;
}

export interface CurveSvgGeometry {
  readonly width: number;
  readonly height: number;
  readonly padLeft: number;
  readonly padRight: number;
  readonly padTop: number;
  readonly padBottom: number;
  readonly xDomainMin: number;
  readonly xDomainMax: number;
  readonly rampEndVal: number;
  readonly loPct: number;
  readonly hiPct: number;
  readonly xStart: number;
  readonly xRampEnd: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly linePath: string;
  readonly areaPath: string;
  readonly liveX: number | null;
  readonly liveY: number | null;
  readonly liveActive: boolean;
}

type EditableSettingField = Readonly<SettingFieldPayload> & { readonly entity_id: string };

interface CurveDomainSpec {
  readonly xDomainMin: number;
  readonly xDomainMax: number;
  readonly defaultStart: number;
  readonly rampWidth: number;
  readonly rampMargin: number;
}

const _CURVE_W = 300;
const _CURVE_H = 132;
const _CURVE_PAD_LEFT = 50;
const _CURVE_PAD_RIGHT = 52;
const _CURVE_PAD_TOP = 15;
const _CURVE_PAD_BOTTOM = 26;
const _MIN_RAMP_PX = 10;

const _CURVE_SPECS: Readonly<Record<CurveKind, CurveDomainSpec>> = {
  humidity: {
    xDomainMin: 35,
    xDomainMax: 95,
    defaultStart: 60,
    rampWidth: 18,
    rampMargin: 3,
  },
  co2: {
    xDomainMin: 400,
    xDomainMax: 1600,
    defaultStart: 800,
    rampWidth: 300,
    rampMargin: 60,
  },
};

const _LEVEL_PAIRS: readonly {
  readonly curve: CurveKind;
  readonly minKey: string;
  readonly maxKey: string;
}[] = [
  { curve: "humidity", minKey: "humidity_min_level", maxKey: "humidity_max_level" },
  { curve: "co2", minKey: "co2_min_level", maxKey: "co2_max_level" },
];

function _normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function _finiteOrNull(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return _normalizeZero(value);
}

function _clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function _effectiveStep(step: number): number {
  return Number.isFinite(step) && step >= 1 ? Math.round(step) : 1;
}

function _isEditableField(field: Readonly<SettingFieldPayload>): field is EditableSettingField {
  return field.enabled && typeof field.entity_id === "string" && field.entity_id.trim().length > 0;
}

function _baselineSettingValue(
  field: Readonly<SettingFieldPayload>,
  applied: Readonly<Record<string, number>>,
): number | null {
  if (Object.hasOwn(applied, field.key)) {
    const appliedVal = _finiteOrNull(applied[field.key]);
    if (appliedVal !== null) return appliedVal;
  }
  return _finiteOrNull(field.value);
}

function _collectDirtyFields(
  payload: Readonly<UnitSettingsPayload>,
  drafts: Readonly<Record<string, number>>,
  applied: Readonly<Record<string, number>>,
): Map<string, EditableSettingField> {
  const dirty = new Map<string, EditableSettingField>();
  for (const field of allSettingFields(payload)) {
    if (!_isEditableField(field) || !Object.hasOwn(drafts, field.key)) continue;
    if (drafts[field.key] !== _baselineSettingValue(field, applied)) {
      dirty.set(field.key, field);
    }
  }
  return dirty;
}

export function allSettingFields(
  payload: Readonly<UnitSettingsPayload>,
): readonly SettingFieldPayload[] {
  return [
    ...payload.humidity_settings,
    ...payload.co2_settings,
    ...payload.external_input_settings,
  ];
}

export function findField(
  payload: Readonly<UnitSettingsPayload>,
  key: string,
): SettingFieldPayload | undefined {
  return (
    payload.humidity_settings.find((f) => f.key === key) ??
    payload.co2_settings.find((f) => f.key === key) ??
    payload.external_input_settings.find((f) => f.key === key)
  );
}

/** Return true when the unit's live operating mode actively evaluates the given curve. */
export function isCurveModeActive(
  kind: CurveKind,
  operationMode: string | null | undefined,
): boolean {
  const mode = operationMode?.trim();
  if (mode === "automatic") return true;
  return kind === "humidity" ? mode === "humidity_control" : mode === "co2_control";
}

/**
 * Return true when `field` can currently be written safely over Modbus.
 *
 * Blocks writes when the unit is unreachable, when the owning read group is
 * unavailable, or when a curve min/max partner's effective value is unknown
 * (`null`) so `min <= max` invariants cannot be bypassed.
 */
export function isSettingFieldWritable(
  payload: Readonly<UnitSettingsPayload>,
  field: Readonly<SettingFieldPayload>,
  drafts: Readonly<Record<string, number>> = {},
  applied: Readonly<Record<string, number>> = {},
): boolean {
  if (!payload.found || !payload.available || !_isEditableField(field)) {
    return false;
  }
  if (payload.external_input_settings.some((f) => f.key === field.key)) {
    return payload.external_input_enabled && _baselineSettingValue(field, applied) !== null;
  }
  if (!payload.control_settings_available) {
    return false;
  }
  for (const pair of _LEVEL_PAIRS) {
    if (field.key === pair.minKey || field.key === pair.maxKey) {
      const partnerKey = field.key === pair.minKey ? pair.maxKey : pair.minKey;
      const partner = findField(payload, partnerKey);
      return partner !== undefined && effectiveSettingValue(partner, drafts, applied) !== null;
    }
  }
  return true;
}

/** Return the effective displayed integer value for `field`, preferring local unsaved drafts then session applied values. */
export function effectiveSettingValue(
  field: Readonly<SettingFieldPayload>,
  drafts: Readonly<Record<string, number>>,
  applied: Readonly<Record<string, number>> = {},
): number | null {
  if (_isEditableField(field) && Object.hasOwn(drafts, field.key)) {
    return _finiteOrNull(drafts[field.key]);
  }
  return _baselineSettingValue(field, applied);
}

/** Compute next stepped value clamped within `[field.min_value, field.max_value]`. */
export function stepSettingValue(
  field: Readonly<SettingFieldPayload>,
  current: number | null,
  direction: -1 | 1,
): number {
  const step = _effectiveStep(field.step);
  const lo = field.min_value;
  const hi = Math.max(lo, field.max_value);
  const base = _finiteOrNull(current) ?? lo;
  const offset = (base - lo) / step;
  const nextIndex = direction > 0 ? Math.floor(offset) + 1 : Math.ceil(offset) - 1;
  return _normalizeZero(_clamp(lo + nextIndex * step, lo, hi));
}

/** Snap an arbitrary finite value to the field's step grid relative to `field.min_value`. */
export function normalizeSettingInput(
  field: Readonly<SettingFieldPayload>,
  rawValue: number,
): number {
  if (!Number.isFinite(rawValue)) return rawValue;
  const step = _effectiveStep(field.step);
  const snapped =
    step > 1
      ? Math.round((rawValue - field.min_value) / step) * step + field.min_value
      : Math.round(rawValue);
  return _normalizeZero(snapped);
}

/** Return keys that have an unsaved draft differing from the effective baseline value. */
export function computeDirtyKeys(
  payload: Readonly<UnitSettingsPayload>,
  drafts: Readonly<Record<string, number>>,
  applied: Readonly<Record<string, number>> = {},
): readonly string[] {
  return Array.from(_collectDirtyFields(payload, drafts, applied).keys());
}

/**
 * Validate range bounds and `min <= max` invariants across humidity and CO₂ control curves
 * matching backend `CONTROL_SETTING_LIMITS` and `CONTROL_LEVEL_RANGES`.
 */
export function validateSettingDrafts(
  payload: Readonly<UnitSettingsPayload>,
  drafts: Readonly<Record<string, number>>,
  applied: Readonly<Record<string, number>> = {},
): readonly SettingValidationIssue[] {
  const issues: SettingValidationIssue[] = [];

  for (const field of allSettingFields(payload)) {
    if (!_isEditableField(field) || !Object.hasOwn(drafts, field.key)) continue;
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
 *
 * Returns an empty list if any draft fails validation (`validateSettingDrafts`).
 */
export function buildOrderedSettingWrites(
  payload: Readonly<UnitSettingsPayload>,
  drafts: Readonly<Record<string, number>>,
  applied: Readonly<Record<string, number>> = {},
): readonly OrderedSettingWrite[] {
  if (!payload.found || !payload.available) return [];
  const dirtyFields = _collectDirtyFields(payload, drafts, applied);
  if (dirtyFields.size === 0) return [];
  if (validateSettingDrafts(payload, drafts, applied).length > 0) return [];

  const writes: OrderedSettingWrite[] = [];
  const emitted = new Set<string>();

  const pushKey = (key: string): void => {
    const field = dirtyFields.get(key);
    if (!field || emitted.has(key)) return;
    if (!isSettingFieldWritable(payload, field, drafts, applied)) return;
    writes.push({
      key,
      entity_id: field.entity_id,
      value: _normalizeZero(drafts[key]),
    });
    emitted.add(key);
  };

  for (const pair of _LEVEL_PAIRS) {
    const minField = dirtyFields.get(pair.minKey);
    const maxField = dirtyFields.get(pair.maxKey);
    if (minField && maxField) {
      const liveMin = _baselineSettingValue(minField, applied);
      const liveMax = _baselineSettingValue(maxField, applied);
      const nextMin = drafts[pair.minKey];
      const nextMax = drafts[pair.maxKey];
      const writeMaxFirst =
        liveMax !== null &&
        (nextMin > liveMax || (nextMax > liveMax && (liveMin === null || nextMax >= liveMin)));
      if (writeMaxFirst) {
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

  for (const key of dirtyFields.keys()) {
    pushKey(key);
  }

  return writes;
}

/** Convert a 0–100 % level step into approximate airflow in m³/h for a unit's max airflow. */
export function percentToApproxAirflow(pct: number | null, maxAirflow: number): number | null {
  const finitePct = _finiteOrNull(pct);
  if (finitePct === null || !Number.isFinite(maxAirflow) || maxAirflow <= 0) {
    return null;
  }
  return _normalizeZero(Math.round((_clamp(finitePct, 0, 100) / 100) * maxAirflow));
}

/** Build SVG coordinates for the piecewise humidity or CO₂ sensor control ramp. */
export function buildControlCurveGeometry(
  kind: CurveKind,
  startPoint: number | null,
  minPct: number | null,
  maxPct: number | null,
  liveValue: number | null,
): CurveSvgGeometry {
  const spec = ownGet(_CURVE_SPECS, kind) ?? _CURVE_SPECS.humidity;
  const plotW = _CURVE_W - _CURVE_PAD_LEFT - _CURVE_PAD_RIGHT;
  const plotH = _CURVE_H - _CURVE_PAD_TOP - _CURVE_PAD_BOTTOM;
  const domainSpan = spec.xDomainMax - spec.xDomainMin;

  const start = _finiteOrNull(startPoint) ?? spec.defaultStart;
  const lo = _clamp(_finiteOrNull(minPct) ?? 20, 0, 100);
  const hi = _clamp(_finiteOrNull(maxPct) ?? 80, lo, 100);

  const xOf = (v: number): number =>
    _CURVE_PAD_LEFT +
    ((_clamp(v, spec.xDomainMin, spec.xDomainMax) - spec.xDomainMin) / domainSpan) * plotW;
  const yOf = (pct: number): number => _CURVE_PAD_TOP + (1 - _clamp(pct, 0, 100) / 100) * plotH;

  const clampedRampEndVal = Math.max(
    start,
    Math.min(spec.xDomainMax - spec.rampMargin, start + spec.rampWidth),
  );
  const x0 = _CURVE_PAD_LEFT;
  const x1 = xOf(start);
  const x3 = _CURVE_W - _CURVE_PAD_RIGHT;
  const xRampIdeal = xOf(clampedRampEndVal);
  const x2 = Math.min(x3, Math.max(x1 + _MIN_RAMP_PX, xRampIdeal));
  const rampEndVal =
    x2 === xRampIdeal
      ? clampedRampEndVal
      : Math.max(start, spec.xDomainMin + ((x2 - _CURVE_PAD_LEFT) / plotW) * domainSpan);

  const yMin = yOf(lo);
  const yMax = yOf(hi);
  const yBase = _CURVE_PAD_TOP + plotH;

  const linePath = `M${x0.toFixed(1)},${yMin.toFixed(1)} L${x1.toFixed(1)},${yMin.toFixed(1)} L${x2.toFixed(1)},${yMax.toFixed(1)} L${x3.toFixed(1)},${yMax.toFixed(1)}`;
  const areaPath = `${linePath} L${x3.toFixed(1)},${yBase.toFixed(1)} L${x0.toFixed(1)},${yBase.toFixed(1)} Z`;

  let liveX: number | null = null;
  let liveY: number | null = null;
  let liveActive = false;
  const finiteLive = _finiteOrNull(liveValue);
  if (finiteLive !== null) {
    liveX = xOf(finiteLive);
    let livePct = lo;
    if (finiteLive > start) {
      liveActive = true;
      if (liveX >= x2) {
        livePct = hi;
      } else if (liveX > x1) {
        const t = (liveX - x1) / (x2 - x1);
        livePct = lo + t * (hi - lo);
      }
    }
    liveY = yOf(livePct);
  }

  return {
    width: _CURVE_W,
    height: _CURVE_H,
    padLeft: _CURVE_PAD_LEFT,
    padRight: _CURVE_PAD_RIGHT,
    padTop: _CURVE_PAD_TOP,
    padBottom: _CURVE_PAD_BOTTOM,
    xDomainMin: spec.xDomainMin,
    xDomainMax: spec.xDomainMax,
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
