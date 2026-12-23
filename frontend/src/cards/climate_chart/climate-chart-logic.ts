/**
 * Pure time-series parsing, peak-preserving downsampling, multi-series Y-axis
 * domain computation, SVG path builders, and formatting helpers for
 * `custom:meltem-climate-chart-card`.
 */

import { extractHaErrorMessage } from "../../errors.ts";
import type { ClimateChartCardI18nKey } from "../../generated/card_i18n.ts";
import {
  formatAirflow,
  formatDateTime,
  formatDecimal,
  formatPercent,
  formatSignedDecimal,
} from "../../shared/format.ts";
import type { ClimateChartScope, ClimateHistoryMetaPayload, HassEntityState } from "../../types.ts";

export type MeltemChartMetric = "airflow" | "temp" | "co2" | "humidity" | "hrv";
export type MeltemChartRange = "6h" | "24h" | "7d";

export interface ChartPoint {
  t: number;
  v: number;
  min?: number;
  max?: number;
  /** True when an outage (`unavailable`/`unknown`) or hourly statistics gap precedes this point. */
  gapBefore?: boolean;
  /** True when the raw history ended in an outage (`unavailable`/`unknown`) after this point. */
  gapAfter?: boolean;
}

export interface ClimateChartCardConfig {
  type?: string;
  scope?: ClimateChartScope;
  unit?: string;
  entity?: string;
  default_metric?: MeltemChartMetric;
  default_range?: MeltemChartRange;
  show_header?: boolean;
  show_unit_selector?: boolean;
  show_profile_badge?: boolean;
  compact_title?: boolean;
  language?: string;
}

export interface ChartSeriesDescriptor {
  key: string;
  labelKey: ClimateChartCardI18nKey;
  color: string;
  dash?: string;
  strokeWidth?: number;
  areaFill?: boolean;
}

export interface YDomain {
  min: number;
  max: number;
  ticks: number[];
}

export interface SeriesBounds {
  min: number;
  max: number;
}

export interface LiveValueResult {
  value: number | null;
  unavailable: boolean;
}

export const PLOT_W = 400;
export const PLOT_H = 164;
export const MAX_DOWNSAMPLE_BUCKETS = 90;
export const HISTORY_REFRESH_MS = 5 * 60 * 1000;
/** Gap threshold for hourly `7d` statistics (`1.5 h`, DST-safe in UTC epoch ms). */
export const STATS_GAP_MS = 1.5 * 3_600_000;

const _AXIS_7D_DATE_OPTS: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric" };
const _AXIS_TIME_OPTS: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
const _TOOLTIP_7D_OPTS: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
};
const _TOOLTIP_CROSS_DAY_OPTS: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};
const _TOOLTIP_TIME_OPTS: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };

export const RANGE_HOURS: Readonly<Record<MeltemChartRange, number>> = {
  "6h": 6,
  "24h": 24,
  "7d": 24 * 7,
};

export const METRIC_COLORS: Readonly<Record<MeltemChartMetric, string>> = {
  airflow: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
  temp: "var(--mc-color-extract, var(--mv-extract-color, #f57c00))",
  co2: "var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",
  humidity: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
  hrv: "var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",
};

export const METRIC_ICONS: Readonly<Record<MeltemChartMetric, string>> = {
  airflow: "mdi:weather-windy",
  temp: "mdi:thermometer",
  co2: "mdi:molecule-co2",
  humidity: "mdi:water-percent",
  hrv: "mdi:heat-wave",
};

export const METRIC_SERIES_DEFS: Readonly<
  Record<MeltemChartMetric, readonly ChartSeriesDescriptor[]>
> = {
  airflow: [
    {
      key: "supply_air_flow",
      labelKey: "series_supply_flow",
      color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
      strokeWidth: 2.6,
      areaFill: true,
    },
    {
      key: "extract_air_flow",
      labelKey: "series_extract_flow",
      color: "var(--mc-color-extract, var(--mv-extract-color, #f57c00))",
      dash: "6 4",
      strokeWidth: 2.2,
    },
  ],
  temp: [
    {
      key: "extract_air_temperature",
      labelKey: "series_room_temp",
      color: "var(--mc-color-extract, var(--mv-extract-color, #f57c00))",
    },
    {
      key: "supply_air_temperature",
      labelKey: "series_supply_temp",
      color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
    },
    {
      key: "outdoor_air_temperature",
      labelKey: "series_outdoor_temp",
      color: "var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",
    },
    {
      key: "exhaust_temperature",
      labelKey: "series_exhaust_temp",
      color: "var(--mc-color-exhaust, var(--mv-exhaust-color, #78909c))",
      dash: "4 3",
    },
  ],
  co2: [
    {
      key: "co2_extract_air",
      labelKey: "series_co2",
      color: "var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",
      areaFill: true,
    },
  ],
  humidity: [
    {
      key: "humidity_extract_air",
      labelKey: "series_humidity_room",
      color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
    },
    {
      key: "humidity_supply_air",
      labelKey: "series_humidity_supply",
      color: "var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",
      dash: "4 3",
    },
  ],
  hrv: [
    {
      key: "heat_recovery_efficiency",
      labelKey: "series_hrv",
      color: "var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",
      areaFill: true,
    },
  ],
};

const _ALL_METRICS: readonly MeltemChartMetric[] = ["airflow", "temp", "co2", "humidity", "hrv"];

/** Parse epoch seconds, epoch milliseconds, or ISO timestamp into epoch ms. */
export function toEpochMs(raw: unknown): number | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    return Math.abs(raw) < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum)) {
      return Math.abs(asNum) < 1e12 ? asNum * 1000 : asNum;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function parseFiniteState(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === "string") {
    const s = raw.trim().toLowerCase();
    if (!s || s === "unknown" || s === "unavailable" || s === "none") {
      return null;
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Parse HA `history/history_during_period` response for `entityId`.
 * Supports compressed (`s`/`lu`/`lc`) and uncompressed (`state`/`last_updated`/`last_changed`) payloads.
 * Preserves `unavailable`/`unknown`/`none` transitions as `gapBefore` / `gapAfter` markers so
 * outages and stopped-fan periods are never bridged with fabricated lines or tooltips.
 */
export function parseHistorySeries(
  rawResult: unknown,
  entityId: string,
  windowStartMs?: number,
): ChartPoint[] {
  if (!rawResult || typeof rawResult !== "object") return [];
  const rawList = (rawResult as Record<string, unknown>)[entityId];
  if (!Array.isArray(rawList)) return [];

  const records: Array<{ t: number; v: number | null }> = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const rawTs = rec.lu ?? rec.lc ?? rec.last_updated ?? rec.last_changed ?? null;
    const ts = toEpochMs(rawTs);
    if (ts === null) continue;
    const rawVal = "s" in rec ? rec.s : rec.state;
    const val = parseFiniteState(rawVal);
    records.push({ t: ts, v: val });
  }

  records.sort((a, b) => a.t - b.t);
  let dedupedRecords: Array<{ t: number; v: number | null }> = [];
  for (const rec of records) {
    if (dedupedRecords.length > 0 && dedupedRecords[dedupedRecords.length - 1].t === rec.t) {
      dedupedRecords[dedupedRecords.length - 1] = rec;
    } else {
      dedupedRecords.push(rec);
    }
  }

  // Project HA's `include_start_time_state` boundary record (`t <= windowStartMs`) onto
  // `windowStartMs` so curves reach the left plot edge without exposing pre-window hover timestamps.
  if (typeof windowStartMs === "number" && Number.isFinite(windowStartMs)) {
    let boundaryRec: { t: number; v: number | null } | null = null;
    const afterStart: Array<{ t: number; v: number | null }> = [];
    for (const rec of dedupedRecords) {
      if (rec.t <= windowStartMs) {
        boundaryRec = rec;
      } else {
        afterStart.push(rec);
      }
    }
    if (boundaryRec) {
      dedupedRecords = [{ t: windowStartMs, v: boundaryRec.v }, ...afterStart];
    }
  }

  const points: ChartPoint[] = [];
  let sawGap = false;
  for (const rec of dedupedRecords) {
    if (rec.v === null) {
      // Home Assistant Recorder stores state changes and deduplicates unchanged values:
      // the previous finite state remained valid up to the exact timestamp where the
      // `unknown`/`unavailable` transition started. Carry it forward to `rec.t` so a
      // brief HA restart after hours of constant airflow never erases valid history.
      if (!sawGap && points.length > 0) {
        const prev = points[points.length - 1];
        if (rec.t > prev.t) {
          points.push({ t: rec.t, v: prev.v });
        }
      }
      sawGap = true;
      continue;
    }
    const pt: ChartPoint = { t: rec.t, v: rec.v };
    if (points.length > 0 && sawGap) {
      pt.gapBefore = true;
    }
    sawGap = false;
    points.push(pt);
  }
  if (sawGap && points.length > 0) {
    points[points.length - 1].gapAfter = true;
  }
  return points;
}

/**
 * Parse HA `recorder/statistics_during_period` response for `entityId`.
 * Extracts `mean` (or fallback `state`) plus optional `min` and `max` envelope bounds,
 * marking missing hourly buckets (`dt > 1.5h`) or explicit null buckets with `gapBefore` / `gapAfter`.
 */
export function parseStatisticsSeries(rawResult: unknown, entityId: string): ChartPoint[] {
  if (!rawResult || typeof rawResult !== "object") return [];
  const rawList = (rawResult as Record<string, unknown>)[entityId];
  if (!Array.isArray(rawList)) return [];

  const records: Array<{ t: number; pt: ChartPoint | null }> = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const ts = toEpochMs(rec.start ?? rec.end ?? null);
    if (ts === null) continue;
    const meanVal = parseFiniteState(rec.mean);
    const stateVal = parseFiniteState(rec.state);
    const val = meanVal ?? stateVal;
    if (val === null) {
      records.push({ t: ts, pt: null });
      continue;
    }
    const pt: ChartPoint = { t: ts, v: val };
    const minVal = parseFiniteState(rec.min);
    const maxVal = parseFiniteState(rec.max);
    if (minVal !== null && maxVal !== null) {
      pt.min = Math.min(minVal, val);
      pt.max = Math.max(maxVal, val);
    }
    records.push({ t: ts, pt });
  }
  records.sort((a, b) => a.t - b.t);
  const dedupedRecords: Array<{ t: number; pt: ChartPoint | null }> = [];
  for (const rec of records) {
    if (dedupedRecords.length > 0 && dedupedRecords[dedupedRecords.length - 1].t === rec.t) {
      dedupedRecords[dedupedRecords.length - 1] = rec;
    } else {
      dedupedRecords.push(rec);
    }
  }

  const points: ChartPoint[] = [];
  let sawGap = false;
  for (const rec of dedupedRecords) {
    if (rec.pt === null) {
      sawGap = true;
      continue;
    }
    const prev = points.length > 0 ? points[points.length - 1] : null;
    if (prev && (sawGap || rec.pt.t - prev.t > STATS_GAP_MS)) {
      rec.pt.gapBefore = true;
    }
    sawGap = false;
    points.push(rec.pt);
  }
  if (sawGap && points.length > 0) {
    points[points.length - 1].gapAfter = true;
  }
  return points;
}

/** Split a series into contiguous segments separated by `gapBefore` markers. */
export function splitSeriesSegments(points: readonly ChartPoint[]): ChartPoint[][] {
  if (points.length === 0) return [];
  const segments: ChartPoint[][] = [];
  let current: ChartPoint[] = [];
  for (const pt of points) {
    if (pt.gapBefore && current.length > 0) {
      segments.push(current);
      current = [pt];
    } else {
      current.push(pt);
    }
  }
  if (current.length > 0) segments.push(current);
  return segments;
}

function _downsampleContiguousSegment(
  points: readonly ChartPoint[],
  maxBuckets: number,
): ChartPoint[] {
  if (points.length <= maxBuckets * 2 || maxBuckets < 2) {
    return [...points];
  }
  const first = points[0];
  const last = points[points.length - 1];
  const innerCount = points.length - 2;
  const bucketCount = Math.max(1, maxBuckets - 1);
  const bucketSize = innerCount / bucketCount;

  const out: ChartPoint[] = [first];
  for (let b = 0; b < bucketCount; b++) {
    const startIdx = 1 + Math.floor(b * bucketSize);
    const endIdx = Math.min(points.length - 1, 1 + Math.floor((b + 1) * bucketSize));
    if (startIdx >= endIdx) continue;
    let minIdx = startIdx;
    let maxIdx = startIdx;
    for (let i = startIdx + 1; i < endIdx; i++) {
      if (points[i].v < points[minIdx].v) minIdx = i;
      if (points[i].v > points[maxIdx].v) maxIdx = i;
    }
    if (minIdx === maxIdx) {
      out.push(points[minIdx]);
    } else if (minIdx < maxIdx) {
      out.push(points[minIdx], points[maxIdx]);
    } else {
      out.push(points[maxIdx], points[minIdx]);
    }
  }
  out.push(last);
  return out;
}

/**
 * Peak-preserving min/max bucket downsampling so dense 24h histories stay fast on
 * mobile SVG while preserving every intensive-ventilation or CO₂/humidity spike
 * and every outage gap boundary.
 */
export function downsampleSeries(
  points: readonly ChartPoint[],
  maxBuckets: number = MAX_DOWNSAMPLE_BUCKETS,
): ChartPoint[] {
  if (points.length <= maxBuckets * 2 || maxBuckets < 2) {
    return [...points];
  }
  const segments = splitSeriesSegments(points);
  if (segments.length <= 1) {
    return _downsampleContiguousSegment(points, maxBuckets);
  }
  const totalPoints = points.length;
  const out: ChartPoint[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const segBuckets = Math.max(2, Math.round((seg.length / totalPoints) * maxBuckets));
    const sampled = _downsampleContiguousSegment(seg, segBuckets);
    if (i > 0 && sampled.length > 0 && !sampled[0].gapBefore) {
      sampled[0] = { ...sampled[0], gapBefore: true };
    }
    out.push(...sampled);
  }
  return out;
}

/** Return the series descriptors backed by enabled entities in `meta`. */
export function seriesForMetric(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
): ChartSeriesDescriptor[] {
  if (!meta?.entities) return [];
  return METRIC_SERIES_DEFS[metric].filter((s) => Boolean(meta.entities[s.key]));
}

/** Return all metric tabs that have at least one enabled entity in `meta`. */
export function availableMetricsForMeta(
  meta: ClimateHistoryMetaPayload | null,
): MeltemChartMetric[] {
  if (!meta?.found) return [];
  return _ALL_METRICS.filter((metric) => seriesForMetric(metric, meta).length > 0);
}

function _metricForEntityKey(entityKey: string): MeltemChartMetric | null {
  if (entityKey.includes("temperature")) return "temp";
  if (entityKey.includes("flow") || entityKey === "airflow_balance") return "airflow";
  if (entityKey.includes("co2")) return "co2";
  if (entityKey.includes("humidity")) return "humidity";
  if (entityKey.includes("heat_recovery")) return "hrv";
  return null;
}

/** Resolve the active Home Assistant display unit for a metric from entity state attributes. */
export function resolveMetricDisplayUnit(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  states: Record<string, HassEntityState | undefined> | undefined,
): string {
  if (meta && states) {
    const defs = seriesForMetric(metric, meta);
    for (const s of defs) {
      const eid = meta.entities[s.key];
      const rawUnit = eid ? states[eid]?.attributes?.unit_of_measurement : undefined;
      if (typeof rawUnit === "string" && rawUnit.trim()) {
        return rawUnit.trim();
      }
    }
  }
  return metricYAxisUnit(metric);
}

/** Convert a native backend `meta.live` reading (`°C`, `m³/h`) into `displayUnit` when overridden in HA. */
export function convertNativeToDisplayUnit(
  metric: MeltemChartMetric,
  nativeValue: number,
  displayUnit: string,
): number {
  if (!Number.isFinite(nativeValue)) return nativeValue;
  const unit = displayUnit.trim();
  if (metric === "temp") {
    if (unit === "°F" || unit === "F") return (nativeValue * 9) / 5 + 32;
    if (unit === "K") return nativeValue + 273.15;
    return nativeValue;
  }
  if (metric === "airflow") {
    if (unit === "ft³/min" || unit === "CFM" || unit === "cfm") {
      return nativeValue * 0.588577779;
    }
    if (unit === "L/s" || unit === "l/s") return nativeValue / 3.6;
    if (unit === "m³/min") return nativeValue / 60;
    return nativeValue;
  }
  return nativeValue;
}

/** Build optional `units` parameter for `recorder/statistics_during_period` matching HA display units. */
export function statisticsUnitsForMetric(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  states: Record<string, HassEntityState | undefined> | undefined,
): Record<string, string> | undefined {
  if (!meta || !states) return undefined;
  const defs = seriesForMetric(metric, meta);
  let attrUnit: string | null = null;
  for (const s of defs) {
    const eid = meta.entities[s.key];
    const rawUnit = eid ? states[eid]?.attributes?.unit_of_measurement : undefined;
    if (typeof rawUnit === "string" && rawUnit.trim()) {
      attrUnit = rawUnit.trim();
      break;
    }
  }
  if (!attrUnit) return undefined;
  if (metric === "temp") return { temperature: attrUnit };
  if (metric === "airflow") return { volume_flow_rate: attrUnit };
  return undefined;
}

/** Resolve live reading for one chart entity key without masking `unavailable`/`unknown`. */
export function resolveLiveEntityValue(
  entityKey: string,
  states: Record<string, HassEntityState | undefined> | undefined,
  meta: ClimateHistoryMetaPayload | null,
  displayUnit?: string,
): LiveValueResult {
  const eid = meta?.entities?.[entityKey];
  if (eid && states && eid in states) {
    const rawState = states[eid]?.state;
    const normalized = typeof rawState === "string" ? rawState.trim().toLowerCase() : "";
    if (normalized === "unavailable" || normalized === "unknown") {
      return { value: null, unavailable: true };
    }
    const parsed = parseFiniteState(rawState);
    if (parsed !== null) {
      return { value: parsed, unavailable: false };
    }
  }
  const fallback = meta?.live?.[entityKey];
  if (typeof fallback === "number" && Number.isFinite(fallback)) {
    const metric = _metricForEntityKey(entityKey);
    const converted =
      metric && displayUnit ? convertNativeToDisplayUnit(metric, fallback, displayUnit) : fallback;
    return { value: converted, unavailable: false };
  }
  return { value: null, unavailable: meta?.available === false };
}

/** Return the configured sensor-control starting point threshold for `metric`, if any. */
export function thresholdForMetric(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
): number | null {
  if (!meta) return null;
  if (metric === "co2" && typeof meta.co2_starting_point === "number") {
    return meta.co2_starting_point;
  }
  if (metric === "humidity" && typeof meta.humidity_starting_point === "number") {
    return meta.humidity_starting_point;
  }
  return null;
}

function niceStep(rawStep: number): number {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1;
  const exp = Math.floor(Math.log10(rawStep));
  const pow = 10 ** exp;
  const frac = rawStep / pow;
  let nice = 1;
  if (frac <= 1) nice = 1;
  else if (frac <= 2) nice = 2;
  else if (frac <= 2.5) nice = 2.5;
  else if (frac <= 5) nice = 5;
  else nice = 10;
  return nice * pow;
}

/** Compute clean Y-axis domain & ticks covering all active series and optional threshold. */
export function computeMultiSeriesYDomain(
  metric: MeltemChartMetric,
  seriesMap: Readonly<Record<string, readonly ChartPoint[]>>,
  thresholdValue: number | null = null,
  includeMinMax = true,
  displayUnit?: string,
): YDomain {
  const vals: number[] = [];
  for (const pts of Object.values(seriesMap)) {
    for (const pt of pts) {
      vals.push(pt.v);
      if (includeMinMax) {
        if (pt.min !== undefined) vals.push(pt.min);
        if (pt.max !== undefined) vals.push(pt.max);
      }
    }
  }
  if (thresholdValue !== null && Number.isFinite(thresholdValue)) {
    vals.push(thresholdValue);
  }

  const unit = displayUnit?.trim() || metricYAxisUnit(metric);
  if (vals.length === 0) {
    if (metric === "airflow") {
      if (unit === "ft³/min" || unit === "CFM" || unit === "cfm") {
        return { min: 0, max: 60, ticks: [0, 15, 30, 45, 60] };
      }
      return { min: 0, max: 100, ticks: [0, 25, 50, 75, 100] };
    }
    if (metric === "temp") {
      if (unit === "°F" || unit === "F") {
        return { min: 30, max: 80, ticks: [30, 40, 50, 60, 70, 80] };
      }
      return { min: 0, max: 25, ticks: [0, 5, 10, 15, 20, 25] };
    }
    if (metric === "co2") return { min: 400, max: 1200, ticks: [400, 600, 800, 1000, 1200] };
    if (metric === "humidity") return { min: 30, max: 80, ticks: [30, 40, 50, 60, 70, 80] };
    return { min: 0, max: 100, ticks: [0, 25, 50, 75, 100] };
  }

  let lo = Math.min(...vals);
  let hi = Math.max(...vals);

  if (metric === "airflow") {
    lo = 0;
    const minTop =
      unit === "ft³/min" || unit === "CFM" || unit === "cfm"
        ? 25
        : unit === "L/s" || unit === "l/s"
          ? 12
          : unit === "m³/min"
            ? 1
            : 40;
    hi = Math.max(hi, minTop);
  } else {
    const minSpan =
      metric === "temp"
        ? unit === "°F" || unit === "F"
          ? 15
          : 8
        : metric === "co2"
          ? 300
          : metric === "hrv"
            ? 25
            : 20;
    if (hi - lo < minSpan) {
      const mid = (lo + hi) / 2;
      lo = mid - minSpan / 2;
      hi = mid + minSpan / 2;
    }
  }

  const pad = (hi - lo) * 0.1;
  if (metric !== "airflow") lo -= pad;
  hi += pad;

  if (metric === "airflow" || metric === "co2") {
    lo = Math.max(0, lo);
  } else if (metric === "humidity" || metric === "hrv") {
    lo = Math.max(0, lo);
    hi = Math.min(100, hi);
  }

  const step = niceStep((hi - lo) / 4);
  const clampZero =
    metric === "airflow" || metric === "co2" || metric === "humidity" || metric === "hrv";
  const niceMin = clampZero
    ? Math.max(0, Math.floor(lo / step) * step)
    : Math.floor(lo / step) * step;
  const niceMax =
    metric === "humidity" || metric === "hrv"
      ? Math.min(100, Math.ceil(hi / step) * step)
      : Math.ceil(hi / step) * step;

  const ticks: number[] = [];
  for (let tick = niceMin; tick <= niceMax + step * 0.001; tick += step) {
    const rounded = Number(tick.toFixed(1));
    if (ticks.length === 0 || ticks[ticks.length - 1] !== rounded) {
      ticks.push(rounded);
    }
    if (ticks.length > 8) break;
  }
  return {
    min: ticks[0] ?? niceMin,
    max: ticks[ticks.length - 1] ?? niceMax,
    ticks,
  };
}

/** Compute observed `[min, max]` across all visible series. */
export function computeMultiSeriesBounds(
  seriesMap: Readonly<Record<string, readonly ChartPoint[]>>,
  includeMinMax = true,
): SeriesBounds | null {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const pts of Object.values(seriesMap)) {
    for (const pt of pts) {
      if (pt.v < min) min = pt.v;
      if (pt.v > max) max = pt.v;
      if (includeMinMax) {
        if (pt.min !== undefined && pt.min < min) min = pt.min;
        if (pt.max !== undefined && pt.max > max) max = pt.max;
      }
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  return { min, max };
}

/**
 * Sample a sorted history series at `targetMs` using linear interpolation matching SVG lines.
 * Returns `null` inside outage/statistics gaps (`gapBefore`) and outside the recorded span
 * unless `clampEnds` is explicitly set to `true`.
 */
export function interpolateSeriesAtTimestamp(
  points: readonly ChartPoint[],
  targetMs: number,
  clampEnds = false,
): number | null {
  if (points.length === 0) return null;
  if (targetMs < points[0].t) return clampEnds ? points[0].v : null;
  if (targetMs === points[0].t) return points[0].v;
  const last = points[points.length - 1];
  if (targetMs > last.t) return clampEnds ? last.v : null;
  if (targetMs === last.t) return last.v;
  let lo = 0;
  let hi = points.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= targetMs) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const a = points[lo];
  const b = points[hi];
  if (targetMs === a.t) return a.v;
  if (targetMs === b.t) return b.v;
  if (b.gapBefore) return null;
  const dt = b.t - a.t;
  if (dt <= 0) return a.v;
  const frac = (targetMs - a.t) / dt;
  return a.v + frac * (b.v - a.v);
}

/** Binary search for the nearest point index to `targetMs`. */
export function findNearestPointIndex(points: readonly ChartPoint[], targetMs: number): number {
  if (points.length === 0) return -1;
  let lo = 0;
  let hi = points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t < targetMs) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  if (lo > 0) {
    const dPrev = Math.abs(points[lo - 1].t - targetMs);
    const dCurr = Math.abs(points[lo].t - targetMs);
    if (dPrev <= dCurr) return lo - 1;
  }
  return lo;
}

export function xForTime(tsMs: number, startMs: number, endMs: number): number {
  const span = Math.max(1, endMs - startMs);
  return Math.max(0, Math.min(PLOT_W, ((tsMs - startMs) / span) * PLOT_W));
}

export function yForValue(value: number, yDomain: YDomain): number {
  const span = Math.max(0.0001, yDomain.max - yDomain.min);
  const clamped = Math.max(yDomain.min, Math.min(yDomain.max, value));
  return PLOT_H - ((clamped - yDomain.min) / span) * PLOT_H;
}

function _buildSegmentLinePath(
  points: readonly ChartPoint[],
  startMs: number,
  endMs: number,
  yDomain: YDomain,
): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const x = xForTime(points[0].t, startMs, endMs).toFixed(2);
    const y = yForValue(points[0].v, yDomain).toFixed(2);
    return `M${x},${y} L${x},${y}`;
  }
  return points
    .map((pt, idx) => {
      const x = xForTime(pt.t, startMs, endMs).toFixed(2);
      const y = yForValue(pt.v, yDomain).toFixed(2);
      return `${idx === 0 ? "M" : "L"}${x},${y}`;
    })
    .join(" ");
}

export function buildLinePath(
  points: readonly ChartPoint[],
  startMs: number,
  endMs: number,
  yDomain: YDomain,
): string {
  if (points.length === 0) return "";
  return splitSeriesSegments(points)
    .map((seg) => _buildSegmentLinePath(seg, startMs, endMs, yDomain))
    .filter(Boolean)
    .join(" ");
}

export function buildAreaPath(
  points: readonly ChartPoint[],
  startMs: number,
  endMs: number,
  yDomain: YDomain,
): string {
  if (points.length < 2) return "";
  const parts: string[] = [];
  for (const seg of splitSeriesSegments(points)) {
    if (seg.length < 2) continue;
    const line = _buildSegmentLinePath(seg, startMs, endMs, yDomain);
    const lastX = xForTime(seg[seg.length - 1].t, startMs, endMs).toFixed(2);
    const firstX = xForTime(seg[0].t, startMs, endMs).toFixed(2);
    parts.push(`${line} L${lastX},${PLOT_H} L${firstX},${PLOT_H} Z`);
  }
  return parts.join(" ");
}

export function buildMinMaxBandPath(
  points: readonly ChartPoint[],
  startMs: number,
  endMs: number,
  yDomain: YDomain,
): string {
  const parts: string[] = [];
  for (const seg of splitSeriesSegments(points)) {
    const withEnv = seg.filter((p) => p.min !== undefined && p.max !== undefined);
    if (withEnv.length < 2) continue;
    const upper = withEnv
      .map((pt, idx) => {
        const x = xForTime(pt.t, startMs, endMs).toFixed(2);
        const y = yForValue(pt.max ?? pt.v, yDomain).toFixed(2);
        return `${idx === 0 ? "M" : "L"}${x},${y}`;
      })
      .join(" ");
    const lower = [...withEnv]
      .reverse()
      .map((pt) => {
        const x = xForTime(pt.t, startMs, endMs).toFixed(2);
        const y = yForValue(pt.min ?? pt.v, yDomain).toFixed(2);
        return `L${x},${y}`;
      })
      .join(" ");
    parts.push(`${upper} ${lower} Z`);
  }
  return parts.join(" ");
}

/**
 * Build a shaded SVG polygon between Outdoor and Supply temperature showing
 * sensible heat exchange across contiguous aligned timestamps without bridging
 * outage gaps or over-filling rectangles when curves cross.
 */
export function buildTempGainPolygonPath(
  supplyPts: readonly ChartPoint[],
  outdoorPts: readonly ChartPoint[],
  startMs: number,
  endMs: number,
  yDomain: YDomain,
): string {
  if (supplyPts.length < 2 || outdoorPts.length === 0) return "";
  const overlapStart = Math.max(supplyPts[0].t, outdoorPts[0].t);
  const overlapEnd = Math.min(
    supplyPts[supplyPts.length - 1].t,
    outdoorPts[outdoorPts.length - 1].t,
  );
  const useOverlap = outdoorPts.length >= 2 && overlapEnd > overlapStart;
  const tsSet = new Set<number>();
  for (const pt of supplyPts) {
    if (!useOverlap || (pt.t >= overlapStart && pt.t <= overlapEnd)) {
      tsSet.add(pt.t);
    }
  }
  if (useOverlap) {
    for (const pt of outdoorPts) {
      if (pt.t >= overlapStart && pt.t <= overlapEnd) {
        tsSet.add(pt.t);
      }
    }
  }
  const timestamps = Array.from(tsSet).sort((a, b) => a - b);
  if (timestamps.length < 2) return "";

  const clamp = !useOverlap;
  const runs: Array<Array<{ t: number; sup: number; out: number }>> = [];
  let current: Array<{ t: number; sup: number; out: number }> = [];

  const flushRun = (): void => {
    if (current.length >= 2 && current.some((p) => Math.abs(p.sup - p.out) > 0.2)) {
      runs.push(current);
    }
    current = [];
  };

  for (const ts of timestamps) {
    const supVal = interpolateSeriesAtTimestamp(supplyPts, ts, clamp);
    const outVal = interpolateSeriesAtTimestamp(outdoorPts, ts, clamp);
    if (supVal === null || outVal === null) {
      flushRun();
      continue;
    }
    if (current.length > 0) {
      const prevTs = current[current.length - 1].t;
      const midTs = (prevTs + ts) / 2;
      if (
        interpolateSeriesAtTimestamp(supplyPts, midTs, clamp) === null ||
        interpolateSeriesAtTimestamp(outdoorPts, midTs, clamp) === null
      ) {
        flushRun();
      }
    }
    current.push({ t: ts, sup: supVal, out: outVal });
  }
  flushRun();

  if (runs.length === 0) return "";
  return runs
    .map((pairs) => {
      const forward = pairs
        .map((p, idx) => {
          const x = xForTime(p.t, startMs, endMs).toFixed(2);
          const y = yForValue(p.sup, yDomain).toFixed(2);
          return `${idx === 0 ? "M" : "L"}${x},${y}`;
        })
        .join(" ");
      const backward = [...pairs]
        .reverse()
        .map((p) => {
          const x = xForTime(p.t, startMs, endMs).toFixed(2);
          const y = yForValue(p.out, yDomain).toFixed(2);
          return `L${x},${y}`;
        })
        .join(" ");
      return `${forward} ${backward} Z`;
    })
    .join(" ");
}

/** Return true when a WS error indicates the optional HA `recorder` integration is absent. */
export function isRecorderUnavailableError(err: unknown): boolean {
  if (err && typeof err === "object") {
    const code = (err as Record<string, unknown>).code;
    if (code === "unknown_command") return true;
  }
  const msg = extractHaErrorMessage(err).toLowerCase();
  return (
    msg.includes("unknown command") ||
    msg.includes("unknown_command") ||
    msg.includes("recorder is not") ||
    msg.includes("recorder not") ||
    msg.includes("not configured") ||
    msg.includes("not loaded")
  );
}

export function resolveYTickDecimals(metric: MeltemChartMetric, ticks: readonly number[]): number {
  if (metric === "temp") {
    const hasFraction = ticks.some((t) => Math.abs(Math.round(t) - t) > 1e-4);
    return hasFraction ? 1 : 0;
  }
  return 0;
}

export function metricYAxisUnit(metric: MeltemChartMetric): string {
  switch (metric) {
    case "airflow":
      return "m³/h";
    case "temp":
      return "°C";
    case "co2":
      return "ppm";
    case "humidity":
    case "hrv":
      return "%";
  }
}

export function formatChartValue(
  metric: MeltemChartMetric,
  value: number | null,
  lang: string,
  unit?: string,
): string {
  if (value === null || !Number.isFinite(value)) return "—";
  if (metric === "airflow") {
    const u = unit?.trim() || "m³/h";
    if (u === "m³/h") return formatAirflow(value);
    const decimals = u === "L/s" || u === "l/s" || u === "m³/min" ? 1 : 0;
    return `${formatDecimal(value, decimals, lang)} ${u}`;
  }
  if (metric === "temp") {
    const u = unit?.trim() || "°C";
    return `${formatDecimal(value, 1, lang)} ${u}`;
  }
  if (metric === "co2") {
    const u = unit?.trim() || "ppm";
    return `${Math.round(value)} ${u}`;
  }
  return formatPercent(value, 0, lang);
}

/** Format a signed airflow balance or temperature delta (`+5 m³/h`, `−1.4 °C`, `+2.5 °F`). */
export function formatSignedChartDelta(
  metric: "airflow" | "temp",
  value: number,
  lang: string,
  unit?: string,
): string {
  if (!Number.isFinite(value)) return "—";
  if (metric === "airflow") {
    const u = unit?.trim() || "m³/h";
    if (u === "m³/h") return formatAirflow(value, true);
    const decimals = u === "L/s" || u === "l/s" || u === "m³/min" ? 1 : 0;
    return `${formatSignedDecimal(value, decimals, lang)} ${u}`;
  }
  const u = unit?.trim() || "°C";
  return `${formatSignedDecimal(value, 1, lang)} ${u}`;
}

export function formatAxisTime(tsMs: number, range: MeltemChartRange, lang: string): string {
  return formatDateTime(tsMs, range === "7d" ? _AXIS_7D_DATE_OPTS : _AXIS_TIME_OPTS, lang);
}

function _isDifferentCalendarDay(tsMs: number, referenceMs: number): boolean {
  const a = new Date(tsMs);
  const b = new Date(referenceMs);
  return (
    a.getFullYear() !== b.getFullYear() ||
    a.getMonth() !== b.getMonth() ||
    a.getDate() !== b.getDate()
  );
}

export function formatTooltipTime(
  tsMs: number,
  range: MeltemChartRange,
  lang: string,
  referenceEndMs?: number,
): string {
  if (range === "7d") {
    return formatDateTime(tsMs, _TOOLTIP_7D_OPTS, lang);
  }
  if (
    referenceEndMs !== undefined &&
    Number.isFinite(referenceEndMs) &&
    Number.isFinite(tsMs) &&
    _isDifferentCalendarDay(tsMs, referenceEndMs)
  ) {
    return formatDateTime(tsMs, _TOOLTIP_CROSS_DAY_OPTS, lang);
  }
  return formatDateTime(tsMs, _TOOLTIP_TIME_OPTS, lang);
}

export function mergeAnchorTimeline(
  seriesMap: Readonly<Record<string, readonly ChartPoint[]>>,
  orderedKeys: readonly string[],
): ChartPoint[] {
  const nonEmpty = orderedKeys
    .map((key) => seriesMap[key])
    .filter((pts): pts is readonly ChartPoint[] => Boolean(pts && pts.length > 0));
  if (nonEmpty.length === 0) return [];
  if (nonEmpty.length === 1) return [...nonEmpty[0]];
  const byTs = new Map<number, ChartPoint>();
  for (const pts of nonEmpty) {
    for (const pt of pts) {
      if (!byTs.has(pt.t)) {
        byTs.set(pt.t, pt);
      }
    }
  }
  return Array.from(byTs.values()).sort((a, b) => a.t - b.t);
}
