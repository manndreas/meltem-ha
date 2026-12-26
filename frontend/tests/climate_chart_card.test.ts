import { type ReactiveController, render, type TemplateResult } from "lit";
import { describe, expect, it, vi } from "vitest";

import { MeltemClimateChartCard } from "../src/cards/climate_chart/climate-chart-card.ts";
import {
  computeTabLiveSummary,
  createChartTextHelper,
  HOUSE_SELECTOR_VALUE,
  renderAirflowBalanceChip,
  renderChartHeader,
  renderSummaryText,
  renderUnitSwitcher,
} from "../src/cards/climate_chart/climate-chart-chrome.ts";
import {
  availableMetricsForMeta,
  buildAreaPath,
  buildLinePath,
  buildMinMaxBandPath,
  buildTempDeltaPolygons,
  type ChartPoint,
  type ChartSeriesDescriptor,
  computeMidnightMarkers,
  computeMultiSeriesBounds,
  computeMultiSeriesYDomain,
  computeXAxisTicks,
  convertNativeToDisplayUnit,
  downsampleSeries,
  findNearestPointIndex,
  findSeriesPeak,
  formatAxisTime,
  formatChartValue,
  formatSignedChartDelta,
  formatTooltipTime,
  HISTORY_REFRESH_MS,
  type HumidityChartMode,
  interpolateSeriesAtTimestamp,
  isMultiRoomComparison,
  isRecorderUnavailableError,
  isThresholdControlActive,
  type MeltemChartMetric,
  type MeltemChartRange,
  mergeAnchorTimeline,
  metricYAxisUnit,
  PLOT_H,
  PLOT_PAD_Y,
  parseFiniteState,
  parseHistorySeries,
  parseStatisticsSeries,
  resolveLiveEntityValue,
  resolveMetricDisplayUnit,
  resolveSeriesLiveValue,
  resolveYTickDecimals,
  STATS_GAP_MS_DAY,
  seriesEntityId,
  seriesForMetric,
  seriesStepMode,
  splitSeriesSegments,
  statisticsUnitsForMetric,
  supportsAbsoluteHumidity,
  supportsRelativeHumidity,
  thresholdForMetric,
  toEpochMs,
  xForTime,
  yForValue,
} from "../src/cards/climate_chart/climate-chart-logic.ts";
import {
  computePlotGeometry,
  type PlotGeometry,
  type PlotGeometryInput,
  type RenderChartPlotOptions,
  renderChartPlot,
  visibleSeriesFor,
} from "../src/cards/climate_chart/climate-chart-plot.ts";
import {
  ChartScrubController,
  type ChartScrubHost,
} from "../src/cards/climate_chart/climate-chart-scrub.ts";
import {
  ChartSeriesController,
  type ChartSeriesHost,
} from "../src/cards/climate_chart/climate-chart-series.ts";
import { CLIMATE_CHART_SELECT_UNIT_EVENT } from "../src/cards/shared.ts";
import type { ClimateHistoryMetaPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HomeAssistant } from "../src/types.ts";
import { makeClimateHistoryMeta as sampleMeta } from "./helpers/fixtures.ts";
import { captureEvents, makeMockHass, makeSubHass, mockCallWS, mountCard } from "./helpers/hass.ts";

defineElementOnce("mv-test-climate-chart-card", MeltemClimateChartCard);

describe("climate chart pure logic", () => {
  it("parses timestamps, numeric states, history, statistics, and downsamples preserving spikes", () => {
    expect(toEpochMs(1_700_000_000)).toBe(1_700_000_000_000);
    expect(toEpochMs(1_700_000_000_000)).toBe(1_700_000_000_000);
    expect(toEpochMs("1700000000")).toBe(1_700_000_000_000);
    expect(toEpochMs("2026-12-22T20:00:00Z")).toBe(Date.parse("2026-12-22T20:00:00Z"));
    expect(toEpochMs("   ")).toBeNull();
    expect(toEpochMs(Number.NaN)).toBeNull();
    expect(toEpochMs({})).toBeNull();

    expect(parseFiniteState(42)).toBe(42);
    expect(parseFiniteState("42.5")).toBe(42.5);
    expect(parseFiniteState("unavailable")).toBeNull();
    expect(parseFiniteState("unknown")).toBeNull();
    expect(parseFiniteState("none")).toBeNull();
    expect(parseFiniteState(null)).toBeNull();

    const hist = parseHistorySeries(
      {
        "sensor.a": [
          { s: "30", lu: 1700000100 },
          { s: "unavailable", lu: 1700000150 },
          { state: "45", last_updated: "2023-11-14T22:16:00Z" },
          { s: "35", lu: 1700000100 }, // duplicate timestamp keeps latest
          null,
        ],
      },
      "sensor.a",
    );
    // Previous finite state carries forward to outage start (1700000150), then gaps until recovery (1700000160).
    expect(hist).toEqual([
      { t: 1700000100000, v: 35 },
      { t: 1700000150000, v: 35 },
      { t: Date.parse("2023-11-14T22:16:00Z"), v: 45, gapBefore: true },
    ]);
    expect(parseHistorySeries(null, "sensor.a")).toEqual([]);
    expect(parseHistorySeries({}, "sensor.a")).toEqual([]);

    // Leading outage does not mark first finite point; trailing outage carries forward to outage start and marks gapAfter.
    const edgeHist = parseHistorySeries(
      {
        "sensor.a": [
          { s: "unknown", lu: 1700000000 },
          { s: "20", lu: 1700000100 },
          { s: "unavailable", lu: 1700000200 },
          { s: "unknown", lu: 1700000250 }, // consecutive outage does not emit duplicate carry-forward
        ],
      },
      "sensor.a",
    );
    expect(edgeHist).toEqual([
      { t: 1700000100000, v: 20 },
      { t: 1700000200000, v: 20, gapAfter: true },
    ]);

    // Steady-state airflow across hours followed by a brief HA restart preserves history right up to the restart.
    const restartHist = parseHistorySeries(
      {
        "sensor.flow": [
          { s: "40", lu: 1700000000 },
          { s: "unknown", lu: 1700036000 },
          { s: "40", lu: 1700036005 },
        ],
      },
      "sensor.flow",
    );
    expect(restartHist).toEqual([
      { t: 1700000000000, v: 40 },
      { t: 1700036000000, v: 40 },
      { t: 1700036005000, v: 40, gapBefore: true },
    ]);
    expect(interpolateSeriesAtTimestamp(restartHist, 1700018000000)).toBe(40);
    expect(interpolateSeriesAtTimestamp(restartHist, 1700036002000)).toBeNull();

    // `include_start_time_state` pre-window boundary points project cleanly onto `windowStartMs` (x=0).
    const startAnchored = parseHistorySeries(
      {
        "sensor.flow": [
          { s: "25", lu: 1700000000 },
          { s: "40", lu: 1700005000 },
        ],
      },
      "sensor.flow",
      1700002000000,
    );
    expect(startAnchored).toEqual([
      { t: 1700002000000, v: 25 },
      { t: 1700005000000, v: 40 },
    ]);
    // Leading pre-window `unavailable` does not fabricate a line before recovery.
    const startOutage = parseHistorySeries(
      {
        "sensor.flow": [
          { s: "unavailable", lu: 1700000000 },
          { s: "40", lu: 1700005000 },
        ],
      },
      "sensor.flow",
      1700002000000,
    );
    expect(startOutage).toEqual([{ t: 1700005000000, v: 40 }]);

    const stats = parseStatisticsSeries(
      {
        "sensor.a": [
          { start: 1700000000000, mean: 40, min: 30, max: 55 },
          { start: 1700003600000, state: 42 },
          { start: 1700000000000, mean: 41, min: 32, max: 56 },
          { start: null, mean: 10 },
        ],
      },
      "sensor.a",
    );
    expect(stats).toHaveLength(2);
    expect(stats[0]).toEqual({ t: 1700000000000, v: 41, min: 32, max: 56 });
    expect(stats[1].gapBefore).toBeUndefined();
    expect(parseStatisticsSeries(null, "sensor.a")).toEqual([]);

    // Hourly 7d statistics gaps (> 1.5h) and explicit null buckets set gapBefore / gapAfter.
    const gappedStats = parseStatisticsSeries(
      {
        "sensor.a": [
          { start: 1700000000000, mean: 50, min: 45, max: 55 },
          { start: 1700003600000, mean: 52, min: 48, max: 56 },
          { start: 1700014400000, mean: 60, min: 55, max: 65 }, // +3h gap
          { start: 1700018000000, mean: null },
        ],
      },
      "sensor.a",
    );
    expect(gappedStats).toHaveLength(3);
    expect(gappedStats[2].gapBefore).toBe(true);
    expect(gappedStats[2].gapAfter).toBe(true);

    const dense: ChartPoint[] = Array.from({ length: 400 }, (_, i) => ({
      t: i * 1000,
      v: i === 150 ? 99 : i === 250 ? 2 : 40,
      ...(i === 200 ? { gapBefore: true } : {}),
    }));
    const down = downsampleSeries(dense, 20);
    expect(down.length).toBeLessThan(60);
    expect(down.some((p) => p.v === 99)).toBe(true);
    expect(down.some((p) => p.v === 2)).toBe(true);
    expect(splitSeriesSegments(down)).toHaveLength(2);
    expect(downsampleSeries(dense.slice(0, 5), 20)).toHaveLength(5);
  });

  it("computes Y domains, bounds, interpolation, and gap-split SVG paths", () => {
    const meta = sampleMeta();
    expect(availableMetricsForMeta(meta)).toEqual(["airflow", "temp", "co2", "humidity", "hrv"]);
    expect(availableMetricsForMeta(null)).toEqual([]);
    expect(seriesForMetric("airflow", meta)).toHaveLength(2);
    expect(thresholdForMetric("co2", meta)).toBe(800);
    expect(thresholdForMetric("humidity", meta)).toBe(60);
    expect(thresholdForMetric("airflow", meta)).toBeNull();

    expect(
      resolveLiveEntityValue(
        "co2_extract_air",
        { "sensor.living_co2": { state: "unavailable" } },
        meta,
      ),
    ).toEqual({ value: null, unavailable: true });
    expect(
      resolveLiveEntityValue("co2_extract_air", { "sensor.living_co2": { state: "910" } }, meta),
    ).toEqual({ value: 910, unavailable: false });
    expect(resolveLiveEntityValue("co2_extract_air", undefined, meta)).toEqual({
      value: 840,
      unavailable: false,
    });
    expect(resolveLiveEntityValue("missing", undefined, sampleMeta({ available: false }))).toEqual({
      value: null,
      unavailable: true,
    });

    const emptyDomain = computeMultiSeriesYDomain("co2", {});
    expect(emptyDomain.min).toBe(400);
    expect(computeMultiSeriesYDomain("airflow", {}).max).toBe(100);
    expect(computeMultiSeriesYDomain("temp", {}).max).toBe(25);
    expect(computeMultiSeriesYDomain("humidity", {}).max).toBe(80);
    expect(computeMultiSeriesYDomain("hrv", {}).max).toBe(100);

    const pts: ChartPoint[] = [
      { t: 1000, v: 500, min: 480, max: 520 },
      { t: 2000, v: 700, min: 650, max: 760 },
      { t: 3000, v: 900, min: 850, max: 940 },
    ];
    const co2Dom = computeMultiSeriesYDomain("co2", { a: pts }, 1000);
    expect(co2Dom.max).toBeGreaterThanOrEqual(1000);
    expect(computeMultiSeriesBounds({ a: pts })).toEqual({ min: 480, max: 940 });
    // includeMinMax=false ignores hidden hourly min/max extremes.
    const spikyMulti: ChartPoint[] = [
      { t: 1000, v: 40, min: 0, max: 100 },
      { t: 2000, v: 42, min: 5, max: 95 },
    ];
    expect(computeMultiSeriesBounds({ a: spikyMulti }, false)).toEqual({ min: 40, max: 42 });
    const meanOnlyDom = computeMultiSeriesYDomain("airflow", { a: spikyMulti }, null, false);
    expect(meanOnlyDom.max).toBeLessThan(70);
    expect(computeMultiSeriesBounds({})).toBeNull();

    // Winter negative temperatures retain negative Y-axis ticks.
    const winterDom = computeMultiSeriesYDomain("temp", {
      out: [
        { t: 1000, v: -12 },
        { t: 2000, v: -8 },
      ],
    });
    expect(winterDom.min).toBeLessThan(0);

    // interpolateSeriesAtTimestamp defaults to clampEnds=false and honors gaps.
    expect(interpolateSeriesAtTimestamp([], 1500)).toBeNull();
    expect(interpolateSeriesAtTimestamp(pts, 500)).toBeNull();
    expect(interpolateSeriesAtTimestamp(pts, 500, true)).toBe(500);
    expect(interpolateSeriesAtTimestamp(pts, 1000)).toBe(500);
    expect(interpolateSeriesAtTimestamp(pts, 2500)).toBe(800);
    expect(interpolateSeriesAtTimestamp(pts, 3000)).toBe(900);
    expect(interpolateSeriesAtTimestamp(pts, 4000)).toBeNull();
    expect(interpolateSeriesAtTimestamp(pts, 4000, true)).toBe(900);

    const gappedPts: ChartPoint[] = [
      { t: 1000, v: 85, min: 80, max: 88 },
      { t: 2000, v: 87, min: 83, max: 89 },
      { t: 5000, v: 82, min: 78, max: 85, gapBefore: true },
      { t: 6000, v: 84, min: 80, max: 86 },
    ];
    expect(interpolateSeriesAtTimestamp(gappedPts, 3500)).toBeNull();
    expect(interpolateSeriesAtTimestamp(gappedPts, 2000)).toBe(87);
    expect(interpolateSeriesAtTimestamp(gappedPts, 5000)).toBe(82);
    expect(findNearestPointIndex([], 1500)).toBe(-1);
    expect(findNearestPointIndex(pts, 1800)).toBe(1);
    expect(findNearestPointIndex(pts, 1200)).toBe(0);

    expect(buildLinePath([], 1000, 3000, co2Dom)).toBe("");
    expect(buildLinePath(pts, 1000, 3000, co2Dom)).toContain("M0.00");
    // Gap-split paths emit separate M... subpaths and separate closed Z polygons.
    const hrvDom = { min: 0, max: 100, ticks: [0, 50, 100] };
    expect(buildLinePath(gappedPts, 1000, 6000, hrvDom).match(/M/g)).toHaveLength(2);
    expect(buildAreaPath(gappedPts, 1000, 6000, hrvDom).match(/Z/g)).toHaveLength(2);
    expect(buildMinMaxBandPath(gappedPts, 1000, 6000, hrvDom).match(/Z/g)).toHaveLength(2);
    expect(buildAreaPath(pts, 1000, 3000, co2Dom)).toContain("Z");
    expect(buildAreaPath(pts.slice(0, 1), 1000, 3000, co2Dom)).toBe("");
    expect(buildMinMaxBandPath(pts, 1000, 3000, co2Dom)).toContain("Z");
    expect(buildMinMaxBandPath([{ t: 1, v: 2 }], 0, 10, co2Dom)).toBe("");

    // Crossing curves split cleanly at exact zero-crossing into heating gain vs cooling triangles
    // with PLOT_PAD_Y=6 inset, and gaps split temp-gain shading into disjoint closed polygons.
    const crossDom = { min: 10, max: 30, ticks: [10, 20, 30] };
    const crossDelta = buildTempDeltaPolygons(
      [
        { t: 1000, v: 15 },
        { t: 2000, v: 25 },
      ],
      [
        { t: 1000, v: 25 },
        { t: 2000, v: 15 },
      ],
      1000,
      2000,
      crossDom,
    );
    expect(crossDelta.mode).toBe("mixed");
    expect(crossDelta.gainPath).toContain("M200.00,82.00");
    expect(crossDelta.coolingPath).toContain("M0.00,120.00");
    expect(`${crossDelta.gainPath} ${crossDelta.coolingPath}`.match(/Z/g)).toHaveLength(2);

    // Step-after paths & plateau sampling for raw airflow vs linear for 7d/30d.
    expect(seriesStepMode("airflow", "24h")).toBe("step-after");
    expect(seriesStepMode("airflow", "6h")).toBe("step-after");
    expect(seriesStepMode("airflow", "7d")).toBe("linear");
    expect(seriesStepMode("airflow", "30d")).toBe("linear");
    expect(seriesStepMode("temp", "24h")).toBe("linear");
    const stepPts: ChartPoint[] = [
      { t: 1000, v: 25 },
      { t: 2000, v: 45 },
    ];
    const stepPath = buildLinePath(
      stepPts,
      1000,
      2000,
      { min: 0, max: 50, ticks: [0, 50] },
      "step-after",
    );
    expect(stepPath).toContain("H400.00 V");
    expect(interpolateSeriesAtTimestamp(stepPts, 1500, false, "step-after")).toBe(25);
    expect(interpolateSeriesAtTimestamp(stepPts, 1500, false, "linear")).toBe(35);

    const gappedTempDelta = buildTempDeltaPolygons(
      [
        { t: 0, v: 20 },
        { t: 1000, v: 21 },
        { t: 3000, v: 19, gapBefore: true },
        { t: 4000, v: 20 },
      ],
      [
        { t: 0, v: 5 },
        { t: 4000, v: 6 },
      ],
      0,
      4000,
      { min: 0, max: 25, ticks: [0, 25] },
    );
    expect(gappedTempDelta.gainPath.match(/Z/g)).toHaveLength(2);
    expect(buildTempDeltaPolygons([], [], 1000, 2000, crossDom).mode).toBe("none");

    // Tighter Y-axis domain avoids wasting 30% headroom on typical temp & airflow ranges.
    const tempDom = computeMultiSeriesYDomain("temp", {
      room: [{ t: 1, v: 21.8 }],
      out: [{ t: 1, v: 3.4 }],
    });
    expect(tempDom.max).toBe(25);
    expect(tempDom.ticks).toEqual([0, 5, 10, 15, 20, 25]);
    const houseFlowDom = computeMultiSeriesYDomain("airflow", {
      sup: [{ t: 1, v: 80 }],
      ext: [{ t: 1, v: 105 }],
    });
    expect(houseFlowDom.max).toBeLessThanOrEqual(125);
    const vocDom = computeMultiSeriesYDomain("voc", {});
    expect(vocDom.ticks).toEqual([0, 250, 500, 750, 1000]);
  });

  it("computes X-axis ticks, daily gaps, display unit conversions, and localized formatters", () => {
    const meta = sampleMeta();
    const pts: ChartPoint[] = [
      { t: 1000, v: 500, min: 480, max: 520 },
      { t: 2000, v: 700, min: 650, max: 760 },
      { t: 3000, v: 900, min: 850, max: 940 },
    ];
    const stepPts: ChartPoint[] = [
      { t: 1000, v: 25 },
      { t: 2000, v: 45 },
    ];

    // Day-aligned 7d/30d ticks, 24h midnight markers, daily gap threshold, peak, and control status.
    const tEnd = Date.parse("2026-12-22T10:00:00Z");
    expect(computeMidnightMarkers(tEnd - 24 * 3_600_000, tEnd, "24h", "en").length).toBe(1);
    expect(computeMidnightMarkers(tEnd - 6 * 3_600_000, tEnd, "6h", "en")).toEqual([]);
    expect(
      computeXAxisTicks(tEnd - 7 * 24 * 3_600_000, tEnd, "7d", "en").length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      computeXAxisTicks(tEnd - 30 * 24 * 3_600_000, tEnd, "30d", "de").length,
    ).toBeGreaterThanOrEqual(2);
    expect(formatAxisTime(tEnd, "30d", "en").length).toBeGreaterThan(0);
    expect(formatTooltipTime(tEnd, "30d", "en").length).toBeGreaterThan(0);
    expect(formatChartValue("voc", 420.4, "en")).toBe("420\u00a0ppm");
    expect(findSeriesPeak(stepPts)?.v).toBe(45);
    expect(findSeriesPeak([])).toBeNull();
    expect(isThresholdControlActive("co2", sampleMeta({ operation_mode: "co2_control" }))).toBe(
      true,
    );
    expect(isThresholdControlActive("co2", sampleMeta({ operation_mode: "manual" }))).toBe(false);
    expect(isThresholdControlActive("humidity", sampleMeta({ operation_mode: "automatic" }))).toBe(
      true,
    );
    expect(isThresholdControlActive("humidity", sampleMeta({ operation_mode: null }))).toBeNull();
    const dailyStats = parseStatisticsSeries(
      {
        "sensor.a": [
          { start: tEnd - 4 * 86_400_000, mean: 40, min: 30, max: 50 },
          { start: tEnd - 3 * 86_400_000, mean: 42, min: 32, max: 52 },
          { start: tEnd - 1 * 86_400_000, mean: 45, min: 35, max: 55 }, // 48h gap > 36h
        ],
      },
      "sensor.a",
      STATS_GAP_MS_DAY,
    );
    expect(dailyStats[1].gapBefore).toBeUndefined();
    expect(dailyStats[2].gapBefore).toBe(true);

    // Display unit resolution, conversion, statistics units, and signed deltas.
    const imperialStates = {
      "sensor.living_extract_temp": { state: "71.6", attributes: { unit_of_measurement: "°F" } },
      "sensor.living_supply_flow": {
        state: "24",
        attributes: { unit_of_measurement: "ft³/min" },
      },
    };
    expect(resolveMetricDisplayUnit("temp", meta, imperialStates)).toBe("°F");
    expect(resolveMetricDisplayUnit("airflow", meta, imperialStates)).toBe("ft³/min");
    expect(resolveMetricDisplayUnit("temp", meta, undefined)).toBe("°C");
    expect(statisticsUnitsForMetric("temp", meta, imperialStates)).toEqual({ temperature: "°F" });
    expect(statisticsUnitsForMetric("airflow", meta, imperialStates)).toEqual({
      volume_flow_rate: "ft³/min",
    });
    expect(statisticsUnitsForMetric("co2", meta, imperialStates)).toBeUndefined();
    expect(convertNativeToDisplayUnit("temp", 20, "°F")).toBeCloseTo(68, 2);
    expect(convertNativeToDisplayUnit("temp", 20, "K")).toBeCloseTo(293.15, 2);
    expect(convertNativeToDisplayUnit("airflow", 60, "ft³/min")).toBeCloseTo(35.31, 1);
    expect(convertNativeToDisplayUnit("airflow", 36, "L/s")).toBeCloseTo(10, 2);
    expect(convertNativeToDisplayUnit("airflow", 60, "m³/min")).toBeCloseTo(1, 2);
    expect(
      resolveLiveEntityValue("supply_air_temperature", imperialStates, meta, "°F").value,
    ).toBeCloseTo(66.92, 1);
    expect(computeMultiSeriesYDomain("temp", {}, null, true, "°F").min).toBe(30);
    expect(computeMultiSeriesYDomain("airflow", {}, null, true, "ft³/min").max).toBe(60);

    expect(isRecorderUnavailableError({ code: "unknown_command" })).toBe(true);
    expect(isRecorderUnavailableError("Recorder not loaded")).toBe(true);
    expect(isRecorderUnavailableError("Network timeout")).toBe(false);
    expect(resolveYTickDecimals([10, 12.5, 15])).toBe(1);
    expect(resolveYTickDecimals([0, 50, 100])).toBe(0);

    expect(formatChartValue("airflow", 40, "en")).toBe("40\u00a0m³/h");
    expect(formatChartValue("airflow", 24, "en", "ft³/min")).toBe("24\u00a0ft³/min");
    expect(formatChartValue("airflow", 11.1, "de", "L/s")).toBe("11,1\u00a0L/s");
    expect(formatChartValue("temp", 21.4, "de")).toBe("21,4\u00a0°C");
    expect(formatChartValue("temp", 70.5, "en", "°F")).toBe("70.5\u00a0°F");
    expect(formatChartValue("co2", 815, "en")).toBe("815\u00a0ppm");
    expect(formatChartValue("humidity", 55, "de")).toBe("55\u00a0%");
    expect(formatChartValue("hrv", 87, "en")).toBe("87%");
    expect(formatChartValue("hrv", null, "en")).toBe("—");
    expect(formatSignedChartDelta("airflow", -5, "en")).toBe("−5\u00a0m³/h");
    expect(formatSignedChartDelta("airflow", 5.2, "de", "L/s")).toBe("+5,2\u00a0L/s");
    expect(formatSignedChartDelta("temp", -1.4, "de", "°C")).toBe("−1,4\u00a0°C");
    expect(formatSignedChartDelta("temp", 3.2, "en", "°F")).toBe("+3.2\u00a0°F");
    expect(formatAxisTime(Date.parse("2026-12-22T15:30:00Z"), "24h", "en")).toMatch(/\d{2}:\d{2}/);
    expect(formatAxisTime(Date.parse("2026-12-22T15:30:00Z"), "7d", "de")).toBeTruthy();
    expect(formatTooltipTime(Date.parse("2026-12-22T15:30:00Z"), "7d", "en")).toBeTruthy();
    // Same-day 24h tooltip shows HH:MM only; cross-day 24h tooltip includes day/date.
    const refEnd = new Date(2026, 11, 22, 20, 0).getTime();
    const sameDayTs = new Date(2026, 11, 22, 14, 30).getTime();
    const prevDayTs = new Date(2026, 11, 21, 20, 0).getTime();
    const sameDayFmt = formatTooltipTime(sameDayTs, "24h", "en", refEnd);
    const prevDayFmt = formatTooltipTime(prevDayTs, "24h", "en", refEnd);
    expect(sameDayFmt).toMatch(/^\d{2}:\d{2}$/);
    expect(prevDayFmt.length).toBeGreaterThan(sameDayFmt.length);
    expect(prevDayFmt).toContain("21");
    expect(mergeAnchorTimeline({ a: [], b: pts }, ["a", "b"])).toEqual(pts);
    expect(mergeAnchorTimeline({}, ["a"])).toEqual([]);
  });

  it("handles multi-room comparison, thermal/abs-humidity helpers, fractional Y ticks, and >8 room dash patterns", () => {
    // Single-point line path produces a drawable degenerate segment (`M x,y L x,y`).
    const domain = { min: 0, max: 100, ticks: [0, 50, 100] };
    expect(buildLinePath([{ t: 500, v: 40 }], 0, 1000, domain)).toMatch(
      /^M[\d.]+,[\d.]+ L[\d.]+,[\d.]+$/,
    );

    // Merged anchor timeline unions distinct timestamps across series.
    const merged = mergeAnchorTimeline({ a: [{ t: 100, v: 1 }], b: [{ t: 200, v: 2 }] }, [
      "a",
      "b",
    ]);
    expect(merged.map((p) => p.t)).toEqual([100, 200]);

    const houseCompareMeta = sampleMeta({
      scope: "house",
      unit_key: null,
      name: "Whole-house ventilation",
      profile_label: "",
      humidity_starting_point: null,
      co2_starting_point: null,
      entities: {
        supply_air_flow: "sensor.gw_supply",
        extract_air_flow: "sensor.gw_extract",
        heat_recovery_power: "sensor.gw_hrv_power",
        heat_loss_power: "sensor.gw_loss_power",
      },
      live: {
        supply_air_flow: 110,
        extract_air_flow: 110,
        heat_recovery_power: 420,
        heat_loss_power: 68,
      },
      compare_units: [
        {
          key: "slave_2",
          name: "Living room",
          available: true,
          entities: {
            extract_air_temperature: "sensor.living_temp",
            humidity_extract_air: "sensor.living_rh",
            absolute_humidity_extract_air: "sensor.living_abs_hum",
            co2_extract_air: "sensor.living_co2",
            heat_recovery_efficiency: "sensor.living_hrv",
          },
          live: {
            extract_air_temperature: 21.6,
            humidity_extract_air: 55,
            absolute_humidity_extract_air: 10.4,
            co2_extract_air: 840,
            heat_recovery_efficiency: 87.3,
          },
        },
        {
          key: "slave_3",
          name: "Bedroom",
          available: true,
          entities: {
            extract_air_temperature: "sensor.bed_temp",
            humidity_extract_air: "sensor.bed_rh",
            absolute_humidity_extract_air: "sensor.bed_abs_hum",
            heat_recovery_efficiency: "sensor.bed_hrv",
          },
          live: {
            extract_air_temperature: 19.4,
            humidity_extract_air: 51,
            absolute_humidity_extract_air: 8.6,
            heat_recovery_efficiency: 85.0,
          },
        },
        {
          key: "slave_4",
          name: "Office",
          available: true,
          entities: {
            extract_air_temperature: "sensor.office_temp",
            humidity_extract_air: "sensor.office_rh",
            co2_extract_air: "sensor.office_co2",
            voc_supply_air: "sensor.office_voc",
            heat_recovery_efficiency: "sensor.office_hrv",
          },
          live: {
            extract_air_temperature: 22.8,
            humidity_extract_air: 47,
            co2_extract_air: 1120,
            voc_supply_air: 430,
            heat_recovery_efficiency: 88.1,
          },
        },
      ],
    });

    expect(isMultiRoomComparison("temp", houseCompareMeta)).toBe(true);
    expect(isMultiRoomComparison("airflow", houseCompareMeta)).toBe(false);
    expect(isMultiRoomComparison("thermal", houseCompareMeta)).toBe(false);
    expect(supportsAbsoluteHumidity(houseCompareMeta)).toBe(true);
    expect(availableMetricsForMeta(houseCompareMeta)).toEqual([
      "airflow",
      "temp",
      "co2",
      "voc",
      "humidity",
      "hrv",
      "thermal",
    ]);
    const tempSeries = seriesForMetric("temp", houseCompareMeta);
    expect(tempSeries).toHaveLength(3);
    expect(tempSeries.map((s) => s.labelText)).toEqual(["Living room", "Bedroom", "Office"]);
    expect(seriesEntityId(tempSeries[0], houseCompareMeta)).toBe("sensor.living_temp");
    expect(seriesForMetric("humidity", houseCompareMeta, "abs")).toHaveLength(2);
    expect(seriesForMetric("voc", houseCompareMeta)).toHaveLength(1);
    expect(thresholdForMetric("co2", houseCompareMeta)).toBeNull();
    expect(thresholdForMetric("humidity", sampleMeta(), "abs")).toBeNull();

    expect(metricYAxisUnit("thermal")).toBe("W");
    expect(metricYAxisUnit("humidity", "abs")).toBe("g/m³");
    expect(convertNativeToDisplayUnit("thermal", 500, "kW")).toBe(0.5);
    expect(formatChartValue("thermal", 420, "en")).toBe("420\u00a0W");
    expect(formatChartValue("thermal", 0.42, "de", "kW")).toBe("0,42\u00a0kW");
    expect(formatChartValue("humidity", 9.8, "de", "g/m³", "abs")).toBe("9,8\u00a0g/m³");
    expect(formatSignedChartDelta("abs_humidity", -2.1, "en")).toBe("−2.1\u00a0g/m³");
    expect(computeMultiSeriesYDomain("thermal", {}).max).toBe(500);
    expect(computeMultiSeriesYDomain("thermal", {}, null, true, "kW").max).toBe(1);
    expect(computeMultiSeriesYDomain("humidity", {}, null, true, "g/m³", "abs").max).toBe(16);
    expect(resolveYTickDecimals([0, 4.5, 9])).toBe(1);
    expect(
      statisticsUnitsForMetric("thermal", houseCompareMeta, {
        "sensor.gw_hrv_power": { state: "0.42", attributes: { unit_of_measurement: "kW" } },
      }),
    ).toEqual({ power: "kW" });
    expect(
      resolveSeriesLiveValue(tempSeries[0], undefined, houseCompareMeta, "temp", "°C"),
    ).toEqual({ value: 21.6, unavailable: false });

    // Fractional Y-axis ticks for kW and m³/min stay evenly spaced and formatted with real decimals.
    const kwDomain = computeMultiSeriesYDomain(
      "thermal",
      {
        heat_recovery_power: [
          { t: 1000, v: 0.2 },
          { t: 2000, v: 1.1 },
        ],
      },
      null,
      true,
      "kW",
    );
    expect(kwDomain.ticks).toEqual([0, 0.25, 0.5, 0.75, 1, 1.25]);
    expect(resolveYTickDecimals(kwDomain.ticks)).toBe(2);

    const m3MinDomain = computeMultiSeriesYDomain(
      "airflow",
      {
        supply_air_flow: [
          { t: 1000, v: 0.4 },
          { t: 2000, v: 0.9 },
        ],
      },
      null,
      true,
      "m³/min",
    );
    expect(m3MinDomain.ticks).toEqual([0, 0.25, 0.5, 0.75, 1, 1.25]);
    expect(resolveYTickDecimals(m3MinDomain.ticks)).toBe(2);

    // > 8 rooms assign distinct secondary dash patterns so rooms 9-16 don't collide with rooms 1-8.
    const thirteenUnits = Array.from({ length: 13 }, (_, idx) => ({
      key: `slave_${idx + 2}`,
      name: `Room ${idx + 1}`,
      available: true,
      entities: { extract_air_temperature: `sensor.r${idx + 1}_temp` },
      live: { extract_air_temperature: 20 + idx * 0.2 },
    }));
    const manySeries = seriesForMetric(
      "temp",
      sampleMeta({ scope: "house", unit_key: null, compare_units: thirteenUnits }),
    );
    expect(manySeries).toHaveLength(13);
    expect(manySeries[0].dash).toBeUndefined();
    expect(manySeries[8].dash).toBe("5 3");
    expect(manySeries[4].dash).toBe("6 3");
    expect(manySeries[12].dash).toBe("2 2 6 2");

    // Absolute-humidity-only capability detection
    const absOnlyMeta = sampleMeta({
      entities: {
        supply_air_flow: "sensor.living_supply_flow",
        absolute_humidity_extract_air: "sensor.living_abs_ext",
        absolute_humidity_supply_air: "sensor.living_abs_sup",
      },
      live: {
        supply_air_flow: 40,
        absolute_humidity_extract_air: 10.4,
        absolute_humidity_supply_air: 8.1,
      },
    });
    expect(supportsAbsoluteHumidity(absOnlyMeta)).toBe(true);
    expect(supportsRelativeHumidity(absOnlyMeta)).toBe(false);
    expect(availableMetricsForMeta(absOnlyMeta)).toEqual(["airflow", "humidity"]);
  });

  it("handles nested recorder error envelopes, parsing edge cases, exact downsampling boundaries, and non-finite guards", () => {
    // Nested HA error-envelope parity for isRecorderUnavailableError via extractHaErrorCode.
    expect(
      isRecorderUnavailableError({
        error: { code: "unknown_command", message: "Handler missing" },
      }),
    ).toBe(true);
    expect(isRecorderUnavailableError({ cause: { code: " UNKNOWN_COMMAND " } })).toBe(true);
    expect(
      isRecorderUnavailableError({ body: { code: "unknown_command", message: "Not registered" } }),
    ).toBe(true);
    expect(
      isRecorderUnavailableError({ error: { code: "not_found", message: "Something else" } }),
    ).toBe(false);
    expect(isRecorderUnavailableError(null)).toBe(false);

    // Timestamp & state parsing edge cases (bounds, -0 normalization, fallback fields, invalid payloads).
    expect(Object.is(toEpochMs(-0), 0)).toBe(true);
    expect(toEpochMs("1700000000000")).toBe(1_700_000_000_000);
    expect(toEpochMs(1e20)).toBeNull();
    expect(toEpochMs("not-a-date")).toBeNull();
    expect(parseFiniteState(Number.NaN)).toBeNull();
    expect(parseFiniteState("not-a-number")).toBeNull();
    expect(Object.is(parseFiniteState(-0), 0)).toBe(true);
    expect(Object.is(parseFiniteState("-0"), 0)).toBe(true);

    expect(parseHistorySeries({ "sensor.a": "bad" }, "sensor.a")).toEqual([]);
    expect(
      parseHistorySeries(
        {
          "sensor.a": [
            { lu: "", last_changed: "2023-11-14T22:15:00Z", s: undefined, state: "25" },
            { lu: "invalid", s: "99" },
          ],
        },
        "sensor.a",
      ),
    ).toEqual([{ t: Date.parse("2023-11-14T22:15:00Z"), v: 25 }]);

    expect(parseStatisticsSeries({ "sensor.a": "bad" }, "sensor.a")).toEqual([]);
    expect(
      parseStatisticsSeries(
        {
          "sensor.a": [
            null,
            { start: "", end: 1_700_000_000_000, mean: 30 },
            { start: 1_700_010_800_000, mean: 35 },
          ],
        },
        "sensor.a",
        Number.NaN,
      ),
    ).toEqual([
      { t: 1_700_000_000_000, v: 30 },
      { t: 1_700_010_800_000, v: 35, gapBefore: true },
    ]);

    // Downsampling: exact integer-before-division prevents dropping points[length - 2] (49 * (99/49) float drift).
    const driftPts: ChartPoint[] = Array.from({ length: 101 }, (_, i) => ({
      t: i * 1000,
      v: i === 99 ? 999 : i === 50 ? 1 : 40,
    }));
    const driftDown = downsampleSeries(driftPts, 50);
    expect(driftDown[0]).toEqual(driftPts[0]);
    expect(driftDown[driftDown.length - 1]).toEqual(driftPts[100]);
    expect(driftDown.some((p) => p.v === 999)).toBe(true);
    expect(driftDown.some((p) => p.v === 1)).toBe(true);
    expect(downsampleSeries(driftPts, Number.NaN)).toHaveLength(101);
    expect(downsampleSeries(driftPts, 1)).toHaveLength(101);
    // Multi-segment series with a short 2-point tail keeps the short segment intact without dropping points.
    const mixedSegs: ChartPoint[] = [
      ...driftPts,
      { t: 200_000, v: 55, gapBefore: true },
      { t: 201_000, v: 60 },
    ];
    const mixedDown = downsampleSeries(mixedSegs, 20);
    expect(mixedDown.slice(-2)).toEqual([
      { t: 200_000, v: 55, gapBefore: true },
      { t: 201_000, v: 60 },
    ]);
    expect(splitSeriesSegments([])).toEqual([]);

    // Non-finite guards for interpolation, binary search, SVG coords, peak detection, and formatters.
    const samplePts: ChartPoint[] = [
      { t: 1000, v: 20, gapBefore: true },
      { t: 2000, v: 30, gapAfter: true },
    ];
    expect(interpolateSeriesAtTimestamp(samplePts, Number.NaN)).toBeNull();
    expect(interpolateSeriesAtTimestamp(samplePts, 500, true)).toBeNull();
    expect(interpolateSeriesAtTimestamp(samplePts, 2500, true)).toBeNull();
    expect(findNearestPointIndex(samplePts, Number.NaN)).toBe(-1);
    expect(xForTime(Number.NaN, 0, 1000)).toBe(0);
    expect(yForValue(Number.NaN, { min: 0, max: 100, ticks: [0, 100] })).toBe(PLOT_H - PLOT_PAD_Y);
    expect(
      findSeriesPeak([
        { t: 1, v: Number.NaN },
        { t: 2, v: 18 },
        { t: 3, v: Number.POSITIVE_INFINITY },
      ]),
    ).toEqual({ t: 2, v: 18 });
    expect(findSeriesPeak([{ t: 1, v: Number.NaN }])).toBeNull();
    expect(formatChartValue("co2", -5, "en")).toBe("−5\u00a0ppm");
    expect(formatChartValue("humidity", 9.8, "en", undefined, "abs")).toBe("9.8\u00a0g/m³");
    expect(formatSignedChartDelta("temp", Number.NaN, "en")).toBe("—");
    expect(formatSignedChartDelta("temp", 1.5, "en")).toBe("+1.5\u00a0°C");
  });

  it("handles Y-axis edge domains, unit variants, envelope breaks, temp-delta zero-touch crossings, and X-axis fallbacks", () => {
    const meta = sampleMeta();
    expect(supportsRelativeHumidity(null)).toBe(false);
    expect(supportsAbsoluteHumidity(null)).toBe(false);
    expect(seriesForMetric("airflow", null)).toEqual([]);
    expect(seriesForMetric("airflow", sampleMeta({ found: false }))).toEqual([]);
    expect(resolveMetricDisplayUnit("temp", meta, undefined, "rh", "°F")).toBe("°F");
    expect(resolveMetricDisplayUnit("temp", meta, undefined, "rh", "   ")).toBe("°C");
    expect(statisticsUnitsForMetric("temp", null, undefined)).toBeUndefined();
    expect(statisticsUnitsForMetric("temp", meta, {})).toBeUndefined();
    expect(
      statisticsUnitsForMetric("co2", meta, {
        "sensor.living_co2": { state: "800", attributes: { unit_of_measurement: "ppm" } },
      }),
    ).toBeUndefined();
    expect(convertNativeToDisplayUnit("temp", Number.NaN, "°F")).toBeNaN();
    expect(convertNativeToDisplayUnit("temp", 20, "℉")).toBeCloseTo(68, 2);
    expect(convertNativeToDisplayUnit("co2", 800, "ppm")).toBe(800);
    expect(convertNativeToDisplayUnit("airflow", 40, "m³/h")).toBe(40);
    expect(convertNativeToDisplayUnit("thermal", 400, "W")).toBe(400);
    expect(
      resolveLiveEntityValue(
        "co2_extract_air",
        { "sensor.living_co2": { state: 123 as unknown as string } },
        meta,
      ),
    ).toEqual({ value: 123, unavailable: false });
    expect(thresholdForMetric("co2", sampleMeta({ co2_starting_point: Number.NaN }))).toBeNull();

    // Empty Y-domains for Kelvin, Unicode °F, L/s, and m³/min.
    expect(computeMultiSeriesYDomain("temp", {}, null, true, "K").ticks).toEqual([
      270, 280, 290, 300,
    ]);
    expect(computeMultiSeriesYDomain("temp", {}, null, true, "℉").min).toBe(30);
    expect(computeMultiSeriesYDomain("airflow", {}, null, true, "L/s").ticks).toEqual([
      0, 10, 20, 30,
    ]);
    expect(computeMultiSeriesYDomain("airflow", {}, null, true, "m³/min").ticks).toEqual([
      0, 0.5, 1, 1.5, 2,
    ]);

    // Non-finite points do not poison bounds or Y-domain; out-of-range HRV > 100 or negative CO2 never invert domain.
    const dirtyPts: ChartPoint[] = [
      { t: 1, v: Number.NaN, min: Number.NEGATIVE_INFINITY, max: Number.POSITIVE_INFINITY },
      { t: 2, v: 45, min: 40, max: 50 },
    ];
    expect(computeMultiSeriesBounds({ a: dirtyPts })).toEqual({ min: 40, max: 50 });
    const overHrv = computeMultiSeriesYDomain("hrv", {
      a: [
        { t: 1, v: 105 },
        { t: 2, v: 112 },
      ],
    });
    expect(overHrv.min).toBeLessThan(overHrv.max);
    expect(overHrv.max).toBeGreaterThanOrEqual(112);
    expect(overHrv.ticks.length).toBeGreaterThanOrEqual(2);

    const negCo2 = computeMultiSeriesYDomain("co2", {
      a: [
        { t: 1, v: -80 },
        { t: 2, v: -20 },
      ],
    });
    expect(negCo2.min).toBeLessThanOrEqual(-80);
    expect(negCo2.min).toBeLessThan(negCo2.max);

    // Flat line, L/s airflow minTop, and large dataset (no Math.min(...vals) call-stack overflow).
    const flatHrv = computeMultiSeriesYDomain("hrv", {
      a: [
        { t: 1, v: 100 },
        { t: 2, v: 100 },
      ],
    });
    expect(flatHrv.max).toBe(100);
    expect(flatHrv.min).toBeLessThan(100);

    const lpsDom = computeMultiSeriesYDomain("airflow", { a: [{ t: 1, v: 4 }] }, null, true, "L/s");
    expect(lpsDom.max).toBeGreaterThanOrEqual(12);

    const hugePts: ChartPoint[] = Array.from({ length: 20_000 }, (_, i) => ({
      t: i * 1000,
      v: 20 + (i % 5),
    }));
    const hugeDom = computeMultiSeriesYDomain("temp", { a: hugePts });
    expect(hugeDom.min).toBeLessThanOrEqual(20);
    expect(hugeDom.max).toBeGreaterThanOrEqual(24);

    // Mid-segment missing min/max splits envelope into disjoint closed polygons rather than bridging.
    const brokenEnv: ChartPoint[] = [
      { t: 1000, v: 40, min: 35, max: 45 },
      { t: 2000, v: 42, min: 38, max: 46 },
      { t: 3000, v: 43 },
      { t: 4000, v: 44, min: 40, max: 48 },
      { t: 5000, v: 45, min: 41, max: 49 },
    ];
    expect(
      buildMinMaxBandPath(brokenEnv, 1000, 5000, { min: 0, max: 60, ticks: [0, 30, 60] }).match(
        /Z/g,
      ),
    ).toHaveLength(2);

    // Temp delta polygons: disjoint multi-point spans do not clamp; exact zero-touch flips split cleanly without bowtie.
    const dom = { min: 0, max: 30, ticks: [0, 15, 30] };
    expect(
      buildTempDeltaPolygons(
        [
          { t: 1000, v: 20 },
          { t: 2000, v: 21 },
        ],
        [
          { t: 3000, v: 5 },
          { t: 4000, v: 6 },
        ],
        1000,
        4000,
        dom,
      ),
    ).toEqual({ gainPath: "", coolingPath: "", avgDelta: null, mode: "none" });

    // Exact zero-touch crossing: +5 -> 0 -> -5 produces separate gain & cooling polygons.
    const zeroTouch = buildTempDeltaPolygons(
      [
        { t: 1000, v: 25 },
        { t: 2000, v: 20 },
        { t: 3000, v: 15 },
      ],
      [
        { t: 1000, v: 20 },
        { t: 2000, v: 20 },
        { t: 3000, v: 20 },
      ],
      1000,
      3000,
      dom,
    );
    expect(zeroTouch.mode).toBe("mixed");
    expect(zeroTouch.gainPath.match(/Z/g)).toHaveLength(1);
    expect(zeroTouch.coolingPath.match(/Z/g)).toHaveLength(1);
    expect(Object.is(zeroTouch.avgDelta, 0)).toBe(true);

    // Starting at zero then going negative yields pure cooling polygon.
    const zeroStartCool = buildTempDeltaPolygons(
      [
        { t: 1000, v: 20 },
        { t: 2000, v: 15 },
      ],
      [
        { t: 1000, v: 20 },
        { t: 2000, v: 20 },
      ],
      1000,
      2000,
      dom,
    );
    expect(zeroStartCool.mode).toBe("cooling");
    expect(zeroStartCool.gainPath).toBe("");

    // Tiny delta within 0.2 deadband suppresses polygon shading cleanly.
    const flatDelta = buildTempDeltaPolygons(
      [
        { t: 1000, v: 20.0 },
        { t: 2000, v: 20.1 },
      ],
      [
        { t: 1000, v: 20.0 },
        { t: 2000, v: 20.0 },
      ],
      1000,
      2000,
      dom,
    );
    expect(flatDelta.mode).toBe("none");
    expect(flatDelta.avgDelta).toBe(0.1);

    // Outage in outdoor series at a supply timestamp flushes run cleanly; duplicate timestamps return none.
    const outdoorOutage = buildTempDeltaPolygons(
      [
        { t: 1000, v: 20 },
        { t: 2000, v: 21 },
        { t: 3000, v: 22 },
      ],
      [{ t: 1000, v: 10, gapAfter: true }],
      1000,
      3000,
      dom,
    );
    expect(outdoorOutage).toEqual({ gainPath: "", coolingPath: "", avgDelta: null, mode: "none" });
    expect(
      buildTempDeltaPolygons(
        [
          { t: 1000, v: 20 },
          { t: 1000, v: 21 },
        ],
        [{ t: 1000, v: 10 }],
        1000,
        2000,
        dom,
      ),
    ).toEqual({ gainPath: "", coolingPath: "", avgDelta: null, mode: "none" });

    // X-axis ticks: short 7d window (< 2 midnights) falls back to evenly spaced; <= 5 midnights uses stride=1; infinite bounds stay safe.
    const noon = new Date(2026, 11, 22, 12, 0, 0).getTime();
    const short7d = computeXAxisTicks(noon - 6 * 3_600_000, noon, "7d", "en");
    expect(short7d).toHaveLength(5);
    expect(short7d[0].align).toBe("start");
    const fourDay7d = computeXAxisTicks(noon - 4 * 86_400_000, noon, "7d", "en");
    expect(fourDay7d.length).toBeGreaterThanOrEqual(3);
    expect(computeXAxisTicks(0, Number.POSITIVE_INFINITY, "30d", "en")).toHaveLength(5);
    expect(computeMidnightMarkers(Number.NaN, noon, "24h", "en")).toEqual([]);
  });
});

describe("MeltemClimateChartCard Shadow DOM", () => {
  it("renders multi-series airflow/temp/CO2 charts, supports 7d statistics, unit switching, and scrubbing", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const t0 = nowMs - 3_600_000;
    const t1 = nowMs - 1_800_000;
    const wsCalls: Array<Record<string, unknown>> = [];

    const callWS = mockCallWS(async (msg) => {
      wsCalls.push(msg);
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        if (msg.scope === "house") {
          return sampleMeta({
            scope: "house",
            unit_key: null,
            name: "Whole-house ventilation",
            profile_label: "",
            humidity_starting_point: null,
            co2_starting_point: null,
            entities: {
              supply_air_flow: "sensor.gw_supply",
              extract_air_flow: "sensor.gw_extract",
            },
            live: { supply_air_flow: 80, extract_air_flow: 75 },
          });
        }
        return sampleMeta();
      }
      if (msg.type === "history/history_during_period") {
        const ids = (msg.entity_ids as string[]) ?? [];
        const res: Record<string, unknown[]> = {};
        for (const id of ids) {
          const base = id.includes("outdoor")
            ? 4
            : id.includes("supply_temp")
              ? 19
              : id.includes("extract_temp")
                ? 21.5
                : id.includes("co2")
                  ? 820
                  : 40;
          res[id] = [
            { s: String(base), lu: t0 / 1000 },
            { s: String(base + 5), lu: t1 / 1000 },
          ];
        }
        return res;
      }
      if (msg.type === "recorder/statistics_during_period") {
        const ids = (msg.statistic_ids as string[]) ?? [];
        const res: Record<string, unknown[]> = {};
        for (const id of ids) {
          res[id] = [
            { start: t0, mean: 780, min: 700, max: 850 },
            { start: t1, mean: 840, min: 760, max: 910 },
          ];
        }
        return res;
      }
      return {};
    });

    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", show_unit_selector: true },
      makeMockHass({ callWS }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });
    expect(el.shadowRoot?.querySelectorAll(".mc-tab")).toHaveLength(5);

    // Keyboard scrubbing displays tooltip and clears on Escape.
    const plotWrap = el.shadowRoot?.querySelector(".mc-plot-wrap") as HTMLElement;
    plotWrap.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-tooltip")).not.toBeNull();
    plotWrap.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    plotWrap.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    plotWrap.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", shiftKey: true, bubbles: true }),
    );
    plotWrap.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-tooltip")).toBeNull();

    // More-info drill-down dispatches hass-more-info for primary entity.
    const moreInfo = captureEvents<{ entityId: string }>(el, "hass-more-info");
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-icon-btn")?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_supply_flow"]);
    moreInfo.stop();

    // Switch to HRV Temps tab -> renders shaded temperature gain polygon.
    const tabs = Array.from(
      el.shadowRoot?.querySelectorAll(".mc-tab") ?? [],
    ) as HTMLButtonElement[];
    tabs[1].click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-swatch-area")).not.toBeNull();
    });

    // Switch to CO2 tab & 7d range -> calls recorder/statistics_during_period & draws threshold line.
    tabs[2].click();
    await el.updateComplete;
    const rangeBtns = Array.from(
      el.shadowRoot?.querySelectorAll(".mc-ranges .mv-seg-btn") ?? [],
    ) as HTMLButtonElement[];
    rangeBtns[2].click();
    await vi.waitFor(() => {
      expect(wsCalls.some((c) => c.type === "recorder/statistics_during_period")).toBe(true);
      expect(el.shadowRoot?.textContent).toContain("800 ppm");
    });

    // Switch unit dropdown to whole house -> falls back to airflow tab.
    const sel = el.shadowRoot?.querySelector(".mc-unit-select") as HTMLSelectElement;
    sel.value = "__house__";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".mc-tab")).toHaveLength(0);
    });

    // Switch dropdown back to specific room, exercise Humidity & HRV tabs + pointer scrubbing.
    const sel2 = el.shadowRoot?.querySelector(".mc-unit-select") as HTMLSelectElement;
    sel2.value = "slave_2";
    sel2.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".mc-tab")).toHaveLength(5);
    });
    const roomTabs = Array.from(
      el.shadowRoot?.querySelectorAll(".mc-tab") ?? [],
    ) as HTMLButtonElement[];
    roomTabs[3].click(); // Humidity tab (shows threshold line)
    await vi.waitFor(() => {
      expect(el.shadowRoot?.textContent).toContain("60%");
    });
    roomTabs[4].click(); // HRV tab
    await el.updateComplete;
    roomTabs[1].click(); // HRV Temps tab for ΔT tooltip
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-plot-wrap")).not.toBeNull();
    });

    const wrap = el.shadowRoot?.querySelector(".mc-plot-wrap") as HTMLElement;
    vi.spyOn(wrap, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 400,
      bottom: 168,
      width: 400,
      height: 168,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    wrap.dispatchEvent(new PointerEvent("pointerdown", { clientX: 60, buttons: 1, bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-tooltip")?.textContent).toContain("ΔT");
    wrap.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 340, pointerType: "mouse", bubbles: true }),
    );
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-tooltip")?.getAttribute("style")).toContain("right:");
    wrap.dispatchEvent(new PointerEvent("pointerleave", { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-tooltip")).toBeNull();

    // Verify hass getter and live state change tick + 7d min-max tooltip on single-series CO2 tab.
    roomTabs[2].click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-swatch-minmax")).not.toBeNull();
    });
    const wrapCo2 = el.shadowRoot?.querySelector(".mc-plot-wrap") as HTMLElement;
    wrapCo2.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-tt-meta")?.textContent).toContain("ppm");

    const nextHass = makeMockHass({ states: { "sensor.living_co2": { state: "910" } }, callWS });
    el.hass = nextHass;
    expect(el.hass).toBe(nextHass);
  });

  it("renders loading skeleton, initial meta error with retry, no-metrics state, and default config options", async () => {
    let resolveMeta!: (val: ClimateHistoryMetaPayload) => void;
    let mode: "pending" | "meta_err" | "no_metrics" = "pending";
    const callWS = mockCallWS(async (msg) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        if (mode === "pending") {
          return await new Promise<ClimateHistoryMetaPayload>((r) => {
            resolveMeta = r;
          });
        }
        if (mode === "meta_err") {
          throw new Error("Gateway unreachable");
        }
        return sampleMeta({ entities: {}, live: {} });
      }
      return {};
    });

    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      {
        scope: "room",
        entity: "sensor.living_co2",
        default_metric: "co2",
        default_range: "6h",
        show_header: false,
      },
      makeMockHass({ callWS }),
    );
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-skeleton")).not.toBeNull();

    // Resolve with no enabled metrics -> calm no_metrics empty state.
    resolveMeta(sampleMeta({ entities: {}, live: {} }));
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
    expect(el.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    el.remove();

    // Initial meta error -> error box + retry recovers.
    mode = "meta_err";
    const el2 = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2" },
      makeMockHass({ callWS }),
    );
    await vi.waitFor(() => {
      expect(el2.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    mode = "no_metrics";
    el2.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(el2.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
  });

  it("handles recorder_unavailable, generic series errors with retry, and not-found states", async () => {
    let mode: "recorder_missing" | "ws_error" | "not_found" | "ok" = "recorder_missing";
    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", language: "de" },
      makeMockHass({
        language: "de",
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") {
            return mode === "not_found"
              ? sampleMeta({ found: false })
              : sampleMeta({ available: false });
          }
          if (mode === "recorder_missing") {
            throw { code: "unknown_command", message: "Unknown command" };
          }
          if (mode === "ws_error") {
            throw new Error("Database busy");
          }
          return {};
        },
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.textContent).toContain("Recorder");
    });
    // Unit unavailable alert banner is visible.
    expect(el.shadowRoot?.querySelector(".mv-alert-row")).not.toBeNull();

    // Generic error + retry button recovers to empty plot.
    mode = "ws_error";
    const rangeBtns = Array.from(
      el.shadowRoot?.querySelectorAll(".mc-ranges .mv-seg-btn") ?? [],
    ) as HTMLButtonElement[];
    rangeBtns[0].click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    mode = "ok";
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-empty-plot")).not.toBeNull();
    });

    // Not found state renders calm empty state.
    mode = "not_found";
    el.setConfig({ unit: "missing", language: "en" });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
  });

  it("does not storm Recorder WS on repeated meta pushes when series is empty and renders single-point paths", async () => {
    let historyCalls = 0;
    const { hass, push } = makeSubHass(sampleMeta(), {
      callWS: async () => {
        historyCalls += 1;
        return {};
      },
    });
    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", language: "en" },
      hass,
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-empty-plot")).not.toBeNull();
    });
    expect(historyCalls).toBe(1);

    // Subsequent coordinator WS pushes with unchanged entities must not re-fetch empty history.
    push(sampleMeta({ server_now_utc: "2026-12-22T20:01:00Z" }));
    await el.updateComplete;
    expect(historyCalls).toBe(1);

    // Changing default_metric/default_range on an already loaded card triggers a new fetch.
    el.setConfig({ unit: "slave_2", language: "en", default_metric: "temp", default_range: "6h" });
    await vi.waitFor(() => expect(historyCalls).toBe(2));

    // Blur and pointercancel clear crosshair hover cleanly.
    const singleEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      {
        unit: "slave_2",
        language: "en",
        compact_title: true,
        show_profile_badge: false,
      },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return sampleMeta();
          return {
            "sensor.living_supply_flow": [{ s: "40", lu: 1_766_430_000 }],
            "sensor.living_extract_flow": [{ s: "40", lu: 1_766_430_000 }],
          };
        },
      }),
    );
    await vi.waitFor(() => {
      expect(singleEl.shadowRoot?.querySelector(".mc-plot-wrap")).not.toBeNull();
    });
    expect(singleEl.shadowRoot?.querySelector(".mv-card-title")?.textContent).toContain("History");
    expect(singleEl.shadowRoot?.querySelector(".mv-card-header .mv-chip")).toBeNull();
    expect(singleEl.shadowRoot?.querySelector(".mc-y-unit")?.textContent).toBe("m³/h");
    // Balanced extract line renders dashed so overlapping supply & extract stay distinct
    expect(singleEl.shadowRoot?.querySelector(".mc-swatch-line.is-dashed")).not.toBeNull();
    const plot = singleEl.shadowRoot?.querySelector(".mc-plot-wrap") as HTMLElement;
    plot.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await singleEl.updateComplete;
    expect(singleEl.shadowRoot?.querySelector(".mc-tooltip")).not.toBeNull();
    plot.dispatchEvent(new Event("pointercancel"));
    await singleEl.updateComplete;
    expect(singleEl.shadowRoot?.querySelector(".mc-tooltip")).toBeNull();
    plot.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await singleEl.updateComplete;
    plot.dispatchEvent(new Event("blur"));
    await singleEl.updateComplete;
    expect(singleEl.shadowRoot?.querySelector(".mc-tooltip")).toBeNull();
  });

  it("recovers cleanly after disconnecting mid-fetch and ignores out-of-order responses", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const deferredHistory: Array<(val: Record<string, unknown>) => void> = [];
    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        return sampleMeta();
      }
      if (msg.type === "history/history_during_period") {
        return await new Promise<Record<string, unknown>>((resolve) => {
          deferredHistory.push(resolve);
        });
      }
      return {};
    });

    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2" },
      makeMockHass({ callWS }),
    );
    await vi.waitFor(() => expect(deferredHistory).toHaveLength(1));

    // Disconnect while first history fetch is still in flight.
    el.remove();
    // Resolve stale in-flight response after disconnect (must be discarded).
    deferredHistory[0]({
      "sensor.living_supply_flow": [{ s: "10", lu: (nowMs - 3_600_000) / 1000 }],
    });
    await Promise.resolve();

    // Reconnect: must re-fetch rather than staying stuck empty!
    document.body.appendChild(el);
    await vi.waitFor(() => expect(deferredHistory).toHaveLength(2));
    deferredHistory[1]({
      "sensor.living_supply_flow": [
        { s: "40", lu: (nowMs - 3_600_000) / 1000 },
        { s: "45", lu: (nowMs - 1_800_000) / 1000 },
      ],
      "sensor.living_extract_flow": [
        { s: "40", lu: (nowMs - 3_600_000) / 1000 },
        { s: "45", lu: (nowMs - 1_800_000) / 1000 },
      ],
    });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });

    // Out-of-order response race: switch to 6h then back to 24h; slow 6h reply resolves AFTER 24h.
    const rangeBtns = Array.from(
      el.shadowRoot?.querySelectorAll(".mc-ranges .mv-seg-btn") ?? [],
    ) as HTMLButtonElement[];
    rangeBtns[0].click(); // 6h -> deferredHistory[2]
    await vi.waitFor(() => expect(deferredHistory).toHaveLength(3));
    rangeBtns[1].click(); // 24h -> deferredHistory[3] (already fetched, wait: force new via temp tab!)
    const tabs = Array.from(
      el.shadowRoot?.querySelectorAll(".mc-tab") ?? [],
    ) as HTMLButtonElement[];
    tabs[1].click(); // temp 24h -> deferredHistory[3]
    await vi.waitFor(() => expect(deferredHistory).toHaveLength(4));

    // Resolve temp (latest) FIRST, then stale airflow 6h SECOND.
    deferredHistory[3]({
      "sensor.living_extract_temp": [
        { s: "21.5", lu: (nowMs - 3_600_000) / 1000 },
        { s: "22.0", lu: (nowMs - 1_800_000) / 1000 },
      ],
    });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent).toBe("°C");
    });
    deferredHistory[2]({
      "sensor.living_supply_flow": [{ s: "99", lu: (nowMs - 1_800_000) / 1000 }],
    });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent).toBe("°C");
    expect(el.shadowRoot?.querySelector(".mc-span-text")?.textContent).toContain("°C");
  });

  it("keeps select value, shows loading state, clears stale errors, and surfaces post-load WS errors on unit switch", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const pendingMeta: {
      resolve?: (val: ClimateHistoryMetaPayload) => void;
      reject?: (e: Error) => void;
    } = {};
    let switchMode: "ok" | "defer" | "fail" = "ok";

    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        if (msg.unit === "slave_3") {
          if (switchMode === "defer") {
            return await new Promise<ClimateHistoryMetaPayload>((resolve, reject) => {
              pendingMeta.resolve = resolve;
              pendingMeta.reject = reject;
            });
          }
          if (switchMode === "fail") {
            throw new Error("Slave 3 metadata failed");
          }
          return sampleMeta({
            unit_key: "slave_3",
            name: "Bath",
            profile_label: "M-WRG-S",
            entities: {
              supply_air_flow: "sensor.bath_supply_flow",
              extract_air_flow: "sensor.bath_extract_flow",
            },
            live: { supply_air_flow: 30, extract_air_flow: 30 },
          });
        }
        return sampleMeta();
      }
      return {
        "sensor.living_supply_flow": [{ s: "40", lu: (nowMs - 1_800_000) / 1000 }],
        "sensor.bath_supply_flow": [{ s: "30", lu: (nowMs - 1_800_000) / 1000 }],
      };
    });

    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", show_unit_selector: true },
      makeMockHass({ callWS }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });

    // Defer switching to slave_3 -> select must NOT snap back and plot must show skeleton (NOT empty state).
    switchMode = "defer";
    const sel = el.shadowRoot?.querySelector(".mc-unit-select") as HTMLSelectElement;
    sel.value = "slave_3";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    await el.updateComplete;
    expect(sel.value).toBe("slave_3");
    const skelStage = el.shadowRoot?.querySelector(".mc-skel-stage");
    expect(skelStage?.getAttribute("aria-busy")).toBe("true");
    expect(skelStage?.getAttribute("aria-label")).toBe("Loading…");
    expect(el.shadowRoot?.querySelector(".mc-skel-plot")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".mc-empty-plot")).toBeNull();

    // Reject target switch -> post-load WS error banner appears, no misleading empty-data box, and Retry recovers!
    pendingMeta.reject?.(new Error("Slave 3 metadata failed"));
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Slave 3 metadata failed",
      );
    });
    expect(sel.value).toBe("slave_3");
    expect(el.shadowRoot?.querySelector(".mc-empty-plot")).toBeNull();

    switchMode = "ok";
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });
  });

  it("preserves user tab/range on unrelated setConfig updates, normalizes YAML params, and falls back unsupported metrics", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const metaCalls: Array<Record<string, unknown>> = [];
    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        metaCalls.push(msg);
        return sampleMeta({
          unit_key: "2",
          entities: {
            supply_air_flow: "sensor.u2_supply",
            extract_air_flow: "sensor.u2_extract",
            exhaust_temperature: "sensor.u2_exhaust",
          },
          live: { supply_air_flow: 40, extract_air_flow: 40, exhaust_temperature: 10 },
        });
      }
      return {
        "sensor.u2_supply": [{ s: "40", lu: (nowMs - 1_800_000) / 1000 }],
        "sensor.u2_exhaust": [{ s: "10", lu: (nowMs - 1_800_000) / 1000 }],
      };
    });

    // Numeric YAML unit + invalid scope should normalize cleanly.
    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      {
        scope: "invalid" as unknown as "room",
        unit: 2 as unknown as string,
        default_metric: "airflow",
        default_range: "24h",
        show_unit_selector: true,
      },
      makeMockHass({ callWS }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });
    expect(metaCalls[0].unit).toBe("2");
    expect(metaCalls[0].scope).toBeUndefined();

    // User selects temp tab & 6h range.
    const tabs = Array.from(
      el.shadowRoot?.querySelectorAll(".mc-tab") ?? [],
    ) as HTMLButtonElement[];
    tabs[1].click();
    const rangeBtns = Array.from(
      el.shadowRoot?.querySelectorAll(".mc-ranges .mv-seg-btn") ?? [],
    ) as HTMLButtonElement[];
    rangeBtns[0].click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent).toBe("°C");
    });

    // Unrelated config change (show_header) must NOT reset user's temp + 6h choice.
    el.setConfig({
      unit: "2",
      default_metric: "airflow",
      default_range: "24h",
      show_header: false,
      show_unit_selector: true,
    });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent).toBe("°C");
    expect(rangeBtns[0].getAttribute("aria-pressed")).toBe("true");

    // Changing default_metric to unsupported "co2" on !targetChanged falls back to avail[0] ("airflow").
    el.setConfig({
      unit: "2",
      default_metric: "co2",
      default_range: "24h",
      show_header: false,
    });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent).toBe("m³/h");
    });
  });

  it("handles imperial units, 7d multi-series bounds, gap tooltips, and visibility refresh", async () => {
    vi.useFakeTimers();
    try {
      const baseNow = Date.parse("2026-12-22T20:00:00Z");
      vi.setSystemTime(baseNow);
      const wsCalls: Array<Record<string, unknown>> = [];
      const callWS = vi.fn(async (msg: Record<string, unknown>) => {
        wsCalls.push(msg);
        if (msg.type === "meltem_ventilation/climate_history_meta") {
          return sampleMeta({ server_now_utc: "2026-12-22T20:00:00Z" });
        }
        if (msg.type === "recorder/statistics_during_period") {
          return {
            "sensor.living_supply_flow": [
              { start: baseNow - 7_200_000, mean: 24, min: 0, max: 60 },
              { start: baseNow - 3_600_000, mean: 26, min: 0, max: 58 },
            ],
            "sensor.living_extract_flow": [
              { start: baseNow - 7_200_000, mean: 23, min: 0, max: 59 },
              { start: baseNow - 3_600_000, mean: 25, min: 0, max: 57 },
            ],
          };
        }
        // History with partial outdoor span + outage gap on extract temp
        return {
          "sensor.living_extract_temp": [
            { s: "70.0", lu: (baseNow - 7_200_000) / 1000 },
            { s: "unavailable", lu: (baseNow - 5_400_000) / 1000 },
            { s: "72.0", lu: (baseNow - 1_800_000) / 1000 },
          ],
          "sensor.living_supply_temp": [
            { s: "66.0", lu: (baseNow - 7_200_000) / 1000 },
            { s: "68.0", lu: (baseNow - 1_800_000) / 1000 },
          ],
          "sensor.living_outdoor_temp": [{ s: "40.0", lu: (baseNow - 1_800_000) / 1000 }],
        };
      });

      const el = mountCard<MeltemClimateChartCard>(
        "mv-test-climate-chart-card",
        { unit: "slave_2", default_metric: "temp" },
        makeMockHass({
          states: {
            "sensor.living_extract_temp": {
              state: "72.5",
              attributes: { unit_of_measurement: "°F" },
            },
            "sensor.living_supply_temp": {
              state: "68.4",
              attributes: { unit_of_measurement: "°F" },
            },
            "sensor.living_outdoor_temp": {
              state: "41.0",
              attributes: { unit_of_measurement: "°F" },
            },
            "sensor.living_supply_flow": {
              state: "25",
              attributes: { unit_of_measurement: "ft³/min" },
            },
            "sensor.living_extract_flow": {
              state: "24",
              attributes: { unit_of_measurement: "ft³/min" },
            },
          },
          callWS,
        }),
      );
      await vi.waitFor(() => {
        expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
      });

      // °F unit shown on Y-axis and span text.
      expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent).toBe("°F");
      expect(el.shadowRoot?.querySelector(".mc-span-text")?.textContent).toContain("°F");

      // Hovering at first point (outside outdoor_temp span) shows — for Outdoor & omits ΔT.
      const plotWrap = el.shadowRoot?.querySelector(".mc-plot-wrap") as HTMLElement;
      plotWrap.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
      await el.updateComplete;
      const ttText = el.shadowRoot?.querySelector(".mc-tooltip")?.textContent ?? "";
      expect(ttText).toContain("70.0\u00a0°F");
      expect(ttText).toContain("—");
      expect(ttText).not.toContain("ΔT");

      // Switch to airflow 7d -> passes units: { volume_flow_rate: "ft³/min" } and ignores hidden min/max spikes!
      const tabs = Array.from(
        el.shadowRoot?.querySelectorAll(".mc-tab") ?? [],
      ) as HTMLButtonElement[];
      tabs[0].click();
      const rangeBtns = Array.from(
        el.shadowRoot?.querySelectorAll(".mc-ranges .mv-seg-btn") ?? [],
      ) as HTMLButtonElement[];
      rangeBtns[2].click();
      await vi.waitFor(() => {
        expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent).toBe("ft³/min");
      });
      const statCall = wsCalls.find((c) => c.type === "recorder/statistics_during_period");
      expect(statCall?.units).toEqual({ volume_flow_rate: "ft³/min" });
      // Toolbar span reflects rendered means (23–26 ft³/min), NOT hidden 0–60 extremes.
      const span = el.shadowRoot?.querySelector(".mc-span-text")?.textContent ?? "";
      expect(span).toContain("23\u00a0ft³/min");
      expect(span).toContain("26\u00a0ft³/min");
      expect(span).not.toContain("60\u00a0ft³/min");

      // Visibility refresh ignores < 60s returns and fires when returning visible after >= 60s.
      const beforeShortVisCalls = wsCalls.length;
      vi.advanceTimersByTime(10_000);
      Object.defineProperty(document, "hidden", { value: false, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
      expect(wsCalls.length).toBe(beforeShortVisCalls);

      const beforeVisCalls = wsCalls.length;
      vi.advanceTimersByTime(65_000);
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.waitFor(() => expect(wsCalls.length).toBeGreaterThan(beforeVisCalls));

      const beforePollCalls = wsCalls.length;
      vi.advanceTimersByTime(HISTORY_REFRESH_MS);
      await vi.waitFor(() => expect(wsCalls.length).toBeGreaterThan(beforePollCalls));
      el.remove();
    } finally {
      vi.useRealTimers();
    }
  });

  it("supports touch scrubbing with outside-tap dismiss and dynamic tooltip clamping", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        return sampleMeta();
      }
      return {
        "sensor.living_supply_flow": [
          { s: "35", lu: (nowMs - 22 * 3_600_000) / 1000 },
          { s: "40", lu: (nowMs - 14 * 3_600_000) / 1000 },
          { s: "45", lu: (nowMs - 2 * 3_600_000) / 1000 },
        ],
        "sensor.living_extract_flow": [
          { s: "30", lu: (nowMs - 22 * 3_600_000) / 1000 },
          { s: "35", lu: (nowMs - 14 * 3_600_000) / 1000 },
          { s: "40", lu: (nowMs - 2 * 3_600_000) / 1000 },
        ],
      };
    });

    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", language: "en" },
      makeMockHass({ callWS }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-plot-wrap")).not.toBeNull();
    });

    const wrap = el.shadowRoot?.querySelector(".mc-plot-wrap") as HTMLElement;
    vi.spyOn(wrap, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 260,
      bottom: 168,
      width: 260,
      height: 168,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Touch tap opens tooltip; touch pointerleave & blur must NOT dismiss it.
    wrap.dispatchEvent(
      new PointerEvent("pointerdown", { clientX: 110, pointerType: "touch", bubbles: true }),
    );
    await el.updateComplete;
    const tip = el.shadowRoot?.querySelector<HTMLElement>(".mc-tooltip");
    expect(tip).not.toBeNull();
    // Simulate rendered tooltip width = 210px on 260px plot and trigger resize clamping.
    if (tip) {
      vi.spyOn(tip, "getBoundingClientRect").mockReturnValue({
        left: 0,
        top: 0,
        right: 210,
        bottom: 60,
        width: 210,
        height: 60,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
    }
    window.dispatchEvent(new Event("resize"));
    expect(tip?.style.left).toBe("46px");

    wrap.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", bubbles: true }));
    wrap.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "touch", bubbles: true }));
    wrap.dispatchEvent(new Event("blur"));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-tooltip")).not.toBeNull();

    // Dragging touch to right side keeps tooltip pinned after pointerup and clamps right offset.
    wrap.dispatchEvent(
      new PointerEvent("pointerdown", {
        clientX: 110,
        pointerType: "touch",
        buttons: 1,
        bubbles: true,
      }),
    );
    wrap.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 245,
        pointerType: "touch",
        buttons: 1,
        bubbles: true,
      }),
    );
    wrap.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", bubbles: true }));
    await el.updateComplete;
    const tipRight = el.shadowRoot?.querySelector<HTMLElement>(".mc-tooltip");
    expect(tipRight).not.toBeNull();
    if (tipRight) {
      vi.spyOn(tipRight, "getBoundingClientRect").mockReturnValue({
        left: 0,
        top: 0,
        right: 210,
        bottom: 60,
        width: 210,
        height: 60,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      window.dispatchEvent(new Event("resize"));
      expect(tipRight.style.right).toMatch(/^\d+px$/);
    }

    // Second tap on same pinned point toggles tooltip off on pointerup.
    wrap.dispatchEvent(
      new PointerEvent("pointerdown", { clientX: 245, pointerType: "touch", bubbles: true }),
    );
    wrap.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-tooltip")).toBeNull();

    // Outside pointerdown dismisses touch-pinned tooltip cleanly.
    wrap.dispatchEvent(
      new PointerEvent("pointerdown", { clientX: 110, pointerType: "touch", bubbles: true }),
    );
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-tooltip")).not.toBeNull();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-tooltip")).toBeNull();
  });

  it("implements WAI-ARIA tabs, interactive plot role, sr-live extraLine, contextual tooltips, and zero-CLS stale switching", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    let deferTemp = false;
    let resolveTemp!: (val: Record<string, unknown>) => void;

    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        return sampleMeta();
      }
      const ids = (msg.entity_ids as string[]) ?? [];
      if (deferTemp && ids.some((id) => id.includes("temp"))) {
        return await new Promise<Record<string, unknown>>((resolve) => {
          resolveTemp = resolve;
        });
      }
      return {
        "sensor.living_supply_flow": [
          { s: "40", lu: (nowMs - 3_600_000) / 1000 },
          { s: "45", lu: (nowMs - 1_800_000) / 1000 },
        ],
        "sensor.living_extract_flow": [
          { s: "35", lu: (nowMs - 3_600_000) / 1000 },
          { s: "40", lu: (nowMs - 1_800_000) / 1000 },
        ],
        "sensor.living_extract_temp": [
          { s: "21.0", lu: (nowMs - 3_600_000) / 1000 },
          { s: "21.8", lu: (nowMs - 1_800_000) / 1000 },
        ],
        "sensor.living_supply_temp": [
          { s: "19.0", lu: (nowMs - 3_600_000) / 1000 },
          { s: "19.6", lu: (nowMs - 1_800_000) / 1000 },
        ],
        "sensor.living_outdoor_temp": [
          { s: "4.0", lu: (nowMs - 3_600_000) / 1000 },
          { s: "4.5", lu: (nowMs - 1_800_000) / 1000 },
        ],
        "sensor.living_co2": [
          { s: "780", lu: (nowMs - 3_600_000) / 1000 },
          { s: "840", lu: (nowMs - 1_800_000) / 1000 },
        ],
      };
    });

    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", language: "en" },
      makeMockHass({ callWS }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });

    // Complete tablist/tab/tabpanel semantics + roving tabindex.
    const tablist = el.shadowRoot?.querySelector(".mc-tabs");
    expect(tablist?.getAttribute("role")).toBe("tablist");
    expect(tablist?.getAttribute("aria-label")).toBe("Chart metrics");
    const tabs = Array.from(el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mc-tab") ?? []);
    expect(tabs[0].id).toBe("mc-tab-airflow");
    expect(tabs[0].getAttribute("tabindex")).toBe("0");
    expect(tabs[0].getAttribute("aria-controls")).toBe("mc-tabpanel");
    expect(tabs[1].getAttribute("tabindex")).toBe("-1");
    const tabpanel = el.shadowRoot?.getElementById("mc-tabpanel");
    expect(tabpanel?.getAttribute("role")).toBe("tabpanel");
    expect(tabpanel?.getAttribute("aria-labelledby")).toBe("mc-tab-airflow");

    // Range group aria-label, interactive plot role, enriched aria-label, and sr-live gating.
    const rangeGroup = el.shadowRoot?.querySelector(".mc-ranges");
    expect(rangeGroup?.getAttribute("aria-label")).toBe("Time range");
    const plotWrap = el.shadowRoot?.querySelector(".mc-plot-wrap") as HTMLElement;
    expect(plotWrap.getAttribute("role")).toBe("application");
    expect(plotWrap.getAttribute("aria-roledescription")).toBe("interactive chart");
    expect(plotWrap.getAttribute("aria-label")).toContain("Living room");
    expect(plotWrap.getAttribute("aria-label")).toContain("35\u00a0m³/h");

    // Mouse pointermove does NOT flood sr-live; keyboard navigation DOES announce values + Balance extraLine.
    vi.spyOn(plotWrap, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 400,
      bottom: 168,
      width: 400,
      height: 168,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    plotWrap.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 200, pointerType: "mouse", bubbles: true }),
    );
    await el.updateComplete;
    const srLive = el.shadowRoot?.querySelector('.mv-sr-only[aria-live="polite"]');
    expect(srLive?.getAttribute("aria-atomic")).toBe("true");
    expect(srLive?.textContent?.trim()).toBe("");

    plotWrap.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await el.updateComplete;
    expect(srLive?.textContent).toContain("Balance");
    expect(srLive?.textContent).toContain("+5\u00a0m³/h");

    // ArrowRight on active tab switches to Temps, keeping previous chart dimmed under .is-stale (zero CLS).
    deferTemp = true;
    tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-chart-stage.is-stale")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".mc-skel-plot")).toBeNull();
    expect(el.shadowRoot?.querySelector(".mc-chart-stage")?.getAttribute("aria-busy")).toBe("true");
    expect(el.shadowRoot?.getElementById("mc-tabpanel")?.getAttribute("aria-labelledby")).toBe(
      "mc-tab-temp",
    );

    resolveTemp({
      "sensor.living_extract_temp": [
        { s: "21.0", lu: (nowMs - 3_600_000) / 1000 },
        { s: "21.8", lu: (nowMs - 1_800_000) / 1000 },
      ],
      "sensor.living_supply_temp": [
        { s: "19.0", lu: (nowMs - 3_600_000) / 1000 },
        { s: "19.6", lu: (nowMs - 1_800_000) / 1000 },
      ],
      "sensor.living_outdoor_temp": [
        { s: "4.0", lu: (nowMs - 3_600_000) / 1000 },
        { s: "4.5", lu: (nowMs - 1_800_000) / 1000 },
      ],
    });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-chart-stage.is-stale")).toBeNull();
      expect(el.shadowRoot?.querySelector(".mc-swatch-area")).not.toBeNull();
    });

    // Contextual legend tooltip label (not generic "Info").
    const tempGainTip = el.shadowRoot?.querySelector(".mc-legend mv-tooltip");
    expect(tempGainTip?.getAttribute("label")).toBe("Info about temperature gain");

    // Home / End / ArrowLeft tab navigation.
    deferTemp = false;
    tabs[1].dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    await el.updateComplete;
    expect(tabs[4].getAttribute("aria-selected")).toBe("true");
    tabs[4].dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    await el.updateComplete;
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    await el.updateComplete;
    expect(tabs[4].getAttribute("aria-selected")).toBe("true");

    // CO2 tab: threshold shown ONLY in legend when data exists, not duplicated in toolbar; tooltip has contextual label.
    tabs[2].click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-legend mv-tooltip")).not.toBeNull();
    });
    expect(el.shadowRoot?.querySelector(".mc-toolbar .mc-threshold-text")).toBeNull();
    expect(el.shadowRoot?.querySelector(".mc-legend mv-tooltip")?.getAttribute("label")).toBe(
      "Info about CO₂ starting point",
    );
  });

  it("handles house-unavailable copy, recovery selector on not_found, non-duplicate threshold, quarter X labels, and plain-unit 7d color", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    let mode: "not_found" | "house_offline" | "plain_7d" | "co2_empty" = "not_found";

    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        if (mode === "not_found") {
          return sampleMeta({ found: false, unit_key: null, name: "" });
        }
        if (mode === "house_offline") {
          return sampleMeta({
            scope: "house",
            unit_key: null,
            name: "Whole-house ventilation",
            available: false,
            entities: {
              supply_air_flow: "sensor.gw_supply",
              extract_air_flow: "sensor.gw_extract",
            },
            live: { supply_air_flow: null, extract_air_flow: null },
          });
        }
        if (mode === "plain_7d") {
          return sampleMeta({
            unit_key: "slave_3",
            name: "Bath",
            profile_label: "M-WRG-S",
            entities: {
              exhaust_temperature: "sensor.bath_exhaust_temp",
            },
            live: { exhaust_temperature: 11.2 },
          });
        }
        return sampleMeta({
          entities: { co2_extract_air: "sensor.living_co2" },
          live: { co2_extract_air: 810 },
        });
      }
      if (msg.type === "recorder/statistics_during_period") {
        return {
          "sensor.bath_exhaust_temp": [
            { start: nowMs - 7_200_000, mean: 10.5, min: 9.8, max: 11.2 },
            { start: nowMs - 3_600_000, mean: 11.0, min: 10.4, max: 11.6 },
          ],
        };
      }
      return {};
    });

    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "deleted_unit", show_unit_selector: true, language: "en" },
      makeMockHass({ callWS }),
    );

    // not_found with show_unit_selector still renders the dropdown so the user can recover.
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
    const recoverySel = el.shadowRoot?.querySelector<HTMLSelectElement>(".mc-unit-select");
    expect(recoverySel).not.toBeNull();

    // Recover to offline whole-house -> shows house-specific unavailable alert.
    mode = "house_offline";
    if (recoverySel) {
      recoverySel.value = "__house__";
      recoverySel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-alert-row-title")?.textContent).toContain(
        "All units are currently unavailable",
      );
    });

    // Plain M-WRG-S 7d exhaust temperature derives min-max band color from exhaust series (not orange).
    mode = "plain_7d";
    el.setConfig({ unit: "slave_3", default_metric: "temp", default_range: "7d", language: "en" });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-swatch-minmax")).not.toBeNull();
    });
    const stageStyle = el.shadowRoot?.querySelector(".mc-chart-stage")?.getAttribute("style") ?? "";
    expect(stageStyle).toContain("--mc-minmax-color:var(--mc-color-exhaust");
    expect(el.shadowRoot?.querySelectorAll(".mc-x-lbl.is-quarter").length).toBeGreaterThanOrEqual(
      1,
    );

    // When CO2 has no plotted points (no legend), toolbar displays threshold text.
    mode = "co2_empty";
    el.setConfig({ unit: "slave_2", default_metric: "co2", default_range: "24h", language: "en" });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-empty-plot")).not.toBeNull();
    });
    expect(el.shadowRoot?.querySelector(".mc-toolbar .mc-threshold-text")?.textContent).toContain(
      "800 ppm",
    );
  });

  it("supports interactive legend toggles, 30d range, VOC tab, manual threshold hint, docked mobile scrub, wide unit pills, and external chart-sync", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const wsCalls: Array<Record<string, unknown>> = [];
    const vocMeta = sampleMeta({
      operation_mode: "manual",
      entities: {
        ...sampleMeta().entities,
        voc_supply_air: "sensor.living_voc_supply",
        voc_extract_air: "sensor.living_voc_extract",
      },
      live: {
        ...sampleMeta().live,
        voc_supply_air: 380,
        voc_extract_air: 410,
      },
    });
    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      {
        unit: "slave_2",
        default_metric: "temp",
        default_range: "24h",
        show_unit_selector: true,
        language: "en",
      },
      makeMockHass({
        callWS: async (msg) => {
          wsCalls.push(msg);
          if (msg.type === "meltem_ventilation/climate_history_meta") {
            return msg.unit === "slave_3"
              ? { ...vocMeta, unit_key: "slave_3", name: "Bath" }
              : vocMeta;
          }
          if (msg.type === "recorder/statistics_during_period") {
            return {
              "sensor.living_voc_supply": [
                { start: nowMs - 2 * 86_400_000, mean: 320, min: 250, max: 400 },
                { start: nowMs - 86_400_000, mean: 380, min: 300, max: 460 },
              ],
            };
          }
          return {
            "sensor.living_extract_temp": [
              { s: "21.2", lu: (nowMs - 6 * 3_600_000) / 1000 },
              { s: "21.8", lu: nowMs / 1000 },
            ],
            "sensor.living_supply_temp": [
              { s: "19.2", lu: (nowMs - 6 * 3_600_000) / 1000 },
              { s: "19.6", lu: nowMs / 1000 },
            ],
            "sensor.living_outdoor_temp": [
              { s: "4.0", lu: (nowMs - 6 * 3_600_000) / 1000 },
              { s: "7.4", lu: nowMs / 1000 },
            ],
            "sensor.living_exhaust_temp": [
              { s: "7.2", lu: (nowMs - 6 * 3_600_000) / 1000 },
              { s: "9.8", lu: nowMs / 1000 },
            ],
            "sensor.living_co2": [
              { s: "620", lu: (nowMs - 6 * 3_600_000) / 1000 },
              { s: "840", lu: nowMs / 1000 },
            ],
            "sensor.living_voc_supply": [
              { s: "320", lu: (nowMs - 6 * 3_600_000) / 1000 },
              { s: "380", lu: nowMs / 1000 },
            ],
          };
        },
      }),
      { clientWidth: 860 },
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });

    // Wide card with <= 4 units renders 1-click unit segmented pills and stable title.
    expect(el.shadowRoot?.querySelector(".mc-unit-pills")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".mc-tabs")?.getAttribute("data-count")).toBe("6");
    // Multi-series temp summary surfaces avg ΔT + Room span instead of pooled outdoor..room range.
    const summaryRow = el.shadowRoot?.querySelector(".mc-summary-row")?.textContent ?? "";
    expect(summaryRow).toContain("Avg ΔT");
    expect(summaryRow).toContain("Room");

    // Interactive legend toggle hides Outdoor & rescales Y-axis tightly around indoor temps.
    const legBtns = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mc-leg-btn") ?? [],
    );
    expect(legBtns.length).toBe(4);
    legBtns[2].click(); // Outdoor
    legBtns[3].click(); // Exhaust
    await el.updateComplete;
    expect(legBtns[2].classList.contains("is-hidden")).toBe(true);
    const yTicks = Array.from(el.shadowRoot?.querySelectorAll(".mc-y-tick") ?? []).map((n) =>
      Number(n.textContent?.trim()),
    );
    expect(Math.min(...yTicks)).toBeGreaterThanOrEqual(15);

    // Switch to CO2 -> manual operation_mode dims threshold badge (.is-inactive) & explains inactive state.
    el.shadowRoot?.getElementById("mc-tab-co2")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-threshold-badge.is-inactive")).not.toBeNull();
    });

    // Switch to VOC + 30d -> requests daily statistics.
    el.shadowRoot?.getElementById("mc-tab-voc")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.getElementById("mc-tab-voc")?.getAttribute("aria-selected")).toBe(
        "true",
      );
    });
    const rangeBtns = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mc-ranges .mv-seg-btn") ?? [],
    );
    expect(rangeBtns).toHaveLength(4);
    rangeBtns[3].click(); // 30d
    await vi.waitFor(() => {
      expect(
        wsCalls.some((c) => c.type === "recorder/statistics_during_period" && c.period === "day"),
      ).toBe(true);
    });

    // External chart-sync event switches target unit.
    window.dispatchEvent(
      new CustomEvent(CLIMATE_CHART_SELECT_UNIT_EVENT, {
        detail: { unitKey: "slave_3", scroll: false },
      }),
    );
    await vi.waitFor(() => {
      expect(wsCalls.some((c) => c.unit === "slave_3")).toBe(true);
    });

    // Narrow card (< 480px) renders docked scrub readout above plot with dismiss button.
    const narrowEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      {
        unit: "slave_2",
        default_metric: "co2",
        show_header: false,
        show_unit_selector: true,
      },
      el.hass,
      { clientWidth: 360 },
    );
    await vi.waitFor(() => {
      expect(narrowEl.shadowRoot?.querySelector(".mc-plot-wrap")).not.toBeNull();
    });
    // show_header=false fallback puts unit selector in toolbar.
    expect(narrowEl.shadowRoot?.querySelector(".mc-toolbar .mc-unit-select")).not.toBeNull();
    const plot = narrowEl.shadowRoot?.querySelector<HTMLElement>(".mc-plot-wrap");
    plot?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await narrowEl.updateComplete;
    expect(narrowEl.shadowRoot?.querySelector(".mc-scrub-dock")).not.toBeNull();
    expect(narrowEl.shadowRoot?.querySelector(".mc-tooltip")).toBeNull();
  });

  it("supports house multi-room comparison and opt-in thermal power curves", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const t0 = nowMs - 7_200_000;
    const t1 = nowMs - 3_600_000;

    const houseCompareMeta = sampleMeta({
      scope: "house",
      unit_key: null,
      name: "Whole-house ventilation",
      profile_label: "",
      humidity_starting_point: null,
      co2_starting_point: null,
      entities: {
        supply_air_flow: "sensor.gw_supply",
        extract_air_flow: "sensor.gw_extract",
        heat_recovery_power: "sensor.gw_hrv_power",
        heat_loss_power: "sensor.gw_loss_power",
      },
      live: {
        supply_air_flow: 110,
        extract_air_flow: 110,
        heat_recovery_power: 420,
        heat_loss_power: 68,
      },
      compare_units: [
        {
          key: "slave_2",
          name: "Living room",
          available: true,
          entities: {
            extract_air_temperature: "sensor.living_temp",
            humidity_extract_air: "sensor.living_rh",
            absolute_humidity_extract_air: "sensor.living_abs_hum",
            co2_extract_air: "sensor.living_co2",
            heat_recovery_efficiency: "sensor.living_hrv",
          },
          live: {
            extract_air_temperature: 21.6,
            humidity_extract_air: 55,
            absolute_humidity_extract_air: 10.4,
            co2_extract_air: 840,
            heat_recovery_efficiency: 87.3,
          },
        },
        {
          key: "slave_3",
          name: "Bedroom",
          available: true,
          entities: {
            extract_air_temperature: "sensor.bed_temp",
            humidity_extract_air: "sensor.bed_rh",
            absolute_humidity_extract_air: "sensor.bed_abs_hum",
            heat_recovery_efficiency: "sensor.bed_hrv",
          },
          live: {
            extract_air_temperature: 19.4,
            humidity_extract_air: 51,
            absolute_humidity_extract_air: 8.6,
            heat_recovery_efficiency: 85.0,
          },
        },
        {
          key: "slave_4",
          name: "Office",
          available: true,
          entities: {
            extract_air_temperature: "sensor.office_temp",
            humidity_extract_air: "sensor.office_rh",
            co2_extract_air: "sensor.office_co2",
            voc_supply_air: "sensor.office_voc",
            heat_recovery_efficiency: "sensor.office_hrv",
          },
          live: {
            extract_air_temperature: 22.8,
            humidity_extract_air: 47,
            co2_extract_air: 1120,
            voc_supply_air: 430,
            heat_recovery_efficiency: 88.1,
          },
        },
      ],
    });

    const wsCalls: Array<Record<string, unknown>> = [];
    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { scope: "house", default_metric: "temp", show_unit_selector: true },
      makeMockHass({
        callWS: async (msg) => {
          wsCalls.push(msg);
          if (msg.type === "meltem_ventilation/climate_history_meta") {
            return houseCompareMeta;
          }
          if (msg.type === "history/history_during_period") {
            const ids = (msg.entity_ids as string[]) ?? [];
            const res: Record<string, unknown[]> = {};
            for (const id of ids) {
              const val = id.includes("office_temp")
                ? 22.8
                : id.includes("living_temp")
                  ? 21.6
                  : id.includes("bed_temp")
                    ? 19.4
                    : id.includes("hrv_power")
                      ? 420
                      : id.includes("loss_power")
                        ? 68
                        : 50;
              res[id] = [
                { s: String(val - 0.4), lu: t0 / 1000 },
                { s: String(val), lu: t1 / 1000 },
              ];
            }
            return res;
          }
          return {};
        },
      }),
      { clientWidth: 760 },
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll("button.mc-leg-btn").length).toBe(3);
    });
    await el.updateComplete;

    // All 3 rooms' temperature sensors were fetched in ONE single batched history WS call!
    const tempHistoryCall = wsCalls.find(
      (c) =>
        c.type === "history/history_during_period" &&
        Array.isArray(c.entity_ids) &&
        c.entity_ids.includes("sensor.living_temp"),
    );
    expect(tempHistoryCall?.entity_ids).toEqual([
      "sensor.living_temp",
      "sensor.bed_temp",
      "sensor.office_temp",
    ]);

    // Tab live summary displays min–max range across rooms & summary shows room count.
    expect(el.shadowRoot?.getElementById("mc-tab-temp")?.textContent).toContain(
      "19.4–22.8\u00a0°C",
    );
    expect(el.shadowRoot?.querySelector(".mc-summary-row")?.textContent).toContain("3 rooms");

    // Hiding two of three rooms collapses the summary label to singular "1 room".
    const legBtns = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mc-leg-btn") ?? [],
    );
    legBtns[1].click();
    legBtns[2].click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-summary-row")?.textContent).toContain("1 room");
    expect(el.shadowRoot?.querySelector(".mc-summary-row")?.textContent).not.toContain("1 rooms");
    legBtns[1].click();
    legBtns[2].click();
    await el.updateComplete;

    // Keyboard scrub shows rooms sorted descending (Office 22.8 > Living 21.6 > Bedroom 19.4) + Spread line.
    const plot = el.shadowRoot?.querySelector<HTMLElement>(".mc-plot-wrap");
    plot?.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    await el.updateComplete;
    const ttNames = Array.from(el.shadowRoot?.querySelectorAll(".mc-tt-name") ?? []).map((n) =>
      n.textContent?.trim(),
    );
    expect(ttNames).toEqual(["Office", "Living room", "Bedroom"]);
    expect(el.shadowRoot?.querySelector(".mc-tt-meta")?.textContent).toContain("Spread:");

    // Switch to opt-in Thermal tab -> fetches gateway thermal entities and renders W unit.
    el.shadowRoot?.getElementById("mc-tab-thermal")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("W");
    });
    expect(el.shadowRoot?.getElementById("mc-tab-thermal")?.textContent).toContain("420\u00a0W");
  });

  it("supports room humidity % RH <-> g/m³ toggle and abs-only humidity auto-selection", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const t0 = nowMs - 7_200_000;
    const t1 = nowMs - 3_600_000;

    // Room scope humidity % RH <-> g/m³ switch + thermal tab hidden when disabled
    const roomWithAbsMeta = sampleMeta({
      entities: {
        ...sampleMeta().entities,
        absolute_humidity_extract_air: "sensor.living_abs_ext",
        absolute_humidity_supply_air: "sensor.living_abs_sup",
      },
      live: {
        ...sampleMeta().live,
        absolute_humidity_extract_air: 10.2,
        absolute_humidity_supply_air: 7.9,
      },
    });
    const roomEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", default_metric: "humidity" },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return roomWithAbsMeta;
          if (msg.type === "history/history_during_period") {
            const res: Record<string, unknown[]> = {};
            for (const id of (msg.entity_ids as string[]) ?? []) {
              const v = id.includes("abs_ext")
                ? 10.2
                : id.includes("abs_sup")
                  ? 7.9
                  : id.includes("rh_extract")
                    ? 55
                    : 40;
              res[id] = [
                { s: String(v), lu: t0 / 1000 },
                { s: String(v), lu: t1 / 1000 },
              ];
            }
            return res;
          }
          return {};
        },
      }),
      { clientWidth: 760 },
    );
    await vi.waitFor(() => {
      expect(roomEl.shadowRoot?.querySelector(".mc-hum-mode")).not.toBeNull();
    });
    expect(roomEl.shadowRoot?.getElementById("mc-tab-thermal")).toBeNull();
    expect(roomEl.shadowRoot?.querySelector(".mc-threshold-badge")).not.toBeNull();

    // Toggle to g/m³ -> fetches absolute_humidity entities, hides RH threshold, shows supply-vs-room delta on scrub.
    const humBtns = Array.from(
      roomEl.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mc-hum-mode .mv-seg-btn") ?? [],
    );
    expect(humBtns).toHaveLength(2);
    humBtns[1].click();
    await vi.waitFor(() => {
      expect(roomEl.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("g/m³");
    });
    expect(roomEl.shadowRoot?.querySelector(".mc-threshold-badge")).toBeNull();
    const roomPlot = roomEl.shadowRoot?.querySelector<HTMLElement>(".mc-plot-wrap");
    roomPlot?.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    await roomEl.updateComplete;
    expect(roomEl.shadowRoot?.querySelector(".mc-tt-meta")?.textContent).toContain(
      "Supply vs. room: −2.3\u00a0g/m³",
    );
    roomEl.remove();

    // Absolute-humidity-only units auto-select g/m³, hide mode switch, and suppress delta when supply is hidden.
    const absOnlyMeta = sampleMeta({
      entities: {
        supply_air_flow: "sensor.living_supply_flow",
        absolute_humidity_extract_air: "sensor.living_abs_ext",
        absolute_humidity_supply_air: "sensor.living_abs_sup",
      },
      live: {
        supply_air_flow: 40,
        absolute_humidity_extract_air: 10.4,
        absolute_humidity_supply_air: 8.1,
      },
    });
    const absFetchedIds: string[][] = [];
    const absEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", default_metric: "humidity" },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return absOnlyMeta;
          if (msg.type === "history/history_during_period") {
            const ids = (msg.entity_ids as string[]) ?? [];
            absFetchedIds.push(ids);
            const res: Record<string, unknown[]> = {};
            for (const id of ids) {
              const val = id.includes("abs_ext") ? 10.4 : 8.1;
              res[id] = [
                { s: String(val), lu: t0 / 1000 },
                { s: String(val), lu: t1 / 1000 },
              ];
            }
            return res;
          }
          return {};
        },
      }),
      { clientWidth: 760 },
    );
    await vi.waitFor(() => {
      expect(absEl.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("g/m³");
    });
    expect(absEl.shadowRoot?.querySelector(".mc-hum-mode")).toBeNull();
    expect(absFetchedIds[0]).toEqual(["sensor.living_abs_ext", "sensor.living_abs_sup"]);

    const absLegBtns = Array.from(
      absEl.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mc-leg-btn") ?? [],
    );
    expect(absLegBtns).toHaveLength(2);
    absLegBtns[1].click();
    await absEl.updateComplete;
    absEl.shadowRoot
      ?.querySelector<HTMLElement>(".mc-plot-wrap")
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    await absEl.updateComplete;
    expect(absEl.shadowRoot?.querySelector(".mc-tt-meta")).toBeNull();
  });

  it("cancels stale A->B->A metric/range fetch races and updates hidden-series crosshair deltas", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const t0 = nowMs - 3_600_000;
    const t1 = nowMs - 1_800_000;
    let resolveTempFetch!: (val: Record<string, unknown>) => void;
    let resolveStatsFetch!: (val: Record<string, unknown>) => void;
    const raceEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", default_metric: "airflow" },
      makeMockHass({
        callWS: (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") {
            return Promise.resolve(sampleMeta());
          }
          if (msg.type === "history/history_during_period") {
            const ids = (msg.entity_ids as string[]) ?? [];
            if (ids.includes("sensor.living_extract_temp")) {
              return new Promise<Record<string, unknown>>((resolve) => {
                resolveTempFetch = resolve;
              });
            }
            return Promise.resolve({
              "sensor.living_supply_flow": [
                { s: "40", lu: t0 / 1000 },
                { s: "45", lu: t1 / 1000 },
              ],
              "sensor.living_extract_flow": [
                { s: "35", lu: t0 / 1000 },
                { s: "40", lu: t1 / 1000 },
              ],
            });
          }
          if (msg.type === "recorder/statistics_during_period") {
            return new Promise<Record<string, unknown>>((resolve) => {
              resolveStatsFetch = resolve;
            });
          }
          return Promise.resolve({});
        },
      }),
      { clientWidth: 760 },
    );
    await vi.waitFor(() => {
      expect(raceEl.shadowRoot?.querySelectorAll('svg.mc-plot-svg path[fill="none"]').length).toBe(
        2,
      );
    });

    // Bounce airflow -> temp (pending) -> airflow, then resolve stale temp response.
    raceEl.shadowRoot?.getElementById("mc-tab-temp")?.click();
    await raceEl.updateComplete;
    raceEl.shadowRoot?.getElementById("mc-tab-airflow")?.click();
    await raceEl.updateComplete;
    resolveTempFetch({
      "sensor.living_extract_temp": [
        { s: "21.5", lu: t0 / 1000 },
        { s: "21.8", lu: t1 / 1000 },
      ],
    });
    await Promise.resolve();
    await raceEl.updateComplete;
    expect(raceEl.shadowRoot?.querySelector(".mc-no-data")).toBeNull();
    expect(raceEl.shadowRoot?.querySelectorAll('svg.mc-plot-svg path[fill="none"]').length).toBe(2);

    // Bounce 24h -> 7d (pending) -> 24h, then resolve stale 7d statistics response.
    const rangeBtns = Array.from(
      raceEl.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mc-ranges .mv-seg-btn") ?? [],
    );
    rangeBtns[2]?.click(); // 7d
    await raceEl.updateComplete;
    rangeBtns[1]?.click(); // back to 24h
    await raceEl.updateComplete;
    resolveStatsFetch({
      "sensor.living_supply_flow": [{ start: t0, mean: 40, min: 30, max: 50 }],
    });
    await Promise.resolve();
    await raceEl.updateComplete;
    expect(raceEl.shadowRoot?.querySelector(".mc-no-data")).toBeNull();
    expect(raceEl.shadowRoot?.querySelectorAll('svg.mc-plot-svg path[fill="none"]').length).toBe(2);

    // Hiding extract airflow on 24h removes Balance delta; switching to 7d with 1 visible series shows Min/Max.
    const flowLegBtns = Array.from(
      raceEl.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mc-leg-btn") ?? [],
    );
    flowLegBtns[1]?.click(); // hide extract
    await raceEl.updateComplete;
    raceEl.shadowRoot
      ?.querySelector<HTMLElement>(".mc-plot-wrap")
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    await raceEl.updateComplete;
    expect(raceEl.shadowRoot?.querySelector(".mc-tt-meta")).toBeNull();

    rangeBtns[2]?.click();
    await raceEl.updateComplete;
    resolveStatsFetch({
      "sensor.living_supply_flow": [
        { start: t0, mean: 40, min: 28, max: 54 },
        { start: t1, mean: 45, min: 32, max: 60 },
      ],
      "sensor.living_extract_flow": [
        { start: t0, mean: 35, min: 25, max: 45 },
        { start: t1, mean: 40, min: 30, max: 50 },
      ],
    });
    await vi.waitFor(() => {
      expect(raceEl.shadowRoot?.querySelector(".mc-swatch-minmax")).not.toBeNull();
    });
    raceEl.shadowRoot
      ?.querySelector<HTMLElement>(".mc-plot-wrap")
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    await raceEl.updateComplete;
    expect(raceEl.shadowRoot?.querySelector(".mc-tt-meta")?.textContent).toContain("28");
    expect(raceEl.shadowRoot?.querySelector(".mc-tt-meta")?.textContent).toContain("54");
  });

  it("collapses equal rounded multi-room bounds and renders distinct SVG legend dash patterns for 8 rooms", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const t0 = nowMs - 3_600_000;
    const t1 = nowMs - 1_800_000;

    // Multi-room tab live summary collapses equal rounded bounds (87.1 & 87.4 -> "87%", never "87–87%").
    const dupBoundsMeta = sampleMeta({
      scope: "house",
      unit_key: null,
      entities: {},
      live: {},
      compare_units: [
        {
          key: "slave_2",
          name: "Living",
          available: true,
          entities: { heat_recovery_efficiency: "sensor.living_hrv" },
          live: { heat_recovery_efficiency: 87.1 },
        },
        {
          key: "slave_3",
          name: "Bedroom",
          available: true,
          entities: { heat_recovery_efficiency: "sensor.bed_hrv" },
          live: { heat_recovery_efficiency: 87.4 },
        },
      ],
    });
    const dupEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { scope: "house", default_metric: "hrv" },
      makeMockHass({
        callWS: async (msg) =>
          msg.type === "meltem_ventilation/climate_history_meta" ? dupBoundsMeta : {},
      }),
      { clientWidth: 760 },
    );
    await vi.waitFor(() => {
      expect(dupEl.shadowRoot?.querySelector(".mc-single-live")?.textContent).toContain("87%");
    });
    expect(dupEl.shadowRoot?.querySelector(".mc-single-live")?.textContent).not.toContain("87–87");
    dupEl.remove();

    // Legend renders inline SVG swatches with distinct real stroke-dasharray values per room and includes live values in aria-label.
    const eightRoomsMeta = sampleMeta({
      scope: "house",
      unit_key: null,
      entities: {},
      live: {},
      compare_units: Array.from({ length: 8 }, (_, idx) => ({
        key: `slave_${idx + 2}`,
        name: `Room ${idx + 1}`,
        available: true,
        entities: { extract_air_temperature: `sensor.r${idx + 1}_t` },
        live: { extract_air_temperature: 20 + idx * 0.5 },
      })),
    });
    const legEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { scope: "house", default_metric: "temp" },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return eightRoomsMeta;
          const ids = (msg.entity_ids as string[]) ?? [];
          const out: Record<string, unknown[]> = {};
          ids.forEach((id, idx) => {
            out[id] = [
              { s: String(20 + idx * 0.5), lu: t0 / 1000 },
              { s: String(20.4 + idx * 0.5), lu: t1 / 1000 },
            ];
          });
          return out;
        },
      }),
      { clientWidth: 760 },
    );
    await vi.waitFor(() => {
      expect(legEl.shadowRoot?.querySelectorAll("button.mc-leg-btn").length).toBe(8);
    });
    const legBtns = Array.from(
      legEl.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mc-leg-btn") ?? [],
    );
    const dashes = legBtns.map(
      (btn) => btn.querySelector("svg.mc-swatch-line line")?.getAttribute("stroke-dasharray") ?? "",
    );
    expect(dashes.slice(0, 4)).toEqual(["", "", "", ""]);
    expect(dashes.slice(4, 8)).toEqual(["6 3", "3 3", "8 3 2 3", "2 3"]);
    expect(legBtns[0].getAttribute("aria-label")).toContain("Room 1");
    expect(legBtns[0].getAttribute("aria-label")).toContain("20.0");

    // Pre-cooling legend tooltip uses cooling-specific ARIA label, and temp plot uses full "Temperatur" in DE.
    const coolMeta = sampleMeta({
      language: "de",
      name: "Wohnzimmer",
      live: { outdoor_air_temperature: 30.0, supply_air_temperature: 23.0 },
    });
    const coolEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", default_metric: "temp", language: "de" },
      makeMockHass({
        language: "de",
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return coolMeta;
          return {
            "sensor.living_outdoor_temp": [
              { s: "30.0", lu: t0 / 1000 },
              { s: "31.0", lu: t1 / 1000 },
            ],
            "sensor.living_supply_temp": [
              { s: "23.0", lu: t0 / 1000 },
              { s: "23.5", lu: t1 / 1000 },
            ],
          };
        },
      }),
      { clientWidth: 760 },
    );
    await vi.waitFor(() => {
      expect(coolEl.shadowRoot?.querySelector(".mc-swatch-area.is-cooling")).not.toBeNull();
    });
    const coolingTip = coolEl.shadowRoot
      ?.querySelector(".mc-swatch-area.is-cooling")
      ?.parentElement?.querySelector("mv-tooltip") as (HTMLElement & { label?: string }) | null;
    expect(coolingTip?.label).toBe("Info zur Vorkühlung");
    const plotAria = coolEl.shadowRoot?.querySelector(".mc-plot-wrap")?.getAttribute("aria-label");
    expect(plotAria).toContain("Verlauf für Temperatur");
    expect(plotAria).not.toContain("Temp.-Verlauf");
    coolEl.remove();
  });

  it("exposes static metadata, normalizes malformed configs, and skips WS refetches on display-only edits", async () => {
    const stub = MeltemClimateChartCard.getStubConfig();
    expect(stub).toMatchObject({
      type: "custom:meltem-climate-chart-card",
      scope: "room",
      default_metric: "airflow",
      default_range: "24h",
      show_header: true,
      show_profile_badge: true,
    });
    const form = MeltemClimateChartCard.getConfigForm();
    expect(Array.isArray(form.schema)).toBe(true);
    expect(form.schema.some((f) => f.name === "default_metric")).toBe(true);
    expect(form.computeLabel?.({ name: "scope" })).toBeTruthy();

    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const metaCalls: Array<Record<string, unknown>> = [];
    const historyCalls: Array<Record<string, unknown>> = [];
    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        metaCalls.push(msg);
        return sampleMeta({
          unit_key: msg.unit === "slave_3" ? "slave_3" : "slave_2",
          name: msg.unit === "slave_3" ? "Bath" : "Living room",
        });
      }
      historyCalls.push(msg);
      const ids = (msg.entity_ids as string[]) ?? [];
      const res: Record<string, unknown[]> = {};
      for (const id of ids) {
        res[id] = [{ s: "40", lu: (nowMs - 1_800_000) / 1000 }];
      }
      return res;
    });

    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      {
        type: "  custom:meltem-climate-chart-card  ",
        scope: "room",
        unit: "slave_2",
        default_metric: "temp",
        default_range: "6h",
        show_header: true,
        show_unit_selector: true,
      },
      makeMockHass({ callWS }),
    );
    expect(el.getCardSize()).toBe(4);
    expect(el.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });
    expect(metaCalls).toHaveLength(1);
    expect(historyCalls).toHaveLength(1);

    // Display-only setConfig edits must not re-fetch metadata or Recorder series.
    el.setConfig({
      type: "custom:meltem-climate-chart-card",
      scope: "room",
      unit: "slave_2",
      default_metric: "temp",
      default_range: "6h",
      show_header: false,
      show_profile_badge: false,
      compact_title: true,
      show_unit_selector: true,
    });
    await el.updateComplete;
    expect(metaCalls).toHaveLength(1);
    expect(historyCalls).toHaveLength(1);
    expect(el.shadowRoot?.querySelector(".mv-card-header")).toBeNull();

    // Clearing default_metric and default_range resets to airflow / 24h without meta refetch.
    el.setConfig({
      scope: "room",
      unit: "slave_2",
      show_header: true,
      show_unit_selector: true,
    });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector("#mc-tab-airflow")?.getAttribute("aria-selected")).toBe(
        "true",
      );
      expect(historyCalls).toHaveLength(2);
    });
    expect(metaCalls).toHaveLength(1);

    // Changing language triggers metadata refresh in the new language.
    el.setConfig({
      scope: "room",
      unit: "slave_2",
      show_header: true,
      show_unit_selector: true,
      language: "de",
    });
    await vi.waitFor(() => {
      expect(metaCalls).toHaveLength(2);
    });
    expect(metaCalls[1].language).toBe("de");

    // Switching unit via selector and then disabling show_unit_selector clears the selected override.
    const sel = el.shadowRoot?.querySelector<HTMLSelectElement>(".mc-unit-select");
    expect(sel).not.toBeNull();
    if (sel) {
      sel.value = "slave_3";
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await vi.waitFor(() => {
      expect(metaCalls.some((c) => c.unit === "slave_3")).toBe(true);
    });
    el.setConfig({
      scope: "room",
      unit: "slave_2",
      show_header: true,
      show_unit_selector: false,
      language: "de",
    });
    await vi.waitFor(() => {
      expect(metaCalls[metaCalls.length - 1].unit).toBe("slave_2");
    });

    // Malformed YAML values (null, undefined, array) normalize safely without throwing.
    el.setConfig(null);
    el.setConfig(undefined);
    el.setConfig(["invalid"] as unknown as Record<string, unknown>);
    await el.updateComplete;
    el.remove();
  });

  it("marks chrome states with is-chrome-state and status role, tints single-metric live icon, formats toolbar thresholds, and provides headerless recovery", async () => {
    // Initial room & house loading skeletons carry is-chrome-state and role="status".
    const roomSkel = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2" },
      makeMockHass({
        callWS: () => new Promise(() => undefined),
      }),
    );
    await roomSkel.updateComplete;
    expect(
      roomSkel.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state"),
    ).toBe(true);
    const skelEl = roomSkel.shadowRoot?.querySelector(".mv-skeleton");
    expect(skelEl?.getAttribute("role")).toBe("status");
    expect(skelEl?.getAttribute("aria-busy")).toBe("true");
    expect(roomSkel.shadowRoot?.querySelector(".mc-skel-tabs")).not.toBeNull();
    roomSkel.remove();

    const houseSkel = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { scope: "house" },
      makeMockHass({
        callWS: () => new Promise(() => undefined),
      }),
    );
    await houseSkel.updateComplete;
    expect(
      houseSkel.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state"),
    ).toBe(true);
    expect(houseSkel.shadowRoot?.querySelector(".mc-skel-tabs")).toBeNull();
    houseSkel.remove();

    // Initial error card carries is-chrome-state.
    const errEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2" },
      makeMockHass({
        callWS: async () => {
          throw new Error("Boom");
        },
      }),
    );
    await vi.waitFor(() => {
      expect(errEl.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    expect(errEl.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state")).toBe(
      true,
    );
    errEl.remove();

    // Headerless not_found & no_metrics states expose recovery unit switcher and surface recovery errors.
    let recoveryMode: "not_found_house" | "switch_fail" | "no_metrics" | "no_metrics_fail" | "ok" =
      "not_found_house";
    const recoveryEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { scope: "house", show_header: false, show_unit_selector: true },
      makeMockHass({
        language: undefined,
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") {
            if (recoveryMode === "not_found_house") {
              return sampleMeta({ found: false, scope: "house", unit_key: null, language: "de" });
            }
            if (recoveryMode === "switch_fail") {
              throw new Error("Recovery failed");
            }
            if (recoveryMode === "no_metrics") {
              return sampleMeta({ entities: {}, live: {}, language: "de" });
            }
            if (recoveryMode === "no_metrics_fail") {
              throw new Error("No-metrics refresh failed");
            }
            return sampleMeta({
              entities: { co2_extract_air: "sensor.living_co2" },
              live: { co2_extract_air: 840 },
              co2_starting_point: 800.4,
              language: "de",
            });
          }
          return {};
        },
      }),
    );
    await vi.waitFor(() => {
      expect(recoveryEl.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
    expect(
      recoveryEl.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state"),
    ).toBe(true);
    // Uses payload data.language ("de") fallback when hass/config omit language.
    expect(recoveryEl.shadowRoot?.querySelector(".mv-empty-state")?.textContent).toContain(
      "nicht gefunden",
    );
    const notFoundSel = recoveryEl.shadowRoot?.querySelector<HTMLSelectElement>(
      ".mc-toolbar .mc-unit-select",
    );
    expect(notFoundSel).not.toBeNull();

    // Selecting __house__ from a { found: false, scope: "house" } recovery screen is NOT ignored, and surfaces errors.
    recoveryMode = "switch_fail";
    if (notFoundSel) {
      notFoundSel.value = HOUSE_SELECTOR_VALUE;
      notFoundSel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await vi.waitFor(() => {
      expect(recoveryEl.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Recovery failed",
      );
    });

    // Retry recovers into no_metrics state with headerless recovery toolbar; failing next switch surfaces error + retry.
    recoveryMode = "no_metrics";
    recoveryEl.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(recoveryEl.shadowRoot?.querySelector(".mv-empty-state")?.textContent).toContain(
        "Verlaufssensoren",
      );
    });
    expect(
      recoveryEl.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state"),
    ).toBe(true);
    const noMetricsSel = recoveryEl.shadowRoot?.querySelector<HTMLSelectElement>(
      ".mc-toolbar .mc-unit-select",
    );
    expect(noMetricsSel).not.toBeNull();

    recoveryMode = "no_metrics_fail";
    if (noMetricsSel) {
      noMetricsSel.value = "slave_2";
      noMetricsSel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await vi.waitFor(() => {
      expect(recoveryEl.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "No-metrics refresh failed",
      );
    });

    // Retry recovers into single-metric CO2 card with --mc-accent tint and DIN 5008 formatted toolbar threshold.
    recoveryMode = "ok";
    recoveryEl.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(recoveryEl.shadowRoot?.querySelector(".mc-single-live")).not.toBeNull();
    });
    expect(
      recoveryEl.shadowRoot?.querySelector(".mc-single-live")?.getAttribute("style"),
    ).toContain("--mc-accent:var(--mc-color-co2");
    expect(recoveryEl.shadowRoot?.querySelector(".mc-threshold-text")?.textContent?.trim()).toBe(
      "CO₂-Startpunkt (800\u00a0ppm)",
    );

    // Humidity-only empty chart formats humidity threshold in toolbar too.
    const humEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", language: "de" },
      makeMockHass({
        callWS: async (msg) =>
          msg.type === "meltem_ventilation/climate_history_meta"
            ? sampleMeta({
                entities: { humidity_extract_air: "sensor.living_rh_extract" },
                live: { humidity_extract_air: 54 },
                humidity_starting_point: 60.4,
              })
            : {},
      }),
    );
    await vi.waitFor(() => {
      expect(humEl.shadowRoot?.querySelector(".mc-threshold-text")).not.toBeNull();
    });
    expect(humEl.shadowRoot?.querySelector(".mc-threshold-text")?.textContent?.trim()).toBe(
      "Feuchte-Startpunkt (60\u00a0%)",
    );
    recoveryEl.remove();
    humEl.remove();
  });

  it("handles hass null teardown, runtime unit_system/airflow_balance/language updates, mid-switch reconnect, and combined error retry", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const deferredHistory: Array<(val: Record<string, unknown>) => void> = [];
    const deferredMeta: Array<(val: ClimateHistoryMetaPayload) => void> = [];
    let deferSwitchMeta = false;
    let failHistory = false;

    const makeTempCallWS = () =>
      vi.fn(async (msg: Record<string, unknown>) => {
        if (msg.type === "meltem_ventilation/climate_history_meta") {
          if (deferSwitchMeta && msg.unit === "slave_3") {
            return await new Promise<ClimateHistoryMetaPayload>((resolve) => {
              deferredMeta.push(resolve);
            });
          }
          return sampleMeta({
            unit_key: msg.unit === "slave_3" ? "slave_3" : "slave_2",
            entities: {
              extract_air_temperature: "sensor.living_extract_temp",
              airflow_balance: "sensor.living_balance",
            },
            live: {
              extract_air_temperature: 21.5,
              airflow_balance: 5,
            },
          });
        }
        if (failHistory) {
          throw new Error("Recorder offline");
        }
        return await new Promise<Record<string, unknown>>((resolve) => {
          deferredHistory.push(resolve);
        });
      });

    const callWS = makeTempCallWS();
    const el: MeltemClimateChartCard = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", show_unit_selector: true },
      makeMockHass({
        language: "en",
        config: { unit_system: { temperature: "°C" } },
        states: {
          "sensor.living_extract_temp": { state: "21.5" },
          "sensor.living_balance": { state: "5" },
        },
        callWS,
      }),
    );
    await vi.waitFor(() => expect(deferredHistory).toHaveLength(1));

    // Setting hass = null mid-fetch cancels in-flight series loading cleanly without throwing.
    el.hass = null;
    await el.updateComplete;
    expect(el.hass).toBeNull();
    expect(el.shadowRoot?.querySelector(".mc-skel-stage")).toBeNull();
    // Resolve stale pre-null history response -> must be ignored.
    deferredHistory[0]({
      "sensor.living_extract_temp": [{ s: "10.0", lu: (nowMs - 1_800_000) / 1000 }],
    });
    await Promise.resolve();

    // Restoring hass resumes fetch cleanly.
    el.hass = makeMockHass({
      language: "en",
      config: { unit_system: { temperature: "°C" } },
      states: {
        "sensor.living_extract_temp": { state: "21.5" },
        "sensor.living_balance": { state: "5" },
      },
      callWS,
    });
    await vi.waitFor(() => expect(deferredHistory).toHaveLength(2));
    deferredHistory[1]({
      "sensor.living_extract_temp": [
        { s: "21.0", lu: (nowMs - 3_600_000) / 1000 },
        { s: "21.5", lu: (nowMs - 1_800_000) / 1000 },
      ],
    });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("°C");
    });

    // Runtime HA unit_system temperature switch (°C -> °F) triggers syncDisplayUnit refetch & updates Y-axis.
    el.hass = makeMockHass({
      language: "en",
      config: { unit_system: { temperature: "°F" } },
      states: {
        "sensor.living_extract_temp": { state: "70.7" },
        "sensor.living_balance": { state: "5" },
      },
      callWS,
    });
    await vi.waitFor(() => expect(deferredHistory).toHaveLength(3));
    deferredHistory[2]({
      "sensor.living_extract_temp": [
        { s: "69.8", lu: (nowMs - 3_600_000) / 1000 },
        { s: "70.7", lu: (nowMs - 1_800_000) / 1000 },
      ],
    });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("°F");
    });

    // Runtime hass.language switch with unchanged states updates localized labels immediately.
    el.hass = makeMockHass({
      language: "de",
      config: { unit_system: { temperature: "°F" } },
      states: {
        "sensor.living_extract_temp": { state: "70.7" },
        "sensor.living_balance": { state: "5" },
      },
      callWS,
    });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-card-title")?.textContent).toContain(
        "Lüftungs- & Klimaverlauf",
      );
    });

    // Disconnecting mid-unit-switch and reconnecting re-arms switching skeleton instead of flashing empty plot.
    deferSwitchMeta = true;
    const sel = el.shadowRoot?.querySelector<HTMLSelectElement>(".mc-unit-select");
    expect(sel).not.toBeNull();
    if (sel) {
      sel.value = "slave_3";
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await vi.waitFor(() => expect(deferredMeta).toHaveLength(1));
    el.remove();
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-skel-stage")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".mc-empty-plot")).toBeNull();
    deferSwitchMeta = false;
    deferredMeta[deferredMeta.length - 1](sampleMeta({ unit_key: "slave_3", name: "Bath" }));
    await vi.waitFor(() => expect(deferredHistory.length).toBeGreaterThanOrEqual(4));
    el.remove();

    // Live airflow_balance updates re-render the balance chip when supply/extract are absent.
    const balEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", language: "en" },
      makeMockHass({
        states: {
          "sensor.living_balance": { state: "5" },
          "sensor.living_supply_flow": { state: "40" },
        },
        callWS: async (msg) =>
          msg.type === "meltem_ventilation/climate_history_meta"
            ? sampleMeta({
                entities: {
                  supply_air_flow: "sensor.living_supply_flow",
                  airflow_balance: "sensor.living_balance",
                },
                live: { supply_air_flow: 40, airflow_balance: 5 },
              })
            : {},
      }),
    );
    await vi.waitFor(() => {
      expect(balEl.shadowRoot?.querySelector(".mc-single-live")?.textContent).toContain("+5");
    });
    balEl.hass = makeMockHass({
      states: {
        "sensor.living_balance": { state: "0" },
        "sensor.living_supply_flow": { state: "40" },
      },
      callWS: balEl.hass!.callWS,
    });
    await vi.waitFor(() => {
      expect(balEl.shadowRoot?.querySelector(".mc-single-live")?.textContent).toContain("Balanced");
    });
    balEl.remove();

    // Series error retry delegates to meta retry when meta also has a post-load error.
    let metaFail = false;
    failHistory = true;
    const retryMetaCalls: Array<Record<string, unknown>> = [];
    const sub = makeSubHass(sampleMeta(), {
      callWS: async (msg) => {
        if (msg.type === "meltem_ventilation/climate_history_meta") {
          retryMetaCalls.push(msg);
          if (metaFail) throw new Error("Meta down");
          return sampleMeta();
        }
        if (failHistory) throw new Error("Series down");
        return { "sensor.living_supply_flow": [{ s: "40", lu: (nowMs - 1_800_000) / 1000 }] };
      },
    });
    const retryEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", language: "en" },
      sub.hass,
    );
    await vi.waitFor(() => {
      expect(retryEl.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Series down",
      );
    });
    // Trigger a failing meta refresh while series error is visible, then click series retry.
    metaFail = true;
    failHistory = false;
    await (retryEl as unknown as { _ctrl: { refresh: () => Promise<void> } })._ctrl.refresh();
    await retryEl.updateComplete;
    metaFail = false;
    const retryBtns = Array.from(
      retryEl.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-retry-btn") ?? [],
    );
    expect(retryBtns.length).toBeGreaterThanOrEqual(2);
    retryBtns[retryBtns.length - 1].click();
    await vi.waitFor(() => {
      expect(retryEl.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });
    retryEl.remove();
  });

  it("guards tablist modifiers/IME/RTL, prunes stale hidden series, blocks stale-metric legend toggles, and validates chart-sync events", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const t0 = nowMs - 3_600_000;
    const t1 = nowMs - 1_800_000;
    let deferTemp = false;
    let resolveTemp!: (val: Record<string, unknown>) => void;
    let historyCalls = 0;

    const initialMeta = sampleMeta({
      entities: {
        supply_air_flow: "sensor.living_supply_flow",
        extract_air_flow: "sensor.living_extract_flow",
        extract_air_temperature: "sensor.living_extract_temp",
        supply_air_temperature: "sensor.living_supply_temp",
        humidity_extract_air: "sensor.living_rh_extract",
        absolute_humidity_extract_air: "sensor.living_abs_ext",
      },
      live: {
        supply_air_flow: 40,
        extract_air_flow: 35,
        extract_air_temperature: 21.5,
        supply_air_temperature: 19.5,
        humidity_extract_air: 54,
        absolute_humidity_extract_air: 10.1,
      },
    });

    const { hass, push } = makeSubHass(initialMeta, {
      callWS: async (msg) => {
        if (msg.type === "meltem_ventilation/climate_history_meta") return initialMeta;
        historyCalls += 1;
        const ids = (msg.entity_ids as string[]) ?? [];
        if (deferTemp && ids.includes("sensor.living_extract_temp")) {
          return await new Promise<Record<string, unknown>>((resolve) => {
            resolveTemp = resolve;
          });
        }
        const out: Record<string, unknown[]> = {};
        for (const id of ids) {
          out[id] = [
            { s: "40", lu: t0 / 1000 },
            { s: "45", lu: t1 / 1000 },
          ];
        }
        return out;
      },
    });

    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      {
        unit: "slave_2",
        default_metric: "co2",
        show_header: false,
        show_unit_selector: true,
        language: "en",
      },
      hass,
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });
    // default_metric="co2" not initially available -> fell back to airflow, _metricChosenByUser stays false.
    expect(el.shadowRoot?.getElementById("mc-tab-airflow")?.getAttribute("aria-selected")).toBe(
      "true",
    );

    // Clicking already-active tab and range are clean no-ops.
    const callsBeforeNoop = historyCalls;
    el.shadowRoot?.getElementById("mc-tab-airflow")?.click();
    el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mc-ranges .mv-seg-btn")[1]?.click();
    await el.updateComplete;
    expect(historyCalls).toBe(callsBeforeNoop);

    // Hide extract airflow, then push meta where CO2 (default_metric) becomes available -> switches to CO2 & clears hiddenSeries.
    const flowLeg = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mc-leg-btn") ?? [],
    );
    flowLeg[1].click();
    await el.updateComplete;
    expect(flowLeg[1].classList.contains("is-hidden")).toBe(true);
    // Attempting to hide the last visible series is a no-op (button is disabled; direct handler also guards).
    flowLeg[0].click();
    await el.updateComplete;
    expect(flowLeg[0].classList.contains("is-hidden")).toBe(false);

    push(
      sampleMeta({
        entities: { ...initialMeta.entities, co2_extract_air: "sensor.living_co2" },
        live: { ...initialMeta.live, co2_extract_air: 820 },
      }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.getElementById("mc-tab-co2")?.getAttribute("aria-selected")).toBe(
        "true",
      );
    });

    // Tablist keyboard guards: IME composing, Alt/Ctrl/Meta/Shift, defaultPrevented, unknown key, and Home/End at boundary.
    const tabs = Array.from(el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mc-tab") ?? []);
    const co2Idx = tabs.findIndex((t) => t.id === "mc-tab-co2");
    for (const init of [
      { key: "ArrowRight", isComposing: true },
      { key: "ArrowRight", altKey: true },
      { key: "ArrowRight", ctrlKey: true },
      { key: "ArrowRight", metaKey: true },
      { key: "ArrowRight", shiftKey: true },
      { key: "Enter" },
    ]) {
      tabs[co2Idx].dispatchEvent(new KeyboardEvent("keydown", { ...init, bubbles: true }));
    }
    const prevented = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    tabs[co2Idx].dispatchEvent(prevented);
    await el.updateComplete;
    expect(el.shadowRoot?.getElementById("mc-tab-co2")?.getAttribute("aria-selected")).toBe("true");

    // Pressing Home on index 0 prevents default without changing tab.
    tabs[0].click();
    await el.updateComplete;
    const homeAtZero = new KeyboardEvent("keydown", {
      key: "Home",
      bubbles: true,
      cancelable: true,
    });
    tabs[0].dispatchEvent(homeAtZero);
    expect(homeAtZero.defaultPrevented).toBe(true);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");

    // RTL keyboard direction reverses ArrowRight / ArrowLeft.
    const origGetComputedStyle = globalThis.getComputedStyle;
    vi.spyOn(globalThis, "getComputedStyle").mockImplementation(
      (target, pseudo) =>
        ({
          ...origGetComputedStyle(target, pseudo),
          direction: target === el ? "rtl" : origGetComputedStyle(target, pseudo).direction,
        }) as CSSStyleDeclaration,
    );
    tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await el.updateComplete;
    expect(tabs[tabs.length - 1].getAttribute("aria-selected")).toBe("true");
    tabs[tabs.length - 1].dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
    );
    await el.updateComplete;
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    vi.restoreAllMocks();

    // Humidity mode toggle: clicking active RH is no-op, switching to abs then back to RH works,
    // and losing abs support on meta push resets mode cleanly to RH.
    el.shadowRoot?.getElementById("mc-tab-humidity")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-hum-mode")).not.toBeNull();
    });
    const humBtns = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mc-hum-mode .mv-seg-btn") ?? [],
    );
    const beforeHumNoop = historyCalls;
    humBtns[0].click(); // already rh -> no-op
    await el.updateComplete;
    expect(historyCalls).toBe(beforeHumNoop);
    humBtns[1].click(); // abs
    await vi.waitFor(() => expect(humBtns[1].getAttribute("aria-pressed")).toBe("true"));
    humBtns[0].click(); // back to rh
    await vi.waitFor(() => expect(humBtns[0].getAttribute("aria-pressed")).toBe("true"));
    humBtns[1].click(); // back to abs, then drop abs entity in meta push
    await vi.waitFor(() => expect(humBtns[1].getAttribute("aria-pressed")).toBe("true"));
    push(
      sampleMeta({
        entities: {
          supply_air_flow: "sensor.living_supply_flow",
          extract_air_flow: "sensor.living_extract_flow",
          extract_air_temperature: "sensor.living_extract_temp",
          supply_air_temperature: "sensor.living_supply_temp",
          humidity_extract_air: "sensor.living_rh_extract",
        },
      }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-hum-mode")).toBeNull();
      expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("%");
    });

    // Stale-metric legend click while another metric is loading must not pollute incoming metric's hiddenSeries.
    el.shadowRoot?.getElementById("mc-tab-airflow")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll("button.mc-leg-btn")).toHaveLength(2);
    });
    deferTemp = true;
    el.shadowRoot?.getElementById("mc-tab-temp")?.click();
    await el.updateComplete;
    // Legend still shows stale airflow series while temp is loading.
    el.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mc-leg-btn")[1]?.click();
    await el.updateComplete;
    resolveTemp({
      "sensor.living_extract_temp": [
        { s: "21.0", lu: t0 / 1000 },
        { s: "21.8", lu: t1 / 1000 },
      ],
      "sensor.living_supply_temp": [
        { s: "19.0", lu: t0 / 1000 },
        { s: "19.6", lu: t1 / 1000 },
      ],
    });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("°C");
    });
    expect(el.shadowRoot?.querySelectorAll("button.mc-leg-btn.is-hidden")).toHaveLength(0);

    // Pruning stale hiddenSeries when meta drops a series keeps remaining series visible,
    // and dropping the only visible series clears hiddenSeries so the lone remaining series is shown.
    const tempBtns = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mc-leg-btn") ?? [],
    );
    tempBtns[1].click(); // hide supply_air_temperature
    await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll("button.mc-leg-btn.is-hidden")).toHaveLength(1);
    push(
      sampleMeta({
        entities: {
          supply_air_flow: "sensor.living_supply_flow",
          supply_air_temperature: "sensor.living_supply_temp",
        },
      }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll("button.mc-leg-btn")).toHaveLength(0);
    });
    push(
      sampleMeta({
        entities: {
          supply_air_flow: "sensor.living_supply_flow",
          extract_air_temperature: "sensor.living_extract_temp",
          supply_air_temperature: "sensor.living_supply_temp",
        },
      }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll("button.mc-leg-btn")).toHaveLength(2);
      expect(el.shadowRoot?.querySelectorAll("button.mc-leg-btn.is-hidden")).toHaveLength(0);
    });

    // External chart-sync event validation & scroll behavior (smooth vs reduced motion) + toolbar switcher.
    const scrollSpy = vi.fn();
    el.scrollIntoView = scrollSpy;
    window.dispatchEvent(new Event(CLIMATE_CHART_SELECT_UNIT_EVENT));
    window.dispatchEvent(new CustomEvent(CLIMATE_CHART_SELECT_UNIT_EVENT, { detail: null }));
    window.dispatchEvent(
      new CustomEvent(CLIMATE_CHART_SELECT_UNIT_EVENT, { detail: { unitKey: "   " } }),
    );
    window.dispatchEvent(
      new CustomEvent(CLIMATE_CHART_SELECT_UNIT_EVENT, { detail: { unitKey: "unknown_unit" } }),
    );
    expect(scrollSpy).not.toHaveBeenCalled();

    // Selecting already-active slave_2 is a no-op for WS, still honors scroll with smooth behavior.
    const origMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as typeof window.matchMedia;
    window.dispatchEvent(
      new CustomEvent(CLIMATE_CHART_SELECT_UNIT_EVENT, { detail: { unitKey: "slave_2" } }),
    );
    expect(scrollSpy).toHaveBeenLastCalledWith({ behavior: "smooth", block: "nearest" });

    window.dispatchEvent(
      new CustomEvent(CLIMATE_CHART_SELECT_UNIT_EVENT, { detail: { unitKey: "slave_3" } }),
    );
    expect(scrollSpy).toHaveBeenLastCalledWith({ behavior: "smooth", block: "nearest" });

    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as typeof window.matchMedia;
    window.dispatchEvent(
      new CustomEvent(CLIMATE_CHART_SELECT_UNIT_EVENT, { detail: { unitKey: "slave_2" } }),
    );
    expect(scrollSpy).toHaveBeenLastCalledWith({ behavior: "auto", block: "nearest" });
    window.matchMedia = origMatchMedia;

    // Toolbar unit switcher triggers _selectTarget when show_header is false.
    const toolbarSel = el.shadowRoot?.querySelector<HTMLSelectElement>(
      ".mc-toolbar .mc-unit-select",
    );
    expect(toolbarSel).not.toBeNull();
    if (toolbarSel) {
      toolbarSel.value = "slave_3";
      toolbarSel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await el.updateComplete;

    // External chart-sync is ignored when show_unit_selector is false.
    scrollSpy.mockClear();
    el.setConfig({ unit: "slave_2", show_unit_selector: false });
    await el.updateComplete;
    window.dispatchEvent(
      new CustomEvent(CLIMATE_CHART_SELECT_UNIT_EVENT, { detail: { unitKey: "slave_3" } }),
    );
    expect(scrollSpy).not.toHaveBeenCalled();

    // Meta push with zero enabled metrics resets cleanly to no_metrics empty state.
    push(sampleMeta({ entities: {}, live: {} }));
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
    el.remove();
  });
});

describe("ChartSeriesController", () => {
  function createSeriesHarness(opts?: {
    isConnected?: boolean;
    hass?: HomeAssistant | null;
    meta?: ClimateHistoryMetaPayload | null;
    metric?: MeltemChartMetric;
    range?: MeltemChartRange;
    humidityMode?: HumidityChartMode;
    lang?: string;
    serverNowMs?: () => number;
  }) {
    const controllers: ReactiveController[] = [];
    let connected = opts?.isConnected;
    const requestUpdate = vi.fn();
    const onBeforeFetch = vi.fn();
    const onSeriesChanged = vi.fn();

    const host: ChartSeriesHost & {
      connect: () => void;
      disconnect: () => void;
      requestUpdate: ReturnType<typeof vi.fn>;
    } = {
      get isConnected() {
        return connected;
      },
      addController(c: ReactiveController) {
        controllers.push(c);
      },
      removeController(c: ReactiveController) {
        const idx = controllers.indexOf(c);
        if (idx >= 0) controllers.splice(idx, 1);
      },
      requestUpdate,
      updateComplete: Promise.resolve(true),
      connect() {
        connected = true;
        for (const c of controllers) c.hostConnected?.();
      },
      disconnect() {
        connected = false;
        for (const c of controllers) c.hostDisconnected?.();
      },
    };

    const state = {
      hass: opts?.hass ?? null,
      meta: opts?.meta ?? null,
      metric: opts?.metric ?? ("airflow" as MeltemChartMetric),
      range: opts?.range ?? ("24h" as MeltemChartRange),
      humidityMode: opts?.humidityMode ?? ("rh" as HumidityChartMode),
      lang: opts?.lang ?? "en",
      serverNowMs: opts?.serverNowMs ?? (() => Date.now()),
    };

    const ctrl = new ChartSeriesController(host, {
      getHass: () => state.hass,
      getMeta: () => state.meta,
      getMetric: () => state.metric,
      getRange: () => state.range,
      getEffectiveHumidityMode: () => state.humidityMode,
      getLang: () => state.lang,
      serverNowMs: () => state.serverNowMs(),
      onBeforeFetch,
      onSeriesChanged,
    });

    return { host, state, ctrl, requestUpdate, onBeforeFetch, onSeriesChanged };
  }

  it("gates fetches while disconnected, guards missing transport/meta, handles non-finite clocks, and deduplicates empty entities", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const callWS = mockCallWS(async () => ({
      "sensor.living_supply_flow": [{ s: "40", lu: (nowMs - 1_800_000) / 1000 }],
    }));
    const hass = makeMockHass({ callWS });
    const h = createSeriesHarness({
      isConnected: false,
      hass,
      meta: sampleMeta(),
      serverNowMs: () => Number.NaN,
    });

    expect(h.ctrl.windowEndMs - h.ctrl.windowStartMs).toBe(24 * 3_600_000);
    expect(h.ctrl.loadingSeries).toBe(false);

    // While disconnected, both fetchSeries and syncDisplayUnit are no-ops.
    await h.ctrl.fetchSeries(false);
    h.ctrl.syncDisplayUnit(hass);
    expect(callWS).not.toHaveBeenCalled();

    // Missing hass, transport-less stub hass, and missing/not-found meta are safe no-ops.
    h.host.connect();
    await Promise.resolve();
    expect(callWS).toHaveBeenCalledTimes(1);
    // Non-finite serverNowMs fell back to Date.now(), producing a finite 24h window.
    expect(Number.isFinite(h.ctrl.seriesWindowEndMs)).toBe(true);
    expect(h.ctrl.seriesWindowEndMs - h.ctrl.seriesWindowStartMs).toBe(24 * 3_600_000);

    h.state.hass = null;
    await h.ctrl.fetchSeries(true);
    h.state.hass = { language: "en", states: {} } as unknown as HomeAssistant;
    await h.ctrl.fetchSeries(true);
    h.state.hass = hass;
    h.state.meta = null;
    await h.ctrl.fetchSeries(true);
    h.ctrl.syncDisplayUnit(hass);
    h.state.meta = sampleMeta({ found: false });
    await h.ctrl.fetchSeries(true);
    h.ctrl.syncDisplayUnit(hass);
    expect(callWS).toHaveBeenCalledTimes(1);

    // Empty entities commit coherent state once, deduplicate repeated calls, and cancel pending fetches.
    let resolvePending!: (val: Record<string, unknown>) => void;
    const deferredWS = mockCallWS(
      () =>
        new Promise<Record<string, unknown>>((resolve) => {
          resolvePending = resolve;
        }),
    );
    h.state.hass = makeMockHass({ callWS: deferredWS });
    h.state.meta = sampleMeta();
    h.state.metric = "temp";
    const pendingFetch = h.ctrl.fetchSeries(false);
    expect(h.ctrl.loadingSeries).toBe(true);

    // Switch to meta with zero entities for current metric -> cancels pending fetch immediately.
    h.state.meta = sampleMeta({ entities: {}, live: {} });
    h.onSeriesChanged.mockClear();
    h.requestUpdate.mockClear();
    await h.ctrl.fetchSeries(false);
    expect(h.ctrl.loadingSeries).toBe(false);
    expect(h.ctrl.seriesMap).toEqual({});
    expect(h.onSeriesChanged).toHaveBeenCalledTimes(1);
    expect(h.requestUpdate).toHaveBeenCalledTimes(1);

    // Stale deferred resolution is discarded cleanly.
    resolvePending({ "sensor.living_extract_temp": [{ s: "21", lu: nowMs / 1000 }] });
    await pendingFetch;
    expect(h.ctrl.seriesMap).toEqual({});

    // Repeated passive fetch on identical empty key is a zero-churn no-op.
    await h.ctrl.fetchSeries(false);
    expect(h.onSeriesChanged).toHaveBeenCalledTimes(1);
    expect(h.requestUpdate).toHaveBeenCalledTimes(1);

    h.host.disconnect();
  });

  it("preserves in-flight forced refreshes across meta pushes, coalesces duplicate fetches, discards stale rejections, and cancels on clearForRetry", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const deferred: Array<{
      resolve: (val: Record<string, unknown>) => void;
      reject: (err: unknown) => void;
    }> = [];
    const callWS = mockCallWS(
      () =>
        new Promise<Record<string, unknown>>((resolve, reject) => {
          deferred.push({ resolve, reject });
        }),
    );

    const observedInCallback: Array<{
      loading: boolean;
      error: string | null;
      unavailable: boolean;
    }> = [];
    const h = createSeriesHarness({
      hass: makeMockHass({ callWS }),
      meta: sampleMeta(),
      serverNowMs: () => nowMs,
    });
    h.onSeriesChanged.mockImplementation(() => {
      observedInCallback.push({
        loading: h.ctrl.loadingSeries,
        error: h.ctrl.seriesError,
        unavailable: h.ctrl.recorderUnavailable,
      });
    });

    // Initial airflow 24h load.
    const initial = h.ctrl.fetchSeries(false);
    // Duplicate passive fetch for same in-flight key coalesces without a second WS call.
    await h.ctrl.fetchSeries(false);
    expect(callWS).toHaveBeenCalledTimes(1);
    // Double hostConnected() while loading does not duplicate or abort the in-flight request.
    h.host.connect();
    expect(callWS).toHaveBeenCalledTimes(1);

    deferred[0].resolve({
      "sensor.living_supply_flow": [{ s: "40", lu: (nowMs - 1_800_000) / 1000 }],
      "sensor.living_extract_flow": [{ s: "38", lu: (nowMs - 1_800_000) / 1000 }],
    });
    await initial;
    expect(h.ctrl.seriesMap.supply_air_flow).toHaveLength(1);
    expect(observedInCallback.at(-1)).toEqual({
      loading: false,
      error: null,
      unavailable: false,
    });

    // Forced refresh of the SAME loaded airflow key must NOT be aborted by a concurrent passive meta push.
    const forcedRefresh = h.ctrl.fetchSeries(true);
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(h.ctrl.loadingSeries).toBe(true);
    await h.ctrl.fetchSeries(false);
    expect(h.ctrl.loadingSeries).toBe(true);
    expect(callWS).toHaveBeenCalledTimes(2);

    deferred[1].resolve({
      "sensor.living_supply_flow": [{ s: "55", lu: (nowMs - 600_000) / 1000 }],
      "sensor.living_extract_flow": [{ s: "55", lu: (nowMs - 600_000) / 1000 }],
    });
    await forcedRefresh;
    expect(h.ctrl.loadingSeries).toBe(false);
    expect(h.ctrl.seriesMap.supply_air_flow[0].v).toBe(55);

    // Switch to temp (pending) -> switch to co2 (pending) -> stale temp REJECTION is discarded.
    h.state.metric = "temp";
    const staleTemp = h.ctrl.fetchSeries(false);
    h.state.metric = "co2";
    const co2Fetch = h.ctrl.fetchSeries(false);
    expect(callWS).toHaveBeenCalledTimes(4);

    deferred[2].reject(new Error("Stale temp timeout"));
    await staleTemp;
    expect(h.ctrl.seriesError).toBeNull();
    expect(h.ctrl.loadingSeries).toBe(true);

    deferred[3].reject(new Error("CO2 DB busy"));
    await co2Fetch;
    expect(h.ctrl.seriesError).toBe("CO2 DB busy");
    expect(observedInCallback.at(-1)).toEqual({
      loading: false,
      error: "CO2 DB busy",
      unavailable: false,
    });

    // clearForRetry cancels an in-flight request and restores the committed window.
    h.state.metric = "airflow";
    const retryTarget = h.ctrl.fetchSeries(false);
    expect(h.ctrl.loadingSeries).toBe(true);
    h.ctrl.clearForRetry();
    expect(h.ctrl.loadingSeries).toBe(false);
    expect(h.ctrl.windowStartMs).toBe(h.ctrl.seriesWindowStartMs);
    expect(h.ctrl.windowEndMs).toBe(h.ctrl.seriesWindowEndMs);

    deferred[4].resolve({
      "sensor.living_supply_flow": [{ s: "99", lu: nowMs / 1000 }],
    });
    await retryTarget;
    expect(h.ctrl.seriesMap).toEqual({});

    h.host.disconnect();
  });

  it("refreshes stale windows and transient errors on reconnect, and guards poll and visibility callbacks", async () => {
    vi.useFakeTimers();
    try {
      const baseNow = Date.parse("2026-12-22T20:00:00Z");
      vi.setSystemTime(baseNow);
      let failMode: "none" | "transient" | "recorder" = "none";
      const deferred: Array<(val: Record<string, unknown>) => void> = [];
      let deferNext = false;

      const callWS = mockCallWS(async () => {
        if (deferNext) {
          deferNext = false;
          return await new Promise<Record<string, unknown>>((resolve) => {
            deferred.push(resolve);
          });
        }
        if (failMode === "transient") throw new Error("Temporary WS blip");
        if (failMode === "recorder") throw { code: "unknown_command" };
        return {
          "sensor.living_supply_flow": [{ s: "40", lu: (Date.now() - 600_000) / 1000 }],
        };
      });

      const h = createSeriesHarness({
        isConnected: false,
        hass: makeMockHass({ callWS }),
        meta: sampleMeta(),
        serverNowMs: () => Date.now(),
      });

      // Connect -> initial fetch succeeds.
      h.host.connect();
      await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(1));
      await Promise.resolve();

      // Quick disconnect/reconnect (< 60s) reuses cached series without re-fetching.
      h.host.disconnect();
      vi.advanceTimersByTime(10_000);
      h.host.connect();
      await Promise.resolve();
      expect(callWS).toHaveBeenCalledTimes(1);

      // Slow disconnect/reconnect (>= 60s) detects stale window and forces a refresh.
      h.host.disconnect();
      vi.advanceTimersByTime(65_000);
      h.host.connect();
      await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(2));
      await Promise.resolve();

      // Transient seriesError automatically retries on reconnect even within < 60s.
      failMode = "transient";
      await h.ctrl.fetchSeries(true);
      expect(h.ctrl.seriesError).toBe("Temporary WS blip");
      failMode = "none";
      h.host.disconnect();
      vi.advanceTimersByTime(5_000);
      h.host.connect();
      await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(4));
      await Promise.resolve();
      expect(h.ctrl.seriesError).toBeNull();

      // recorderUnavailable stays quiet on rapid (< 60s) reconnect.
      failMode = "recorder";
      await h.ctrl.fetchSeries(true);
      expect(h.ctrl.recorderUnavailable).toBe(true);
      h.host.disconnect();
      vi.advanceTimersByTime(5_000);
      h.host.connect();
      await Promise.resolve();
      expect(callWS).toHaveBeenCalledTimes(5);

      // Poll and visibility callbacks skip when loading or when meta is missing/not-found.
      failMode = "none";
      deferNext = true;
      const inFlight = h.ctrl.fetchSeries(true);
      expect(callWS).toHaveBeenCalledTimes(6);
      vi.advanceTimersByTime(HISTORY_REFRESH_MS);
      Object.defineProperty(document, "hidden", { value: false, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
      expect(callWS).toHaveBeenCalledTimes(6);

      deferred[0]({ "sensor.living_supply_flow": [{ s: "45", lu: Date.now() / 1000 }] });
      await inFlight;

      h.state.meta = sampleMeta({ found: false });
      vi.advanceTimersByTime(HISTORY_REFRESH_MS);
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
      expect(callWS).toHaveBeenCalledTimes(6);

      h.host.disconnect();
    } finally {
      vi.useRealTimers();
    }
  });

  it("refetches on runtime display-unit and statistics-units changes, clears unit context on reset, and deduplicates WS entity IDs", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const wsMsgs: Array<Record<string, unknown>> = [];
    const callWS = mockCallWS(async (msg) => {
      wsMsgs.push({ ...msg });
      return {
        "sensor.living_extract_temp": [
          { s: "21.5", lu: (nowMs - 1_800_000) / 1000 },
          { start: nowMs - 3_600_000, mean: 70.5, min: 69, max: 72 },
        ],
        "sensor.shared_flow": [{ s: "42", lu: (nowMs - 1_800_000) / 1000 }],
      };
    });

    const hassC = makeMockHass({
      states: {
        "sensor.living_extract_temp": {
          state: "21.5",
          attributes: { unit_of_measurement: "°C" },
        },
      },
      callWS,
    });
    const h = createSeriesHarness({
      hass: hassC,
      meta: sampleMeta(),
      metric: "temp",
      range: "24h",
      serverNowMs: () => nowMs,
    });

    // Initial fetch in °C; syncing with same unit is a no-op.
    await h.ctrl.fetchSeries(false);
    expect(callWS).toHaveBeenCalledTimes(1);
    h.ctrl.syncDisplayUnit(hassC);
    await Promise.resolve();
    expect(callWS).toHaveBeenCalledTimes(1);

    // Changing entity display unit at runtime (°C -> °F) triggers automatic refetch.
    const hassF = makeMockHass({
      states: {
        "sensor.living_extract_temp": {
          state: "70.7",
          attributes: { unit_of_measurement: "°F" },
        },
      },
      callWS,
    });
    h.state.hass = hassF;
    h.ctrl.syncDisplayUnit(hassF);
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(2));

    // Statistics range: hydrating entity unit_of_measurement after initial fallback temp unit triggers refetch with `units`.
    const hassFallbackF = makeMockHass({
      config: { unit_system: { temperature: "°F" } },
      states: {},
      callWS,
    });
    h.state.hass = hassFallbackF;
    h.state.range = "7d";
    await h.ctrl.fetchSeries(false);
    expect(callWS).toHaveBeenCalledTimes(3);
    expect(wsMsgs[2].units).toBeUndefined();

    h.state.hass = hassF;
    h.ctrl.syncDisplayUnit(hassF);
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(4));
    expect(wsMsgs[3].units).toEqual({ temperature: "°F" });

    // reset() clears unit context while preserving seriesTargetKey unless clearTargetKey is set.
    expect(h.ctrl.seriesTargetKey).toBe("room|slave_2");
    h.ctrl.reset();
    expect(h.ctrl.seriesTargetKey).toBe("room|slave_2");
    // syncDisplayUnit right after reset does not trigger a spurious refetch.
    h.ctrl.syncDisplayUnit(hassC);
    await Promise.resolve();
    expect(callWS).toHaveBeenCalledTimes(4);

    h.ctrl.reset({ clearTargetKey: true });
    expect(h.ctrl.seriesTargetKey).toBe("");

    // Duplicate entity IDs across descriptors are sent once to HA Recorder and populate both series keys.
    h.state.meta = sampleMeta({
      entities: {
        supply_air_flow: "sensor.shared_flow",
        extract_air_flow: "sensor.shared_flow",
      },
    });
    h.state.metric = "airflow";
    h.state.range = "24h";
    await h.ctrl.fetchSeries(false);
    expect(wsMsgs[4].entity_ids).toEqual(["sensor.shared_flow"]);
    expect(h.ctrl.seriesMap.supply_air_flow).toHaveLength(1);
    expect(h.ctrl.seriesMap.extract_air_flow).toHaveLength(1);
  });
});

describe("ChartScrubController", () => {
  const SAMPLE_POINTS: readonly ChartPoint[] = Array.from({ length: 15 }, (_, idx) => ({
    t: 1_000_000 + idx * 1_000,
    v: 20 + idx,
  }));
  const START_MS = 1_000_000;
  const END_MS = 1_014_000;

  function makeRect(left: number, width: number): DOMRect {
    return {
      left,
      top: 0,
      right: left + width,
      bottom: 168,
      width,
      height: 168,
      x: left,
      y: 0,
      toJSON: () => ({}),
    };
  }

  function createScrubHarness(opts?: {
    isConnected?: boolean;
    narrow?: boolean;
    ownerDocument?: Document | null;
    withPlot?: boolean;
    withTooltip?: boolean;
    withDock?: boolean;
    shadowRoot?: ParentNode | null;
  }) {
    const controllers: ReactiveController[] = [];
    let connected = opts?.isConnected;
    let narrow = opts?.narrow ?? false;
    let ownerDoc: Document | null | undefined = opts?.ownerDocument;
    const requestUpdate = vi.fn();

    let shadowRoot: ParentNode | null;
    let plotWrap: HTMLDivElement | null = null;
    let tooltip: HTMLDivElement | null = null;
    let scrubDock: HTMLDivElement | null = null;

    if (opts && "shadowRoot" in opts) {
      shadowRoot = opts.shadowRoot ?? null;
    } else {
      const doc = ownerDoc ?? document;
      const root = doc.createElement("div");
      if (opts?.withPlot !== false) {
        plotWrap = doc.createElement("div");
        plotWrap.className = "mc-plot-wrap";
        vi.spyOn(plotWrap, "getBoundingClientRect").mockReturnValue(makeRect(0, 280));
        root.appendChild(plotWrap);
      }
      if (opts?.withTooltip) {
        tooltip = doc.createElement("div");
        tooltip.className = "mc-tooltip";
        tooltip.dataset.hoverX = "50";
        vi.spyOn(tooltip, "getBoundingClientRect").mockReturnValue(makeRect(0, 120));
        (plotWrap ?? root).appendChild(tooltip);
      }
      if (opts?.withDock) {
        scrubDock = doc.createElement("div");
        scrubDock.className = "mc-scrub-dock";
        root.appendChild(scrubDock);
      }
      shadowRoot = root;
    }

    const host: ChartScrubHost & {
      connect: () => void;
      disconnect: () => void;
      update: () => void;
      setNarrow: (val: boolean) => void;
      setOwnerDocument: (doc: Document | null | undefined) => void;
      setShadowRoot: (root: ParentNode | null) => void;
    } = {
      get shadowRoot() {
        return shadowRoot;
      },
      get ownerDocument() {
        return ownerDoc;
      },
      get isConnected() {
        return connected;
      },
      addController(c: ReactiveController) {
        controllers.push(c);
      },
      removeController(c: ReactiveController) {
        const idx = controllers.indexOf(c);
        if (idx >= 0) controllers.splice(idx, 1);
      },
      requestUpdate,
      updateComplete: Promise.resolve(true),
      connect() {
        connected = true;
        for (const c of controllers) c.hostConnected?.();
      },
      disconnect() {
        connected = false;
        for (const c of controllers) c.hostDisconnected?.();
      },
      update() {
        for (const c of controllers) c.hostUpdated?.();
      },
      setNarrow(val: boolean) {
        narrow = val;
      },
      setOwnerDocument(doc: Document | null | undefined) {
        ownerDoc = doc;
      },
      setShadowRoot(root: ParentNode | null) {
        shadowRoot = root;
      },
    };

    const ctrl = new ChartScrubController(host, () => narrow);
    return { host, ctrl, requestUpdate, plotWrap, tooltip, scrubDock };
  }

  function makePointerEvent(
    type: string,
    init: PointerEventInit & {
      currentTarget?: EventTarget | null;
      isTrusted?: boolean;
      target?: EventTarget | null;
      composedPath?: () => EventTarget[];
      omitComposedPath?: boolean;
    } = {},
  ): PointerEvent {
    const ev = new PointerEvent(type, init);
    if ("currentTarget" in init) {
      Object.defineProperty(ev, "currentTarget", { value: init.currentTarget, configurable: true });
    }
    if ("isTrusted" in init) {
      Object.defineProperty(ev, "isTrusted", { value: init.isTrusted, configurable: true });
    }
    if ("target" in init) {
      Object.defineProperty(ev, "target", { value: init.target, configurable: true });
    }
    if (init.omitComposedPath) {
      Object.defineProperty(ev, "composedPath", { value: undefined, configurable: true });
    } else if (init.composedPath) {
      Object.defineProperty(ev, "composedPath", { value: init.composedPath, configurable: true });
    }
    return ev;
  }

  it("tracks primary pointers, manages pointer capture safely, guards invalid geometry, and avoids redundant requestUpdate()", () => {
    const h = createScrubHarness({ withPlot: true });
    const plot = h.plotWrap!;

    // Mouse hover sets hoverIdx/hoverTimeMs once; same-bucket moves trigger ZERO redundant updates.
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "mouse",
        pointerId: 1,
        clientX: 40, // frac = 40/280 -> idx = 2 (t = 1_002_000)
        buttons: 0,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(2);
    expect(h.ctrl.hoverTimeMs).toBe(1_002_000);
    expect(h.ctrl.hoverPinnedByTouch).toBe(false);
    expect(h.ctrl.hoverAnnounceLive).toBe(false);
    expect(h.requestUpdate).toHaveBeenCalledTimes(1);

    // Moving 2px within same point does NOT request an update.
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "mouse",
        pointerId: 1,
        clientX: 42,
        buttons: 0,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.requestUpdate).toHaveBeenCalledTimes(1);

    // Same index with a changed timestamp DOES request an update.
    const shiftedPoints: ChartPoint[] = SAMPLE_POINTS.map((p) => ({ t: p.t + 50, v: p.v }));
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "mouse",
        pointerId: 1,
        clientX: 40,
        buttons: 0,
        currentTarget: plot,
      }),
      shiftedPoints,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(2);
    expect(h.ctrl.hoverTimeMs).toBe(1_002_050);
    expect(h.requestUpdate).toHaveBeenCalledTimes(2);

    // Right-click, middle-click, right-drag, and touch move with buttons=0 are ignored.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "mouse",
        button: 2,
        buttons: 2,
        clientX: 200,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "mouse",
        buttons: 2,
        clientX: 200,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "touch",
        buttons: 0,
        clientX: 200,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(2);

    // Pointer capture acquire, reuse on same pointerId, ignore secondary pointer, and release on pointerup.
    let capturedId: number | null = null;
    const setCap = vi.fn((id: number) => {
      capturedId = id;
    });
    const hasCap = vi.fn((id: number) => capturedId === id);
    const relCap = vi.fn((id: number) => {
      if (capturedId === id) capturedId = null;
    });
    Object.defineProperty(plot, "setPointerCapture", { value: setCap, configurable: true });
    Object.defineProperty(plot, "hasPointerCapture", { value: hasCap, configurable: true });
    Object.defineProperty(plot, "releasePointerCapture", { value: relCap, configurable: true });

    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        pointerId: 7,
        button: 0,
        buttons: 1,
        clientX: 60, // idx = 3
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(setCap).toHaveBeenCalledTimes(1);
    expect(setCap).toHaveBeenCalledWith(7);
    expect(h.ctrl.hoverIdx).toBe(3);
    expect(h.ctrl.hoverPinnedByTouch).toBe(true);
    expect(h.ctrl.hoverAnnounceLive).toBe(true);

    // Repeated pointerdown with identical target & pointerId reuses capture without re-calling setPointerCapture.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        pointerId: 7,
        button: 0,
        buttons: 1,
        clientX: 60,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(setCap).toHaveBeenCalledTimes(1);

    // Secondary pointer (pointerId: 8) cannot hijack down/move/up/cancel/leave while pointer 7 is active.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        pointerId: 8,
        button: 0,
        clientX: 260,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "touch",
        pointerId: 8,
        buttons: 1,
        clientX: 260,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerUp(makePointerEvent("pointerup", { pointerType: "touch", pointerId: 8 }));
    h.ctrl.handlePointerCancel(
      makePointerEvent("pointercancel", { pointerType: "touch", pointerId: 8 }),
    );
    h.ctrl.handlePointerLeave(
      makePointerEvent("pointerleave", { pointerType: "mouse", pointerId: 8 }),
    );
    expect(h.ctrl.hoverIdx).toBe(3);
    expect(relCap).not.toHaveBeenCalled();

    // Trusted non-primary events are ignored across all pointer handlers.
    const nonPrimary = { isTrusted: true, isPrimary: false, pointerId: 7, currentTarget: plot };
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", { ...nonPrimary, clientX: 260 }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", { ...nonPrimary, buttons: 1, clientX: 260 }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerUp(makePointerEvent("pointerup", nonPrimary));
    h.ctrl.handlePointerCancel(makePointerEvent("pointercancel", nonPrimary));
    expect(h.ctrl.hoverIdx).toBe(3);

    // Slight finger jitter within the SAME point preserves tap-toggle candidate; moving to idx 6 clears it.
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "touch",
        pointerId: 7,
        buttons: 1,
        clientX: 61, // still idx = 3
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(3);

    // Dragging primary touch pointer to idx 6 clears tap-toggle candidate and stays pinned on pointerup.
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "touch",
        pointerId: 7,
        buttons: 1,
        clientX: 120,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(6);
    expect(h.ctrl.hoverAnnounceLive).toBe(false);
    h.ctrl.handlePointerUp(makePointerEvent("pointerup", { pointerType: "touch", pointerId: 7 }));
    expect(relCap).toHaveBeenCalledWith(7);
    expect(h.ctrl.hoverIdx).toBe(6);
    expect(h.ctrl.hoverPinnedByTouch).toBe(true);

    // Subsequent mouse pointermove unpins touch mode; mouse drag released outside frees capture on buttons=0 move.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "mouse",
        pointerId: 11,
        button: 0,
        buttons: 1,
        clientX: 140,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverPinnedByTouch).toBe(false);
    expect(setCap).toHaveBeenCalledWith(11);
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "mouse",
        pointerId: 11,
        buttons: 0,
        clientX: 160,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(relCap).toHaveBeenCalledWith(11);
    expect(h.ctrl.hoverIdx).toBe(8);

    // No-arg handlePointerCancel() clears active hover cleanly.
    h.ctrl.handlePointerCancel();
    expect(h.ctrl.hoverIdx).toBeNull();

    // Capture methods throwing DOMException or missing hasPointerCapture/setPointerCapture are handled safely.
    const throwingCap = vi.fn(() => {
      throw new DOMException("Not active", "NotFoundError");
    });
    Object.defineProperty(plot, "setPointerCapture", { value: throwingCap, configurable: true });
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "mouse",
        pointerId: 12,
        clientX: 40,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(2);
    h.ctrl.clear();

    // Missing hasPointerCapture + throwing releasePointerCapture still cleans up cleanly.
    Object.defineProperty(plot, "setPointerCapture", { value: vi.fn(), configurable: true });
    Object.defineProperty(plot, "hasPointerCapture", { value: undefined, configurable: true });
    Object.defineProperty(plot, "releasePointerCapture", {
      value: throwingCap,
      configurable: true,
    });
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "mouse",
        pointerId: 13,
        clientX: 40,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(() => h.ctrl.clear()).not.toThrow();

    // Missing setPointerCapture and non-finite pointerId still scrub cleanly.
    Object.defineProperty(plot, "setPointerCapture", { value: undefined, configurable: true });
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "mouse",
        pointerId: 14,
        clientX: 60,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(3);
    h.ctrl.clear();

    const nanIdEv = makePointerEvent("pointerdown", {
      pointerType: "mouse",
      clientX: 80,
      currentTarget: plot,
    });
    Object.defineProperty(nanIdEv, "pointerId", { value: Number.NaN, configurable: true });
    h.ctrl.handlePointerDown(nanIdEv, SAMPLE_POINTS, START_MS, END_MS);
    expect(h.ctrl.hoverIdx).toBe(4);

    // Fallback to shadowRoot .mc-plot-wrap when currentTarget is null; empty anchorPoints clears hover.
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "mouse",
        clientX: 100,
        buttons: 0,
        currentTarget: null,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(5);
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", { pointerType: "mouse", clientX: 100, currentTarget: plot }),
      [],
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBeNull();

    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", { pointerType: "mouse", clientX: 100, currentTarget: plot }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(5);
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", { pointerType: "mouse", clientX: 100, currentTarget: plot }),
      [],
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBeNull();

    // Invalid coordinates/bounds and missing plot element are safe no-ops.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", { clientX: 40, currentTarget: plot }),
      SAMPLE_POINTS,
      Number.NaN,
      END_MS,
    );
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", { clientX: 40, currentTarget: plot }),
      SAMPLE_POINTS,
      END_MS,
      START_MS,
    );
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", { clientX: 140, currentTarget: plot }),
      SAMPLE_POINTS,
      -1e308,
      1e308,
    );
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", { clientX: Number.NaN, currentTarget: plot }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    vi.spyOn(plot, "getBoundingClientRect").mockReturnValue(makeRect(0, 0));
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", { clientX: 40, currentTarget: plot }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBeNull();

    h.host.setShadowRoot(null);
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", { clientX: 40, currentTarget: null }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", { clientX: 40, currentTarget: null }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBeNull();
    h.host.disconnect();
  });

  it("handles keyboard stepping, IME/modifier guards, Escape propagation, out-of-bounds recovery, and empty series", () => {
    const h = createScrubHarness({ withPlot: true });

    const fireKey = (init: KeyboardEventInit & { defaultPrevented?: boolean }) => {
      const ev = new KeyboardEvent("keydown", { cancelable: true, ...init });
      if (init.defaultPrevented) ev.preventDefault();
      const stopProp = vi.spyOn(ev, "stopPropagation");
      h.ctrl.handlePlotKeydown(ev, SAMPLE_POINTS);
      return { ev, stopProp };
    };

    // Ignored keys: IME composing, already defaultPrevented, Alt/Ctrl/Meta, Shift+Home/End/Escape, unrecognized key.
    for (const init of [
      { key: "ArrowRight", isComposing: true },
      { key: "ArrowRight", altKey: true },
      { key: "ArrowLeft", ctrlKey: true },
      { key: "Home", metaKey: true },
      { key: "Home", shiftKey: true },
      { key: "End", shiftKey: true },
      { key: "ArrowUp" },
      { key: "Escape" }, // nothing hovered -> does not preventDefault or stopPropagation
    ]) {
      const { ev, stopProp } = fireKey(init);
      expect(ev.defaultPrevented).toBe(false);
      expect(stopProp).not.toHaveBeenCalled();
    }
    expect(fireKey({ key: "ArrowRight", defaultPrevented: true }).ev.defaultPrevented).toBe(true);
    expect(h.ctrl.hoverIdx).toBeNull();
    expect(h.requestUpdate).not.toHaveBeenCalled();

    // ArrowLeft from null starts at lastIdx; Shift+ArrowLeft steps by 10; Home at 0 keeps preventDefault without redundant update.
    expect(fireKey({ key: "ArrowLeft" }).ev.defaultPrevented).toBe(true);
    expect(h.ctrl.hoverIdx).toBe(14);
    expect(h.ctrl.hoverAnnounceLive).toBe(true);
    expect(h.requestUpdate).toHaveBeenCalledTimes(1);

    fireKey({ key: "ArrowLeft", shiftKey: true });
    expect(h.ctrl.hoverIdx).toBe(4);
    fireKey({ key: "ArrowRight", shiftKey: true });
    expect(h.ctrl.hoverIdx).toBe(14);
    fireKey({ key: "Home" });
    expect(h.ctrl.hoverIdx).toBe(0);
    const updatesBeforeRepeatHome = h.requestUpdate.mock.calls.length;
    expect(fireKey({ key: "Home" }).ev.defaultPrevented).toBe(true);
    expect(fireKey({ key: "ArrowLeft" }).ev.defaultPrevented).toBe(true);
    expect(h.requestUpdate).toHaveBeenCalledTimes(updatesBeforeRepeatHome);

    // Touch-pinned hover cleared by keyboard navigation so blur dismisses cleanly.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        clientX: 40,
        currentTarget: h.plotWrap!,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverPinnedByTouch).toBe(true);
    fireKey({ key: "End" });
    expect(h.ctrl.hoverIdx).toBe(14);
    expect(h.ctrl.hoverPinnedByTouch).toBe(false);

    // Shrunk anchorPoints (hoverIdx=14 > new lastIdx=2) normalizes currentIdx so ArrowLeft/ArrowRight land in bounds.
    const shortPts = SAMPLE_POINTS.slice(0, 3);
    h.ctrl.handlePlotKeydown(new KeyboardEvent("keydown", { key: "ArrowLeft" }), shortPts);
    expect(h.ctrl.hoverIdx).toBe(2);

    // Shift+Escape does not dismiss; plain Escape dismisses and stops propagation (even when anchorPoints is empty).
    const shiftEsc = fireKey({ key: "Escape", shiftKey: true });
    expect(shiftEsc.ev.defaultPrevented).toBe(false);
    expect(h.ctrl.hoverIdx).toBe(2);

    const escOnEmpty = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    const escStop = vi.spyOn(escOnEmpty, "stopPropagation");
    h.ctrl.handlePlotKeydown(escOnEmpty, []);
    expect(escOnEmpty.defaultPrevented).toBe(true);
    expect(escStop).toHaveBeenCalledTimes(1);
    expect(h.ctrl.hoverIdx).toBeNull();

    // Non-Escape keydown on empty anchorPoints clears stale hover without calling preventDefault.
    fireKey({ key: "ArrowRight" });
    expect(h.ctrl.hoverIdx).toBe(0);
    const emptyRight = new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true });
    h.ctrl.handlePlotKeydown(emptyRight, []);
    expect(emptyRight.defaultPrevented).toBe(false);
    expect(h.ctrl.hoverIdx).toBeNull();

    // Clear on blur when keyboard-scrubbing.
    fireKey({ key: "ArrowRight" });
    expect(h.ctrl.hoverIdx).toBe(0);
    h.ctrl.handleBlur();
    expect(h.ctrl.hoverIdx).toBeNull();
    h.host.disconnect();
  });

  it("manages ownerDocument/defaultView listeners, document adoption, tooltip clamping edge cases, hostUpdated cleanup, and SSR safety", () => {
    const subDoc = document.implementation.createHTMLDocument("sub");
    const subAddSpy = vi.spyOn(subDoc, "addEventListener");
    const subRemoveSpy = vi.spyOn(subDoc, "removeEventListener");
    const mainAddSpy = vi.spyOn(document, "addEventListener");
    const winAddSpy = vi.spyOn(window, "addEventListener");
    const winRemoveSpy = vi.spyOn(window, "removeEventListener");

    // Start disconnected -> scrubbing does not attach global listeners until hostConnected().
    const h = createScrubHarness({
      isConnected: false,
      ownerDocument: subDoc,
      withPlot: true,
      withTooltip: true,
      withDock: true,
    });

    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        clientX: 40,
        currentTarget: h.plotWrap!,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverPinnedByTouch).toBe(true);
    expect(subAddSpy).not.toHaveBeenCalled();
    expect(winAddSpy).not.toHaveBeenCalled();

    // Connect attaches outside pointerdown on subDoc (not main document) and resize on window.
    h.host.connect();
    expect(subAddSpy).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
    expect(mainAddSpy).not.toHaveBeenCalled();
    expect(winAddSpy).toHaveBeenCalledWith("resize", expect.any(Function), { passive: true });

    // Trusted non-primary outside pointerdown on subDoc is ignored.
    subDoc.dispatchEvent(
      makePointerEvent("pointerdown", { isTrusted: true, isPrimary: false, bubbles: true }),
    );
    expect(h.ctrl.hoverIdx).toBe(2);

    // Click inside .mc-scrub-dock (via composedPath) and inside .mc-plot-wrap (via target fallback without composedPath) keep scrub pinned.
    const dockChild = subDoc.createElement("button");
    h.scrubDock!.appendChild(dockChild);
    subDoc.dispatchEvent(
      makePointerEvent("pointerdown", {
        bubbles: true,
        composedPath: () => [dockChild, h.scrubDock!, subDoc.body],
      }),
    );
    expect(h.ctrl.hoverIdx).toBe(2);

    const plotChild = subDoc.createElement("span");
    h.plotWrap!.appendChild(plotChild);
    const registeredOutside = subAddSpy.mock.calls.find(([type]) => type === "pointerdown")?.[1] as
      | ((ev: PointerEvent) => void)
      | undefined;
    expect(registeredOutside).toBeTypeOf("function");

    // Empty composedPath and omitted composedPath both fall back to target containment safely.
    registeredOutside?.(
      makePointerEvent("pointerdown", {
        composedPath: () => [],
        target: plotChild,
      }),
    );
    expect(h.ctrl.hoverIdx).toBe(2);

    registeredOutside?.(
      makePointerEvent("pointerdown", {
        omitComposedPath: true,
        target: plotChild,
      }),
    );
    expect(h.ctrl.hoverIdx).toBe(2);

    // Empty composedPath + non-Node target dismisses safely without throwing.
    registeredOutside?.(
      makePointerEvent("pointerdown", {
        composedPath: () => [],
        target: window,
      }),
    );
    expect(h.ctrl.hoverIdx).toBeNull();
    expect(subRemoveSpy).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
    expect(winRemoveSpy).toHaveBeenCalledWith("resize", expect.any(Function));

    // Real outside pointerdown dispatched on subDoc.body dismisses touch-pinned scrub.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        clientX: 40,
        currentTarget: h.plotWrap!,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(2);
    subDoc.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    expect(h.ctrl.hoverIdx).toBeNull();

    // Adopting into main document migrates both outside pointerdown and resize cleanly.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        clientX: 40,
        currentTarget: h.plotWrap!,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    const fakeWin = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as Window;
    const altDoc = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      defaultView: fakeWin,
    } as unknown as Document;
    h.host.setOwnerDocument(altDoc);
    h.host.connect();
    expect(subRemoveSpy).toHaveBeenCalledTimes(3);
    expect(altDoc.addEventListener).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
    expect(fakeWin.addEventListener).toHaveBeenCalledWith("resize", expect.any(Function), {
      passive: true,
    });
    h.host.setOwnerDocument(document);
    h.host.connect();
    expect(altDoc.removeEventListener).toHaveBeenCalledWith(
      "pointerdown",
      expect.any(Function),
      true,
    );
    expect(fakeWin.removeEventListener).toHaveBeenCalledWith("resize", expect.any(Function));

    // Window resize skips tooltip sync when narrow and clamps accurately when wide.
    const tip = h.tooltip!;
    h.host.setNarrow(true);
    tip.style.left = "";
    tip.style.right = "";
    window.dispatchEvent(new Event("resize"));
    expect(tip.style.left).toBe("");
    h.host.update();
    expect(tip.style.left).toBe("");

    h.host.setNarrow(false);
    // Empty, missing, and NaN data-hover-x plus non-positive/NaN widths are guarded safely.
    tip.dataset.hoverX = "   ";
    h.ctrl.syncTooltipPosition();
    expect(tip.style.left).toBe("");
    delete tip.dataset.hoverX;
    h.ctrl.syncTooltipPosition();
    expect(tip.style.left).toBe("");
    tip.dataset.hoverX = "not-a-number";
    h.ctrl.syncTooltipPosition();
    expect(tip.style.left).toBe("");

    tip.dataset.hoverX = "120"; // clamps to 100% -> places gap (10px) from right edge
    vi.spyOn(h.plotWrap!, "getBoundingClientRect").mockReturnValue(makeRect(0, 260.6));
    vi.spyOn(tip, "getBoundingClientRect").mockReturnValue(makeRect(0, 210));
    window.dispatchEvent(new Event("resize"));
    expect(tip.style.right).toBe("10px");
    expect(tip.style.left).toBe("auto");

    // Fractional width rounding never overflows maxOffset; ultra-tight plot clamps to 0px.
    tip.dataset.hoverX = "42";
    h.ctrl.syncTooltipPosition();
    expect(tip.style.left).toBe("46px");

    vi.spyOn(h.plotWrap!, "getBoundingClientRect").mockReturnValue(makeRect(0, 212));
    h.ctrl.syncTooltipPosition();
    expect(tip.style.left).toBe("0px");

    vi.spyOn(tip, "getBoundingClientRect").mockReturnValue(makeRect(0, 0));
    tip.style.left = "77px";
    h.ctrl.syncTooltipPosition();
    expect(tip.style.left).toBe("77px");

    // hostUpdated() clears stale hover + global listeners when .mc-plot-wrap unmounts (e.g. empty series/error).
    h.plotWrap!.remove();
    h.requestUpdate.mockClear();
    h.host.update();
    expect(h.ctrl.hoverIdx).toBeNull();
    expect(h.requestUpdate).not.toHaveBeenCalled();

    // hostUpdated() with null shadowRoot or idle hover does not throw; outside pointerdown with null shadowRoot clears cleanly.
    h.host.update();
    h.host.setShadowRoot(null);
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        clientX: 40,
        currentTarget: h.plotWrap!,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverPinnedByTouch).toBe(true);
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    expect(h.ctrl.hoverIdx).toBeNull();

    h.ctrl.handlePlotKeydown(new KeyboardEvent("keydown", { key: "Home" }), SAMPLE_POINTS);
    h.host.update();
    expect(h.ctrl.hoverIdx).toBe(0);
    h.ctrl.syncTooltipPosition();
    h.host.disconnect();

    // Missing global document & window (SSR) never throws during attach/detach.
    try {
      const ssr = createScrubHarness({
        ownerDocument: undefined,
        shadowRoot: null,
      });
      vi.stubGlobal("document", undefined);
      vi.stubGlobal("window", undefined);
      ssr.ctrl.handlePlotKeydown(new KeyboardEvent("keydown", { key: "Home" }), SAMPLE_POINTS);
      expect(ssr.ctrl.hoverIdx).toBe(0);
      ssr.host.disconnect();
      expect(ssr.ctrl.hoverIdx).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("climate-chart-chrome helpers", () => {
  function mountTemplate(tpl: TemplateResult | typeof import("lit").nothing): HTMLDivElement {
    const host = document.createElement("div");
    render(tpl, host);
    return host;
  }

  function makePlotGeometry(overrides: Partial<PlotGeometry> = {}): PlotGeometry {
    const meta = overrides.meta ?? sampleMeta();
    const startMs = Date.parse("2026-12-22T00:00:00Z");
    const endMs = Date.parse("2026-12-22T20:00:00Z");
    return {
      cacheKey: "test",
      meta,
      seriesMap: {},
      effectiveMap: {},
      visibleSeries: [],
      hasPoints: true,
      startMs,
      endMs,
      stepMode: "linear",
      threshold: null,
      thresholdY: null,
      thresholdActive: null,
      showMinMaxEnv: false,
      yDomain: { min: 0, max: 100, ticks: [0, 50, 100] },
      yDecimals: 0,
      widestTick: "100",
      anchorPoints: [],
      tempDelta: { gainPath: "", coolingPath: "", avgDelta: null, mode: "none" },
      minMaxPath: "",
      seriesItems: [],
      xTicks: [],
      midnightMarkers: [],
      bounds: { min: 20, max: 40 },
      ...overrides,
    };
  }

  it("createChartTextHelper works when destructured and resolves labels safely across EN and DE", () => {
    const enText = createChartTextHelper("en");
    const { metricTabLabel, metricAriaLabel, seriesLabel } = enText;

    expect(metricTabLabel("airflow")).toBe("Airflow");
    expect(metricTabLabel("temp")).toBe("Temps");
    expect(metricTabLabel("co2")).toBe("CO₂");
    expect(metricTabLabel("voc")).toBe("VOC");
    expect(metricTabLabel("humidity")).toBe("Humidity");
    expect(metricTabLabel("hrv")).toBe("HRV");
    expect(metricTabLabel("thermal")).toBe("Heat");

    expect(metricAriaLabel("temp")).toBe("Temperature");
    expect(metricAriaLabel("hrv")).toBe("HRV efficiency");
    expect(metricAriaLabel("airflow")).toBe("Airflow");
    expect(metricAriaLabel("thermal")).toBe("Heat");

    expect(seriesLabel({ key: "k1", labelText: "  Living Room  ", color: "#000" })).toBe(
      "Living Room",
    );
    expect(seriesLabel({ key: "k2", labelText: "   ", labelKey: "supply", color: "#000" })).toBe(
      "Supply",
    );
    expect(seriesLabel({ key: "k3", labelKey: "series_room_temp", color: "#000" })).toBe(
      "Room (extract)",
    );
    expect(
      seriesLabel({
        key: "k4",
        labelKey: "nonexistent_runtime_key" as ChartSeriesDescriptor["labelKey"],
        color: "#000",
      }),
    ).toBe("k4");
    expect(seriesLabel({ key: "raw_key", color: "#000" })).toBe("raw_key");

    const deText = createChartTextHelper("de");
    expect(deText.metricTabLabel("temp")).toBe("Temp.");
    expect(deText.metricAriaLabel("temp")).toBe("Temperatur");
    expect(deText.metricAriaLabel("hrv")).toBe("WRG-Wirkungsgrad");
    expect(deText.seriesLabel({ key: "s", labelKey: "supply", color: "#000" })).toBe("Zuluft");
  });

  it("computeTabLiveSummary formats multi-room ranges, negative spans, humidity normalization, and single-room fallbacks", () => {
    const en = createChartTextHelper("en");
    const de = createChartTextHelper("de");

    // Multi-room: all unavailable -> em-dash.
    const multiMeta = sampleMeta({
      scope: "house",
      unit_key: null,
      entities: {},
      live: {},
      compare_units: [
        {
          key: "u1",
          name: "Room 1",
          available: true,
          entities: {
            extract_air_temperature: "sensor.r1_t",
            humidity_extract_air: "sensor.r1_rh",
            absolute_humidity_extract_air: "sensor.r1_abs",
            co2_extract_air: "sensor.r1_co2",
            heat_recovery_efficiency: "sensor.r1_hrv",
          },
          live: {
            extract_air_temperature: -5.2,
            humidity_extract_air: 47,
            absolute_humidity_extract_air: 8.6,
            co2_extract_air: 840,
            heat_recovery_efficiency: 87.1,
          },
        },
        {
          key: "u2",
          name: "Room 2",
          available: true,
          entities: {
            extract_air_temperature: "sensor.r2_t",
            humidity_extract_air: "sensor.r2_rh",
            absolute_humidity_extract_air: "sensor.r2_abs",
            co2_extract_air: "sensor.r2_co2",
            heat_recovery_efficiency: "sensor.r2_hrv",
          },
          live: {
            extract_air_temperature: -1.4,
            humidity_extract_air: 55,
            absolute_humidity_extract_air: 10.4,
            co2_extract_air: 1120,
            heat_recovery_efficiency: 87.4,
          },
        },
      ],
    });

    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: multiMeta,
        states: {
          "sensor.r1_t": { state: "unavailable" },
          "sensor.r2_t": { state: "unknown" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "—" });

    // Negative upper bound separates en-dash from typographic minus so "–−" never collides.
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: multiMeta,
        states: undefined,
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "−5.2 – −1.4\u00a0°C" });

    // Mixed sign stays compact; German DIN 5008 decimal comma & % spacing applied.
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: multiMeta,
        states: {
          "sensor.r1_t": { state: "-2.0" },
          "sensor.r2_t": { state: "18.5" },
        },
        humidityMode: "rh",
        text: de,
      }),
    ).toEqual({ text: "−2,0–18,5\u00a0°C" });

    // Single live room and < 0.05 spread collapse cleanly.
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: multiMeta,
        states: {
          "sensor.r1_t": { state: "21.02" },
          "sensor.r2_t": { state: "21.06" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "21.1\u00a0°C" });
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: multiMeta,
        states: {
          "sensor.r1_t": { state: "21.6" },
          "sensor.r2_t": { state: "unavailable" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "21.6\u00a0°C" });

    // Multi-room RH, abs humidity (g/m³), CO2, HRV, and explicit g/m³ attribute unit.
    expect(
      computeTabLiveSummary({
        metric: "humidity",
        meta: multiMeta,
        states: undefined,
        humidityMode: "rh",
        text: de,
      }),
    ).toEqual({ text: "47–55\u00a0%" });
    expect(
      computeTabLiveSummary({
        metric: "humidity",
        meta: multiMeta,
        states: undefined,
        humidityMode: "abs",
        text: de,
      }),
    ).toEqual({ text: "8,6–10,4\u00a0g/m³" });
    expect(
      computeTabLiveSummary({
        metric: "humidity",
        meta: multiMeta,
        states: {
          "sensor.r1_rh": { state: "8.6", attributes: { unit_of_measurement: "g/m³" } },
          "sensor.r2_rh": { state: "10.4", attributes: { unit_of_measurement: "g/m³" } },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "8.6–10.4\u00a0g/m³" });
    expect(
      computeTabLiveSummary({
        metric: "co2",
        meta: multiMeta,
        states: undefined,
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "840–1120\u00a0ppm" });
    expect(
      computeTabLiveSummary({
        metric: "hrv",
        meta: multiMeta,
        states: undefined,
        humidityMode: "rh",
        text: de,
      }),
    ).toEqual({ text: "87\u00a0%" });

    // Non-finite converted value (1e308 °C -> °F overflow Infinity) is ignored cleanly.
    const overflowMeta = sampleMeta({
      entities: { extract_air_temperature: "sensor.living_extract_temp" },
      live: { extract_air_temperature: 1e308 },
    });
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: overflowMeta,
        states: undefined,
        fallbackTempUnit: "°F",
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "—" });

    // Single-room airflow: balanced, unbalanced (with srText), L/s decimals, supply-only, extract-only, and none.
    const baseMeta = sampleMeta();
    expect(
      computeTabLiveSummary({
        metric: "airflow",
        meta: baseMeta,
        states: {
          "sensor.living_supply_flow": { state: "40" },
          "sensor.living_extract_flow": { state: "40" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "40\u00a0m³/h" });
    expect(
      computeTabLiveSummary({
        metric: "airflow",
        meta: baseMeta,
        states: {
          "sensor.living_supply_flow": {
            state: "11.1",
            attributes: { unit_of_measurement: "L/s" },
          },
          "sensor.living_extract_flow": {
            state: "9.7",
            attributes: { unit_of_measurement: "L/s" },
          },
        },
        humidityMode: "rh",
        text: de,
      }),
    ).toEqual({
      text: "11,1\u00a0↑ / 9,7\u00a0↓\u00a0L/s",
      srText: "Zuluft 11,1\u00a0L/s, Abluft 9,7\u00a0L/s",
    });
    expect(
      computeTabLiveSummary({
        metric: "airflow",
        meta: baseMeta,
        states: {
          "sensor.living_supply_flow": { state: "40" },
          "sensor.living_extract_flow": { state: "unavailable" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "40\u00a0m³/h" });
    expect(
      computeTabLiveSummary({
        metric: "airflow",
        meta: baseMeta,
        states: {
          "sensor.living_supply_flow": { state: "unavailable" },
          "sensor.living_extract_flow": { state: "35" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "35\u00a0m³/h" });
    expect(
      computeTabLiveSummary({
        metric: "airflow",
        meta: baseMeta,
        states: {
          "sensor.living_supply_flow": { state: "unavailable" },
          "sensor.living_extract_flow": { state: "unavailable" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "—" });

    // Single-room temp fallback chain reaches outdoor_air_temperature, plus Kelvin unit.
    const outdoorOnlyMeta = sampleMeta({
      entities: { outdoor_air_temperature: "sensor.living_outdoor_temp" },
      live: { outdoor_air_temperature: 5.0 },
    });
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: outdoorOnlyMeta,
        states: undefined,
        fallbackTempUnit: "K",
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "278.1\u00a0K" });

    // Humidity capability normalization: abs requested on RH-only falls back to RH; rh requested on abs-only uses abs.
    expect(
      computeTabLiveSummary({
        metric: "humidity",
        meta: baseMeta,
        states: undefined,
        humidityMode: "abs",
        text: en,
      }),
    ).toEqual({ text: "55%" });
    const absOnlyMeta = sampleMeta({
      entities: { absolute_humidity_supply_air: "sensor.living_abs_sup" },
      live: { absolute_humidity_supply_air: 7.4 },
    });
    expect(
      computeTabLiveSummary({
        metric: "humidity",
        meta: absOnlyMeta,
        states: undefined,
        humidityMode: "rh",
        text: de,
      }),
    ).toEqual({ text: "7,4\u00a0g/m³" });

    // VOC fallback to extract & thermal fallback to heat_loss_power in kW.
    const vocThermalMeta = sampleMeta({
      entities: {
        voc_extract_air: "sensor.living_voc_ext",
        heat_loss_power: "sensor.living_loss",
      },
      live: {
        voc_extract_air: 420,
        heat_loss_power: 150,
      },
    });
    expect(
      computeTabLiveSummary({
        metric: "voc",
        meta: vocThermalMeta,
        states: undefined,
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "420\u00a0ppm" });
    expect(
      computeTabLiveSummary({
        metric: "thermal",
        meta: vocThermalMeta,
        states: {
          "sensor.living_loss": { state: "0.15", attributes: { unit_of_measurement: "kW" } },
        },
        humidityMode: "rh",
        text: de,
      }),
    ).toEqual({ text: "0,15\u00a0kW" });
  });

  it("renderUnitSwitcher syncs wide pills, offline indicators, blank names, stale targets, and dynamic dirty <select> options", () => {
    const en = createChartTextHelper("en");
    const onSelect = vi.fn();
    const meta = sampleMeta({
      available_units: [
        { key: "slave_2", name: "Living room", available: true },
        { key: "slave_3", name: "Bath", available: false },
        { key: "slave_4", name: "   ", available: true },
      ],
    });

    // Wide pills mode: click handlers, offline dot + sr-only + title, and blank-name fallback to key.
    const wideHost = mountTemplate(
      renderUnitSwitcher({
        meta,
        selectedTarget: "   ",
        isWideHeader: true,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    const pills = Array.from(wideHost.querySelectorAll<HTMLButtonElement>(".mc-unit-pills button"));
    expect(pills).toHaveLength(4);
    expect(pills[0].getAttribute("title")).toBe("Whole house");
    expect(pills[1].getAttribute("aria-pressed")).toBe("true");
    expect(pills[2].querySelector(".mc-unit-offline-dot")).not.toBeNull();
    expect(pills[2].querySelector(".mv-sr-only")?.textContent).toContain("offline");
    expect(pills[2].getAttribute("title")).toBe("Bath (offline)");
    expect(pills[3].querySelector(".mc-unit-pill-text")?.textContent).toBe("slave_4");
    expect(pills[3].getAttribute("title")).toBe("slave_4");

    pills[0].click();
    pills[2].click();
    expect(onSelect.mock.calls).toEqual([[HOUSE_SELECTOR_VALUE], ["slave_3"]]);

    // Narrow <select>: stale non-empty selectedTarget not in available_units renders disabled "—" placeholder.
    onSelect.mockClear();
    const selHost = document.createElement("div");
    render(
      renderUnitSwitcher({
        meta,
        selectedTarget: "deleted_unit",
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
      selHost,
    );
    const select = selHost.querySelector<HTMLSelectElement>("select.mc-unit-select")!;
    expect(select.value).toBe("");
    expect(select.options[0].disabled).toBe(true);
    expect(select.options[0].textContent?.trim()).toBe("—");
    expect(select.options[3].textContent?.trim()).toBe("Bath (offline)");

    // Simulate user interacting with <select> (dirty value flag), then dynamically adding & selecting a new option.
    select.value = "slave_2";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onSelect).toHaveBeenCalledWith("slave_2");

    const addedMeta = sampleMeta({
      unit_key: "slave_5",
      available_units: [
        ...meta.available_units,
        { key: "slave_5", name: "Office", available: true },
      ],
    });
    render(
      renderUnitSwitcher({
        meta: addedMeta,
        selectedTarget: "slave_5",
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
      selHost,
    );
    expect(select.value).toBe("slave_5");

    // Removing earlier option shifts DOM indices in-place; .selected keeps "slave_5" selected instead of snapping to index 0.
    const trimmedMeta = sampleMeta({
      unit_key: "slave_5",
      available_units: [
        { key: "slave_3", name: "Bath", available: false },
        { key: "slave_5", name: "Office", available: true },
      ],
    });
    render(
      renderUnitSwitcher({
        meta: trimmedMeta,
        selectedTarget: "slave_5",
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
      selHost,
    );
    expect(select.value).toBe("slave_5");

    // Non-value / empty change events are ignored cleanly, and null currentTarget falls back to target.
    onSelect.mockClear();
    const emptyEv = new Event("change");
    Object.defineProperty(emptyEv, "currentTarget", { value: { value: "" }, configurable: true });
    select.dispatchEvent(emptyEv);
    const malformedEv = new Event("change");
    Object.defineProperty(malformedEv, "currentTarget", { value: {}, configurable: true });
    select.dispatchEvent(malformedEv);
    expect(onSelect).not.toHaveBeenCalled();

    const targetFallbackEv = new Event("change");
    Object.defineProperty(targetFallbackEv, "currentTarget", { value: null, configurable: true });
    select.dispatchEvent(targetFallbackEv);
    expect(onSelect).toHaveBeenCalledWith("slave_5");

    // Unit-switcher pill with empty key & name omits empty title attribute.
    const blankUnitHost = mountTemplate(
      renderUnitSwitcher({
        meta: sampleMeta({
          unit_key: null,
          available_units: [{ key: "", name: "   ", available: true }],
        }),
        selectedTarget: null,
        isWideHeader: true,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    const blankBtn = blankUnitHost.querySelectorAll<HTMLButtonElement>(".mc-unit-pills button")[1];
    expect(blankBtn.hasAttribute("title")).toBe(false);
  });

  it("renderChartHeader uses semantic h2, valid block trailing container, omits empty trailing, and guards blank names", () => {
    const en = createChartTextHelper("en");
    const onSelect = vi.fn();

    // show_header: false returns nothing.
    expect(
      mountTemplate(
        renderChartHeader({
          meta: sampleMeta(),
          config: { show_header: false },
          selectedTarget: null,
          isWideHeader: false,
          text: en,
          onSelectTarget: onSelect,
        }),
      ).innerHTML,
    ).toBe("<!---->");

    // Wide selector wraps unit pills inside a block <div class="mc-header-right"> and renders <h2 class="mv-card-title">.
    const selHeader = mountTemplate(
      renderChartHeader({
        meta: sampleMeta(),
        config: { show_unit_selector: true },
        selectedTarget: null,
        isWideHeader: true,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    expect(selHeader.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Ventilation & climate history",
    );
    expect(selHeader.querySelector("div.mc-header-right .mc-unit-pills")).not.toBeNull();
    expect(selHeader.querySelector("span.mc-header-right")).toBeNull();

    // Blank room name falls back to chart title; whitespace profile_label omits trailing container entirely.
    const blankHeader = mountTemplate(
      renderChartHeader({
        meta: sampleMeta({ name: "   ", profile_label: "   " }),
        config: {},
        selectedTarget: null,
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    expect(blankHeader.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Ventilation & climate history",
    );
    expect(blankHeader.querySelector(".mc-header-right")).toBeNull();

    // House scope picks house_compare vs house title depending on compare_units.
    const housePlain = mountTemplate(
      renderChartHeader({
        meta: sampleMeta({ scope: "house", profile_label: "", compare_units: [] }),
        config: {},
        selectedTarget: null,
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    expect(housePlain.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Whole-house airflow history",
    );
    const houseCompare = mountTemplate(
      renderChartHeader({
        meta: sampleMeta({
          scope: "house",
          profile_label: "",
          compare_units: [
            {
              key: "slave_2",
              name: "Living",
              available: true,
              entities: { extract_air_temperature: "sensor.t" },
              live: { extract_air_temperature: 21 },
            },
          ],
        }),
        config: {},
        selectedTarget: null,
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    expect(houseCompare.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Room climate comparison",
    );
  });

  it("renderAirflowBalanceChip classifies balanced vs unbalanced accurately across units, rounding boundaries, and live outages", () => {
    const en = createChartTextHelper("en");
    const de = createChartTextHelper("de");
    const meta = sampleMeta();

    // -0.5 m³/h rounds to 0 m³/h -> must render "Balanced", never "Balance 0 m³/h".
    const halfNegHost = mountTemplate(
      renderAirflowBalanceChip({
        meta,
        states: {
          "sensor.living_supply_flow": { state: "40.0" },
          "sensor.living_extract_flow": { state: "40.5" },
        },
        displayUnit: "m³/h",
        text: en,
      }),
    );
    expect(halfNegHost.querySelector(".mv-chip.is-ok")?.textContent?.trim()).toBe("Balanced");

    // +0.4 m³/min is a 24 m³/h imbalance -> must NOT be falsely classified as Balanced.
    const m3MinHost = mountTemplate(
      renderAirflowBalanceChip({
        meta,
        states: {
          "sensor.living_supply_flow": {
            state: "1.0",
            attributes: { unit_of_measurement: "m³/min" },
          },
          "sensor.living_extract_flow": {
            state: "0.6",
            attributes: { unit_of_measurement: "m³/min" },
          },
        },
        displayUnit: "m³/min",
        text: en,
      }),
    );
    expect(m3MinHost.querySelector(".mv-chip.is-info")?.textContent?.trim()).toBe(
      "Balance +0.4\u00a0m³/min",
    );

    // L/s small negative delta shows signed German delta; sub-0.05 L/s shows Balanced.
    const lpsNegHost = mountTemplate(
      renderAirflowBalanceChip({
        meta,
        states: {
          "sensor.living_supply_flow": { state: "10.8" },
          "sensor.living_extract_flow": { state: "11.1" },
        },
        displayUnit: "L/s",
        text: de,
      }),
    );
    expect(lpsNegHost.querySelector(".mv-chip.is-info")?.textContent?.trim()).toBe(
      "Bilanz −0,3\u00a0L/s",
    );

    // Live "unavailable" on supply/extract suppresses chip even if meta.live.airflow_balance exists.
    const offlineHost = mountTemplate(
      renderAirflowBalanceChip({
        meta,
        states: {
          "sensor.living_supply_flow": { state: "unavailable" },
          "sensor.living_extract_flow": { state: "35" },
        },
        displayUnit: "m³/h",
        text: en,
      }),
    );
    expect(offlineHost.querySelector(".mv-chip")).toBeNull();

    // Fallback to airflow_balance when supply/extract are absent; non-finite difference returns nothing.
    const balanceOnlyMeta = sampleMeta({
      entities: { airflow_balance: "sensor.living_balance" },
      live: { airflow_balance: -8 },
    });
    const fallbackHost = mountTemplate(
      renderAirflowBalanceChip({
        meta: balanceOnlyMeta,
        states: undefined,
        displayUnit: "m³/h",
        text: en,
      }),
    );
    expect(fallbackHost.querySelector(".mv-chip.is-info")?.textContent?.trim()).toBe(
      "Balance −8\u00a0m³/h",
    );

    const overflowHost = mountTemplate(
      renderAirflowBalanceChip({
        meta,
        states: {
          "sensor.living_supply_flow": { state: "1e308" },
          "sensor.living_extract_flow": { state: "-1e308" },
        },
        displayUnit: "m³/h",
        text: en,
      }),
    );
    expect(overflowHost.querySelector(".mv-chip")).toBeNull();
  });

  it("renderSummaryText guards non-finite bounds/deltas/peaks, formats cooling/outdoor/30d summaries, and hides decorative separators", () => {
    const en = createChartTextHelper("en");
    const meta = sampleMeta();

    // Non-finite bounds fall back cleanly to metric tab label.
    const nanBoundsHost = mountTemplate(
      renderSummaryText({
        meta,
        states: undefined,
        metric: "co2",
        seriesRange: "24h",
        geom: makePlotGeometry({ bounds: { min: Number.NaN, max: 900 } }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "ppm",
        text: en,
      }),
    );
    expect(nanBoundsHost.textContent?.trim()).toBe("CO₂");

    // Temperature cooling + outdoor span fallback + 30d Daily avg with aria-hidden middot separators.
    const outdoorDesc: ChartSeriesDescriptor = {
      key: "outdoor_air_temperature",
      labelKey: "outdoor_air",
      color: "#26a69a",
    };
    const coolingHost = mountTemplate(
      renderSummaryText({
        meta,
        states: undefined,
        metric: "temp",
        seriesRange: "30d",
        geom: makePlotGeometry({
          visibleSeries: [outdoorDesc],
          effectiveMap: {
            outdoor_air_temperature: [
              { t: 1_000, v: 26.0 },
              { t: 2_000, v: 31.2 },
            ],
          },
          tempDelta: { gainPath: "", coolingPath: "M0,0", avgDelta: -4.5, mode: "cooling" },
          bounds: { min: 26.0, max: 31.2 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "°C",
        text: en,
      }),
    );
    expect(coolingHost.textContent).toContain("Avg cooling −4.5\u00a0°C");
    expect(coolingHost.textContent).toContain("Outdoor 26.0\u00a0°C – 31.2\u00a0°C");
    expect(coolingHost.textContent).toContain("Daily avg");
    expect(coolingHost.querySelectorAll('.mc-span-text[aria-hidden="true"]')).toHaveLength(2);

    // Temperature with non-finite avgDelta and missing room/outdoor series data falls through to default window span.
    const fallbackTempHost = mountTemplate(
      renderSummaryText({
        meta,
        states: undefined,
        metric: "temp",
        seriesRange: "7d",
        geom: makePlotGeometry({
          visibleSeries: [
            { key: "extract_air_temperature", color: "#f57c00" },
            { key: "outdoor_air_temperature", color: "#26a69a" },
          ],
          effectiveMap: {},
          tempDelta: { gainPath: "", coolingPath: "", avgDelta: Number.NaN, mode: "none" },
          bounds: { min: 10, max: 14 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "°C",
        text: en,
      }),
    );
    expect(fallbackTempHost.textContent).toContain("7d range: 10.0\u00a0°C – 14.0\u00a0°C");
    expect(fallbackTempHost.textContent).toContain("Hourly avg");

    // Humidity peak: flat rounded values (55.0..55.2%) suppress redundant Peak; genuine peak shows aria-hidden separator.
    const humDesc: ChartSeriesDescriptor = { key: "humidity_extract_air", color: "#0288d1" };
    const flatPeakHost = mountTemplate(
      renderSummaryText({
        meta,
        states: undefined,
        metric: "humidity",
        seriesRange: "24h",
        geom: makePlotGeometry({
          visibleSeries: [humDesc],
          effectiveMap: {
            humidity_extract_air: [
              { t: Date.parse("2026-12-22T12:00:00Z"), v: 55.0 },
              { t: Date.parse("2026-12-22T14:00:00Z"), v: 55.2 },
            ],
          },
          bounds: { min: 55.0, max: 55.2 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "%",
        text: en,
      }),
    );
    expect(flatPeakHost.textContent).not.toContain("Peak");

    const realPeakHost = mountTemplate(
      renderSummaryText({
        meta,
        states: undefined,
        metric: "co2",
        seriesRange: "24h",
        geom: makePlotGeometry({
          visibleSeries: [{ key: "co2_extract_air", color: "#8b5cf6" }],
          effectiveMap: {
            co2_extract_air: [
              { t: Date.parse("2026-12-22T12:00:00Z"), v: 650 },
              { t: Date.parse("2026-12-22T15:30:00Z"), v: 1050 },
            ],
          },
          bounds: { min: 650, max: 1050 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "ppm",
        text: en,
      }),
    );
    expect(realPeakHost.textContent).toContain("Peak 1050\u00a0ppm");
    expect(realPeakHost.querySelectorAll('.mc-span-text[aria-hidden="true"]')).toHaveLength(1);

    // Non-finite peak timestamp and empty effectiveMap entry are guarded cleanly without showing "(—)".
    const badPeakTsHost = mountTemplate(
      renderSummaryText({
        meta,
        states: undefined,
        metric: "co2",
        seriesRange: "24h",
        geom: makePlotGeometry({
          visibleSeries: [{ key: "co2_extract_air", color: "#8b5cf6" }],
          effectiveMap: {
            co2_extract_air: [{ t: Number.NaN, v: 1050 }],
          },
          bounds: { min: 650, max: 1050 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "ppm",
        text: en,
      }),
    );
    expect(badPeakTsHost.textContent).not.toContain("Peak");

    const missingPrimaryPtsHost = mountTemplate(
      renderSummaryText({
        meta,
        states: undefined,
        metric: "voc",
        seriesRange: "6h",
        geom: makePlotGeometry({
          visibleSeries: [{ key: "voc_supply_air", color: "#db2777" }],
          effectiveMap: {},
          bounds: { min: 200, max: 400 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "ppm",
        text: en,
      }),
    );
    expect(missingPrimaryPtsHost.textContent).not.toContain("Peak");
  });
});

describe("climate-chart-plot helpers", () => {
  function mountPlotTemplate(tpl: TemplateResult | typeof import("lit").nothing): HTMLDivElement {
    const host = document.createElement("div");
    render(tpl, host);
    return host;
  }

  function makeScrubDouble(
    overrides: Partial<{
      hoverIdx: number | null;
      hoverTimeMs: number | null;
      hoverPinnedByTouch: boolean;
      hoverAnnounceLive: boolean;
    }> = {},
  ): ChartScrubController & {
    clear: ReturnType<typeof vi.fn>;
    handlePointerDown: ReturnType<typeof vi.fn>;
    handlePointerMove: ReturnType<typeof vi.fn>;
    handlePointerUp: ReturnType<typeof vi.fn>;
    handlePointerLeave: ReturnType<typeof vi.fn>;
    handlePointerCancel: ReturnType<typeof vi.fn>;
    handleBlur: ReturnType<typeof vi.fn>;
    handlePlotKeydown: ReturnType<typeof vi.fn>;
  } {
    return {
      hoverIdx: overrides.hoverIdx ?? null,
      hoverTimeMs: overrides.hoverTimeMs ?? null,
      hoverPinnedByTouch: overrides.hoverPinnedByTouch ?? false,
      hoverAnnounceLive: overrides.hoverAnnounceLive ?? false,
      clear: vi.fn(),
      handlePointerDown: vi.fn(),
      handlePointerMove: vi.fn(),
      handlePointerUp: vi.fn(),
      handlePointerLeave: vi.fn(),
      handlePointerCancel: vi.fn(),
      handleBlur: vi.fn(),
      handlePlotKeydown: vi.fn(),
    } as unknown as ChartScrubController & {
      clear: ReturnType<typeof vi.fn>;
      handlePointerDown: ReturnType<typeof vi.fn>;
      handlePointerMove: ReturnType<typeof vi.fn>;
      handlePointerUp: ReturnType<typeof vi.fn>;
      handlePointerLeave: ReturnType<typeof vi.fn>;
      handlePointerCancel: ReturnType<typeof vi.fn>;
      handleBlur: ReturnType<typeof vi.fn>;
      handlePlotKeydown: ReturnType<typeof vi.fn>;
    };
  }

  function makeGeomInput(overrides: Partial<PlotGeometryInput> = {}): PlotGeometryInput {
    const meta = overrides.meta ?? sampleMeta();
    const renderMetric = overrides.renderMetric ?? "airflow";
    const renderHumidityMode = overrides.renderHumidityMode ?? "rh";
    const endMs = Date.parse("2026-12-22T20:00:00Z");
    const startMs = endMs - 24 * 3_600_000;
    return {
      prevCache: null,
      meta,
      states: undefined,
      renderMetric,
      renderHumidityMode,
      seriesMap: {
        supply_air_flow: [
          { t: startMs + 3_600_000, v: 35 },
          { t: endMs - 600_000, v: 45 },
        ],
        extract_air_flow: [
          { t: startMs + 3_600_000, v: 30 },
          { t: endMs - 600_000, v: 40 },
        ],
      },
      seriesMetric: renderMetric,
      seriesHumidityMode: renderHumidityMode,
      seriesRange: "24h",
      seriesTargetKey: `${meta.scope}|${meta.unit_key ?? ""}`,
      seriesWindowStartMs: startMs,
      seriesWindowEndMs: endMs,
      windowEndMs: endMs,
      serverNowMs: endMs,
      liveTick: 0,
      activeSeries: seriesForMetric(renderMetric, meta, renderHumidityMode),
      hiddenSeries: [],
      lang: "en",
      displayUnit: "m³/h",
      ...overrides,
    };
  }

  function makeRenderOptions(
    overrides: Partial<RenderChartPlotOptions> = {},
  ): RenderChartPlotOptions {
    const meta = overrides.meta ?? sampleMeta();
    const renderMetric = overrides.renderMetric ?? "airflow";
    const renderHumidityMode = overrides.renderHumidityMode ?? "rh";
    const activeSeries =
      overrides.activeSeries ?? seriesForMetric(renderMetric, meta, renderHumidityMode);
    const displayUnit = overrides.displayUnit ?? "m³/h";
    const seriesRange = overrides.seriesRange ?? "24h";
    const text = overrides.text ?? createChartTextHelper("en");
    const geom =
      overrides.geom ??
      computePlotGeometry(
        makeGeomInput({
          meta,
          states: overrides.states,
          renderMetric,
          renderHumidityMode,
          seriesRange,
          activeSeries,
          hiddenSeries: overrides.hiddenSeries ?? [],
          lang: text.lang,
          displayUnit,
        }),
      );
    return {
      svgUid: 1,
      meta,
      states: undefined,
      renderMetric,
      renderHumidityMode,
      seriesRange,
      activeSeries,
      hiddenSeries: [],
      geom,
      displayUnit,
      isNarrowPlot: false,
      isStale: false,
      isLoading: false,
      switchingTarget: false,
      hasMetaError: false,
      recorderUnavailable: false,
      seriesError: null,
      scrub: makeScrubDouble(),
      text,
      onRetrySeries: vi.fn(),
      onToggleSeries: vi.fn(),
      ...overrides,
    };
  }

  it("visibleSeriesFor and computePlotGeometry handle memoization, live append gaps, and non-finite bounds safely", () => {
    const meta = sampleMeta();
    const flowSeries = seriesForMetric("airflow", meta);
    expect(visibleSeriesFor(flowSeries, [])).toBe(flowSeries);
    expect(visibleSeriesFor(flowSeries.slice(0, 1), ["supply_air_flow"])).toHaveLength(1);
    expect(visibleSeriesFor(flowSeries, ["supply_air_flow", "extract_air_flow"])).toBe(flowSeries);
    expect(visibleSeriesFor(flowSeries, ["extract_air_flow"]).map((s) => s.key)).toEqual([
      "supply_air_flow",
    ]);

    // Memoization returns exact cached reference even if serverNowMs ticks without liveTick changing.
    const baseInput = makeGeomInput({ meta });
    const geom1 = computePlotGeometry(baseInput);
    const geom2 = computePlotGeometry({
      ...baseInput,
      prevCache: geom1,
      serverNowMs: baseInput.serverNowMs + 500,
    });
    expect(geom2).toBe(geom1);

    // Changing liveTick, activeSeries keys, or seriesMap invalidates cache.
    const geom3 = computePlotGeometry({ ...baseInput, prevCache: geom1, liveTick: 1 });
    expect(geom3).not.toBe(geom1);

    // Live append respects gapAfter, 7d/30d stats gap thresholds, and skips unavailable / non-finite / near-duplicate points.
    const endMs = Date.parse("2026-12-22T20:00:00Z");
    const stats7dGeom = computePlotGeometry(
      makeGeomInput({
        meta,
        renderMetric: "co2",
        seriesMetric: "co2",
        seriesRange: "7d",
        displayUnit: "ppm",
        activeSeries: seriesForMetric("co2", meta),
        seriesMap: {
          co2_extract_air: [
            { t: endMs - 4 * 3_600_000, v: 780, min: 700, max: 860 },
            { t: endMs - 3 * 3_600_000, v: 810, min: 750, max: 880 },
          ],
        },
        seriesWindowStartMs: endMs - 7 * 86_400_000,
        seriesWindowEndMs: endMs,
        serverNowMs: endMs,
      }),
    );
    const appended7d = stats7dGeom.effectiveMap.co2_extract_air;
    expect(appended7d).toHaveLength(3);
    expect(appended7d[2].gapBefore).toBe(true);
    expect(stats7dGeom.showMinMaxEnv).toBe(true);
    expect(stats7dGeom.minMaxPath).toContain("Z");

    const stats30dGeom = computePlotGeometry(
      makeGeomInput({
        meta,
        renderMetric: "co2",
        seriesMetric: "co2",
        seriesRange: "30d",
        displayUnit: "ppm",
        activeSeries: seriesForMetric("co2", meta),
        seriesMap: {
          co2_extract_air: [{ t: endMs - 2 * 86_400_000, v: 790, min: Number.NaN, max: 850 }],
        },
        seriesWindowStartMs: endMs - 30 * 86_400_000,
        seriesWindowEndMs: endMs,
        serverNowMs: endMs,
      }),
    );
    expect(stats30dGeom.effectiveMap.co2_extract_air[1]?.gapBefore).toBe(true);
    expect(stats30dGeom.showMinMaxEnv).toBe(false);

    // Live point with gapAfter appends with gapBefore; unavailable live value skips append and omits lastPoint.
    const gapAfterGeom = computePlotGeometry(
      makeGeomInput({
        meta,
        states: {
          "sensor.living_supply_flow": { state: "50" },
          "sensor.living_extract_flow": { state: "unavailable" },
        },
        seriesMap: {
          supply_air_flow: [{ t: endMs - 60_000, v: 40, gapAfter: true }],
          extract_air_flow: [{ t: endMs - 60_000, v: 35, gapAfter: true }],
        },
      }),
    );
    expect(gapAfterGeom.effectiveMap.supply_air_flow).toHaveLength(2);
    expect(gapAfterGeom.effectiveMap.supply_air_flow[1].gapBefore).toBe(true);
    expect(gapAfterGeom.effectiveMap.extract_air_flow).toHaveLength(1);
    expect(gapAfterGeom.seriesItems[0].lastPoint).not.toBeNull();
    expect(gapAfterGeom.seriesItems[1].lastPoint).toBeNull();

    // Non-finite live overflow (1e308 °C -> °F), non-finite clocks, inverted windows, and NaN timestamps never leak NaN.
    const overflowMeta = sampleMeta({
      entities: { extract_air_temperature: "sensor.living_extract_temp" },
      live: { extract_air_temperature: 1e308 },
    });
    const dirtyGeom = computePlotGeometry(
      makeGeomInput({
        meta: overflowMeta,
        renderMetric: "temp",
        seriesMetric: "temp",
        displayUnit: "°F",
        activeSeries: seriesForMetric("temp", overflowMeta),
        seriesMap: {
          extract_air_temperature: [
            { t: endMs - 10_000, v: 70 },
            { t: Number.NaN, v: Number.POSITIVE_INFINITY },
          ],
        },
        seriesWindowStartMs: endMs + 10_000,
        seriesWindowEndMs: Number.NaN,
        windowEndMs: Number.NaN,
        serverNowMs: Number.NaN,
      }),
    );
    expect(Number.isFinite(dirtyGeom.startMs)).toBe(true);
    expect(Number.isFinite(dirtyGeom.endMs)).toBe(true);
    expect(dirtyGeom.startMs).toBeLessThanOrEqual(dirtyGeom.endMs);
    expect(dirtyGeom.seriesItems[0].lastPoint).toBeNull();

    // All window bounds non-finite, null operation_mode, and empty seriesMap resolves to { startMs: 0, endMs: 0 } cleanly.
    const emptyNonFinite = computePlotGeometry(
      makeGeomInput({
        meta: sampleMeta({ operation_mode: null }),
        activeSeries: [],
        seriesMap: {},
        seriesWindowStartMs: Number.NaN,
        seriesWindowEndMs: Number.NaN,
        windowEndMs: Number.NaN,
        serverNowMs: Number.NaN,
      }),
    );
    expect(emptyNonFinite.startMs).toBe(0);
    expect(emptyNonFinite.endMs).toBe(0);
    expect(emptyNonFinite.hasPoints).toBe(false);
    expect(emptyNonFinite.bounds).toBeNull();

    // serverNowMs finite with NaN seriesWindowEndMs still appends live point; NaN serverNowMs falls back to finite seriesWindowEndMs.
    const nanEndWithFiniteServer = computePlotGeometry(
      makeGeomInput({
        meta,
        seriesWindowEndMs: Number.NaN,
        windowEndMs: endMs,
        serverNowMs: endMs,
      }),
    );
    expect(nanEndWithFiniteServer.effectiveMap.supply_air_flow).toHaveLength(3);

    const nanServerWithFiniteEnd = computePlotGeometry(
      makeGeomInput({
        meta,
        seriesWindowEndMs: endMs,
        serverNowMs: Number.NaN,
      }),
    );
    expect(nanServerWithFiniteEnd.effectiveMap.supply_air_flow).toHaveLength(3);

    // Threshold outside domain suppresses thresholdY; zero-span single-point window stays finite.
    const outOfRangeThresholdMeta = sampleMeta({
      co2_starting_point: 800,
      entities: { co2_extract_air: "sensor.living_co2" },
    });
    const zeroSpanGeom = computePlotGeometry(
      makeGeomInput({
        meta: outOfRangeThresholdMeta,
        renderMetric: "co2",
        seriesMetric: "co2",
        displayUnit: "ppm",
        activeSeries: seriesForMetric("co2", outOfRangeThresholdMeta),
        seriesMap: { co2_extract_air: [{ t: endMs, v: 820 }] },
        seriesWindowStartMs: endMs,
        seriesWindowEndMs: endMs,
        serverNowMs: endMs,
      }),
    );
    expect(zeroSpanGeom.seriesItems[0].lastPoint).toEqual({
      xPct: 0,
      yPct: expect.any(Number),
    });
  });

  it("renderChartPlot hardens SVG IDs, defs pruning, RTL bidi isolation, DIN 5008 threshold badges, and skeleton ARIA", () => {
    const en = createChartTextHelper("en");
    const de = createChartTextHelper("de");

    // Loading skeleton includes role="status" + aria-busy="true".
    const skelHost = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          isLoading: true,
          geom: computePlotGeometry(makeGeomInput({ seriesMap: {} })),
        }),
      ),
    );
    const skelStage = skelHost.querySelector(".mc-skel-stage");
    expect(skelStage?.getAttribute("role")).toBe("status");
    expect(skelStage?.getAttribute("aria-busy")).toBe("true");

    // Unsafe series key characters + blank key + negative/NaN svgUid produce sanitized unique SVG gradient IDs and valid url(#...).
    const customSeries: readonly ChartSeriesDescriptor[] = [
      { key: "room_Living (1)/A", labelText: "Living", color: "#0288d1", areaFill: true },
      { key: "   ", labelText: "Fallback", color: "#f57c00", areaFill: true },
    ];
    const endMs = Date.parse("2026-12-22T20:00:00Z");
    const startMs = endMs - 6 * 3_600_000;
    const unsafeGeom = computePlotGeometry(
      makeGeomInput({
        activeSeries: customSeries,
        seriesMap: {
          "room_Living (1)/A": [
            { t: startMs, v: 30 },
            { t: endMs, v: 45 },
          ],
          "   ": [
            { t: startMs, v: 20 },
            { t: endMs, v: 25 },
          ],
        },
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    const unsafeHostA = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          svgUid: Number.NaN,
          activeSeries: customSeries,
          geom: unsafeGeom,
        }),
      ),
    );
    const unsafeHostB = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          svgUid: -5,
          activeSeries: customSeries,
          geom: unsafeGeom,
        }),
      ),
    );
    const gradsA = Array.from(unsafeHostA.querySelectorAll("svg.mc-plot-svg linearGradient")).map(
      (g) => g.id,
    );
    const gradsB = Array.from(unsafeHostB.querySelectorAll("svg.mc-plot-svg linearGradient")).map(
      (g) => g.id,
    );
    expect(gradsA).toHaveLength(2);
    expect(gradsA[0]).toMatch(/^mc-grad-area-\d+-0-room_Living-1-A$/);
    expect(gradsA[1]).toMatch(/^mc-grad-area-\d+-1-series$/);
    expect(gradsA[0]).not.toBe(gradsB[0]);
    const areaFills = Array.from(
      unsafeHostA.querySelectorAll('svg.mc-plot-svg path[stroke="none"]'),
    )
      .map((p) => p.getAttribute("fill"))
      .filter(Boolean);
    expect(areaFills).toEqual([`url(#${gradsA[0]})`, `url(#${gradsA[1]})`]);

    // SVG carries direction="ltr" and omits <defs> when no gradients are used, plus omits empty stroke-dasharray.
    const noAreaSeries: readonly ChartSeriesDescriptor[] = [
      { key: "humidity_extract_air", labelKey: "series_humidity_room", color: "#0288d1" },
    ];
    const noDefsGeom = computePlotGeometry(
      makeGeomInput({
        renderMetric: "humidity",
        seriesMetric: "humidity",
        displayUnit: "%",
        activeSeries: noAreaSeries,
        seriesMap: {
          humidity_extract_air: [
            { t: startMs, v: 50 },
            { t: endMs, v: 55 },
          ],
        },
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    const noDefsHost = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          svgUid: 42,
          renderMetric: "humidity",
          displayUnit: "%",
          activeSeries: noAreaSeries,
          geom: noDefsGeom,
          text: de,
        }),
      ),
    );
    const plotSvg = noDefsHost.querySelector("svg.mc-plot-svg");
    expect(plotSvg?.getAttribute("direction")).toBe("ltr");
    expect(plotSvg?.querySelector("defs")).toBeNull();
    expect(plotSvg?.querySelector('path[fill="none"]')?.hasAttribute("stroke-dasharray")).toBe(
      false,
    );
    expect(noDefsHost.querySelector("svg.mc-swatch-line")?.getAttribute("direction")).toBe("ltr");
    expect(
      noDefsHost.querySelector("svg.mc-swatch-line line")?.hasAttribute("stroke-dasharray"),
    ).toBe(false);

    // DIN 5008 threshold badge formatting via formatChartValue (DE "60\u00a0%", EN "800\u00a0ppm") with <bdi dir="ltr">.
    expect(noDefsHost.querySelector(".mc-threshold-badge")?.textContent?.trim()).toBe("60\u00a0%");
    expect(noDefsHost.querySelector('.mc-threshold-badge bdi[dir="ltr"]')).not.toBeNull();
    expect(noDefsHost.querySelector('.mc-y-unit bdi[dir="ltr"]')?.textContent).toBe("%");
    expect(noDefsHost.querySelectorAll('.mc-y-tick bdi[dir="ltr"]').length).toBeGreaterThan(0);

    const co2Series = seriesForMetric("co2", sampleMeta());
    const co2Geom = computePlotGeometry(
      makeGeomInput({
        renderMetric: "co2",
        seriesMetric: "co2",
        displayUnit: "ppm",
        activeSeries: co2Series,
        seriesMap: {
          co2_extract_air: [
            { t: startMs, v: 700 },
            { t: endMs, v: 850 },
          ],
        },
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    const co2Host = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          renderMetric: "co2",
          displayUnit: "ppm",
          activeSeries: co2Series,
          geom: co2Geom,
          text: en,
        }),
      ),
    );
    expect(co2Host.querySelector(".mc-threshold-badge")?.textContent?.trim()).toBe("800\u00a0ppm");

    // Defensive render checks: single-tick Y-axis, non-finite ticks/midnights/lastPoint/threshold/bounds, empty linePath,
    // blank meta.name fallbacks (room & house compare), and X-axis start/end omit empty style attr.
    const manualGeom: PlotGeometry = {
      ...co2Geom,
      visibleSeries: [],
      yDomain: { min: 20, max: 20, ticks: [Number.NaN, 20] },
      threshold: Number.NaN,
      thresholdY: Number.NaN,
      minMaxPath: "M0,10 L100,10 L100,20 L0,20 Z",
      seriesItems: [
        {
          descriptor: co2Series[0],
          linePath: "",
          areaPath: "",
          lastPoint: { xPct: Number.NaN, yPct: 50 },
        },
      ],
      xTicks: [
        { frac: Number.NaN, label: "bad", align: "mid", isSecondary: false },
        { frac: 0, label: "00:00", align: "start", isSecondary: false },
        { frac: 0.5, label: "12:00", align: "mid", isSecondary: false },
        { frac: 1, label: "24:00", align: "end", isSecondary: false },
      ],
      midnightMarkers: [
        { frac: Number.NaN, label: "bad" },
        { frac: 0.5, label: "Tue 22" },
      ],
      bounds: { min: Number.NaN, max: 100 },
    };
    const blankRoomHost = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: sampleMeta({ name: "   ", scope: "room" }),
          renderMetric: "co2",
          displayUnit: "ppm",
          activeSeries: co2Series,
          geom: manualGeom,
          text: en,
        }),
      ),
    );
    expect(blankRoomHost.querySelectorAll(".mc-y-tick")).toHaveLength(1);
    expect(blankRoomHost.querySelector(".mc-y-tick")?.classList.contains("is-bottom")).toBe(false);
    expect(blankRoomHost.querySelector(".mc-y-tick")?.classList.contains("is-top")).toBe(false);
    expect(blankRoomHost.querySelector(".mc-live-dot")).toBeNull();
    expect(blankRoomHost.querySelector(".mc-threshold-badge")).toBeNull();
    expect(blankRoomHost.querySelectorAll(".mc-midnight-lbl")).toHaveLength(1);
    expect(blankRoomHost.querySelector('svg.mc-plot-svg path[fill="none"]')).toBeNull();
    expect(blankRoomHost.querySelector('svg.mc-plot-svg path[fill-opacity="0.18"]')).not.toBeNull();
    const xLbls = Array.from(blankRoomHost.querySelectorAll(".mc-x-lbl"));
    expect(xLbls[0].hasAttribute("style")).toBe(false);
    expect(xLbls[1].getAttribute("style")).toContain("left:50.00%");
    expect(xLbls[2].hasAttribute("style")).toBe(false);
    expect(blankRoomHost.querySelector(".mc-plot-wrap")?.getAttribute("aria-label")).toContain(
      "Ventilation & climate history",
    );
    expect(blankRoomHost.querySelector(".mc-plot-wrap")?.getAttribute("aria-label")).not.toContain(
      "ranging from",
    );

    const blankHouseCompareHost = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: sampleMeta({
            name: " ",
            scope: "house",
            compare_units: [
              {
                key: "slave_2",
                name: "Living",
                available: true,
                entities: { co2_extract_air: "sensor.living_co2" },
                live: { co2_extract_air: 700 },
              },
            ],
          }),
          renderMetric: "co2",
          displayUnit: "ppm",
          activeSeries: co2Series,
          geom: manualGeom,
          text: en,
        }),
      ),
    );
    expect(
      blankHouseCompareHost.querySelector(".mc-plot-wrap")?.getAttribute("aria-label"),
    ).toContain("Room climate comparison");

    const blankHousePlainHost = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: sampleMeta({ name: "", scope: "house", compare_units: [] }),
          renderMetric: "co2",
          displayUnit: "ppm",
          activeSeries: co2Series,
          geom: manualGeom,
          text: en,
        }),
      ),
    );
    expect(
      blankHousePlainHost.querySelector(".mc-plot-wrap")?.getAttribute("aria-label"),
    ).toContain("Whole-house airflow history");
  });

  it("renderChartPlot handles crosshair ARIA, dock dismiss focus return, cooling/spread/stats edge cases, and non-finite hover anchors", () => {
    const en = createChartTextHelper("en");
    const endMs = Date.parse("2026-12-22T20:00:00Z");
    const startMs = endMs - 6 * 3_600_000;

    // Narrow pinned scrub dock: renders dismiss button, aria-hidden dots & middots, restores focus on keyboard dismiss (detail === 0),
    // and avoids forcing focus on pointer click (detail === 1).
    const co2Meta = sampleMeta();
    const co2Series = seriesForMetric("co2", co2Meta);
    const stats7dGeom = computePlotGeometry(
      makeGeomInput({
        meta: co2Meta,
        renderMetric: "co2",
        seriesMetric: "co2",
        seriesRange: "7d",
        displayUnit: "ppm",
        activeSeries: co2Series,
        seriesMap: {
          co2_extract_air: [
            { t: startMs, v: 760, min: 700, max: 820 },
            { t: endMs - 3_600_000, v: 840, min: 790, max: 900 },
          ],
        },
        seriesWindowStartMs: endMs - 7 * 86_400_000,
        seriesWindowEndMs: endMs,
        serverNowMs: endMs,
      }),
    );
    const scrubPinned = makeScrubDouble({
      hoverIdx: 0,
      hoverPinnedByTouch: true,
      hoverAnnounceLive: true,
    });
    const dockHost = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: co2Meta,
          renderMetric: "co2",
          seriesRange: "7d",
          displayUnit: "ppm",
          activeSeries: co2Series,
          geom: stats7dGeom,
          isNarrowPlot: true,
          scrub: scrubPinned,
          text: en,
        }),
      ),
    );
    document.body.appendChild(dockHost);
    try {
      expect(dockHost.querySelector(".mc-scrub-dock.is-pinned")).not.toBeNull();
      expect(dockHost.querySelector(".mc-dot-marker")?.getAttribute("aria-hidden")).toBe("true");
      expect(dockHost.querySelector(".mc-tt-dot")?.getAttribute("aria-hidden")).toBe("true");
      expect(
        dockHost.querySelectorAll('.mc-scrub-avg-tag > span[aria-hidden="true"]'),
      ).toHaveLength(2);
      const srLive = dockHost.querySelector('.mv-sr-only[aria-live="polite"]')?.textContent ?? "";
      expect(srLive).toContain("(Hourly avg)");
      expect(srLive).toContain("Min–max:");

      const plotWrap = dockHost.querySelector<HTMLElement>(".mc-plot-wrap")!;
      const dismissBtn = dockHost.querySelector<HTMLButtonElement>(".mc-scrub-dismiss")!;
      const focusSpy = vi.spyOn(plotWrap, "focus");

      // Pointer click (detail = 1) dismisses without forcing focus onto plotWrap.
      dismissBtn.dispatchEvent(new MouseEvent("click", { detail: 1, bubbles: true }));
      expect(scrubPinned.clear).toHaveBeenCalledTimes(1);
      expect(focusSpy).not.toHaveBeenCalled();

      // Keyboard click (detail = 0) dismisses and restores focus to .mc-plot-wrap.
      dismissBtn.dispatchEvent(new MouseEvent("click", { detail: 0, bubbles: true }));
      expect(scrubPinned.clear).toHaveBeenCalledTimes(2);
      expect(focusSpy).toHaveBeenCalledTimes(1);

      // Synthetic click with non-Element currentTarget or missing .mc-plot-wrap does not throw.
      const syntheticClick = new MouseEvent("click", { detail: 0 });
      Object.defineProperty(syntheticClick, "currentTarget", { value: null, configurable: true });
      expect(() => dismissBtn.dispatchEvent(syntheticClick)).not.toThrow();

      plotWrap.remove();
      expect(() =>
        dismissBtn.dispatchEvent(new MouseEvent("click", { detail: 0, bubbles: true })),
      ).not.toThrow();
    } finally {
      dockHost.remove();
    }

    // 30d daily average tag + mismatched point timestamp suppresses Min–max cleanly.
    const stats30dGeom: PlotGeometry = {
      ...stats7dGeom,
      anchorPoints: [{ t: startMs + 1234, v: 760 }],
    };
    const dailyHost = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: co2Meta,
          renderMetric: "co2",
          seriesRange: "30d",
          displayUnit: "ppm",
          activeSeries: co2Series,
          geom: stats30dGeom,
          isNarrowPlot: false,
          scrub: makeScrubDouble({ hoverIdx: 0, hoverAnnounceLive: true }),
          text: en,
        }),
      ),
    );
    expect(dailyHost.querySelector(".mc-tt-avg")?.textContent).toBe("Daily avg");
    expect(dailyHost.querySelector(".mc-tt-meta")).toBeNull();
    expect(dailyHost.querySelector('.mv-sr-only[aria-live="polite"]')?.textContent).toContain(
      "(Daily avg)",
    );

    // Multi-room hover: sorts finite descending, null values last (including 2 nulls), omits Spread when < 2 finite values.
    const multiMeta = sampleMeta({
      scope: "house",
      unit_key: null,
      entities: {},
      live: {},
      compare_units: [
        {
          key: "u1",
          name: "Room A",
          available: true,
          entities: { extract_air_temperature: "sensor.a" },
          live: {},
        },
        {
          key: "u2",
          name: "Room B",
          available: true,
          entities: { extract_air_temperature: "sensor.b" },
          live: {},
        },
        {
          key: "u3",
          name: "Room C",
          available: true,
          entities: { extract_air_temperature: "sensor.c" },
          live: {},
        },
      ],
    });
    const multiSeries = seriesForMetric("temp", multiMeta);
    const partialMultiGeom = computePlotGeometry(
      makeGeomInput({
        meta: multiMeta,
        renderMetric: "temp",
        seriesMetric: "temp",
        displayUnit: "°C",
        activeSeries: multiSeries,
        seriesMap: {
          room_u1: [{ t: endMs, v: 21.0 }],
          room_u2: [
            { t: startMs, v: 20.0 },
            { t: endMs, v: 22.0 },
          ],
          room_u3: [{ t: endMs, v: 19.0 }],
        },
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    // At index 0 (startMs), only Room B has a value; Room A and Room C are null -> Spread omitted, nulls sorted after finite.
    const multiPartialHost = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: multiMeta,
          renderMetric: "temp",
          displayUnit: "°C",
          activeSeries: multiSeries,
          geom: {
            ...partialMultiGeom,
            effectiveMap: {
              room_u1: partialMultiGeom.effectiveMap.room_u1,
              room_u2: partialMultiGeom.effectiveMap.room_u2,
            },
          },
          scrub: makeScrubDouble({ hoverIdx: 0 }),
          text: en,
        }),
      ),
    );
    const multiNames = Array.from(multiPartialHost.querySelectorAll(".mc-tt-name")).map((n) =>
      n.textContent?.trim(),
    );
    expect(multiNames[0]).toBe("Room B");
    expect(multiPartialHost.querySelector(".mc-tt-meta")).toBeNull();
    expect(multiPartialHost.querySelectorAll(".mc-dot-marker")).toHaveLength(1);
    expect(multiPartialHost.querySelector(".mc-dot-marker")?.getAttribute("aria-hidden")).toBe(
      "true",
    );

    // At index 1 (endMs) with room_u2 present and room_u3 missing from effectiveMap, Room A (21) & Room B (22) sort ahead of Room C (null) with Spread.
    const multiMixedHost = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: multiMeta,
          renderMetric: "temp",
          displayUnit: "°C",
          activeSeries: multiSeries,
          geom: {
            ...partialMultiGeom,
            effectiveMap: {
              room_u1: partialMultiGeom.effectiveMap.room_u1,
              room_u2: partialMultiGeom.effectiveMap.room_u2,
            },
          },
          scrub: makeScrubDouble({ hoverIdx: 1 }),
          text: en,
        }),
      ),
    );
    expect(
      Array.from(multiMixedHost.querySelectorAll(".mc-tt-name")).map((n) => n.textContent?.trim()),
    ).toEqual(["Room B", "Room A", "Room C"]);
    expect(multiMixedHost.querySelector(".mc-tt-meta")?.textContent).toBe("Spread: 1.0\u00a0°C");

    // Pre-cooling hover tooltip (supply < outdoor by > 0.2) uses "Pre-cooling" label and typographic minus.
    const tempSeries = seriesForMetric("temp", co2Meta);
    const coolGeom = computePlotGeometry(
      makeGeomInput({
        meta: co2Meta,
        renderMetric: "temp",
        seriesMetric: "temp",
        displayUnit: "°C",
        activeSeries: tempSeries,
        seriesMap: {
          supply_air_temperature: [
            { t: startMs, v: 23.0 },
            { t: endMs, v: 23.5 },
          ],
          outdoor_air_temperature: [
            { t: startMs, v: 30.0 },
            { t: endMs, v: 31.0 },
          ],
        },
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    const coolHoverHost = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: co2Meta,
          renderMetric: "temp",
          displayUnit: "°C",
          activeSeries: tempSeries,
          geom: coolGeom,
          scrub: makeScrubDouble({ hoverIdx: 0 }),
          text: en,
        }),
      ),
    );
    expect(coolHoverHost.querySelector(".mc-tt-meta")?.textContent).toBe(
      "Cooling (ΔT): −7.0\u00a0°C",
    );

    // Non-finite anchor timestamp suppresses hover overlays safely and restores live dots.
    const badAnchorGeom: PlotGeometry = {
      ...coolGeom,
      anchorPoints: [{ t: Number.NaN, v: 23 }],
    };
    const badAnchorHost = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: co2Meta,
          renderMetric: "temp",
          displayUnit: "°C",
          activeSeries: tempSeries,
          geom: badAnchorGeom,
          scrub: makeScrubDouble({ hoverIdx: 0, hoverAnnounceLive: true }),
          text: en,
        }),
      ),
    );
    expect(badAnchorHost.querySelector(".mc-tooltip")).toBeNull();
    expect(badAnchorHost.querySelector(".mc-dot-marker")).toBeNull();
    expect(badAnchorHost.querySelectorAll(".mc-live-dot").length).toBeGreaterThan(0);
  });

  it("renderChartPlot syncs legend state, density classes, non-finite live values, and inactive humidity threshold tooltips", () => {
    const en = createChartTextHelper("en");
    const endMs = Date.parse("2026-12-22T20:00:00Z");
    const startMs = endMs - 6 * 3_600_000;

    // Dense 5-room multi-metric house chart triggers .is-dense-legend; all-hidden hiddenSeries syncs with visibleSeriesFor fallback.
    const fiveRoomMeta = sampleMeta({
      scope: "house",
      unit_key: null,
      entities: { supply_air_flow: "sensor.gw_sup" },
      live: { supply_air_flow: 120 },
      compare_units: Array.from({ length: 5 }, (_, idx) => ({
        key: `u${idx + 1}`,
        name: `Room ${idx + 1}`,
        available: true,
        entities: { extract_air_temperature: `sensor.r${idx + 1}_t` },
        live: { extract_air_temperature: idx === 0 ? 1e308 : 20 + idx },
      })),
    });
    const fiveSeries = seriesForMetric("temp", fiveRoomMeta);
    const fiveSeriesMap: Record<string, ChartPoint[]> = {};
    for (const s of fiveSeries) {
      fiveSeriesMap[s.key] = [
        { t: startMs, v: 68 },
        { t: endMs, v: 70 },
      ];
    }
    const denseGeom = computePlotGeometry(
      makeGeomInput({
        meta: fiveRoomMeta,
        renderMetric: "temp",
        seriesMetric: "temp",
        displayUnit: "°F",
        activeSeries: fiveSeries,
        hiddenSeries: fiveSeries.map((s) => s.key),
        seriesMap: fiveSeriesMap,
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    const onToggle = vi.fn();
    const denseHost = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: fiveRoomMeta,
          renderMetric: "temp",
          displayUnit: "°F",
          activeSeries: fiveSeries,
          hiddenSeries: fiveSeries.map((s) => s.key),
          geom: denseGeom,
          text: en,
          onToggleSeries: onToggle,
        }),
      ),
    );
    expect(denseHost.querySelector(".mc-legend.is-dense-legend")).not.toBeNull();
    const denseBtns = Array.from(
      denseHost.querySelectorAll<HTMLButtonElement>("button.mc-leg-btn"),
    );
    expect(denseBtns).toHaveLength(5);
    // Fallback showed all 5 series -> NONE of the buttons may show .is-hidden!
    expect(denseBtns.every((b) => !b.classList.contains("is-hidden"))).toBe(true);
    expect(denseBtns.every((b) => b.getAttribute("aria-pressed") === "true")).toBe(true);
    // Room 1's 1e308 °C -> °F overflow is omitted cleanly (no dangling "—").
    expect(denseBtns[0].querySelector(".mc-leg-val")).toBeNull();
    expect(denseBtns[0].getAttribute("aria-label")).toBe("Toggle Room 1 series");
    denseBtns[0].click();
    expect(onToggle).toHaveBeenCalledWith("room_u1");

    // 4-room abs-humidity-only comparison with 2 metrics triggers .is-multi-series.
    const fourAbsMeta = sampleMeta({
      scope: "house",
      unit_key: null,
      entities: { supply_air_flow: "sensor.gw_sup" },
      live: { supply_air_flow: 100 },
      compare_units: Array.from({ length: 4 }, (_, idx) => ({
        key: `u${idx + 1}`,
        name: `Room ${idx + 1}`,
        available: true,
        entities: { absolute_humidity_extract_air: `sensor.r${idx + 1}_abs` },
        live: { absolute_humidity_extract_air: 8 + idx * 0.5 },
      })),
    });
    const absSeries = seriesForMetric("humidity", fourAbsMeta, "abs");
    const absHost = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: fourAbsMeta,
          renderMetric: "humidity",
          renderHumidityMode: "abs",
          displayUnit: "g/m³",
          activeSeries: absSeries,
          geom: computePlotGeometry(
            makeGeomInput({
              meta: fourAbsMeta,
              renderMetric: "humidity",
              renderHumidityMode: "abs",
              seriesMetric: "humidity",
              seriesHumidityMode: "abs",
              displayUnit: "g/m³",
              activeSeries: absSeries,
              seriesMap: {
                room_u1: [
                  { t: startMs, v: 8 },
                  { t: endMs, v: 9 },
                ],
              },
              seriesWindowStartMs: startMs,
              seriesWindowEndMs: endMs,
            }),
          ),
          text: en,
        }),
      ),
    );
    expect(absHost.querySelector(".mc-legend.is-multi-series")).not.toBeNull();

    // Inactive humidity threshold legend tooltip + non-interactive single-series legend without live value + swatch aria-hidden.
    const manualHumMeta = sampleMeta({
      operation_mode: "manual",
      humidity_starting_point: 60,
      entities: {
        supply_air_flow: "sensor.living_supply_flow",
        humidity_extract_air: "sensor.living_rh_extract",
      },
      live: { supply_air_flow: 40, humidity_extract_air: null },
    });
    const humSeries = seriesForMetric("humidity", manualHumMeta);
    const humGeom = computePlotGeometry(
      makeGeomInput({
        meta: manualHumMeta,
        renderMetric: "humidity",
        seriesMetric: "humidity",
        displayUnit: "%",
        activeSeries: humSeries,
        seriesMap: {
          humidity_extract_air: [
            { t: startMs, v: 52 },
            { t: endMs, v: 58 },
          ],
        },
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    const humHost = mountPlotTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: manualHumMeta,
          renderMetric: "humidity",
          displayUnit: "%",
          activeSeries: humSeries,
          geom: humGeom,
          text: en,
        }),
      ),
    );
    expect(humHost.querySelector(".mc-legend")?.className.trim()).toBe("mc-legend");
    expect(humHost.querySelector(".mc-leg-item .mc-leg-val")).toBeNull();
    const humTip = humHost.querySelector(".mc-legend mv-tooltip");
    expect(humTip?.getAttribute("text")).toContain("currently not active");
    expect(humTip?.getAttribute("label")).toBe("Info about humidity starting point");
  });
});
