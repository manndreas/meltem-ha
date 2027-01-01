import { describe, expect, it } from "vitest";
import {
  activeStatusBandsAt,
  aggregateTimeSeries,
  availableMetricsForMeta,
  buildAreaPath,
  buildLinePath,
  buildMinMaxBandPath,
  buildTempDeltaPolygons,
  type ChartPoint,
  climateChartPrefsStorageKey,
  combineUnitAirflowSeries,
  computeMidnightMarkers,
  computeMultiSeriesBounds,
  computeMultiSeriesYDomain,
  computeSeriesMean,
  computeXAxisTicks,
  convertNativeToDisplayUnit,
  defaultHiddenSeries,
  deriveCrossVentIntervals,
  dinReferenceLinesForMeta,
  downsampleSeries,
  excludedHouseTempUnits,
  findNearestPointIndex,
  findSeriesPeak,
  formatAxisTime,
  formatChartValue,
  formatSignedChartDelta,
  formatTooltipTime,
  HOUSE_EXHAUST_AVG_KEY,
  HOUSE_OUTDOOR_TEMP_KEY,
  HOUSE_SUPPLY_AVG_KEY,
  HOUSE_TEMP_AVG_KEY,
  hasHouseClimateCompareSensors,
  historyFetchSourcesForMetric,
  houseAirflowRoomUnits,
  houseExhaustTempUnits,
  houseTempRoomUnits,
  interpolateSeriesAtTimestamp,
  isExhaustOnlyTempMeta,
  isHouseAirflowRoomsView,
  isHouseExhaustOnlyTempView,
  isHouseTemperatureView,
  isMultiRoomComparison,
  isRecorderUnavailableError,
  isStatisticsRange,
  isThresholdControlActive,
  liveHouseRoomTempSpread,
  loadClimateChartPrefs,
  mergeAnchorTimeline,
  mergeStatusIntervals,
  metricYAxisUnit,
  PLOT_H,
  PLOT_PAD_Y,
  parseBinaryOnIntervals,
  parseFiniteState,
  parseHistorySeries,
  parseStatisticsSeries,
  RANGE_HOURS,
  resolveLiveEntityValue,
  resolveMetricDisplayUnit,
  resolveSeriesLiveValue,
  resolveYTickDecimals,
  STATS_GAP_MS_DAY,
  saveClimateChartPrefs,
  seriesEntityId,
  seriesForMetric,
  seriesStepMode,
  splitSeriesSegments,
  statisticsUnitsForMetric,
  supportsAbsoluteHumidity,
  supportsHouseAirflowViewSwitch,
  supportsHouseTempViewSwitch,
  supportsRelativeHumidity,
  thresholdForMetric,
  toEpochMs,
  xForTime,
  yForValue,
} from "../src/cards/climate_chart/climate-chart-logic.ts";
import { makeHouseCompareMeta } from "./helpers/climate_chart.ts";
import {
  makeClimateCompareUnit,
  makeHouseClimateHistoryMeta,
  makeClimateHistoryMeta as sampleMeta,
  TEST_NOW_ISO,
  TEST_NOW_MS,
} from "./helpers/fixtures.ts";

describe("climate chart pure logic", () => {
  it("parses timestamps, numeric states, history, statistics, and downsamples preserving spikes", () => {
    expect(toEpochMs(1_700_000_000)).toBe(1_700_000_000_000);
    expect(toEpochMs(1_700_000_000_000)).toBe(1_700_000_000_000);
    expect(toEpochMs("1700000000")).toBe(1_700_000_000_000);
    expect(toEpochMs(TEST_NOW_ISO)).toBe(TEST_NOW_MS);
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
    const localMidday = new Date(2026, 11, 22, 15, 30).getTime();
    expect(formatAxisTime(localMidday, "30d", "en")).toContain("22");
    expect(formatTooltipTime(localMidday, "30d", "en")).toContain("22");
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
    expect(formatAxisTime(localMidday, "24h", "en")).toMatch(/\d{2}:\d{2}/);
    expect(formatAxisTime(localMidday, "7d", "de")).toContain("22");
    const tip7d = formatTooltipTime(localMidday, "7d", "en");
    expect(tip7d).toContain("22");
    expect(tip7d).toMatch(/\d{2}:\d{2}/);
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

    const houseCompareMeta = makeHouseCompareMeta();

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
    const tempSeries = seriesForMetric("temp", houseCompareMeta, "rh", "rooms");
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
    const thirteenUnits = Array.from({ length: 13 }, (_, idx) =>
      makeClimateCompareUnit({
        key: `slave_${idx + 2}`,
        name: `Room ${idx + 1}`,
        entities: { extract_air_temperature: `sensor.r${idx + 1}_temp` },
        live: { extract_air_temperature: 20 + idx * 0.2 },
      }),
    );
    const manySeries = seriesForMetric(
      "temp",
      makeHouseClimateHistoryMeta({ compare_units: thirteenUnits }),
      "rh",
      "rooms",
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

  it("handles whole-house temperature summary/rooms modes, batched sources, live averages, excluded units, and gap-aware time-series aggregation", () => {
    const fullHouseTempMeta = makeHouseClimateHistoryMeta({
      available_units: [
        { key: "slave_2", name: "Living Room", available: true },
        { key: "slave_3", name: "Bedroom", available: true },
        { key: "slave_4", name: "Hallway", available: true },
      ],
      compare_units: [
        makeClimateCompareUnit({
          key: "slave_2",
          name: "Living Room",
          entities: {
            extract_air_temperature: "sensor.living_ext_t",
            supply_air_temperature: "sensor.living_sup_t",
            outdoor_air_temperature: "sensor.living_out_t",
          },
          live: {
            extract_air_temperature: 22.0,
            supply_air_temperature: 19.6,
            outdoor_air_temperature: 7.4,
          },
        }),
        makeClimateCompareUnit({
          key: "slave_3",
          name: "Bedroom",
          entities: {
            extract_air_temperature: "sensor.bed_ext_t",
            supply_air_temperature: "sensor.bed_sup_t",
            outdoor_air_temperature: "sensor.bed_out_t",
          },
          live: {
            extract_air_temperature: 19.0,
            supply_air_temperature: 17.6,
            outdoor_air_temperature: 7.2,
          },
        }),
      ],
    });

    expect(isHouseTemperatureView("temp", fullHouseTempMeta)).toBe(true);
    expect(isHouseTemperatureView("humidity", fullHouseTempMeta)).toBe(false);
    expect(supportsHouseTempViewSwitch(fullHouseTempMeta)).toBe(true);
    expect(supportsHouseTempViewSwitch(null)).toBe(false);
    expect(houseTempRoomUnits(null)).toEqual([]);
    expect(excludedHouseTempUnits(fullHouseTempMeta).map((u) => u.key)).toEqual(["slave_4"]);
    expect(excludedHouseTempUnits(null)).toEqual([]);

    // Summary mode returns Room avg, Supply avg, and Outdoor reference.
    const summarySeries = seriesForMetric("temp", fullHouseTempMeta, "rh", "summary");
    expect(summarySeries.map((s) => s.key)).toEqual([
      HOUSE_TEMP_AVG_KEY,
      HOUSE_SUPPLY_AVG_KEY,
      HOUSE_OUTDOOR_TEMP_KEY,
    ]);
    expect(defaultHiddenSeries("temp", fullHouseTempMeta, "summary")).toEqual([]);
    expect(defaultHiddenSeries("temp", fullHouseTempMeta, "rooms")).toEqual([
      HOUSE_OUTDOOR_TEMP_KEY,
    ]);

    // Rooms mode returns individual rooms plus Outdoor reference.
    const roomsSeries = seriesForMetric("temp", fullHouseTempMeta, "rh", "rooms");
    expect(roomsSeries.map((s) => s.key)).toEqual([
      "room_slave_2",
      "room_slave_3",
      HOUSE_OUTDOOR_TEMP_KEY,
    ]);

    // Batched history fetch sources include extract, supply, and outdoor for every unit.
    const sources = historyFetchSourcesForMetric("temp", fullHouseTempMeta);
    expect(sources.map((s) => s.key)).toEqual([
      "room_slave_2",
      "supply_slave_2",
      "outdoor_slave_2",
      "room_slave_3",
      "supply_slave_3",
      "outdoor_slave_3",
    ]);
    expect(historyFetchSourcesForMetric("temp", null)).toEqual([]);

    // Live averages & spread across rooms (with partial unavailable fallback + all-unavailable).
    expect(
      resolveSeriesLiveValue(summarySeries[0], undefined, fullHouseTempMeta, "temp", "°C"),
    ).toEqual({ value: 20.5, unavailable: false });
    expect(
      resolveSeriesLiveValue(summarySeries[1], undefined, fullHouseTempMeta, "temp", "°C"),
    ).toEqual({ value: 18.6, unavailable: false });
    expect(
      resolveSeriesLiveValue(summarySeries[2], undefined, fullHouseTempMeta, "temp", "°C").value,
    ).toBeCloseTo(7.3, 4);
    expect(
      resolveSeriesLiveValue(
        summarySeries[0],
        {
          "sensor.living_ext_t": { state: "unavailable" },
          "sensor.bed_ext_t": { state: "66.2" },
        },
        fullHouseTempMeta,
        "temp",
        "°F",
      ),
    ).toEqual({ value: 66.2, unavailable: false });
    expect(
      resolveSeriesLiveValue(
        summarySeries[0],
        {
          "sensor.living_ext_t": { state: "unavailable" },
          "sensor.bed_ext_t": { state: "unknown" },
        },
        fullHouseTempMeta,
        "temp",
        "°C",
      ),
    ).toEqual({ value: null, unavailable: true });
    expect(liveHouseRoomTempSpread(fullHouseTempMeta, undefined, "°C")).toEqual({
      min: 19,
      max: 22,
      avg: 20.5,
      count: 2,
    });
    expect(
      liveHouseRoomTempSpread(
        fullHouseTempMeta,
        {
          "sensor.living_ext_t": { state: "unavailable" },
          "sensor.bed_ext_t": { state: "unavailable" },
        },
        "°C",
      ),
    ).toBeNull();

    // Single climate room + plain room in house scope: no mode switch, renders Room + Supply + Outdoor.
    const singleClimateHouse = makeHouseClimateHistoryMeta({
      available_units: [
        { key: "slave_2", name: "Living Room", available: true },
        { key: "slave_3", name: "Hallway", available: true },
      ],
      compare_units: [fullHouseTempMeta.compare_units[0]],
    });
    expect(supportsHouseTempViewSwitch(singleClimateHouse)).toBe(false);
    expect(seriesForMetric("temp", singleClimateHouse, "rh", "summary").map((s) => s.key)).toEqual([
      "room_slave_2",
      HOUSE_SUPPLY_AVG_KEY,
      HOUSE_OUTDOOR_TEMP_KEY,
    ]);

    // Edge case: 0 extract rooms with supply & outdoor enabled (1 vs 2 supply units).
    const supplyOnlyHouse = makeHouseClimateHistoryMeta({
      compare_units: [
        makeClimateCompareUnit({
          key: "slave_2",
          name: "Living",
          entities: {
            supply_air_temperature: "sensor.living_sup",
            outdoor_air_temperature: "sensor.living_out",
          },
          live: { supply_air_temperature: 19.0, outdoor_air_temperature: 7.0 },
        }),
        makeClimateCompareUnit({
          key: "slave_3",
          name: "Bed",
          entities: { supply_air_temperature: "sensor.bed_sup" },
          live: { supply_air_temperature: 18.0 },
        }),
      ],
    });
    const supplyOnlySeries = seriesForMetric("temp", supplyOnlyHouse, "rh", "summary");
    expect(supplyOnlySeries.map((s) => s.key)).toEqual([
      HOUSE_SUPPLY_AVG_KEY,
      HOUSE_OUTDOOR_TEMP_KEY,
    ]);
    expect(supplyOnlySeries[0].labelKey).toBe("series_house_supply_avg");
    expect(defaultHiddenSeries("temp", supplyOnlyHouse, "rooms")).toEqual([]);

    const singleSupplyOnly = makeHouseClimateHistoryMeta({
      compare_units: [supplyOnlyHouse.compare_units[0]],
    });
    expect(seriesForMetric("temp", singleSupplyOnly, "rh", "summary")[0].labelKey).toBe("supply");

    // aggregateTimeSeries: empty, single (strips single-sensor min/max when includeSpreadBand=true),
    // multi-series mean + spread band, midpoint outage gap, trailing gapAfter, and downsampling.
    expect(aggregateTimeSeries([], true)).toEqual([]);
    expect(
      aggregateTimeSeries(
        [[{ t: 1000, v: 20, min: 19, max: 21, gapBefore: true, gapAfter: true }]],
        true,
      ),
    ).toEqual([{ t: 1000, v: 20, gapBefore: true, gapAfter: true }]);
    expect(aggregateTimeSeries([[{ t: 1000, v: 20, min: 19, max: 21 }]], false)).toEqual([
      { t: 1000, v: 20, min: 19, max: 21 },
    ]);

    const agg = aggregateTimeSeries(
      [
        [
          { t: 1000, v: 20 },
          { t: 2000, v: 22 },
          { t: 5000, v: 24, gapBefore: true, gapAfter: true },
        ],
        [
          { t: 1000, v: 18 },
          { t: 2000, v: 20 },
          { t: 5000, v: 20, gapBefore: true, gapAfter: true },
        ],
      ],
      true,
    );
    expect(agg).toEqual([
      { t: 1000, v: 19, min: 18, max: 20 },
      { t: 2000, v: 21, min: 20, max: 22 },
      { t: 5000, v: 22, min: 20, max: 24, gapBefore: true, gapAfter: true },
    ]);

    // Dense aggregation (> 180 points) preserves exact envelope min/max extremes even when mean stays flat.
    const denseA: ChartPoint[] = Array.from({ length: 120 }, (_, i) => ({
      t: i * 60_000,
      v: i === 50 ? 27.0 : 20.0,
    }));
    const denseB: ChartPoint[] = Array.from({ length: 120 }, (_, i) => ({
      t: i * 60_000 + 30_000,
      v: i === 50 ? 13.0 : 20.0,
    }));
    const denseAgg = aggregateTimeSeries([denseA, denseB], true);
    expect(denseAgg.length).toBeLessThanOrEqual(182);
    expect(Math.min(...denseAgg.map((p) => p.min ?? p.v))).toBeLessThanOrEqual(16.5);
    expect(Math.max(...denseAgg.map((p) => p.max ?? p.v))).toBeGreaterThanOrEqual(23.5);

    // Negative temperatures and partial-overlap transitions (1 -> 2 -> 1 series) stay accurate.
    const partialOverlap = aggregateTimeSeries(
      [
        [
          { t: 1000, v: -6.0 },
          { t: 2000, v: -4.0 },
        ],
        [
          { t: 2000, v: -2.0 },
          { t: 3000, v: -1.0 },
        ],
      ],
      true,
    );
    expect(partialOverlap).toEqual([
      { t: 1000, v: -6.0 },
      { t: 2000, v: -3.0, min: -4.0, max: -2.0 },
      { t: 3000, v: -1.0 },
    ]);

    // Multi-unit synthesized averages omit single-entity entityId, whereas 1-sensor supply/outdoor keep it.
    expect(summarySeries[0].entityId).toBeUndefined();
    expect(summarySeries[1].entityId).toBeUndefined();
    expect(summarySeries[2].entityId).toBeUndefined();
    expect(seriesForMetric("temp", singleClimateHouse, "rh", "summary")[1].entityId).toBe(
      "sensor.living_sup_t",
    );
    expect(seriesForMetric("temp", singleClimateHouse, "rh", "summary")[2].entityId).toBe(
      "sensor.living_out_t",
    );
    // 1-supply + 2-extract house labels supply as "supply" (not "Supply avg") and keeps its single entityId.
    const oneSupplyTwoRoom = makeHouseClimateHistoryMeta({
      compare_units: [
        fullHouseTempMeta.compare_units[0],
        makeClimateCompareUnit({
          key: "slave_3",
          name: "Bedroom",
          entities: { extract_air_temperature: "sensor.bed_ext_t" },
          live: { extract_air_temperature: 19.0 },
        }),
      ],
    });
    const oneSupSeries = seriesForMetric("temp", oneSupplyTwoRoom, "rh", "summary");
    expect(oneSupSeries[1].labelKey).toBe("supply");
    expect(oneSupSeries[1].entityId).toBe("sensor.living_sup_t");
  });

  it("detects exhaust-only temperature metadata cleanly across room and house scopes", () => {
    expect(isExhaustOnlyTempMeta(null)).toBe(false);
    expect(isExhaustOnlyTempMeta(sampleMeta({ found: false }))).toBe(false);
    expect(isExhaustOnlyTempMeta(sampleMeta())).toBe(false);

    // Plain unit with airflow + exhaust_temperature only.
    expect(
      isExhaustOnlyTempMeta(
        sampleMeta({
          entities: {
            supply_air_flow: "sensor.bath_supply",
            extract_air_flow: "sensor.bath_extract",
            exhaust_temperature: "sensor.bath_exhaust",
          },
        }),
      ),
    ).toBe(true);

    // Plain-only house scope with no compare units and exhaust_temperature only.
    expect(
      isExhaustOnlyTempMeta(
        makeHouseClimateHistoryMeta({
          entities: { exhaust_temperature: "sensor.house_exhaust" },
          compare_units: [],
        }),
      ),
    ).toBe(true);

    // Unit with outdoor + exhaust or no temperature sensors is not exhaust-only.
    expect(
      isExhaustOnlyTempMeta(
        sampleMeta({
          entities: {
            outdoor_air_temperature: "sensor.bath_outdoor",
            exhaust_temperature: "sensor.bath_exhaust",
          },
        }),
      ),
    ).toBe(false);
    expect(
      isExhaustOnlyTempMeta(
        sampleMeta({
          entities: { supply_air_flow: "sensor.bath_supply" },
        }),
      ),
    ).toBe(false);

    // House scope with climate compare units is not exhaust-only.
    expect(
      isExhaustOnlyTempMeta(
        makeHouseClimateHistoryMeta({
          compare_units: [
            makeClimateCompareUnit({
              key: "slave_2",
              name: "Living",
              entities: { extract_air_temperature: "sensor.living_ext" },
            }),
          ],
        }),
      ),
    ).toBe(false);
  });

  it("supports 365d range, plain-unit house exhaust, house airflow rooms, means, DIN lines, and status bands", () => {
    // 365d range metadata, month X-ticks, and tooltip year formatting.
    expect(RANGE_HOURS["365d"]).toBe(365 * 24);
    expect(isStatisticsRange("365d")).toBe(true);
    const endMs = Date.parse("2026-12-22T20:00:00Z");
    const start365 = endMs - RANGE_HOURS["365d"] * 3_600_000;
    const yearTicks = computeXAxisTicks(start365, endMs, "365d", "en");
    expect(yearTicks.length).toBeGreaterThanOrEqual(4);
    expect(yearTicks.length).toBeLessThanOrEqual(7);
    expect(formatTooltipTime(Date.parse("2026-06-15T12:00:00Z"), "365d", "en", endMs)).toContain(
      "2026",
    );

    // Plain-unit house: exhaust_temperature + airflow compare units + external outdoor temperature fallback.
    const plainHouseMeta = makeHouseClimateHistoryMeta({
      din_moisture_protection_m3h: 45,
      din_nominal_m3h: 120,
      entities: {
        supply_air_flow: "sensor.gw_supply",
        extract_air_flow: "sensor.gw_extract",
        airflow_balance: "sensor.gw_delta",
        outdoor_air_temperature: "sensor.weather_outdoor_temp",
      },
      live: {
        supply_air_flow: 70,
        extract_air_flow: 70,
        airflow_balance: 0,
        outdoor_air_temperature: 5.4,
      },
      compare_units: [
        makeClimateCompareUnit({
          key: "slave_2",
          name: "Living",
          entities: {
            supply_air_flow: "sensor.living_sup_flow",
            extract_air_flow: "sensor.living_ext_flow",
            exhaust_temperature: "sensor.living_exhaust",
          },
          live: { supply_air_flow: 40, extract_air_flow: 40, exhaust_temperature: 9.2 },
        }),
        makeClimateCompareUnit({
          key: "slave_3",
          name: "Bath",
          entities: {
            supply_air_flow: "sensor.bath_sup_flow",
            extract_air_flow: "sensor.bath_ext_flow",
            exhaust_temperature: "sensor.bath_exhaust",
          },
          live: { supply_air_flow: 30, extract_air_flow: 30, exhaust_temperature: 11.4 },
        }),
      ],
    });
    expect(isHouseExhaustOnlyTempView(plainHouseMeta)).toBe(true);
    expect(isExhaustOnlyTempMeta(plainHouseMeta)).toBe(true);
    expect(houseExhaustTempUnits(plainHouseMeta)).toHaveLength(2);
    expect(supportsHouseTempViewSwitch(plainHouseMeta)).toBe(true);
    expect(availableMetricsForMeta(plainHouseMeta)).toEqual(["airflow", "temp"]);

    const summaryTempSeries = seriesForMetric("temp", plainHouseMeta, "rh", "summary");
    expect(summaryTempSeries.map((s) => s.key)).toEqual([
      HOUSE_EXHAUST_AVG_KEY,
      HOUSE_OUTDOOR_TEMP_KEY,
    ]);
    const roomsTempSeries = seriesForMetric("temp", plainHouseMeta, "rh", "rooms");
    expect(roomsTempSeries.map((s) => s.key)).toEqual([
      "room_slave_2",
      "room_slave_3",
      HOUSE_OUTDOOR_TEMP_KEY,
    ]);
    const tempSources = historyFetchSourcesForMetric("temp", plainHouseMeta, "rh");
    expect(tempSources.map((s) => s.entityId)).toEqual([
      "sensor.living_exhaust",
      "sensor.bath_exhaust",
      "sensor.weather_outdoor_temp",
    ]);

    // Whole-house airflow Total | Rooms helpers.
    expect(houseAirflowRoomUnits(plainHouseMeta)).toHaveLength(2);
    expect(supportsHouseAirflowViewSwitch(plainHouseMeta)).toBe(true);
    expect(isHouseAirflowRoomsView("airflow", plainHouseMeta, "total")).toBe(false);
    expect(isHouseAirflowRoomsView("airflow", plainHouseMeta, "rooms")).toBe(true);
    expect(isMultiRoomComparison("airflow", plainHouseMeta, "rooms")).toBe(true);
    expect(
      seriesForMetric("airflow", plainHouseMeta, "rh", "summary", "rooms").map((s) => s.key),
    ).toEqual(["room_slave_2", "room_slave_3"]);
    expect(
      historyFetchSourcesForMetric("airflow", plainHouseMeta, "rh", "total").map((s) => s.entityId),
    ).toEqual([
      "sensor.gw_supply",
      "sensor.gw_extract",
      "sensor.living_sup_flow",
      "sensor.living_ext_flow",
      "sensor.bath_sup_flow",
      "sensor.bath_ext_flow",
    ]);
    expect(
      historyFetchSourcesForMetric("airflow", plainHouseMeta, "rh", "rooms").map((s) => s.entityId),
    ).toEqual([
      "sensor.gw_supply",
      "sensor.gw_extract",
      "sensor.living_sup_flow",
      "sensor.living_ext_flow",
      "sensor.bath_sup_flow",
      "sensor.bath_ext_flow",
    ]);

    // DIN 1946-6 reference lines (Total only, unit-aware).
    const dinMetric = dinReferenceLinesForMeta("airflow", plainHouseMeta, "total", "m³/h");
    expect(dinMetric).toEqual([
      { key: "fl", value: 45 },
      { key: "nl", value: 120 },
    ]);
    const dinCfm = dinReferenceLinesForMeta("airflow", plainHouseMeta, "total", "ft³/min");
    expect(dinCfm[0].value).toBeCloseTo(45 * 0.588577779, 2);
    expect(dinReferenceLinesForMeta("airflow", plainHouseMeta, "rooms", "m³/h")).toEqual([]);
    expect(dinReferenceLinesForMeta("temp", plainHouseMeta, "total", "°C")).toEqual([]);

    // Time-weighted series mean (step-after vs linear).
    const t0 = 1_000_000;
    const pts: ChartPoint[] = [
      { t: t0, v: 20 },
      { t: t0 + 3_000, v: 60 },
      { t: t0 + 4_000, v: 60 },
    ];
    // Step-after: 20 for 3s, 60 for 1s => (60 + 60) / 4 = 30.
    expect(computeSeriesMean(pts, "step-after")).toBeCloseTo(30, 5);
    // Linear: avg(20,60)*3 + 60*1 = 180 / 4 = 45.
    expect(computeSeriesMean(pts, "linear")).toBeCloseTo(45, 5);
    expect(computeSeriesMean([{ t: t0, v: 42 }], "linear")).toBe(42);
    expect(computeSeriesMean([], "linear")).toBeNull();

    // Status band interval parsing, merging, cross-vent derivation, and point lookup.
    const rawOn = parseBinaryOnIntervals(
      {
        "binary_sensor.living_intensive": [
          { s: "off", lu: t0 / 1000 },
          { s: "on", lu: (t0 + 10_000) / 1000 },
          { s: "off", lu: (t0 + 30_000) / 1000 },
          { s: "on", lu: (t0 + 50_000) / 1000 },
        ],
      },
      "binary_sensor.living_intensive",
      t0,
      t0 + 60_000,
    );
    expect(rawOn).toEqual([
      { startMs: t0 + 10_000, endMs: t0 + 30_000 },
      { startMs: t0 + 50_000, endMs: t0 + 60_000 },
    ]);
    const merged = mergeStatusIntervals("intensive", [
      { startMs: t0 + 10_000, endMs: t0 + 25_000 },
      { startMs: t0 + 20_000, endMs: t0 + 40_000 },
    ]);
    expect(merged).toEqual([{ kind: "intensive", startMs: t0 + 10_000, endMs: t0 + 40_000 }]);

    const crossIntervals = deriveCrossVentIntervals(
      [
        { t: t0, v: 30 },
        { t: t0 + 10_000, v: 60 },
        { t: t0 + 40_000, v: 30 },
      ],
      [
        { t: t0, v: 30 },
        { t: t0 + 10_000, v: 0 },
        { t: t0 + 40_000, v: 30 },
      ],
      t0,
      t0 + 60_000,
    );
    expect(crossIntervals).toEqual([
      { kind: "cross_vent", startMs: t0 + 10_000, endMs: t0 + 40_000 },
    ]);
    expect(activeStatusBandsAt([...merged, ...crossIntervals], t0 + 20_000)).toEqual([
      "intensive",
      "cross_vent",
    ]);
    expect(activeStatusBandsAt([...merged, ...crossIntervals], t0 + 55_000)).toEqual([]);
  });

  it("avoids pre-outage double-counting in computeSeriesMean and holds active cross-vent tails without bridging gaps", () => {
    const t0 = 1_000_000;
    // Segment 1: [t0, t0+10] at v=100 (weight 10, sum 1000).
    // Outage: [t0+10, t0+50].
    // Segment 2: [t0+50, t0+60] at v=20, held to windowEndMs=t0+100 (weight 50, sum 1000).
    // Exact mean = (1000 + 1000) / (10 + 50) = 2000 / 60 = 33.333...
    // (Buggy pre-outage tail extension would extend segment 1 across 90s and yield > 70!)
    const ptsWithOutage: ChartPoint[] = [
      { t: t0, v: 100 },
      { t: t0 + 10, v: 100 },
      { t: t0 + 50, v: 20, gapBefore: true },
      { t: t0 + 60, v: 20 },
    ];
    expect(computeSeriesMean(ptsWithOutage, "step-after", t0 + 100)).toBeCloseTo(2000 / 60, 5);

    // Trailing outage (`gapAfter: true`) does not extend past the last valid point.
    const trailingGapPts: ChartPoint[] = [
      { t: t0, v: 80 },
      { t: t0 + 20, v: 40, gapAfter: true },
    ];
    expect(computeSeriesMean(trailingGapPts, "step-after", t0 + 100)).toBeCloseTo(80, 5);

    // Ongoing active cross-ventilation tail (no final change at windowEndMs) is held to windowEndMs.
    const activeTail = deriveCrossVentIntervals(
      [
        { t: t0, v: 30 },
        { t: t0 + 10_000, v: 60 },
      ],
      [
        { t: t0, v: 30 },
        { t: t0 + 10_000, v: 0 },
      ],
      t0,
      t0 + 60_000,
    );
    expect(activeTail).toEqual([{ kind: "cross_vent", startMs: t0 + 10_000, endMs: t0 + 60_000 }]);

    // Leading missing data (probe < first.t), internal outage (`gapBefore`), and trailing outage (`gapAfter`) stay null.
    const gappedCross = deriveCrossVentIntervals(
      [
        { t: t0 + 5_000, v: 60 },
        { t: t0 + 15_000, v: 60 },
        { t: t0 + 30_000, v: 60, gapBefore: true, gapAfter: true },
      ],
      [
        { t: t0 + 5_000, v: 0 },
        { t: t0 + 15_000, v: 0 },
        { t: t0 + 30_000, v: 0, gapBefore: true, gapAfter: true },
      ],
      t0,
      t0 + 60_000,
    );
    expect(gappedCross).toEqual([{ kind: "cross_vent", startMs: t0 + 5_000, endMs: t0 + 15_000 }]);

    // combineUnitAirflowSeries uses max(supply, extract) so extract-only cross-vent rooms stay active.
    const combined = combineUnitAirflowSeries(
      [
        { t: t0, v: 40 },
        { t: t0 + 10_000, v: 0 },
      ],
      [
        { t: t0, v: 40 },
        { t: t0 + 10_000, v: 60 },
      ],
      "step-after",
    );
    expect(combined).toEqual([
      { t: t0, v: 40 },
      { t: t0 + 10_000, v: 60 },
    ]);
  });

  it("aligns 365d X-axis ticks to January parity, keeps January primary, deduplicates short spans, and handles house airflow/exhaust helpers", () => {
    // Mar–Mar window: January sits at an odd month-start index -> stride aligns to include Jan with year and isSecondary: false.
    const marEnd = Date.parse("2026-03-15T12:00:00Z");
    const marStart = marEnd - RANGE_HOURS["365d"] * 3_600_000;
    const marTicks = computeXAxisTicks(marStart, marEnd, "365d", "en");
    const marJanTick = marTicks.find((t) => t.label.includes("26"));
    expect(marJanTick).toBeDefined();
    expect(marJanTick?.isSecondary).toBe(false);

    // Dec–Dec window (Dec 1 – Dec 1): January is early in bounds -> included with year and isSecondary: false.
    const decEnd = Date.parse("2026-12-01T12:00:00Z");
    const decStart = decEnd - RANGE_HOURS["365d"] * 3_600_000;
    const decTicks = computeXAxisTicks(decStart, decEnd, "365d", "en");
    const decJanTick = decTicks.find((t) => t.label.includes("26"));
    expect(decJanTick).toBeDefined();
    expect(decJanTick?.isSecondary).toBe(false);

    // Short span (< 3 months) inside one month deduplicates identical month labels.
    const shortStart = Date.parse("2026-06-05T00:00:00Z");
    const shortEnd = Date.parse("2026-06-20T00:00:00Z");
    const shortTicks = computeXAxisTicks(shortStart, shortEnd, "365d", "en");
    expect(new Set(shortTicks.map((t) => t.label)).size).toBe(shortTicks.length);
    expect(shortTicks).toHaveLength(1);

    // Plain-unit house Rooms mode hides outdoor temp by default just like climate houses.
    const plainExhaustHouse = makeHouseClimateHistoryMeta({
      entities: { outdoor_air_temperature: "sensor.weather_out" },
      compare_units: [
        makeClimateCompareUnit({
          key: "slave_2",
          name: "Living",
          entities: { exhaust_temperature: "sensor.living_exh" },
        }),
        makeClimateCompareUnit({
          key: "slave_3",
          name: "Bath",
          entities: { exhaust_temperature: "sensor.bath_exh" },
        }),
      ],
    });
    expect(defaultHiddenSeries("temp", plainExhaustHouse, "rooms")).toEqual([
      HOUSE_OUTDOOR_TEMP_KEY,
    ]);
    expect(hasHouseClimateCompareSensors(plainExhaustHouse)).toBe(true);

    // Airflow-only house compare_units do NOT count as climate compare sensors.
    const airflowOnlyHouse = makeHouseClimateHistoryMeta({
      entities: {
        supply_air_flow: "sensor.gw_sup",
        extract_air_flow: "sensor.gw_ext",
      },
      compare_units: [
        makeClimateCompareUnit({
          key: "slave_2",
          name: "Living",
          entities: {
            supply_air_flow: "sensor.living_sup",
            extract_air_flow: "sensor.living_ext",
          },
          live: { supply_air_flow: 0, extract_air_flow: 60 },
        }),
      ],
    });
    expect(hasHouseClimateCompareSensors(airflowOnlyHouse)).toBe(false);

    // resolveSeriesLiveValue picks max(supply, extract) for one-sided rooms in house airflow Rooms mode.
    const roomAirflowDesc = seriesForMetric(
      "airflow",
      airflowOnlyHouse,
      "rh",
      "summary",
      "rooms",
    )[0];
    expect(
      resolveSeriesLiveValue(
        roomAirflowDesc,
        {
          "sensor.living_sup": { state: "0" },
          "sensor.living_ext": { state: "60" },
        },
        airflowOnlyHouse,
        "airflow",
        "m³/h",
      ),
    ).toEqual({ value: 60, unavailable: false });

    // resolveMetricDisplayUnit & statisticsUnitsForMetric honor room-sensor unit overrides in Rooms mode.
    const mixedUnitStates = {
      "sensor.gw_sup": { state: "80", attributes: { unit_of_measurement: "m³/h" } },
      "sensor.living_sup": { state: "35", attributes: { unit_of_measurement: "ft³/min" } },
    };
    expect(
      resolveMetricDisplayUnit(
        "airflow",
        airflowOnlyHouse,
        mixedUnitStates,
        "rh",
        undefined,
        "total",
      ),
    ).toBe("m³/h");
    expect(
      resolveMetricDisplayUnit(
        "airflow",
        airflowOnlyHouse,
        mixedUnitStates,
        "rh",
        undefined,
        "rooms",
      ),
    ).toBe("ft³/min");
    expect(
      statisticsUnitsForMetric("airflow", airflowOnlyHouse, mixedUnitStates, "rh", "rooms"),
    ).toEqual({ volume_flow_rate: "ft³/min" });
  });

  it("covers combineUnitAirflowSeries, parseBinaryOnIntervals, deriveCrossVentIntervals, and multi-room airflow/exhaust edge branches", () => {
    const t0 = TEST_NOW_MS - 3_600_000;
    const t1 = t0 + 600_000;
    const t2 = t0 + 1_200_000;
    const t3 = t0 + 1_800_000;

    // 1) combineUnitAirflowSeries edge cases: empty, single-sided, gaps, envelopes, linear past-end.
    expect(combineUnitAirflowSeries(undefined, undefined)).toEqual([]);
    expect(combineUnitAirflowSeries([], [])).toEqual([]);
    expect(combineUnitAirflowSeries([{ t: t0, v: 20 }], [])).toEqual([{ t: t0, v: 20 }]);
    expect(combineUnitAirflowSeries([], [{ t: t0, v: 30 }])).toEqual([{ t: t0, v: 30 }]);

    // Envelopes: sup-only before ext starts, both present, ext-only after sup ends in linear mode, and gapBefore/gapAfter.
    const combined = combineUnitAirflowSeries(
      [
        { t: t0, v: 20, min: 15, max: 25, gapAfter: true },
        { t: t2, v: 40, min: 35, max: 45, gapBefore: true, gapAfter: true },
      ],
      [
        { t: t1, v: 30, min: 25, max: 35, gapAfter: true },
        { t: t2, v: 50, min: 45, max: 55, gapBefore: true },
        { t: t3, v: 10, min: 8, max: 12, gapAfter: true },
      ],
      "linear",
    );
    expect(combined.find((p) => p.t === t0)).toMatchObject({ v: 20, min: 15, max: 25 });
    expect(combined.find((p) => p.t === t1)).toMatchObject({ v: 30, min: 25, max: 35 });
    expect(combined.find((p) => p.t === t2)).toMatchObject({
      v: 50,
      min: 45,
      max: 55,
      gapBefore: true,
    });
    expect(combined.find((p) => p.t === t3)).toMatchObject({
      v: 10,
      min: 8,
      max: 12,
      gapAfter: true,
    });

    // Mid-gap where both series have gapAfter before resuming -> sets gapBefore on next combined point.
    const gapped = combineUnitAirflowSeries(
      [
        { t: t0, v: 20, gapAfter: true },
        { t: t2, v: 30, gapBefore: true, gapAfter: true },
      ],
      [
        { t: t0, v: 25, gapAfter: true },
        { t: t2, v: 35, gapBefore: true, gapAfter: true },
      ],
      "step-after",
    );
    expect(gapped[1]?.gapBefore).toBe(true);
    expect(gapped[1]?.gapAfter).toBe(true);

    // 2) parseBinaryOnIntervals: invalid args, non-array, non-object, fallback timestamp/state fields, clamped tail.
    expect(parseBinaryOnIntervals(null, "switch.x", t0, t3)).toEqual([]);
    expect(parseBinaryOnIntervals({ "switch.x": [] }, "switch.x", t3, t0)).toEqual([]);
    expect(parseBinaryOnIntervals({ "switch.x": "bad" }, "switch.x", t0, t3)).toEqual([]);
    const parsedIntervals = parseBinaryOnIntervals(
      {
        "switch.x": [
          null,
          { s: "on" },
          { lc: (t0 - 10_000) / 1000, state: "ON" },
          { last_updated: new Date(t1).toISOString(), state: "off" },
          { last_changed: new Date(t2).toISOString(), s: "on" },
        ],
      },
      "switch.x",
      t0,
      t3,
    );
    expect(parsedIntervals).toEqual([
      { startMs: t0, endMs: t1 },
      { startMs: t2, endMs: t3 },
    ]);

    // 3) deriveCrossVentIntervals: empty/invalid windows, supply-only, extract-only, and gap skipping.
    expect(deriveCrossVentIntervals(undefined, [], t0, t3)).toEqual([]);
    expect(deriveCrossVentIntervals([{ t: t0, v: 30 }], [{ t: t0, v: 0 }], t3, t0)).toEqual([]);
    const cvIntervals = deriveCrossVentIntervals(
      [
        { t: t0, v: 40 },
        { t: t1, v: 0 },
        { t: t2, v: 0, gapAfter: true },
      ],
      [
        { t: t0, v: 0 },
        { t: t1, v: 40 },
        { t: t2, v: 30, gapAfter: true },
      ],
      t0,
      t3,
    );
    expect(cvIntervals).toEqual([{ kind: "cross_vent", startMs: t0, endMs: t2 }]);

    // 4) House airflow rooms view: extract-only unit, sup-only/ext-only/null live fallbacks, >8 units palette wrap, and resolveSeriesLiveValue partial availability.
    const manyFlowUnits = Array.from({ length: 10 }, (_, idx) =>
      makeClimateCompareUnit({
        key: `f${idx}`,
        name: `Room ${idx}`,
        available: idx !== 3,
        entities:
          idx === 0
            ? { supply_air_flow: "sensor.f0_sup" }
            : idx === 1
              ? { extract_air_flow: "sensor.f1_ext" }
              : {
                  supply_air_flow: `sensor.f${idx}_sup`,
                  extract_air_flow: `sensor.f${idx}_ext`,
                },
        live:
          idx === 0
            ? { supply_air_flow: 30 }
            : idx === 1
              ? { extract_air_flow: 25 }
              : idx === 2
                ? {}
                : { supply_air_flow: 20, extract_air_flow: 35 },
      }),
    );
    const manyFlowMeta = makeHouseClimateHistoryMeta({ compare_units: manyFlowUnits });
    const manyFlowSeries = seriesForMetric("airflow", manyFlowMeta, "rh", "summary", "rooms");
    expect(manyFlowSeries).toHaveLength(10);
    expect(manyFlowSeries[0].liveFallback).toBe(30);
    expect(manyFlowSeries[1].liveFallback).toBe(25);
    expect(manyFlowSeries[2].liveFallback).toBeNull();
    expect(manyFlowSeries[3].liveFallback).toBe(35);
    // Palette wraps past 8 items and alternates dash styles.
    expect(manyFlowSeries[8].dash).toBeDefined();
    expect(manyFlowSeries[9].dash).toBeDefined();

    // resolveSeriesLiveValue on a unit with both supply & extract when only supply, only extract, or neither is available.
    const dualDesc = manyFlowSeries[3];
    expect(
      resolveSeriesLiveValue(
        dualDesc,
        {
          "sensor.f3_sup": { state: "42" },
          "sensor.f3_ext": { state: "unavailable" },
        },
        manyFlowMeta,
        "airflow",
      ),
    ).toEqual({ value: 42, unavailable: false });
    expect(
      resolveSeriesLiveValue(
        dualDesc,
        {
          "sensor.f3_sup": { state: "unavailable" },
          "sensor.f3_ext": { state: "28" },
        },
        manyFlowMeta,
        "airflow",
      ),
    ).toEqual({ value: 28, unavailable: false });
    expect(
      resolveSeriesLiveValue(
        dualDesc,
        {
          "sensor.f3_sup": { state: "unavailable" },
          "sensor.f3_ext": { state: "unavailable" },
        },
        manyFlowMeta,
        "airflow",
      ),
    ).toEqual({ value: null, unavailable: true });

    // 5) Exhaust-only house temperature rooms mode (1 unit and >8 units) + defaultHiddenSeries.
    const singleExhaustMeta = makeHouseClimateHistoryMeta({
      entities: { outdoor_air_temperature: "sensor.ext_out" },
      live: { outdoor_air_temperature: 8 },
      compare_units: [
        makeClimateCompareUnit({
          key: "ex0",
          name: "Solo Exhaust",
          entities: { exhaust_temperature: "sensor.ex0" },
          live: { exhaust_temperature: 20 },
        }),
      ],
    });
    expect(defaultHiddenSeries("temp", singleExhaustMeta, "rooms")).toEqual([
      HOUSE_OUTDOOR_TEMP_KEY,
    ]);
    expect(defaultHiddenSeries("temp", null, "rooms")).toEqual([]);
    const singleExhSeries = seriesForMetric("temp", singleExhaustMeta, "rh", "rooms");
    expect(singleExhSeries.map((s) => s.key)).toEqual(["room_ex0", HOUSE_OUTDOOR_TEMP_KEY]);
    expect(singleExhSeries[0].dash).toBeUndefined();

    const manyExhaustMeta = makeHouseClimateHistoryMeta({
      entities: {},
      live: {},
      compare_units: Array.from({ length: 10 }, (_, idx) =>
        makeClimateCompareUnit({
          key: `ex${idx}`,
          name: `Exhaust ${idx}`,
          entities: { exhaust_temperature: `sensor.ex${idx}` },
          live: { exhaust_temperature: 19 + idx * 0.2 },
        }),
      ),
    });
    const manyExhRooms = seriesForMetric("temp", manyExhaustMeta, "rh", "rooms");
    expect(manyExhRooms).toHaveLength(10);
    expect(manyExhRooms[8].dash).toBeDefined();
    expect(manyExhRooms[9].dash).toBeDefined();

    // Multi-room CO2 with >8 rooms also wraps palette dash styles.
    const manyCo2Meta = makeHouseClimateHistoryMeta({
      compare_units: Array.from({ length: 10 }, (_, idx) =>
        makeClimateCompareUnit({
          key: `c${idx}`,
          name: `CO2 ${idx}`,
          entities: { co2_extract_air: `sensor.c${idx}` },
          live: { co2_extract_air: 600 + idx * 10 },
        }),
      ),
    });
    const manyCo2Series = seriesForMetric("co2", manyCo2Meta);
    expect(manyCo2Series).toHaveLength(10);
    expect(manyCo2Series[8].dash).toBeDefined();
    expect(manyCo2Series[9].dash).toBeDefined();
  });

  it("loads, merges, validates, and safely ignores broken storage for scoped chart view prefs", () => {
    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    expect(loadClimateChartPrefs(null, "house")).toEqual({});
    expect(loadClimateChartPrefs(fakeStorage, "house")).toEqual({});
    saveClimateChartPrefs(null, "house", { range: "7d" });

    saveClimateChartPrefs(fakeStorage, "house", { range: "7d", houseTempMode: "rooms" });
    saveClimateChartPrefs(fakeStorage, "house", {
      metric: "co2",
      humidityMode: "abs",
      houseAirflowMode: "rooms",
    });
    expect(loadClimateChartPrefs(fakeStorage, "house")).toEqual({
      metric: "co2",
      range: "7d",
      humidityMode: "abs",
      houseTempMode: "rooms",
      houseAirflowMode: "rooms",
    });
    // Room scope remains isolated from house scope.
    expect(loadClimateChartPrefs(fakeStorage, "room")).toEqual({});

    // Invalid field values and corrupt JSON are safely ignored.
    store.set(
      climateChartPrefsStorageKey("room"),
      JSON.stringify({
        metric: "invalid",
        range: "99y",
        humidityMode: "bad",
        houseTempMode: "bad",
        houseAirflowMode: "bad",
      }),
    );
    expect(loadClimateChartPrefs(fakeStorage, "room")).toEqual({
      metric: undefined,
      range: undefined,
      humidityMode: undefined,
      houseTempMode: undefined,
      houseAirflowMode: undefined,
    });
    store.set(climateChartPrefsStorageKey("room"), "{not-json");
    expect(loadClimateChartPrefs(fakeStorage, "room")).toEqual({});
    store.set(climateChartPrefsStorageKey("room"), "[]");
    expect(loadClimateChartPrefs(fakeStorage, "room")).toEqual({});

    const throwingStorage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(loadClimateChartPrefs(throwingStorage, "house")).toEqual({});
    expect(() => saveClimateChartPrefs(throwingStorage, "house", { range: "30d" })).not.toThrow();
  });
});
