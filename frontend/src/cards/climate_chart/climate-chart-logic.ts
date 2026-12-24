/**
 * Pure time-series parsing, peak-preserving downsampling, multi-series Y-axis
 * domain computation, SVG path builders, and formatting helpers for
 * `custom:meltem-climate-chart-card`.
 */

import { extractHaErrorMessage } from "../../errors.ts";
import type { ClimateChartCardI18nKey } from "../../generated/i18n/climate_chart.ts";
import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  formatAirflow,
  formatDateTime,
  formatDecimal,
  formatPercent,
  formatSignedDecimal,
} from "../../shared/format.ts";
import type { ClimateChartScope, ClimateHistoryMetaPayload, HassEntityState } from "../../types.ts";

export type MeltemChartMetric = "airflow" | "temp" | "co2" | "voc" | "humidity" | "hrv" | "thermal";
export type HumidityChartMode = "rh" | "abs";
export type MeltemChartRange = "6h" | "24h" | "7d" | "30d";
export type ChartStepMode = "linear" | "step-after";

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

export type ChartSeriesLabelKey = ClimateChartCardI18nKey | CommonUiI18nKey;

export interface ChartSeriesDescriptor {
  key: string;
  labelKey?: ChartSeriesLabelKey;
  labelText?: string;
  entityId?: string;
  unitKey?: string;
  liveFallback?: number | null;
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
/** Vertical inner plot inset (SVG user units) so strokes & markers at min/max never clip. */
export const PLOT_PAD_Y = 6;
export const MAX_DOWNSAMPLE_BUCKETS = 90;
export const HISTORY_REFRESH_MS = 5 * 60 * 1000;
/** Gap threshold for hourly `7d` statistics (`1.5 h`, DST-safe in UTC epoch ms). */
export const STATS_GAP_MS = 1.5 * 3_600_000;
/** Gap threshold for daily `30d` statistics (`36 h`, DST-safe in UTC epoch ms). */
export const STATS_GAP_MS_DAY = 36 * 3_600_000;

const _AXIS_7D_DATE_OPTS: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric" };
const _AXIS_30D_DATE_OPTS: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
const _AXIS_TIME_OPTS: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
const _TOOLTIP_7D_OPTS: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
};
const _TOOLTIP_30D_OPTS: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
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
  "30d": 24 * 30,
};

export const METRIC_COLORS: Readonly<Record<MeltemChartMetric, string>> = {
  airflow: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
  temp: "var(--mc-color-extract, var(--mv-extract-color, #f57c00))",
  co2: "var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",
  voc: "var(--mc-color-voc, var(--mv-voc-color, #db2777))",
  humidity: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
  hrv: "var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",
  thermal: "var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",
};

export const METRIC_ICONS: Readonly<Record<MeltemChartMetric, string>> = {
  airflow: "mdi:weather-windy",
  temp: "mdi:thermometer",
  co2: "mdi:molecule",
  voc: "mdi:air-purifier",
  humidity: "mdi:water-percent",
  hrv: "mdi:swap-horizontal-circle-outline",
  thermal: "mdi:fire",
};

export const MULTI_ROOM_PALETTE: ReadonlyArray<{ color: string; dash?: string }> = [
  { color: "var(--mc-room-0, #0288d1)" },
  { color: "var(--mc-room-1, #f57c00)" },
  { color: "var(--mc-room-2, #10b981)" },
  { color: "var(--mc-room-3, #8b5cf6)" },
  { color: "var(--mc-room-4, #db2777)", dash: "6 3" },
  { color: "var(--mc-room-5, #00897b)", dash: "3 3" },
  { color: "var(--mc-room-6, #dc2626)", dash: "8 3 2 3" },
  { color: "var(--mc-room-7, #607d8b)", dash: "2 3" },
];

export const ABS_HUMIDITY_SERIES_DEFS: readonly ChartSeriesDescriptor[] = [
  {
    key: "absolute_humidity_extract_air",
    labelKey: "series_abs_humidity_room",
    color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
  },
  {
    key: "absolute_humidity_supply_air",
    labelKey: "series_abs_humidity_supply",
    color: "var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",
    dash: "4 3",
  },
];

export const METRIC_SERIES_DEFS: Readonly<
  Record<MeltemChartMetric, readonly ChartSeriesDescriptor[]>
> = {
  airflow: [
    {
      key: "supply_air_flow",
      labelKey: "supply",
      color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
      strokeWidth: 2.6,
      areaFill: true,
    },
    {
      key: "extract_air_flow",
      labelKey: "extract",
      color: "var(--mc-color-extract, var(--mv-extract-color, #f57c00))",
      dash: "6 6",
      strokeWidth: 2.3,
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
      labelKey: "supply",
      color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
    },
    {
      key: "outdoor_air_temperature",
      labelKey: "outdoor_air",
      color: "var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",
    },
    {
      key: "exhaust_temperature",
      labelKey: "exhaust",
      color: "var(--mc-color-exhaust, var(--mv-exhaust-color, #78909c))",
      dash: "4 3",
    },
  ],
  co2: [
    {
      key: "co2_extract_air",
      labelKey: "co2",
      color: "var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",
      areaFill: true,
    },
  ],
  voc: [
    {
      key: "voc_supply_air",
      labelKey: "series_voc_supply",
      color: "var(--mc-color-voc, var(--mv-voc-color, #db2777))",
      areaFill: true,
    },
    {
      key: "voc_extract_air",
      labelKey: "series_voc_extract",
      color: "var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",
      dash: "4 3",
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
  thermal: [
    {
      key: "heat_recovery_power",
      labelKey: "series_recovery_power",
      color: "var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",
      areaFill: true,
    },
    {
      key: "heat_loss_power",
      labelKey: "heat_loss",
      color: "var(--mc-color-extract, var(--mv-extract-color, #f57c00))",
      dash: "6 4",
    },
  ],
};

const _ALL_METRICS: readonly MeltemChartMetric[] = [
  "airflow",
  "temp",
  "co2",
  "voc",
  "humidity",
  "hrv",
  "thermal",
];

/** Return whether `metric` + `range` should render honest state plateaus (`step-after`) or linear ramps. */
export function seriesStepMode(metric: MeltemChartMetric, range: MeltemChartRange): ChartStepMode {
  return metric === "airflow" && (range === "6h" || range === "24h") ? "step-after" : "linear";
}

/** Return true for long-term Recorder statistics ranges (`7d` hourly, `30d` daily). */
export function isStatisticsRange(range: MeltemChartRange): boolean {
  return range === "7d" || range === "30d";
}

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
 * marking missing buckets (`dt > gapMs`) or explicit null buckets with `gapBefore` / `gapAfter`.
 */
export function parseStatisticsSeries(
  rawResult: unknown,
  entityId: string,
  gapMs: number = STATS_GAP_MS,
): ChartPoint[] {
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
    if (prev && (sawGap || rec.pt.t - prev.t > gapMs)) {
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

/** Return whether relative humidity (`% RH`) history sensors are enabled for `meta`. */
export function supportsRelativeHumidity(meta: ClimateHistoryMetaPayload | null): boolean {
  if (!meta?.found) return false;
  if (meta.scope === "house") {
    return (meta.compare_units ?? []).some((u) => Boolean(u.entities.humidity_extract_air));
  }
  return Boolean(meta.entities.humidity_extract_air || meta.entities.humidity_supply_air);
}

/** Return whether absolute humidity (`g/m³`) history sensors are enabled for `meta`. */
export function supportsAbsoluteHumidity(meta: ClimateHistoryMetaPayload | null): boolean {
  if (!meta?.found) return false;
  if (meta.scope === "house") {
    return (meta.compare_units ?? []).some((u) =>
      Boolean(u.entities.absolute_humidity_extract_air),
    );
  }
  return Boolean(
    meta.entities.absolute_humidity_extract_air || meta.entities.absolute_humidity_supply_air,
  );
}

/** Return true when `metric` in `meta` renders one comparison curve per room. */
export function isMultiRoomComparison(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
): boolean {
  return Boolean(
    meta?.found &&
      meta.scope === "house" &&
      metric !== "airflow" &&
      metric !== "thermal" &&
      (meta.compare_units?.length ?? 0) > 0,
  );
}

/** Resolve the underlying Home Assistant entity ID for a series descriptor. */
export function seriesEntityId(
  descriptor: ChartSeriesDescriptor,
  meta: ClimateHistoryMetaPayload | null,
): string | undefined {
  return descriptor.entityId ?? meta?.entities?.[descriptor.key];
}

function _compareEntityKeyForMetric(
  metric: MeltemChartMetric,
  unitEntities: Readonly<Record<string, string>>,
  useAbsHumidity: boolean,
): string | null {
  switch (metric) {
    case "temp":
      return "extract_air_temperature";
    case "co2":
      return "co2_extract_air";
    case "voc":
      return unitEntities.voc_supply_air ? "voc_supply_air" : "voc_extract_air";
    case "humidity":
      return useAbsHumidity ? "absolute_humidity_extract_air" : "humidity_extract_air";
    case "hrv":
      return "heat_recovery_efficiency";
    default:
      return null;
  }
}

/** Return the series descriptors backed by enabled entities in `meta`. */
export function seriesForMetric(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  humidityMode: HumidityChartMode = "rh",
): ChartSeriesDescriptor[] {
  if (!meta) return [];
  const useAbs = metric === "humidity" && humidityMode === "abs" && supportsAbsoluteHumidity(meta);
  if (isMultiRoomComparison(metric, meta)) {
    const compareUnits = meta.compare_units ?? [];
    const out: ChartSeriesDescriptor[] = [];
    for (let idx = 0; idx < compareUnits.length; idx += 1) {
      const unit = compareUnits[idx];
      const entityKey = _compareEntityKeyForMetric(metric, unit.entities, useAbs);
      if (!entityKey) continue;
      const eid = unit.entities[entityKey];
      if (!eid) continue;
      const pal = MULTI_ROOM_PALETTE[idx % MULTI_ROOM_PALETTE.length];
      const dash = idx >= MULTI_ROOM_PALETTE.length ? (pal.dash ? "2 2 6 2" : "5 3") : pal.dash;
      out.push({
        key: `room_${unit.key}`,
        labelText: unit.name,
        entityId: eid,
        unitKey: unit.key,
        liveFallback: unit.live[entityKey] ?? null,
        color: pal.color,
        dash,
        strokeWidth: 2.2,
      });
    }
    return out;
  }
  if (!meta.entities) return [];
  if (useAbs) {
    return ABS_HUMIDITY_SERIES_DEFS.filter((s) => Boolean(meta.entities[s.key]));
  }
  return METRIC_SERIES_DEFS[metric].filter((s) => Boolean(meta.entities[s.key]));
}

/** Return all metric tabs that have at least one enabled entity in `meta`. */
export function availableMetricsForMeta(
  meta: ClimateHistoryMetaPayload | null,
): MeltemChartMetric[] {
  if (!meta?.found) return [];
  return _ALL_METRICS.filter(
    (metric) =>
      seriesForMetric(metric, meta, "rh").length > 0 ||
      (metric === "humidity" && seriesForMetric("humidity", meta, "abs").length > 0),
  );
}

function _metricForEntityKey(entityKey: string): MeltemChartMetric | null {
  if (entityKey.includes("temperature")) return "temp";
  if (entityKey.includes("flow") || entityKey === "airflow_balance") return "airflow";
  if (entityKey.includes("co2")) return "co2";
  if (entityKey.includes("voc")) return "voc";
  if (entityKey.includes("humidity")) return "humidity";
  if (entityKey.includes("power")) return "thermal";
  if (entityKey.includes("heat_recovery")) return "hrv";
  return null;
}

/** Resolve the active Home Assistant display unit for a metric from entity state attributes. */
export function resolveMetricDisplayUnit(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  states: Record<string, HassEntityState | undefined> | undefined,
  humidityMode: HumidityChartMode = "rh",
  fallbackTempUnit?: string | null,
): string {
  if (meta && states) {
    const defs = seriesForMetric(metric, meta, humidityMode);
    for (const s of defs) {
      const eid = seriesEntityId(s, meta);
      const rawUnit = eid ? states[eid]?.attributes?.unit_of_measurement : undefined;
      if (typeof rawUnit === "string" && rawUnit.trim()) {
        return rawUnit.trim();
      }
    }
  }
  if (metric === "temp" && typeof fallbackTempUnit === "string" && fallbackTempUnit.trim()) {
    return fallbackTempUnit.trim();
  }
  return metricYAxisUnit(metric, humidityMode);
}

/** Convert a native backend `meta.live` reading (`°C`, `m³/h`, `W`) into `displayUnit` when overridden in HA. */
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
  if (metric === "thermal") {
    if (unit === "kW") return nativeValue / 1000;
    return nativeValue;
  }
  return nativeValue;
}

/** Build optional `units` parameter for `recorder/statistics_during_period` matching HA display units. */
export function statisticsUnitsForMetric(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  states: Record<string, HassEntityState | undefined> | undefined,
  humidityMode: HumidityChartMode = "rh",
): Record<string, string> | undefined {
  if (!meta || !states) return undefined;
  const defs = seriesForMetric(metric, meta, humidityMode);
  let attrUnit: string | null = null;
  for (const s of defs) {
    const eid = seriesEntityId(s, meta);
    const rawUnit = eid ? states[eid]?.attributes?.unit_of_measurement : undefined;
    if (typeof rawUnit === "string" && rawUnit.trim()) {
      attrUnit = rawUnit.trim();
      break;
    }
  }
  if (!attrUnit) return undefined;
  if (metric === "temp") return { temperature: attrUnit };
  if (metric === "airflow") return { volume_flow_rate: attrUnit };
  if (metric === "thermal") return { power: attrUnit };
  return undefined;
}

/** Resolve live reading for one series descriptor (single-room or multi-room compare). */
export function resolveSeriesLiveValue(
  descriptor: ChartSeriesDescriptor,
  states: Record<string, HassEntityState | undefined> | undefined,
  meta: ClimateHistoryMetaPayload | null,
  metric: MeltemChartMetric,
  displayUnit?: string,
): LiveValueResult {
  const eid = seriesEntityId(descriptor, meta);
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
  const fallback =
    descriptor.liveFallback !== undefined ? descriptor.liveFallback : meta?.live?.[descriptor.key];
  if (typeof fallback === "number" && Number.isFinite(fallback)) {
    const converted = displayUnit
      ? convertNativeToDisplayUnit(metric, fallback, displayUnit)
      : fallback;
    return { value: converted, unavailable: false };
  }
  if (descriptor.unitKey) {
    const unit = meta?.compare_units?.find((u) => u.key === descriptor.unitKey);
    return { value: null, unavailable: unit ? !unit.available : meta?.available === false };
  }
  return { value: null, unavailable: meta?.available === false };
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
  humidityMode: HumidityChartMode = "rh",
): number | null {
  if (!meta || meta.scope === "house") return null;
  if (metric === "co2" && typeof meta.co2_starting_point === "number") {
    return meta.co2_starting_point;
  }
  if (
    metric === "humidity" &&
    humidityMode === "rh" &&
    typeof meta.humidity_starting_point === "number"
  ) {
    return meta.humidity_starting_point;
  }
  return null;
}

/** Return whether sensor control is currently active for a threshold-bearing metric (`null` if unknown). */
export function isThresholdControlActive(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
): boolean | null {
  const mode = meta?.operation_mode;
  if (!mode) return null;
  if (metric === "co2") {
    return mode === "co2_control" || mode === "automatic";
  }
  if (metric === "humidity") {
    return mode === "humidity_control" || mode === "automatic";
  }
  return null;
}

const _NICE_STEP_FACTORS = [1, 2, 2.5, 5, 10] as const;

function _buildCandidateTicks(
  lo: number,
  hi: number,
  step: number,
  clampZero: boolean,
  clampHundred: boolean,
): number[] {
  const niceMin = clampZero
    ? Math.max(0, Math.floor(lo / step) * step)
    : Math.floor(lo / step) * step;
  const niceMax = clampHundred
    ? Math.min(100, Math.ceil(hi / step) * step)
    : Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let tick = niceMin; tick <= niceMax + step * 0.001; tick += step) {
    const raw = Number(tick.toFixed(4));
    const rounded = raw === 0 ? 0 : raw;
    if (ticks.length === 0 || ticks[ticks.length - 1] !== rounded) {
      ticks.push(rounded);
    }
    if (ticks.length > 9) break;
  }
  return ticks;
}

/**
 * Select clean, tight Y-axis ticks targeting 4–5 intervals (5–6 ticks) so curves
 * fill the vertical stage without jumping prematurely to coarse 10 °C / 50 m³/h steps.
 */
function _selectNiceTicks(
  lo: number,
  hi: number,
  clampZero: boolean,
  clampHundred: boolean,
): number[] {
  const span = Math.max(0.001, hi - lo);
  const rawStep = span / 5;
  const exp = Math.floor(Math.log10(rawStep));
  const candidates: number[] = [];
  for (const e of [exp - 1, exp, exp + 1]) {
    const pow = 10 ** e;
    for (const f of _NICE_STEP_FACTORS) {
      const s = Number((f * pow).toPrecision(6));
      if (s > 0 && !candidates.includes(s)) candidates.push(s);
    }
  }
  candidates.sort((a, b) => a - b);

  let bestTicks: number[] | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const step of candidates) {
    const ticks = _buildCandidateTicks(lo, hi, step, clampZero, clampHundred);
    const intervals = ticks.length - 1;
    if (intervals < 3 || intervals > 6) continue;
    const domSpan = Math.max(0.001, ticks[ticks.length - 1] - ticks[0]);
    const waste = (domSpan - span) / domSpan;
    // Prefer 4–5 intervals with minimal unused headroom; penalize 6 intervals slightly.
    const intervalPenalty = intervals === 6 ? 0.14 : intervals === 3 ? 0.08 : 0;
    const score = waste + intervalPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestTicks = ticks;
    }
  }
  if (bestTicks) return bestTicks;
  const fallbackExp = Math.floor(Math.log10(Math.max(0.001, span / 4)));
  return _buildCandidateTicks(lo, hi, 10 ** fallbackExp, clampZero, clampHundred);
}

/** Compute clean Y-axis domain & ticks covering all active series and optional threshold. */
export function computeMultiSeriesYDomain(
  metric: MeltemChartMetric,
  seriesMap: Readonly<Record<string, readonly ChartPoint[]>>,
  thresholdValue: number | null = null,
  includeMinMax = true,
  displayUnit?: string,
  humidityMode: HumidityChartMode = "rh",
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

  const isAbsHum = metric === "humidity" && humidityMode === "abs";
  const unit = displayUnit?.trim() || metricYAxisUnit(metric, humidityMode);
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
    if (metric === "voc") return { min: 0, max: 1000, ticks: [0, 250, 500, 750, 1000] };
    if (isAbsHum) return { min: 0, max: 16, ticks: [0, 4, 8, 12, 16] };
    if (metric === "humidity") return { min: 30, max: 80, ticks: [30, 40, 50, 60, 70, 80] };
    if (metric === "thermal") {
      if (unit === "kW") return { min: 0, max: 1, ticks: [0, 0.25, 0.5, 0.75, 1] };
      return { min: 0, max: 500, ticks: [0, 100, 200, 300, 400, 500] };
    }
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
  } else if (metric === "thermal") {
    lo = 0;
    hi = Math.max(hi, unit === "kW" ? 0.5 : 50);
  } else {
    const minSpan =
      metric === "temp"
        ? unit === "°F" || unit === "F"
          ? 8
          : 4
        : metric === "co2"
          ? 300
          : metric === "voc"
            ? 200
            : isAbsHum
              ? 3
              : metric === "hrv"
                ? 20
                : 20;
    if (hi - lo < minSpan) {
      const mid = (lo + hi) / 2;
      lo = mid - minSpan / 2;
      hi = mid + minSpan / 2;
    }
  }

  const pad = (hi - lo) * 0.06;
  if (metric !== "airflow" && metric !== "thermal") lo -= pad;
  hi += pad;

  const clampZero =
    metric === "airflow" ||
    metric === "thermal" ||
    metric === "co2" ||
    metric === "voc" ||
    metric === "humidity" ||
    metric === "hrv";
  const clampHundred = (metric === "humidity" && !isAbsHum) || metric === "hrv";

  if (clampZero) lo = Math.max(0, lo);
  if (clampHundred) hi = Math.min(100, hi);

  const ticks = _selectNiceTicks(lo, hi, clampZero, clampHundred);
  return {
    min: ticks[0] ?? lo,
    max: ticks[ticks.length - 1] ?? hi,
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
 * Sample a sorted history series at `targetMs` using linear interpolation or
 * `step-after` plateau holding matching the rendered SVG curve.
 * Returns `null` inside outage/statistics gaps (`gapBefore`) and outside the recorded span
 * unless `clampEnds` is explicitly set to `true`.
 */
export function interpolateSeriesAtTimestamp(
  points: readonly ChartPoint[],
  targetMs: number,
  clampEnds = false,
  stepMode: ChartStepMode = "linear",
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
  if (stepMode === "step-after") return a.v;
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
  const innerH = PLOT_H - 2 * PLOT_PAD_Y;
  return PLOT_H - PLOT_PAD_Y - ((clamped - yDomain.min) / span) * innerH;
}

function _buildSegmentLinePath(
  points: readonly ChartPoint[],
  startMs: number,
  endMs: number,
  yDomain: YDomain,
  stepMode: ChartStepMode = "linear",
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
      if (idx === 0) return `M${x},${y}`;
      if (stepMode === "step-after") return `H${x} V${y}`;
      return `L${x},${y}`;
    })
    .join(" ");
}

export function buildLinePath(
  points: readonly ChartPoint[],
  startMs: number,
  endMs: number,
  yDomain: YDomain,
  stepMode: ChartStepMode = "linear",
): string {
  if (points.length === 0) return "";
  return splitSeriesSegments(points)
    .map((seg) => _buildSegmentLinePath(seg, startMs, endMs, yDomain, stepMode))
    .filter(Boolean)
    .join(" ");
}

export function buildAreaPath(
  points: readonly ChartPoint[],
  startMs: number,
  endMs: number,
  yDomain: YDomain,
  stepMode: ChartStepMode = "linear",
): string {
  if (points.length < 2) return "";
  const baseY = yForValue(yDomain.min, yDomain).toFixed(2);
  const parts: string[] = [];
  for (const seg of splitSeriesSegments(points)) {
    if (seg.length < 2) continue;
    const line = _buildSegmentLinePath(seg, startMs, endMs, yDomain, stepMode);
    const lastX = xForTime(seg[seg.length - 1].t, startMs, endMs).toFixed(2);
    const firstX = xForTime(seg[0].t, startMs, endMs).toFixed(2);
    parts.push(`${line} L${lastX},${baseY} L${firstX},${baseY} Z`);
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

export interface TempDeltaPolygons {
  gainPath: string;
  coolingPath: string;
  avgDelta: number | null;
  mode: "gain" | "cooling" | "mixed" | "none";
}

function _encodeTempDeltaRun(
  pairs: ReadonlyArray<{ t: number; sup: number; out: number }>,
  startMs: number,
  endMs: number,
  yDomain: YDomain,
): string {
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
}

/**
 * Build separate heating-gain (`supply >= outdoor`) and summer-cooling
 * (`supply < outdoor`) SVG polygons between Outdoor and Supply temperatures,
 * breaking cleanly across outage gaps and exact zero-crossings.
 */
export function buildTempDeltaPolygons(
  supplyPts: readonly ChartPoint[],
  outdoorPts: readonly ChartPoint[],
  startMs: number,
  endMs: number,
  yDomain: YDomain,
): TempDeltaPolygons {
  if (supplyPts.length < 2 || outdoorPts.length === 0) {
    return { gainPath: "", coolingPath: "", avgDelta: null, mode: "none" };
  }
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
  if (timestamps.length < 2) {
    return { gainPath: "", coolingPath: "", avgDelta: null, mode: "none" };
  }

  const clamp = !useOverlap;
  type Pair = { t: number; sup: number; out: number };
  const rawRuns: Pair[][] = [];
  let current: Pair[] = [];

  const flushRaw = (): void => {
    if (current.length >= 2) rawRuns.push(current);
    current = [];
  };

  for (const ts of timestamps) {
    const supVal = interpolateSeriesAtTimestamp(supplyPts, ts, clamp);
    const outVal = interpolateSeriesAtTimestamp(outdoorPts, ts, clamp);
    if (supVal === null || outVal === null) {
      flushRaw();
      continue;
    }
    if (current.length > 0) {
      const prevTs = current[current.length - 1].t;
      const midTs = (prevTs + ts) / 2;
      if (
        interpolateSeriesAtTimestamp(supplyPts, midTs, clamp) === null ||
        interpolateSeriesAtTimestamp(outdoorPts, midTs, clamp) === null
      ) {
        flushRaw();
      }
    }
    current.push({ t: ts, sup: supVal, out: outVal });
  }
  flushRaw();

  const gainRuns: Pair[][] = [];
  const coolingRuns: Pair[][] = [];
  let weightedSum = 0;
  let totalWeight = 0;

  for (const run of rawRuns) {
    let sub: Pair[] = [run[0]];
    let subSign = run[0].sup - run[0].out >= 0 ? 1 : -1;

    const pushSub = (arr: Pair[], sign: number): void => {
      if (arr.length < 2 || !arr.some((p) => Math.abs(p.sup - p.out) > 0.2)) return;
      if (sign >= 0) gainRuns.push(arr);
      else coolingRuns.push(arr);
    };

    for (let i = 1; i < run.length; i += 1) {
      const prev = run[i - 1];
      const next = run[i];
      const dPrev = prev.sup - prev.out;
      const dNext = next.sup - next.out;
      const dt = Math.max(0, next.t - prev.t);
      if (dt > 0) {
        weightedSum += ((dPrev + dNext) / 2) * dt;
        totalWeight += dt;
      }
      const nextSign = dNext >= 0 ? 1 : -1;
      if ((dPrev > 0 && dNext < 0) || (dPrev < 0 && dNext > 0)) {
        const frac = Math.abs(dPrev) / (Math.abs(dPrev) + Math.abs(dNext));
        const crossT = prev.t + frac * (next.t - prev.t);
        const crossV = prev.sup + frac * (next.sup - prev.sup);
        const crossPt: Pair = { t: crossT, sup: crossV, out: crossV };
        sub.push(crossPt);
        pushSub(sub, subSign);
        sub = [crossPt, next];
        subSign = nextSign;
      } else {
        if (dPrev === 0 && dNext !== 0) {
          subSign = nextSign;
        }
        sub.push(next);
      }
    }
    pushSub(sub, subSign);
  }

  const gainPath = gainRuns
    .map((pairs) => _encodeTempDeltaRun(pairs, startMs, endMs, yDomain))
    .join(" ");
  const coolingPath = coolingRuns
    .map((pairs) => _encodeTempDeltaRun(pairs, startMs, endMs, yDomain))
    .join(" ");
  const avgDelta = totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 10) / 10 : null;
  const mode: TempDeltaPolygons["mode"] =
    gainPath && coolingPath ? "mixed" : gainPath ? "gain" : coolingPath ? "cooling" : "none";
  return { gainPath, coolingPath, avgDelta, mode };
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
  const { gainPath, coolingPath } = buildTempDeltaPolygons(
    supplyPts,
    outdoorPts,
    startMs,
    endMs,
    yDomain,
  );
  return [gainPath, coolingPath].filter(Boolean).join(" ");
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

export function resolveYTickDecimals(
  _metric: MeltemChartMetric,
  ticks: readonly number[],
  _humidityMode: HumidityChartMode = "rh",
): number {
  if (ticks.some((t) => Math.abs(Math.round(t * 10) - t * 10) > 1e-4)) {
    return 2;
  }
  if (ticks.some((t) => Math.abs(Math.round(t) - t) > 1e-4)) {
    return 1;
  }
  return 0;
}

export function metricYAxisUnit(
  metric: MeltemChartMetric,
  humidityMode: HumidityChartMode = "rh",
): string {
  switch (metric) {
    case "airflow":
      return "m³/h";
    case "temp":
      return "°C";
    case "co2":
    case "voc":
      return "ppm";
    case "humidity":
      return humidityMode === "abs" ? "g/m³" : "%";
    case "hrv":
      return "%";
    case "thermal":
      return "W";
  }
}

export function formatChartValue(
  metric: MeltemChartMetric,
  value: number | null,
  lang: string,
  unit?: string,
  humidityMode: HumidityChartMode = "rh",
): string {
  if (value === null || !Number.isFinite(value)) return "—";
  if (metric === "airflow") {
    const u = unit?.trim() || "m³/h";
    if (u === "m³/h") return formatAirflow(value);
    const decimals = u === "L/s" || u === "l/s" || u === "m³/min" ? 1 : 0;
    return `${formatDecimal(value, decimals, lang)}\u00a0${u}`;
  }
  if (metric === "temp") {
    const u = unit?.trim() || "°C";
    return `${formatDecimal(value, 1, lang)}\u00a0${u}`;
  }
  if (metric === "co2" || metric === "voc") {
    const u = unit?.trim() || "ppm";
    return `${Math.round(value)}\u00a0${u}`;
  }
  if (metric === "thermal") {
    const u = unit?.trim() || "W";
    const decimals = u === "kW" ? 2 : 0;
    return `${formatDecimal(value, decimals, lang)}\u00a0${u}`;
  }
  if (metric === "humidity" && (humidityMode === "abs" || unit?.trim() === "g/m³")) {
    const u = unit?.trim() || "g/m³";
    return `${formatDecimal(value, 1, lang)}\u00a0${u}`;
  }
  return formatPercent(value, 0, lang);
}

/** Format a signed airflow balance, temperature delta, or moisture delta (`+5\u00a0m³/h`, `−1.4\u00a0°C`, `−2.1\u00a0g/m³`). */
export function formatSignedChartDelta(
  metric: "airflow" | "temp" | "abs_humidity",
  value: number,
  lang: string,
  unit?: string,
): string {
  if (!Number.isFinite(value)) return "—";
  if (metric === "airflow") {
    const u = unit?.trim() || "m³/h";
    if (u === "m³/h") return formatAirflow(value, true);
    const decimals = u === "L/s" || u === "l/s" || u === "m³/min" ? 1 : 0;
    return `${formatSignedDecimal(value, decimals, lang)}\u00a0${u}`;
  }
  if (metric === "abs_humidity") {
    const u = unit?.trim() || "g/m³";
    return `${formatSignedDecimal(value, 1, lang)}\u00a0${u}`;
  }
  const u = unit?.trim() || "°C";
  return `${formatSignedDecimal(value, 1, lang)}\u00a0${u}`;
}

export function formatAxisTime(tsMs: number, range: MeltemChartRange, lang: string): string {
  if (range === "30d") return formatDateTime(tsMs, _AXIS_30D_DATE_OPTS, lang);
  if (range === "7d") return formatDateTime(tsMs, _AXIS_7D_DATE_OPTS, lang);
  return formatDateTime(tsMs, _AXIS_TIME_OPTS, lang);
}

export interface XAxisTick {
  frac: number;
  label: string;
  align: "start" | "mid" | "end";
  isSecondary: boolean;
}

export interface DayBoundaryMarker {
  frac: number;
  label: string;
}

/**
 * Compute X-axis ticks aligned cleanly to local calendar day boundaries for
 * `7d` / `30d` statistics windows, and evenly spaced 25% ticks for `6h` / `24h`.
 */
export function computeXAxisTicks(
  startMs: number,
  endMs: number,
  range: MeltemChartRange,
  lang: string,
): XAxisTick[] {
  const span = Math.max(1, endMs - startMs);
  if (range === "6h" || range === "24h") {
    const fracs = [0, 0.25, 0.5, 0.75, 1] as const;
    return fracs.map((f, idx) => ({
      frac: f,
      label: formatAxisTime(startMs + f * span, range, lang),
      align: idx === 0 ? "start" : idx === fracs.length - 1 ? "end" : "mid",
      isSecondary: idx === 1 || idx === 3,
    }));
  }

  // Collect local midnights strictly inside the window.
  const firstDate = new Date(startMs);
  const nextMidnight = new Date(
    firstDate.getFullYear(),
    firstDate.getMonth(),
    firstDate.getDate() + 1,
    0,
    0,
    0,
    0,
  );
  const midnights: number[] = [];
  const cursor = new Date(nextMidnight.getTime());
  while (cursor.getTime() < endMs) {
    midnights.push(cursor.getTime());
    cursor.setDate(cursor.getDate() + 1);
  }

  if (range === "7d") {
    // Pick up to 5 day-aligned ticks with clean spacing so labels never collide.
    const chosen: number[] = [];
    const stride = midnights.length > 5 ? 2 : 1;
    for (let i = 0; i < midnights.length; i += stride) {
      const f = (midnights[i] - startMs) / span;
      if (f >= 0.04 && f <= 0.96) {
        chosen.push(midnights[i]);
      }
    }
    if (chosen.length >= 2) {
      return chosen.map((ts, idx) => ({
        frac: (ts - startMs) / span,
        label: formatAxisTime(ts, "7d", lang),
        align: "mid",
        isSecondary: chosen.length >= 3 && idx % 2 === 1,
      }));
    }
  } else {
    // `30d`: sample ~5 day-boundary dates cleanly spaced across the month.
    const stepDays = Math.max(1, Math.round(midnights.length / 5));
    const chosen: number[] = [];
    for (let i = Math.floor(stepDays / 2); i < midnights.length; i += stepDays) {
      const f = (midnights[i] - startMs) / span;
      if (f >= 0.06 && f <= 0.94) {
        chosen.push(midnights[i]);
      }
    }
    if (chosen.length >= 2) {
      return chosen.map((ts, idx) => ({
        frac: (ts - startMs) / span,
        label: formatAxisTime(ts, "30d", lang),
        align: "mid",
        isSecondary: chosen.length >= 3 && idx % 2 === 1,
      }));
    }
  }

  const fallbackFracs = [0, 0.25, 0.5, 0.75, 1] as const;
  return fallbackFracs.map((f, idx) => ({
    frac: f,
    label: formatAxisTime(startMs + f * span, range, lang),
    align: idx === 0 ? "start" : idx === fallbackFracs.length - 1 ? "end" : "mid",
    isSecondary: idx === 1 || idx === 3,
  }));
}

/** Return local midnight boundary markers inside a `24h` window (empty for other ranges). */
export function computeMidnightMarkers(
  startMs: number,
  endMs: number,
  range: MeltemChartRange,
  lang: string,
): DayBoundaryMarker[] {
  if (range !== "24h") return [];
  const span = Math.max(1, endMs - startMs);
  const startDate = new Date(startMs);
  const cursor = new Date(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate() + 1,
    0,
    0,
    0,
    0,
  );
  const markers: DayBoundaryMarker[] = [];
  while (cursor.getTime() < endMs) {
    const ts = cursor.getTime();
    const frac = (ts - startMs) / span;
    if (frac >= 0.08 && frac <= 0.92) {
      markers.push({
        frac,
        label: formatDateTime(ts, _AXIS_7D_DATE_OPTS, lang),
      });
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return markers;
}

/** Find the maximum point `{ t, v }` across a single series. */
export function findSeriesPeak(points: readonly ChartPoint[]): ChartPoint | null {
  if (points.length === 0) return null;
  let peak = points[0];
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].v > peak.v) peak = points[i];
  }
  return peak;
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
  if (range === "30d") {
    return formatDateTime(tsMs, _TOOLTIP_30D_OPTS, lang);
  }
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
