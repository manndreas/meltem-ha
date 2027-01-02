import { describe, expect, it, vi } from "vitest";

import { MeltemClimateChartCard } from "../src/cards/climate_chart/climate-chart-card.ts";
import { HOUSE_SELECTOR_VALUE } from "../src/cards/climate_chart/climate-chart-chrome.ts";
import { CLIMATE_CHART_SELECT_UNIT_EVENT } from "../src/cards/shared.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HassWebSocketMessage } from "../src/types.ts";
import { makeRect, mustQuery, queryAll } from "./helpers/climate_chart.ts";
import {
  makeHouseClimateHistoryMeta,
  makeClimateHistoryMeta as sampleMeta,
  TEST_NOW_MS,
} from "./helpers/fixtures.ts";
import {
  createDeferred,
  makeMockHass,
  makeSubHass,
  mockCallWS,
  mountCard,
} from "./helpers/hass.ts";

defineElementOnce("mv-test-climate-chart-card", MeltemClimateChartCard);

describe("MeltemClimateChartCard interaction & accessibility", () => {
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

    // Vertical touch scroll does NOT open tooltip; clean touch tap pins on pointerup and ignores leave/blur.
    wrap.dispatchEvent(
      new PointerEvent("pointerdown", {
        clientX: 110,
        clientY: 80,
        pointerType: "touch",
        buttons: 1,
        bubbles: true,
      }),
    );
    wrap.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 112,
        clientY: 120,
        pointerType: "touch",
        buttons: 1,
        bubbles: true,
      }),
    );
    wrap.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-tooltip")).toBeNull();

    wrap.dispatchEvent(
      new PointerEvent("pointerdown", {
        clientX: 110,
        clientY: 80,
        pointerType: "touch",
        bubbles: true,
      }),
    );
    wrap.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", bubbles: true }));
    await el.updateComplete;
    const tip = mustQuery(el.shadowRoot, ".mc-tooltip");
    // Simulate rendered tooltip width = 210px on 260px plot and trigger resize clamping.
    vi.spyOn(tip, "getBoundingClientRect").mockReturnValue(makeRect(0, 210, 60));
    window.dispatchEvent(new Event("resize"));
    expect(tip.style.left).toBe("46px");

    wrap.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "touch", bubbles: true }));
    wrap.dispatchEvent(new Event("blur"));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-tooltip")).not.toBeNull();

    // Dragging touch horizontally to right side keeps tooltip pinned after pointerup and clamps right offset.
    wrap.dispatchEvent(
      new PointerEvent("pointerdown", {
        clientX: 110,
        clientY: 80,
        pointerType: "touch",
        buttons: 1,
        bubbles: true,
      }),
    );
    wrap.dispatchEvent(
      new PointerEvent("pointermove", {
        clientX: 245,
        clientY: 82,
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
      new PointerEvent("pointerdown", {
        clientX: 245,
        clientY: 80,
        pointerType: "touch",
        bubbles: true,
      }),
    );
    wrap.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mc-tooltip")).toBeNull();

    // Outside pointerdown dismisses touch-pinned tooltip cleanly.
    wrap.dispatchEvent(
      new PointerEvent("pointerdown", {
        clientX: 110,
        clientY: 80,
        pointerType: "touch",
        bubbles: true,
      }),
    );
    wrap.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", bubbles: true }));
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
    expect(rangeBtns).toHaveLength(5);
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

    // Touch-pinned narrow scrub dock dismisses via Escape even when focus is on .mc-scrub-dismiss,
    // and auto-dismisses when focus moves into .mc-toolbar so reverse-tabbed controls are never obscured.
    vi.spyOn(plot, "getBoundingClientRect").mockReturnValue(makeRect(0, 260));
    plot.dispatchEvent(
      new PointerEvent("pointerdown", { clientX: 120, pointerType: "touch", bubbles: true }),
    );
    plot.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", bubbles: true }));
    await narrowEl.updateComplete;
    const dismissBtn = mustQuery<HTMLButtonElement>(narrowEl.shadowRoot, ".mc-scrub-dismiss");
    const plotFocusSpy = vi.spyOn(plot, "focus");
    dismissBtn.focus();
    dismissBtn.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    await narrowEl.updateComplete;
    expect(narrowEl.shadowRoot?.querySelector(".mc-scrub-dock")).toBeNull();
    expect(plotFocusSpy).toHaveBeenCalledTimes(1);

    // Re-pin via touch, then simulate reverse-Tab moving focus to a range button in .mc-toolbar.
    plot.dispatchEvent(
      new PointerEvent("pointerdown", { clientX: 120, pointerType: "touch", bubbles: true }),
    );
    plot.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch", bubbles: true }));
    await narrowEl.updateComplete;
    expect(narrowEl.shadowRoot?.querySelector(".mc-scrub-dock.is-pinned")).not.toBeNull();
    const toolbarBtn = mustQuery<HTMLButtonElement>(
      narrowEl.shadowRoot,
      ".mc-toolbar .mc-ranges .mv-seg-btn",
    );
    toolbarBtn.dispatchEvent(new FocusEvent("focusin", { bubbles: true, composed: true }));
    await narrowEl.updateComplete;
    expect(narrowEl.shadowRoot?.querySelector(".mc-scrub-dock")).toBeNull();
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

  it("toggles DIN FL/NL reference lines via clickable legend buttons and rescales the Y axis", async () => {
    const houseDinMeta = makeHouseClimateHistoryMeta({
      din_moisture_protection_m3h: 40,
      din_nominal_m3h: 160,
      entities: {
        supply_air_flow: "sensor.house_supply_flow",
        extract_air_flow: "sensor.house_extract_flow",
      },
      live: {
        supply_air_flow: 50,
        extract_air_flow: 50,
      },
    });
    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      {
        scope: "house",
        default_metric: "airflow",
        default_range: "24h",
        language: "en",
      },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return houseDinMeta;
          return {
            "sensor.house_supply_flow": [
              { s: "45", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
              { s: "50", lu: TEST_NOW_MS / 1000 },
            ],
            "sensor.house_extract_flow": [
              { s: "45", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
              { s: "50", lu: TEST_NOW_MS / 1000 },
            ],
          };
        },
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".mc-din-badge")).toHaveLength(2);
    });
    const maxTickBefore = Math.max(
      ...Array.from(el.shadowRoot!.querySelectorAll(".mc-y-tick")).map((n) =>
        Number(n.textContent?.trim()),
      ),
    );
    expect(maxTickBefore).toBeGreaterThanOrEqual(160);

    // Click NL button in legend -> hides NL badge & rescales Y axis down below 160.
    const findLegBtn = (substr: string): HTMLButtonElement => {
      const btn = Array.from(
        el.shadowRoot!.querySelectorAll<HTMLButtonElement>("button.mc-leg-btn"),
      ).find((b) => b.textContent?.includes(substr));
      expect(btn).toBeDefined();
      return btn as HTMLButtonElement;
    };
    const nlBtn = findLegBtn("NL");
    expect(nlBtn.getAttribute("aria-pressed")).toBe("true");
    nlBtn.click();
    await el.updateComplete;
    expect(findLegBtn("NL").getAttribute("aria-pressed")).toBe("false");
    expect(findLegBtn("NL").classList.contains("is-hidden")).toBe(true);
    expect(el.shadowRoot?.querySelectorAll(".mc-din-badge")).toHaveLength(1);
    const maxTickAfter = Math.max(
      ...Array.from(el.shadowRoot!.querySelectorAll(".mc-y-tick")).map((n) =>
        Number(n.textContent?.trim()),
      ),
    );
    expect(maxTickAfter).toBeLessThan(160);

    // Toggling a data series preserves hidden DIN ref state, and clicking NL again restores it.
    findLegBtn("Extract").click();
    await el.updateComplete;
    expect(findLegBtn("NL").getAttribute("aria-pressed")).toBe("false");
    findLegBtn("NL").click();
    await el.updateComplete;
    expect(findLegBtn("NL").getAttribute("aria-pressed")).toBe("true");
    expect(el.shadowRoot?.querySelectorAll(".mc-din-badge")).toHaveLength(2);
  });
});
