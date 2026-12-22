import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemClimateChartCard } from "../src/cards/climate_chart/climate-chart-card.ts";
import {
  availableMetricsForMeta,
  buildAreaPath,
  buildLinePath,
  buildMinMaxBandPath,
  buildTempGainPolygonPath,
  type ChartPoint,
  computeMultiSeriesBounds,
  computeMultiSeriesYDomain,
  downsampleSeries,
  findNearestPointIndex,
  formatAxisTime,
  formatChartValue,
  formatTooltipTime,
  isRecorderUnavailableError,
  mergeAnchorTimeline,
  parseFiniteState,
  parseHistorySeries,
  parseStatisticsSeries,
  resolveLiveEntityValue,
  resolveYTickDecimals,
  sampleSeriesAtTimestamp,
  seriesForMetric,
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
    supports_humidity: true,
    supports_co2: true,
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
        supports_hrv: false,
        available: true,
      },
    ],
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
    expect(hist.length).toBe(2);
    expect(hist[0].v).toBe(35);
    expect(parseHistorySeries(null, "sensor.a")).toEqual([]);
    expect(parseHistorySeries({}, "sensor.a")).toEqual([]);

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
    expect(parseStatisticsSeries(null, "sensor.a")).toEqual([]);

    const dense: ChartPoint[] = Array.from({ length: 400 }, (_, i) => ({
      t: i * 1000,
      v: i === 150 ? 99 : i === 250 ? 2 : 40,
    }));
    const down = downsampleSeries(dense, 20);
    expect(down.length).toBeLessThan(60);
    expect(down.some((p) => p.v === 99)).toBe(true);
    expect(down.some((p) => p.v === 2)).toBe(true);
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
    expect(computeMultiSeriesBounds({})).toBeNull();

    expect(sampleSeriesAtTimestamp([], 1500)).toBeNull();
    expect(sampleSeriesAtTimestamp(pts, 500)).toBe(500);
    expect(sampleSeriesAtTimestamp(pts, 2500)).toBe(700);
    expect(sampleSeriesAtTimestamp(pts, 4000)).toBe(900);
    expect(findNearestPointIndex([], 1500)).toBe(-1);
    expect(findNearestPointIndex(pts, 1800)).toBe(1);
    expect(findNearestPointIndex(pts, 1200)).toBe(0);

    expect(buildLinePath([], 1000, 3000, co2Dom)).toBe("");
    expect(buildLinePath(pts, 1000, 3000, co2Dom)).toContain("M0.00");
    expect(buildAreaPath(pts, 1000, 3000, co2Dom)).toContain("Z");
    expect(buildAreaPath(pts.slice(0, 1), 1000, 3000, co2Dom)).toBe("");
    expect(buildMinMaxBandPath(pts, 1000, 3000, co2Dom)).toContain("Z");
    expect(buildMinMaxBandPath([{ t: 1, v: 2 }], 0, 10, co2Dom)).toBe("");

    const tDom = computeMultiSeriesYDomain("temp", {
      sup: [
        { t: 1000, v: 19 },
        { t: 2000, v: 20 },
      ],
      out: [
        { t: 1000, v: 4 },
        { t: 2000, v: 5 },
      ],
    });
    expect(
      buildTempGainPolygonPath(
        [
          { t: 1000, v: 19 },
          { t: 2000, v: 20 },
        ],
        [
          { t: 1000, v: 4 },
          { t: 2000, v: 5 },
        ],
        1000,
        2000,
        tDom,
      ),
    ).toContain("Z");
    expect(buildTempGainPolygonPath([], [], 1000, 2000, tDom)).toBe("");

    expect(isRecorderUnavailableError({ code: "unknown_command" })).toBe(true);
    expect(isRecorderUnavailableError("Recorder not loaded")).toBe(true);
    expect(isRecorderUnavailableError("Network timeout")).toBe(false);
    expect(resolveYTickDecimals("temp", [10, 12.5, 15])).toBe(1);
    expect(resolveYTickDecimals("airflow", [0, 50, 100])).toBe(0);

    expect(formatChartValue("airflow", 40, "en")).toBe("40 m³/h");
    expect(formatChartValue("temp", 21.4, "de")).toBe("21,4 °C");
    expect(formatChartValue("co2", 815, "en")).toBe("815 ppm");
    expect(formatChartValue("humidity", 55, "de")).toBe("55 %");
    expect(formatChartValue("hrv", 87, "en")).toBe("87%");
    expect(formatChartValue("hrv", null, "en")).toBe("—");
    expect(formatAxisTime(Date.parse("2026-12-22T15:30:00Z"), "24h", "en")).toMatch(/\d{2}:\d{2}/);
    expect(formatAxisTime(Date.parse("2026-12-22T15:30:00Z"), "7d", "de")).toBeTruthy();
    expect(formatTooltipTime(Date.parse("2026-12-22T15:30:00Z"), "7d", "en")).toBeTruthy();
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
});
