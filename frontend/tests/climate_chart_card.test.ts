import { describe, expect, it, vi } from "vitest";

import { MeltemClimateChartCard } from "../src/cards/climate_chart/climate-chart-card.ts";
import type { ClimateHistoryMetaPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HassWebSocketMessage } from "../src/types.ts";
import { makeRect, mustQuery, queryAll } from "./helpers/climate_chart.ts";
import {
  makeHouseClimateHistoryMeta,
  makeClimateHistoryMeta as sampleMeta,
  TEST_NOW_MS,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  type Deferred,
  makeMockHass,
  makeSubHass,
  mockCallWS,
  mountCard,
} from "./helpers/hass.ts";

defineElementOnce("mv-test-climate-chart-card", MeltemClimateChartCard);

describe("MeltemClimateChartCard rendering & data loading", () => {
  it("renders multi-series airflow/temp/CO2 charts, supports 7d statistics, unit switching, and scrubbing", async () => {
    const t0 = TEST_NOW_MS - 3_600_000;
    const t1 = TEST_NOW_MS - 1_800_000;
    const wsCalls: Array<Readonly<HassWebSocketMessage>> = [];

    const callWS = mockCallWS(async (msg) => {
      wsCalls.push(msg);
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        if (msg.scope === "house") {
          return makeHouseClimateHistoryMeta({
            entities: {
              supply_air_flow: "sensor.gw_supply",
              extract_air_flow: "sensor.gw_extract",
            },
            live: { supply_air_flow: 80, extract_air_flow: 75 },
            compare_units: [],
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
    const plotWrap = mustQuery(el.shadowRoot, ".mc-plot-wrap");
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
    mustQuery<HTMLButtonElement>(el.shadowRoot, ".mv-icon-btn").click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_supply_flow"]);

    // Switch to HRV Temps tab -> renders shaded temperature gain polygon.
    const tabs = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-tab");
    tabs[1].click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-swatch-area")).not.toBeNull();
    });

    // Switch to CO2 tab & 7d range -> calls recorder/statistics_during_period & draws threshold line.
    tabs[2].click();
    await el.updateComplete;
    const rangeBtns = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-ranges .mv-seg-btn");
    rangeBtns[2].click();
    await vi.waitFor(() => {
      expect(wsCalls.some((c) => c.type === "recorder/statistics_during_period")).toBe(true);
      expect(el.shadowRoot?.textContent).toContain("800 ppm");
    });

    // Switch unit dropdown to whole house -> falls back to airflow tab.
    const sel = mustQuery<HTMLSelectElement>(el.shadowRoot, ".mc-unit-select");
    sel.value = "__house__";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".mc-tab")).toHaveLength(0);
    });

    // Switch dropdown back to specific room, exercise Humidity & HRV tabs + pointer scrubbing.
    const sel2 = mustQuery<HTMLSelectElement>(el.shadowRoot, ".mc-unit-select");
    sel2.value = "slave_2";
    sel2.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".mc-tab")).toHaveLength(5);
    });
    const roomTabs = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-tab");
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

    const wrap = mustQuery(el.shadowRoot, ".mc-plot-wrap");
    vi.spyOn(wrap, "getBoundingClientRect").mockReturnValue(makeRect(0, 400));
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
    const wrapCo2 = mustQuery(el.shadowRoot, ".mc-plot-wrap");
    wrapCo2.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-tt-meta")?.textContent).toContain("ppm");

    const nextHass = makeMockHass({ states: { "sensor.living_co2": { state: "910" } }, callWS });
    el.hass = nextHass;
    expect(el.hass).toBe(nextHass);
  });

  it("renders loading skeleton, initial meta error with retry, no-metrics state, and default config options", async () => {
    const metaDeferred = createDeferred<ClimateHistoryMetaPayload>();
    let mode: "pending" | "meta_err" | "no_metrics" = "pending";
    const callWS = mockCallWS(async (msg) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        if (mode === "pending") {
          return await metaDeferred.promise;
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
    metaDeferred.resolve(sampleMeta({ entities: {}, live: {} }));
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
    mustQuery<HTMLButtonElement>(el2.shadowRoot, ".mv-retry-btn").click();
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
    // With header visible, offline renders a single compact header chip (no body alert row).
    expect(el.shadowRoot?.querySelector(".mv-alert-row")).toBeNull();
    expect(
      el.shadowRoot?.querySelector(".mc-header-right .mv-chip.is-warn")?.textContent,
    ).toContain("Live pausiert");

    // Generic error + retry button recovers to empty plot.
    mode = "ws_error";
    const rangeBtns = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-ranges .mv-seg-btn");
    rangeBtns[0].click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    mode = "ok";
    mustQuery<HTMLButtonElement>(el.shadowRoot, ".mv-retry-btn").click();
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
    const plot = mustQuery(singleEl.shadowRoot, ".mc-plot-wrap");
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
    const deferredHistory: Array<Deferred<Record<string, unknown>>> = [];
    const callWS = mockCallWS(async (msg) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        return sampleMeta();
      }
      if (msg.type === "history/history_during_period") {
        const d = createDeferred<Record<string, unknown>>();
        deferredHistory.push(d);
        return await d.promise;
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
    deferredHistory[0].resolve({
      "sensor.living_supply_flow": [{ s: "10", lu: (TEST_NOW_MS - 3_600_000) / 1000 }],
    });
    await Promise.resolve();

    // Reconnect: must re-fetch rather than staying stuck empty!
    document.body.appendChild(el);
    await vi.waitFor(() => expect(deferredHistory).toHaveLength(2));
    deferredHistory[1].resolve({
      "sensor.living_supply_flow": [
        { s: "40", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "45", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
      ],
      "sensor.living_extract_flow": [
        { s: "40", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "45", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
      ],
    });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });

    // Out-of-order response race: switch to 6h, return to 24h, then switch to temp; slow 6h reply resolves AFTER temp.
    const rangeBtns = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-ranges .mv-seg-btn");
    rangeBtns[0].click(); // 6h -> deferredHistory[2]
    await vi.waitFor(() => expect(deferredHistory).toHaveLength(3));
    rangeBtns[1].click(); // 24h restores cached airflow key without a new fetch
    const tabs = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-tab");
    tabs[1].click(); // temp 24h -> deferredHistory[3]
    await vi.waitFor(() => expect(deferredHistory).toHaveLength(4));

    // Resolve temp (latest) FIRST, then stale airflow 6h SECOND.
    deferredHistory[3].resolve({
      "sensor.living_extract_temp": [
        { s: "21.5", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "22.0", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
      ],
    });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent).toBe("°C");
    });
    deferredHistory[2].resolve({
      "sensor.living_supply_flow": [{ s: "99", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
    });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent).toBe("°C");
    expect(el.shadowRoot?.querySelector(".mc-span-text")?.textContent).toContain("°C");
  });

  it("keeps select value, shows loading state, clears stale errors, and surfaces post-load WS errors on unit switch", async () => {
    const pendingMeta: Array<Deferred<ClimateHistoryMetaPayload>> = [];
    let switchMode: "ok" | "defer" | "fail" = "ok";

    const callWS = mockCallWS(async (msg) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        if (msg.unit === "slave_3") {
          if (switchMode === "defer") {
            const d = createDeferred<ClimateHistoryMetaPayload>();
            pendingMeta.push(d);
            return await d.promise;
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
        "sensor.living_supply_flow": [{ s: "40", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
        "sensor.bath_supply_flow": [{ s: "30", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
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
    const sel = mustQuery<HTMLSelectElement>(el.shadowRoot, ".mc-unit-select");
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
    expect(pendingMeta).toHaveLength(1);
    pendingMeta[0].reject(new Error("Slave 3 metadata failed"));
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Slave 3 metadata failed",
      );
    });
    expect(sel.value).toBe("slave_3");
    expect(el.shadowRoot?.querySelector(".mc-empty-plot")).toBeNull();

    switchMode = "ok";
    mustQuery<HTMLButtonElement>(el.shadowRoot, ".mv-retry-btn").click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });
  });

  it("cancels stale A->B->A metric/range fetch races and updates hidden-series crosshair deltas", async () => {
    const t0 = TEST_NOW_MS - 3_600_000;
    const t1 = TEST_NOW_MS - 1_800_000;
    const tempFetches: Array<Deferred<Record<string, unknown>>> = [];
    const statsFetches: Array<Deferred<Record<string, unknown>>> = [];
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
              const d = createDeferred<Record<string, unknown>>();
              tempFetches.push(d);
              return d.promise;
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
            const d = createDeferred<Record<string, unknown>>();
            statsFetches.push(d);
            return d.promise;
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
    mustQuery<HTMLButtonElement>(raceEl.shadowRoot, "#mc-tab-temp").click();
    await raceEl.updateComplete;
    mustQuery<HTMLButtonElement>(raceEl.shadowRoot, "#mc-tab-airflow").click();
    await raceEl.updateComplete;
    expect(tempFetches).toHaveLength(1);
    tempFetches[0].resolve({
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
    const rangeBtns = queryAll<HTMLButtonElement>(raceEl.shadowRoot, ".mc-ranges .mv-seg-btn");
    rangeBtns[2].click(); // 7d
    await raceEl.updateComplete;
    rangeBtns[1].click(); // back to 24h
    await raceEl.updateComplete;
    expect(statsFetches).toHaveLength(1);
    statsFetches[0].resolve({
      "sensor.living_supply_flow": [{ start: t0, mean: 40, min: 30, max: 50 }],
    });
    await Promise.resolve();
    await raceEl.updateComplete;
    expect(raceEl.shadowRoot?.querySelector(".mc-no-data")).toBeNull();
    expect(raceEl.shadowRoot?.querySelectorAll('svg.mc-plot-svg path[fill="none"]').length).toBe(2);

    // Hiding extract airflow on 24h removes Balance delta; switching to 7d with 1 visible series shows Min/Max.
    const flowLegBtns = queryAll<HTMLButtonElement>(raceEl.shadowRoot, "button.mc-leg-btn");
    flowLegBtns[1].click(); // hide extract
    await raceEl.updateComplete;
    mustQuery(raceEl.shadowRoot, ".mc-plot-wrap").dispatchEvent(
      new KeyboardEvent("keydown", { key: "End", bubbles: true }),
    );
    await raceEl.updateComplete;
    expect(raceEl.shadowRoot?.querySelector(".mc-tt-meta")).toBeNull();

    rangeBtns[2].click();
    await raceEl.updateComplete;
    expect(statsFetches).toHaveLength(2);
    statsFetches[1].resolve({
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
    mustQuery(raceEl.shadowRoot, ".mc-plot-wrap").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Home", bubbles: true }),
    );
    await raceEl.updateComplete;
    expect(raceEl.shadowRoot?.querySelector(".mc-tt-meta")?.textContent).toContain("28");
    expect(raceEl.shadowRoot?.querySelector(".mc-tt-meta")?.textContent).toContain("54");
  });

  it("renders muted Gateway offline header chip during gateway outage and falls back to inline alert when headerless", async () => {
    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", show_header: true, language: "en" },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") {
            return sampleMeta({ available: false, gateway_connected: false });
          }
          return {};
        },
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-header-right .mv-chip.is-muted")).not.toBeNull();
    });
    expect(
      el.shadowRoot?.querySelector(".mc-header-right .mv-chip.is-muted")?.textContent,
    ).toContain("Gateway offline");
    expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".mv-alert-row")).toBeNull();

    // Headerless fallback shows gateway-offline alert.
    el.setConfig({ unit: "slave_2", show_header: false, language: "en" });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-alert-row-title")?.textContent).toContain(
      "Meltem gateway is disconnected",
    );

    // Split-brain payload (gateway_connected=false while meta still reports available=true) also shows Gateway offline.
    const splitEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", show_header: true, language: "en" },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") {
            return sampleMeta({ available: true, gateway_connected: false });
          }
          return {};
        },
      }),
    );
    await vi.waitFor(() => {
      expect(
        splitEl.shadowRoot?.querySelector(".mc-header-right .mv-chip.is-muted"),
      ).not.toBeNull();
    });
    expect(splitEl.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    splitEl.setConfig({ unit: "slave_2", show_header: false, language: "en" });
    await splitEl.updateComplete;
    expect(splitEl.shadowRoot?.querySelector(".mv-alert-row-title")?.textContent).toContain(
      "Meltem gateway is disconnected",
    );
  });

  it("renders calm Initializing chip and headerless info alert during startup while prioritizing gateway disconnect", async () => {
    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", show_header: true, language: "en" },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") {
            return sampleMeta({ available: false, initializing: true, gateway_connected: true });
          }
          return {};
        },
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-header-right .mv-chip.is-muted")).not.toBeNull();
    });
    const chip = el.shadowRoot?.querySelector(".mc-header-right .mv-chip.is-muted");
    expect(chip?.textContent).toContain("Initializing…");
    expect(chip?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");
    expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".mv-alert-row")).toBeNull();

    // Headerless mode shows calm info alert.
    el.setConfig({ unit: "slave_2", show_header: false, language: "en" });
    await el.updateComplete;
    const alert = el.shadowRoot?.querySelector(".mv-alert-row.sev-info");
    expect(alert).not.toBeNull();
    expect(alert?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");
    expect(alert?.querySelector(".mv-alert-row-title")?.textContent).toContain(
      "Reading initial data after restart…",
    );

    // Gateway disconnect takes priority over initializing.
    const gwEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_2", show_header: true, language: "en" },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") {
            return sampleMeta({ available: false, initializing: true, gateway_connected: false });
          }
          return {};
        },
      }),
    );
    await vi.waitFor(() => {
      expect(gwEl.shadowRoot?.querySelector(".mc-header-right .mv-chip.is-muted")).not.toBeNull();
    });
    expect(
      gwEl.shadowRoot?.querySelector(".mc-header-right .mv-chip.is-muted")?.textContent,
    ).toContain("Gateway offline");
  });
});
