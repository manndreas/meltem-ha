import { describe, expect, it, vi } from "vitest";

import { MeltemClimateChartCard } from "../src/cards/climate_chart/climate-chart-card.ts";
import { HISTORY_REFRESH_MS } from "../src/cards/climate_chart/climate-chart-logic.ts";
import type { ClimateHistoryMetaPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HassWebSocketMessage } from "../src/types.ts";
import { mustQuery, queryAll } from "./helpers/climate_chart.ts";
import {
  makeHouseClimateHistoryMeta,
  makeClimateHistoryMeta as sampleMeta,
  TEST_NOW_ISO,
  TEST_NOW_MS,
} from "./helpers/fixtures.ts";
import {
  createDeferred,
  type Deferred,
  makeMockHass,
  makeSubHass,
  mockCallWS,
  mountCard,
} from "./helpers/hass.ts";

defineElementOnce("mv-test-climate-chart-card", MeltemClimateChartCard);

describe("MeltemClimateChartCard config, units & lifecycle", () => {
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
    // Toolbar summary reflects rendered means (Avg + 23–26 ft³/min), NOT hidden 0–60 extremes.
    const summaryText = el.shadowRoot?.querySelector(".mc-summary-row")?.textContent ?? "";
    expect(summaryText).toContain("Avg 25\u00a0ft³/min");
    expect(summaryText).toContain("23\u00a0ft³/min");
    expect(summaryText).toContain("26\u00a0ft³/min");
    expect(summaryText).not.toContain("60\u00a0ft³/min");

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

    // Recover to offline whole-house -> shows compact Live paused header chip (no body alert row).
    mode = "house_offline";
    recoverySel.value = "__house__";
    recoverySel.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => {
      const chip = el.shadowRoot?.querySelector(".mc-header-right .mv-chip.is-warn");
      expect(chip?.textContent).toContain("Live paused");
      expect(chip?.getAttribute("title")).toContain("All units are currently unavailable");
    });
    expect(el.shadowRoot?.querySelector(".mv-alert-row")).toBeNull();

    // Headerless fallback still renders inline unavailable alert row (and gateway-offline variant).
    el.setConfig({
      scope: "house",
      show_header: false,
      show_unit_selector: true,
      language: "en",
    });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-alert-row-title")?.textContent).toContain(
        "All units are currently unavailable",
      );
    });
    el.setConfig({
      scope: "house",
      show_header: true,
      show_unit_selector: true,
      language: "en",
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
});
