import { describe, expect, it, vi } from "vitest";

import { createChartTextHelper } from "../src/cards/climate_chart/climate-chart-chrome.ts";
import {
  type ChartPoint,
  type ChartSeriesDescriptor,
  seriesForMetric,
} from "../src/cards/climate_chart/climate-chart-logic.ts";
import {
  computePlotGeometry,
  type PlotGeometry,
  type PlotGeometryInput,
  type RenderChartPlotOptions,
  renderChartPlot,
  visibleSeriesFor,
} from "../src/cards/climate_chart/climate-chart-plot.ts";
import type { ChartScrubController } from "../src/cards/climate_chart/climate-chart-scrub.ts";
import { mountTemplate, mustQuery, queryAll } from "./helpers/climate_chart.ts";
import {
  makeClimateCompareUnit,
  makeHouseClimateHistoryMeta,
  makeClimateHistoryMeta as sampleMeta,
  TEST_NOW_MS,
} from "./helpers/fixtures.ts";

describe("climate-chart-plot helpers", () => {
  type ScrubDouble = ChartScrubController & {
    clear: ReturnType<typeof vi.fn>;
    handlePointerDown: ReturnType<typeof vi.fn>;
    handlePointerMove: ReturnType<typeof vi.fn>;
    handlePointerUp: ReturnType<typeof vi.fn>;
    handlePointerLeave: ReturnType<typeof vi.fn>;
    handlePointerCancel: ReturnType<typeof vi.fn>;
    handleBlur: ReturnType<typeof vi.fn>;
    handlePlotKeydown: ReturnType<typeof vi.fn>;
  };

  function makeScrubDouble(
    overrides: Partial<{
      hoverIdx: number | null;
      hoverTimeMs: number | null;
      hoverPinnedByTouch: boolean;
      hoverAnnounceLive: boolean;
    }> = {},
  ): ScrubDouble {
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
    } as unknown as ScrubDouble;
  }

  function makeGeomInput(overrides: Partial<PlotGeometryInput> = {}): PlotGeometryInput {
    const meta = overrides.meta ?? sampleMeta();
    const renderMetric = overrides.renderMetric ?? "airflow";
    const renderHumidityMode = overrides.renderHumidityMode ?? "rh";
    const endMs = TEST_NOW_MS;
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
    const endMs = TEST_NOW_MS;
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
    const skelHost = mountTemplate(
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
    const endMs = TEST_NOW_MS;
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
    const unsafeHostA = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          svgUid: Number.NaN,
          activeSeries: customSeries,
          geom: unsafeGeom,
        }),
      ),
    );
    const unsafeHostB = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          svgUid: -5,
          activeSeries: customSeries,
          geom: unsafeGeom,
        }),
      ),
    );
    const gradsA = queryAll(unsafeHostA, "svg.mc-plot-svg linearGradient").map((g) => g.id);
    const gradsB = queryAll(unsafeHostB, "svg.mc-plot-svg linearGradient").map((g) => g.id);
    expect(gradsA).toHaveLength(2);
    expect(gradsA[0]).toMatch(/^mc-grad-area-\d+-0-room_Living-1-A$/);
    expect(gradsA[1]).toMatch(/^mc-grad-area-\d+-1-series$/);
    expect(gradsA[0]).not.toBe(gradsB[0]);
    const areaFills = queryAll(unsafeHostA, 'svg.mc-plot-svg path[stroke="none"]')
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
    const noDefsHost = mountTemplate(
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
    const co2Host = mountTemplate(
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
    const blankRoomHost = mountTemplate(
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
    const xLbls = queryAll(blankRoomHost, ".mc-x-lbl");
    expect(xLbls[0].hasAttribute("style")).toBe(false);
    expect(xLbls[1].getAttribute("style")).toContain("left:50.00%");
    expect(xLbls[2].hasAttribute("style")).toBe(false);
    expect(blankRoomHost.querySelector(".mc-plot-wrap")?.getAttribute("aria-label")).toContain(
      "Ventilation & climate history",
    );
    expect(blankRoomHost.querySelector(".mc-plot-wrap")?.getAttribute("aria-label")).not.toContain(
      "ranging from",
    );

    const blankHouseCompareHost = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: makeHouseClimateHistoryMeta({
            name: " ",
            compare_units: [
              makeClimateCompareUnit({
                key: "slave_2",
                name: "Living",
                entities: { co2_extract_air: "sensor.living_co2" },
                live: { co2_extract_air: 700 },
              }),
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

    const blankHousePlainHost = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: makeHouseClimateHistoryMeta({ name: "", compare_units: [] }),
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
    const endMs = TEST_NOW_MS;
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
    const dockHost = mountTemplate(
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
    expect(dockHost.querySelector(".mc-scrub-dock.is-pinned")).not.toBeNull();
    expect(dockHost.querySelector(".mc-dot-marker")?.getAttribute("aria-hidden")).toBe("true");
    expect(dockHost.querySelector(".mc-tt-dot")?.getAttribute("aria-hidden")).toBe("true");
    expect(dockHost.querySelectorAll('.mc-scrub-avg-tag > span[aria-hidden="true"]')).toHaveLength(
      2,
    );
    const srLive = dockHost.querySelector('.mv-sr-only[aria-live="polite"]')?.textContent ?? "";
    expect(srLive).toContain("(Hourly avg)");
    expect(srLive).toContain("Min–max:");

    const plotWrap = mustQuery(dockHost, ".mc-plot-wrap");
    const dismissBtn = mustQuery<HTMLButtonElement>(dockHost, ".mc-scrub-dismiss");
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
    dockHost.remove();

    // 30d daily average tag + mismatched point timestamp suppresses Min–max cleanly.
    const stats30dGeom: PlotGeometry = {
      ...stats7dGeom,
      anchorPoints: [{ t: startMs + 1234, v: 760 }],
    };
    const dailyHost = mountTemplate(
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
    const multiMeta = makeHouseClimateHistoryMeta({
      entities: {},
      live: {},
      compare_units: [
        makeClimateCompareUnit({
          key: "u1",
          name: "Room A",
          entities: { extract_air_temperature: "sensor.a" },
        }),
        makeClimateCompareUnit({
          key: "u2",
          name: "Room B",
          entities: { extract_air_temperature: "sensor.b" },
        }),
        makeClimateCompareUnit({
          key: "u3",
          name: "Room C",
          entities: { extract_air_temperature: "sensor.c" },
        }),
      ],
    });
    const multiSeries = seriesForMetric("temp", multiMeta, "rh", "rooms");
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
    const multiPartialHost = mountTemplate(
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
    const multiNames = queryAll(multiPartialHost, ".mc-tt-name").map((n) => n.textContent?.trim());
    expect(multiNames[0]).toBe("Room B");
    expect(multiPartialHost.querySelector(".mc-tt-meta")).toBeNull();
    expect(multiPartialHost.querySelectorAll(".mc-dot-marker")).toHaveLength(1);
    expect(multiPartialHost.querySelector(".mc-dot-marker")?.getAttribute("aria-hidden")).toBe(
      "true",
    );

    // At index 1 (endMs) with room_u2 present and room_u3 missing from effectiveMap, Room A (21) & Room B (22) sort ahead of Room C (null) with Spread.
    const multiMixedHost = mountTemplate(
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
    expect(queryAll(multiMixedHost, ".mc-tt-name").map((n) => n.textContent?.trim())).toEqual([
      "Room B",
      "Room A",
      "Room C",
    ]);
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
    const coolHoverHost = mountTemplate(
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
    const badAnchorHost = mountTemplate(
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
    const endMs = TEST_NOW_MS;
    const startMs = endMs - 6 * 3_600_000;

    // Dense 5-room multi-metric house chart triggers .is-dense-legend; all-hidden hiddenSeries syncs with visibleSeriesFor fallback.
    const fiveRoomMeta = makeHouseClimateHistoryMeta({
      entities: { supply_air_flow: "sensor.gw_sup" },
      live: { supply_air_flow: 120 },
      compare_units: Array.from({ length: 5 }, (_, idx) =>
        makeClimateCompareUnit({
          key: `u${idx + 1}`,
          name: `Room ${idx + 1}`,
          entities: { extract_air_temperature: `sensor.r${idx + 1}_t` },
          live: { extract_air_temperature: idx === 0 ? 1e308 : 20 + idx },
        }),
      ),
    });
    const fiveSeries = seriesForMetric("temp", fiveRoomMeta, "rh", "rooms");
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
    const denseHost = mountTemplate(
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
    const denseLegend = denseHost.querySelector(".mc-legend.is-dense-legend");
    expect(denseLegend).not.toBeNull();
    expect(denseLegend?.getAttribute("role")).toBe("group");
    expect(denseLegend?.getAttribute("aria-label")).toBe("Toggle Temperature series");
    const denseBtns = queryAll<HTMLButtonElement>(denseHost, "button.mc-leg-btn");
    expect(denseBtns).toHaveLength(5);
    // Fallback showed all 5 series -> NONE of the buttons may show .is-hidden!
    expect(denseBtns.every((b) => !b.classList.contains("is-hidden"))).toBe(true);
    expect(denseBtns.every((b) => b.getAttribute("aria-pressed") === "true")).toBe(true);
    // Room 1's 1e308 °C -> °F overflow is omitted cleanly (no dangling "—"), and visible text is the accessible name.
    expect(denseBtns[0].querySelector(".mc-leg-val")).toBeNull();
    expect(denseBtns[0].hasAttribute("aria-label")).toBe(false);
    expect(denseBtns[0].textContent?.trim()).toBe("Room 1");
    denseBtns[0].click();
    expect(onToggle).toHaveBeenCalledWith("room_u1");

    // 4-room abs-humidity-only comparison with 2 metrics triggers .is-multi-series.
    const fourAbsMeta = makeHouseClimateHistoryMeta({
      entities: { supply_air_flow: "sensor.gw_sup" },
      live: { supply_air_flow: 100 },
      compare_units: Array.from({ length: 4 }, (_, idx) =>
        makeClimateCompareUnit({
          key: `u${idx + 1}`,
          name: `Room ${idx + 1}`,
          entities: { absolute_humidity_extract_air: `sensor.r${idx + 1}_abs` },
          live: { absolute_humidity_extract_air: 8 + idx * 0.5 },
        }),
      ),
    });
    const absSeries = seriesForMetric("humidity", fourAbsMeta, "abs");
    const absHost = mountTemplate(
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
    const humHost = mountTemplate(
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
    const humLegend = humHost.querySelector(".mc-legend");
    expect(humLegend?.className.trim()).toBe("mc-legend");
    expect(humLegend?.getAttribute("role")).toBe("group");
    expect(humLegend?.getAttribute("aria-label")).toBe("Humidity");
    expect(humHost.querySelector(".mc-leg-item .mc-leg-val")).toBeNull();
    const humTip = humHost.querySelector(".mc-legend mv-tooltip");
    expect(humTip?.getAttribute("text")).toContain("currently not active");
    expect(humTip?.getAttribute("label")).toBe("Info about humidity starting point");

    // Single-series metric without threshold or band (e.g. 24h HRV or exhaust-only temp) omits the redundant legend row.
    const hrvMeta = sampleMeta({
      entities: {
        supply_air_flow: "sensor.living_supply_flow",
        heat_recovery_efficiency: "sensor.living_hrv",
      },
      live: { supply_air_flow: 40, heat_recovery_efficiency: 86 },
    });
    const hrvSeries = seriesForMetric("hrv", hrvMeta);
    const hrvGeom = computePlotGeometry(
      makeGeomInput({
        meta: hrvMeta,
        renderMetric: "hrv",
        seriesMetric: "hrv",
        displayUnit: "%",
        activeSeries: hrvSeries,
        seriesMap: {
          heat_recovery_efficiency: [
            { t: startMs, v: 85 },
            { t: endMs, v: 87 },
          ],
        },
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    const hrvHost = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: hrvMeta,
          renderMetric: "hrv",
          displayUnit: "%",
          activeSeries: hrvSeries,
          geom: hrvGeom,
          text: en,
        }),
      ),
    );
    expect(hrvHost.querySelector(".mc-legend")).toBeNull();

    // Exhaust-only temp plot labels its accessible name with Exhaust / Fortluft and omits the single-series legend on 24h.
    const exhaustOnlyMeta = sampleMeta({
      name: "Bath",
      entities: {
        supply_air_flow: "sensor.bath_supply_flow",
        exhaust_temperature: "sensor.bath_exhaust_temp",
      },
      live: { supply_air_flow: 30, exhaust_temperature: 11.4 },
    });
    const exhaustSeries = seriesForMetric("temp", exhaustOnlyMeta);
    const exhaustGeom = computePlotGeometry(
      makeGeomInput({
        meta: exhaustOnlyMeta,
        renderMetric: "temp",
        seriesMetric: "temp",
        displayUnit: "°C",
        activeSeries: exhaustSeries,
        seriesMap: {
          exhaust_temperature: [
            { t: startMs, v: 10.5 },
            { t: endMs, v: 11.4 },
          ],
        },
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    const exhaustHost = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: exhaustOnlyMeta,
          renderMetric: "temp",
          displayUnit: "°C",
          activeSeries: exhaustSeries,
          geom: exhaustGeom,
          text: en,
        }),
      ),
    );
    expect(exhaustHost.querySelector(".mc-legend")).toBeNull();
    expect(exhaustHost.querySelector(".mc-plot-wrap")?.getAttribute("aria-label")).toContain(
      "Bath — Exhaust history",
    );
  });

  it("renderChartPlot renders whole-house temperature summary band, named min/max hover, ΔT fallback, outdoor-pinned Rooms hover, and excluded-sensor hints", () => {
    const en = createChartTextHelper("en");
    const startMs = Date.parse("2026-12-22T06:00:00Z");
    const endMs = Date.parse("2026-12-22T12:00:00Z");
    const houseTempMeta = makeHouseClimateHistoryMeta({
      available_units: [
        { key: "u1", name: "Living Room", available: true },
        { key: "u2", name: "Bedroom", available: true },
        { key: "u3", name: "Hallway", available: true },
      ],
      compare_units: [
        makeClimateCompareUnit({
          key: "u1",
          name: "Living Room",
          entities: {
            extract_air_temperature: "sensor.u1_ext",
            supply_air_temperature: "sensor.u1_sup",
            outdoor_air_temperature: "sensor.u1_out",
          },
          live: {
            extract_air_temperature: 22.4,
            supply_air_temperature: 19.8,
            outdoor_air_temperature: 7.4,
          },
        }),
        makeClimateCompareUnit({
          key: "u2",
          name: "Bedroom",
          entities: {
            extract_air_temperature: "sensor.u2_ext",
            supply_air_temperature: "sensor.u2_sup",
            outdoor_air_temperature: "sensor.u2_out",
          },
          live: {
            extract_air_temperature: 19.2,
            supply_air_temperature: 17.6,
            outdoor_air_temperature: 7.2,
          },
        }),
      ],
    });

    const summarySeries = seriesForMetric("temp", houseTempMeta, "rh", "summary");
    const rawMap: Record<string, ChartPoint[]> = {
      room_u1: [
        { t: startMs, v: 21.6 },
        { t: endMs, v: 22.4 },
      ],
      room_u2: [
        { t: startMs, v: 18.8 },
        { t: endMs, v: 19.2 },
      ],
      supply_u1: [
        { t: startMs, v: 19.0 },
        { t: endMs, v: 19.8 },
      ],
      supply_u2: [
        { t: startMs, v: 17.0 },
        { t: endMs, v: 17.6 },
      ],
      outdoor_u1: [
        { t: startMs, v: 5.0 },
        { t: endMs, v: 7.4 },
      ],
      outdoor_u2: [
        { t: startMs, v: 4.8 },
        { t: endMs, v: 7.2 },
      ],
    };

    const summaryGeom = computePlotGeometry(
      makeGeomInput({
        meta: houseTempMeta,
        renderMetric: "temp",
        seriesMetric: "temp",
        displayUnit: "°C",
        activeSeries: summarySeries,
        seriesMap: rawMap,
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    expect(summaryGeom.showHouseRoomBand).toBe(true);
    expect(summaryGeom.showMinMaxEnv).toBe(false);
    expect(summaryGeom.minMaxPath).toContain("Z");

    // Hover in Summary mode shows semantic order (Room avg, Supply avg, Outdoor) and named coolest/warmest rooms.
    const summaryHost = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: houseTempMeta,
          renderMetric: "temp",
          displayUnit: "°C",
          activeSeries: summarySeries,
          geom: summaryGeom,
          scrub: makeScrubDouble({ hoverIdx: 1 }),
          text: en,
        }),
      ),
    );
    expect(queryAll(summaryHost, ".mc-tt-name").map((n) => n.textContent?.trim())).toEqual([
      "Room avg",
      "Supply avg",
      "Outdoor",
    ]);
    expect(summaryHost.querySelector(".mc-tt-meta")?.textContent?.trim()).toBe(
      "19.2\u00a0°C (Bedroom) – 22.4\u00a0°C (Living Room)",
    );
    expect(summaryHost.querySelector(".mc-legend")?.textContent).toContain("Room range");
    expect(summaryHost.querySelector(".mc-legend")?.textContent).toContain("19.2–22.4\u00a0°C");
    // Excluded plain-unit hint is folded into the toolbar room-count tooltip rather than a plot footer.
    expect(summaryHost.querySelector(".mc-sensor-hint")).toBeNull();

    // Hiding Room avg in Summary mode hides the room band and surfaces ΔT gain on hover (Supply vs Outdoor).
    const noAvgGeom = computePlotGeometry(
      makeGeomInput({
        meta: houseTempMeta,
        renderMetric: "temp",
        seriesMetric: "temp",
        displayUnit: "°C",
        activeSeries: summarySeries,
        hiddenSeries: ["house_temp_avg"],
        seriesMap: rawMap,
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    expect(noAvgGeom.showHouseRoomBand).toBe(false);
    const noAvgHost = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: houseTempMeta,
          renderMetric: "temp",
          displayUnit: "°C",
          activeSeries: summarySeries,
          hiddenSeries: ["house_temp_avg"],
          geom: noAvgGeom,
          scrub: makeScrubDouble({ hoverIdx: 1 }),
          text: en,
        }),
      ),
    );
    expect(noAvgHost.querySelector(".mc-tt-meta")?.textContent).toContain("Temp. gain (ΔT)");

    // Rooms mode with Outdoor toggled on: sorts rooms descending, pins Outdoor at bottom, and computes Spread strictly across rooms.
    const roomsSeries = seriesForMetric("temp", houseTempMeta, "rh", "rooms");
    const roomsGeom = computePlotGeometry(
      makeGeomInput({
        meta: houseTempMeta,
        renderMetric: "temp",
        seriesMetric: "temp",
        displayUnit: "°C",
        activeSeries: roomsSeries,
        seriesMap: rawMap,
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    const roomsHost = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: houseTempMeta,
          renderMetric: "temp",
          displayUnit: "°C",
          activeSeries: roomsSeries,
          geom: roomsGeom,
          scrub: makeScrubDouble({ hoverIdx: 1 }),
          text: en,
        }),
      ),
    );
    expect(queryAll(roomsHost, ".mc-tt-name").map((n) => n.textContent?.trim())).toEqual([
      "Living Room",
      "Bedroom",
      "Outdoor",
    ]);
    // Indoor spread = 22.4 - 19.2 = 3.2 °C (NOT 15.1 °C including Outdoor!).
    expect(roomsHost.querySelector(".mc-tt-meta")?.textContent?.trim()).toBe("Spread: 3.2\u00a0°C");

    // Equal rounded room temperatures (19.99 vs 20.04 -> both "20.0 °C") skip redundant named range and fall through to ΔT.
    const equalRoundedGeom = computePlotGeometry(
      makeGeomInput({
        meta: houseTempMeta,
        renderMetric: "temp",
        seriesMetric: "temp",
        displayUnit: "°C",
        activeSeries: summarySeries,
        seriesMap: {
          room_u1: [
            { t: startMs, v: 20.04 },
            { t: endMs, v: 20.04 },
          ],
          room_u2: [
            { t: startMs, v: 19.99 },
            { t: endMs, v: 19.99 },
          ],
          supply_u1: [
            { t: startMs, v: 18.0 },
            { t: endMs, v: 18.0 },
          ],
          outdoor_u1: [
            { t: startMs, v: 6.0 },
            { t: endMs, v: 6.0 },
          ],
        },
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    const equalRoundedHost = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: houseTempMeta,
          renderMetric: "temp",
          displayUnit: "°C",
          activeSeries: summarySeries,
          geom: equalRoundedGeom,
          scrub: makeScrubDouble({ hoverIdx: 1 }),
          text: en,
        }),
      ),
    );
    expect(equalRoundedHost.querySelector(".mc-tt-meta")?.textContent).toContain("Temp. gain (ΔT)");

    // 7d isolated room in Rooms mode preserves hourly Min–max hover readout and legend swatch.
    const isolatedRoomGeom = computePlotGeometry(
      makeGeomInput({
        meta: houseTempMeta,
        renderMetric: "temp",
        seriesMetric: "temp",
        seriesRange: "7d",
        displayUnit: "°C",
        activeSeries: roomsSeries,
        hiddenSeries: ["room_u2", "house_outdoor_temp"],
        seriesMap: {
          room_u1: [
            { t: startMs, v: 21.0, min: 20.1, max: 21.9 },
            { t: endMs, v: 22.0, min: 21.2, max: 22.8 },
          ],
          room_u2: [
            { t: startMs, v: 19.0, min: 18.5, max: 19.5 },
            { t: endMs, v: 19.5, min: 19.0, max: 20.0 },
          ],
        },
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    expect(isolatedRoomGeom.showMinMaxEnv).toBe(true);
    const isolatedRoomHost = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: houseTempMeta,
          renderMetric: "temp",
          seriesRange: "7d",
          displayUnit: "°C",
          activeSeries: roomsSeries,
          hiddenSeries: ["room_u2", "house_outdoor_temp"],
          geom: isolatedRoomGeom,
          scrub: makeScrubDouble({ hoverIdx: 1 }),
          text: en,
        }),
      ),
    );
    expect(isolatedRoomHost.querySelector(".mc-tt-meta")?.textContent).toBe(
      "Min–max: 21.2\u00a0°C – 22.8\u00a0°C",
    );
    expect(isolatedRoomHost.querySelector(".mc-legend")?.textContent).toContain("Hourly min–max");
  });

  it("handles house airflow direct room series live tail, status band tooltips, exhaust-only room spread, and DIN badge top/bottom clamping", () => {
    const en = createChartTextHelper("en");
    const endMs = TEST_NOW_MS;
    const startMs = endMs - 24 * 3_600_000;

    // 1) House airflow rooms view with pre-combined `room_<key>` series (no `room_supply_`/`room_extract_`) appends live tail.
    const houseFlowMeta = makeHouseClimateHistoryMeta({
      compare_units: [
        makeClimateCompareUnit({
          key: "u1",
          name: "Living",
          entities: { supply_air_flow: "sensor.u1_sup" },
          live: { supply_air_flow: 42 },
        }),
        makeClimateCompareUnit({
          key: "u2",
          name: "Bath",
          entities: { extract_air_flow: "sensor.u2_ext" },
          live: { extract_air_flow: 30 },
        }),
      ],
    });
    const flowRoomsSeries = seriesForMetric("airflow", houseFlowMeta, "rh", "summary", "rooms");
    const directFlowGeom = computePlotGeometry(
      makeGeomInput({
        meta: houseFlowMeta,
        renderMetric: "airflow",
        seriesMetric: "airflow",
        renderHouseAirflowMode: "rooms",
        seriesHouseAirflowMode: "rooms",
        activeSeries: flowRoomsSeries,
        seriesMap: {
          room_u1: [
            { t: startMs + 3_600_000, v: 35 },
            { t: endMs - 1_800_000, v: 40 },
          ],
          room_u2: [
            { t: startMs + 3_600_000, v: 25 },
            { t: endMs - 1_800_000, v: 28 },
          ],
        },
        states: {
          "sensor.u1_sup": { state: "55" },
          "sensor.u2_ext": { state: "32" },
        },
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
        windowEndMs: endMs,
        serverNowMs: endMs,
      }),
    );
    expect(directFlowGeom.effectiveMap.room_u1.at(-1)?.v).toBe(55);
    expect(directFlowGeom.effectiveMap.room_u2.at(-1)?.v).toBe(32);

    // 2) Active status bands in tooltip combine with airflow balance and also render standalone when only one series is visible.
    const unitFlowMeta = sampleMeta();
    const unitFlowSeries = seriesForMetric("airflow", unitFlowMeta);
    const statusBands = [
      { kind: "intensive" as const, startMs, endMs },
      { kind: "cross_vent" as const, startMs, endMs },
    ];
    const unitFlowGeom = computePlotGeometry(
      makeGeomInput({
        meta: unitFlowMeta,
        renderMetric: "airflow",
        seriesMetric: "airflow",
        activeSeries: unitFlowSeries,
        statusBands,
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    const bandWithBalanceHost = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: unitFlowMeta,
          renderMetric: "airflow",
          activeSeries: unitFlowSeries,
          geom: unitFlowGeom,
          scrub: makeScrubDouble({ hoverIdx: 1 }),
          text: en,
        }),
      ),
    );
    expect(bandWithBalanceHost.querySelector(".mc-tt-meta")?.textContent).toContain("Balance:");
    expect(bandWithBalanceHost.querySelector(".mc-tt-meta")?.textContent).toContain("Intensive");

    const singleSeriesOnly = unitFlowSeries.slice(0, 1);
    const singleSeriesGeom = computePlotGeometry(
      makeGeomInput({
        meta: unitFlowMeta,
        renderMetric: "airflow",
        seriesMetric: "airflow",
        activeSeries: singleSeriesOnly,
        statusBands,
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    const bandStandaloneHost = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: unitFlowMeta,
          renderMetric: "airflow",
          activeSeries: singleSeriesOnly,
          geom: singleSeriesGeom,
          scrub: makeScrubDouble({ hoverIdx: 1 }),
          text: en,
        }),
      ),
    );
    expect(bandStandaloneHost.querySelector(".mc-tt-meta")?.textContent).toContain("Intensive");
    expect(bandStandaloneHost.querySelector(".mc-tt-meta")?.textContent).not.toContain("Balance:");

    // 3) Exhaust-only house temperature view: summary avg shows named room range; hiding avg falls back to visible room spread.
    const exhaustHouseMeta = makeHouseClimateHistoryMeta({
      entities: {},
      live: {},
      compare_units: [
        makeClimateCompareUnit({
          key: "e1",
          name: "Room A",
          entities: { exhaust_temperature: "sensor.e1_exh" },
          live: { exhaust_temperature: 21.5 },
        }),
        makeClimateCompareUnit({
          key: "e2",
          name: "Room B",
          entities: { exhaust_temperature: "sensor.e2_exh" },
          live: { exhaust_temperature: 18.5 },
        }),
      ],
    });
    const exhSummarySeries = seriesForMetric("temp", exhaustHouseMeta, "rh", "summary");
    const exhMap = {
      room_e1: [
        { t: startMs, v: 21.0 },
        { t: endMs, v: 21.5 },
      ],
      room_e2: [
        { t: startMs, v: 18.0 },
        { t: endMs, v: 18.5 },
      ],
    };
    const exhSummaryGeom = computePlotGeometry(
      makeGeomInput({
        meta: exhaustHouseMeta,
        renderMetric: "temp",
        seriesMetric: "temp",
        displayUnit: "°C",
        activeSeries: exhSummarySeries,
        seriesMap: exhMap,
        seriesWindowStartMs: startMs,
        seriesWindowEndMs: endMs,
      }),
    );
    const exhSummaryHost = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: exhaustHouseMeta,
          renderMetric: "temp",
          displayUnit: "°C",
          activeSeries: exhSummarySeries,
          geom: exhSummaryGeom,
          scrub: makeScrubDouble({ hoverIdx: 1 }),
          text: en,
        }),
      ),
    );
    expect(exhSummaryHost.querySelector(".mc-tt-meta")?.textContent).toContain("Room B");
    expect(exhSummaryHost.querySelector(".mc-tt-meta")?.textContent).toContain("Room A");

    // 4) DIN reference badges close together near the top and near the bottom clamp within [8%, 84%] with >= 14% gap.
    const topClampHost = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: unitFlowMeta,
          renderMetric: "airflow",
          activeSeries: unitFlowSeries,
          geom: {
            ...unitFlowGeom,
            dinRefLines: [
              { key: "fl", value: 98, y: 12 },
              { key: "nl", value: 99, y: 14 },
            ],
          },
          text: en,
        }),
      ),
    );
    const topBadges = queryAll<HTMLElement>(topClampHost, ".mc-din-badge");
    expect(topBadges).toHaveLength(2);
    expect(topBadges[0].getAttribute("style")).toContain("top:8.00%");
    expect(topBadges[1].getAttribute("style")).toContain("top:22.00%");

    const bottomClampHost = mountTemplate(
      renderChartPlot(
        makeRenderOptions({
          meta: unitFlowMeta,
          renderMetric: "airflow",
          activeSeries: unitFlowSeries,
          geom: {
            ...unitFlowGeom,
            dinRefLines: [
              { key: "fl", value: 2, y: 195 },
              { key: "nl", value: 4, y: 193 },
            ],
          },
          text: en,
        }),
      ),
    );
    const bottomBadges = queryAll<HTMLElement>(bottomClampHost, ".mc-din-badge");
    expect(bottomBadges).toHaveLength(2);
    expect(bottomBadges[0].getAttribute("style")).toContain("top:70.00%");
    expect(bottomBadges[1].getAttribute("style")).toContain("top:84.00%");
  });
});
