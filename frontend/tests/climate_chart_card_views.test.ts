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
import { makeMockHass, makeSubHass, mountCard } from "./helpers/hass.ts";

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
