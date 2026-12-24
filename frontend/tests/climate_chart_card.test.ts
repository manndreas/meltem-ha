import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CLIMATE_CHART_SELECT_UNIT_EVENT,
  MeltemClimateChartCard,
} from "../src/cards/climate_chart/climate-chart-card.ts";
import {
  availableMetricsForMeta,
  buildAreaPath,
  buildLinePath,
  buildMinMaxBandPath,
  buildTempDeltaPolygons,
  buildTempGainPolygonPath,
  type ChartPoint,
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
  interpolateSeriesAtTimestamp,
  isMultiRoomComparison,
  isRecorderUnavailableError,
  isThresholdControlActive,
  mergeAnchorTimeline,
  metricYAxisUnit,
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
} from "../src/cards/climate_chart/climate-chart-logic.ts";
import type { ClimateHistoryMetaPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HomeAssistant } from "../src/types.ts";

defineElementOnce("mv-test-climate-chart-card", MeltemClimateChartCard);

function sampleMeta(overrides: Partial<ClimateHistoryMetaPayload> = {}): ClimateHistoryMetaPayload {
  return {
    found: true,
    language: "en",
    server_now_utc: "2026-12-22T20:00:00Z",
    entry_id: "e1",
    scope: "room",
    unit_key: "slave_2",
    name: "Living room",
    profile: "ii_fc",
    profile_label: "M-WRG-II (-FC)",
    available: true,
    operation_mode: "automatic",
    supports_humidity: true,
    supports_co2: true,
    supports_voc: false,
    supports_hrv: true,
    humidity_starting_point: 60,
    co2_starting_point: 800,
    entities: {
      supply_air_flow: "sensor.living_supply_flow",
      extract_air_flow: "sensor.living_extract_flow",
      airflow_balance: "sensor.living_balance",
      extract_air_temperature: "sensor.living_extract_temp",
      supply_air_temperature: "sensor.living_supply_temp",
      outdoor_air_temperature: "sensor.living_outdoor_temp",
      exhaust_temperature: "sensor.living_exhaust_temp",
      co2_extract_air: "sensor.living_co2",
      humidity_extract_air: "sensor.living_rh_extract",
      humidity_supply_air: "sensor.living_rh_supply",
      heat_recovery_efficiency: "sensor.living_hrv",
    },
    live: {
      supply_air_flow: 40,
      extract_air_flow: 35,
      airflow_balance: 5,
      extract_air_temperature: 21.6,
      supply_air_temperature: 19.4,
      outdoor_air_temperature: 4.2,
      exhaust_temperature: 6.5,
      co2_extract_air: 840,
      humidity_extract_air: 55,
      humidity_supply_air: 40,
      heat_recovery_efficiency: 87.3,
    },
    available_units: [
      {
        key: "slave_2",
        name: "Living room",
        profile: "ii_fc",
        profile_label: "M-WRG-II (-FC)",
        supports_humidity: true,
        supports_co2: true,
        supports_voc: false,
        supports_hrv: true,
        available: true,
      },
      {
        key: "slave_3",
        name: "Bath",
        profile: "s_plain",
        profile_label: "M-WRG-S",
        supports_humidity: false,
        supports_co2: false,
        supports_voc: false,
        supports_hrv: false,
        available: true,
      },
    ],
    compare_units: [],
    ...overrides,
  };
}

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

  it("computes Y domains, bounds, sampling, SVG paths, and localized formatters", () => {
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
    // CC-6: includeMinMax=false ignores hidden hourly min/max extremes.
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

    // CC-3 & CC-9: interpolateSeriesAtTimestamp defaults to clampEnds=false and honors gaps.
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

    // CC-10 & CC-3: Crossing curves split cleanly at exact zero-crossing into heating gain vs cooling triangles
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
    const crossPoly = buildTempGainPolygonPath(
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
    expect(crossPoly.match(/Z/g)).toHaveLength(2);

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

    const gappedTempPoly = buildTempGainPolygonPath(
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
    expect(gappedTempPoly.match(/Z/g)).toHaveLength(2);
    expect(buildTempGainPolygonPath([], [], 1000, 2000, crossDom)).toBe("");

    // CC-11: Display unit resolution, conversion, statistics units, and signed deltas.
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
    expect(resolveYTickDecimals("temp", [10, 12.5, 15])).toBe(1);
    expect(resolveYTickDecimals("airflow", [0, 50, 100])).toBe(0);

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
    // CC-16: Same-day 24h tooltip shows HH:MM only; cross-day 24h tooltip includes day/date.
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
});

describe("MeltemClimateChartCard Shadow DOM", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("renders multi-series airflow/temp/CO2 charts, supports 7d statistics, unit switching, and scrubbing", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const t0 = nowMs - 3_600_000;
    const t1 = nowMs - 1_800_000;
    const wsCalls: Array<Record<string, unknown>> = [];

    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
      wsCalls.push(msg);
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        if (msg.scope === "house") {
          return sampleMeta({
            scope: "house",
            unit_key: null,
            name: "Whole-house ventilation",
            profile: "",
            profile_label: "",
            supports_humidity: false,
            supports_co2: false,
            supports_hrv: false,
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

    const el = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    expect(MeltemClimateChartCard.getStubConfig().type).toBe("custom:meltem-climate-chart-card");
    expect(MeltemClimateChartCard.getConfigForm().schema).toBeDefined();
    expect(el.getCardSize()).toBe(4);
    expect(el.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    el.setConfig({ unit: "slave_2", show_unit_selector: true });
    el.hass = {
      language: "en",
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);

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
    let moreInfoEntity = "";
    el.addEventListener("hass-more-info", (ev) => {
      moreInfoEntity = (ev as CustomEvent<{ entityId: string }>).detail.entityId;
    });
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-icon-btn")?.click();
    expect(moreInfoEntity).toBe("sensor.living_supply_flow");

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
    });
    expect(el.shadowRoot?.textContent).toContain("800 ppm");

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

    const nextHass: HomeAssistant = {
      language: "en",
      states: { "sensor.living_co2": { state: "910" } },
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    el.hass = nextHass;
    expect(el.hass).toBe(nextHass);
  });

  it("renders loading skeleton, initial meta error with retry, no-metrics state, and default config options", async () => {
    let resolveMeta!: (val: ClimateHistoryMetaPayload) => void;
    let mode: "pending" | "meta_err" | "no_metrics" = "pending";
    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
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

    const el = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    el.setConfig({
      scope: "room",
      entity: "sensor.living_co2",
      default_metric: "co2",
      default_range: "6h",
      show_header: false,
    });
    el.hass = {
      language: "en",
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);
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
    const el2 = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    el2.setConfig({ unit: "slave_2" });
    el2.hass = {
      language: "en",
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el2);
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
    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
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
    });

    const el = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    el.setConfig({ unit: "slave_2", language: "de" });
    el.hass = {
      language: "de",
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);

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
    const sub: { push: ((payload: ClimateHistoryMetaPayload) => void) | null } = { push: null };
    const el = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    el.setConfig({ unit: "slave_2", language: "en" });
    el.hass = {
      language: "en",
      connection: {
        subscribeMessage: vi.fn(async (cb) => {
          sub.push = cb as (payload: ClimateHistoryMetaPayload) => void;
          sub.push(sampleMeta());
          return () => {};
        }),
      },
      callWS: vi.fn(async () => {
        historyCalls += 1;
        return {};
      }) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-empty-plot")).not.toBeNull();
    });
    expect(historyCalls).toBe(1);

    // Subsequent coordinator WS pushes with unchanged entities must not re-fetch empty history.
    sub.push?.(sampleMeta({ server_now_utc: "2026-12-22T20:01:00Z" }));
    await el.updateComplete;
    expect(historyCalls).toBe(1);

    // Single-point line path produces a drawable degenerate segment (`M x,y L x,y`).
    const domain = { min: 0, max: 100, ticks: [0, 50, 100] };
    const singlePath = buildLinePath([{ t: 500, v: 40 }], 0, 1000, domain);
    expect(singlePath).toMatch(/^M[\d.]+,[\d.]+ L[\d.]+,[\d.]+$/);

    // Merged anchor timeline unions distinct timestamps across series.
    const merged = mergeAnchorTimeline({ a: [{ t: 100, v: 1 }], b: [{ t: 200, v: 2 }] }, [
      "a",
      "b",
    ]);
    expect(merged.map((p) => p.t)).toEqual([100, 200]);

    // Changing default_metric/default_range on an already loaded card triggers a new fetch.
    el.setConfig({ unit: "slave_2", language: "en", default_metric: "temp", default_range: "6h" });
    await vi.waitFor(() => expect(historyCalls).toBe(2));

    // Blur and pointercancel clear crosshair hover cleanly.
    const singleEl = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    singleEl.setConfig({
      unit: "slave_2",
      language: "en",
      compact_title: true,
      show_profile_badge: false,
    });
    singleEl.hass = {
      language: "en",
      callWS: vi.fn(async (msg: Record<string, unknown>) => {
        if (msg.type === "meltem_ventilation/climate_history_meta") return sampleMeta();
        return {
          "sensor.living_supply_flow": [{ s: "40", lu: 1_766_430_000 }],
          "sensor.living_extract_flow": [{ s: "40", lu: 1_766_430_000 }],
        };
      }) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(singleEl);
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

  it("recovers cleanly after disconnecting mid-fetch (CC-1) and ignores out-of-order responses", async () => {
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

    const el = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    el.setConfig({ unit: "slave_2" });
    el.hass = {
      language: "en",
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);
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

  it("keeps select value, shows loading state, clears stale errors, and surfaces post-load WS errors on unit switch (CC-2, SH-5)", async () => {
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
            profile: "s_plain",
            profile_label: "M-WRG-S",
            supports_humidity: false,
            supports_co2: false,
            supports_hrv: false,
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

    const el = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    el.setConfig({ unit: "slave_2", show_unit_selector: true });
    el.hass = {
      language: "en",
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);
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

  it("preserves user tab/range on unrelated setConfig updates, normalizes YAML params, and falls back unsupported metrics (CC-8)", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const metaCalls: Array<Record<string, unknown>> = [];
    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        metaCalls.push(msg);
        return sampleMeta({
          unit_key: "2",
          supports_co2: false,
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

    const el = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    // Numeric YAML unit + invalid scope should normalize cleanly.
    el.setConfig({
      scope: "invalid" as unknown as "room",
      unit: 2 as unknown as string,
      default_metric: "airflow",
      default_range: "24h",
      show_unit_selector: true,
    });
    el.hass = {
      language: "en",
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);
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

  it("handles imperial units (CC-11), 7d multi-series bounds (CC-6), gap tooltips (CC-3/CC-9), and visibility refresh (CC-7)", async () => {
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

      const el = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
      el.setConfig({ unit: "slave_2", default_metric: "temp" });
      el.hass = {
        language: "en",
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
        callWS: callWS as unknown as HomeAssistant["callWS"],
      };
      document.body.appendChild(el);
      await vi.waitFor(() => {
        expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
      });

      // CC-11: °F unit shown on Y-axis and span text.
      expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent).toBe("°F");
      expect(el.shadowRoot?.querySelector(".mc-span-text")?.textContent).toContain("°F");

      // CC-9: Hovering at first point (outside outdoor_temp span) shows — for Outdoor & omits ΔT.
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

      // CC-7: Visibility refresh ignores < 60s returns and fires when returning visible after >= 60s.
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

  it("supports touch scrubbing with outside-tap dismiss (CC-4) and dynamic tooltip clamping", async () => {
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

    const el = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    el.setConfig({ unit: "slave_2", language: "en" });
    el.hass = {
      language: "en",
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);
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

  it("implements WAI-ARIA tabs, interactive plot role, sr-live extraLine, contextual tooltips, and zero-CLS stale switching (CC-5, CC-13, CC-14)", async () => {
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

    const el = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    el.setConfig({ unit: "slave_2", language: "en" });
    el.hass = {
      language: "en",
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });

    // CC-5: Complete tablist/tab/tabpanel semantics + roving tabindex.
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

    // CC-14: Range group aria-label, interactive plot role, enriched aria-label, and sr-live gating.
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
    const srLive = el.shadowRoot?.querySelector(".mc-sr-live");
    expect(srLive?.getAttribute("aria-atomic")).toBe("true");
    expect(srLive?.textContent?.trim()).toBe("");

    plotWrap.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await el.updateComplete;
    expect(srLive?.textContent).toContain("Balance");
    expect(srLive?.textContent).toContain("+5\u00a0m³/h");

    // CC-5 + CC-13: ArrowRight on active tab switches to Temps, keeping previous chart dimmed under .is-stale (zero CLS).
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

  it("handles house-unavailable copy (CC-16), recovery selector on not_found, non-duplicate threshold, quarter X labels, and plain-unit 7d color (CC-17)", async () => {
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
            supports_humidity: false,
            supports_co2: false,
            supports_hrv: false,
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
            profile: "s_plain",
            profile_label: "M-WRG-S",
            supports_humidity: false,
            supports_co2: false,
            supports_hrv: false,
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

    const el = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    el.setConfig({ unit: "deleted_unit", show_unit_selector: true, language: "en" });
    el.hass = {
      language: "en",
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);

    // CC-17: not_found with show_unit_selector still renders the dropdown so the user can recover.
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
    const recoverySel = el.shadowRoot?.querySelector<HTMLSelectElement>(".mc-unit-select");
    expect(recoverySel).not.toBeNull();

    // CC-16: Recover to offline whole-house -> shows house-specific unavailable alert.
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

    // CC-17: Plain M-WRG-S 7d exhaust temperature derives min-max band color from exhaust series (not orange).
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

    // CC-17: When CO2 has no plotted points (no legend), toolbar displays threshold text.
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
      profile: "ii_fc_voc",
      supports_voc: true,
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
    const el = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    Object.defineProperty(el, "clientWidth", { value: 860, configurable: true });
    el.setConfig({
      unit: "slave_2",
      default_metric: "temp",
      default_range: "24h",
      show_unit_selector: true,
      language: "en",
    });
    el.hass = {
      language: "en",
      callWS: vi.fn(async (msg: Record<string, unknown>) => {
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
      }) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);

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
    const narrowEl = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    Object.defineProperty(narrowEl, "clientWidth", { value: 360, configurable: true });
    narrowEl.setConfig({
      unit: "slave_2",
      default_metric: "co2",
      show_header: false,
      show_unit_selector: true,
    });
    narrowEl.hass = el.hass;
    document.body.appendChild(narrowEl);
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

  it("supports AP 6 house multi-room comparison, humidity % RH <-> g/m³ toggle, and opt-in thermal power curves", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const t0 = nowMs - 7_200_000;
    const t1 = nowMs - 3_600_000;

    const houseCompareMeta: ClimateHistoryMetaPayload = sampleMeta({
      scope: "house",
      unit_key: null,
      name: "Whole-house ventilation",
      profile: "",
      profile_label: "",
      supports_humidity: true,
      supports_co2: true,
      supports_voc: true,
      supports_hrv: true,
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
          profile: "ii_fc",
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
          profile: "ii_f",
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
          profile: "ii_fc_voc",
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

    // Pure logic verification for multi-room, thermal, and abs humidity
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
    expect(resolveYTickDecimals("humidity", [0, 4.5, 9], "abs")).toBe(1);
    expect(
      statisticsUnitsForMetric("thermal", houseCompareMeta, {
        "sensor.gw_hrv_power": { state: "0.42", attributes: { unit_of_measurement: "kW" } },
      }),
    ).toEqual({ power: "kW" });
    expect(
      resolveSeriesLiveValue(tempSeries[0], undefined, houseCompareMeta, "temp", "°C"),
    ).toEqual({ value: 21.6, unavailable: false });

    // Rendered house multi-room comparison card: single batched Recorder call + sorted tooltip + thermal tab
    const wsCalls: Array<Record<string, unknown>> = [];
    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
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
    });

    const el = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    Object.defineProperty(el, "clientWidth", { value: 760, configurable: true });
    el.setConfig({ scope: "house", default_metric: "temp", show_unit_selector: true });
    el.hass = {
      language: "en",
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);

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
    el.remove();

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
    const roomWsCalls: Array<Record<string, unknown>> = [];
    const roomEl = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    Object.defineProperty(roomEl, "clientWidth", { value: 760, configurable: true });
    roomEl.setConfig({ unit: "slave_2", default_metric: "humidity" });
    roomEl.hass = {
      language: "en",
      callWS: vi.fn(async (msg: Record<string, unknown>) => {
        roomWsCalls.push(msg);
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
      }) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(roomEl);
    await vi.waitFor(() => {
      expect(roomEl.shadowRoot?.querySelector(".mc-hum-mode")).not.toBeNull();
    });
    // Thermal tab is NOT rendered when thermal entities are disabled.
    expect(roomEl.shadowRoot?.getElementById("mc-tab-thermal")).toBeNull();
    // RH mode shows humidity starting-point threshold badge.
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
  });

  it("handles A->B->A fetch races, abs-only humidity, hidden-series crosshair deltas, fractional Y ticks, duplicate tab bounds, and >8 rooms", async () => {
    // M4: Fractional Y-axis ticks for kW and m³/min stay evenly spaced and formatted with real decimals.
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
    expect(resolveYTickDecimals("thermal", kwDomain.ticks)).toBe(2);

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
    expect(resolveYTickDecimals("airflow", m3MinDomain.ticks)).toBe(2);

    // Minor #11: > 8 rooms assign distinct secondary dash patterns so rooms 9-16 don't collide with rooms 1-8.
    const thirteenUnits = Array.from({ length: 13 }, (_, idx) => ({
      key: `slave_${idx + 2}`,
      name: `Room ${idx + 1}`,
      profile: "ii_fc",
      available: true,
      entities: { extract_air_temperature: `sensor.r${idx + 1}_temp` },
      live: { extract_air_temperature: 20 + idx * 0.2 },
    }));
    const manyMeta = sampleMeta({
      scope: "house",
      unit_key: null,
      compare_units: thirteenUnits,
    });
    const manySeries = seriesForMetric("temp", manyMeta);
    expect(manySeries).toHaveLength(13);
    expect(manySeries[0].dash).toBeUndefined();
    expect(manySeries[8].dash).toBe("5 3");
    expect(manySeries[4].dash).toBe("6 3");
    expect(manySeries[12].dash).toBe("2 2 6 2");

    // M2: abs-only humidity tab (RH disabled) auto-selects g/m³ and hides % RH / g/m³ switch.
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

    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const t0 = nowMs - 3_600_000;
    const t1 = nowMs - 1_800_000;
    const absFetchedIds: string[][] = [];
    const absEl = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    Object.defineProperty(absEl, "clientWidth", { value: 760, configurable: true });
    absEl.setConfig({ unit: "slave_2", default_metric: "humidity" });
    absEl.hass = {
      language: "en",
      callWS: vi.fn(async (msg: Record<string, unknown>) => {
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
      }) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(absEl);
    await vi.waitFor(() => {
      expect(absEl.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("g/m³");
    });
    expect(absEl.shadowRoot?.querySelector(".mc-hum-mode")).toBeNull();
    expect(absFetchedIds[0]).toEqual(["sensor.living_abs_ext", "sensor.living_abs_sup"]);

    // M3: Hiding supply abs humidity suppresses Supply vs. room delta in hover tooltip.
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
    absEl.remove();

    // M1: Rapid A -> B -> A metric bounce & 24h -> 7d -> 24h range bounce cancel in-flight stale requests.
    let resolveTempFetch!: (val: Record<string, unknown>) => void;
    let resolveStatsFetch!: (val: Record<string, unknown>) => void;
    const raceEl = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    Object.defineProperty(raceEl, "clientWidth", { value: 760, configurable: true });
    raceEl.setConfig({ unit: "slave_2", default_metric: "airflow" });
    raceEl.hass = {
      language: "en",
      callWS: vi.fn((msg: Record<string, unknown>) => {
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
      }) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(raceEl);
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

    // M3: Hide extract airflow on 24h -> Balance delta disappears; switch to 7d with 1 visible series -> Min/Max shown.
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

    // Now switch to 7d statistics and resolve with min/max envelope while only 1 series is visible.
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
    raceEl.remove();

    // Minor #10: Multi-room tab live summary collapses equal rounded bounds (87.1 & 87.4 -> "87%", never "87–87%").
    const dupBoundsMeta = sampleMeta({
      scope: "house",
      unit_key: null,
      entities: {},
      live: {},
      compare_units: [
        {
          key: "slave_2",
          name: "Living",
          profile: "ii_fc",
          available: true,
          entities: { heat_recovery_efficiency: "sensor.living_hrv" },
          live: { heat_recovery_efficiency: 87.1 },
        },
        {
          key: "slave_3",
          name: "Bedroom",
          profile: "ii_fc",
          available: true,
          entities: { heat_recovery_efficiency: "sensor.bed_hrv" },
          live: { heat_recovery_efficiency: 87.4 },
        },
      ],
    });
    const dupEl = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    Object.defineProperty(dupEl, "clientWidth", { value: 760, configurable: true });
    dupEl.setConfig({ scope: "house", default_metric: "hrv" });
    dupEl.hass = {
      language: "en",
      callWS: vi.fn(async (msg: Record<string, unknown>) =>
        msg.type === "meltem_ventilation/climate_history_meta" ? dupBoundsMeta : {},
      ) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(dupEl);
    await vi.waitFor(() => {
      expect(dupEl.shadowRoot?.querySelector(".mc-single-live")?.textContent).toContain("87%");
    });
    expect(dupEl.shadowRoot?.querySelector(".mc-single-live")?.textContent).not.toContain("87–87");
    dupEl.remove();

    // M14 & Nit #4: Legend renders inline SVG swatches with distinct real stroke-dasharray values per room and includes live values in aria-label.
    const eightRoomsMeta = sampleMeta({
      scope: "house",
      unit_key: null,
      entities: {},
      live: {},
      compare_units: Array.from({ length: 8 }, (_, idx) => ({
        key: `slave_${idx + 2}`,
        name: `Room ${idx + 1}`,
        profile: "ii_fc" as const,
        available: true,
        entities: { extract_air_temperature: `sensor.r${idx + 1}_t` },
        live: { extract_air_temperature: 20 + idx * 0.5 },
      })),
    });
    const legEl = document.createElement("mv-test-climate-chart-card") as MeltemClimateChartCard;
    Object.defineProperty(legEl, "clientWidth", { value: 760, configurable: true });
    legEl.setConfig({ scope: "house", default_metric: "temp" });
    legEl.hass = {
      language: "en",
      callWS: vi.fn(async (msg: Record<string, unknown>) => {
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
      }) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(legEl);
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
    legEl.remove();
  });
});
