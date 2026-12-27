import { describe, expect, it, vi } from "vitest";

import { MeltemClimateChartCard } from "../src/cards/climate_chart/climate-chart-card.ts";
import { HOUSE_SELECTOR_VALUE } from "../src/cards/climate_chart/climate-chart-chrome.ts";
import { HISTORY_REFRESH_MS } from "../src/cards/climate_chart/climate-chart-logic.ts";
import { CLIMATE_CHART_SELECT_UNIT_EVENT } from "../src/cards/shared.ts";
import type { ClimateHistoryMetaPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HassWebSocketMessage } from "../src/types.ts";
import { makeHouseCompareMeta, makeRect, mustQuery, queryAll } from "./helpers/climate_chart.ts";
import {
  makeClimateCompareUnit,
  makeHouseClimateHistoryMeta,
  makeClimateHistoryMeta as sampleMeta,
  TEST_NOW_ISO,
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

describe("MeltemClimateChartCard Shadow DOM", () => {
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
    // Unit unavailable alert banner is visible.
    expect(el.shadowRoot?.querySelector(".mv-alert-row")).not.toBeNull();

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

  it("preserves user tab/range on unrelated setConfig updates, normalizes YAML params, and falls back unsupported metrics", async () => {
    const metaCalls: Array<Readonly<HassWebSocketMessage>> = [];
    const callWS = mockCallWS(async (msg) => {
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
        "sensor.u2_supply": [{ s: "40", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
        "sensor.u2_exhaust": [{ s: "10", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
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
    const tabs = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-tab");
    tabs[1].click();
    const rangeBtns = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-ranges .mv-seg-btn");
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
    vi.setSystemTime(TEST_NOW_MS);
    const wsCalls: Array<Readonly<HassWebSocketMessage>> = [];
    const callWS = mockCallWS(async (msg) => {
      wsCalls.push(msg);
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        return sampleMeta({ server_now_utc: TEST_NOW_ISO });
      }
      if (msg.type === "recorder/statistics_during_period") {
        return {
          "sensor.living_supply_flow": [
            { start: TEST_NOW_MS - 7_200_000, mean: 24, min: 0, max: 60 },
            { start: TEST_NOW_MS - 3_600_000, mean: 26, min: 0, max: 58 },
          ],
          "sensor.living_extract_flow": [
            { start: TEST_NOW_MS - 7_200_000, mean: 23, min: 0, max: 59 },
            { start: TEST_NOW_MS - 3_600_000, mean: 25, min: 0, max: 57 },
          ],
        };
      }
      // History with partial outdoor span + outage gap on extract temp
      return {
        "sensor.living_extract_temp": [
          { s: "70.0", lu: (TEST_NOW_MS - 7_200_000) / 1000 },
          { s: "unavailable", lu: (TEST_NOW_MS - 5_400_000) / 1000 },
          { s: "72.0", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
        ],
        "sensor.living_supply_temp": [
          { s: "66.0", lu: (TEST_NOW_MS - 7_200_000) / 1000 },
          { s: "68.0", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
        ],
        "sensor.living_outdoor_temp": [{ s: "40.0", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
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
    const plotWrap = mustQuery(el.shadowRoot, ".mc-plot-wrap");
    plotWrap.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    await el.updateComplete;
    const ttText = el.shadowRoot?.querySelector(".mc-tooltip")?.textContent ?? "";
    expect(ttText).toContain("70.0\u00a0°F");
    expect(ttText).toContain("—");
    expect(ttText).not.toContain("ΔT");

    // Switch to airflow 7d -> passes units: { volume_flow_rate: "ft³/min" } and ignores hidden min/max spikes!
    const tabs = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-tab");
    tabs[0].click();
    const rangeBtns = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-ranges .mv-seg-btn");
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
  });

  it("supports touch scrubbing with outside-tap dismiss and dynamic tooltip clamping", async () => {
    const callWS = mockCallWS(async (msg) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        return sampleMeta();
      }
      return {
        "sensor.living_supply_flow": [
          { s: "35", lu: (TEST_NOW_MS - 22 * 3_600_000) / 1000 },
          { s: "40", lu: (TEST_NOW_MS - 14 * 3_600_000) / 1000 },
          { s: "45", lu: (TEST_NOW_MS - 2 * 3_600_000) / 1000 },
        ],
        "sensor.living_extract_flow": [
          { s: "30", lu: (TEST_NOW_MS - 22 * 3_600_000) / 1000 },
          { s: "35", lu: (TEST_NOW_MS - 14 * 3_600_000) / 1000 },
          { s: "40", lu: (TEST_NOW_MS - 2 * 3_600_000) / 1000 },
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

    const wrap = mustQuery(el.shadowRoot, ".mc-plot-wrap");
    vi.spyOn(wrap, "getBoundingClientRect").mockReturnValue(makeRect(0, 260));

    // Touch tap opens tooltip; touch pointerleave & blur must NOT dismiss it.
    wrap.dispatchEvent(
      new PointerEvent("pointerdown", { clientX: 110, pointerType: "touch", bubbles: true }),
    );
    await el.updateComplete;
    const tip = mustQuery(el.shadowRoot, ".mc-tooltip");
    // Simulate rendered tooltip width = 210px on 260px plot and trigger resize clamping.
    vi.spyOn(tip, "getBoundingClientRect").mockReturnValue(makeRect(0, 210, 60));
    window.dispatchEvent(new Event("resize"));
    expect(tip.style.left).toBe("46px");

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
    const tipRight = mustQuery(el.shadowRoot, ".mc-tooltip");
    vi.spyOn(tipRight, "getBoundingClientRect").mockReturnValue(makeRect(0, 210, 60));
    window.dispatchEvent(new Event("resize"));
    expect(tipRight.style.right).toMatch(/^\d+px$/);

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
    let deferTemp = false;
    const tempDeferred = createDeferred<Record<string, unknown>>();

    const callWS = mockCallWS(async (msg) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        return sampleMeta();
      }
      const ids = (msg.entity_ids as string[]) ?? [];
      if (deferTemp && ids.some((id) => id.includes("temp"))) {
        return await tempDeferred.promise;
      }
      return {
        "sensor.living_supply_flow": [
          { s: "40", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
          { s: "45", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
        ],
        "sensor.living_extract_flow": [
          { s: "35", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
          { s: "40", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
        ],
        "sensor.living_extract_temp": [
          { s: "21.0", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
          { s: "21.8", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
        ],
        "sensor.living_supply_temp": [
          { s: "19.0", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
          { s: "19.6", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
        ],
        "sensor.living_outdoor_temp": [
          { s: "4.0", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
          { s: "4.5", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
        ],
        "sensor.living_co2": [
          { s: "780", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
          { s: "840", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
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
    const tabs = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-tab");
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
    const plotWrap = mustQuery(el.shadowRoot, ".mc-plot-wrap");
    expect(plotWrap.getAttribute("role")).toBe("application");
    expect(plotWrap.getAttribute("aria-roledescription")).toBe("interactive chart");
    expect(plotWrap.getAttribute("aria-label")).toContain("Living room");
    expect(plotWrap.getAttribute("aria-label")).toContain("35\u00a0m³/h");

    // Mouse pointermove does NOT flood sr-live; keyboard navigation DOES announce values + Balance extraLine.
    vi.spyOn(plotWrap, "getBoundingClientRect").mockReturnValue(makeRect(0, 400));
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

    tempDeferred.resolve({
      "sensor.living_extract_temp": [
        { s: "21.0", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "21.8", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
      ],
      "sensor.living_supply_temp": [
        { s: "19.0", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "19.6", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
      ],
      "sensor.living_outdoor_temp": [
        { s: "4.0", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "4.5", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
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
    let mode: "not_found" | "house_offline" | "plain_7d" | "co2_empty" = "not_found";

    const callWS = mockCallWS(async (msg) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") {
        if (mode === "not_found") {
          return sampleMeta({ found: false, unit_key: null, name: "" });
        }
        if (mode === "house_offline") {
          return makeHouseClimateHistoryMeta({
            available: false,
            entities: {
              supply_air_flow: "sensor.gw_supply",
              extract_air_flow: "sensor.gw_extract",
            },
            live: { supply_air_flow: null, extract_air_flow: null },
            compare_units: [],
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
            { start: TEST_NOW_MS - 7_200_000, mean: 10.5, min: 9.8, max: 11.2 },
            { start: TEST_NOW_MS - 3_600_000, mean: 11.0, min: 10.4, max: 11.6 },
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
    const recoverySel = mustQuery<HTMLSelectElement>(el.shadowRoot, ".mc-unit-select");

    // Recover to offline whole-house -> shows house-specific unavailable alert.
    mode = "house_offline";
    recoverySel.value = "__house__";
    recoverySel.dispatchEvent(new Event("change", { bubbles: true }));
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
    const wsCalls: Array<Readonly<HassWebSocketMessage>> = [];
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
                { start: TEST_NOW_MS - 2 * 86_400_000, mean: 320, min: 250, max: 400 },
                { start: TEST_NOW_MS - 86_400_000, mean: 380, min: 300, max: 460 },
              ],
            };
          }
          return {
            "sensor.living_extract_temp": [
              { s: "21.2", lu: (TEST_NOW_MS - 6 * 3_600_000) / 1000 },
              { s: "21.8", lu: TEST_NOW_MS / 1000 },
            ],
            "sensor.living_supply_temp": [
              { s: "19.2", lu: (TEST_NOW_MS - 6 * 3_600_000) / 1000 },
              { s: "19.6", lu: TEST_NOW_MS / 1000 },
            ],
            "sensor.living_outdoor_temp": [
              { s: "4.0", lu: (TEST_NOW_MS - 6 * 3_600_000) / 1000 },
              { s: "7.4", lu: TEST_NOW_MS / 1000 },
            ],
            "sensor.living_exhaust_temp": [
              { s: "7.2", lu: (TEST_NOW_MS - 6 * 3_600_000) / 1000 },
              { s: "9.8", lu: TEST_NOW_MS / 1000 },
            ],
            "sensor.living_co2": [
              { s: "620", lu: (TEST_NOW_MS - 6 * 3_600_000) / 1000 },
              { s: "840", lu: TEST_NOW_MS / 1000 },
            ],
            "sensor.living_voc_supply": [
              { s: "320", lu: (TEST_NOW_MS - 6 * 3_600_000) / 1000 },
              { s: "380", lu: TEST_NOW_MS / 1000 },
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
    const legBtns = queryAll<HTMLButtonElement>(el.shadowRoot, "button.mc-leg-btn");
    expect(legBtns.length).toBe(4);
    legBtns[2].click(); // Outdoor
    legBtns[3].click(); // Exhaust
    await el.updateComplete;
    expect(legBtns[2].classList.contains("is-hidden")).toBe(true);
    const yTicks = queryAll(el.shadowRoot, ".mc-y-tick").map((n) => Number(n.textContent?.trim()));
    expect(Math.min(...yTicks)).toBeGreaterThanOrEqual(15);

    // Switch to CO2 -> manual operation_mode dims threshold badge (.is-inactive) & explains inactive state.
    mustQuery<HTMLButtonElement>(el.shadowRoot, "#mc-tab-co2").click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-threshold-badge.is-inactive")).not.toBeNull();
    });

    // Switch to VOC + 30d -> requests daily statistics.
    mustQuery<HTMLButtonElement>(el.shadowRoot, "#mc-tab-voc").click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.getElementById("mc-tab-voc")?.getAttribute("aria-selected")).toBe(
        "true",
      );
    });
    const rangeBtns = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-ranges .mv-seg-btn");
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
    const plot = mustQuery(narrowEl.shadowRoot, ".mc-plot-wrap");
    plot.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await narrowEl.updateComplete;
    expect(narrowEl.shadowRoot?.querySelector(".mc-scrub-dock")).not.toBeNull();
    expect(narrowEl.shadowRoot?.querySelector(".mc-tooltip")).toBeNull();
  });

  it("supports house multi-room comparison and opt-in thermal power curves", async () => {
    const t0 = TEST_NOW_MS - 7_200_000;
    const t1 = TEST_NOW_MS - 3_600_000;

    const houseCompareMeta = makeHouseCompareMeta();

    const wsCalls: Array<Readonly<HassWebSocketMessage>> = [];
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
      expect(el.shadowRoot?.querySelector(".mc-temp-mode")).not.toBeNull();
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });
    await el.updateComplete;

    // Default Summary mode shows Room avg + Room range band in legend.
    expect(el.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain("Room avg");
    expect(el.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain("Room range");

    // Switching to Rooms mode is instant (zero extra Recorder WS calls) and exposes all 3 room toggle buttons.
    const wsCountBeforeModeSwitch = wsCalls.length;
    const tempModeBtns = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-temp-mode .mv-seg-btn");
    expect(tempModeBtns).toHaveLength(2);
    tempModeBtns[1].click();
    await el.updateComplete;
    expect(wsCalls.length).toBe(wsCountBeforeModeSwitch);
    expect(el.shadowRoot?.querySelectorAll("button.mc-leg-btn").length).toBe(3);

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
    const legBtns = queryAll<HTMLButtonElement>(el.shadowRoot, "button.mc-leg-btn");
    legBtns[1].click();
    legBtns[2].click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-summary-row")?.textContent).toContain("1 room");
    expect(el.shadowRoot?.querySelector(".mc-summary-row")?.textContent).not.toContain("1 rooms");
    legBtns[1].click();
    legBtns[2].click();
    await el.updateComplete;

    // Keyboard scrub shows rooms sorted descending (Office 22.8 > Living 21.6 > Bedroom 19.4) + Spread line.
    const plot = mustQuery(el.shadowRoot, ".mc-plot-wrap");
    plot.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    await el.updateComplete;
    const ttNames = queryAll(el.shadowRoot, ".mc-tt-name").map((n) => n.textContent?.trim());
    expect(ttNames).toEqual(["Office", "Living room", "Bedroom"]);
    expect(el.shadowRoot?.querySelector(".mc-tt-meta")?.textContent).toContain("Spread:");

    // Switch to opt-in Thermal tab -> fetches gateway thermal entities and renders W unit.
    mustQuery<HTMLButtonElement>(el.shadowRoot, "#mc-tab-thermal").click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("W");
    });
    expect(el.shadowRoot?.getElementById("mc-tab-thermal")?.textContent).toContain("420\u00a0W");
  });

  it("supports room humidity % RH <-> g/m³ toggle and abs-only humidity auto-selection", async () => {
    const t0 = TEST_NOW_MS - 7_200_000;
    const t1 = TEST_NOW_MS - 3_600_000;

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
    const humBtns = queryAll<HTMLButtonElement>(roomEl.shadowRoot, ".mc-hum-mode .mv-seg-btn");
    expect(humBtns).toHaveLength(2);
    humBtns[1].click();
    await vi.waitFor(() => {
      expect(roomEl.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("g/m³");
    });
    expect(roomEl.shadowRoot?.querySelector(".mc-threshold-badge")).toBeNull();
    const roomPlot = mustQuery(roomEl.shadowRoot, ".mc-plot-wrap");
    roomPlot.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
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

    const absLegBtns = queryAll<HTMLButtonElement>(absEl.shadowRoot, "button.mc-leg-btn");
    expect(absLegBtns).toHaveLength(2);
    absLegBtns[1].click();
    await absEl.updateComplete;
    mustQuery(absEl.shadowRoot, ".mc-plot-wrap").dispatchEvent(
      new KeyboardEvent("keydown", { key: "End", bubbles: true }),
    );
    await absEl.updateComplete;
    expect(absEl.shadowRoot?.querySelector(".mc-tt-meta")).toBeNull();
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

  it("collapses equal rounded multi-room bounds and renders distinct SVG legend dash patterns for 8 rooms", async () => {
    const t0 = TEST_NOW_MS - 3_600_000;
    const t1 = TEST_NOW_MS - 1_800_000;

    // Multi-room tab live summary collapses equal rounded bounds (87.1 & 87.4 -> "87%", never "87–87%").
    const dupBoundsMeta = makeHouseClimateHistoryMeta({
      entities: {},
      live: {},
      compare_units: [
        makeClimateCompareUnit({
          key: "slave_2",
          name: "Living",
          entities: { heat_recovery_efficiency: "sensor.living_hrv" },
          live: { heat_recovery_efficiency: 87.1 },
        }),
        makeClimateCompareUnit({
          key: "slave_3",
          name: "Bedroom",
          entities: { heat_recovery_efficiency: "sensor.bed_hrv" },
          live: { heat_recovery_efficiency: 87.4 },
        }),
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
    const eightRoomsMeta = makeHouseClimateHistoryMeta({
      entities: {},
      live: {},
      compare_units: Array.from({ length: 8 }, (_, idx) =>
        makeClimateCompareUnit({
          key: `slave_${idx + 2}`,
          name: `Room ${idx + 1}`,
          entities: { extract_air_temperature: `sensor.r${idx + 1}_t` },
          live: { extract_air_temperature: 20 + idx * 0.5 },
        }),
      ),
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
      expect(legEl.shadowRoot?.querySelector(".mc-temp-mode")).not.toBeNull();
    });
    // Switch to Rooms mode to inspect the 8 per-room legend dash patterns.
    queryAll<HTMLButtonElement>(legEl.shadowRoot, ".mc-temp-mode .mv-seg-btn")[1].click();
    await legEl.updateComplete;
    expect(legEl.shadowRoot?.querySelectorAll("button.mc-leg-btn").length).toBe(8);
    const legBtns = queryAll<HTMLButtonElement>(legEl.shadowRoot, "button.mc-leg-btn");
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
    expect(["Chart scope", "Diagrammbereich"]).toContain(form.computeLabel?.({ name: "scope" }));

    const metaCalls: Array<Readonly<HassWebSocketMessage>> = [];
    const historyCalls: Array<Readonly<HassWebSocketMessage>> = [];
    const callWS = mockCallWS(async (msg) => {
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
        res[id] = [{ s: "40", lu: (TEST_NOW_MS - 1_800_000) / 1000 }];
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
    const sel = mustQuery<HTMLSelectElement>(el.shadowRoot, ".mc-unit-select");
    sel.value = "slave_3";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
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
    expect(() => el.setConfig(null)).not.toThrow();
    expect(() => el.setConfig(undefined)).not.toThrow();
    expect(() => el.setConfig(["invalid"] as unknown as Record<string, unknown>)).not.toThrow();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector("ha-card")).not.toBeNull();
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
              return makeHouseClimateHistoryMeta({
                found: false,
                language: "de",
                compare_units: [],
              });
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
    const notFoundSel = mustQuery<HTMLSelectElement>(
      recoveryEl.shadowRoot,
      ".mc-toolbar .mc-unit-select",
    );

    // Selecting __house__ from a { found: false, scope: "house" } recovery screen is NOT ignored, and surfaces errors.
    recoveryMode = "switch_fail";
    notFoundSel.value = HOUSE_SELECTOR_VALUE;
    notFoundSel.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      expect(recoveryEl.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Recovery failed",
      );
    });

    // Retry recovers into no_metrics state with headerless recovery toolbar; failing next switch surfaces error + retry.
    recoveryMode = "no_metrics";
    mustQuery<HTMLButtonElement>(recoveryEl.shadowRoot, ".mv-retry-btn").click();
    await vi.waitFor(() => {
      expect(recoveryEl.shadowRoot?.querySelector(".mv-empty-state")?.textContent).toContain(
        "Verlaufssensoren",
      );
    });
    expect(
      recoveryEl.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state"),
    ).toBe(true);
    const noMetricsSel = mustQuery<HTMLSelectElement>(
      recoveryEl.shadowRoot,
      ".mc-toolbar .mc-unit-select",
    );

    recoveryMode = "no_metrics_fail";
    noMetricsSel.value = "slave_2";
    noMetricsSel.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      expect(recoveryEl.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "No-metrics refresh failed",
      );
    });

    // Retry recovers into single-metric CO2 card with --mc-accent tint and DIN 5008 formatted toolbar threshold.
    recoveryMode = "ok";
    mustQuery<HTMLButtonElement>(recoveryEl.shadowRoot, ".mv-retry-btn").click();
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
  });

  it("handles hass null teardown, runtime unit_system/airflow_balance/language updates, mid-switch reconnect, and combined error retry", async () => {
    const deferredHistory: Array<Deferred<Record<string, unknown>>> = [];
    const deferredMeta: Array<Deferred<ClimateHistoryMetaPayload>> = [];
    let deferSwitchMeta = false;
    let failHistory = false;

    const makeTempCallWS = () =>
      mockCallWS(async (msg) => {
        if (msg.type === "meltem_ventilation/climate_history_meta") {
          if (deferSwitchMeta && msg.unit === "slave_3") {
            const d = createDeferred<ClimateHistoryMetaPayload>();
            deferredMeta.push(d);
            return await d.promise;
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
        const d = createDeferred<Record<string, unknown>>();
        deferredHistory.push(d);
        return await d.promise;
      });

    const callWS = makeTempCallWS();
    const el = mountCard<MeltemClimateChartCard>(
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
    expect(el.hass).toBeUndefined();
    expect(el.shadowRoot?.querySelector(".mc-skel-stage")).toBeNull();
    // Resolve stale pre-null history response -> must be ignored.
    deferredHistory[0].resolve({
      "sensor.living_extract_temp": [{ s: "10.0", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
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
    deferredHistory[1].resolve({
      "sensor.living_extract_temp": [
        { s: "21.0", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "21.5", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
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
    deferredHistory[2].resolve({
      "sensor.living_extract_temp": [
        { s: "69.8", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "70.7", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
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
    const sel = mustQuery<HTMLSelectElement>(el.shadowRoot, ".mc-unit-select");
    sel.value = "slave_3";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(deferredMeta).toHaveLength(1));
    el.remove();
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-skel-stage")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".mc-empty-plot")).toBeNull();
    deferSwitchMeta = false;
    deferredMeta[deferredMeta.length - 1].resolve(
      sampleMeta({ unit_key: "slave_3", name: "Bath" }),
    );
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
      callWS: balEl.hass.callWS,
    });
    await vi.waitFor(() => {
      expect(balEl.shadowRoot?.querySelector(".mc-single-live")?.textContent).toContain("Balanced");
    });
    balEl.remove();

    // Series error retry delegates to meta retry when meta also has a post-load error.
    let metaFail = false;
    failHistory = true;
    const sub = makeSubHass(sampleMeta(), {
      callWS: async (msg) => {
        if (msg.type === "meltem_ventilation/climate_history_meta") {
          if (metaFail) throw new Error("Meta down");
          return sampleMeta();
        }
        if (failHistory) throw new Error("Series down");
        return {
          "sensor.living_supply_flow": [{ s: "40", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
        };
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
    await (retryEl as unknown as { _widget: { refresh: () => Promise<void> } })._widget.refresh();
    await retryEl.updateComplete;
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(1);
    metaFail = false;
    const retryBtns = queryAll<HTMLButtonElement>(retryEl.shadowRoot, ".mv-retry-btn");
    expect(retryBtns.length).toBeGreaterThanOrEqual(2);
    retryBtns[retryBtns.length - 1].click();
    await vi.waitFor(() => {
      expect(retryEl.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });
    expect(sub.unsubscribe).toHaveBeenCalledTimes(1);
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(2);
  });

  it("guards tablist modifiers/IME/RTL, prunes stale hidden series, blocks stale-metric legend toggles, and validates chart-sync events", async () => {
    const t0 = TEST_NOW_MS - 3_600_000;
    const t1 = TEST_NOW_MS - 1_800_000;
    let deferTemp = false;
    const tempDeferred = createDeferred<Record<string, unknown>>();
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

    const { hass, push, subscribeMessage } = makeSubHass(initialMeta, {
      callWS: async (msg) => {
        if (msg.type === "meltem_ventilation/climate_history_meta") return initialMeta;
        historyCalls += 1;
        const ids = (msg.entity_ids as string[]) ?? [];
        if (deferTemp && ids.includes("sensor.living_extract_temp")) {
          return await tempDeferred.promise;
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
    mustQuery<HTMLButtonElement>(el.shadowRoot, "#mc-tab-airflow").click();
    queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-ranges .mv-seg-btn")[1].click();
    await el.updateComplete;
    expect(historyCalls).toBe(callsBeforeNoop);

    // Hide extract airflow, then push meta where CO2 (default_metric) becomes available -> switches to CO2 & clears hiddenSeries.
    const flowLeg = queryAll<HTMLButtonElement>(el.shadowRoot, "button.mc-leg-btn");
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
    const tabs = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-tab");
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
    const computedStyleSpy = vi.spyOn(globalThis, "getComputedStyle").mockImplementation(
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
    computedStyleSpy.mockRestore();

    // Humidity mode toggle: clicking active RH is no-op, switching to abs then back to RH works,
    // and losing abs support on meta push resets mode cleanly to RH.
    mustQuery<HTMLButtonElement>(el.shadowRoot, "#mc-tab-humidity").click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-hum-mode")).not.toBeNull();
    });
    const humBtns = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-hum-mode .mv-seg-btn");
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
    mustQuery<HTMLButtonElement>(el.shadowRoot, "#mc-tab-airflow").click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll("button.mc-leg-btn")).toHaveLength(2);
    });
    deferTemp = true;
    mustQuery<HTMLButtonElement>(el.shadowRoot, "#mc-tab-temp").click();
    await el.updateComplete;
    // Legend still shows stale airflow series while temp is loading.
    queryAll<HTMLButtonElement>(el.shadowRoot, "button.mc-leg-btn")[1].click();
    await el.updateComplete;
    tempDeferred.resolve({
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
    const tempBtns = queryAll<HTMLButtonElement>(el.shadowRoot, "button.mc-leg-btn");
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
    const matchMediaMock = vi.fn().mockReturnValue({ matches: false });
    vi.stubGlobal("matchMedia", matchMediaMock);
    window.dispatchEvent(
      new CustomEvent(CLIMATE_CHART_SELECT_UNIT_EVENT, { detail: { unitKey: "slave_2" } }),
    );
    expect(matchMediaMock).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
    expect(scrollSpy).toHaveBeenLastCalledWith({ behavior: "smooth", block: "nearest" });

    window.dispatchEvent(
      new CustomEvent(CLIMATE_CHART_SELECT_UNIT_EVENT, { detail: { unitKey: "slave_3" } }),
    );
    expect(scrollSpy).toHaveBeenLastCalledWith({ behavior: "smooth", block: "nearest" });

    matchMediaMock.mockReturnValue({ matches: true });
    window.dispatchEvent(
      new CustomEvent(CLIMATE_CHART_SELECT_UNIT_EVENT, { detail: { unitKey: "slave_2" } }),
    );
    expect(scrollSpy).toHaveBeenLastCalledWith({ behavior: "auto", block: "nearest" });

    // Toolbar unit switcher triggers _selectTarget when show_header is false.
    const toolbarSel = mustQuery<HTMLSelectElement>(el.shadowRoot, ".mc-toolbar .mc-unit-select");
    const subCallsBeforeToolbar = subscribeMessage.mock.calls.length;
    toolbarSel.value = "slave_3";
    toolbarSel.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      expect(subscribeMessage.mock.calls.length).toBeGreaterThan(subCallsBeforeToolbar);
    });
    expect(subscribeMessage.mock.calls.at(-1)?.[1]).toMatchObject({ unit: "slave_3" });
    expect(toolbarSel.value).toBe("slave_3");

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
  });

  it("supports whole-house temperature Summary/Rooms toggle, outdoor default hiding in Rooms mode, and single-climate mixed house hint", async () => {
    const t0 = TEST_NOW_MS - 7_200_000;
    const t1 = TEST_NOW_MS - 3_600_000;
    const wsCalls: Array<Record<string, unknown>> = [];

    const houseTempMeta = makeHouseClimateHistoryMeta({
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
            extract_air_temperature: "sensor.living_ext",
            supply_air_temperature: "sensor.living_sup",
            outdoor_air_temperature: "sensor.living_out",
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
            extract_air_temperature: "sensor.bed_ext",
            supply_air_temperature: "sensor.bed_sup",
            outdoor_air_temperature: "sensor.bed_out",
          },
          live: {
            extract_air_temperature: 19.2,
            supply_air_temperature: 17.8,
            outdoor_air_temperature: 7.2,
          },
        }),
      ],
    });

    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { scope: "house", default_metric: "temp", language: "en" },
      makeMockHass({
        callWS: async (msg) => {
          wsCalls.push(msg as Record<string, unknown>);
          if (msg.type === "meltem_ventilation/climate_history_meta") return houseTempMeta;
          if (msg.type === "history/history_during_period") {
            const out: Record<string, unknown[]> = {};
            for (const id of (msg.entity_ids as string[]) ?? []) {
              const v = id.includes("out")
                ? 7.3
                : id.includes("sup")
                  ? 18.6
                  : id.includes("living")
                    ? 22.0
                    : 19.2;
              out[id] = [
                { s: String(v - 0.5), lu: t0 / 1000 },
                { s: String(v), lu: t1 / 1000 },
              ];
            }
            return out;
          }
          return {};
        },
      }),
      { clientWidth: 760 },
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll("button.mc-leg-btn").length).toBe(3);
    });

    // Summary mode renders Room avg, Supply avg, Outdoor, Room range band, excluded-unit hint,
    // and hides open-in-new because multi-unit averages have no single backing HA entity.
    expect(el.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain("Room avg");
    expect(el.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain("Room range");
    expect(el.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain("Supply avg");
    expect(el.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain("Outdoor");
    expect(el.shadowRoot?.querySelector(".mc-sensor-hint")?.textContent).toContain("Hallway");
    expect(el.shadowRoot?.querySelector(".mv-icon-btn")).toBeNull();

    const callsBeforeToggle = wsCalls.length;
    const modeBtns = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-temp-mode .mv-seg-btn");
    // Clicking already-active Summary is a no-op.
    modeBtns[0].click();
    await el.updateComplete;
    expect(wsCalls.length).toBe(callsBeforeToggle);

    // Switching to Rooms is instant (no WS call), reveals open-in-new for the primary room sensor,
    // and starts with Outdoor hidden for zoomed indoor comparison.
    modeBtns[1].click();
    await el.updateComplete;
    expect(wsCalls.length).toBe(callsBeforeToggle);
    expect(el.shadowRoot?.querySelector(".mv-icon-btn")).not.toBeNull();
    const roomLegBtns = queryAll<HTMLButtonElement>(el.shadowRoot, "button.mc-leg-btn");
    expect(roomLegBtns).toHaveLength(3);
    expect(roomLegBtns[2].textContent).toContain("Outdoor");
    expect(roomLegBtns[2].classList.contains("is-hidden")).toBe(true);
    expect(roomLegBtns[2].getAttribute("aria-pressed")).toBe("false");

    // Clicking Outdoor toggles it visible; switching back to Summary resets all summary curves visible.
    roomLegBtns[2].click();
    await el.updateComplete;
    expect(roomLegBtns[2].classList.contains("is-hidden")).toBe(false);
    modeBtns[0].click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll("button.mc-leg-btn.is-hidden")).toHaveLength(0);
    el.remove();

    // Live WS push dropping from 2 climate rooms to 1 resets Rooms mode back to Summary and reveals Outdoor.
    const { hass: dropSubHass, push: pushDropMeta } = makeSubHass(houseTempMeta, {
      callWS: async (msg) => {
        if (msg.type === "history/history_during_period") {
          const out: Record<string, unknown[]> = {};
          for (const id of (msg.entity_ids as string[]) ?? []) {
            out[id] = [
              { s: "20.0", lu: t0 / 1000 },
              { s: "21.0", lu: t1 / 1000 },
            ];
          }
          return out;
        }
        return {};
      },
    });
    const dropEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { scope: "house", default_metric: "temp", language: "en" },
      dropSubHass,
      { clientWidth: 760 },
    );
    await vi.waitFor(() => {
      expect(dropEl.shadowRoot?.querySelectorAll(".mc-temp-mode .mv-seg-btn").length).toBe(2);
    });
    // Switch to Rooms mode (auto-hides Outdoor), push a benign live refresh (must keep Outdoor hidden!),
    // then drop to 1 climate unit (must reset mode & reveal Outdoor).
    queryAll<HTMLButtonElement>(dropEl.shadowRoot, ".mc-temp-mode .mv-seg-btn")[1].click();
    await dropEl.updateComplete;
    expect(dropEl.shadowRoot?.querySelectorAll("button.mc-leg-btn.is-hidden")).toHaveLength(1);
    pushDropMeta({ ...houseTempMeta });
    await dropEl.updateComplete;
    expect(dropEl.shadowRoot?.querySelectorAll("button.mc-leg-btn.is-hidden")).toHaveLength(1);
    pushDropMeta({
      ...houseTempMeta,
      compare_units: [houseTempMeta.compare_units[0]],
    });
    await vi.waitFor(() => {
      expect(dropEl.shadowRoot?.querySelector(".mc-temp-mode")).toBeNull();
      expect(dropEl.shadowRoot?.querySelectorAll("button.mc-leg-btn.is-hidden")).toHaveLength(0);
    });
    dropEl.remove();

    // 1 climate unit + 1 plain unit in house scope: no Summary/Rooms toggle, shows Room + Supply + Outdoor + hint.
    const singleClimateHouseMeta = makeHouseClimateHistoryMeta({
      available_units: [
        { key: "slave_2", name: "Living Room", available: true },
        { key: "slave_3", name: "Hallway", available: true },
      ],
      compare_units: [houseTempMeta.compare_units[0]],
    });
    const singleEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { scope: "house", default_metric: "temp", language: "en" },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return singleClimateHouseMeta;
          if (msg.type === "history/history_during_period") {
            const out: Record<string, unknown[]> = {};
            for (const id of (msg.entity_ids as string[]) ?? []) {
              const v = id.includes("out") ? 7.4 : id.includes("sup") ? 19.6 : 22.0;
              out[id] = [
                { s: String(v - 0.4), lu: t0 / 1000 },
                { s: String(v), lu: t1 / 1000 },
              ];
            }
            return out;
          }
          return {};
        },
      }),
      { clientWidth: 760 },
    );
    await vi.waitFor(() => {
      expect(singleEl.shadowRoot?.querySelectorAll("button.mc-leg-btn").length).toBe(3);
    });
    expect(singleEl.shadowRoot?.querySelector(".mc-temp-mode")).toBeNull();
    expect(singleEl.shadowRoot?.querySelector(".mc-sensor-hint")?.textContent).toContain("Hallway");
    expect(singleEl.shadowRoot?.querySelector(".mc-summary-row")?.textContent).toContain("1 room");
    singleEl.remove();
  });
});
