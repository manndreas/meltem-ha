import { render } from "lit";
import { describe, expect, it, vi } from "vitest";

import {
  computeTabLiveSummary,
  createChartTextHelper,
  HOUSE_SELECTOR_VALUE,
  renderAirflowBalanceChip,
  renderChartHeader,
  renderSummaryText,
  renderUnitSwitcher,
} from "../src/cards/climate_chart/climate-chart-chrome.ts";
import {
  type ChartSeriesDescriptor,
  HOUSE_EXHAUST_AVG_KEY,
  HOUSE_OUTDOOR_TEMP_KEY,
  HOUSE_SUPPLY_AVG_KEY,
  HOUSE_TEMP_AVG_KEY,
} from "../src/cards/climate_chart/climate-chart-logic.ts";
import type { PlotGeometry } from "../src/cards/climate_chart/climate-chart-plot.ts";
import { mountTemplate, mustQuery } from "./helpers/climate_chart.ts";
import {
  makeClimateCompareUnit,
  makeHouseClimateHistoryMeta,
  makeClimateHistoryMeta as sampleMeta,
  TEST_NOW_MS,
} from "./helpers/fixtures.ts";

describe("climate-chart-chrome helpers", () => {
  function makePlotGeometry(overrides: Partial<PlotGeometry> = {}): PlotGeometry {
    const meta = overrides.meta ?? sampleMeta();
    const startMs = Date.parse("2026-12-22T00:00:00Z");
    const endMs = TEST_NOW_MS;
    return {
      cacheKey: "test",
      meta,
      seriesMap: {},
      effectiveMap: {},
      visibleSeries: [],
      hasPoints: true,
      startMs,
      endMs,
      plotWidth: 400,
      plotHeight: 164,
      timeZone: undefined,
      stepMode: "linear",
      threshold: null,
      thresholdY: null,
      thresholdActive: null,
      showMinMaxEnv: false,
      showHouseRoomBand: false,
      isMultiRoomBandActive: false,
      bandRoomCount: 0,
      yDomain: { min: 0, max: 100, ticks: [0, 50, 100] },
      yDecimals: 0,
      widestTick: "100",
      anchorPoints: [],
      tempDelta: { gainPath: "", coolingPath: "", avgDelta: null, mode: "none" },
      minMaxPath: "",
      seriesItems: [],
      xTicks: [],
      midnightMarkers: [],
      bounds: { min: 20, max: 40 },
      allDinRefLines: [],
      dinRefLines: [],
      statusBands: [],
      ...overrides,
    };
  }

  it("createChartTextHelper works when destructured and resolves labels safely across EN and DE", () => {
    const enText = createChartTextHelper("en");
    const { metricTabLabel, metricAriaLabel, seriesLabel } = enText;

    expect(metricTabLabel("airflow")).toBe("Airflow");
    expect(metricTabLabel("temp")).toBe("Temps");
    expect(metricTabLabel("co2")).toBe("CO₂");
    expect(metricTabLabel("voc")).toBe("VOC");
    expect(metricTabLabel("humidity")).toBe("Humidity");
    expect(metricTabLabel("hrv")).toBe("HRV");
    expect(metricTabLabel("thermal")).toBe("Heat");

    expect(metricAriaLabel("temp")).toBe("Temperature");
    expect(metricAriaLabel("hrv")).toBe("HRV efficiency");
    expect(metricAriaLabel("airflow")).toBe("Airflow");
    expect(metricAriaLabel("thermal")).toBe("Heat");

    expect(seriesLabel({ key: "k1", labelText: "  Living Room  ", color: "#000" })).toBe(
      "Living Room",
    );
    expect(seriesLabel({ key: "k2", labelText: "   ", labelKey: "supply", color: "#000" })).toBe(
      "Supply",
    );
    expect(seriesLabel({ key: "k3", labelKey: "series_room_temp", color: "#000" })).toBe(
      "Room (extract)",
    );
    expect(
      seriesLabel({
        key: "k4",
        labelKey: "nonexistent_runtime_key" as ChartSeriesDescriptor["labelKey"],
        color: "#000",
      }),
    ).toBe("k4");
    expect(seriesLabel({ key: "raw_key", color: "#000" })).toBe("raw_key");

    const deText = createChartTextHelper("de");
    expect(deText.metricTabLabel("temp")).toBe("Temp.");
    expect(deText.metricAriaLabel("temp")).toBe("Temperatur");
    expect(deText.metricAriaLabel("hrv")).toBe("WRG-Wirkungsgrad");
    expect(deText.seriesLabel({ key: "s", labelKey: "supply", color: "#000" })).toBe("Zuluft");

    // Exhaust-only plain unit metadata relabels the temperature tab & ARIA metric label to Exhaust / Fortluft.
    const exhaustOnlyMeta = sampleMeta({
      entities: {
        supply_air_flow: "sensor.bath_supply",
        exhaust_temperature: "sensor.bath_exhaust",
      },
    });
    expect(enText.metricTabLabel("temp", exhaustOnlyMeta)).toBe("Exhaust");
    expect(enText.metricAriaLabel("temp", exhaustOnlyMeta)).toBe("Exhaust");
    expect(deText.metricTabLabel("temp", exhaustOnlyMeta)).toBe("Fortluft");
    expect(deText.metricAriaLabel("temp", exhaustOnlyMeta)).toBe("Fortluft");
    expect(enText.metricTabLabel("temp", sampleMeta())).toBe("Temps");
    expect(enText.metricAriaLabel("temp", sampleMeta())).toBe("Temperature");
  });

  it("computeTabLiveSummary formats multi-room ranges, negative spans, humidity normalization, and single-room fallbacks", () => {
    const en = createChartTextHelper("en");
    const de = createChartTextHelper("de");

    // Multi-room: all unavailable -> em-dash.
    const multiMeta = makeHouseClimateHistoryMeta({
      entities: {},
      live: {},
      compare_units: [
        makeClimateCompareUnit({
          key: "u1",
          name: "Room 1",
          entities: {
            extract_air_temperature: "sensor.r1_t",
            humidity_extract_air: "sensor.r1_rh",
            absolute_humidity_extract_air: "sensor.r1_abs",
            co2_extract_air: "sensor.r1_co2",
            heat_recovery_efficiency: "sensor.r1_hrv",
          },
          live: {
            extract_air_temperature: -5.2,
            humidity_extract_air: 47,
            absolute_humidity_extract_air: 8.6,
            co2_extract_air: 840,
            heat_recovery_efficiency: 87.1,
          },
        }),
        makeClimateCompareUnit({
          key: "u2",
          name: "Room 2",
          entities: {
            extract_air_temperature: "sensor.r2_t",
            humidity_extract_air: "sensor.r2_rh",
            absolute_humidity_extract_air: "sensor.r2_abs",
            co2_extract_air: "sensor.r2_co2",
            heat_recovery_efficiency: "sensor.r2_hrv",
          },
          live: {
            extract_air_temperature: -1.4,
            humidity_extract_air: 55,
            absolute_humidity_extract_air: 10.4,
            co2_extract_air: 1120,
            heat_recovery_efficiency: 87.4,
          },
        }),
      ],
    });

    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: multiMeta,
        states: {
          "sensor.r1_t": { state: "unavailable" },
          "sensor.r2_t": { state: "unknown" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "—" });

    // Negative upper bound separates en-dash from typographic minus so "–−" never collides.
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: multiMeta,
        states: undefined,
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "−5.2 – −1.4\u00a0°C" });

    // Mixed sign stays compact; German DIN 5008 decimal comma & % spacing applied.
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: multiMeta,
        states: {
          "sensor.r1_t": { state: "-2.0" },
          "sensor.r2_t": { state: "18.5" },
        },
        humidityMode: "rh",
        text: de,
      }),
    ).toEqual({ text: "−2,0–18,5\u00a0°C" });

    // Single live room and < 0.05 spread collapse cleanly.
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: multiMeta,
        states: {
          "sensor.r1_t": { state: "21.02" },
          "sensor.r2_t": { state: "21.06" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "21.1\u00a0°C" });
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: multiMeta,
        states: {
          "sensor.r1_t": { state: "21.6" },
          "sensor.r2_t": { state: "unavailable" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "21.6\u00a0°C" });

    // Multi-room RH, abs humidity (g/m³), CO2, HRV, and explicit g/m³ attribute unit.
    expect(
      computeTabLiveSummary({
        metric: "humidity",
        meta: multiMeta,
        states: undefined,
        humidityMode: "rh",
        text: de,
      }),
    ).toEqual({ text: "47–55\u00a0%" });
    expect(
      computeTabLiveSummary({
        metric: "humidity",
        meta: multiMeta,
        states: undefined,
        humidityMode: "abs",
        text: de,
      }),
    ).toEqual({ text: "8,6–10,4\u00a0g/m³" });
    expect(
      computeTabLiveSummary({
        metric: "humidity",
        meta: multiMeta,
        states: {
          "sensor.r1_rh": { state: "8.6", attributes: { unit_of_measurement: "g/m³" } },
          "sensor.r2_rh": { state: "10.4", attributes: { unit_of_measurement: "g/m³" } },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "8.6–10.4\u00a0g/m³" });
    expect(
      computeTabLiveSummary({
        metric: "co2",
        meta: multiMeta,
        states: undefined,
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "840–1120\u00a0ppm" });
    expect(
      computeTabLiveSummary({
        metric: "hrv",
        meta: multiMeta,
        states: undefined,
        humidityMode: "rh",
        text: de,
      }),
    ).toEqual({ text: "87\u00a0%" });

    // Non-finite converted value (1e308 °C -> °F overflow Infinity) is ignored cleanly.
    const overflowMeta = sampleMeta({
      entities: { extract_air_temperature: "sensor.living_extract_temp" },
      live: { extract_air_temperature: 1e308 },
    });
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: overflowMeta,
        states: undefined,
        fallbackTempUnit: "°F",
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "—" });

    // Single-room airflow: balanced, unbalanced (with srText), L/s decimals, supply-only, extract-only, and none.
    const baseMeta = sampleMeta();
    expect(
      computeTabLiveSummary({
        metric: "airflow",
        meta: baseMeta,
        states: {
          "sensor.living_supply_flow": { state: "40" },
          "sensor.living_extract_flow": { state: "40" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "40\u00a0m³/h" });
    expect(
      computeTabLiveSummary({
        metric: "airflow",
        meta: baseMeta,
        states: {
          "sensor.living_supply_flow": {
            state: "11.1",
            attributes: { unit_of_measurement: "L/s" },
          },
          "sensor.living_extract_flow": {
            state: "9.7",
            attributes: { unit_of_measurement: "L/s" },
          },
        },
        humidityMode: "rh",
        text: de,
      }),
    ).toEqual({
      text: "11,1\u00a0↑ / 9,7\u00a0↓\u00a0L/s",
      srText: "Zuluft 11,1\u00a0L/s, Abluft 9,7\u00a0L/s",
    });
    expect(
      computeTabLiveSummary({
        metric: "airflow",
        meta: baseMeta,
        states: {
          "sensor.living_supply_flow": { state: "40" },
          "sensor.living_extract_flow": { state: "unavailable" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "40\u00a0m³/h" });
    expect(
      computeTabLiveSummary({
        metric: "airflow",
        meta: baseMeta,
        states: {
          "sensor.living_supply_flow": { state: "unavailable" },
          "sensor.living_extract_flow": { state: "35" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "35\u00a0m³/h" });
    expect(
      computeTabLiveSummary({
        metric: "airflow",
        meta: baseMeta,
        states: {
          "sensor.living_supply_flow": { state: "unavailable" },
          "sensor.living_extract_flow": { state: "unavailable" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "—" });

    // Single-room temp fallback chain reaches outdoor_air_temperature, plus Kelvin unit.
    const outdoorOnlyMeta = sampleMeta({
      entities: { outdoor_air_temperature: "sensor.living_outdoor_temp" },
      live: { outdoor_air_temperature: 5.0 },
    });
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: outdoorOnlyMeta,
        states: undefined,
        fallbackTempUnit: "K",
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "278.1\u00a0K" });

    // Humidity capability normalization: abs requested on RH-only falls back to RH; rh requested on abs-only uses abs.
    expect(
      computeTabLiveSummary({
        metric: "humidity",
        meta: baseMeta,
        states: undefined,
        humidityMode: "abs",
        text: en,
      }),
    ).toEqual({ text: "55%" });
    const absOnlyMeta = sampleMeta({
      entities: { absolute_humidity_supply_air: "sensor.living_abs_sup" },
      live: { absolute_humidity_supply_air: 7.4 },
    });
    expect(
      computeTabLiveSummary({
        metric: "humidity",
        meta: absOnlyMeta,
        states: undefined,
        humidityMode: "rh",
        text: de,
      }),
    ).toEqual({ text: "7,4\u00a0g/m³" });

    // VOC fallback to extract & thermal fallback to heat_loss_power in kW.
    const vocThermalMeta = sampleMeta({
      entities: {
        voc_extract_air: "sensor.living_voc_ext",
        heat_loss_power: "sensor.living_loss",
      },
      live: {
        voc_extract_air: 420,
        heat_loss_power: 150,
      },
    });
    expect(
      computeTabLiveSummary({
        metric: "voc",
        meta: vocThermalMeta,
        states: undefined,
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "420\u00a0ppm" });
    expect(
      computeTabLiveSummary({
        metric: "thermal",
        meta: vocThermalMeta,
        states: {
          "sensor.living_loss": { state: "0.15", attributes: { unit_of_measurement: "kW" } },
        },
        humidityMode: "rh",
        text: de,
      }),
    ).toEqual({ text: "0,15\u00a0kW" });
  });

  it("renderUnitSwitcher syncs wide pills, offline indicators, blank names, stale targets, and dynamic dirty <select> options", () => {
    const en = createChartTextHelper("en");
    const onSelect = vi.fn();
    const meta = sampleMeta({
      available_units: [
        { key: "slave_2", name: "Living room", available: true },
        { key: "slave_3", name: "Bath", available: false },
        { key: "slave_4", name: "   ", available: true },
      ],
    });

    // Wide pills mode: click handlers, offline dot + sr-only + title, and blank-name fallback to key.
    const wideHost = mountTemplate(
      renderUnitSwitcher({
        meta,
        selectedTarget: "   ",
        isWideHeader: true,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    const pills = Array.from(wideHost.querySelectorAll<HTMLButtonElement>(".mc-unit-pills button"));
    expect(pills).toHaveLength(4);
    expect(pills[0].getAttribute("title")).toBe("Whole house");
    expect(pills[1].getAttribute("aria-pressed")).toBe("true");
    expect(pills[2].querySelector(".mc-unit-offline-dot")).not.toBeNull();
    expect(pills[2].querySelector(".mv-sr-only")?.textContent).toContain("offline");
    expect(pills[2].getAttribute("title")).toBe("Bath (offline)");
    expect(pills[3].querySelector(".mc-unit-pill-text")?.textContent).toBe("slave_4");
    expect(pills[3].getAttribute("title")).toBe("slave_4");

    pills[0].click();
    pills[2].click();
    expect(onSelect.mock.calls).toEqual([[HOUSE_SELECTOR_VALUE], ["slave_3"]]);

    // Narrow <select>: stale non-empty selectedTarget not in available_units renders disabled "—" placeholder.
    onSelect.mockClear();
    const selHost = document.createElement("div");
    render(
      renderUnitSwitcher({
        meta,
        selectedTarget: "deleted_unit",
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
      selHost,
    );
    const select = mustQuery<HTMLSelectElement>(selHost, "select.mc-unit-select");
    expect(select.value).toBe("");
    expect(select.options[0].disabled).toBe(true);
    expect(select.options[0].textContent?.trim()).toBe("—");
    expect(select.options[3].textContent?.trim()).toBe("Bath (offline)");

    // Simulate user interacting with <select> (dirty value flag), then dynamically adding & selecting a new option.
    select.value = "slave_2";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onSelect).toHaveBeenCalledWith("slave_2");

    const addedMeta = sampleMeta({
      unit_key: "slave_5",
      available_units: [
        ...meta.available_units,
        { key: "slave_5", name: "Office", available: true },
      ],
    });
    render(
      renderUnitSwitcher({
        meta: addedMeta,
        selectedTarget: "slave_5",
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
      selHost,
    );
    expect(select.value).toBe("slave_5");

    // Removing earlier option shifts DOM indices in-place; .selected keeps "slave_5" selected instead of snapping to index 0.
    const trimmedMeta = sampleMeta({
      unit_key: "slave_5",
      available_units: [
        { key: "slave_3", name: "Bath", available: false },
        { key: "slave_5", name: "Office", available: true },
      ],
    });
    render(
      renderUnitSwitcher({
        meta: trimmedMeta,
        selectedTarget: "slave_5",
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
      selHost,
    );
    expect(select.value).toBe("slave_5");

    // Non-value / empty change events are ignored cleanly, and null currentTarget falls back to target.
    onSelect.mockClear();
    const emptyEv = new Event("change");
    Object.defineProperty(emptyEv, "currentTarget", { value: { value: "" }, configurable: true });
    select.dispatchEvent(emptyEv);
    const malformedEv = new Event("change");
    Object.defineProperty(malformedEv, "currentTarget", { value: {}, configurable: true });
    select.dispatchEvent(malformedEv);
    expect(onSelect).not.toHaveBeenCalled();

    const targetFallbackEv = new Event("change");
    Object.defineProperty(targetFallbackEv, "currentTarget", { value: null, configurable: true });
    select.dispatchEvent(targetFallbackEv);
    expect(onSelect).toHaveBeenCalledWith("slave_5");

    // Unit-switcher pill with empty key & name omits empty title attribute.
    const blankUnitHost = mountTemplate(
      renderUnitSwitcher({
        meta: sampleMeta({
          unit_key: null,
          available_units: [{ key: "", name: "   ", available: true }],
        }),
        selectedTarget: null,
        isWideHeader: true,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    const blankBtn = blankUnitHost.querySelectorAll<HTMLButtonElement>(".mc-unit-pills button")[1];
    expect(blankBtn.hasAttribute("title")).toBe(false);
  });

  it("renderChartHeader uses semantic h2, valid block trailing container, omits empty trailing, and guards blank names", () => {
    const en = createChartTextHelper("en");
    const onSelect = vi.fn();

    // show_header: false returns nothing.
    expect(
      mountTemplate(
        renderChartHeader({
          meta: sampleMeta(),
          config: { show_header: false },
          selectedTarget: null,
          isWideHeader: false,
          text: en,
          onSelectTarget: onSelect,
        }),
      ).innerHTML,
    ).toBe("<!---->");

    // Wide selector wraps unit pills inside a block <div class="mc-header-right"> and renders <h2 class="mv-card-title">.
    const selHeader = mountTemplate(
      renderChartHeader({
        meta: sampleMeta(),
        config: { show_unit_selector: true },
        selectedTarget: null,
        isWideHeader: true,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    expect(selHeader.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Ventilation & climate history",
    );
    expect(selHeader.querySelector("div.mc-header-right .mc-unit-pills")).not.toBeNull();
    expect(selHeader.querySelector("span.mc-header-right")).toBeNull();

    // Blank room name falls back to chart title; profile badge defaults to hidden (opt-in via show_profile_badge: true).
    const defaultProfileHeader = mountTemplate(
      renderChartHeader({
        meta: sampleMeta({ name: "   ", profile_label: "M-WRG-II (-FC)" }),
        config: {},
        selectedTarget: null,
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    expect(defaultProfileHeader.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Ventilation & climate history",
    );
    expect(defaultProfileHeader.querySelector(".mc-header-right")).toBeNull();
    expect(defaultProfileHeader.querySelector(".mv-icon-badge")).not.toBeNull();
    expect(defaultProfileHeader.querySelector(".mv-icon-badge.is-warn")).toBeNull();

    // Explicit show_profile_badge: true shows the profile chip; unavailable & not-found states tint the icon badge.
    const optInProfileHeader = mountTemplate(
      renderChartHeader({
        meta: sampleMeta({ available: false, profile_label: "M-WRG-II (-FC)" }),
        config: { show_profile_badge: true },
        selectedTarget: null,
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    const optInChips = Array.from(
      optInProfileHeader.querySelectorAll(".mc-header-right .mv-chip"),
    ).map((chip) => chip.textContent?.trim());
    expect(optInChips).toEqual(["Live paused", "M-WRG-II (-FC)"]);
    expect(optInProfileHeader.querySelector(".mv-icon-badge.is-warn")).not.toBeNull();

    // Gateway-disconnected state renders muted Gateway offline chip and calm off icon badge.
    const gwOfflineHeader = mountTemplate(
      renderChartHeader({
        meta: sampleMeta({ available: false, gateway_connected: false }),
        config: {},
        selectedTarget: null,
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    const gwChip = gwOfflineHeader.querySelector(".mc-header-right .mv-chip.is-muted");
    expect(gwChip?.textContent?.trim()).toBe("Gateway offline");
    expect(gwChip?.getAttribute("title")).toContain("Meltem gateway is disconnected");
    expect(gwOfflineHeader.querySelector(".mv-icon-badge.is-off")).not.toBeNull();

    const notFoundHeader = mountTemplate(
      renderChartHeader({
        meta: sampleMeta({ found: false }),
        config: {},
        selectedTarget: null,
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    expect(notFoundHeader.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    expect(notFoundHeader.querySelector(".mc-header-right")).toBeNull();

    // Whitespace profile_label omits trailing container even when show_profile_badge is true.
    const blankHeader = mountTemplate(
      renderChartHeader({
        meta: sampleMeta({ name: "   ", profile_label: "   " }),
        config: { show_profile_badge: true },
        selectedTarget: null,
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    expect(blankHeader.querySelector(".mc-header-right")).toBeNull();

    // House scope picks house_compare vs house title depending on compare_units.
    const housePlain = mountTemplate(
      renderChartHeader({
        meta: makeHouseClimateHistoryMeta({ compare_units: [] }),
        config: {},
        selectedTarget: null,
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    expect(housePlain.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Whole-house airflow history",
    );
    const houseCompare = mountTemplate(
      renderChartHeader({
        meta: makeHouseClimateHistoryMeta({
          compare_units: [
            makeClimateCompareUnit({
              key: "slave_2",
              name: "Living",
              entities: { extract_air_temperature: "sensor.t" },
              live: { extract_air_temperature: 21 },
            }),
          ],
        }),
        config: {},
        selectedTarget: null,
        isWideHeader: false,
        text: en,
        onSelectTarget: onSelect,
      }),
    );
    expect(houseCompare.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Room climate comparison",
    );
  });

  it("renderAirflowBalanceChip classifies balanced vs unbalanced accurately across units, rounding boundaries, and live outages", () => {
    const en = createChartTextHelper("en");
    const de = createChartTextHelper("de");
    const meta = sampleMeta();

    // -0.5 m³/h rounds to 0 m³/h -> must render "Balanced", never "Balance 0 m³/h".
    const halfNegHost = mountTemplate(
      renderAirflowBalanceChip({
        meta,
        states: {
          "sensor.living_supply_flow": { state: "40.0" },
          "sensor.living_extract_flow": { state: "40.5" },
        },
        displayUnit: "m³/h",
        text: en,
      }),
    );
    expect(halfNegHost.querySelector(".mv-chip.is-ok")?.textContent?.trim()).toBe("Balanced");

    // +0.4 m³/min is a 24 m³/h imbalance -> must NOT be falsely classified as Balanced.
    const m3MinHost = mountTemplate(
      renderAirflowBalanceChip({
        meta,
        states: {
          "sensor.living_supply_flow": {
            state: "1.0",
            attributes: { unit_of_measurement: "m³/min" },
          },
          "sensor.living_extract_flow": {
            state: "0.6",
            attributes: { unit_of_measurement: "m³/min" },
          },
        },
        displayUnit: "m³/min",
        text: en,
      }),
    );
    expect(m3MinHost.querySelector(".mv-chip.is-info")?.textContent?.trim()).toBe(
      "Balance +0.4\u00a0m³/min",
    );

    // L/s small negative delta shows signed German delta; sub-0.05 L/s shows Balanced.
    const lpsNegHost = mountTemplate(
      renderAirflowBalanceChip({
        meta,
        states: {
          "sensor.living_supply_flow": { state: "10.8" },
          "sensor.living_extract_flow": { state: "11.1" },
        },
        displayUnit: "L/s",
        text: de,
      }),
    );
    expect(lpsNegHost.querySelector(".mv-chip.is-info")?.textContent?.trim()).toBe(
      "Bilanz −0,3\u00a0L/s",
    );

    // Live "unavailable" on supply/extract suppresses chip even if meta.live.airflow_balance exists.
    const offlineHost = mountTemplate(
      renderAirflowBalanceChip({
        meta,
        states: {
          "sensor.living_supply_flow": { state: "unavailable" },
          "sensor.living_extract_flow": { state: "35" },
        },
        displayUnit: "m³/h",
        text: en,
      }),
    );
    expect(offlineHost.querySelector(".mv-chip")).toBeNull();

    // Fallback to airflow_balance when supply/extract are absent; non-finite difference returns nothing.
    const balanceOnlyMeta = sampleMeta({
      entities: { airflow_balance: "sensor.living_balance" },
      live: { airflow_balance: -8 },
    });
    const fallbackHost = mountTemplate(
      renderAirflowBalanceChip({
        meta: balanceOnlyMeta,
        states: undefined,
        displayUnit: "m³/h",
        text: en,
      }),
    );
    expect(fallbackHost.querySelector(".mv-chip.is-info")?.textContent?.trim()).toBe(
      "Balance −8\u00a0m³/h",
    );

    const overflowHost = mountTemplate(
      renderAirflowBalanceChip({
        meta,
        states: {
          "sensor.living_supply_flow": { state: "1e308" },
          "sensor.living_extract_flow": { state: "-1e308" },
        },
        displayUnit: "m³/h",
        text: en,
      }),
    );
    expect(overflowHost.querySelector(".mv-chip")).toBeNull();
  });

  it("renderSummaryText guards non-finite bounds/deltas/peaks, formats cooling/outdoor/30d summaries, and hides decorative separators", () => {
    const en = createChartTextHelper("en");
    const meta = sampleMeta();

    // Non-finite bounds fall back cleanly to metric tab label.
    const nanBoundsHost = mountTemplate(
      renderSummaryText({
        meta,
        states: undefined,
        metric: "co2",
        seriesRange: "24h",
        geom: makePlotGeometry({ bounds: { min: Number.NaN, max: 900 } }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "ppm",
        text: en,
      }),
    );
    expect(nanBoundsHost.textContent?.trim()).toBe("CO₂");

    // Temperature cooling + outdoor span fallback + 30d Daily avg with aria-hidden middot separators.
    const outdoorDesc: ChartSeriesDescriptor = {
      key: "outdoor_air_temperature",
      labelKey: "outdoor_air",
      color: "#26a69a",
    };
    const coolingHost = mountTemplate(
      renderSummaryText({
        meta,
        states: undefined,
        metric: "temp",
        seriesRange: "30d",
        geom: makePlotGeometry({
          visibleSeries: [outdoorDesc],
          effectiveMap: {
            outdoor_air_temperature: [
              { t: 1_000, v: 26.0 },
              { t: 2_000, v: 31.2 },
            ],
          },
          tempDelta: { gainPath: "", coolingPath: "M0,0", avgDelta: -4.5, mode: "cooling" },
          bounds: { min: 26.0, max: 31.2 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "°C",
        text: en,
      }),
    );
    expect(coolingHost.textContent).toContain("Avg cooling −4.5\u00a0°C");
    expect(coolingHost.textContent).toContain("Outdoor 26.0\u00a0°C – 31.2\u00a0°C");
    expect(coolingHost.textContent).toContain("Daily avg");
    expect(coolingHost.querySelectorAll('.mc-span-text[aria-hidden="true"]')).toHaveLength(2);

    // Temperature with non-finite avgDelta and missing room/outdoor series data falls through to default window span.
    const fallbackTempHost = mountTemplate(
      renderSummaryText({
        meta,
        states: undefined,
        metric: "temp",
        seriesRange: "7d",
        geom: makePlotGeometry({
          visibleSeries: [
            { key: "extract_air_temperature", color: "#f57c00" },
            { key: "outdoor_air_temperature", color: "#26a69a" },
          ],
          effectiveMap: {},
          tempDelta: { gainPath: "", coolingPath: "", avgDelta: Number.NaN, mode: "none" },
          bounds: { min: 10, max: 14 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "°C",
        text: en,
      }),
    );
    expect(fallbackTempHost.textContent).toContain("7d range: 10.0\u00a0°C – 14.0\u00a0°C");
    expect(fallbackTempHost.textContent).toContain("Hourly avg");

    // Humidity peak: flat rounded values (55.0..55.2%) suppress redundant Peak; genuine peak shows aria-hidden separator.
    const humDesc: ChartSeriesDescriptor = { key: "humidity_extract_air", color: "#0288d1" };
    const flatPeakHost = mountTemplate(
      renderSummaryText({
        meta,
        states: undefined,
        metric: "humidity",
        seriesRange: "24h",
        geom: makePlotGeometry({
          visibleSeries: [humDesc],
          effectiveMap: {
            humidity_extract_air: [
              { t: Date.parse("2026-12-22T12:00:00Z"), v: 55.0 },
              { t: Date.parse("2026-12-22T14:00:00Z"), v: 55.2 },
            ],
          },
          bounds: { min: 55.0, max: 55.2 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "%",
        text: en,
      }),
    );
    expect(flatPeakHost.textContent).not.toContain("Peak");

    const realPeakHost = mountTemplate(
      renderSummaryText({
        meta,
        states: undefined,
        metric: "co2",
        seriesRange: "24h",
        geom: makePlotGeometry({
          visibleSeries: [{ key: "co2_extract_air", color: "#8b5cf6" }],
          effectiveMap: {
            co2_extract_air: [
              { t: Date.parse("2026-12-22T12:00:00Z"), v: 650 },
              { t: Date.parse("2026-12-22T15:30:00Z"), v: 1050 },
            ],
          },
          bounds: { min: 650, max: 1050 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "ppm",
        text: en,
      }),
    );
    expect(realPeakHost.textContent).toContain("Avg 850\u00a0ppm");
    expect(realPeakHost.textContent).toContain("Peak 1050\u00a0ppm");
    expect(realPeakHost.querySelectorAll('.mc-span-text[aria-hidden="true"]')).toHaveLength(2);

    // Non-finite peak timestamp and empty effectiveMap entry are guarded cleanly without showing "(—)".
    const badPeakTsHost = mountTemplate(
      renderSummaryText({
        meta,
        states: undefined,
        metric: "co2",
        seriesRange: "24h",
        geom: makePlotGeometry({
          visibleSeries: [{ key: "co2_extract_air", color: "#8b5cf6" }],
          effectiveMap: {
            co2_extract_air: [{ t: Number.NaN, v: 1050 }],
          },
          bounds: { min: 650, max: 1050 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "ppm",
        text: en,
      }),
    );
    expect(badPeakTsHost.textContent).not.toContain("Peak");

    const missingPrimaryPtsHost = mountTemplate(
      renderSummaryText({
        meta,
        states: undefined,
        metric: "voc",
        seriesRange: "6h",
        geom: makePlotGeometry({
          visibleSeries: [{ key: "voc_supply_air", color: "#db2777" }],
          effectiveMap: {},
          bounds: { min: 200, max: 400 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "ppm",
        text: en,
      }),
    );
    expect(missingPrimaryPtsHost.textContent).not.toContain("Peak");
  });

  it("computeTabLiveSummary and renderSummaryText format whole-house temperature summaries across Summary, Rooms, single-climate, and outdoor states", () => {
    const en = createChartTextHelper("en");
    const houseMeta = makeHouseClimateHistoryMeta({
      compare_units: [
        makeClimateCompareUnit({
          key: "slave_2",
          name: "Living",
          entities: {
            extract_air_temperature: "sensor.living_t",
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
            extract_air_temperature: "sensor.bed_t",
            supply_air_temperature: "sensor.bed_sup",
            outdoor_air_temperature: "sensor.bed_out",
          },
          live: {
            extract_air_temperature: 19.4,
            supply_air_temperature: 17.8,
            outdoor_air_temperature: 7.4,
          },
        }),
      ],
    });

    // Tab badge strictly reflects indoor room temperatures (never polluted by 7.4 °C outdoor).
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: houseMeta,
        states: undefined,
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "19.4–22.0\u00a0°C" });

    // Offline indoor sensors return "—" instead of falling back to outdoor temp.
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: houseMeta,
        states: {
          "sensor.living_t": { state: "unavailable" },
          "sensor.bed_t": { state: "unavailable" },
          "sensor.living_out": { state: "7.4" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "—" });

    // Single finite room temp or negative spread uses single value / spaced dash.
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: houseMeta,
        states: {
          "sensor.living_t": { state: "21.0" },
          "sensor.bed_t": { state: "21.0" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "21.0\u00a0°C" });
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: houseMeta,
        states: {
          "sensor.living_t": { state: "-1.0" },
          "sensor.bed_t": { state: "-4.0" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "−4.0 – −1.0\u00a0°C" });

    // 0 extract sensors (supply + outdoor only): picks Supply live reading, never mixes Supply & Outdoor into a fake spread!
    const supplyOutdoorOnlyMeta = makeHouseClimateHistoryMeta({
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
      ],
    });
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: supplyOutdoorOnlyMeta,
        states: undefined,
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "19.0\u00a0°C" });
    expect(
      computeTabLiveSummary({
        metric: "temp",
        meta: supplyOutdoorOnlyMeta,
        states: {
          "sensor.living_sup": { state: "unavailable" },
          "sensor.living_out": { state: "unavailable" },
        },
        humidityMode: "rh",
        text: en,
      }),
    ).toEqual({ text: "—" });

    // Summary mode toolbar row shows compact room count, indoor span, outdoor span, and 7d avg label without repeating "Rooms".
    const summaryHost = mountTemplate(
      renderSummaryText({
        meta: houseMeta,
        states: undefined,
        metric: "temp",
        seriesRange: "7d",
        geom: makePlotGeometry({
          visibleSeries: [
            { key: HOUSE_TEMP_AVG_KEY, color: "#f57c00", aggregateKind: "house_room_avg" },
            { key: HOUSE_SUPPLY_AVG_KEY, color: "#0288d1", aggregateKind: "house_supply_avg" },
            { key: HOUSE_OUTDOOR_TEMP_KEY, color: "#26a69a", aggregateKind: "house_outdoor_avg" },
          ],
          effectiveMap: {
            [HOUSE_TEMP_AVG_KEY]: [
              { t: 1000, v: 20.5, min: 18.8, max: 22.4 },
              { t: 2000, v: 20.7, min: 19.4, max: 22.0 },
            ],
            [HOUSE_OUTDOOR_TEMP_KEY]: [
              { t: 1000, v: 4.2 },
              { t: 2000, v: 7.4 },
            ],
          },
          bounds: { min: 4.2, max: 22.4 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "°C",
        text: en,
      }),
    );
    expect(summaryHost.textContent).toContain("2 rooms");
    expect(summaryHost.textContent).toContain("18.8–22.4\u00a0°C");
    expect(summaryHost.textContent).not.toContain("Rooms 18.8");
    expect(summaryHost.textContent).toContain("Outdoor 4.2–7.4\u00a0°C");
    expect(summaryHost.textContent).toContain("Hourly avg");

    // Rooms mode with 1 visible room uses singular "1 room" and compact range.
    const singleVisibleRoomHost = mountTemplate(
      renderSummaryText({
        meta: houseMeta,
        states: undefined,
        metric: "temp",
        seriesRange: "24h",
        geom: makePlotGeometry({
          visibleSeries: [{ key: "room_slave_2", color: "#0288d1" }],
          effectiveMap: {
            room_slave_2: [
              { t: 1000, v: 21.0 },
              { t: 2000, v: 22.0 },
            ],
          },
          bounds: { min: 21.0, max: 22.0 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "°C",
        text: en,
      }),
    );
    expect(singleVisibleRoomHost.textContent).toContain("1 room");
    expect(singleVisibleRoomHost.textContent).toContain("21.0–22.0\u00a0°C");
    expect(singleVisibleRoomHost.textContent).not.toContain("Outdoor");

    // Supply-only visible falls back gracefully to window span WITHOUT printing a bogus "1 room" count,
    // and still mounts the excluded-sensor tooltip when plain units lack a room temperature sensor.
    const mixedHouseMeta = makeHouseClimateHistoryMeta({
      available_units: [
        { key: "slave_2", name: "Living", available: true },
        { key: "slave_3", name: "Bedroom", available: true },
        { key: "slave_4", name: "Hallway", available: true },
        { key: "slave_5", name: "  ", available: true },
      ],
      compare_units: houseMeta.compare_units,
    });
    const mixedSummaryHost = mountTemplate(
      renderSummaryText({
        meta: mixedHouseMeta,
        states: undefined,
        metric: "temp",
        seriesRange: "24h",
        geom: makePlotGeometry({
          meta: mixedHouseMeta,
          visibleSeries: [
            { key: HOUSE_TEMP_AVG_KEY, color: "#f57c00", aggregateKind: "house_room_avg" },
          ],
          effectiveMap: {
            [HOUSE_TEMP_AVG_KEY]: [
              { t: 1000, v: 20.5, min: 19.0, max: 22.0 },
              { t: 2000, v: 20.7, min: 19.4, max: 22.0 },
            ],
          },
          bounds: { min: 19.0, max: 22.0 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "°C",
        text: en,
      }),
    );
    const roomTip = mixedSummaryHost.querySelector(".mc-room-count-wrap mv-tooltip");
    expect(roomTip?.getAttribute("label")).toBe("Units without room temperature sensor");
    expect(roomTip?.getAttribute("text")).toBe("Without room temperature sensor: Hallway, slave_5");

    const outdoorOnlyMixedHost = mountTemplate(
      renderSummaryText({
        meta: mixedHouseMeta,
        states: undefined,
        metric: "temp",
        seriesRange: "24h",
        geom: makePlotGeometry({
          meta: mixedHouseMeta,
          visibleSeries: [
            { key: HOUSE_OUTDOOR_TEMP_KEY, color: "#26a69a", aggregateKind: "house_outdoor_avg" },
          ],
          effectiveMap: {
            [HOUSE_OUTDOOR_TEMP_KEY]: [
              { t: 1000, v: 4.2 },
              { t: 2000, v: 7.4 },
            ],
          },
          bounds: { min: 4.2, max: 7.4 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "°C",
        text: en,
      }),
    );
    expect(outdoorOnlyMixedHost.querySelector(".mc-summary-row mv-tooltip")).not.toBeNull();

    const supplyOnlyHost = mountTemplate(
      renderSummaryText({
        meta: mixedHouseMeta,
        states: undefined,
        metric: "temp",
        seriesRange: "24h",
        geom: makePlotGeometry({
          meta: mixedHouseMeta,
          visibleSeries: [
            { key: HOUSE_SUPPLY_AVG_KEY, color: "#0288d1", aggregateKind: "house_supply_avg" },
          ],
          effectiveMap: {
            [HOUSE_SUPPLY_AVG_KEY]: [
              { t: 1000, v: 18.0 },
              { t: 2000, v: 19.6 },
            ],
          },
          bounds: { min: 18.0, max: 19.6 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "°C",
        text: en,
      }),
    );
    expect(supplyOnlyHost.textContent).toContain("24h range: 18.0\u00a0°C – 19.6\u00a0°C");
    expect(supplyOnlyHost.textContent).not.toContain("1 room");
    expect(supplyOnlyHost.querySelector(".mc-summary-row mv-tooltip")).not.toBeNull();
  });

  it("uses exhaust-specific excluded tooltip, renders Avg for single-room temp without dir=ltr on localized mean, and keeps airflow-only house title", () => {
    const en = createChartTextHelper("en");
    const de = createChartTextHelper("de");

    // Plain-unit exhaust house with one unit lacking exhaust_temperature uses no_exhaust_sensor_hint.
    const plainExhaustHouse = makeHouseClimateHistoryMeta({
      available_units: [
        { key: "slave_2", name: "Living", available: true },
        { key: "slave_3", name: "Bath", available: true },
        { key: "slave_4", name: "Hallway", available: true },
      ],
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
    const exhaustSummaryEn = mountTemplate(
      renderSummaryText({
        meta: plainExhaustHouse,
        states: undefined,
        metric: "temp",
        seriesRange: "24h",
        geom: makePlotGeometry({
          meta: plainExhaustHouse,
          visibleSeries: [
            { key: HOUSE_EXHAUST_AVG_KEY, color: "#f57c00", aggregateKind: "house_exhaust_avg" },
          ],
          effectiveMap: {
            [HOUSE_EXHAUST_AVG_KEY]: [
              { t: 1000, v: 9.0, min: 8.5, max: 9.5 },
              { t: 2000, v: 11.0, min: 10.5, max: 11.5 },
            ],
          },
          bounds: { min: 8.5, max: 11.5 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "°C",
        text: en,
      }),
    );
    const tipEn = exhaustSummaryEn.querySelector(".mc-room-count-wrap mv-tooltip");
    expect(tipEn?.getAttribute("text")).toBe("Without exhaust air temperature sensor: Hallway");
    expect(tipEn?.getAttribute("label")).toBe("Units without exhaust temperature sensor");
    // Localized summary_avg uses bare <bdi> without dir="ltr".
    const meanBdi = Array.from(exhaustSummaryEn.querySelectorAll("bdi")).find((b) =>
      b.textContent?.includes("Avg"),
    );
    expect(meanBdi).toBeDefined();
    expect(meanBdi?.getAttribute("dir")).toBeNull();

    const exhaustSummaryDe = mountTemplate(
      renderSummaryText({
        meta: plainExhaustHouse,
        states: undefined,
        metric: "temp",
        seriesRange: "24h",
        geom: makePlotGeometry({
          meta: plainExhaustHouse,
          visibleSeries: [
            { key: HOUSE_EXHAUST_AVG_KEY, color: "#f57c00", aggregateKind: "house_exhaust_avg" },
          ],
          effectiveMap: {
            [HOUSE_EXHAUST_AVG_KEY]: [{ t: 1000, v: 10.0 }],
          },
          bounds: { min: 10.0, max: 10.0 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "°C",
        text: de,
      }),
    );
    const tipDe = exhaustSummaryDe.querySelector(".mc-room-count-wrap mv-tooltip");
    expect(tipDe?.getAttribute("text")).toBe("Ohne Fortlufttemperatursensor: Hallway");
    expect(tipDe?.getAttribute("label")).toBe("Geräte ohne Fortluftsensor");

    // Single-room extract temperature renders Avg mean alongside Room span.
    const singleRoomTemp = mountTemplate(
      renderSummaryText({
        meta: sampleMeta(),
        states: undefined,
        metric: "temp",
        seriesRange: "24h",
        geom: makePlotGeometry({
          visibleSeries: [{ key: "extract_air_temperature", color: "#f57c00" }],
          effectiveMap: {
            extract_air_temperature: [
              { t: 1000, v: 20.0 },
              { t: 2000, v: 22.0 },
            ],
          },
          bounds: { min: 20.0, max: 22.0 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "°C",
        text: en,
      }),
    );
    expect(singleRoomTemp.textContent).toContain("Avg 21.0\u00a0°C");
    expect(singleRoomTemp.textContent).toContain("Room 20.0\u00a0°C – 22.0\u00a0°C");

    // Single visible room in house temperature view also renders Avg mean.
    const singleHouseRoom = mountTemplate(
      renderSummaryText({
        meta: plainExhaustHouse,
        states: undefined,
        metric: "temp",
        seriesRange: "24h",
        geom: makePlotGeometry({
          meta: plainExhaustHouse,
          visibleSeries: [{ key: "room_slave_2", color: "#0288d1" }],
          effectiveMap: {
            room_slave_2: [
              { t: 1000, v: 9.0 },
              { t: 2000, v: 11.0 },
            ],
          },
          bounds: { min: 9.0, max: 11.0 },
        }),
        seriesMatches: true,
        renderHumidityMode: "rh",
        displayUnit: "°C",
        text: en,
      }),
    );
    expect(singleHouseRoom.textContent).toContain("Avg 10.0\u00a0°C");

    // Airflow-only house compare_units use Whole-house airflow history title instead of Room climate comparison.
    const airflowOnlyHouse = makeHouseClimateHistoryMeta({
      compare_units: [
        makeClimateCompareUnit({
          key: "slave_2",
          name: "Living",
          entities: {
            supply_air_flow: "sensor.living_sup",
            extract_air_flow: "sensor.living_ext",
          },
        }),
      ],
    });
    const headerHost = mountTemplate(
      renderChartHeader({
        meta: airflowOnlyHouse,
        config: { scope: "house", show_header: true },
        selectedTarget: null,
        isWideHeader: false,
        text: en,
        onSelectTarget: vi.fn(),
      }),
    );
    expect(headerHost.querySelector(".mv-card-title")?.textContent?.trim()).toBe(
      "Whole-house airflow history",
    );
  });
});
