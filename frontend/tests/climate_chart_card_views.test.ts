import { describe, expect, it, vi } from "vitest";

import { MeltemClimateChartCard } from "../src/cards/climate_chart/climate-chart-card.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HassWebSocketMessage } from "../src/types.ts";
import { makeHouseCompareMeta, mustQuery, queryAll } from "./helpers/climate_chart.ts";
import {
  makeClimateCompareUnit,
  makeHouseClimateHistoryMeta,
  makeClimateHistoryMeta as sampleMeta,
  TEST_NOW_MS,
} from "./helpers/fixtures.ts";
import { makeMockHass, makeSubHass, mockCallWS, mountCard } from "./helpers/hass.ts";

defineElementOnce("mv-test-climate-chart-card", MeltemClimateChartCard);

describe("MeltemClimateChartCard house, multi-room & humidity views", () => {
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
    expect(legBtns[0].hasAttribute("aria-label")).toBe(false);
    expect(legBtns[0].textContent).toContain("Room 1");
    expect(legBtns[0].textContent).toContain("20.0");
    const legendGroup = legEl.shadowRoot?.querySelector(".mc-legend");
    expect(legendGroup?.getAttribute("role")).toBe("group");
    expect(legendGroup?.getAttribute("aria-label")).toBe("Toggle Temperature series");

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

    // Summary mode renders Room avg, Supply avg, Outdoor, Room range band, toolbar excluded-unit tooltip,
    // and hides open-in-new because multi-unit averages have no single backing HA entity.
    expect(el.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain("Room avg");
    expect(el.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain("Room range");
    expect(el.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain("Supply avg");
    expect(el.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain("Outdoor");
    expect(el.shadowRoot?.querySelector(".mc-sensor-hint")).toBeNull();
    const excludedTip = el.shadowRoot?.querySelector(".mc-room-count-wrap mv-tooltip");
    expect(excludedTip?.getAttribute("text")).toContain("Hallway");
    expect(excludedTip?.getAttribute("label")).toBe("Units without room temperature sensor");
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
    expect(singleEl.shadowRoot?.querySelector(".mc-sensor-hint")).toBeNull();
    expect(
      singleEl.shadowRoot?.querySelector(".mc-room-count-wrap mv-tooltip")?.getAttribute("text"),
    ).toContain("Hallway");
    expect(singleEl.shadowRoot?.querySelector(".mc-summary-row")?.textContent).toContain("1 room");
    singleEl.remove();

    // default_house_temp_mode: "rooms" opens individual room curves immediately with Outdoor hidden,
    // and dynamic setConfig updates switch between rooms and summary without redundant Recorder fetches.
    const roomsDefaultCalls: Array<Record<string, unknown>> = [];
    const roomsDefaultEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      {
        scope: "house",
        default_metric: "temp",
        default_house_temp_mode: "rooms",
        language: "en",
      },
      makeMockHass({
        callWS: async (msg) => {
          roomsDefaultCalls.push(msg as Record<string, unknown>);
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
      expect(roomsDefaultEl.shadowRoot?.querySelectorAll("button.mc-leg-btn")).toHaveLength(3);
    });
    const initModeBtns = queryAll<HTMLButtonElement>(
      roomsDefaultEl.shadowRoot,
      ".mc-temp-mode .mv-seg-btn",
    );
    expect(initModeBtns[1].getAttribute("aria-pressed")).toBe("true");
    const initLegBtns = queryAll<HTMLButtonElement>(roomsDefaultEl.shadowRoot, "button.mc-leg-btn");
    expect(initLegBtns[0].textContent).toContain("Living Room");
    expect(initLegBtns[1].textContent).toContain("Bedroom");
    expect(initLegBtns[2].textContent).toContain("Outdoor");
    expect(initLegBtns[2].classList.contains("is-hidden")).toBe(true);

    const callsBeforeConfigSwitch = roomsDefaultCalls.length;
    roomsDefaultEl.setConfig({
      scope: "house",
      default_metric: "temp",
      default_house_temp_mode: "summary",
      language: "en",
    });
    await roomsDefaultEl.updateComplete;
    expect(roomsDefaultCalls.length).toBe(callsBeforeConfigSwitch);
    expect(roomsDefaultEl.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain(
      "Room avg",
    );

    // Invalid default_house_temp_mode normalizes safely to summary.
    roomsDefaultEl.setConfig({
      scope: "house",
      default_metric: "temp",
      default_house_temp_mode: "invalid" as unknown as "rooms",
      language: "en",
    });
    await roomsDefaultEl.updateComplete;
    expect(
      queryAll<HTMLButtonElement>(
        roomsDefaultEl.shadowRoot,
        ".mc-temp-mode .mv-seg-btn",
      )[0].getAttribute("aria-pressed"),
    ).toBe("true");
    roomsDefaultEl.remove();

    // Plain-unit-only room labels the temperature tab "Exhaust" / "Fortluft" and omits redundant single-series legend.
    const plainRoomMeta = sampleMeta({
      unit_key: "slave_4",
      name: "Bath",
      profile_label: "M-WRG-S",
      entities: {
        supply_air_flow: "sensor.bath_supply_flow",
        extract_air_flow: "sensor.bath_extract_flow",
        exhaust_temperature: "sensor.bath_exhaust_temp",
      },
      live: {
        supply_air_flow: 30,
        extract_air_flow: 30,
        exhaust_temperature: 11.4,
      },
    });
    const plainEl = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { unit: "slave_4", default_metric: "temp", language: "en" },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return plainRoomMeta;
          return {
            "sensor.bath_exhaust_temp": [
              { s: "10.8", lu: t0 / 1000 },
              { s: "11.4", lu: t1 / 1000 },
            ],
          };
        },
      }),
    );
    await vi.waitFor(() => {
      expect(plainEl.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });
    expect(plainEl.shadowRoot?.getElementById("mc-tab-temp")?.textContent).toContain("Exhaust");
    expect(plainEl.shadowRoot?.querySelector(".mc-legend")).toBeNull();
    plainEl.setConfig({ unit: "slave_4", default_metric: "temp", language: "de" });
    await vi.waitFor(() => {
      expect(plainEl.shadowRoot?.getElementById("mc-tab-temp")?.textContent).toContain("Fortluft");
    });
    plainEl.remove();
  });

  it("renders plain-unit house Exhaust tab, house Airflow Total|Rooms, DIN ref lines, status bands, and 1y statistics", async () => {
    const wsCalls: Record<string, unknown>[] = [];
    const nowMs = TEST_NOW_MS;
    const t0 = nowMs - 4 * 3_600_000;
    const t1 = nowMs - 2 * 3_600_000;
    const t2 = nowMs - 1 * 3_600_000;

    const plainHouseMeta = makeHouseClimateHistoryMeta({
      din_moisture_protection_m3h: 45,
      din_nominal_m3h: 120,
      status_entities: {
        intensive: ["binary_sensor.living_intensive"],
        frost_protection_active: ["binary_sensor.living_frost"],
      },
      entities: {
        supply_air_flow: "sensor.gw_supply",
        extract_air_flow: "sensor.gw_extract",
        airflow_balance: "sensor.gw_delta",
        outdoor_air_temperature: "sensor.weather_outdoor",
      },
      live: {
        supply_air_flow: 80,
        extract_air_flow: 80,
        airflow_balance: 0,
        outdoor_air_temperature: 4.8,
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
          live: { supply_air_flow: 50, extract_air_flow: 50, exhaust_temperature: 9.5 },
        }),
        makeClimateCompareUnit({
          key: "slave_3",
          name: "Bath",
          entities: {
            supply_air_flow: "sensor.bath_sup_flow",
            extract_air_flow: "sensor.bath_ext_flow",
            exhaust_temperature: "sensor.bath_exhaust",
          },
          live: { supply_air_flow: 30, extract_air_flow: 30, exhaust_temperature: 11.2 },
        }),
      ],
    });

    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { scope: "house", default_metric: "airflow", default_range: "24h", language: "en" },
      makeMockHass({
        callWS: async (msg) => {
          wsCalls.push(msg as Record<string, unknown>);
          if (msg.type === "meltem_ventilation/climate_history_meta") return plainHouseMeta;
          if (msg.type === "history/history_during_period") {
            const out: Record<string, unknown[]> = {};
            for (const id of (msg.entity_ids as string[]) ?? []) {
              if (id === "binary_sensor.living_intensive") {
                out[id] = [
                  { s: "off", lu: t0 / 1000 },
                  { s: "on", lu: t1 / 1000 },
                  { s: "off", lu: t2 / 1000 },
                ];
              } else if (id === "binary_sensor.living_frost") {
                out[id] = [{ s: "off", lu: t0 / 1000 }];
              } else if (id === "sensor.gw_supply") {
                out[id] = [
                  { s: "60", lu: t0 / 1000 },
                  { s: "100", lu: t1 / 1000 },
                  { s: "80", lu: t2 / 1000 },
                ];
              } else if (id === "sensor.gw_extract") {
                out[id] = [
                  { s: "60", lu: t0 / 1000 },
                  { s: "0", lu: t1 / 1000 },
                  { s: "80", lu: t2 / 1000 },
                ];
              } else if (id.includes("exhaust")) {
                const v = id.includes("living") ? 9.5 : 11.2;
                out[id] = [
                  { s: String(v - 0.5), lu: t0 / 1000 },
                  { s: String(v), lu: t2 / 1000 },
                ];
              } else if (id === "sensor.weather_outdoor") {
                out[id] = [
                  { s: "4.2", lu: t0 / 1000 },
                  { s: "4.8", lu: t2 / 1000 },
                ];
              } else {
                out[id] = [
                  { s: "40", lu: t0 / 1000 },
                  { s: "50", lu: t2 / 1000 },
                ];
              }
            }
            return out;
          }
          if (msg.type === "recorder/statistics_during_period") {
            const out: Record<string, unknown[]> = {};
            for (const id of (msg.statistic_ids as string[]) ?? []) {
              out[id] = [
                {
                  start: nowMs - 60 * 86_400_000,
                  mean: 70,
                  min: 40,
                  max: 110,
                },
                {
                  start: nowMs - 30 * 86_400_000,
                  mean: 85,
                  min: 50,
                  max: 130,
                },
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
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });

    // House Total airflow shows DIN FL & NL reference lines + badges, status bands (intensive + cross_vent, NOT frost), and Avg summary.
    expect(el.shadowRoot?.querySelectorAll(".mc-din-badge")).toHaveLength(2);
    expect(el.shadowRoot?.querySelectorAll(".mc-status-band").length).toBeGreaterThanOrEqual(2);
    const legendText = el.shadowRoot?.querySelector(".mc-legend")?.textContent ?? "";
    expect(legendText).toContain("FL");
    expect(legendText).toContain("NL");
    expect(legendText).toContain("Intensive");
    expect(legendText).toContain("Cross-vent / 1-way");
    expect(legendText).not.toContain("Frost protection");
    expect(el.shadowRoot?.querySelector(".mc-summary-row")?.textContent).toContain("Avg");

    // Switch Airflow to Rooms mode -> hides DIN ref lines and displays per-room legend curves.
    const airflowModeBtns = queryAll<HTMLButtonElement>(
      el.shadowRoot,
      ".mc-airflow-mode .mv-seg-btn",
    );
    expect(airflowModeBtns).toHaveLength(2);
    airflowModeBtns[1].click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".mc-din-badge")).toHaveLength(0);
    });
    expect(el.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain("Living");
    expect(el.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain("Bath");

    // Switch to 1y (365d) range -> requests daily statistics and renders daily-average summary.
    const rangeBtns = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-ranges .mv-seg-btn");
    expect(rangeBtns).toHaveLength(5);
    rangeBtns[4].click();
    await vi.waitFor(() => {
      expect(
        wsCalls.some((c) => c.type === "recorder/statistics_during_period" && c.period === "day"),
      ).toBe(true);
      expect(el.shadowRoot?.querySelector(".mc-summary-row")?.textContent).toContain("1y range");
      expect(el.shadowRoot?.querySelector(".mc-summary-row")?.textContent).toContain("Daily avg");
    });

    // Switch to Exhaust tab (plain-unit house) -> shows Summary|Rooms toggle and external Outdoor series.
    mustQuery<HTMLButtonElement>(el.shadowRoot, "#mc-tab-temp").click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.getElementById("mc-tab-temp")?.textContent).toContain("Exhaust");
      expect(el.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain("Exhaust avg");
      expect(el.shadowRoot?.querySelector(".mc-legend")?.textContent).toContain("Outdoor");
    });
    expect(el.shadowRoot?.querySelectorAll(".mc-temp-mode .mv-seg-btn")).toHaveLength(2);
    el.remove();
  });

  it("handles balanced house cross-ventilation, instant Total/Rooms toggle with 0 extra WS calls, dynamic config refetch, stacked status lanes, DIN imperial tooltip + collision separation, and exact 365d stats", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const t0 = nowMs - 6 * 3_600_000;
    const t1 = nowMs - 4 * 3_600_000;
    const t2 = nowMs - 1_000; // right near window end to test right-edge clamping
    const wsCalls: Array<Record<string, unknown>> = [];

    const houseMeta = makeHouseClimateHistoryMeta({
      din_moisture_protection_m3h: 48,
      din_nominal_m3h: 52, // close to FL -> tests vertical collision avoidance
      entities: {
        supply_air_flow: "sensor.gw_supply",
        extract_air_flow: "sensor.gw_extract",
      },
      live: {
        supply_air_flow: 60,
        extract_air_flow: 60,
      },
      status_entities: {
        intensive: ["binary_sensor.living_intensive"],
        frost_protection_active: ["binary_sensor.living_frost"],
      },
      compare_units: [
        makeClimateCompareUnit({
          key: "slave_2",
          name: "Living",
          entities: {
            supply_air_flow: "sensor.living_sup",
            extract_air_flow: "sensor.living_ext",
          },
          live: { supply_air_flow: 60, extract_air_flow: 0 },
        }),
        makeClimateCompareUnit({
          key: "slave_3",
          name: "Bath",
          entities: {
            supply_air_flow: "sensor.bath_sup",
            extract_air_flow: "sensor.bath_ext",
          },
          live: { supply_air_flow: 0, extract_air_flow: 60 },
        }),
      ],
    });

    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { scope: "house", default_metric: "airflow", default_range: "24h", language: "en" },
      makeMockHass({
        states: {
          "sensor.gw_supply": { state: "35", attributes: { unit_of_measurement: "ft³/min" } },
          "sensor.gw_extract": { state: "35", attributes: { unit_of_measurement: "ft³/min" } },
          "sensor.living_sup": { state: "35", attributes: { unit_of_measurement: "ft³/min" } },
          "sensor.living_ext": { state: "0", attributes: { unit_of_measurement: "ft³/min" } },
          "sensor.bath_sup": { state: "0", attributes: { unit_of_measurement: "ft³/min" } },
          "sensor.bath_ext": { state: "35", attributes: { unit_of_measurement: "ft³/min" } },
        },
        callWS: async (msg) => {
          wsCalls.push(msg as Record<string, unknown>);
          if (msg.type === "meltem_ventilation/climate_history_meta") return houseMeta;
          if (msg.type === "history/history_during_period") {
            // Balanced house cross-ventilation: gateway total is 35/35 while Living is 35/0 and Bath is 0/35.
            // Also inject > 220 dense points to verify pre-downsampling cross-vent detection.
            const denseSup: Array<{ s: string; lu: number }> = [];
            const denseExt: Array<{ s: string; lu: number }> = [];
            for (let i = 0; i < 240; i += 1) {
              const ts = (t0 + i * 60_000) / 1000;
              denseSup.push({ s: i >= 120 ? "35" : "20", lu: ts });
              denseExt.push({ s: i >= 120 ? "0" : "20", lu: ts });
            }
            return {
              "sensor.gw_supply": [
                { s: "40", lu: t0 / 1000 },
                { s: "35", lu: t1 / 1000 },
              ],
              "sensor.gw_extract": [
                { s: "40", lu: t0 / 1000 },
                { s: "35", lu: t1 / 1000 },
              ],
              "sensor.living_sup": denseSup,
              "sensor.living_ext": denseExt,
              "sensor.bath_sup": [
                { s: "20", lu: t0 / 1000 },
                { s: "0", lu: t1 / 1000 },
              ],
              "sensor.bath_ext": [
                { s: "20", lu: t0 / 1000 },
                { s: "35", lu: t1 / 1000 },
              ],
              "binary_sensor.living_intensive": [
                { s: "off", lu: t0 / 1000 },
                { s: "on", lu: t1 / 1000 },
              ],
              "binary_sensor.living_frost": [
                { s: "off", lu: t0 / 1000 },
                { s: "on", lu: t2 / 1000 },
              ],
            };
          }
          if (msg.type === "recorder/statistics_during_period") {
            const out: Record<string, unknown[]> = {};
            for (const id of (msg.statistic_ids as string[]) ?? []) {
              out[id] = Array.from({ length: 365 }, (_, day) => ({
                start: nowMs - (365 - day) * 86_400_000,
                mean: 30 + (day % 10),
                min: 20,
                max: 50,
              }));
            }
            return out;
          }
          return {};
        },
      }),
      { clientWidth: 760 },
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
    });

    // 1. Balanced house cross-ventilation detected alongside intensive + frost in 3 distinct stacked y-lanes!
    const bands = queryAll<SVGRectElement>(el.shadowRoot, ".mc-status-band");
    expect(bands).toHaveLength(3);
    const bandYs = new Set(bands.map((b) => b.getAttribute("y")));
    expect(bandYs.size).toBe(3);
    // Right-edge clamping: every status band stays within [0, 400].
    for (const band of bands) {
      const x = Number(band.getAttribute("x"));
      const w = Number(band.getAttribute("width"));
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(400.01);
    }

    // 2. DIN legend toggle buttons use imperial ft³/min tooltips (NO hardcoded m³/h!).
    const dinLegendTitles = queryAll<HTMLElement>(el.shadowRoot, ".mc-legend .mc-leg-btn[title]")
      .map((item) => item.getAttribute("title") ?? "")
      .filter((t) => t.includes("DIN 1946-6"));
    expect(dinLegendTitles).toHaveLength(2);
    for (const title of dinLegendTitles) {
      expect(title).toContain("ft³/min");
      expect(title).not.toContain("m³/h");
    }

    // 3. Close DIN FL & NL badges are separated vertically (>= 14%) and clamped within 8%..84%.
    const dinBadges = queryAll<HTMLElement>(el.shadowRoot, ".mc-din-badge");
    expect(dinBadges).toHaveLength(2);
    const badgeTops = dinBadges.map((b) => Number.parseFloat(b.style.top)).sort((a, b) => a - b);
    expect(badgeTops[0]).toBeGreaterThanOrEqual(8);
    expect(badgeTops[1]).toBeLessThanOrEqual(84);
    expect(badgeTops[1] - badgeTops[0]).toBeGreaterThanOrEqual(13.9);

    // 4. Switching Total -> Rooms is instant with ZERO extra history WS fetch, and Bath shows 35 ft³/min (max of 0/35)!
    const historyCallsBefore = wsCalls.filter(
      (c) => c.type === "history/history_during_period",
    ).length;
    const modeBtns = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-airflow-mode .mv-seg-btn");
    modeBtns[1].click();
    await el.updateComplete;
    const historyCallsAfter = wsCalls.filter(
      (c) => c.type === "history/history_during_period",
    ).length;
    expect(historyCallsAfter).toBe(historyCallsBefore);
    const roomsLegend = el.shadowRoot?.querySelector(".mc-legend")?.textContent ?? "";
    expect(roomsLegend).toContain("Living");
    expect(roomsLegend).toContain("Bath");
    expect(roomsLegend).toContain("35\u00a0ft³/min");

    // 5. Dynamic setConfig({ default_house_airflow_mode: "total" }) switches back cleanly and triggers refetch when unit differs.
    el.setConfig({
      scope: "house",
      default_metric: "airflow",
      default_range: "24h",
      default_house_airflow_mode: "total",
      language: "en",
    });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll(".mc-din-badge")).toHaveLength(2);

    // When room sensors use a different display unit (L/s) than gateway total (ft³/min),
    // dynamic setConfig({ default_house_airflow_mode: "rooms" }) triggers a fresh WS fetch!
    el.hass = makeMockHass({
      states: {
        "sensor.gw_supply": { state: "35", attributes: { unit_of_measurement: "ft³/min" } },
        "sensor.gw_extract": { state: "35", attributes: { unit_of_measurement: "ft³/min" } },
        "sensor.living_sup": { state: "16.7", attributes: { unit_of_measurement: "L/s" } },
        "sensor.living_ext": { state: "0", attributes: { unit_of_measurement: "L/s" } },
        "sensor.bath_sup": { state: "0", attributes: { unit_of_measurement: "L/s" } },
        "sensor.bath_ext": { state: "16.7", attributes: { unit_of_measurement: "L/s" } },
      },
      callWS: async (msg) => {
        wsCalls.push(msg as Record<string, unknown>);
        if (msg.type === "meltem_ventilation/climate_history_meta") return houseMeta;
        if (msg.type === "recorder/statistics_during_period") {
          const out: Record<string, unknown[]> = {};
          for (const id of (msg.statistic_ids as string[]) ?? []) {
            out[id] = Array.from({ length: 365 }, (_, day) => ({
              start: nowMs - (365 - day) * 86_400_000,
              mean: 30 + (day % 10),
              min: 20,
              max: 50,
            }));
          }
          return out;
        }
        return {
          "sensor.gw_supply": [{ s: "35", lu: t1 / 1000 }],
          "sensor.gw_extract": [{ s: "35", lu: t1 / 1000 }],
          "sensor.living_sup": [{ s: "16.7", lu: t1 / 1000 }],
          "sensor.living_ext": [{ s: "0", lu: t1 / 1000 }],
          "sensor.bath_sup": [{ s: "0", lu: t1 / 1000 }],
          "sensor.bath_ext": [{ s: "16.7", lu: t1 / 1000 }],
        };
      },
    });
    const callsBeforeDynamicCfg = wsCalls.filter(
      (c) => c.type === "history/history_during_period",
    ).length;
    el.setConfig({
      scope: "house",
      default_metric: "airflow",
      default_range: "24h",
      default_house_airflow_mode: "rooms",
      language: "en",
    });
    await vi.waitFor(() => {
      expect(
        wsCalls.filter((c) => c.type === "history/history_during_period").length,
      ).toBeGreaterThan(callsBeforeDynamicCfg);
      expect(el.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("L/s");
    });

    // 6. Switching to 1y (365d) keeps all 365 exact daily statistics points without downsampling!
    const rangeBtns = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-ranges .mv-seg-btn");
    rangeBtns[4].click();
    await vi.waitFor(() => {
      expect(
        wsCalls.some((c) => c.type === "recorder/statistics_during_period" && c.period === "day"),
      ).toBe(true);
    });
    // Switch back to Total to check exact 365 daily points preserved in seriesMap.
    el.setConfig({
      scope: "house",
      default_metric: "airflow",
      default_range: "365d",
      default_house_airflow_mode: "total",
      language: "en",
    });
    await vi.waitFor(() => {
      const seriesCtrl = (el as unknown as { _series: { seriesMap: Record<string, unknown[]> } })
        ._series;
      expect(seriesCtrl.seriesMap.supply_air_flow).toHaveLength(365);
    });
    el.remove();
  });

  it("activates 16-room band + focus mode, caps tooltip rows with overflow count, renders midnight header & DE DIN range labels", async () => {
    const nowMs = Date.parse("2026-12-23T14:00:00Z");
    const t0 = nowMs - 20 * 3_600_000;
    const t1 = nowMs - 4 * 3_600_000;
    const compareUnits = Array.from({ length: 16 }, (_, idx) => {
      const num = idx + 1;
      const key = `slave_${num + 1}`;
      return {
        key,
        name: `Room ${num}`,
        available: true,
        profile_label: "M-WRG-II (-FC)",
        entities: {
          co2_extract_air: `sensor.room_${num}_co2`,
        },
        live: {
          co2_extract_air: 500 + num * 40,
        },
      };
    });
    const house16Meta = makeHouseClimateHistoryMeta({
      server_now_utc: new Date(nowMs).toISOString(),
      compare_units: compareUnits,
      available_units: compareUnits.map((u) => ({
        key: u.key,
        name: u.name,
        available: true,
        profile_label: u.profile_label,
      })),
    });

    const callWS = mockCallWS(async (msg) => {
      if (msg.type === "meltem_ventilation/climate_history_meta") return house16Meta;
      const ids = (msg.entity_ids as string[]) ?? [];
      const res: Record<string, unknown[]> = {};
      for (let i = 0; i < ids.length; i += 1) {
        const val = 500 + i * 40;
        res[ids[i]] = [
          { s: String(val), lu: t0 / 1000 },
          { s: String(val + 30), lu: t1 / 1000 },
        ];
      }
      return res;
    });

    const el = mountCard<MeltemClimateChartCard>(
      "mv-test-climate-chart-card",
      { scope: "house", default_metric: "co2", default_range: "24h", language: "de" },
      makeMockHass({
        config: { unit_system: { temperature: "°C" }, time_zone: "Europe/Berlin" } as never,
        callWS,
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mc-focus-mode")).not.toBeNull();
    });

    // German DIN range labels (`6 h`, `24 h`, `7 T`, `30 T`, `1 J`) rendered cleanly.
    const rangeTexts = queryAll(el.shadowRoot, ".mc-ranges .mv-seg-btn").map((b) =>
      b.textContent?.trim(),
    );
    expect(rangeTexts).toEqual(["6\u00a0h", "24\u00a0h", "7\u00a0T", "30\u00a0T", "1\u00a0J"]);

    // Midnight label sits in .mc-plot-header above the plot (not overlapping curves inside .mc-plot-wrap).
    expect(el.shadowRoot?.querySelector(".mc-plot-header .mc-midnight-lbl")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".mc-plot-wrap .mc-midnight-lbl")).toBeNull();

    // SVG omits preserveAspectRatio="none".
    const svgEl = el.shadowRoot?.querySelector(".mc-plot-svg");
    expect(svgEl?.getAttribute("preserveAspectRatio")).toBeNull();

    // Default Band + focus mode shows House mean + 2 default focus rooms (highest & lowest) + min-max band.
    const focusBtns = queryAll<HTMLButtonElement>(el.shadowRoot, ".mc-focus-mode .mv-seg-btn");
    expect(focusBtns[0].getAttribute("aria-pressed")).toBe("true");
    expect(focusBtns[1].textContent?.trim()).toContain("16");
    expect(el.shadowRoot?.querySelectorAll(".mc-legend .mc-leg-btn:not(.is-hidden)")).toHaveLength(
      2,
    );

    // Switching to All (16) and keyboard-scrubbing caps tooltip to 6 rows + "+10 weitere Räume".
    focusBtns[1].click();
    await el.updateComplete;
    const plotWrap = mustQuery(el.shadowRoot, ".mc-plot-wrap");
    plotWrap.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll(".mc-tooltip .mc-tt-row")).toHaveLength(6);
    expect(el.shadowRoot?.querySelector(".mc-tooltip .mc-tt-more")?.textContent?.trim()).toBe(
      "+10 weitere Räume",
    );
    el.remove();
  });
});
