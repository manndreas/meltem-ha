/**
 * Pure time-series parsing, peak-preserving downsampling, multi-series Y-axis
 * domain computation, SVG path builders, and formatting helpers for
 * `custom:meltem-climate-chart-card`.
 */

import { extractHaErrorCode, extractHaErrorMessage } from "../../errors.ts";
import {
  convertAirflow,
  convertPower,
  convertTemperature,
  formatAirflow,
  formatDateTime,
  formatDecimal,
  formatPercent,
  formatSignedDecimal,
  ownGet,
  resolveDisplayUnits,
} from "../../shared/format.ts";
import type {
  ClimateChartScope,
  ClimateCompareUnitPayload,
  ClimateHistoryMetaPayload,
  ClimateHistoryUnitOptionPayload,
  HassEntities,
  HomeAssistant,
} from "../../types.ts";
import {
  ALL_CHART_METRICS,
  type ChartSeriesDescriptor,
  type ChartStepMode,
  getMetricViewSpec,
  type HouseAggregateKind,
  type HouseAirflowMode,
  type HouseTempMode,
  type HumidityChartMode,
  MAX_FOCUSED_ROOMS,
  MAX_TOOLTIP_ROWS,
  METRIC_VIEW_SPECS,
  type MeltemChartMetric,
  type MeltemChartRange,
  MULTI_ROOM_BAND_THRESHOLD,
  type MultiRoomDisplayMode,
  ROOM_BAND_MEAN_KEY,
  type YDomain,
} from "./climate-chart-specs.ts";

export {
  ALL_CHART_METRICS,
  type ChartSeriesDescriptor,
  type ChartStepMode,
  getMetricViewSpec,
  type HouseAggregateKind,
  type HouseAirflowMode,
  type HouseTempMode,
  type HumidityChartMode,
  MAX_FOCUSED_ROOMS,
  MAX_TOOLTIP_ROWS,
  METRIC_VIEW_SPECS,
  type MeltemChartMetric,
  type MeltemChartRange,
  MULTI_ROOM_BAND_THRESHOLD,
  type MultiRoomDisplayMode,
  ROOM_BAND_MEAN_KEY,
  type YDomain,
};
export type StatusBandKind = "intensive" | "frost" | "cross_vent";

export interface StatusBandInterval {
  readonly kind: StatusBandKind;
  readonly startMs: number;
  readonly endMs: number;
}

export interface DinReferenceLineSpec {
  readonly key: "fl" | "nl";
  readonly value: number;
}

export const HOUSE_TEMP_AVG_KEY = "house_temp_avg";
export const HOUSE_EXHAUST_AVG_KEY = "house_exhaust_avg";
export const HOUSE_SUPPLY_AVG_KEY = "house_supply_avg";
export const HOUSE_OUTDOOR_TEMP_KEY = "house_outdoor_temp";

export interface ChartPoint {
  readonly t: number;
  readonly v: number;
  readonly min?: number;
  readonly max?: number;
  /** True when an outage (`unavailable`/`unknown`) or hourly statistics gap precedes this point. */
  readonly gapBefore?: boolean;
  /** True when the raw history ended in an outage (`unavailable`/`unknown`) after this point. */
  readonly gapAfter?: boolean;
}

export interface ClimateChartCardConfig {
  type?: string;
  scope?: ClimateChartScope;
  unit?: string;
  entity?: string;
  default_metric?: MeltemChartMetric;
  default_range?: MeltemChartRange;
  default_house_temp_mode?: HouseTempMode;
  default_house_airflow_mode?: HouseAirflowMode;
  show_header?: boolean;
  show_unit_selector?: boolean;
  show_profile_badge?: boolean;
  compact_title?: boolean;
  language?: string;
}

export interface HistoryFetchSource {
  readonly key: string;
  readonly entityId: string;
}

export interface LiveTempSpread {
  readonly min: number;
  readonly max: number;
  readonly avg: number;
  readonly count: number;
}

export interface SeriesBounds {
  readonly min: number;
  readonly max: number;
}

export interface LiveValueResult {
  readonly value: number | null;
  readonly unavailable: boolean;
}

export const PLOT_W = 400;
export const PLOT_H = 164;
/** Vertical inner plot inset (SVG user units) so strokes & markers at min/max never clip. */
export const PLOT_PAD_Y = 6;
export const MAX_DOWNSAMPLE_BUCKETS = 90;
export const HISTORY_REFRESH_MS = 5 * 60 * 1000;
/** Gap threshold for hourly `7d` statistics (`1.5 h`, DST-safe in UTC epoch ms). */
export const STATS_GAP_MS = 1.5 * 3_600_000;
/** Gap threshold for daily `30d` / `365d` statistics (`36 h`, DST-safe in UTC epoch ms). */
export const STATS_GAP_MS_DAY = 36 * 3_600_000;

const _MAX_DATE_MS = 8_640_000_000_000_000;
const _MAX_LOCAL_MIDNIGHTS = 400;

const _AXIS_7D_DATE_OPTS: Readonly<Intl.DateTimeFormatOptions> = {
  weekday: "short",
  day: "numeric",
};
const _AXIS_30D_DATE_OPTS: Readonly<Intl.DateTimeFormatOptions> = {
  day: "numeric",
  month: "short",
};
const _AXIS_365D_MONTH_OPTS: Readonly<Intl.DateTimeFormatOptions> = {
  month: "short",
};
const _AXIS_365D_YEAR_OPTS: Readonly<Intl.DateTimeFormatOptions> = {
  month: "short",
  year: "2-digit",
};
const _AXIS_TIME_OPTS: Readonly<Intl.DateTimeFormatOptions> = {
  hour: "2-digit",
  minute: "2-digit",
};
const _TOOLTIP_7D_OPTS: Readonly<Intl.DateTimeFormatOptions> = {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
};
const _TOOLTIP_30D_OPTS: Readonly<Intl.DateTimeFormatOptions> = {
  weekday: "short",
  day: "numeric",
  month: "short",
};
const _TOOLTIP_365D_OPTS: Readonly<Intl.DateTimeFormatOptions> = {
  day: "numeric",
  month: "short",
  year: "numeric",
};
const _TOOLTIP_CROSS_DAY_OPTS: Readonly<Intl.DateTimeFormatOptions> = {
  weekday: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};
const _TOOLTIP_TIME_OPTS: Readonly<Intl.DateTimeFormatOptions> = {
  hour: "2-digit",
  minute: "2-digit",
};

export const RANGE_HOURS: Readonly<Record<MeltemChartRange, number>> = {
  "6h": 6,
  "24h": 24,
  "7d": 24 * 7,
  "30d": 24 * 30,
  "365d": 24 * 365,
};

export const METRIC_COLORS: Readonly<Record<MeltemChartMetric, string>> = {
  airflow: METRIC_VIEW_SPECS.airflow.color,
  temp: METRIC_VIEW_SPECS.temp.color,
  co2: METRIC_VIEW_SPECS.co2.color,
  voc: METRIC_VIEW_SPECS.voc.color,
  humidity: METRIC_VIEW_SPECS.humidity.color,
  hrv: METRIC_VIEW_SPECS.hrv.color,
  thermal: METRIC_VIEW_SPECS.thermal.color,
};

export const METRIC_ICONS: Readonly<Record<MeltemChartMetric, string>> = {
  airflow: METRIC_VIEW_SPECS.airflow.icon,
  temp: METRIC_VIEW_SPECS.temp.icon,
  co2: METRIC_VIEW_SPECS.co2.icon,
  voc: METRIC_VIEW_SPECS.voc.icon,
  humidity: METRIC_VIEW_SPECS.humidity.icon,
  hrv: METRIC_VIEW_SPECS.hrv.icon,
  thermal: METRIC_VIEW_SPECS.thermal.icon,
};

const _MULTI_ROOM_PALETTE: ReadonlyArray<{ readonly color: string; readonly dash?: string }> = [
  { color: "var(--mc-room-0, #0288d1)" },
  { color: "var(--mc-room-1, #f57c00)" },
  { color: "var(--mc-room-2, #10b981)" },
  { color: "var(--mc-room-3, #8b5cf6)" },
  { color: "var(--mc-room-4, #db2777)", dash: "6 3" },
  { color: "var(--mc-room-5, #00897b)", dash: "3 3" },
  { color: "var(--mc-room-6, #dc2626)", dash: "8 3 2 3" },
  { color: "var(--mc-room-7, #607d8b)", dash: "2 3" },
];

/** Return whether `metric` + `range` should render honest state plateaus (`step-after`) or linear ramps. */
export function seriesStepMode(metric: MeltemChartMetric, range: MeltemChartRange): ChartStepMode {
  return getMetricViewSpec(metric).stepMode(range);
}

/** Return true for long-term Recorder statistics ranges (`7d` hourly, `30d` / `365d` daily). */
export function isStatisticsRange(range: MeltemChartRange): boolean {
  return range === "7d" || range === "30d" || range === "365d";
}

function _normalizeEpochNumber(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  const ms = Math.abs(value) < 1e12 ? value * 1000 : value;
  if (Math.abs(ms) > _MAX_DATE_MS) return null;
  return ms === 0 ? 0 : ms;
}

/** Parse epoch seconds, epoch milliseconds, or ISO timestamp into epoch ms. */
export function toEpochMs(raw: unknown): number | null {
  if (typeof raw === "number") {
    return _normalizeEpochNumber(raw);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum)) {
      return _normalizeEpochNumber(asNum);
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) && Math.abs(parsed) <= _MAX_DATE_MS ? parsed : null;
  }
  return null;
}

export function parseFiniteState(raw: unknown): number | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    return raw === 0 ? 0 : raw;
  }
  if (typeof raw === "string") {
    const s = raw.trim().toLowerCase();
    if (!s || s === "unknown" || s === "unavailable" || s === "none") {
      return null;
    }
    const n = Number(s);
    if (!Number.isFinite(n)) return null;
    return n === 0 ? 0 : n;
  }
  return null;
}

function _sortAndDedupeByTime<T extends { readonly t: number }>(records: T[]): T[] {
  records.sort((a, b) => a.t - b.t);
  const deduped: T[] = [];
  for (const rec of records) {
    if (deduped.length > 0 && deduped[deduped.length - 1].t === rec.t) {
      deduped[deduped.length - 1] = rec;
    } else {
      deduped.push(rec);
    }
  }
  return deduped;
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
  valueTransform?: (value: number) => number,
): ChartPoint[] {
  if (!rawResult || typeof rawResult !== "object" || !Object.hasOwn(rawResult, entityId)) {
    return [];
  }
  const rawList = (rawResult as Record<string, unknown>)[entityId];
  if (!Array.isArray(rawList)) return [];

  const records: Array<{ readonly t: number; readonly v: number | null }> = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const ts =
      toEpochMs(rec.lu) ??
      toEpochMs(rec.lc) ??
      toEpochMs(rec.last_updated) ??
      toEpochMs(rec.last_changed);
    if (ts === null) continue;
    const rawVal = rec.s !== undefined ? rec.s : rec.state;
    const parsed = parseFiniteState(rawVal);
    const val = parsed !== null && valueTransform ? valueTransform(parsed) : parsed;
    records.push({ t: ts, v: val !== null && Number.isFinite(val) ? val : null });
  }

  let dedupedRecords = _sortAndDedupeByTime(records);

  // Project HA's `include_start_time_state` boundary record (`t <= windowStartMs`) onto
  // `windowStartMs` so curves reach the left plot edge without exposing pre-window hover timestamps.
  if (typeof windowStartMs === "number" && Number.isFinite(windowStartMs)) {
    let boundaryRec: { readonly t: number; readonly v: number | null } | null = null;
    const afterStart: Array<{ readonly t: number; readonly v: number | null }> = [];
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
    points.push(
      points.length > 0 && sawGap
        ? { t: rec.t, v: rec.v, gapBefore: true }
        : { t: rec.t, v: rec.v },
    );
    sawGap = false;
  }
  if (sawGap && points.length > 0) {
    const lastIdx = points.length - 1;
    points[lastIdx] = { ...points[lastIdx], gapAfter: true };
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
  if (!rawResult || typeof rawResult !== "object" || !Object.hasOwn(rawResult, entityId)) {
    return [];
  }
  const rawList = (rawResult as Record<string, unknown>)[entityId];
  if (!Array.isArray(rawList)) return [];

  const effectiveGapMs = Number.isFinite(gapMs) && gapMs > 0 ? gapMs : STATS_GAP_MS;
  const records: Array<{ readonly t: number; readonly pt: ChartPoint | null }> = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const ts = toEpochMs(rec.start) ?? toEpochMs(rec.end);
    if (ts === null) continue;
    const val = parseFiniteState(rec.mean) ?? parseFiniteState(rec.state);
    if (val === null) {
      records.push({ t: ts, pt: null });
      continue;
    }
    const minVal = parseFiniteState(rec.min);
    const maxVal = parseFiniteState(rec.max);
    const pt: ChartPoint =
      minVal !== null && maxVal !== null
        ? { t: ts, v: val, min: Math.min(minVal, val), max: Math.max(maxVal, val) }
        : { t: ts, v: val };
    records.push({ t: ts, pt });
  }
  const dedupedRecords = _sortAndDedupeByTime(records);

  const points: ChartPoint[] = [];
  let sawGap = false;
  for (const rec of dedupedRecords) {
    if (rec.pt === null) {
      sawGap = true;
      continue;
    }
    const prev = points.length > 0 ? points[points.length - 1] : null;
    const hasGapBefore = prev !== null && (sawGap || rec.pt.t - prev.t > effectiveGapMs);
    points.push(hasGapBefore ? { ...rec.pt, gapBefore: true } : rec.pt);
    sawGap = false;
  }
  if (sawGap && points.length > 0) {
    const lastIdx = points.length - 1;
    points[lastIdx] = { ...points[lastIdx], gapAfter: true };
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
  segments.push(current);
  return segments;
}

function _applyBucketEnvelope(
  pt: ChartPoint,
  hasEnv: boolean,
  envMin: number,
  envMax: number,
): ChartPoint {
  if (!hasEnv) return pt;
  return {
    ...pt,
    min: Math.min(pt.v, envMin),
    max: Math.max(pt.v, envMax),
  };
}

function _downsampleContiguousSegment(
  points: readonly ChartPoint[],
  maxBuckets: number,
): ChartPoint[] {
  if (points.length <= maxBuckets * 2) {
    return [...points];
  }
  const first = points[0];
  const last = points[points.length - 1];
  const innerCount = points.length - 2;
  const bucketCount = maxBuckets - 1;

  const out: ChartPoint[] = [first];
  for (let b = 0; b < bucketCount; b += 1) {
    // Integer-before-division avoids float drift dropping `points[points.length - 2]` on the final bucket.
    const startIdx = 1 + Math.floor((b * innerCount) / bucketCount);
    const endIdx = 1 + Math.floor(((b + 1) * innerCount) / bucketCount);
    let minIdx = startIdx;
    let maxIdx = startIdx;
    let hasEnv = false;
    let envMin = Number.POSITIVE_INFINITY;
    let envMax = Number.NEGATIVE_INFINITY;
    for (let i = startIdx; i < endIdx; i += 1) {
      const pt = points[i];
      if (pt.v < points[minIdx].v) minIdx = i;
      if (pt.v > points[maxIdx].v) maxIdx = i;
      if (
        pt.min !== undefined &&
        pt.max !== undefined &&
        Number.isFinite(pt.min) &&
        Number.isFinite(pt.max)
      ) {
        hasEnv = true;
        if (pt.min < envMin) envMin = pt.min;
        if (pt.max > envMax) envMax = pt.max;
      }
    }
    if (minIdx === maxIdx) {
      out.push(_applyBucketEnvelope(points[minIdx], hasEnv, envMin, envMax));
    } else if (minIdx < maxIdx) {
      out.push(
        _applyBucketEnvelope(points[minIdx], hasEnv, envMin, envMax),
        _applyBucketEnvelope(points[maxIdx], hasEnv, envMin, envMax),
      );
    } else {
      out.push(
        _applyBucketEnvelope(points[maxIdx], hasEnv, envMin, envMax),
        _applyBucketEnvelope(points[minIdx], hasEnv, envMin, envMax),
      );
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
  if (!Number.isFinite(maxBuckets)) {
    return [...points];
  }
  const buckets = Math.floor(maxBuckets);
  if (points.length <= buckets * 2 || buckets < 2) {
    return [...points];
  }
  const segments = splitSeriesSegments(points);
  if (segments.length <= 1) {
    return _downsampleContiguousSegment(points, buckets);
  }
  const totalPoints = points.length;
  const out: ChartPoint[] = [];
  for (const seg of segments) {
    const segBuckets = Math.max(2, Math.round((seg.length / totalPoints) * buckets));
    out.push(..._downsampleContiguousSegment(seg, segBuckets));
  }
  return out;
}

type MultiRoomMetric = Exclude<MeltemChartMetric, "airflow" | "thermal">;

function _isMultiRoomMetric(metric: MeltemChartMetric): metric is MultiRoomMetric {
  return metric !== "airflow" && metric !== "thermal";
}

/** Return whether relative humidity (`% RH`) history sensors are enabled for `meta`. */
export function supportsRelativeHumidity(meta: ClimateHistoryMetaPayload | null): boolean {
  if (!meta?.found) return false;
  if (meta.scope === "house") {
    return meta.compare_units.some((u) => Boolean(u.entities.humidity_extract_air));
  }
  return Boolean(meta.entities.humidity_extract_air || meta.entities.humidity_supply_air);
}

/** Return whether absolute humidity (`g/m³`) history sensors are enabled for `meta`. */
export function supportsAbsoluteHumidity(meta: ClimateHistoryMetaPayload | null): boolean {
  if (!meta?.found) return false;
  if (meta.scope === "house") {
    return meta.compare_units.some((u) => Boolean(u.entities.absolute_humidity_extract_air));
  }
  return Boolean(
    meta.entities.absolute_humidity_extract_air || meta.entities.absolute_humidity_supply_air,
  );
}

/** Return climate units in `meta` with enabled room (extract) temperature sensors. */
export function houseTempRoomUnits(
  meta: ClimateHistoryMetaPayload | null,
): readonly ClimateCompareUnitPayload[] {
  if (!meta?.found || meta.scope !== "house") return [];
  return meta.compare_units.filter((u) => Boolean(u.entities.extract_air_temperature));
}

/** Return units in `meta` with enabled exhaust temperature sensors (plain units). */
export function houseExhaustTempUnits(
  meta: ClimateHistoryMetaPayload | null,
): readonly ClimateCompareUnitPayload[] {
  if (!meta?.found || meta.scope !== "house") return [];
  return meta.compare_units.filter((u) => Boolean(u.entities.exhaust_temperature));
}

/** Return true when whole-house temperature view uses exhaust temperatures only (plain-unit house). */
export function isHouseExhaustOnlyTempView(meta: ClimateHistoryMetaPayload | null): boolean {
  if (!meta?.found || meta.scope !== "house") return false;
  return (
    houseTempRoomUnits(meta).length === 0 &&
    !meta.compare_units.some((u) => Boolean(u.entities.supply_air_temperature)) &&
    houseExhaustTempUnits(meta).length > 0
  );
}

/** Return units in `meta` with enabled per-room airflow sensors for house room-airflow view. */
export function houseAirflowRoomUnits(
  meta: ClimateHistoryMetaPayload | null,
): readonly ClimateCompareUnitPayload[] {
  if (!meta?.found || meta.scope !== "house") return [];
  return meta.compare_units.filter((u) =>
    Boolean(u.entities.supply_air_flow || u.entities.extract_air_flow),
  );
}

/** Return true when whole-house airflow view offers both Total and Rooms modes (`>= 2` flow units). */
export function supportsHouseAirflowViewSwitch(meta: ClimateHistoryMetaPayload | null): boolean {
  return houseAirflowRoomUnits(meta).length >= 2;
}

/** Return true when whole-house airflow renders one curve per room. */
export function isHouseAirflowRoomsView(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  houseAirflowMode: HouseAirflowMode = "total",
): boolean {
  return Boolean(
    meta?.found &&
      meta.scope === "house" &&
      metric === "airflow" &&
      houseAirflowMode === "rooms" &&
      houseAirflowRoomUnits(meta).length > 0,
  );
}

/** Return true when whole-house temperature view offers both Summary and Rooms modes (`>= 2` rooms). */
export function supportsHouseTempViewSwitch(meta: ClimateHistoryMetaPayload | null): boolean {
  return (
    houseTempRoomUnits(meta).length >= 2 ||
    (isHouseExhaustOnlyTempView(meta) && houseExhaustTempUnits(meta).length >= 2)
  );
}

/** Return configured units in `house` scope that lack an enabled room temperature sensor. */
export function excludedHouseTempUnits(
  meta: ClimateHistoryMetaPayload | null,
): readonly ClimateHistoryUnitOptionPayload[] {
  if (!meta?.found || meta.scope !== "house" || meta.available_units.length === 0) return [];
  if (isHouseExhaustOnlyTempView(meta)) {
    const exhaustKeys = new Set(houseExhaustTempUnits(meta).map((u) => u.key));
    return meta.available_units.filter((u) => !exhaustKeys.has(u.key));
  }
  const tempKeys = new Set(houseTempRoomUnits(meta).map((u) => u.key));
  return meta.available_units.filter((u) => !tempKeys.has(u.key));
}

/** Return true when `metric` in `meta` renders the whole-house temperature view. */
export function isHouseTemperatureView(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
): boolean {
  return Boolean(
    meta?.found && meta.scope === "house" && metric === "temp" && meta.compare_units.length > 0,
  );
}

/** Return true when `metric` in `meta` renders one comparison curve per room. */
export function isMultiRoomComparison(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  houseAirflowMode: HouseAirflowMode = "total",
): boolean {
  if (isHouseAirflowRoomsView(metric, meta, houseAirflowMode)) return true;
  return Boolean(
    meta?.found &&
      meta.scope === "house" &&
      _isMultiRoomMetric(metric) &&
      meta.compare_units.length > 0,
  );
}

/** Return true when `meta.compare_units` carries any climate comparison sensor beyond airflow. */
export function hasHouseClimateCompareSensors(meta: ClimateHistoryMetaPayload | null): boolean {
  if (!meta?.found || meta.scope !== "house") return false;
  return meta.compare_units.some((u) =>
    Boolean(
      u.entities.extract_air_temperature ||
        u.entities.supply_air_temperature ||
        u.entities.outdoor_air_temperature ||
        u.entities.exhaust_temperature ||
        u.entities.humidity_extract_air ||
        u.entities.absolute_humidity_extract_air ||
        u.entities.co2_extract_air ||
        u.entities.voc_supply_air ||
        u.entities.voc_extract_air ||
        u.entities.heat_recovery_efficiency,
    ),
  );
}

/** Return series keys that should start hidden for a clean initial Y-axis scale. */
export function defaultHiddenSeries(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  houseTempMode: HouseTempMode = "summary",
): readonly string[] {
  if (!isHouseTemperatureView(metric, meta) || houseTempMode !== "rooms") return [];
  if (!meta) return [];
  const hasIndoorTemp =
    meta.compare_units.some((u) => Boolean(u.entities.extract_air_temperature)) ||
    isHouseExhaustOnlyTempView(meta);
  const hasOutdoor =
    meta.compare_units.some((u) => Boolean(u.entities.outdoor_air_temperature)) ||
    Boolean(meta.entities.outdoor_air_temperature);
  return hasIndoorTemp && hasOutdoor ? [HOUSE_OUTDOOR_TEMP_KEY] : [];
}

/** Resolve the underlying Home Assistant entity ID for a series descriptor. */
export function seriesEntityId(
  descriptor: ChartSeriesDescriptor,
  meta: ClimateHistoryMetaPayload | null,
): string | undefined {
  return descriptor.entityId ?? ownGet(meta?.entities, descriptor.key);
}

function _compareEntityKeyForMetric(
  metric: MultiRoomMetric,
  unitEntities: Readonly<Record<string, string>>,
  useAbsHumidity: boolean,
): string {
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
  }
}

function _houseOutdoorDescriptor(
  meta: ClimateHistoryMetaPayload,
  outdoorRooms: readonly ClimateCompareUnitPayload[],
  strokeWidth = 2,
): ChartSeriesDescriptor | null {
  if (outdoorRooms.length > 0) {
    return {
      key: HOUSE_OUTDOOR_TEMP_KEY,
      labelKey: "outdoor_air",
      entityId:
        outdoorRooms.length === 1 ? outdoorRooms[0].entities.outdoor_air_temperature : undefined,
      color: "var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",
      dash: "5 4",
      strokeWidth,
      aggregateKind: "house_outdoor_avg",
    };
  }
  const extEid = meta.entities.outdoor_air_temperature?.trim();
  if (!extEid) return null;
  return {
    key: HOUSE_OUTDOOR_TEMP_KEY,
    labelKey: "outdoor_air",
    entityId: extEid,
    liveFallback: meta.live.outdoor_air_temperature ?? null,
    color: "var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",
    dash: "5 4",
    strokeWidth,
  };
}

function _houseTempSeries(
  meta: ClimateHistoryMetaPayload,
  houseTempMode: HouseTempMode,
): ChartSeriesDescriptor[] {
  const compareUnits = meta.compare_units;
  const tempRooms = compareUnits.filter((u) => Boolean(u.entities.extract_air_temperature));
  const supplyRooms = compareUnits.filter((u) => Boolean(u.entities.supply_air_temperature));
  const outdoorRooms = compareUnits.filter((u) => Boolean(u.entities.outdoor_air_temperature));
  const exhaustRooms = compareUnits.filter((u) => Boolean(u.entities.exhaust_temperature));
  const supplyLabelKey = supplyRooms.length >= 2 ? "series_house_supply_avg" : "supply";
  const singleSupplyEid =
    supplyRooms.length === 1 ? supplyRooms[0].entities.supply_air_temperature : undefined;
  const out: ChartSeriesDescriptor[] = [];

  if (tempRooms.length === 0 && supplyRooms.length === 0 && exhaustRooms.length > 0) {
    if (exhaustRooms.length >= 2 && houseTempMode === "summary") {
      out.push({
        key: HOUSE_EXHAUST_AVG_KEY,
        labelKey: "series_house_exhaust_avg",
        color: "var(--mc-color-extract, var(--mv-extract-color, #f57c00))",
        strokeWidth: 2.5,
        aggregateKind: "house_exhaust_avg",
      });
    } else {
      for (let idx = 0; idx < exhaustRooms.length; idx += 1) {
        const unit = exhaustRooms[idx];
        const pal = _MULTI_ROOM_PALETTE[idx % _MULTI_ROOM_PALETTE.length];
        const dash = idx >= _MULTI_ROOM_PALETTE.length ? (pal.dash ? "2 2 6 2" : "5 3") : pal.dash;
        out.push({
          key: `room_${unit.key}`,
          labelText: unit.name,
          entityId: unit.entities.exhaust_temperature,
          unitKey: unit.key,
          liveFallback: unit.live.exhaust_temperature ?? null,
          color:
            exhaustRooms.length === 1
              ? "var(--mc-color-extract, var(--mv-extract-color, #f57c00))"
              : pal.color,
          dash: exhaustRooms.length === 1 ? undefined : dash,
          strokeWidth: 2.2,
        });
      }
    }
    const outdoorDesc = _houseOutdoorDescriptor(meta, outdoorRooms, 1.9);
    if (outdoorDesc) out.push(outdoorDesc);
    return out;
  }

  if (tempRooms.length >= 2 && houseTempMode === "summary") {
    out.push({
      key: HOUSE_TEMP_AVG_KEY,
      labelKey: "series_house_room_avg",
      color: "var(--mc-color-extract, var(--mv-extract-color, #f57c00))",
      strokeWidth: 2.5,
      aggregateKind: "house_room_avg",
    });
    if (supplyRooms.length > 0) {
      out.push({
        key: HOUSE_SUPPLY_AVG_KEY,
        labelKey: supplyLabelKey,
        entityId: singleSupplyEid,
        color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
        strokeWidth: 2,
        aggregateKind: "house_supply_avg",
      });
    }
    const outdoorDesc = _houseOutdoorDescriptor(meta, outdoorRooms, 2);
    if (outdoorDesc) out.push(outdoorDesc);
    return out;
  }

  if (tempRooms.length === 1) {
    const only = tempRooms[0];
    out.push({
      key: `room_${only.key}`,
      labelText: only.name,
      entityId: only.entities.extract_air_temperature,
      unitKey: only.key,
      liveFallback: only.live.extract_air_temperature ?? null,
      color: "var(--mc-color-extract, var(--mv-extract-color, #f57c00))",
      strokeWidth: 2.3,
    });
    if (supplyRooms.length > 0) {
      out.push({
        key: HOUSE_SUPPLY_AVG_KEY,
        labelKey: supplyLabelKey,
        entityId: singleSupplyEid,
        color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
        strokeWidth: 2,
        aggregateKind: "house_supply_avg",
      });
    }
    const outdoorDesc = _houseOutdoorDescriptor(meta, outdoorRooms, 2);
    if (outdoorDesc) out.push(outdoorDesc);
    return out;
  }

  for (let idx = 0; idx < compareUnits.length; idx += 1) {
    const unit = compareUnits[idx];
    const eid = unit.entities.extract_air_temperature;
    if (!eid) continue;
    const pal = _MULTI_ROOM_PALETTE[idx % _MULTI_ROOM_PALETTE.length];
    const dash = idx >= _MULTI_ROOM_PALETTE.length ? (pal.dash ? "2 2 6 2" : "5 3") : pal.dash;
    out.push({
      key: `room_${unit.key}`,
      labelText: unit.name,
      entityId: eid,
      unitKey: unit.key,
      liveFallback: unit.live.extract_air_temperature ?? null,
      color: pal.color,
      dash,
      strokeWidth: 2.2,
    });
  }
  if (tempRooms.length === 0 && supplyRooms.length > 0) {
    out.push({
      key: HOUSE_SUPPLY_AVG_KEY,
      labelKey: supplyLabelKey,
      entityId: singleSupplyEid,
      color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
      strokeWidth: 2,
      aggregateKind: "house_supply_avg",
    });
  }
  const outdoorDesc = _houseOutdoorDescriptor(meta, outdoorRooms, 1.9);
  if (outdoorDesc) out.push(outdoorDesc);
  return out;
}

/** Return the series descriptors backed by enabled entities in `meta`. */
export function seriesForMetric(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  humidityMode: HumidityChartMode = "rh",
  houseTempMode: HouseTempMode = "summary",
  houseAirflowMode: HouseAirflowMode = "total",
): ChartSeriesDescriptor[] {
  if (!meta?.found) return [];
  if (isHouseAirflowRoomsView(metric, meta, houseAirflowMode)) {
    const flowUnits = houseAirflowRoomUnits(meta);
    return flowUnits.map((unit, idx) => {
      const entityKey = unit.entities.supply_air_flow ? "supply_air_flow" : "extract_air_flow";
      const supLive = ownGet(unit.live, "supply_air_flow");
      const extLive = ownGet(unit.live, "extract_air_flow");
      const liveFallback =
        typeof supLive === "number" &&
        Number.isFinite(supLive) &&
        typeof extLive === "number" &&
        Number.isFinite(extLive)
          ? Math.max(supLive, extLive)
          : typeof supLive === "number" && Number.isFinite(supLive)
            ? supLive
            : typeof extLive === "number" && Number.isFinite(extLive)
              ? extLive
              : null;
      const pal = _MULTI_ROOM_PALETTE[idx % _MULTI_ROOM_PALETTE.length];
      const dash = idx >= _MULTI_ROOM_PALETTE.length ? (pal.dash ? "2 2 6 2" : "5 3") : pal.dash;
      return {
        key: `room_${unit.key}`,
        labelText: unit.name,
        entityId: ownGet(unit.entities, entityKey),
        unitKey: unit.key,
        liveFallback,
        color: pal.color,
        dash,
        strokeWidth: 2.2,
      };
    });
  }
  const useAbs = metric === "humidity" && humidityMode === "abs" && supportsAbsoluteHumidity(meta);
  if (meta.scope === "house" && meta.compare_units.length > 0 && _isMultiRoomMetric(metric)) {
    if (metric === "temp") {
      return _houseTempSeries(meta, houseTempMode);
    }
    const compareUnits = meta.compare_units;
    const out: ChartSeriesDescriptor[] = [];
    for (let idx = 0; idx < compareUnits.length; idx += 1) {
      const unit = compareUnits[idx];
      const entityKey = _compareEntityKeyForMetric(metric, unit.entities, useAbs);
      const eid = ownGet(unit.entities, entityKey);
      if (!eid) continue;
      const pal = _MULTI_ROOM_PALETTE[idx % _MULTI_ROOM_PALETTE.length];
      const dash = idx >= _MULTI_ROOM_PALETTE.length ? (pal.dash ? "2 2 6 2" : "5 3") : pal.dash;
      out.push({
        key: `room_${unit.key}`,
        labelText: unit.name,
        entityId: eid,
        unitKey: unit.key,
        liveFallback: ownGet(unit.live, entityKey) ?? null,
        color: pal.color,
        dash,
        strokeWidth: 2.2,
      });
    }
    return out;
  }
  const spec = getMetricViewSpec(metric);
  if (useAbs && spec.altSeriesDefs) {
    return spec.altSeriesDefs.filter((s) => Boolean(ownGet(meta.entities, s.key)));
  }
  return spec.seriesDefs.filter((s) => Boolean(ownGet(meta.entities, s.key)));
}

/**
 * Return the raw Recorder fetch sources `{ key, entityId }` for `metric`.
 * In whole-house temperature and airflow modes this fetches all relevant house
 * and per-unit sensors in one batch so switching between Summary/Total and Rooms
 * is instant and cross-ventilation detection sees balanced per-unit flows.
 */
export function historyFetchSourcesForMetric(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  humidityMode: HumidityChartMode = "rh",
  houseAirflowMode: HouseAirflowMode = "total",
): HistoryFetchSource[] {
  if (!meta?.found) return [];
  if (metric === "airflow" && meta.scope === "house") {
    const sources: HistoryFetchSource[] = [];
    if (meta.entities.supply_air_flow) {
      sources.push({ key: "supply_air_flow", entityId: meta.entities.supply_air_flow });
    }
    if (meta.entities.extract_air_flow) {
      sources.push({ key: "extract_air_flow", entityId: meta.entities.extract_air_flow });
    }
    for (const unit of houseAirflowRoomUnits(meta)) {
      if (unit.entities.supply_air_flow) {
        sources.push({
          key: `room_supply_${unit.key}`,
          entityId: unit.entities.supply_air_flow,
        });
      }
      if (unit.entities.extract_air_flow) {
        sources.push({
          key: `room_extract_${unit.key}`,
          entityId: unit.entities.extract_air_flow,
        });
      }
    }
    return sources;
  }
  if (isHouseTemperatureView(metric, meta)) {
    const sources: HistoryFetchSource[] = [];
    const exhaustOnly = isHouseExhaustOnlyTempView(meta);
    let hasMeltemOutdoor = false;
    for (const unit of meta.compare_units) {
      if (exhaustOnly) {
        if (unit.entities.exhaust_temperature) {
          sources.push({ key: `room_${unit.key}`, entityId: unit.entities.exhaust_temperature });
        }
      } else {
        if (unit.entities.extract_air_temperature) {
          sources.push({
            key: `room_${unit.key}`,
            entityId: unit.entities.extract_air_temperature,
          });
        }
        if (unit.entities.supply_air_temperature) {
          sources.push({
            key: `supply_${unit.key}`,
            entityId: unit.entities.supply_air_temperature,
          });
        }
      }
      if (unit.entities.outdoor_air_temperature) {
        hasMeltemOutdoor = true;
        sources.push({
          key: `outdoor_${unit.key}`,
          entityId: unit.entities.outdoor_air_temperature,
        });
      }
    }
    if (!hasMeltemOutdoor && meta.entities.outdoor_air_temperature) {
      sources.push({
        key: HOUSE_OUTDOOR_TEMP_KEY,
        entityId: meta.entities.outdoor_air_temperature,
      });
    }
    return sources;
  }
  const out: HistoryFetchSource[] = [];
  for (const descriptor of seriesForMetric(
    metric,
    meta,
    humidityMode,
    "summary",
    houseAirflowMode,
  )) {
    const eid = seriesEntityId(descriptor, meta);
    if (eid) {
      out.push({ key: descriptor.key, entityId: eid });
    }
  }
  return out;
}

/** Return true when `temp` history in `meta` exposes exhaust temperatures without room/supply temp sensors. */
export function isExhaustOnlyTempMeta(meta: ClimateHistoryMetaPayload | null): boolean {
  if (!meta?.found) return false;
  if (meta.scope === "house") {
    if (isHouseExhaustOnlyTempView(meta)) return true;
    return Boolean(
      meta.compare_units.length === 0 &&
        meta.entities.exhaust_temperature &&
        !meta.entities.extract_air_temperature &&
        !meta.entities.supply_air_temperature &&
        !meta.entities.outdoor_air_temperature,
    );
  }
  return Boolean(
    meta.entities.exhaust_temperature &&
      !meta.entities.extract_air_temperature &&
      !meta.entities.supply_air_temperature &&
      !meta.entities.outdoor_air_temperature,
  );
}

/** Return all metric tabs that have at least one enabled entity in `meta`. */
export function availableMetricsForMeta(
  meta: ClimateHistoryMetaPayload | null,
): MeltemChartMetric[] {
  if (!meta?.found) return [];
  return ALL_CHART_METRICS.filter(
    (metric) =>
      seriesForMetric(metric, meta, "rh").length > 0 ||
      (metric === "humidity" && seriesForMetric("humidity", meta, "abs").length > 0),
  );
}

function _metricForEntityKey(entityKey: string): MeltemChartMetric | null {
  if (entityKey.includes("temperature")) return "temp";
  if (entityKey.includes("flow")) return "airflow";
  if (entityKey.includes("co2")) return "co2";
  if (entityKey.includes("voc")) return "voc";
  if (entityKey.includes("humidity")) return "humidity";
  if (entityKey.includes("power")) return "thermal";
  if (entityKey.includes("heat_recovery")) return "hrv";
  return null;
}

function _isFahrenheitUnit(unit: string): boolean {
  const upper = unit.toUpperCase();
  return upper === "°F" || upper === "F" || upper === "℉";
}

function _isKelvinUnit(unit: string): boolean {
  return unit.toUpperCase() === "K";
}

function _isCfmUnit(unit: string): boolean {
  const upper = unit.toUpperCase();
  return unit === "ft³/min" || upper === "CFM" || upper === "FT³/MIN" || upper === "FT3/MIN";
}

function _isLitersPerSecondUnit(unit: string): boolean {
  return unit === "L/s" || unit === "l/s";
}

function _normalizeMetricUnitToken(metric: MeltemChartMetric, unit: string): string {
  const trimmed = unit.trim();
  if (!trimmed) return "";
  if (metric === "temp") {
    if (_isFahrenheitUnit(trimmed)) return "°F";
    if (_isKelvinUnit(trimmed)) return "K";
    const upper = trimmed.toUpperCase();
    if (upper === "°C" || upper === "C" || upper === "℃") return "°C";
    return trimmed;
  }
  if (metric === "airflow") {
    if (_isCfmUnit(trimmed)) return "CFM";
    if (_isLitersPerSecondUnit(trimmed)) return "L/s";
    if (trimmed === "m³/min") return "m³/min";
    const upper = trimmed.toUpperCase();
    if (trimmed === "m³/h" || upper === "M3/H" || upper === "M³/H") return "m³/h";
    return trimmed;
  }
  if (metric === "thermal") {
    const lower = trimmed.toLowerCase();
    if (lower === "kw") return "kW";
    if (lower === "w") return "W";
    return trimmed;
  }
  return trimmed;
}

/** Convert a reading from `fromUnit` into `toUnit` for mixed-unit entities (e.g. `°C` outdoor sensor on a `°F` chart). */
export function convertBetweenMetricUnits(
  metric: MeltemChartMetric,
  value: number,
  fromUnit: string | null | undefined,
  toUnit: string | null | undefined,
): number {
  if (!Number.isFinite(value) || !fromUnit || !toUnit) return value;
  const src = _normalizeMetricUnitToken(metric, fromUnit);
  const dst = _normalizeMetricUnitToken(metric, toUnit);
  if (!src || !dst || src === dst) return value;

  if (metric === "temp") {
    const celsius = src === "°F" ? ((value - 32) * 5) / 9 : src === "K" ? value - 273.15 : value;
    return convertTemperature(celsius, dst);
  }
  if (metric === "airflow") {
    const m3h =
      src === "CFM"
        ? value / 0.588577779
        : src === "L/s"
          ? value * 3.6
          : src === "m³/min"
            ? value * 60
            : value;
    return convertNativeToDisplayUnit("airflow", m3h, dst);
  }
  if (metric === "thermal") {
    const watts = src === "kW" ? value * 1000 : value;
    return convertPower(watts, dst);
  }
  return value;
}

function _firstEntityDisplayUnit(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  states: HassEntities | undefined,
  humidityMode: HumidityChartMode,
  houseAirflowMode: HouseAirflowMode = "total",
): string | null {
  if (!meta || !states) return null;
  if (metric === "airflow" && meta.scope === "house" && houseAirflowMode === "rooms") {
    for (const unit of houseAirflowRoomUnits(meta)) {
      for (const eid of [unit.entities.supply_air_flow, unit.entities.extract_air_flow]) {
        if (!eid) continue;
        const rawUnit = ownGet(states, eid)?.attributes?.unit_of_measurement;
        if (typeof rawUnit === "string" && rawUnit.trim()) {
          return rawUnit.trim();
        }
      }
    }
  }
  for (const src of historyFetchSourcesForMetric(metric, meta, humidityMode, houseAirflowMode)) {
    const rawUnit = ownGet(states, src.entityId)?.attributes?.unit_of_measurement;
    if (typeof rawUnit === "string" && rawUnit.trim()) {
      return rawUnit.trim();
    }
  }
  return null;
}

/** Resolve the active Home Assistant display unit for a metric from entity state attributes or unified `DisplayUnits`. */
export function resolveMetricDisplayUnit(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  states: HassEntities | undefined,
  humidityMode: HumidityChartMode = "rh",
  fallbackTempUnit?: string | null,
  houseAirflowMode: HouseAirflowMode = "total",
  fallbackVolumeUnit?: string | null,
): string {
  const attrUnit = _firstEntityDisplayUnit(metric, meta, states, humidityMode, houseAirflowMode);
  if (attrUnit) return attrUnit;
  if (metric === "temp" && typeof fallbackTempUnit === "string" && fallbackTempUnit.trim()) {
    return fallbackTempUnit.trim();
  }
  if (metric === "airflow" && typeof fallbackVolumeUnit === "string" && fallbackVolumeUnit.trim()) {
    const pseudoHass = {
      config: {
        unit_system: {
          temperature: fallbackTempUnit ?? undefined,
          volume: fallbackVolumeUnit,
        },
      },
    } as HomeAssistant;
    return resolveDisplayUnits(pseudoHass).airflow;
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
    return convertTemperature(nativeValue, unit);
  }
  if (metric === "airflow") {
    if (unit === "m³/min") return nativeValue / 60;
    return convertAirflow(nativeValue, unit);
  }
  if (metric === "thermal") {
    return convertPower(nativeValue, unit);
  }
  return nativeValue;
}

/** Build optional `units` parameter for `recorder/statistics_during_period` matching HA display units. */
export function statisticsUnitsForMetric(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  states: HassEntities | undefined,
  humidityMode: HumidityChartMode = "rh",
  houseAirflowMode: HouseAirflowMode = "total",
): Record<string, string> | undefined {
  const attrUnit = _firstEntityDisplayUnit(metric, meta, states, humidityMode, houseAirflowMode);
  if (!attrUnit) return undefined;
  const statKey = getMetricViewSpec(metric).statsUnitKey;
  return statKey ? { [statKey]: attrUnit } : undefined;
}

function _resolveEntityLive(
  eid: string | undefined,
  states: HassEntities | undefined,
  fallback: number | null | undefined,
  metric: MeltemChartMetric | null,
  displayUnit: string | undefined,
  unavailableFallback: boolean,
): LiveValueResult {
  if (eid && states && Object.hasOwn(states, eid)) {
    const rawState = states[eid]?.state;
    const normalized = typeof rawState === "string" ? rawState.trim().toLowerCase() : "";
    if (normalized === "unavailable" || normalized === "unknown") {
      return { value: null, unavailable: true };
    }
    const parsed = parseFiniteState(rawState);
    if (parsed !== null) {
      const entityUnit = states[eid]?.attributes?.unit_of_measurement;
      const converted =
        metric && displayUnit && typeof entityUnit === "string" && entityUnit.trim()
          ? convertBetweenMetricUnits(metric, parsed, entityUnit, displayUnit)
          : parsed;
      return { value: Number.isFinite(converted) ? converted : parsed, unavailable: false };
    }
  }
  if (typeof fallback === "number" && Number.isFinite(fallback)) {
    const converted =
      metric && displayUnit ? convertNativeToDisplayUnit(metric, fallback, displayUnit) : fallback;
    return { value: converted, unavailable: false };
  }
  return { value: null, unavailable: unavailableFallback };
}

function _aggregateEntityKey(kind: HouseAggregateKind): string {
  switch (kind) {
    case "house_room_avg":
      return "extract_air_temperature";
    case "house_exhaust_avg":
      return "exhaust_temperature";
    case "house_supply_avg":
      return "supply_air_temperature";
    case "house_outdoor_avg":
      return "outdoor_air_temperature";
  }
}

/** Resolve live reading for one unit's entity key in `compare_units`. */
export function resolveCompareUnitLiveValue(
  unit: ClimateCompareUnitPayload,
  entityKey: string,
  states: HassEntities | undefined,
  metric: MeltemChartMetric,
  displayUnit?: string,
): LiveValueResult {
  return _resolveEntityLive(
    ownGet(unit.entities, entityKey),
    states,
    ownGet(unit.live, entityKey),
    metric,
    displayUnit,
    !unit.available,
  );
}

/** Compute live indoor extract (or exhaust for plain houses) temperature min, max, and average. */
export function liveHouseRoomTempSpread(
  meta: ClimateHistoryMetaPayload | null,
  states: HassEntities | undefined,
  displayUnit?: string,
): LiveTempSpread | null {
  const exhaustOnly = isHouseExhaustOnlyTempView(meta);
  const units = exhaustOnly ? houseExhaustTempUnits(meta) : houseTempRoomUnits(meta);
  const entityKey = exhaustOnly ? "exhaust_temperature" : "extract_air_temperature";
  let count = 0;
  let sum = 0;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const unit of units) {
    const res = resolveCompareUnitLiveValue(unit, entityKey, states, "temp", displayUnit);
    if (!res.unavailable && res.value !== null && Number.isFinite(res.value)) {
      count += 1;
      sum += res.value;
      if (res.value < min) min = res.value;
      if (res.value > max) max = res.value;
    }
  }
  if (count === 0) return null;
  return { min, max, avg: sum / count, count };
}

/** Resolve live reading for one series descriptor (single-room, compare, or house aggregate). */
export function resolveSeriesLiveValue(
  descriptor: ChartSeriesDescriptor,
  states: HassEntities | undefined,
  meta: ClimateHistoryMetaPayload | null,
  metric: MeltemChartMetric,
  displayUnit?: string,
): LiveValueResult {
  if (descriptor.aggregateKind && meta?.compare_units) {
    const entityKey = _aggregateEntityKey(descriptor.aggregateKind);
    let count = 0;
    let sum = 0;
    let anyUnavailable = false;
    for (const unit of meta.compare_units) {
      if (!ownGet(unit.entities, entityKey)) continue;
      const res = resolveCompareUnitLiveValue(unit, entityKey, states, metric, displayUnit);
      if (res.unavailable) {
        anyUnavailable = true;
      } else if (res.value !== null && Number.isFinite(res.value)) {
        count += 1;
        sum += res.value;
      }
    }
    if (count > 0) {
      return { value: sum / count, unavailable: false };
    }
    return { value: null, unavailable: anyUnavailable || meta.available === false };
  }
  const unit = descriptor.unitKey
    ? meta?.compare_units?.find((u) => u.key === descriptor.unitKey)
    : undefined;
  if (metric === "airflow" && unit && meta?.scope === "house") {
    const hasSup = Boolean(unit.entities.supply_air_flow);
    const hasExt = Boolean(unit.entities.extract_air_flow);
    if (hasSup && hasExt) {
      const supRes = resolveCompareUnitLiveValue(
        unit,
        "supply_air_flow",
        states,
        "airflow",
        displayUnit,
      );
      const extRes = resolveCompareUnitLiveValue(
        unit,
        "extract_air_flow",
        states,
        "airflow",
        displayUnit,
      );
      const supVal = !supRes.unavailable && supRes.value !== null ? supRes.value : null;
      const extVal = !extRes.unavailable && extRes.value !== null ? extRes.value : null;
      if (supVal !== null && extVal !== null) {
        return { value: Math.max(supVal, extVal), unavailable: false };
      }
      if (supVal !== null) return { value: supVal, unavailable: false };
      if (extVal !== null) return { value: extVal, unavailable: false };
      return {
        value: null,
        unavailable: supRes.unavailable || extRes.unavailable || !unit.available,
      };
    }
  }
  const fallback =
    descriptor.liveFallback !== undefined
      ? descriptor.liveFallback
      : ownGet(meta?.live, descriptor.key);
  const unavailableFallback = unit ? !unit.available : meta?.available === false;
  return _resolveEntityLive(
    seriesEntityId(descriptor, meta),
    states,
    fallback,
    metric,
    displayUnit,
    unavailableFallback,
  );
}

/** Resolve live reading for one chart entity key without masking `unavailable`/`unknown`. */
export function resolveLiveEntityValue(
  entityKey: string,
  states: HassEntities | undefined,
  meta: ClimateHistoryMetaPayload | null,
  displayUnit?: string,
): LiveValueResult {
  return _resolveEntityLive(
    ownGet(meta?.entities, entityKey),
    states,
    ownGet(meta?.live, entityKey),
    _metricForEntityKey(entityKey),
    displayUnit,
    meta?.available === false,
  );
}

/** Return configured DIN 1946-6 FL/NL reference lines for whole-house total airflow charts. */
export function dinReferenceLinesForMeta(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  houseAirflowMode: HouseAirflowMode = "total",
  displayUnit?: string,
): DinReferenceLineSpec[] {
  if (
    !meta?.found ||
    meta.scope !== "house" ||
    metric !== "airflow" ||
    houseAirflowMode !== "total"
  ) {
    return [];
  }
  const unit = displayUnit?.trim() || "m³/h";
  const lines: DinReferenceLineSpec[] = [];
  const fl = meta.din_moisture_protection_m3h;
  if (typeof fl === "number" && Number.isFinite(fl) && fl > 0) {
    lines.push({ key: "fl", value: convertNativeToDisplayUnit("airflow", fl, unit) });
  }
  const nl = meta.din_nominal_m3h;
  if (typeof nl === "number" && Number.isFinite(nl) && nl > 0) {
    lines.push({ key: "nl", value: convertNativeToDisplayUnit("airflow", nl, unit) });
  }
  return lines;
}

/** Return the configured sensor-control starting point threshold for `metric`, if any. */
export function thresholdForMetric(
  metric: MeltemChartMetric,
  meta: ClimateHistoryMetaPayload | null,
  humidityMode: HumidityChartMode = "rh",
): number | null {
  if (!meta || meta.scope === "house") return null;
  if (
    metric === "co2" &&
    typeof meta.co2_starting_point === "number" &&
    Number.isFinite(meta.co2_starting_point)
  ) {
    return meta.co2_starting_point;
  }
  if (
    metric === "humidity" &&
    humidityMode === "rh" &&
    typeof meta.humidity_starting_point === "number" &&
    Number.isFinite(meta.humidity_starting_point)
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

function _roundTick(value: number, step: number): number {
  if (Math.abs(value) < step * 1e-6) return 0;
  const decimals = Math.max(0, Math.min(8, Math.ceil(-Math.log10(step)) + 2));
  return Number(value.toFixed(decimals));
}

function _buildCandidateTicks(
  lo: number,
  hi: number,
  step: number,
  clampZero: boolean,
  clampHundred: boolean,
): number[] {
  const rawMin = Math.floor(lo / step + 1e-9) * step;
  const rawMax = Math.ceil(hi / step - 1e-9) * step;
  const niceMin = clampZero ? Math.max(0, rawMin) : rawMin;
  const niceMax = clampHundred ? Math.min(100, rawMax) : rawMax;
  const steps = Math.floor((niceMax - niceMin) / step + 1e-9);
  if (steps < 1 || steps > 10) return [];
  const ticks: number[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const rounded = _roundTick(niceMin + i * step, step);
    if (ticks.length === 0 || ticks[ticks.length - 1] !== rounded) {
      ticks.push(rounded);
    }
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
  const span = Math.max(1e-6, hi - lo);
  const rawStep = span / 5;
  const exp = Math.floor(Math.log10(rawStep));
  const candidateSet = new Set<number>();
  for (const e of [exp - 1, exp, exp + 1]) {
    const pow = 10 ** e;
    for (const f of _NICE_STEP_FACTORS) {
      const s = Number((f * pow).toPrecision(6));
      if (s > 0 && Number.isFinite(s)) candidateSet.add(s);
    }
  }
  const candidates = Array.from(candidateSet).sort((a, b) => a - b);

  let bestTicks: number[] | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  let fallbackTicks: number[] | null = null;
  let fallbackDist = Number.POSITIVE_INFINITY;
  for (const step of candidates) {
    const ticks = _buildCandidateTicks(lo, hi, step, clampZero, clampHundred);
    const intervals = ticks.length - 1;
    if (intervals < 1) continue;
    const dist = Math.abs(intervals - 4);
    if (dist < fallbackDist) {
      fallbackDist = dist;
      fallbackTicks = ticks;
    }
    if (intervals < 3 || intervals > 6) continue;
    const domSpan = Math.max(1e-6, ticks[ticks.length - 1] - ticks[0]);
    const waste = (domSpan - span) / domSpan;
    // Prefer 4–5 intervals with minimal unused headroom; penalize 6 intervals slightly.
    const intervalPenalty = intervals === 6 ? 0.14 : intervals === 3 ? 0.08 : 0;
    const score = waste + intervalPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestTicks = ticks;
    }
  }
  return bestTicks ?? fallbackTicks ?? [lo, hi];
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
  const spec = getMetricViewSpec(metric);
  const bounds = computeMultiSeriesBounds(seriesMap, includeMinMax);
  const hasThreshold = thresholdValue !== null && Number.isFinite(thresholdValue);
  const unit = displayUnit?.trim() || metricYAxisUnit(metric, humidityMode);

  if (!bounds && !hasThreshold) {
    return spec.emptyYDomain(unit, humidityMode);
  }

  const rawMin =
    bounds && hasThreshold
      ? Math.min(bounds.min, thresholdValue)
      : bounds
        ? bounds.min
        : (thresholdValue as number);
  const rawMax =
    bounds && hasThreshold
      ? Math.max(bounds.max, thresholdValue)
      : bounds
        ? bounds.max
        : (thresholdValue as number);

  let lo = rawMin;
  let hi = rawMax;

  if (spec.zeroBaseline) {
    if (rawMin >= 0) lo = 0;
    const minTop = spec.minTop?.(unit) ?? 0;
    hi = Math.max(hi, minTop);
  } else {
    const minSpan = spec.minSpan(unit, humidityMode);
    if (hi - lo < minSpan) {
      const mid = (lo + hi) / 2;
      lo = mid - minSpan / 2;
      hi = mid + minSpan / 2;
    }
  }

  const pad = (hi - lo) * 0.06;
  if (!spec.zeroBaseline || rawMin < 0) lo -= pad;
  hi += pad;

  const clampZero = rawMin >= 0 && metric !== "temp";
  const clampHundred = rawMax <= 100 && spec.clampHundred(humidityMode);

  if (clampZero) lo = Math.max(0, lo);
  if (clampHundred) hi = Math.min(100, hi);

  const ticks = _selectNiceTicks(lo, hi, clampZero, clampHundred);
  return {
    min: ticks[0],
    max: ticks[ticks.length - 1],
    ticks,
  };
}

/** Compute observed finite `[min, max]` across all visible series. */
export function computeMultiSeriesBounds(
  seriesMap: Readonly<Record<string, readonly ChartPoint[]>>,
  includeMinMax = true,
): SeriesBounds | null {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const pts of Object.values(seriesMap)) {
    for (const pt of pts) {
      if (Number.isFinite(pt.v)) {
        if (pt.v < min) min = pt.v;
        if (pt.v > max) max = pt.v;
      }
      if (includeMinMax) {
        if (pt.min !== undefined && Number.isFinite(pt.min) && pt.min < min) min = pt.min;
        if (pt.max !== undefined && Number.isFinite(pt.max) && pt.max > max) max = pt.max;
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
 * unless `clampEnds` is explicitly set to `true` (and no boundary outage marker blocks clamping).
 */
export function interpolateSeriesAtTimestamp(
  points: readonly ChartPoint[],
  targetMs: number,
  clampEnds = false,
  stepMode: ChartStepMode = "linear",
): number | null {
  if (points.length === 0 || !Number.isFinite(targetMs)) return null;
  const first = points[0];
  if (targetMs < first.t) return clampEnds && !first.gapBefore ? first.v : null;
  if (targetMs === first.t) return first.v;
  const last = points[points.length - 1];
  if (targetMs > last.t) return clampEnds && !last.gapAfter ? last.v : null;
  if (targetMs === last.t) return last.v;
  let lo = 0;
  let hi = points.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (points[mid].t <= targetMs) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const a = points[lo];
  const b = points[hi];
  if (targetMs === a.t) return a.v;
  if (b.gapBefore) return null;
  if (stepMode === "step-after") return a.v;
  const frac = (targetMs - a.t) / (b.t - a.t);
  return a.v + frac * (b.v - a.v);
}

/** Binary search for the nearest point index to `targetMs`. */
export function findNearestPointIndex(points: readonly ChartPoint[], targetMs: number): number {
  if (points.length === 0 || !Number.isFinite(targetMs)) return -1;
  let lo = 0;
  let hi = points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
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

export function xForTime(
  tsMs: number,
  startMs: number,
  endMs: number,
  plotW: number = PLOT_W,
): number {
  if (!Number.isFinite(tsMs) || !Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return 0;
  }
  const width = Number.isFinite(plotW) && plotW > 0 ? plotW : PLOT_W;
  const span = Math.max(1, endMs - startMs);
  return Math.max(0, Math.min(width, ((tsMs - startMs) / span) * width));
}

export function yForValue(value: number, yDomain: YDomain, plotH: number = PLOT_H): number {
  const height = Number.isFinite(plotH) && plotH > 2 * PLOT_PAD_Y ? plotH : PLOT_H;
  if (!Number.isFinite(value) || !Number.isFinite(yDomain.min) || !Number.isFinite(yDomain.max)) {
    return height - PLOT_PAD_Y;
  }
  const span = Math.max(0.0001, yDomain.max - yDomain.min);
  const clamped = Math.max(yDomain.min, Math.min(yDomain.max, value));
  const innerH = height - 2 * PLOT_PAD_Y;
  return height - PLOT_PAD_Y - ((clamped - yDomain.min) / span) * innerH;
}

function _buildSegmentLinePath(
  points: readonly ChartPoint[],
  startMs: number,
  endMs: number,
  yDomain: YDomain,
  stepMode: ChartStepMode = "linear",
  plotW: number = PLOT_W,
  plotH: number = PLOT_H,
): string {
  if (points.length === 1) {
    const x = xForTime(points[0].t, startMs, endMs, plotW).toFixed(2);
    const y = yForValue(points[0].v, yDomain, plotH).toFixed(2);
    return `M${x},${y} L${x},${y}`;
  }
  return points
    .map((pt, idx) => {
      const x = xForTime(pt.t, startMs, endMs, plotW).toFixed(2);
      const y = yForValue(pt.v, yDomain, plotH).toFixed(2);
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
  plotW: number = PLOT_W,
  plotH: number = PLOT_H,
): string {
  if (points.length === 0) return "";
  return splitSeriesSegments(points)
    .map((seg) => _buildSegmentLinePath(seg, startMs, endMs, yDomain, stepMode, plotW, plotH))
    .join(" ");
}

export function buildAreaPath(
  points: readonly ChartPoint[],
  startMs: number,
  endMs: number,
  yDomain: YDomain,
  stepMode: ChartStepMode = "linear",
  plotW: number = PLOT_W,
  plotH: number = PLOT_H,
): string {
  if (points.length < 2) return "";
  const baseY = yForValue(yDomain.min, yDomain, plotH).toFixed(2);
  const parts: string[] = [];
  for (const seg of splitSeriesSegments(points)) {
    if (seg.length < 2) continue;
    const line = _buildSegmentLinePath(seg, startMs, endMs, yDomain, stepMode, plotW, plotH);
    const lastX = xForTime(seg[seg.length - 1].t, startMs, endMs, plotW).toFixed(2);
    const firstX = xForTime(seg[0].t, startMs, endMs, plotW).toFixed(2);
    parts.push(`${line} L${lastX},${baseY} L${firstX},${baseY} Z`);
  }
  return parts.join(" ");
}

interface EnvelopeChartPoint extends ChartPoint {
  readonly min: number;
  readonly max: number;
}

function _hasFiniteEnvelope(pt: ChartPoint): pt is EnvelopeChartPoint {
  return (
    pt.min !== undefined &&
    pt.max !== undefined &&
    Number.isFinite(pt.min) &&
    Number.isFinite(pt.max)
  );
}

function _encodeEnvelopeRun(
  run: readonly EnvelopeChartPoint[],
  startMs: number,
  endMs: number,
  yDomain: YDomain,
  plotW: number = PLOT_W,
  plotH: number = PLOT_H,
): string {
  const cmds: string[] = [];
  for (let i = 0; i < run.length; i += 1) {
    const pt = run[i];
    const x = xForTime(pt.t, startMs, endMs, plotW).toFixed(2);
    const y = yForValue(pt.max, yDomain, plotH).toFixed(2);
    cmds.push(`${i === 0 ? "M" : "L"}${x},${y}`);
  }
  for (let i = run.length - 1; i >= 0; i -= 1) {
    const pt = run[i];
    const x = xForTime(pt.t, startMs, endMs, plotW).toFixed(2);
    const y = yForValue(pt.min, yDomain, plotH).toFixed(2);
    cmds.push(`L${x},${y}`);
  }
  cmds.push("Z");
  return cmds.join(" ");
}

export function buildMinMaxBandPath(
  points: readonly ChartPoint[],
  startMs: number,
  endMs: number,
  yDomain: YDomain,
  plotW: number = PLOT_W,
  plotH: number = PLOT_H,
): string {
  const parts: string[] = [];
  for (const seg of splitSeriesSegments(points)) {
    let run: EnvelopeChartPoint[] = [];
    for (const pt of seg) {
      if (_hasFiniteEnvelope(pt)) {
        run.push(pt);
      } else {
        if (run.length >= 2) {
          parts.push(_encodeEnvelopeRun(run, startMs, endMs, yDomain, plotW, plotH));
        }
        run = [];
      }
    }
    if (run.length >= 2) {
      parts.push(_encodeEnvelopeRun(run, startMs, endMs, yDomain, plotW, plotH));
    }
  }
  return parts.join(" ");
}

export interface TempDeltaPolygons {
  readonly gainPath: string;
  readonly coolingPath: string;
  readonly avgDelta: number | null;
  readonly mode: "gain" | "cooling" | "mixed" | "none";
}

function _encodeTempDeltaRun(
  pairs: ReadonlyArray<{ readonly t: number; readonly sup: number; readonly out: number }>,
  startMs: number,
  endMs: number,
  yDomain: YDomain,
  plotW: number = PLOT_W,
  plotH: number = PLOT_H,
): string {
  const cmds: string[] = [];
  for (let i = 0; i < pairs.length; i += 1) {
    const p = pairs[i];
    const x = xForTime(p.t, startMs, endMs, plotW).toFixed(2);
    const y = yForValue(p.sup, yDomain, plotH).toFixed(2);
    cmds.push(`${i === 0 ? "M" : "L"}${x},${y}`);
  }
  for (let i = pairs.length - 1; i >= 0; i -= 1) {
    const p = pairs[i];
    const x = xForTime(p.t, startMs, endMs, plotW).toFixed(2);
    const y = yForValue(p.out, yDomain, plotH).toFixed(2);
    cmds.push(`L${x},${y}`);
  }
  cmds.push("Z");
  return cmds.join(" ");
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
  plotW: number = PLOT_W,
  plotH: number = PLOT_H,
): TempDeltaPolygons {
  if (supplyPts.length < 2 || outdoorPts.length === 0) {
    return { gainPath: "", coolingPath: "", avgDelta: null, mode: "none" };
  }
  const overlapStart = Math.max(supplyPts[0].t, outdoorPts[0].t);
  const overlapEnd = Math.min(
    supplyPts[supplyPts.length - 1].t,
    outdoorPts[outdoorPts.length - 1].t,
  );
  if (outdoorPts.length >= 2 && overlapEnd <= overlapStart) {
    return { gainPath: "", coolingPath: "", avgDelta: null, mode: "none" };
  }
  const useOverlap = outdoorPts.length >= 2;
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
  type Pair = { readonly t: number; readonly sup: number; readonly out: number };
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
      } else if (dPrev === 0 && dNext !== 0) {
        if (sub.length > 1 && nextSign !== subSign) {
          pushSub(sub, subSign);
          sub = [prev, next];
        } else {
          sub.push(next);
        }
        subSign = nextSign;
      } else {
        sub.push(next);
      }
    }
    pushSub(sub, subSign);
  }

  const gainPath = gainRuns
    .map((pairs) => _encodeTempDeltaRun(pairs, startMs, endMs, yDomain, plotW, plotH))
    .join(" ");
  const coolingPath = coolingRuns
    .map((pairs) => _encodeTempDeltaRun(pairs, startMs, endMs, yDomain, plotW, plotH))
    .join(" ");
  const avgDelta = totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 10) / 10 || 0 : null;
  const mode: TempDeltaPolygons["mode"] =
    gainPath && coolingPath ? "mixed" : gainPath ? "gain" : coolingPath ? "cooling" : "none";
  return { gainPath, coolingPath, avgDelta, mode };
}

/** Return true when a WS error indicates the optional HA `recorder` integration is absent. */
export function isRecorderUnavailableError(err: unknown): boolean {
  if (extractHaErrorCode(err)?.toLowerCase() === "unknown_command") {
    return true;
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

export function resolveYTickDecimals(ticks: readonly number[]): number {
  if (ticks.some((t) => Number.isFinite(t) && Math.abs(Math.round(t * 10) - t * 10) > 1e-4)) {
    return 2;
  }
  if (ticks.some((t) => Number.isFinite(t) && Math.abs(Math.round(t) - t) > 1e-4)) {
    return 1;
  }
  return 0;
}

/** Decimal precision for non-m³/h airflow display units (`L/s` / `m³/min` -> 1, else 0). */
export function airflowDecimals(unit: string): number {
  return _isLitersPerSecondUnit(unit) || unit === "m³/min" ? 1 : 0;
}

export function metricYAxisUnit(
  metric: MeltemChartMetric,
  humidityMode: HumidityChartMode = "rh",
): string {
  return getMetricViewSpec(metric).defaultUnit(humidityMode);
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
    return `${formatDecimal(value, airflowDecimals(u), lang)}\u00a0${u}`;
  }
  if (metric === "temp") {
    const u = unit?.trim() || "°C";
    return `${formatDecimal(value, 1, lang)}\u00a0${u}`;
  }
  if (metric === "co2" || metric === "voc") {
    const u = unit?.trim() || "ppm";
    return `${formatDecimal(value, 0, lang)}\u00a0${u}`;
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

/** Format a compact temperature range (`18.4–23.0 °C`, `−4.0 – −1.0 °C`, or single value when equal). */
export function formatCompactTempRange(
  lo: number,
  hi: number,
  lang: string,
  displayUnit?: string,
  collapseEqual = true,
): string {
  const loFmt = formatChartValue("temp", lo, lang, displayUnit);
  const hiFmt = formatChartValue("temp", hi, lang, displayUnit);
  if (Math.abs(hi - lo) < 0.05 || loFmt === hiFmt) {
    return collapseEqual ? hiFmt : "";
  }
  const sep = hiFmt.startsWith("−") ? " – " : "–";
  return `${formatDecimal(lo, 1, lang)}${sep}${hiFmt}`;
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
    return `${formatSignedDecimal(value, airflowDecimals(u), lang)}\u00a0${u}`;
  }
  if (metric === "abs_humidity") {
    const u = unit?.trim() || "g/m³";
    return `${formatSignedDecimal(value, 1, lang)}\u00a0${u}`;
  }
  const u = unit?.trim() || "°C";
  return `${formatSignedDecimal(value, 1, lang)}\u00a0${u}`;
}

const _VALID_TZ_CACHE = new Map<string, boolean>();
const _ZONED_PARTS_FMT_CACHE = new Map<string, Intl.DateTimeFormat>();

/** Validate an optional IANA timezone string cleanly for `Intl.DateTimeFormat`, falling back to `undefined`. */
export function resolveValidTimeZone(timeZone?: string | null): string | undefined {
  if (typeof timeZone !== "string") return undefined;
  const trimmed = timeZone.trim();
  if (!trimmed) return undefined;
  const cached = _VALID_TZ_CACHE.get(trimmed);
  if (cached !== undefined) return cached ? trimmed : undefined;
  let valid = false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed }).format(0);
    valid = true;
  } catch {
    valid = false;
  }
  if (_VALID_TZ_CACHE.size >= 32) {
    for (const first of _VALID_TZ_CACHE.keys()) {
      _VALID_TZ_CACHE.delete(first);
      break;
    }
  }
  _VALID_TZ_CACHE.set(trimmed, valid);
  return valid ? trimmed : undefined;
}

interface CalendarParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

function _getZonedPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = _ZONED_PARTS_FMT_CACHE.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    if (_ZONED_PARTS_FMT_CACHE.size >= 32) {
      for (const first of _ZONED_PARTS_FMT_CACHE.keys()) {
        _ZONED_PARTS_FMT_CACHE.delete(first);
        break;
      }
    }
    _ZONED_PARTS_FMT_CACHE.set(timeZone, fmt);
  }
  return fmt;
}

function _extractCalendarParts(tsMs: number, timeZone?: string): CalendarParts {
  if (!timeZone) {
    const dt = new Date(tsMs);
    return {
      year: dt.getFullYear(),
      month: dt.getMonth() + 1,
      day: dt.getDate(),
      hour: dt.getHours(),
      minute: dt.getMinutes(),
      second: dt.getSeconds(),
    };
  }
  const parts = _getZonedPartsFormatter(timeZone).formatToParts(tsMs);
  let year = 1970;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of parts) {
    const num = Number(part.value);
    if (!Number.isFinite(num)) continue;
    if (part.type === "year") year = num;
    else if (part.type === "month") month = num;
    else if (part.type === "day") day = num;
    else if (part.type === "hour") hour = num === 24 ? 0 : num;
    else if (part.type === "minute") minute = num;
    else if (part.type === "second") second = num;
  }
  return { year, month, day, hour, minute, second };
}

function _zonedMidnightEpochMs(year: number, month: number, day: number, timeZone: string): number {
  const targetUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
  const p1 = _extractCalendarParts(targetUtc, timeZone);
  const obs1 = Date.UTC(p1.year, p1.month - 1, p1.day, p1.hour, p1.minute, p1.second);
  const candidate = targetUtc - (obs1 - targetUtc);
  const p2 = _extractCalendarParts(candidate, timeZone);
  const obs2 = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, p2.second);
  return targetUtc - (obs2 - candidate);
}

function _withTimeZone(
  opts: Readonly<Intl.DateTimeFormatOptions>,
  timeZone?: string,
): Intl.DateTimeFormatOptions {
  return timeZone ? { ...opts, timeZone } : opts;
}

export function formatAxisTime(
  tsMs: number,
  range: MeltemChartRange,
  lang: string,
  timeZone?: string,
): string {
  const tz = resolveValidTimeZone(timeZone);
  if (range === "365d") {
    const parts = _extractCalendarParts(tsMs, tz);
    return formatDateTime(
      tsMs,
      _withTimeZone(parts.month === 1 ? _AXIS_365D_YEAR_OPTS : _AXIS_365D_MONTH_OPTS, tz),
      lang,
    );
  }
  if (range === "30d") return formatDateTime(tsMs, _withTimeZone(_AXIS_30D_DATE_OPTS, tz), lang);
  if (range === "7d") return formatDateTime(tsMs, _withTimeZone(_AXIS_7D_DATE_OPTS, tz), lang);
  return formatDateTime(tsMs, _withTimeZone(_AXIS_TIME_OPTS, tz), lang);
}

export interface XAxisTick {
  readonly frac: number;
  readonly label: string;
  readonly align: "start" | "mid" | "end";
  readonly isSecondary: boolean;
}

export interface DayBoundaryMarker {
  readonly frac: number;
  readonly label: string;
}

function _evenlySpacedTicks(
  startMs: number,
  span: number,
  range: MeltemChartRange,
  lang: string,
  timeZone?: string,
): XAxisTick[] {
  const fracs = [0, 0.25, 0.5, 0.75, 1] as const;
  return fracs.map((f, idx) => ({
    frac: f,
    label: formatAxisTime(startMs + f * span, range, lang, timeZone),
    align: idx === 0 ? "start" : idx === fracs.length - 1 ? "end" : "mid",
    isSecondary: idx === 1 || idx === 3,
  }));
}

function _collectLocalMidnights(startMs: number, endMs: number, timeZone?: string): number[] {
  if (
    !Number.isFinite(startMs) ||
    !Number.isFinite(endMs) ||
    endMs <= startMs ||
    Math.abs(startMs) > _MAX_DATE_MS ||
    Math.abs(endMs) > _MAX_DATE_MS
  ) {
    return [];
  }
  const tz = resolveValidTimeZone(timeZone);
  const startParts = _extractCalendarParts(startMs, tz);
  const midnights: number[] = [];
  for (let step = 1; step <= _MAX_LOCAL_MIDNIGHTS + 2; step += 1) {
    const rolled = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day + step));
    const ts = tz
      ? _zonedMidnightEpochMs(
          rolled.getUTCFullYear(),
          rolled.getUTCMonth() + 1,
          rolled.getUTCDate(),
          tz,
        )
      : new Date(
          startParts.year,
          startParts.month - 1,
          startParts.day + step,
          0,
          0,
          0,
          0,
        ).getTime();
    if (!Number.isFinite(ts) || ts >= endMs) break;
    if (ts > startMs) {
      midnights.push(ts);
      if (midnights.length >= _MAX_LOCAL_MIDNIGHTS) break;
    }
  }
  return midnights;
}

function _collectLocalMonthStarts(startMs: number, endMs: number, timeZone?: string): number[] {
  if (
    !Number.isFinite(startMs) ||
    !Number.isFinite(endMs) ||
    endMs <= startMs ||
    Math.abs(startMs) > _MAX_DATE_MS ||
    Math.abs(endMs) > _MAX_DATE_MS
  ) {
    return [];
  }
  const tz = resolveValidTimeZone(timeZone);
  const startParts = _extractCalendarParts(startMs, tz);
  const starts: number[] = [];
  for (let step = 1; step <= 26; step += 1) {
    const rolled = new Date(Date.UTC(startParts.year, startParts.month - 1 + step, 1));
    const ts = tz
      ? _zonedMidnightEpochMs(rolled.getUTCFullYear(), rolled.getUTCMonth() + 1, 1, tz)
      : new Date(startParts.year, startParts.month - 1 + step, 1, 0, 0, 0, 0).getTime();
    if (!Number.isFinite(ts) || ts >= endMs) break;
    if (ts > startMs) {
      starts.push(ts);
      if (starts.length >= 24) break;
    }
  }
  return starts;
}

/**
 * Compute X-axis ticks aligned cleanly to calendar day/month boundaries in `timeZone`
 * (or browser local timezone) for `7d` / `30d` / `365d` statistics windows,
 * and evenly spaced 25% ticks for `6h` / `24h`.
 */
export function computeXAxisTicks(
  startMs: number,
  endMs: number,
  range: MeltemChartRange,
  lang: string,
  timeZone?: string,
): XAxisTick[] {
  const tz = resolveValidTimeZone(timeZone);
  const span = Math.max(1, endMs - startMs);
  if (range === "6h" || range === "24h") {
    return _evenlySpacedTicks(startMs, span, range, lang, tz);
  }

  if (range === "365d") {
    const months = _collectLocalMonthStarts(startMs, endMs, tz);
    const stride = months.length <= 3 ? 1 : 2;
    const inBoundsJanIdx = months.findIndex((ts) => {
      const f = (ts - startMs) / span;
      return f >= 0.08 && f <= 0.92 && _extractCalendarParts(ts, tz).month === 1;
    });
    const janIdx =
      inBoundsJanIdx >= 0
        ? inBoundsJanIdx
        : months.findIndex((ts) => _extractCalendarParts(ts, tz).month === 1);
    const startIdx = stride === 2 && janIdx >= 0 ? janIdx % 2 : 0;
    const chosen: number[] = [];
    for (let i = startIdx; i < months.length; i += stride) {
      const f = (months[i] - startMs) / span;
      if (f >= 0.08 && f <= 0.92) {
        chosen.push(months[i]);
      }
    }
    if (chosen.length >= 2) {
      return chosen.map((ts, idx) => ({
        frac: (ts - startMs) / span,
        label: formatAxisTime(ts, range, lang, tz),
        align: "mid",
        isSecondary:
          _extractCalendarParts(ts, tz).month !== 1 && chosen.length >= 3 && idx % 2 === 1,
      }));
    }
    const seen = new Set<string>();
    const deduped: XAxisTick[] = [];
    for (const tick of _evenlySpacedTicks(startMs, span, range, lang, tz)) {
      if (seen.has(tick.label)) continue;
      seen.add(tick.label);
      deduped.push(tick);
    }
    return deduped.map((tick) => ({
      ...tick,
      isSecondary: deduped.length >= 3 && tick.isSecondary,
    }));
  }

  const midnights = _collectLocalMidnights(startMs, endMs, tz);
  const stride =
    range === "7d" ? (midnights.length > 5 ? 2 : 1) : Math.max(1, Math.round(midnights.length / 5));
  const startIdx = range === "7d" ? 0 : Math.floor(stride / 2);
  const edgePad = 0.08;
  const chosen: number[] = [];
  for (let i = startIdx; i < midnights.length; i += stride) {
    const f = (midnights[i] - startMs) / span;
    if (f >= edgePad && f <= 1 - edgePad) {
      chosen.push(midnights[i]);
    }
  }
  if (chosen.length >= 2) {
    return chosen.map((ts, idx) => ({
      frac: (ts - startMs) / span,
      label: formatAxisTime(ts, range, lang, tz),
      align: "mid",
      isSecondary: chosen.length >= 3 && idx % 2 === 1,
    }));
  }
  return _evenlySpacedTicks(startMs, span, range, lang, tz);
}

/** Return midnight boundary markers inside a `24h` window (empty for other ranges). */
export function computeMidnightMarkers(
  startMs: number,
  endMs: number,
  range: MeltemChartRange,
  lang: string,
  timeZone?: string,
): DayBoundaryMarker[] {
  if (range !== "24h") return [];
  const tz = resolveValidTimeZone(timeZone);
  const span = Math.max(1, endMs - startMs);
  const markers: DayBoundaryMarker[] = [];
  for (const ts of _collectLocalMidnights(startMs, endMs, tz)) {
    const frac = (ts - startMs) / span;
    if (frac >= 0.08 && frac <= 0.92) {
      markers.push({
        frac,
        label: formatDateTime(ts, _withTimeZone(_AXIS_7D_DATE_OPTS, tz), lang),
      });
    }
  }
  return markers;
}

/** Find the maximum finite point `{ t, v }` across a single series. */
export function findSeriesPeak(points: readonly ChartPoint[]): ChartPoint | null {
  let peak: ChartPoint | null = null;
  for (const pt of points) {
    if (!Number.isFinite(pt.v)) continue;
    if (peak === null || pt.v > peak.v) peak = pt;
  }
  return peak;
}

function _isDifferentCalendarDay(tsMs: number, referenceMs: number, timeZone?: string): boolean {
  const a = _extractCalendarParts(tsMs, timeZone);
  const b = _extractCalendarParts(referenceMs, timeZone);
  return a.year !== b.year || a.month !== b.month || a.day !== b.day;
}

export function formatTooltipTime(
  tsMs: number,
  range: MeltemChartRange,
  lang: string,
  referenceEndMs?: number,
  timeZone?: string,
): string {
  const tz = resolveValidTimeZone(timeZone);
  if (range === "365d") {
    return formatDateTime(tsMs, _withTimeZone(_TOOLTIP_365D_OPTS, tz), lang);
  }
  if (range === "30d") {
    return formatDateTime(tsMs, _withTimeZone(_TOOLTIP_30D_OPTS, tz), lang);
  }
  if (range === "7d") {
    return formatDateTime(tsMs, _withTimeZone(_TOOLTIP_7D_OPTS, tz), lang);
  }
  if (
    referenceEndMs !== undefined &&
    Number.isFinite(referenceEndMs) &&
    Number.isFinite(tsMs) &&
    _isDifferentCalendarDay(tsMs, referenceEndMs, tz)
  ) {
    return formatDateTime(tsMs, _withTimeZone(_TOOLTIP_CROSS_DAY_OPTS, tz), lang);
  }
  return formatDateTime(tsMs, _withTimeZone(_TOOLTIP_TIME_OPTS, tz), lang);
}

/**
 * Aggregate multiple sorted time series into a gap-aware mean curve with an
 * optional cross-series `[min, max]` spread envelope (populated only where at
 * least two series have concurrent finite readings).
 */
export function aggregateTimeSeries(
  seriesList: ReadonlyArray<readonly ChartPoint[]>,
  includeSpreadBand = false,
): ChartPoint[] {
  const nonEmpty = seriesList.filter((pts) => pts.length > 0);
  if (nonEmpty.length === 0) return [];
  if (nonEmpty.length === 1) {
    return nonEmpty[0].map((pt) => {
      if (!includeSpreadBand) return { ...pt };
      const clean: ChartPoint = {
        t: pt.t,
        v: pt.v,
        ...(pt.gapBefore ? { gapBefore: true } : {}),
        ...(pt.gapAfter ? { gapAfter: true } : {}),
      };
      return clean;
    });
  }

  const tsSet = new Set<number>();
  for (const pts of nonEmpty) {
    for (const pt of pts) {
      if (Number.isFinite(pt.t)) tsSet.add(pt.t);
    }
  }
  const timestamps = Array.from(tsSet).sort((a, b) => a - b);
  const out: ChartPoint[] = [];
  let sawGap = false;

  for (const ts of timestamps) {
    let count = 0;
    let sum = 0;
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (const pts of nonEmpty) {
      const val = interpolateSeriesAtTimestamp(pts, ts, false, "linear");
      if (val !== null && Number.isFinite(val)) {
        count += 1;
        sum += val;
        if (val < lo) lo = val;
        if (val > hi) hi = val;
      }
    }
    if (count === 0) {
      sawGap = true;
      continue;
    }
    if (out.length > 0 && !sawGap) {
      const midTs = (out[out.length - 1].t + ts) / 2;
      const anyAtMid = nonEmpty.some(
        (pts) => interpolateSeriesAtTimestamp(pts, midTs, false, "linear") !== null,
      );
      if (!anyAtMid) {
        sawGap = true;
      }
    }
    const mean = sum / count;
    const pt: ChartPoint = {
      t: ts,
      v: mean,
      ...(includeSpreadBand && count >= 2 ? { min: lo, max: hi } : {}),
      ...(out.length > 0 && sawGap ? { gapBefore: true } : {}),
    };
    out.push(pt);
    sawGap = false;
  }

  if (
    out.length > 0 &&
    (sawGap || nonEmpty.every((pts) => Boolean(pts[pts.length - 1].gapAfter)))
  ) {
    const lastIdx = out.length - 1;
    out[lastIdx] = { ...out[lastIdx], gapAfter: true };
  }

  return out.length > MAX_DOWNSAMPLE_BUCKETS * 2
    ? downsampleSeries(out, MAX_DOWNSAMPLE_BUCKETS)
    : out;
}

export function mergeAnchorTimeline(
  seriesMap: Readonly<Record<string, readonly ChartPoint[]>>,
  orderedKeys: readonly string[],
): ChartPoint[] {
  const nonEmpty = orderedKeys
    .map((key) => ownGet(seriesMap, key))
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

function _sampleStepForward(
  points: readonly ChartPoint[],
  probeMs: number,
  stepMode: ChartStepMode = "step-after",
): number | null {
  if (points.length === 0 || !Number.isFinite(probeMs)) return null;
  if (probeMs < points[0].t) return null;
  const last = points[points.length - 1];
  if (probeMs > last.t) {
    return stepMode === "step-after" && !last.gapAfter ? last.v : null;
  }
  return interpolateSeriesAtTimestamp(points, probeMs, false, stepMode);
}

/**
 * Combine one unit's supply and extract airflow series into its active airflow curve
 * (`max(supply, extract)` so one-sided cross-ventilation rooms never appear stopped at `0`).
 */
export function combineUnitAirflowSeries(
  supplyPts: readonly ChartPoint[] | undefined,
  extractPts: readonly ChartPoint[] | undefined,
  stepMode: ChartStepMode = "step-after",
): ChartPoint[] {
  const hasSup = Boolean(supplyPts && supplyPts.length > 0);
  const hasExt = Boolean(extractPts && extractPts.length > 0);
  if (!hasSup && !hasExt) return [];
  if (hasSup && !hasExt) return [...(supplyPts as readonly ChartPoint[])];
  if (!hasSup && hasExt) return [...(extractPts as readonly ChartPoint[])];

  const sup = supplyPts as readonly ChartPoint[];
  const ext = extractPts as readonly ChartPoint[];
  const supByTs = new Map<number, ChartPoint>();
  const extByTs = new Map<number, ChartPoint>();
  const tsSet = new Set<number>();
  for (const pt of sup) {
    if (Number.isFinite(pt.t)) {
      tsSet.add(pt.t);
      supByTs.set(pt.t, pt);
    }
  }
  for (const pt of ext) {
    if (Number.isFinite(pt.t)) {
      tsSet.add(pt.t);
      extByTs.set(pt.t, pt);
    }
  }
  const timestamps = Array.from(tsSet).sort((a, b) => a - b);
  const out: ChartPoint[] = [];
  let sawGap = false;

  for (const ts of timestamps) {
    const supVal = _sampleStepForward(sup, ts, stepMode);
    const extVal = _sampleStepForward(ext, ts, stepMode);
    if (supVal === null && extVal === null) {
      sawGap = true;
      continue;
    }
    if (out.length > 0 && !sawGap) {
      const midTs = (out[out.length - 1].t + ts) / 2;
      if (
        _sampleStepForward(sup, midTs, stepMode) === null &&
        _sampleStepForward(ext, midTs, stepMode) === null
      ) {
        sawGap = true;
      }
    }
    const val =
      supVal !== null && extVal !== null
        ? Math.max(supVal, extVal)
        : ((supVal ?? extVal) as number);
    const supExact = supByTs.get(ts);
    const extExact = extByTs.get(ts);
    const supEnv = supExact && _hasFiniteEnvelope(supExact) ? supExact : null;
    const extEnv = extExact && _hasFiniteEnvelope(extExact) ? extExact : null;
    let envFields: { readonly min?: number; readonly max?: number } = {};
    if (supEnv && extEnv) {
      envFields = {
        min: Math.min(val, Math.max(supEnv.min, extEnv.min)),
        max: Math.max(val, Math.max(supEnv.max, extEnv.max)),
      };
    } else if (supEnv && extVal === null) {
      envFields = { min: supEnv.min, max: supEnv.max };
    } else if (extEnv && supVal === null) {
      envFields = { min: extEnv.min, max: extEnv.max };
    }
    out.push({
      t: ts,
      v: val,
      ...envFields,
      ...(out.length > 0 && sawGap ? { gapBefore: true } : {}),
    });
    sawGap = false;
  }

  if (
    out.length > 0 &&
    (sawGap || (Boolean(sup[sup.length - 1].gapAfter) && Boolean(ext[ext.length - 1].gapAfter)))
  ) {
    const lastIdx = out.length - 1;
    out[lastIdx] = { ...out[lastIdx], gapAfter: true };
  }
  return out;
}

/**
 * Compute time-weighted mean across contiguous segments (exact step integral for
 * `step-after` airflow curves, trapezoidal integral for `linear` curves, with
 * arithmetic fallback when all timestamps coincide).
 */
export function computeSeriesMean(
  points: readonly ChartPoint[],
  stepMode: ChartStepMode = "linear",
  windowEndMs?: number,
): number | null {
  const valid = points.filter((pt) => Number.isFinite(pt.t) && Number.isFinite(pt.v));
  if (valid.length === 0) return null;
  if (valid.length === 1) return valid[0].v;

  let weightedSum = 0;
  let totalWeight = 0;
  const segments = splitSeriesSegments(valid);
  for (let segIdx = 0; segIdx < segments.length; segIdx += 1) {
    const seg = segments[segIdx];
    for (let i = 0; i < seg.length - 1; i += 1) {
      const dt = Math.max(0, seg[i + 1].t - seg[i].t);
      if (dt <= 0) continue;
      const segVal = stepMode === "step-after" ? seg[i].v : (seg[i].v + seg[i + 1].v) / 2;
      weightedSum += segVal * dt;
      totalWeight += dt;
    }
    if (
      segIdx === segments.length - 1 &&
      stepMode === "step-after" &&
      typeof windowEndMs === "number" &&
      Number.isFinite(windowEndMs)
    ) {
      const last = seg[seg.length - 1];
      if (!last.gapAfter && windowEndMs > last.t) {
        const tailDt = windowEndMs - last.t;
        weightedSum += last.v * tailDt;
        totalWeight += tailDt;
      }
    }
  }
  if (totalWeight > 0) {
    return weightedSum / totalWeight;
  }
  let sum = 0;
  for (const pt of valid) sum += pt.v;
  return sum / valid.length;
}

/** Sort and merge overlapping/adjacent `[startMs, endMs]` intervals for one status kind. */
export function mergeStatusIntervals(
  kind: StatusBandKind,
  raw: ReadonlyArray<{ readonly startMs: number; readonly endMs: number }>,
): StatusBandInterval[] {
  const valid = raw
    .filter(
      (iv) => Number.isFinite(iv.startMs) && Number.isFinite(iv.endMs) && iv.endMs > iv.startMs,
    )
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  if (valid.length === 0) return [];
  const merged: Array<{ startMs: number; endMs: number }> = [
    { startMs: valid[0].startMs, endMs: valid[0].endMs },
  ];
  for (let i = 1; i < valid.length; i += 1) {
    const cur = valid[i];
    const prev = merged[merged.length - 1];
    if (cur.startMs <= prev.endMs) {
      if (cur.endMs > prev.endMs) prev.endMs = cur.endMs;
    } else {
      merged.push({ startMs: cur.startMs, endMs: cur.endMs });
    }
  }
  return merged.map((iv) => ({ kind, startMs: iv.startMs, endMs: iv.endMs }));
}

/**
 * Parse Home Assistant `history/history_during_period` records for a binary/switch entity
 * into `[startMs, endMs]` active (`"on"`) intervals clamped to `[windowStartMs, windowEndMs]`.
 */
export function parseBinaryOnIntervals(
  rawResult: unknown,
  entityId: string,
  windowStartMs: number,
  windowEndMs: number,
): Array<{ readonly startMs: number; readonly endMs: number }> {
  if (
    !rawResult ||
    typeof rawResult !== "object" ||
    !Object.hasOwn(rawResult, entityId) ||
    !Number.isFinite(windowStartMs) ||
    !Number.isFinite(windowEndMs) ||
    windowEndMs <= windowStartMs
  ) {
    return [];
  }
  const rawList = (rawResult as Record<string, unknown>)[entityId];
  if (!Array.isArray(rawList)) return [];

  const records: Array<{ readonly t: number; readonly on: boolean }> = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const ts =
      toEpochMs(rec.lu) ??
      toEpochMs(rec.lc) ??
      toEpochMs(rec.last_updated) ??
      toEpochMs(rec.last_changed);
    if (ts === null) continue;
    const rawVal = rec.s !== undefined ? rec.s : rec.state;
    const on = typeof rawVal === "string" && rawVal.trim().toLowerCase() === "on";
    records.push({ t: ts, on });
  }
  const sorted = _sortAndDedupeByTime(records);
  const out: Array<{ readonly startMs: number; readonly endMs: number }> = [];
  let activeStart: number | null = null;
  for (const rec of sorted) {
    const clampedT = Math.max(windowStartMs, Math.min(windowEndMs, rec.t));
    if (rec.on) {
      if (activeStart === null) activeStart = clampedT;
    } else if (activeStart !== null) {
      if (clampedT > activeStart) {
        out.push({ startMs: activeStart, endMs: clampedT });
      }
      activeStart = null;
    }
  }
  if (activeStart !== null && windowEndMs > activeStart) {
    out.push({ startMs: activeStart, endMs: windowEndMs });
  }
  return out;
}

/**
 * Derive one-sided / cross-ventilation intervals (`supply > 0 && extract === 0` or vice versa)
 * from already-fetched `step-after` airflow series without extra Recorder queries.
 */
export function deriveCrossVentIntervals(
  supplyPts: readonly ChartPoint[] | undefined,
  extractPts: readonly ChartPoint[] | undefined,
  windowStartMs: number,
  windowEndMs: number,
): StatusBandInterval[] {
  if (
    !supplyPts?.length ||
    !extractPts?.length ||
    !Number.isFinite(windowStartMs) ||
    !Number.isFinite(windowEndMs) ||
    windowEndMs <= windowStartMs
  ) {
    return [];
  }
  const tsSet = new Set<number>([windowStartMs, windowEndMs]);
  for (const pt of supplyPts) {
    if (Number.isFinite(pt.t) && pt.t >= windowStartMs && pt.t <= windowEndMs) tsSet.add(pt.t);
  }
  for (const pt of extractPts) {
    if (Number.isFinite(pt.t) && pt.t >= windowStartMs && pt.t <= windowEndMs) tsSet.add(pt.t);
  }
  const timestamps = Array.from(tsSet).sort((a, b) => a - b);
  if (timestamps.length < 2) return [];

  const raw: Array<{ readonly startMs: number; readonly endMs: number }> = [];
  for (let i = 0; i < timestamps.length - 1; i += 1) {
    const t0 = timestamps[i];
    const t1 = timestamps[i + 1];
    if (t1 <= t0) continue;
    const probe = t0 + (t1 - t0) * 0.5;
    const sup = _sampleStepForward(supplyPts, probe, "step-after");
    const ext = _sampleStepForward(extractPts, probe, "step-after");
    if (sup === null || ext === null) continue;
    const oneSided = (sup > 0 && ext === 0) || (ext > 0 && sup === 0);
    if (oneSided) {
      raw.push({ startMs: t0, endMs: t1 });
    }
  }
  return mergeStatusIntervals("cross_vent", raw);
}

/** Subtract `exclude` intervals from `source` intervals (e.g. suppress false cross-ventilation during frost protection). */
export function subtractStatusIntervals(
  kind: StatusBandKind,
  source: readonly StatusBandInterval[],
  exclude: readonly StatusBandInterval[],
): StatusBandInterval[] {
  if (source.length === 0) return [];
  if (exclude.length === 0) return [...source];
  const sortedExcl = [...exclude].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const out: Array<{ readonly startMs: number; readonly endMs: number }> = [];
  for (const iv of source) {
    let cursor = iv.startMs;
    for (const ex of sortedExcl) {
      if (ex.endMs <= cursor) continue;
      if (ex.startMs >= iv.endMs) break;
      if (ex.startMs > cursor) {
        out.push({ startMs: cursor, endMs: Math.min(ex.startMs, iv.endMs) });
      }
      cursor = Math.max(cursor, ex.endMs);
      if (cursor >= iv.endMs) break;
    }
    if (cursor < iv.endMs) {
      out.push({ startMs: cursor, endMs: iv.endMs });
    }
  }
  return mergeStatusIntervals(kind, out);
}

/** Pick up to `maxCount` default focus rooms (highest + lowest live values) for band + focus mode. */
export function selectDefaultFocusedRooms(
  roomSeries: readonly ChartSeriesDescriptor[],
  states: HassEntities | undefined,
  meta: ClimateHistoryMetaPayload | null,
  metric: MeltemChartMetric,
  displayUnit?: string,
  maxCount = 2,
): string[] {
  if (roomSeries.length === 0 || maxCount <= 0) return [];
  const scored: Array<{ readonly key: string; readonly val: number }> = [];
  for (const desc of roomSeries) {
    const res = resolveSeriesLiveValue(desc, states, meta, metric, displayUnit);
    if (!res.unavailable && res.value !== null && Number.isFinite(res.value)) {
      scored.push({ key: desc.key, val: res.value });
    }
  }
  if (scored.length === 0) {
    return roomSeries.slice(0, maxCount).map((s) => s.key);
  }
  scored.sort((a, b) => b.val - a.val);
  const chosen: string[] = [scored[0].key];
  if (maxCount >= 2 && scored.length >= 2) {
    const lowest = scored[scored.length - 1].key;
    if (!chosen.includes(lowest)) chosen.push(lowest);
  }
  for (const item of scored) {
    if (chosen.length >= maxCount) break;
    if (!chosen.includes(item.key)) chosen.push(item.key);
  }
  return chosen;
}

/** Return active status band kinds covering timestamp `tsMs` (deduplicated in canonical order). */
export function activeStatusBandsAt(
  bands: readonly StatusBandInterval[],
  tsMs: number,
): StatusBandKind[] {
  if (!bands.length || !Number.isFinite(tsMs)) return [];
  const active = new Set<StatusBandKind>();
  for (const band of bands) {
    if (tsMs >= band.startMs && tsMs <= band.endMs) {
      active.add(band.kind);
    }
  }
  const order: readonly StatusBandKind[] = ["intensive", "frost", "cross_vent"];
  return order.filter((kind) => active.has(kind));
}

export type ClimateChartPrefsScope = "house" | "room";

export interface SavedClimateChartPrefs {
  readonly metric?: MeltemChartMetric;
  readonly range?: MeltemChartRange;
  readonly humidityMode?: HumidityChartMode;
  readonly houseTempMode?: HouseTempMode;
  readonly houseAirflowMode?: HouseAirflowMode;
}

const _PREFS_METRICS = new Set<string>([
  "airflow",
  "temp",
  "co2",
  "voc",
  "humidity",
  "hrv",
  "thermal",
]);
const _PREFS_RANGES = new Set<string>(["6h", "24h", "7d", "30d", "365d"]);

/** Build the scoped `localStorage` key for climate-chart view preferences. */
export function climateChartPrefsStorageKey(scope: ClimateChartPrefsScope): string {
  return `meltem.climate_chart.prefs.v1:${scope}`;
}

/** Load and strictly validate persisted climate-chart view preferences. */
export function loadClimateChartPrefs(
  storage: Pick<Storage, "getItem"> | null | undefined,
  scope: ClimateChartPrefsScope,
): SavedClimateChartPrefs {
  if (!storage) return {};
  try {
    const raw = storage.getItem(climateChartPrefsStorageKey(scope));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const rec = parsed as Record<string, unknown>;
    return {
      metric:
        typeof rec.metric === "string" && _PREFS_METRICS.has(rec.metric)
          ? (rec.metric as MeltemChartMetric)
          : undefined,
      range:
        typeof rec.range === "string" && _PREFS_RANGES.has(rec.range)
          ? (rec.range as MeltemChartRange)
          : undefined,
      humidityMode:
        rec.humidityMode === "rh" || rec.humidityMode === "abs" ? rec.humidityMode : undefined,
      houseTempMode:
        rec.houseTempMode === "summary" || rec.houseTempMode === "rooms"
          ? rec.houseTempMode
          : undefined,
      houseAirflowMode:
        rec.houseAirflowMode === "total" || rec.houseAirflowMode === "rooms"
          ? rec.houseAirflowMode
          : undefined,
    };
  } catch {
    return {};
  }
}

/** Merge and persist updated climate-chart view preferences safely. */
export function saveClimateChartPrefs(
  storage: Pick<Storage, "getItem" | "setItem"> | null | undefined,
  scope: ClimateChartPrefsScope,
  patch: SavedClimateChartPrefs,
): void {
  if (!storage) return;
  try {
    const prev = loadClimateChartPrefs(storage, scope);
    const next: Record<string, string> = {};
    const merged: SavedClimateChartPrefs = { ...prev, ...patch };
    if (merged.metric) next.metric = merged.metric;
    if (merged.range) next.range = merged.range;
    if (merged.humidityMode) next.humidityMode = merged.humidityMode;
    if (merged.houseTempMode) next.houseTempMode = merged.houseTempMode;
    if (merged.houseAirflowMode) next.houseAirflowMode = merged.houseAirflowMode;
    storage.setItem(climateChartPrefsStorageKey(scope), JSON.stringify(next));
  } catch {
    // Ignore private-browsing / storage-quota write failures.
  }
}
