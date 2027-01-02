/**
 * Stateless plot geometry memoization, SVG plot stage, shared crosshair
 * tooltip/scrub-dock model, and interactive legend templates for
 * `custom:meltem-climate-chart-card`.
 */

import { html, nothing, svg, type TemplateResult } from "lit";

import { formatDecimal, ownGet, ownSet } from "../../shared/format.ts";
import type { ClimateHistoryMetaPayload, HassEntities } from "../../types.ts";
import { renderErrorBox } from "../chrome.ts";
import type { ChartTextHelper } from "./climate-chart-chrome.ts";
import {
  activeStatusBandsAt,
  aggregateTimeSeries,
  availableMetricsForMeta,
  buildAreaPath,
  buildLinePath,
  buildMinMaxBandPath,
  buildTempDeltaPolygons,
  type ChartPoint,
  type ChartSeriesDescriptor,
  type ChartStepMode,
  combineUnitAirflowSeries,
  computeMidnightMarkers,
  computeMultiSeriesBounds,
  computeMultiSeriesYDomain,
  computeXAxisTicks,
  type DayBoundaryMarker,
  type DinReferenceLineSpec,
  dinReferenceLinesForMeta,
  formatChartValue,
  formatCompactTempRange,
  formatSignedChartDelta,
  formatTooltipTime,
  HOUSE_EXHAUST_AVG_KEY,
  HOUSE_OUTDOOR_TEMP_KEY,
  HOUSE_SUPPLY_AVG_KEY,
  HOUSE_TEMP_AVG_KEY,
  type HouseAirflowMode,
  type HumidityChartMode,
  hasHouseClimateCompareSensors,
  houseAirflowRoomUnits,
  houseExhaustTempUnits,
  houseTempRoomUnits,
  interpolateSeriesAtTimestamp,
  isHouseAirflowRoomsView,
  isHouseExhaustOnlyTempView,
  isHouseTemperatureView,
  isMultiRoomComparison,
  isStatisticsRange,
  isThresholdControlActive,
  type LiveValueResult,
  liveHouseRoomTempSpread,
  MAX_TOOLTIP_ROWS,
  METRIC_COLORS,
  type MeltemChartMetric,
  type MeltemChartRange,
  MULTI_ROOM_BAND_THRESHOLD,
  mergeAnchorTimeline,
  PLOT_H,
  PLOT_PAD_Y,
  PLOT_W,
  ROOM_BAND_MEAN_KEY,
  resolveCompareUnitLiveValue,
  resolveLiveEntityValue,
  resolveSeriesLiveValue,
  resolveValidTimeZone,
  resolveYTickDecimals,
  type SeriesBounds,
  STATS_GAP_MS,
  STATS_GAP_MS_DAY,
  type StatusBandInterval,
  type StatusBandKind,
  seriesForMetric,
  seriesStepMode,
  type TempDeltaPolygons,
  thresholdForMetric,
  type XAxisTick,
  xForTime,
  type YDomain,
  yForValue,
} from "./climate-chart-logic.ts";
import type { ChartScrubController } from "./climate-chart-scrub.ts";

let _fallbackSvgUid = 0;

interface SeriesRenderItem {
  readonly descriptor: ChartSeriesDescriptor;
  readonly linePath: string;
  readonly areaPath: string;
  readonly lastPoint: { readonly xPct: number; readonly yPct: number } | null;
}

export interface DinRefLineRenderItem {
  readonly key: "fl" | "nl";
  readonly value: number;
  readonly y: number;
}

export interface PlotGeometry {
  readonly cacheKey: string;
  readonly meta: ClimateHistoryMetaPayload;
  readonly seriesMap: Readonly<Record<string, readonly ChartPoint[]>>;
  readonly effectiveMap: Readonly<Record<string, readonly ChartPoint[]>>;
  readonly visibleSeries: readonly ChartSeriesDescriptor[];
  readonly hasPoints: boolean;
  readonly startMs: number;
  readonly endMs: number;
  readonly plotWidth: number;
  readonly plotHeight: number;
  readonly timeZone: string | undefined;
  readonly stepMode: ChartStepMode;
  readonly threshold: number | null;
  readonly thresholdY: number | null;
  readonly thresholdActive: boolean | null;
  readonly allDinRefLines: readonly DinReferenceLineSpec[];
  readonly dinRefLines: readonly DinRefLineRenderItem[];
  readonly statusBands: readonly StatusBandInterval[];
  readonly showMinMaxEnv: boolean;
  readonly showHouseRoomBand: boolean;
  readonly isMultiRoomBandActive: boolean;
  readonly bandRoomCount: number;
  readonly yDomain: YDomain;
  readonly yDecimals: number;
  readonly widestTick: string;
  readonly anchorPoints: readonly ChartPoint[];
  readonly tempDelta: TempDeltaPolygons;
  readonly minMaxPath: string;
  readonly seriesItems: readonly SeriesRenderItem[];
  readonly xTicks: readonly XAxisTick[];
  readonly midnightMarkers: readonly DayBoundaryMarker[];
  readonly bounds: SeriesBounds | null;
}

export interface PlotGeometryInput {
  readonly prevCache: PlotGeometry | null;
  readonly meta: ClimateHistoryMetaPayload;
  readonly states: HassEntities | undefined;
  readonly renderMetric: MeltemChartMetric;
  readonly renderHumidityMode: HumidityChartMode;
  readonly renderHouseAirflowMode?: HouseAirflowMode;
  readonly seriesMap: Readonly<Record<string, readonly ChartPoint[]>>;
  readonly statusBands?: readonly StatusBandInterval[];
  readonly seriesMetric: MeltemChartMetric;
  readonly seriesHumidityMode: HumidityChartMode;
  readonly seriesHouseAirflowMode?: HouseAirflowMode;
  readonly seriesRange: MeltemChartRange;
  readonly seriesTargetKey: string;
  readonly seriesWindowStartMs: number;
  readonly seriesWindowEndMs: number;
  readonly windowEndMs: number;
  readonly serverNowMs: number;
  readonly liveTick: number;
  readonly activeSeries: readonly ChartSeriesDescriptor[];
  readonly hiddenSeries: readonly string[];
  readonly lang: string;
  readonly displayUnit: string;
  readonly plotWidth?: number;
  readonly plotHeight?: number;
  readonly timeZone?: string;
  readonly multiRoomBandMode?: boolean;
  readonly focusedRoomKeys?: readonly string[];
}

interface CrosshairRow {
  readonly color: string;
  readonly label: string;
  readonly formattedValue: string;
}

interface CrosshairModel {
  readonly timeText: string;
  readonly avgLabel: string;
  readonly rows: readonly CrosshairRow[];
  readonly hiddenRowCount: number;
  readonly extraLine: string;
  readonly sampledByKey: ReadonlyMap<string, number | null>;
}

export interface RenderChartPlotOptions {
  readonly svgUid: number;
  readonly meta: ClimateHistoryMetaPayload;
  readonly states: HassEntities | undefined;
  readonly renderMetric: MeltemChartMetric;
  readonly renderHumidityMode: HumidityChartMode;
  readonly renderHouseAirflowMode?: HouseAirflowMode;
  readonly seriesRange: MeltemChartRange;
  readonly activeSeries: readonly ChartSeriesDescriptor[];
  readonly hiddenSeries: readonly string[];
  readonly focusedRoomKeys?: readonly string[];
  readonly geom: PlotGeometry;
  readonly displayUnit: string;
  readonly isNarrowPlot: boolean;
  readonly isStale: boolean;
  readonly isLoading: boolean;
  readonly switchingTarget: boolean;
  readonly hasMetaError: boolean;
  readonly recorderUnavailable: boolean;
  readonly seriesError: string | null;
  readonly scrub: ChartScrubController;
  readonly text: ChartTextHelper;
  readonly onRetrySeries: () => void;
  readonly onToggleSeries: (key: string) => void;
  readonly onToggleFocusRoom?: (key: string) => void;
}

function _asFinite(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function _clampPct(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function _clampFrac(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function _hasFiniteEnvelope(
  pt: ChartPoint,
): pt is ChartPoint & { readonly min: number; readonly max: number } {
  return (
    pt.min !== undefined &&
    pt.max !== undefined &&
    Number.isFinite(pt.min) &&
    Number.isFinite(pt.max)
  );
}

function _resolveSvgUid(svgUid: number): number {
  if (Number.isFinite(svgUid) && svgUid >= 0) {
    return Math.trunc(svgUid);
  }
  _fallbackSvgUid += 1;
  return _fallbackSvgUid;
}

function _sanitizeSvgIdPart(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "series";
}

function _resolveNowMs(serverNowMs: number, seriesWindowEndMs: number): number | null {
  const server = _asFinite(serverNowMs);
  const seriesEnd = _asFinite(seriesWindowEndMs);
  if (server !== null && seriesEnd !== null) return Math.max(server, seriesEnd);
  return server ?? seriesEnd;
}

function _resolveWindowBounds(
  input: PlotGeometryInput,
  effectiveMap: Readonly<Record<string, readonly ChartPoint[]>>,
  hasPoints: boolean,
): { readonly startMs: number; readonly endMs: number } {
  const rawStart = _asFinite(input.seriesWindowStartMs);
  const rawSeriesEnd = _asFinite(input.seriesWindowEndMs);
  const rawWindowEnd = _asFinite(input.windowEndMs);

  let endMs =
    (hasPoints ? rawSeriesEnd : rawWindowEnd) ?? rawWindowEnd ?? rawSeriesEnd ?? rawStart ?? 0;
  for (const pts of Object.values(effectiveMap)) {
    const lastT = _asFinite(pts[pts.length - 1]?.t);
    if (lastT !== null && lastT > endMs) {
      endMs = lastT;
    }
  }
  const startMs = rawStart !== null ? Math.min(rawStart, endMs) : endMs;
  return { startMs, endMs };
}

export function visibleSeriesFor(
  activeSeries: readonly ChartSeriesDescriptor[],
  hiddenSeries: readonly string[],
): readonly ChartSeriesDescriptor[] {
  if (hiddenSeries.length === 0 || activeSeries.length <= 1) return activeSeries;
  const visible = activeSeries.filter((s) => !hiddenSeries.includes(s.key));
  return visible.length > 0 ? visible : activeSeries;
}

function _appendLiveTail(
  pts: ChartPoint[],
  liveRes: LiveValueResult,
  nowMs: number | null,
  seriesRange: MeltemChartRange,
  statsGapMs: number,
): void {
  if (nowMs === null || pts.length === 0 || liveRes.unavailable) return;
  const liveVal = _asFinite(liveRes.value);
  const lastPt = pts[pts.length - 1];
  if (liveVal === null || !Number.isFinite(lastPt.t)) return;
  const liveTs = Math.max(nowMs, lastPt.t);
  if (liveTs - lastPt.t <= 1_000) return;
  const hasGap =
    Boolean(lastPt.gapAfter) || (isStatisticsRange(seriesRange) && liveTs - lastPt.t > statsGapMs);
  pts.push(hasGap ? { t: liveTs, v: liveVal, gapBefore: true } : { t: liveTs, v: liveVal });
}

function _buildEffectiveSeriesMap(input: PlotGeometryInput): Record<string, ChartPoint[]> {
  const out: Record<string, ChartPoint[]> = {};
  const { meta, states, renderMetric, renderHumidityMode, displayUnit } = input;
  const renderAirflowMode: HouseAirflowMode = input.renderHouseAirflowMode ?? "total";
  const currentTargetKey = `${meta.scope}|${meta.unit_key ?? ""}`;
  // House airflow total and rooms share the same raw fetch batch, so view projection never blocks live updates.
  const canAppendLive =
    input.seriesMetric === renderMetric &&
    input.seriesHumidityMode === renderHumidityMode &&
    input.seriesTargetKey === currentTargetKey;
  const nowMs = canAppendLive ? _resolveNowMs(input.serverNowMs, input.seriesWindowEndMs) : null;
  const statsGapMs =
    input.seriesRange === "30d" || input.seriesRange === "365d" ? STATS_GAP_MS_DAY : STATS_GAP_MS;

  if (isHouseTemperatureView(renderMetric, meta)) {
    const exhaustOnly = isHouseExhaustOnlyTempView(meta);
    const roomSeriesList: ChartPoint[][] = [];
    const supplySeriesList: ChartPoint[][] = [];
    const outdoorSeriesList: ChartPoint[][] = [];
    for (const unit of meta.compare_units) {
      if (exhaustOnly) {
        if (unit.entities.exhaust_temperature) {
          const key = `room_${unit.key}`;
          const pts = [...(ownGet(input.seriesMap, key) ?? [])];
          if (nowMs !== null) {
            _appendLiveTail(
              pts,
              resolveCompareUnitLiveValue(unit, "exhaust_temperature", states, "temp", displayUnit),
              nowMs,
              input.seriesRange,
              statsGapMs,
            );
          }
          ownSet(out, key, pts);
          if (pts.length > 0) roomSeriesList.push(pts);
        }
      } else {
        if (unit.entities.extract_air_temperature) {
          const key = `room_${unit.key}`;
          const pts = [...(ownGet(input.seriesMap, key) ?? [])];
          if (nowMs !== null) {
            _appendLiveTail(
              pts,
              resolveCompareUnitLiveValue(
                unit,
                "extract_air_temperature",
                states,
                "temp",
                displayUnit,
              ),
              nowMs,
              input.seriesRange,
              statsGapMs,
            );
          }
          ownSet(out, key, pts);
          if (pts.length > 0) roomSeriesList.push(pts);
        }
        if (unit.entities.supply_air_temperature) {
          const key = `supply_${unit.key}`;
          const pts = [...(ownGet(input.seriesMap, key) ?? [])];
          if (nowMs !== null) {
            _appendLiveTail(
              pts,
              resolveCompareUnitLiveValue(
                unit,
                "supply_air_temperature",
                states,
                "temp",
                displayUnit,
              ),
              nowMs,
              input.seriesRange,
              statsGapMs,
            );
          }
          ownSet(out, key, pts);
          if (pts.length > 0) supplySeriesList.push(pts);
        }
      }
      if (unit.entities.outdoor_air_temperature) {
        const key = `outdoor_${unit.key}`;
        const pts = [...(ownGet(input.seriesMap, key) ?? [])];
        if (nowMs !== null) {
          _appendLiveTail(
            pts,
            resolveCompareUnitLiveValue(
              unit,
              "outdoor_air_temperature",
              states,
              "temp",
              displayUnit,
            ),
            nowMs,
            input.seriesRange,
            statsGapMs,
          );
        }
        ownSet(out, key, pts);
        if (pts.length > 0) outdoorSeriesList.push(pts);
      }
    }
    if (exhaustOnly) {
      out[HOUSE_EXHAUST_AVG_KEY] = aggregateTimeSeries(roomSeriesList, true);
    } else {
      out[HOUSE_TEMP_AVG_KEY] = aggregateTimeSeries(roomSeriesList, true);
      out[HOUSE_SUPPLY_AVG_KEY] = aggregateTimeSeries(supplySeriesList, false);
    }
    if (outdoorSeriesList.length > 0) {
      out[HOUSE_OUTDOOR_TEMP_KEY] = aggregateTimeSeries(outdoorSeriesList, false);
    } else if (meta.entities.outdoor_air_temperature) {
      const extPts = [...(ownGet(input.seriesMap, HOUSE_OUTDOOR_TEMP_KEY) ?? [])];
      if (nowMs !== null) {
        _appendLiveTail(
          extPts,
          resolveLiveEntityValue("outdoor_air_temperature", states, meta, displayUnit),
          nowMs,
          input.seriesRange,
          statsGapMs,
        );
      }
      out[HOUSE_OUTDOOR_TEMP_KEY] = extPts;
    } else {
      out[HOUSE_OUTDOOR_TEMP_KEY] = [];
    }
    return out;
  }

  if (isHouseAirflowRoomsView(renderMetric, meta, renderAirflowMode)) {
    const stepMode = seriesStepMode(renderMetric, input.seriesRange);
    for (const unit of houseAirflowRoomUnits(meta)) {
      const roomKey = `room_${unit.key}`;
      const rawSup = ownGet(input.seriesMap, `room_supply_${unit.key}`);
      const rawExt = ownGet(input.seriesMap, `room_extract_${unit.key}`);
      if (rawSup !== undefined || rawExt !== undefined) {
        const supPts = rawSup ? [...rawSup] : [];
        const extPts = rawExt ? [...rawExt] : [];
        if (nowMs !== null) {
          if (unit.entities.supply_air_flow) {
            _appendLiveTail(
              supPts,
              resolveCompareUnitLiveValue(unit, "supply_air_flow", states, "airflow", displayUnit),
              nowMs,
              input.seriesRange,
              statsGapMs,
            );
          }
          if (unit.entities.extract_air_flow) {
            _appendLiveTail(
              extPts,
              resolveCompareUnitLiveValue(unit, "extract_air_flow", states, "airflow", displayUnit),
              nowMs,
              input.seriesRange,
              statsGapMs,
            );
          }
        }
        ownSet(out, roomKey, combineUnitAirflowSeries(supPts, extPts, stepMode));
      } else {
        const pts = [...(ownGet(input.seriesMap, roomKey) ?? [])];
        const desc = input.activeSeries.find((s) => s.key === roomKey);
        if (nowMs !== null && desc) {
          _appendLiveTail(
            pts,
            resolveSeriesLiveValue(desc, states, meta, renderMetric, displayUnit),
            nowMs,
            input.seriesRange,
            statsGapMs,
          );
        }
        ownSet(out, roomKey, pts);
      }
    }
    return out;
  }

  for (const s of input.activeSeries) {
    const pts = [...(ownGet(input.seriesMap, s.key) ?? [])];
    if (nowMs !== null) {
      _appendLiveTail(
        pts,
        resolveSeriesLiveValue(s, states, meta, renderMetric, displayUnit),
        nowMs,
        input.seriesRange,
        statsGapMs,
      );
    }
    ownSet(out, s.key, pts);
  }
  return out;
}

const _EMPTY_STATUS_BANDS: readonly StatusBandInterval[] = [];

/** Memoized SVG geometry & domain builder for the active plot view. */
export function computePlotGeometry(input: PlotGeometryInput): PlotGeometry {
  const renderAirflowMode: HouseAirflowMode = input.renderHouseAirflowMode ?? "total";
  const statusBands = input.statusBands ?? _EMPTY_STATUS_BANDS;
  const plotWidth =
    typeof input.plotWidth === "number" && Number.isFinite(input.plotWidth) && input.plotWidth > 0
      ? Math.round(input.plotWidth)
      : PLOT_W;
  const plotHeight =
    typeof input.plotHeight === "number" &&
    Number.isFinite(input.plotHeight) &&
    input.plotHeight > 2 * PLOT_PAD_Y
      ? Math.round(input.plotHeight)
      : PLOT_H;
  const timeZone = resolveValidTimeZone(input.timeZone);
  const roomSeries = input.activeSeries.filter((s) => s.key.startsWith("room_"));
  const isMultiRoomBandActive = Boolean(
    input.multiRoomBandMode &&
      roomSeries.length > MULTI_ROOM_BAND_THRESHOLD &&
      isMultiRoomComparison(input.renderMetric, input.meta, renderAirflowMode),
  );
  const focusedRoomKeys = isMultiRoomBandActive ? (input.focusedRoomKeys ?? []) : [];

  const cacheKey = JSON.stringify([
    input.renderMetric,
    input.renderHumidityMode,
    renderAirflowMode,
    input.seriesMetric,
    input.seriesHumidityMode,
    input.seriesRange,
    input.seriesTargetKey,
    input.seriesWindowStartMs,
    input.seriesWindowEndMs,
    input.windowEndMs,
    input.liveTick,
    input.activeSeries.map((s) => s.key),
    input.hiddenSeries,
    isMultiRoomBandActive,
    focusedRoomKeys,
    plotWidth,
    plotHeight,
    timeZone ?? "",
    statusBands.length,
    input.meta.operation_mode ?? "",
    input.meta.din_moisture_protection_m3h ?? "",
    input.meta.din_nominal_m3h ?? "",
    input.lang,
    input.displayUnit,
  ]);

  const cached = input.prevCache;
  if (
    cached &&
    cached.cacheKey === cacheKey &&
    cached.meta === input.meta &&
    cached.seriesMap === input.seriesMap &&
    cached.statusBands === statusBands
  ) {
    return cached;
  }

  const { meta, renderMetric, renderHumidityMode, seriesRange, lang, displayUnit } = input;
  const effectiveMap = _buildEffectiveSeriesMap(input);

  let visibleSeries: readonly ChartSeriesDescriptor[];
  if (isMultiRoomBandActive) {
    const allRoomPts: ChartPoint[][] = [];
    for (const desc of roomSeries) {
      const pts = ownGet(effectiveMap, desc.key);
      if (pts && pts.length > 0) allRoomPts.push(pts);
    }
    ownSet(effectiveMap, ROOM_BAND_MEAN_KEY, aggregateTimeSeries(allRoomPts, true));
    const focusedSet = new Set(focusedRoomKeys);
    const meanDescriptor: ChartSeriesDescriptor = {
      key: ROOM_BAND_MEAN_KEY,
      labelKey: "focus_mean_label",
      color: METRIC_COLORS[renderMetric],
      dash: "5 3",
      strokeWidth: 2.2,
    };
    const nonRoomVisible = input.activeSeries.filter(
      (s) => !s.key.startsWith("room_") && !input.hiddenSeries.includes(s.key),
    );
    visibleSeries = [
      meanDescriptor,
      ...roomSeries.filter((s) => focusedSet.has(s.key)),
      ...nonRoomVisible,
    ];
  } else {
    visibleSeries = visibleSeriesFor(input.activeSeries, input.hiddenSeries);
  }

  const visibleMap: Record<string, ChartPoint[]> = {};
  for (const s of visibleSeries) {
    ownSet(visibleMap, s.key, ownGet(effectiveMap, s.key) ?? []);
  }
  const hasPoints = input.activeSeries.some((s) => (ownGet(effectiveMap, s.key)?.length ?? 0) > 0);
  const { startMs, endMs } = _resolveWindowBounds(input, effectiveMap, hasPoints);

  const stepMode = seriesStepMode(renderMetric, seriesRange);
  const threshold = thresholdForMetric(renderMetric, meta, renderHumidityMode);
  const thresholdActive = isThresholdControlActive(renderMetric, meta);
  const allDinRefLines = dinReferenceLinesForMeta(
    renderMetric,
    meta,
    renderAirflowMode,
    displayUnit,
  );
  const visibleDinSpecs = allDinRefLines.filter(
    (spec) => !input.hiddenSeries.includes(`din_${spec.key}`),
  );
  const domainRefValue =
    threshold !== null
      ? threshold
      : visibleDinSpecs.length > 0
        ? Math.max(...visibleDinSpecs.map((spec) => spec.value))
        : null;
  const houseAvgKey = isHouseExhaustOnlyTempView(meta) ? HOUSE_EXHAUST_AVG_KEY : HOUSE_TEMP_AVG_KEY;
  const houseAvgPts = isHouseTemperatureView(renderMetric, meta)
    ? ownGet(visibleMap, houseAvgKey)
    : undefined;
  const multiRoomBandPts = isMultiRoomBandActive
    ? ownGet(visibleMap, ROOM_BAND_MEAN_KEY)
    : undefined;
  const showMultiRoomBand = Boolean(multiRoomBandPts?.some(_hasFiniteEnvelope));
  const showHouseRoomBand = Boolean(!showMultiRoomBand && houseAvgPts?.some(_hasFiniteEnvelope));
  const primaryPts =
    visibleSeries.length === 1 ? ownGet(visibleMap, visibleSeries[0].key) : undefined;
  const showMinMaxEnv =
    !showMultiRoomBand &&
    !showHouseRoomBand &&
    isStatisticsRange(seriesRange) &&
    Boolean(primaryPts?.some(_hasFiniteEnvelope));
  const includeBandInDomain = showMultiRoomBand || showHouseRoomBand || showMinMaxEnv;

  const yDomain = computeMultiSeriesYDomain(
    renderMetric,
    visibleMap,
    domainRefValue,
    includeBandInDomain,
    displayUnit,
    renderHumidityMode,
  );
  const yDecimals = resolveYTickDecimals(yDomain.ticks);
  const widestTick = yDomain.ticks.reduce((best, tick) => {
    const txt = formatDecimal(tick, yDecimals, lang);
    return txt.length > best.length ? txt : best;
  }, "");
  const anchorPoints = mergeAnchorTimeline(
    visibleMap,
    visibleSeries.map((s) => s.key),
  );
  const thresholdY =
    threshold !== null && threshold >= yDomain.min && threshold <= yDomain.max
      ? yForValue(threshold, yDomain, plotHeight)
      : null;
  const dinRefLines: DinRefLineRenderItem[] = visibleDinSpecs
    .filter((spec) => spec.value >= yDomain.min && spec.value <= yDomain.max)
    .map((spec) => ({
      key: spec.key,
      value: spec.value,
      y: yForValue(spec.value, yDomain, plotHeight),
    }));

  const supplyPts = visibleMap.supply_air_temperature;
  const outdoorPts = visibleMap.outdoor_air_temperature;
  const showTempDelta =
    renderMetric === "temp" &&
    supplyPts !== undefined &&
    outdoorPts !== undefined &&
    supplyPts.length >= 2 &&
    outdoorPts.length > 0;
  const tempDelta: TempDeltaPolygons = showTempDelta
    ? buildTempDeltaPolygons(supplyPts, outdoorPts, startMs, endMs, yDomain, plotWidth, plotHeight)
    : { gainPath: "", coolingPath: "", avgDelta: null, mode: "none" };

  const minMaxPath =
    showMultiRoomBand && multiRoomBandPts
      ? buildMinMaxBandPath(multiRoomBandPts, startMs, endMs, yDomain, plotWidth, plotHeight)
      : showHouseRoomBand && houseAvgPts
        ? buildMinMaxBandPath(houseAvgPts, startMs, endMs, yDomain, plotWidth, plotHeight)
        : showMinMaxEnv && primaryPts
          ? buildMinMaxBandPath(primaryPts, startMs, endMs, yDomain, plotWidth, plotHeight)
          : "";

  const seriesItems: SeriesRenderItem[] = [];
  for (const s of visibleSeries) {
    const pts = ownGet(visibleMap, s.key) ?? [];
    if (pts.length === 0) continue;
    const itemStepMode = s.key === ROOM_BAND_MEAN_KEY ? "linear" : stepMode;
    const linePath = buildLinePath(
      pts,
      startMs,
      endMs,
      yDomain,
      itemStepMode,
      plotWidth,
      plotHeight,
    );
    const areaPath = s.areaFill
      ? buildAreaPath(pts, startMs, endMs, yDomain, itemStepMode, plotWidth, plotHeight)
      : "";
    const last = pts[pts.length - 1];
    const lastPoint =
      !last.gapAfter && Number.isFinite(last.t) && Number.isFinite(last.v)
        ? {
            xPct: _clampPct((xForTime(last.t, startMs, endMs, plotWidth) / plotWidth) * 100),
            yPct: _clampPct((yForValue(last.v, yDomain, plotHeight) / plotHeight) * 100),
          }
        : null;
    seriesItems.push({ descriptor: s, linePath, areaPath, lastPoint });
  }

  return {
    cacheKey,
    meta,
    seriesMap: input.seriesMap,
    effectiveMap,
    visibleSeries,
    hasPoints,
    startMs,
    endMs,
    plotWidth,
    plotHeight,
    timeZone,
    stepMode,
    threshold,
    thresholdY,
    thresholdActive,
    allDinRefLines,
    dinRefLines,
    statusBands,
    showMinMaxEnv,
    showHouseRoomBand,
    isMultiRoomBandActive,
    bandRoomCount: roomSeries.length,
    yDomain,
    yDecimals,
    widestTick,
    anchorPoints,
    tempDelta,
    minMaxPath,
    seriesItems,
    xTicks: computeXAxisTicks(startMs, endMs, seriesRange, lang, timeZone),
    midnightMarkers: computeMidnightMarkers(startMs, endMs, seriesRange, lang, timeZone),
    bounds: hasPoints ? computeMultiSeriesBounds(visibleMap, includeBandInDomain) : null,
  };
}

function _computeSeriesSpreadLine(
  series: readonly ChartSeriesDescriptor[],
  sample: (key: string) => number | null,
  renderMetric: MeltemChartMetric,
  renderHumidityMode: HumidityChartMode,
  displayUnit: string,
  text: ChartTextHelper,
): string {
  if (series.length < 2) return "";
  let count = 0;
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const s of series) {
    const v = sample(s.key);
    if (v !== null) {
      count += 1;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  const spread = count >= 2 ? _asFinite(hi - lo) : null;
  if (spread === null) return "";
  return text.t("tooltip_spread", {
    delta: formatChartValue(renderMetric, spread, text.lang, displayUnit, renderHumidityMode),
  });
}

function _statusBandLabel(kind: StatusBandKind, text: ChartTextHelper): string {
  switch (kind) {
    case "intensive":
      return text.t("status_band_intensive");
    case "frost":
      return text.t("status_band_frost");
    case "cross_vent":
      return text.t("status_band_cross_vent");
  }
}

function _statusBandColor(kind: StatusBandKind): string {
  switch (kind) {
    case "intensive":
      return "var(--mv-intensive-accent, #e64a19)";
    case "frost":
      return "var(--mv-supply-accent, #0288d1)";
    case "cross_vent":
      return "var(--mv-outdoor-accent, #26a69a)";
  }
}

function _computeCrosshairExtraLine(opts: {
  readonly meta: ClimateHistoryMetaPayload;
  readonly renderMetric: MeltemChartMetric;
  readonly renderHumidityMode: HumidityChartMode;
  readonly renderHouseAirflowMode: HouseAirflowMode;
  readonly seriesRange: MeltemChartRange;
  readonly visibleSeries: readonly ChartSeriesDescriptor[];
  readonly effectiveMap: Readonly<Record<string, readonly ChartPoint[]>>;
  readonly statusBands: readonly StatusBandInterval[];
  readonly sampledByKey: ReadonlyMap<string, number | null>;
  readonly hoverTimeMs: number;
  readonly hoverIdx: number;
  readonly displayUnit: string;
  readonly text: ChartTextHelper;
}): string {
  const {
    meta,
    renderMetric,
    renderHumidityMode,
    renderHouseAirflowMode,
    seriesRange,
    visibleSeries,
    effectiveMap,
    statusBands,
    sampledByKey,
    hoverTimeMs,
    hoverIdx,
    displayUnit,
    text,
  } = opts;
  const lang = text.lang;
  const multiRoom = isMultiRoomComparison(renderMetric, meta, renderHouseAirflowMode);
  const sample = (key: string): number | null => sampledByKey.get(key) ?? null;
  const activeStatuses = activeStatusBandsAt(statusBands, hoverTimeMs);
  const statusSuffix =
    activeStatuses.length > 0
      ? text.t("status_band_tooltip", {
          states: activeStatuses.map((k) => _statusBandLabel(k, text)).join(", "),
        })
      : "";
  const withStatus = (line: string): string =>
    line && statusSuffix ? `${line} · ${statusSuffix}` : line || statusSuffix;

  if (isHouseTemperatureView(renderMetric, meta)) {
    const visibleKeys = new Set(visibleSeries.map((s) => s.key));
    const exhaustOnly = isHouseExhaustOnlyTempView(meta);
    const avgKey = exhaustOnly ? HOUSE_EXHAUST_AVG_KEY : HOUSE_TEMP_AVG_KEY;
    if (visibleKeys.has(avgKey)) {
      const units = exhaustOnly ? houseExhaustTempUnits(meta) : houseTempRoomUnits(meta);
      let count = 0;
      let minVal = Number.POSITIVE_INFINITY;
      let maxVal = Number.NEGATIVE_INFINITY;
      let minRoom = "";
      let maxRoom = "";
      for (const unit of units) {
        const val = _asFinite(
          interpolateSeriesAtTimestamp(
            ownGet(effectiveMap, `room_${unit.key}`) ?? [],
            hoverTimeMs,
            false,
            "linear",
          ),
        );
        if (val === null) continue;
        const label = unit.name.trim() || unit.key;
        count += 1;
        if (val < minVal) {
          minVal = val;
          minRoom = label;
        }
        if (val > maxVal) {
          maxVal = val;
          maxRoom = label;
        }
      }
      if (count >= 2 && maxVal - minVal >= 0.05) {
        const minFmt = formatChartValue("temp", minVal, lang, displayUnit);
        const maxFmt = formatChartValue("temp", maxVal, lang, displayUnit);
        if (minFmt !== maxFmt) {
          return text.t("tooltip_room_range_named", {
            min: minFmt,
            min_room: minRoom,
            max: maxFmt,
            max_room: maxRoom,
          });
        }
      }
    } else {
      const roomVisible = visibleSeries.filter((s) => s.key.startsWith("room_"));
      const spreadLine = _computeSeriesSpreadLine(
        roomVisible,
        sample,
        "temp",
        renderHumidityMode,
        displayUnit,
        text,
      );
      if (spreadLine) return spreadLine;
    }
    const sup = sample(HOUSE_SUPPLY_AVG_KEY);
    const out = sample(HOUSE_OUTDOOR_TEMP_KEY);
    const delta = sup !== null && out !== null ? _asFinite(sup - out) : null;
    if (delta !== null) {
      const label = delta < -0.2 ? text.common("temp_cooling") : text.common("temp_gain");
      return `${label}: ${formatSignedChartDelta("temp", delta, lang, displayUnit)}`;
    }
  } else if (multiRoom && visibleSeries.length >= 2) {
    return withStatus(
      _computeSeriesSpreadLine(
        visibleSeries,
        sample,
        renderMetric,
        renderHumidityMode,
        displayUnit,
        text,
      ),
    );
  }

  if (!multiRoom && renderMetric === "airflow") {
    const sup = sample("supply_air_flow");
    const ext = sample("extract_air_flow");
    const delta = sup !== null && ext !== null ? _asFinite(sup - ext) : null;
    if (delta !== null) {
      return withStatus(
        `${text.t("series_balance")}: ${formatSignedChartDelta("airflow", delta, lang, displayUnit)}`,
      );
    }
  } else if (!multiRoom && renderMetric === "temp") {
    const sup = sample("supply_air_temperature");
    const out = sample("outdoor_air_temperature");
    const delta = sup !== null && out !== null ? _asFinite(sup - out) : null;
    if (delta !== null) {
      const label = delta < -0.2 ? text.common("temp_cooling") : text.common("temp_gain");
      return `${label}: ${formatSignedChartDelta("temp", delta, lang, displayUnit)}`;
    }
  } else if (!multiRoom && renderMetric === "humidity" && renderHumidityMode === "abs") {
    const sup = sample("absolute_humidity_supply_air");
    const ext = sample("absolute_humidity_extract_air");
    const delta = sup !== null && ext !== null ? _asFinite(sup - ext) : null;
    if (delta !== null) {
      return text.t("tooltip_dehum_delta", {
        delta: formatSignedChartDelta("abs_humidity", delta, lang, displayUnit),
      });
    }
  }

  if (isStatisticsRange(seriesRange) && visibleSeries.length === 1) {
    const pt = ownGet(effectiveMap, visibleSeries[0].key)?.[hoverIdx];
    if (pt && pt.t === hoverTimeMs && _hasFiniteEnvelope(pt)) {
      return withStatus(
        text.t("tooltip_minmax", {
          min: formatChartValue(renderMetric, pt.min, lang, displayUnit, renderHumidityMode),
          max: formatChartValue(renderMetric, pt.max, lang, displayUnit, renderHumidityMode),
        }),
      );
    }
  }
  return statusSuffix;
}

function _buildCrosshairModel(opts: {
  readonly meta: ClimateHistoryMetaPayload;
  readonly renderMetric: MeltemChartMetric;
  readonly renderHumidityMode: HumidityChartMode;
  readonly renderHouseAirflowMode: HouseAirflowMode;
  readonly seriesRange: MeltemChartRange;
  readonly geom: PlotGeometry;
  readonly hoverTimeMs: number;
  readonly hoverIdx: number;
  readonly displayUnit: string;
  readonly text: ChartTextHelper;
}): CrosshairModel {
  const {
    meta,
    renderMetric,
    renderHumidityMode,
    renderHouseAirflowMode,
    seriesRange,
    geom,
    hoverTimeMs,
    hoverIdx,
    displayUnit,
    text,
  } = opts;
  const lang = text.lang;
  const sampledByKey = new Map<string, number | null>();
  const rawRows = geom.visibleSeries.map((descriptor) => {
    const sampleStep = descriptor.key === ROOM_BAND_MEAN_KEY ? "linear" : geom.stepMode;
    const val = _asFinite(
      interpolateSeriesAtTimestamp(
        ownGet(geom.effectiveMap, descriptor.key) ?? [],
        hoverTimeMs,
        false,
        sampleStep,
      ),
    );
    sampledByKey.set(descriptor.key, val);
    return { descriptor, val };
  });

  if (isMultiRoomComparison(renderMetric, meta, renderHouseAirflowMode)) {
    const isHouseTemp = isHouseTemperatureView(renderMetric, meta);
    const sortRows =
      !isHouseTemp ||
      geom.visibleSeries.some(
        (s) =>
          s.key.startsWith("room_") &&
          !geom.visibleSeries.some((v) => v.key === HOUSE_SUPPLY_AVG_KEY),
      );
    if (sortRows) {
      rawRows.sort((a, b) => {
        if (a.descriptor.key === ROOM_BAND_MEAN_KEY) return -1;
        if (b.descriptor.key === ROOM_BAND_MEAN_KEY) return 1;
        if (isHouseTemp) {
          const aRef = a.descriptor.key === HOUSE_OUTDOOR_TEMP_KEY;
          const bRef = b.descriptor.key === HOUSE_OUTDOOR_TEMP_KEY;
          if (aRef !== bRef) return aRef ? 1 : -1;
        }
        if (a.val === null && b.val === null) return 0;
        if (a.val === null) return 1;
        if (b.val === null) return -1;
        return b.val - a.val;
      });
    }
  }

  const cappedRows = rawRows.slice(0, MAX_TOOLTIP_ROWS);
  const hiddenRowCount = Math.max(0, rawRows.length - cappedRows.length);

  const avgLabel =
    seriesRange === "30d" || seriesRange === "365d"
      ? text.t("tooltip_avg_daily")
      : seriesRange === "7d"
        ? text.t("tooltip_avg_hourly")
        : "";

  return {
    timeText: formatTooltipTime(hoverTimeMs, seriesRange, lang, geom.endMs, geom.timeZone),
    avgLabel,
    rows: cappedRows.map(({ descriptor, val }) => ({
      color: descriptor.color,
      label: text.seriesLabel(descriptor),
      formattedValue: formatChartValue(renderMetric, val, lang, displayUnit, renderHumidityMode),
    })),
    hiddenRowCount,
    extraLine: _computeCrosshairExtraLine({
      meta,
      renderMetric,
      renderHumidityMode,
      renderHouseAirflowMode,
      seriesRange,
      visibleSeries: geom.visibleSeries,
      effectiveMap: geom.effectiveMap,
      statusBands: geom.statusBands,
      sampledByKey,
      hoverTimeMs,
      hoverIdx,
      displayUnit,
      text,
    }),
    sampledByKey,
  };
}

function _handleScrubDismissClick(ev: MouseEvent, onDismiss: () => void): void {
  const plotWrap =
    ev.detail === 0 && ev.currentTarget instanceof Element
      ? (ev.currentTarget.closest(".mc-plot-area")?.querySelector<HTMLElement>(".mc-plot-wrap") ??
        null)
      : null;
  onDismiss();
  plotWrap?.focus();
}

function _renderScrubDock(
  model: CrosshairModel,
  hoverPinnedByTouch: boolean,
  text: ChartTextHelper,
  onDismiss: () => void,
): TemplateResult {
  return html`
    <div class="mc-scrub-dock ${hoverPinnedByTouch ? "is-pinned" : ""}">
      <div class="mc-scrub-dock-head">
        <span class="mc-scrub-dock-time">
          <span>${model.timeText}</span>
          ${
            model.avgLabel
              ? html`<span class="mc-scrub-avg-tag"><span aria-hidden="true">· </span>${model.avgLabel}</span>`
              : nothing
          }
        </span>
        ${
          hoverPinnedByTouch
            ? html`
                <button
                  type="button"
                  class="mc-scrub-dismiss"
                  aria-label=${text.t("scrub_dismiss")}
                  @click=${(ev: MouseEvent) => _handleScrubDismissClick(ev, onDismiss)}
                >
                  <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                </button>
              `
            : nothing
        }
      </div>
      <div class="mc-scrub-dock-items">
        ${model.rows.map(
          (row) => html`
            <span class="mc-scrub-dock-item">
              <span class="mc-tt-dot" style="background:${row.color}" aria-hidden="true"></span>
              <span>${row.label}</span>
              <span class="mc-tt-val"><bdi dir="ltr">${row.formattedValue}</bdi></span>
            </span>
          `,
        )}
        ${
          model.hiddenRowCount > 0
            ? html`
                <span class="mc-scrub-more">
                  ${
                    model.hiddenRowCount === 1
                      ? text.t("tooltip_more_rooms_one")
                      : text.t("tooltip_more_rooms", { count: model.hiddenRowCount })
                  }
                </span>
              `
            : nothing
        }
        ${
          model.extraLine
            ? html`<span class="mc-scrub-avg-tag"><span aria-hidden="true">· </span>${model.extraLine}</span>`
            : nothing
        }
      </div>
    </div>
  `;
}

function _renderCrosshairTooltip(
  model: CrosshairModel,
  hoverXPct: number,
  text: ChartTextHelper,
): TemplateResult {
  const clampedX = _clampPct(hoverXPct);
  const placeLeft = clampedX > 55;
  const posStyle = placeLeft
    ? `right:clamp(4px, ${Math.max(4, 100 - clampedX + 2).toFixed(1)}%, max(4px, calc(100% - 244px)));left:auto`
    : `left:clamp(4px, ${Math.max(4, clampedX + 2).toFixed(1)}%, max(4px, calc(100% - 244px)));right:auto`;

  return html`
    <div class="mc-tooltip" data-hover-x=${clampedX.toFixed(2)} style=${posStyle}>
      <span class="mc-tt-time">
        <span>${model.timeText}</span>
        ${model.avgLabel ? html`<span class="mc-tt-avg">${model.avgLabel}</span>` : nothing}
      </span>
      ${model.rows.map(
        (row) => html`
          <span class="mc-tt-row">
            <span class="mc-tt-series">
              <span class="mc-tt-dot" style="background:${row.color}" aria-hidden="true"></span>
              <span class="mc-tt-name">${row.label}</span>
            </span>
            <span class="mc-tt-val"><bdi dir="ltr">${row.formattedValue}</bdi></span>
          </span>
        `,
      )}
      ${
        model.hiddenRowCount > 0
          ? html`
              <span class="mc-tt-more">
                ${
                  model.hiddenRowCount === 1
                    ? text.t("tooltip_more_rooms_one")
                    : text.t("tooltip_more_rooms", { count: model.hiddenRowCount })
                }
              </span>
            `
          : nothing
      }
      ${model.extraLine ? html`<span class="mc-tt-meta">${model.extraLine}</span>` : nothing}
    </div>
  `;
}

function _renderLegendSwatch(color: string, dash?: string): TemplateResult {
  return html`
    <svg
      class="mc-swatch-line ${dash ? "is-dashed" : ""}"
      viewBox="0 0 22 6"
      width="22"
      height="6"
      direction="ltr"
      aria-hidden="true"
      style="color:${color}"
    >
      <line
        x1="0"
        y1="3"
        x2="22"
        y2="3"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap=${dash ? "butt" : "round"}
        stroke-dasharray=${dash || nothing}
      />
    </svg>
  `;
}

function _legendDensityClass(meta: ClimateHistoryMetaPayload): string {
  const avail = availableMetricsForMeta(meta);
  if (avail.length <= 1) return "";
  const compareCount = meta.compare_units.length;
  if (
    meta.scope === "house" &&
    compareCount >= 5 &&
    avail.some((m) => isMultiRoomComparison(m, meta))
  ) {
    return "is-dense-legend";
  }
  for (const m of avail) {
    const baseCount = Math.max(
      seriesForMetric(m, meta, "rh").length,
      m === "humidity" ? seriesForMetric(m, meta, "abs").length : 0,
    );
    const extraTempSwatch =
      m === "temp" &&
      (!isMultiRoomComparison(m, meta) ||
        (isHouseTemperatureView(m, meta) && houseTempRoomUnits(meta).length >= 2))
        ? 1
        : 0;
    const roomsModeCount =
      m === "temp" && isHouseTemperatureView(m, meta)
        ? seriesForMetric(m, meta, "rh", "rooms").length
        : m === "airflow" && meta.scope === "house"
          ? seriesForMetric(m, meta, "rh", "summary", "rooms").length
          : 0;
    if (Math.max(baseCount + extraTempSwatch, roomsModeCount) >= 4) return "is-multi-series";
  }
  return "";
}

function _renderLegend(opts: {
  readonly meta: ClimateHistoryMetaPayload;
  readonly states: HassEntities | undefined;
  readonly renderMetric: MeltemChartMetric;
  readonly renderHumidityMode: HumidityChartMode;
  readonly seriesRange: MeltemChartRange;
  readonly activeSeries: readonly ChartSeriesDescriptor[];
  readonly hiddenSeries: readonly string[];
  readonly focusedRoomKeys: readonly string[];
  readonly isMultiRoomBandActive: boolean;
  readonly bandRoomCount: number;
  readonly displayUnit: string;
  readonly threshold: number | null;
  readonly thresholdActive: boolean | null;
  readonly allDinRefLines: readonly DinReferenceLineSpec[];
  readonly statusBands: readonly StatusBandInterval[];
  readonly tempDelta: TempDeltaPolygons;
  readonly hasMinMax: boolean;
  readonly hasHouseRoomBand: boolean;
  readonly text: ChartTextHelper;
  readonly onToggleSeries: (key: string) => void;
  readonly onToggleFocusRoom?: (key: string) => void;
}): TemplateResult | typeof nothing {
  const {
    meta,
    states,
    renderMetric,
    renderHumidityMode,
    seriesRange,
    activeSeries,
    hiddenSeries,
    focusedRoomKeys,
    isMultiRoomBandActive,
    bandRoomCount,
    displayUnit,
    threshold,
    thresholdActive,
    allDinRefLines,
    statusBands,
    tempDelta,
    hasMinMax,
    hasHouseRoomBand,
    text,
    onToggleSeries,
    onToggleFocusRoom,
  } = opts;
  const lang = text.lang;
  const interactive = activeSeries.length > 1;
  const hasTempGain = Boolean(tempDelta.gainPath);
  const hasTempCooling = Boolean(tempDelta.coolingPath);
  const presentStatusKinds = (["intensive", "frost", "cross_vent"] as const).filter((kind) =>
    statusBands.some((b) => b.kind === kind),
  );
  const safeThreshold =
    threshold !== null &&
    Number.isFinite(threshold) &&
    (renderMetric === "co2" || renderMetric === "humidity")
      ? threshold
      : null;

  // Omit redundant single-series legend row when no threshold, DIN ref, status band, or shaded band is drawn.
  if (
    !interactive &&
    !isMultiRoomBandActive &&
    !hasHouseRoomBand &&
    !hasTempGain &&
    !hasTempCooling &&
    !hasMinMax &&
    safeThreshold === null &&
    allDinRefLines.length === 0 &&
    presentStatusKinds.length === 0
  ) {
    return nothing;
  }

  const visibleKeys = new Set(visibleSeriesFor(activeSeries, hiddenSeries).map((s) => s.key));
  const focusedSet = new Set(focusedRoomKeys);
  const visibleCount = visibleKeys.size;
  const densityCls = _legendDensityClass(meta);
  const liveSpread = hasHouseRoomBand ? liveHouseRoomTempSpread(meta, states, displayUnit) : null;
  const liveRangeStr =
    liveSpread && liveSpread.count >= 2
      ? formatCompactTempRange(liveSpread.min, liveSpread.max, lang, displayUnit, false)
      : "";
  const thresholdNum = safeThreshold !== null ? formatDecimal(safeThreshold, 0, lang) : "";
  const metricLabel = text.metricAriaLabel(renderMetric, meta);
  const legendAriaLabel = interactive
    ? text.t("series_toggle_aria", { series: metricLabel })
    : metricLabel;

  return html`
    <div class="mc-legend ${densityCls}" role="group" aria-label=${legendAriaLabel}>
      ${
        isMultiRoomBandActive
          ? html`
              <span class="mc-leg-item">
                <span class="mc-swatch-minmax" aria-hidden="true"></span>
                <span>${text.t("focus_band_label", { count: bandRoomCount })}</span>
              </span>
              <span class="mc-leg-item">
                ${_renderLegendSwatch(METRIC_COLORS[renderMetric], "5 3")}
                <span>${text.t("focus_mean_label")}</span>
              </span>
            `
          : nothing
      }
      ${activeSeries.map((s) => {
        const isRoomInBandMode = isMultiRoomBandActive && s.key.startsWith("room_");
        const isHidden = isRoomInBandMode ? !focusedSet.has(s.key) : !visibleKeys.has(s.key);
        const liveVal = _asFinite(
          resolveSeriesLiveValue(s, states, meta, renderMetric, displayUnit).value,
        );
        const liveStr =
          liveVal !== null
            ? formatChartValue(renderMetric, liveVal, lang, displayUnit, renderHumidityMode)
            : "";
        const label = text.seriesLabel(s);
        const isAvgRangeOwner =
          hasHouseRoomBand && (s.key === HOUSE_TEMP_AVG_KEY || s.key === HOUSE_EXHAUST_AVG_KEY);
        const rangeItem = isAvgRangeOwner
          ? html`
              <span class="mc-leg-item">
                <span class="mc-swatch-minmax" aria-hidden="true"></span>
                <span>
                  ${text.t(
                    s.key === HOUSE_EXHAUST_AVG_KEY
                      ? "series_house_exhaust_range"
                      : "series_house_room_range",
                  )}
                </span>
                ${
                  liveRangeStr
                    ? html`<span class="mc-leg-val"><bdi dir="ltr">${liveRangeStr}</bdi></span>`
                    : nothing
                }
              </span>
            `
          : nothing;

        if (interactive) {
          const isLastVisible = !isRoomInBandMode && !isHidden && visibleCount <= 1;
          return html`
            <button
              type="button"
              class="mc-leg-btn ${isHidden ? "is-hidden" : ""}"
              style="--mc-leg-color:${s.color}"
              aria-pressed=${isHidden ? "false" : "true"}
              ?disabled=${isLastVisible}
              @click=${() =>
                isRoomInBandMode && onToggleFocusRoom
                  ? onToggleFocusRoom(s.key)
                  : onToggleSeries(s.key)}
            >
              ${_renderLegendSwatch(s.color, s.dash)}
              <span>${label}</span>
              ${liveStr ? html`<span class="mc-leg-val"><bdi dir="ltr">${liveStr}</bdi></span>` : nothing}
            </button>
            ${rangeItem}
          `;
        }
        return html`
          <span class="mc-leg-item">
            ${_renderLegendSwatch(s.color, s.dash)}
            <span>${label}</span>
            ${liveStr ? html`<span class="mc-leg-val"><bdi dir="ltr">${liveStr}</bdi></span>` : nothing}
          </span>
          ${rangeItem}
        `;
      })}
      ${
        hasTempGain
          ? html`
              <span class="mc-leg-item">
                <span class="mc-swatch-area" aria-hidden="true"></span>
                <span>${text.common("temp_gain")}</span>
                <mv-tooltip
                  text=${text.t("temp_gain_tooltip")}
                  label=${text.t("temp_gain_tooltip_aria")}
                ></mv-tooltip>
              </span>
            `
          : nothing
      }
      ${
        hasTempCooling
          ? html`
              <span class="mc-leg-item">
                <span class="mc-swatch-area is-cooling" aria-hidden="true"></span>
                <span>${text.common("temp_cooling")}</span>
                <mv-tooltip
                  text=${text.t("temp_cooling_tooltip")}
                  label=${text.t("temp_cooling_tooltip_aria")}
                ></mv-tooltip>
              </span>
            `
          : nothing
      }
      ${
        hasMinMax && !hasHouseRoomBand && !isMultiRoomBandActive
          ? html`
              <span class="mc-leg-item">
                <span class="mc-swatch-minmax" aria-hidden="true"></span>
                <span>
                  ${text.t(
                    seriesRange === "30d" || seriesRange === "365d"
                      ? "series_minmax_daily"
                      : "series_minmax",
                  )}
                </span>
              </span>
            `
          : nothing
      }
      ${allDinRefLines.map((line) => {
        const refKey = `din_${line.key}`;
        const isHidden = hiddenSeries.includes(refKey);
        const valText = formatChartValue("airflow", line.value, lang, displayUnit);
        const swatchColor =
          line.key === "fl"
            ? "var(--mv-warn-accent, #f59e0b)"
            : "var(--mv-recovery-accent, #10b981)";
        return html`
          <button
            type="button"
            class="mc-leg-btn ${isHidden ? "is-hidden" : ""}"
            style="--mc-leg-color:${swatchColor}"
            aria-pressed=${isHidden ? "false" : "true"}
            title=${text.t(line.key === "fl" ? "din_ref_fl_aria" : "din_ref_nl_aria", {
              value: valText,
            })}
            @click=${() => onToggleSeries(refKey)}
          >
            ${_renderLegendSwatch(swatchColor, "4 4")}
            <span>${text.t(line.key === "fl" ? "din_ref_fl" : "din_ref_nl", { value: valText })}</span>
          </button>
        `;
      })}
      ${presentStatusKinds.map(
        (kind) => html`
          <span class="mc-leg-item">
            <span
              class="mc-swatch-status is-${kind === "cross_vent" ? "cross-vent" : kind}"
              aria-hidden="true"
            ></span>
            <span>${_statusBandLabel(kind, text)}</span>
          </span>
        `,
      )}
      ${
        safeThreshold !== null
          ? html`
              <span class="mc-leg-item">
                ${_renderLegendSwatch("var(--mc-color-threshold)", "5 4")}
                <span>
                  ${text.t(renderMetric === "co2" ? "threshold_co2" : "threshold_humidity", {
                    value: thresholdNum,
                  })}
                </span>
                <mv-tooltip
                  text=${text.t(
                    renderMetric === "co2"
                      ? thresholdActive === false
                        ? "threshold_tooltip_co2_inactive"
                        : "threshold_tooltip_co2"
                      : thresholdActive === false
                        ? "threshold_tooltip_humidity_inactive"
                        : "threshold_tooltip_humidity",
                    { value: thresholdNum },
                  )}
                  label=${text.t(
                    renderMetric === "co2"
                      ? "threshold_tooltip_co2_aria"
                      : "threshold_tooltip_humidity_aria",
                  )}
                ></mv-tooltip>
              </span>
            `
          : nothing
      }
    </div>
  `;
}

function _renderPlotSvg(opts: {
  readonly uid: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly plotWidth: number;
  readonly plotHeight: number;
  readonly yDomain: YDomain;
  readonly finiteYTicks: readonly number[];
  readonly finiteXTicks: readonly XAxisTick[];
  readonly finiteMidnights: readonly DayBoundaryMarker[];
  readonly tempDelta: TempDeltaPolygons;
  readonly minMaxPath: string;
  readonly minMaxColor: string;
  readonly thresholdY: number | null;
  readonly thresholdActive: boolean | null;
  readonly dinRefLines: readonly DinRefLineRenderItem[];
  readonly statusBands: readonly StatusBandInterval[];
  readonly seriesItems: readonly SeriesRenderItem[];
  readonly hoverX: number | null;
}): TemplateResult {
  const {
    uid,
    startMs,
    endMs,
    plotWidth,
    plotHeight,
    yDomain,
    finiteYTicks,
    finiteXTicks,
    finiteMidnights,
    tempDelta,
    minMaxPath,
    minMaxColor,
    thresholdY,
    thresholdActive,
    dinRefLines,
    statusBands,
    seriesItems,
    hoverX,
  } = opts;
  const gradGainId = `mc-grad-gain-${uid}`;
  const gradCoolId = `mc-grad-cool-${uid}`;
  const areaGradIds = seriesItems.map((item, idx) =>
    item.areaPath ? `mc-grad-area-${uid}-${idx}-${_sanitizeSvgIdPart(item.descriptor.key)}` : "",
  );
  const hasDefs =
    Boolean(tempDelta.gainPath) ||
    Boolean(tempDelta.coolingPath) ||
    areaGradIds.some((id) => id.length > 0);
  const hoverXStr = hoverX !== null ? hoverX.toFixed(2) : null;
  const presentBandKinds = (["intensive", "frost", "cross_vent"] as const).filter((kind) =>
    statusBands.some((b) => b.kind === kind),
  );
  const bandLaneByKind = new Map<StatusBandKind, number>(
    presentBandKinds.map((kind, idx) => [kind, idx]),
  );
  const bandHeight = 3.5;
  const bandGap = 1.5;

  return html`
    <svg
      class="mc-plot-svg"
      viewBox="0 0 ${plotWidth} ${plotHeight}"
      direction="ltr"
      aria-hidden="true"
    >
      ${
        hasDefs
          ? svg`
              <defs>
                ${
                  tempDelta.gainPath
                    ? svg`
                        <linearGradient id=${gradGainId} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color="var(--mv-recovery-color, #10b981)" stop-opacity="0.22" />
                          <stop offset="100%" stop-color="var(--mv-recovery-color, #10b981)" stop-opacity="0.05" />
                        </linearGradient>
                      `
                    : nothing
                }
                ${
                  tempDelta.coolingPath
                    ? svg`
                        <linearGradient id=${gradCoolId} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color="var(--mv-supply-color, #0288d1)" stop-opacity="0.22" />
                          <stop offset="100%" stop-color="var(--mv-supply-color, #0288d1)" stop-opacity="0.05" />
                        </linearGradient>
                      `
                    : nothing
                }
                ${seriesItems.map(({ descriptor: s }, idx) => {
                  const gradId = areaGradIds[idx];
                  if (!gradId) return nothing;
                  return svg`
                    <linearGradient id=${gradId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stop-color=${s.color} stop-opacity="0.18" />
                      <stop offset="100%" stop-color=${s.color} stop-opacity="0.02" />
                    </linearGradient>
                  `;
                })}
              </defs>
            `
          : nothing
      }

      ${finiteYTicks.map((tick) => {
        const y = yForValue(tick, yDomain, plotHeight).toFixed(2);
        return svg`
          <line
            x1="0"
            x2=${plotWidth}
            y1=${y}
            y2=${y}
            stroke="var(--divider-color, rgba(127, 127, 127, 0.2))"
            stroke-width="1"
            vector-effect="non-scaling-stroke"
          />
        `;
      })}

      ${finiteXTicks.map((tick) => {
        const frac = _clampFrac(tick.frac);
        if (frac <= 0.02 || frac >= 0.98) return nothing;
        const x = (frac * plotWidth).toFixed(2);
        return svg`
          <line
            x1=${x}
            x2=${x}
            y1="0"
            y2=${plotHeight}
            stroke="var(--divider-color, rgba(127, 127, 127, 0.14))"
            stroke-width="1"
            stroke-dasharray="2 4"
            vector-effect="non-scaling-stroke"
          />
        `;
      })}

      ${finiteMidnights.map((m) => {
        const x = (_clampFrac(m.frac) * plotWidth).toFixed(2);
        return svg`
          <line
            x1=${x}
            x2=${x}
            y1="0"
            y2=${plotHeight}
            stroke="var(--secondary-text-color, #727272)"
            stroke-opacity="0.38"
            stroke-width="1"
            stroke-dasharray="3 3"
            vector-effect="non-scaling-stroke"
          />
        `;
      })}

      ${
        tempDelta.gainPath
          ? svg`<path d=${tempDelta.gainPath} fill=${`url(#${gradGainId})`} stroke="none" />`
          : nothing
      }
      ${
        tempDelta.coolingPath
          ? svg`<path d=${tempDelta.coolingPath} fill=${`url(#${gradCoolId})`} stroke="none" />`
          : nothing
      }
      ${
        minMaxPath
          ? svg`<path d=${minMaxPath} fill=${minMaxColor} fill-opacity="0.18" stroke="none" />`
          : nothing
      }

      ${
        thresholdY !== null
          ? svg`
              <line
                x1="0"
                x2=${plotWidth}
                y1=${thresholdY.toFixed(2)}
                y2=${thresholdY.toFixed(2)}
                stroke="var(--mc-color-threshold)"
                stroke-opacity=${thresholdActive === false ? "0.55" : "1"}
                stroke-width="1.5"
                stroke-dasharray="5 4"
                vector-effect="non-scaling-stroke"
              />
            `
          : nothing
      }

      ${dinRefLines.map(
        (line) => svg`
          <line
            x1="0"
            x2=${plotWidth}
            y1=${line.y.toFixed(2)}
            y2=${line.y.toFixed(2)}
            stroke=${line.key === "fl" ? "var(--mv-warn-accent, #f59e0b)" : "var(--mv-recovery-accent, #10b981)"}
            stroke-opacity="0.72"
            stroke-width="1.25"
            stroke-dasharray="4 4"
            vector-effect="non-scaling-stroke"
          />
        `,
      )}

      ${statusBands.map((band) => {
        const rawX0 = xForTime(band.startMs, startMs, endMs, plotWidth);
        const rawX1 = xForTime(band.endMs, startMs, endMs, plotWidth);
        const width = Math.min(plotWidth, Math.max(2, rawX1 - rawX0));
        const x0 = Math.max(0, Math.min(rawX0, plotWidth - width));
        const lane = bandLaneByKind.get(band.kind) ?? 0;
        const y = plotHeight - 4.5 - lane * (bandHeight + bandGap);
        return svg`
          <rect
            class="mc-status-band is-${band.kind === "cross_vent" ? "cross-vent" : band.kind}"
            x=${x0.toFixed(2)}
            y=${y.toFixed(2)}
            width=${width.toFixed(2)}
            height=${bandHeight.toFixed(1)}
            rx="1.5"
            fill=${_statusBandColor(band.kind)}
            fill-opacity="0.95"
          />
        `;
      })}

      ${seriesItems.map(({ descriptor: s, linePath, areaPath }, idx) => {
        const gradId = areaGradIds[idx];
        return svg`
          ${areaPath ? svg`<path d=${areaPath} fill=${`url(#${gradId})`} stroke="none" />` : nothing}
          ${
            linePath
              ? svg`
                  <path
                    d=${linePath}
                    fill="none"
                    stroke=${s.color}
                    stroke-width=${s.strokeWidth ?? 2}
                    stroke-dasharray=${s.dash || nothing}
                    stroke-linejoin="round"
                    stroke-linecap="round"
                    vector-effect="non-scaling-stroke"
                  />
                `
              : nothing
          }
        `;
      })}

      ${
        hoverXStr !== null
          ? svg`
              <line
                x1=${hoverXStr}
                x2=${hoverXStr}
                y1="0"
                y2=${plotHeight}
                stroke="var(--secondary-text-color, #727272)"
                stroke-width="1"
                stroke-dasharray="3 3"
                vector-effect="non-scaling-stroke"
              />
            `
          : nothing
      }
    </svg>
  `;
}

function _computeDinBadgeTopPcts(
  dinRefLines: readonly DinRefLineRenderItem[],
  plotHeight: number,
): ReadonlyArray<{ readonly line: DinRefLineRenderItem; readonly topPct: number }> {
  const MIN_TOP_PCT = 8;
  const MAX_TOP_PCT = 84;
  const MIN_GAP_PCT = 14;
  const items = dinRefLines
    .map((line) => ({
      line,
      topPct: Math.max(MIN_TOP_PCT, Math.min(MAX_TOP_PCT, (line.y / plotHeight) * 100)),
    }))
    .sort((a, b) => a.topPct - b.topPct || (a.line.key === "nl" ? -1 : 1));
  if (items.length === 2) {
    const gap = items[1].topPct - items[0].topPct;
    if (gap < MIN_GAP_PCT) {
      const mid = (items[0].topPct + items[1].topPct) / 2;
      let upper = mid - MIN_GAP_PCT / 2;
      let lower = mid + MIN_GAP_PCT / 2;
      if (upper < MIN_TOP_PCT) {
        upper = MIN_TOP_PCT;
        lower = Math.min(MAX_TOP_PCT, upper + MIN_GAP_PCT);
      } else if (lower > MAX_TOP_PCT) {
        lower = MAX_TOP_PCT;
        upper = Math.max(MIN_TOP_PCT, lower - MIN_GAP_PCT);
      }
      items[0] = { line: items[0].line, topPct: upper };
      items[1] = { line: items[1].line, topPct: lower };
    }
  }
  return items;
}

function _renderPlotOverlays(opts: {
  readonly plotHeight: number;
  readonly thresholdY: number | null;
  readonly thresholdActive: boolean | null;
  readonly thresholdBadgeText: string;
  readonly dinRefLines: readonly DinRefLineRenderItem[];
  readonly displayUnit: string;
  readonly text: ChartTextHelper;
  readonly seriesItems: readonly SeriesRenderItem[];
  readonly visibleSeries: readonly ChartSeriesDescriptor[];
  readonly yDomain: YDomain;
  readonly crosshair: CrosshairModel | null;
  readonly hoverXPct: number | null;
  readonly isNarrowPlot: boolean;
}): TemplateResult {
  const {
    plotHeight,
    thresholdY,
    thresholdActive,
    thresholdBadgeText,
    dinRefLines,
    displayUnit,
    text,
    seriesItems,
    visibleSeries,
    yDomain,
    crosshair,
    hoverXPct,
    isNarrowPlot,
  } = opts;
  const isHovering = crosshair !== null && hoverXPct !== null;
  const positionedDinBadges = !isHovering ? _computeDinBadgeTopPcts(dinRefLines, plotHeight) : [];

  return html`
    ${
      !isHovering
        ? seriesItems.map(({ descriptor: s, lastPoint }) => {
            if (
              !lastPoint ||
              !Number.isFinite(lastPoint.xPct) ||
              !Number.isFinite(lastPoint.yPct)
            ) {
              return nothing;
            }
            return html`
              <span
                class="mc-live-dot"
                style="left:${_clampPct(lastPoint.xPct).toFixed(2)}%;top:${_clampPct(lastPoint.yPct).toFixed(2)}%;background:${s.color}"
                aria-hidden="true"
              ></span>
            `;
          })
        : nothing
    }

    ${
      !isHovering && thresholdY !== null && thresholdBadgeText
        ? html`
            <span
              class="mc-threshold-badge ${thresholdActive === false ? "is-inactive" : ""}"
              style="top:${_clampPct((thresholdY / plotHeight) * 100).toFixed(2)}%"
              aria-hidden="true"
            >
              <bdi dir="ltr">${thresholdBadgeText}</bdi>
            </span>
          `
        : nothing
    }

    ${positionedDinBadges.map(({ line, topPct }) => {
      const valText = formatChartValue("airflow", line.value, text.lang, displayUnit);
      return html`
        <span
          class="mc-din-badge is-${line.key}"
          style="top:${topPct.toFixed(2)}%"
          aria-hidden="true"
        >
          <bdi dir="ltr">
            ${text.t(line.key === "fl" ? "din_ref_fl" : "din_ref_nl", { value: valText })}
          </bdi>
        </span>
      `;
    })}

    ${
      isHovering
        ? visibleSeries.map((s) => {
            const val = crosshair.sampledByKey.get(s.key) ?? null;
            if (val === null) return nothing;
            const topPct = _clampPct((yForValue(val, yDomain, plotHeight) / plotHeight) * 100);
            return html`
              <span
                class="mc-dot-marker"
                style="left:${_clampPct(hoverXPct).toFixed(2)}%;top:${topPct.toFixed(2)}%;background:${s.color}"
                aria-hidden="true"
              ></span>
            `;
          })
        : nothing
    }

    ${!isNarrowPlot && isHovering ? _renderCrosshairTooltip(crosshair, hoverXPct, text) : nothing}
  `;
}

function _renderXAxis(finiteXTicks: readonly XAxisTick[]): TemplateResult {
  return html`
    <div class="mc-x-wrap" aria-hidden="true">
      <div class="mc-x-ticks">
        ${finiteXTicks.map(
          (tick) => html`
            <span
              class="mc-x-tick ${tick.align === "end" ? "is-end" : ""}"
              style="left:${(_clampFrac(tick.frac) * 100).toFixed(2)}%"
            ></span>
          `,
        )}
      </div>
      <div class="mc-x-axis">
        ${finiteXTicks.map((tick) => {
          const posCls = `is-${tick.align}`;
          const quarterCls = tick.isSecondary ? "is-quarter" : "";
          const style =
            tick.align === "mid" ? `left:${(_clampFrac(tick.frac) * 100).toFixed(2)}%` : "";
          return html`
            <span class="mc-x-lbl ${posCls} ${quarterCls}" style=${style || nothing}>
              ${tick.label}
            </span>
          `;
        })}
      </div>
    </div>
  `;
}

/** Render the SVG plot stage, axes, crosshair/tooltip/scrub-dock, and legend. */
export function renderChartPlot(opts: RenderChartPlotOptions): TemplateResult | typeof nothing {
  const {
    svgUid,
    meta,
    states,
    renderMetric,
    renderHumidityMode,
    renderHouseAirflowMode = "total",
    seriesRange,
    activeSeries,
    hiddenSeries,
    focusedRoomKeys = [],
    geom,
    displayUnit,
    isNarrowPlot,
    isStale,
    isLoading,
    switchingTarget,
    hasMetaError,
    recorderUnavailable,
    seriesError,
    scrub,
    text,
    onRetrySeries,
    onToggleSeries,
    onToggleFocusRoom,
  } = opts;
  const lang = text.lang;
  const accent = METRIC_COLORS[renderMetric];
  const minMaxColor = geom.isMultiRoomBandActive
    ? accent
    : geom.showHouseRoomBand
      ? "var(--mc-color-extract, var(--mv-extract-color, #f57c00))"
      : (geom.visibleSeries[0]?.color ?? accent);

  if (switchingTarget && hasMetaError) return nothing;
  const isSwitching = switchingTarget && !hasMetaError;

  if (recorderUnavailable) {
    return html`
      <div class="mc-empty-plot" role="status">
        <ha-icon icon="mdi:database-off-outline" aria-hidden="true"></ha-icon>
        <span>${text.t("recorder_unavailable")}</span>
      </div>
    `;
  }

  if (seriesError) {
    return renderErrorBox(seriesError, text.common("retry"), onRetrySeries);
  }

  if ((isLoading || isSwitching) && !geom.hasPoints) {
    return html`
      <div class="mc-skel-stage" role="status" aria-busy="true" aria-label=${text.common("loading")}>
        <div class="mv-skel-box mc-skel-plot"></div>
        <div class="mv-skel-box mc-skel-legend"></div>
      </div>
    `;
  }

  if (!geom.hasPoints) {
    return html`
      <div class="mc-empty-plot" role="status">
        <ha-icon icon="mdi:chart-line-variant" aria-hidden="true"></ha-icon>
        <span>${text.t("no_data")}</span>
      </div>
    `;
  }

  const {
    visibleSeries,
    startMs,
    endMs,
    plotWidth,
    plotHeight,
    threshold,
    thresholdY,
    thresholdActive,
    yDomain,
    yDecimals,
    widestTick,
    anchorPoints,
    tempDelta,
    minMaxPath,
    seriesItems,
    xTicks,
    midnightMarkers,
    bounds,
  } = geom;

  const hoverIdx =
    scrub.hoverIdx !== null && scrub.hoverIdx >= 0 && scrub.hoverIdx < anchorPoints.length
      ? scrub.hoverIdx
      : null;
  const hoverTimeMs = hoverIdx !== null ? _asFinite(anchorPoints[hoverIdx].t) : null;
  const hoverX = hoverTimeMs !== null ? xForTime(hoverTimeMs, startMs, endMs, plotWidth) : null;
  const hoverXPct = hoverX !== null ? _clampPct((hoverX / plotWidth) * 100) : null;
  const crosshair =
    hoverIdx !== null && hoverTimeMs !== null
      ? _buildCrosshairModel({
          meta,
          renderMetric,
          renderHumidityMode,
          renderHouseAirflowMode,
          seriesRange,
          geom,
          hoverTimeMs,
          hoverIdx,
          displayUnit,
          text,
        })
      : null;

  const houseFallbackTitle = hasHouseClimateCompareSensors(meta)
    ? text.t("title_house_compare")
    : text.t("title_house");
  const targetName =
    meta.name.trim() || (meta.scope === "house" ? houseFallbackTitle : text.t("title"));
  const hasFiniteBounds =
    bounds !== null && Number.isFinite(bounds.min) && Number.isFinite(bounds.max);
  const ariaLabel = hasFiniteBounds
    ? text.t("aria_plot_with_bounds", {
        target: targetName,
        metric: text.metricAriaLabel(renderMetric, meta),
        range: text.t(`range_${seriesRange}`),
        min: formatChartValue(renderMetric, bounds.min, lang, displayUnit, renderHumidityMode),
        max: formatChartValue(renderMetric, bounds.max, lang, displayUnit, renderHumidityMode),
      })
    : text.t("aria_plot", {
        target: targetName,
        metric: text.metricAriaLabel(renderMetric, meta),
        range: text.t(`range_${seriesRange}`),
      });

  const srLiveText =
    scrub.hoverAnnounceLive && crosshair
      ? [
          `${crosshair.avgLabel ? `${crosshair.timeText} (${crosshair.avgLabel})` : crosshair.timeText}: ${crosshair.rows.map((r) => `${r.label} ${r.formattedValue}`).join(", ")}`,
          crosshair.extraLine,
        ]
          .filter(Boolean)
          .join(". ")
      : "";

  const safeThreshold = _asFinite(threshold);
  const safeThresholdY =
    thresholdY !== null && Number.isFinite(thresholdY)
      ? Math.max(0, Math.min(plotHeight, thresholdY))
      : null;
  const thresholdBadgeText =
    safeThreshold !== null
      ? formatChartValue(renderMetric, safeThreshold, lang, displayUnit, renderHumidityMode)
      : "";

  const uid = _resolveSvgUid(svgUid);
  const finiteYTicks = yDomain.ticks.filter((t) => Number.isFinite(t));
  const finiteXTicks = xTicks.filter((t) => Number.isFinite(t.frac));
  const finiteMidnights = midnightMarkers.filter((m) => Number.isFinite(m.frac));

  return html`
    <div
      class="mc-chart-stage ${isStale ? "is-stale" : ""}"
      aria-busy=${isStale ? "true" : "false"}
      style="--mc-accent:${accent};--mc-minmax-color:${minMaxColor}"
    >
      <div class="mc-plot-area">
        ${
          isNarrowPlot && crosshair
            ? _renderScrubDock(crosshair, scrub.hoverPinnedByTouch, text, () => scrub.clear())
            : nothing
        }
        <div class="mc-chart-shell">
          <span class="mc-y-unit" aria-hidden="true"><bdi dir="ltr">${displayUnit}</bdi></span>
          <div class="mc-plot-header" aria-hidden="true">
            ${
              !crosshair
                ? finiteMidnights.map(
                    (m) => html`
                      <span
                        class="mc-midnight-lbl"
                        style="left:${(_clampFrac(m.frac) * 100).toFixed(2)}%"
                      >
                        ${m.label}
                      </span>
                    `,
                  )
                : nothing
            }
          </div>
          <div class="mc-y-axis" aria-hidden="true">
            <span class="mc-y-sizer">${widestTick}</span>
            ${finiteYTicks.map((tick, idx) => {
              const topPct = _clampPct((yForValue(tick, yDomain, plotHeight) / plotHeight) * 100);
              const posCls =
                finiteYTicks.length > 1
                  ? idx === 0
                    ? "is-bottom"
                    : idx === finiteYTicks.length - 1
                      ? "is-top"
                      : ""
                  : "";
              return html`
                <span class="mc-y-tick ${posCls}" style="top:${topPct.toFixed(2)}%">
                  <bdi dir="ltr">${formatDecimal(tick, yDecimals, lang)}</bdi>
                </span>
              `;
            })}
          </div>

          <div
            class="mc-plot-wrap"
            tabindex="0"
            role="application"
            aria-roledescription=${text.t("plot_roledescription")}
            aria-label=${ariaLabel}
            @pointerdown=${(ev: PointerEvent) =>
              scrub.handlePointerDown(ev, anchorPoints, startMs, endMs)}
            @pointermove=${(ev: PointerEvent) =>
              scrub.handlePointerMove(ev, anchorPoints, startMs, endMs)}
            @pointerup=${(ev: PointerEvent) => scrub.handlePointerUp(ev)}
            @pointerleave=${(ev: PointerEvent) => scrub.handlePointerLeave(ev)}
            @pointercancel=${(ev: PointerEvent) => scrub.handlePointerCancel(ev)}
            @blur=${() => scrub.handleBlur()}
            @keydown=${(ev: KeyboardEvent) => scrub.handlePlotKeydown(ev, anchorPoints)}
          >
            ${_renderPlotSvg({
              uid,
              startMs,
              endMs,
              plotWidth,
              plotHeight,
              yDomain,
              finiteYTicks,
              finiteXTicks,
              finiteMidnights,
              tempDelta,
              minMaxPath,
              minMaxColor,
              thresholdY: safeThresholdY,
              thresholdActive,
              dinRefLines: geom.dinRefLines,
              statusBands: geom.statusBands,
              seriesItems,
              hoverX,
            })}
            ${_renderPlotOverlays({
              plotHeight,
              thresholdY: safeThresholdY,
              thresholdActive,
              thresholdBadgeText,
              dinRefLines: geom.dinRefLines,
              displayUnit,
              text,
              seriesItems,
              visibleSeries,
              yDomain,
              crosshair,
              hoverXPct,
              isNarrowPlot,
            })}
          </div>
          <span class="mv-sr-only" aria-live="polite" aria-atomic="true">${srLiveText}</span>

          ${_renderXAxis(finiteXTicks)}
        </div>
      </div>

      ${_renderLegend({
        meta,
        states,
        renderMetric,
        renderHumidityMode,
        seriesRange,
        activeSeries,
        hiddenSeries,
        focusedRoomKeys,
        isMultiRoomBandActive: geom.isMultiRoomBandActive,
        bandRoomCount: geom.bandRoomCount,
        displayUnit,
        threshold: safeThreshold,
        thresholdActive,
        allDinRefLines: geom.allDinRefLines,
        statusBands: geom.statusBands,
        tempDelta,
        hasMinMax: Boolean(minMaxPath),
        hasHouseRoomBand: geom.showHouseRoomBand && Boolean(minMaxPath),
        text,
        onToggleSeries,
        onToggleFocusRoom,
      })}
    </div>
  `;
}
