import { describe, expect, it, vi } from "vitest";

import { MeltemClimateMatrixCard } from "../src/cards/climate_matrix/climate-matrix-card.ts";
import {
  buildMatrixGridTemplate,
  countMatrixColumns,
  detectMatrixColumns,
  formatMatrixAirflow,
  matrixHumidityTone,
  matrixModeBadge,
  matrixVocTone,
  summarizeMatrix,
} from "../src/cards/climate_matrix/climate-matrix-logic.ts";
import { co2ChipTone, formatDehumTooltip } from "../src/cards/shared.ts";
import { CLIMATE_MATRIX_CARD_I18N } from "../src/generated/i18n/climate_matrix.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  makeClimateMatrixPayload as sampleMatrix,
  makeClimateMatrixUnit as sampleUnit,
} from "./helpers/fixtures.ts";
import { captureEvents, makeMockHass, makeSubHass, mockCallWS, mountCard } from "./helpers/hass.ts";

defineElementOnce("mv-test-climate-matrix-card", MeltemClimateMatrixCard);

describe("climate matrix pure logic", () => {
  it("detects active capability columns, grid template, tones, airflow, mode badges, and tooltips", () => {
    const en = CLIMATE_MATRIX_CARD_I18N.en;
    const common = COMMON_UI_I18N.en;

    const fullCols = detectMatrixColumns(sampleMatrix().units);
    expect(fullCols).toEqual({
      hasTemp: true,
      hasHumidity: true,
      hasCo2: true,
      hasVoc: true,
      hasHrv: true,
      hasDehum: true,
    });
    expect(buildMatrixGridTemplate(fullCols).split("minmax(").length - 1).toBe(8);
    expect(countMatrixColumns(fullCols)).toBe(8);

    const plainCols = detectMatrixColumns([sampleMatrix().units[2]]);
    expect(plainCols).toEqual({
      hasTemp: false,
      hasHumidity: false,
      hasCo2: false,
      hasVoc: false,
      hasHrv: false,
      hasDehum: false,
    });
    expect(buildMatrixGridTemplate(plainCols).split("minmax(").length - 1).toBe(2);
    expect(countMatrixColumns(plainCols)).toBe(2);

    expect(co2ChipTone(null)).toBe("neutral");
    expect(co2ChipTone(650)).toBe("ok");
    expect(co2ChipTone(950)).toBe("warn");
    expect(co2ChipTone(1250)).toBe("error");

    expect(matrixVocTone(null)).toBe("neutral");
    expect(matrixVocTone(300)).toBe("ok");
    expect(matrixVocTone(600)).toBe("warn");
    expect(matrixVocTone(1100)).toBe("error");

    expect(matrixHumidityTone(null)).toBe("neutral");
    expect(matrixHumidityTone(50)).toBe("neutral");
    expect(matrixHumidityTone(28)).toBe("warn");
    expect(matrixHumidityTone(68)).toBe("warn");

    expect(formatMatrixAirflow(null, null)).toEqual({ text: "—", split: false, known: false });
    expect(formatMatrixAirflow(40, 40)).toEqual({
      text: "40\u00a0m³/h",
      split: false,
      known: true,
    });
    expect(formatMatrixAirflow(50, 0)).toEqual({ text: "50↑/0↓", split: true, known: true });
    expect(formatMatrixAirflow(50, null)).toEqual({ text: "50↑/—↓", split: true, known: true });

    expect(matrixModeBadge(sampleUnit({ available: false }), en, common).tone).toBe("error");
    expect(matrixModeBadge(sampleUnit({ frost_protection_active: true }), en, common).label).toBe(
      "Frost",
    );
    expect(matrixModeBadge(sampleUnit({ intensive_active: true }), en, common).label).toBe(
      "Intensive",
    );
    expect(matrixModeBadge(sampleUnit({ operation_mode: "automatic" }), en, common).label).toBe(
      "Auto",
    );
    expect(
      matrixModeBadge(sampleUnit({ operation_mode: "humidity_control" }), en, common).label,
    ).toBe("Humidity");
    expect(matrixModeBadge(sampleUnit({ operation_mode: "co2_control" }), en, common).label).toBe(
      "CO₂",
    );
    expect(matrixModeBadge(sampleUnit({ operation_mode: "unbalanced" }), en, common).label).toBe(
      "Unbalanced",
    );
    expect(matrixModeBadge(sampleUnit({ operation_mode: "off" }), en, common).label).toBe("Off");
    expect(
      matrixModeBadge(
        sampleUnit({ operation_mode: null, supply_air_flow: 0, extract_air_flow: 0 }),
        en,
        common,
      ).label,
    ).toBe("Off");
    expect(
      matrixModeBadge(
        sampleUnit({ operation_mode: null, supply_air_flow: 50, extract_air_flow: 20 }),
        en,
        common,
      ).label,
    ).toBe("Unbalanced");
    expect(
      matrixModeBadge(
        sampleUnit({ operation_mode: null, supply_air_flow: null, extract_air_flow: null }),
        en,
        common,
      ).label,
    ).toBe("Unknown");
    expect(matrixModeBadge(sampleUnit({ operation_mode: "manual" }), en, common).label).toBe(
      "Manual",
    );

    expect(summarizeMatrix([sampleUnit()])).toEqual({
      total: 1,
      offline: 0,
      highCo2: 0,
      tone: "green",
    });
    expect(summarizeMatrix(sampleMatrix().units).tone).toBe("amber");
    expect(summarizeMatrix([sampleUnit({ available: false })]).tone).toBe("red");

    const u = sampleUnit();
    expect(
      formatDehumTooltip(
        u.dehumidification_possible,
        u.absolute_humidity_supply_air,
        u.absolute_humidity_extract_air,
        "en",
      ),
    ).toContain("7.4 g/m³");
    expect(formatDehumTooltip(false, null, null, "en")).toContain("—");
  });

  it("handles capability detection fallbacks, entity-only offline rooms, non-finite values, and missing entities", () => {
    const emptyUnit = sampleUnit({
      extract_air_temperature: null,
      humidity_extract_air: null,
      co2_extract_air: null,
      voc_supply_air: null,
      voc_extract_air: null,
      heat_recovery_efficiency: null,
      heat_recovery_power_w: null,
      dehumidification_possible: null,
      entities: {},
    });

    expect(detectMatrixColumns([])).toEqual({
      hasTemp: false,
      hasHumidity: false,
      hasCo2: false,
      hasVoc: false,
      hasHrv: false,
      hasDehum: false,
    });

    // Non-finite numbers and blank/whitespace entity IDs never falsely enable columns.
    expect(
      detectMatrixColumns([
        {
          ...emptyUnit,
          extract_air_temperature: Number.NaN,
          humidity_extract_air: Number.POSITIVE_INFINITY,
          co2_extract_air: Number.NEGATIVE_INFINITY,
          voc_supply_air: Number.NaN,
          voc_extract_air: Number.POSITIVE_INFINITY,
          heat_recovery_efficiency: Number.NaN,
          heat_recovery_power_w: Number.NEGATIVE_INFINITY,
          dehumidification_possible: undefined as unknown as null,
          entities: {
            extract_air_temperature: "   ",
            humidity_extract_air: "",
            co2_extract_air: " \t ",
            voc_supply_air: "",
            voc_extract_air: "  ",
            heat_recovery_efficiency: "",
            heat_recovery_power: " ",
            dehumidification_possible: "",
          },
        },
        {
          ...emptyUnit,
          entities: undefined as unknown as Record<string, string>,
        },
      ]),
    ).toEqual({
      hasTemp: false,
      hasHumidity: false,
      hasCo2: false,
      hasVoc: false,
      hasHrv: false,
      hasDehum: false,
    });

    // Offline unit with null readings still keeps columns enabled via entity mappings.
    expect(
      detectMatrixColumns([
        {
          ...emptyUnit,
          available: false,
          entities: {
            extract_air_temperature: "sensor.room_temp",
            humidity_extract_air: "sensor.room_rh",
            co2_extract_air: "sensor.room_co2",
            voc_supply_air: "sensor.room_voc_sup",
            heat_recovery_efficiency: "sensor.room_hrv",
            dehumidification_possible: "binary_sensor.room_dehum",
          },
        },
      ]),
    ).toEqual({
      hasTemp: true,
      hasHumidity: true,
      hasCo2: true,
      hasVoc: true,
      hasHrv: true,
      hasDehum: true,
    });

    // Individual secondary VOC & opt-in thermal power fallbacks also enable their column.
    expect(detectMatrixColumns([{ ...emptyUnit, voc_extract_air: 420 }]).hasVoc).toBe(true);
    expect(
      detectMatrixColumns([{ ...emptyUnit, entities: { voc_extract_air: "sensor.room_voc_ext" } }])
        .hasVoc,
    ).toBe(true);
    expect(detectMatrixColumns([{ ...emptyUnit, heat_recovery_power_w: 185 }]).hasHrv).toBe(true);
    expect(
      detectMatrixColumns([
        { ...emptyUnit, entities: { heat_recovery_power: "sensor.room_hrv_power" } },
      ]).hasHrv,
    ).toBe(true);

    // Partial column combinations keep grid template tracks and column count in lockstep.
    const partialCols = {
      hasTemp: true,
      hasHumidity: false,
      hasCo2: true,
      hasVoc: false,
      hasHrv: true,
      hasDehum: false,
    } as const;
    expect(countMatrixColumns(partialCols)).toBe(5);
    expect(buildMatrixGridTemplate(partialCols)).toBe(
      "minmax(124px, 1.5fr) minmax(68px, 0.85fr) minmax(56px, 0.72fr) minmax(76px, 0.86fr) minmax(56px, 0.72fr)",
    );
  });

  it("enforces exact VOC/humidity boundaries, airflow formatting edge cases, mode precedence, and summary guards", () => {
    const en = CLIMATE_MATRIX_CARD_I18N.en;
    const commonEn = COMMON_UI_I18N.en;
    const de = CLIMATE_MATRIX_CARD_I18N.de;
    const commonDe = COMMON_UI_I18N.de;

    // VOC boundaries & non-finite / undefined guards
    expect(matrixVocTone(undefined)).toBe("neutral");
    expect(matrixVocTone(Number.NaN)).toBe("neutral");
    expect(matrixVocTone(Number.POSITIVE_INFINITY)).toBe("neutral");
    expect(matrixVocTone(Number.NEGATIVE_INFINITY)).toBe("neutral");
    expect(matrixVocTone(-0)).toBe("ok");
    expect(matrixVocTone(499)).toBe("ok");
    expect(matrixVocTone(500)).toBe("warn");
    expect(matrixVocTone(999)).toBe("warn");
    expect(matrixVocTone(1000)).toBe("error");

    // Humidity boundaries & non-finite / undefined guards
    expect(matrixHumidityTone(undefined)).toBe("neutral");
    expect(matrixHumidityTone(Number.NaN)).toBe("neutral");
    expect(matrixHumidityTone(Number.POSITIVE_INFINITY)).toBe("neutral");
    expect(matrixHumidityTone(Number.NEGATIVE_INFINITY)).toBe("neutral");
    expect(matrixHumidityTone(29)).toBe("warn");
    expect(matrixHumidityTone(30)).toBe("neutral");
    expect(matrixHumidityTone(64)).toBe("neutral");
    expect(matrixHumidityTone(65)).toBe("warn");

    // Airflow formatting: null/undefined/non-finite, -0.0, rounding parity, half-known sides, typographic minus
    expect(formatMatrixAirflow(undefined, undefined)).toEqual({
      text: "—",
      split: false,
      known: false,
    });
    expect(formatMatrixAirflow(Number.NaN, Number.POSITIVE_INFINITY)).toEqual({
      text: "—",
      split: false,
      known: false,
    });
    expect(formatMatrixAirflow(-0, 0)).toEqual({
      text: "0\u00a0m³/h",
      split: false,
      known: true,
    });
    expect(formatMatrixAirflow(40.4, 40.2)).toEqual({
      text: "40\u00a0m³/h",
      split: false,
      known: true,
    });
    expect(formatMatrixAirflow(null, 30)).toEqual({
      text: "—↑/30↓",
      split: true,
      known: true,
    });
    expect(formatMatrixAirflow(Number.NaN, 30)).toEqual({
      text: "—↑/30↓",
      split: true,
      known: true,
    });
    expect(formatMatrixAirflow(-5, 10)).toEqual({
      text: "−5↑/10↓",
      split: true,
      known: true,
    });
    expect(formatMatrixAirflow(-5, -5)).toEqual({
      text: "−5\u00a0m³/h",
      split: false,
      known: true,
    });

    // Mode badge precedence, whitespace trimming, non-finite flow fallback, half-known flow, and DE parity
    expect(
      matrixModeBadge(
        sampleUnit({ available: false, frost_protection_active: true, intensive_active: true }),
        de,
        commonDe,
      ),
    ).toEqual({ label: "Nicht verfügbar", tone: "error", icon: "mdi:lan-disconnect" });
    expect(
      matrixModeBadge(
        sampleUnit({ frost_protection_active: true, intensive_active: true }),
        de,
        commonDe,
      ),
    ).toEqual({ label: "Frost", tone: "info", icon: "mdi:snowflake-alert" });
    expect(matrixModeBadge(sampleUnit({ intensive_active: true }), de, commonDe)).toEqual({
      label: "Intensiv",
      tone: "warn",
      icon: "mdi:fan-plus",
    });
    expect(
      matrixModeBadge(sampleUnit({ operation_mode: "  humidity_control  " }), de, commonDe),
    ).toEqual({ label: "Feuchte", tone: "info", icon: "mdi:water-percent" });
    expect(
      matrixModeBadge(
        sampleUnit({
          operation_mode: null,
          supply_air_flow: Number.NaN,
          extract_air_flow: Number.POSITIVE_INFINITY,
        }),
        en,
        commonEn,
      ),
    ).toEqual({ label: "Unknown", tone: "neutral", icon: "mdi:help-circle-outline" });
    expect(
      matrixModeBadge(
        sampleUnit({ operation_mode: null, supply_air_flow: -0, extract_air_flow: 0 }),
        de,
        commonDe,
      ),
    ).toEqual({ label: "Aus", tone: "neutral", icon: "mdi:power-off" });
    expect(
      matrixModeBadge(
        sampleUnit({ operation_mode: null, supply_air_flow: 40, extract_air_flow: null }),
        de,
        commonDe,
      ),
    ).toEqual({ label: "Manuell", tone: "ok", icon: "mdi:fan" });
    expect(
      matrixModeBadge(
        sampleUnit({ operation_mode: null, supply_air_flow: 40.4, extract_air_flow: 40.2 }),
        en,
        commonEn,
      ),
    ).toEqual({ label: "Manual", tone: "ok", icon: "mdi:fan" });

    // Summary aggregation: empty list, 1200 boundary, non-finite CO₂, offline + high CO₂ precedence
    expect(summarizeMatrix([])).toEqual({ total: 0, offline: 0, highCo2: 0, tone: "green" });
    expect(
      summarizeMatrix([
        sampleUnit({ co2_extract_air: 1200 }),
        sampleUnit({ key: "slave_3", co2_extract_air: Number.NaN }),
        sampleUnit({ key: "slave_4", co2_extract_air: Number.POSITIVE_INFINITY }),
      ]),
    ).toEqual({ total: 3, offline: 0, highCo2: 0, tone: "green" });
    expect(
      summarizeMatrix([
        sampleUnit({ available: false, co2_extract_air: 1800 }),
        sampleUnit({ key: "slave_3", available: true, co2_extract_air: 1201 }),
      ]),
    ).toEqual({ total: 2, offline: 1, highCo2: 1, tone: "red" });
  });
});

describe("meltem-climate-matrix-card element", () => {
  it("renders table rows, outdoor chip, opt-in power hint, navigation links, more-info clicks, and offline chrome", async () => {
    const payload = sampleMatrix();
    const el = mountCard<MeltemClimateMatrixCard>(
      "mv-test-climate-matrix-card",
      { show_header: true, room_navigation_enabled: true },
      makeMockHass({
        states: {
          "sensor.living_outdoor_temp": { state: "4.5" },
          "sensor.living_co2": { state: "840" },
        },
        callWS: async () => payload,
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".cm-row").length).toBe(3);
    });
    await el.updateComplete;

    // Header shows outdoor temperature button + room count
    expect(el.shadowRoot?.querySelector(".cm-header-meta")?.textContent).toContain("Outdoor 4.5");
    expect(el.shadowRoot?.querySelector(".cm-header-meta")?.textContent).toContain("3 rooms");

    // Clicking outdoor chip fires hass-more-info
    const moreInfo = captureEvents<{ entityId: string }>(el, "hass-more-info");
    el.shadowRoot?.querySelector<HTMLButtonElement>(".cm-header-meta button.mv-chip")?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toContain("sensor.living_outdoor_temp");

    // Clicking room link navigates to subview
    const nav = captureEvents(window, "location-changed");
    el.shadowRoot?.querySelector<HTMLAnchorElement>("a.cm-room-link")?.click();
    expect(nav.events).toHaveLength(1);
    nav.stop();

    // Opt-in heat recovery power sub-label rendered under HRV efficiency on living room
    expect(el.shadowRoot?.querySelector(".cm-val-sub")?.textContent).toContain("204 W");

    // Clicking a metric cell opens HA more-info for that entity
    el.shadowRoot?.querySelector<HTMLButtonElement>("button.cm-val-btn")?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toContain("sensor.living_supply_flow");
    moreInfo.stop();

    // Dehumidification tooltips are NEVER nested inside buttons
    const tips = Array.from(el.shadowRoot?.querySelectorAll("mv-tooltip") ?? []);
    expect(tips).toHaveLength(2);
    for (const tip of tips) {
      expect(tip.closest("button")).toBeNull();
    }

    // Without room_navigation_enabled, room name falls back to more-info button; offline badge renders cleanly.
    const offlineEl = mountCard<MeltemClimateMatrixCard>(
      "mv-test-climate-matrix-card",
      { show_header: true, room_navigation_enabled: false, language: "de" },
      makeMockHass({
        language: "de",
        callWS: async () =>
          sampleMatrix({
            language: "de",
            outdoor_temperature_entity_id: null,
            units: [
              sampleUnit({ available: false }),
              sampleUnit({ key: "slave_9", name: "Static", entities: {} }),
            ],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(offlineEl.shadowRoot?.querySelector(".cm-row.is-offline")).not.toBeNull();
    });
    expect(offlineEl.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-red")).toBe(
      true,
    );
    expect(offlineEl.shadowRoot?.querySelector(".cm-header-meta")?.textContent).toContain(
      "1 offline",
    );
    expect(offlineEl.shadowRoot?.querySelector("button.cm-room-link")).not.toBeNull();
    expect(offlineEl.shadowRoot?.querySelector(".cm-room-static")).not.toBeNull();
  });

  it("handles loading, WS error + retry, empty state, and show_header=false cleanly", async () => {
    let failFirst = true;
    const el = mountCard<MeltemClimateMatrixCard>(
      "mv-test-climate-matrix-card",
      { show_header: false },
      makeMockHass({
        callWS: async () => {
          if (failFirst) throw new Error("WS unavailable");
          return sampleMatrix({ found: false, units: [] });
        },
      }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });

    failFirst = false;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
    expect(el.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
  });

  it("refreshes on callWS fallback when mode/frost/intensive entities or last_updated change and trims language", async () => {
    let callCount = 0;
    const callWS = mockCallWS(async () => {
      callCount += 1;
      return sampleMatrix({
        language: "de",
        units: [
          sampleUnit({
            operation_mode: callCount === 1 ? "automatic" : "manual",
            frost_protection_active: callCount >= 3,
            entities: {
              supply_air_flow: "sensor.living_supply_flow",
              operation_mode: "select.living_operation_mode",
              intensive: "switch.living_intensive",
              frost_protection_active: "binary_sensor.living_frost",
            },
          }),
        ],
      });
    });

    const el = mountCard<MeltemClimateMatrixCard>(
      "mv-test-climate-matrix-card",
      { show_header: true, language: "  de  " },
      makeMockHass({
        states: {
          "sensor.living_outdoor_temp": { state: "4.5", last_updated: "t1" },
          "sensor.living_supply_flow": { state: "40", last_updated: "t1" },
          "select.living_operation_mode": { state: "automatic", last_updated: "t1" },
          "switch.living_intensive": { state: "off", last_updated: "t1" },
          "binary_sensor.living_frost": { state: "off", last_updated: "t1" },
        },
        callWS,
      }),
    );
    await vi.waitFor(() => {
      expect(callCount).toBe(1);
      expect(el.shadowRoot?.querySelector(".mv-card-title")?.textContent).toContain("Raumklima");
    });

    // Mode entity state change triggers callWS refresh.
    el.hass = {
      ...el.hass,
      states: {
        ...el.hass.states,
        "select.living_operation_mode": { state: "manual", last_updated: "t2" },
      },
    };
    await vi.waitFor(() => {
      expect(callCount).toBe(2);
    });

    // Same state value with newer last_updated on frost entity also triggers refresh.
    el.hass = {
      ...el.hass,
      states: {
        ...el.hass.states,
        "binary_sensor.living_frost": { state: "off", last_updated: "t3" },
      },
    };
    await vi.waitFor(() => {
      expect(callCount).toBe(3);
      expect(el.shadowRoot?.querySelector(".cm-row")?.textContent).toContain("Frost");
    });
  });

  it("preserves visible readings in button accessible names, emits valid WAI-ARIA table roles, data-cols, mobile labels, and fallback room button context", async () => {
    const el = mountCard<MeltemClimateMatrixCard>(
      "mv-test-climate-matrix-card",
      { show_header: true, room_navigation_enabled: false },
      makeMockHass({ callWS: async () => sampleMatrix() }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".cm-row").length).toBe(3);
    });
    await el.updateComplete;

    // data-cols attribute matches column count (8 for full matrix).
    const table = el.shadowRoot?.querySelector<HTMLElement>('.cm-table[role="table"]');
    expect(table?.getAttribute("data-cols")).toBe("8");

    // Proper rowgroup -> row -> columnheader/rowheader/cell ARIA table hierarchy.
    const headGroup = table?.querySelector('.cm-head-group[role="rowgroup"]');
    expect(headGroup).not.toBeNull();
    expect(headGroup?.querySelector('.cm-head[role="row"]')).not.toBeNull();
    expect(headGroup?.querySelectorAll('[role="columnheader"]').length).toBe(8);

    const rows = Array.from(
      table?.querySelectorAll('.cm-body[role="rowgroup"] .cm-row[role="row"]') ?? [],
    );
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.querySelectorAll('[role="rowheader"]').length).toBe(1);
      const cells = Array.from(row.querySelectorAll(".cm-cell"));
      expect(cells).toHaveLength(7);
      for (const cell of cells) {
        expect(cell.getAttribute("role")).toBe("cell");
      }
    }

    // Metric buttons do NOT override child text with aria-label; visible readings stay in accessible name!
    const livingBtns = Array.from(rows[0].querySelectorAll<HTMLButtonElement>("button.cm-val-btn"));
    expect(livingBtns.length).toBeGreaterThanOrEqual(5);
    for (const btn of livingBtns) {
      expect(btn.hasAttribute("aria-label")).toBe(false);
    }
    expect(livingBtns[0].textContent).toContain("40\u00a0m³/h");
    expect(livingBtns[0].textContent).toContain("Living room: open Airflow details");
    expect(livingBtns[1].textContent).toContain("21.6\u00a0°C");
    expect(livingBtns[1].textContent).toContain("Living room: open Temperature details");
    expect(livingBtns[3].textContent).toContain("840\u00a0ppm");
    expect(livingBtns[4].textContent).toContain("87%");
    expect(livingBtns[4].textContent).toContain("204 W");

    // Split airflow button hides symbolic arrows and exposes sr-only supply/extract reading + open details.
    const officeFlowBtn = rows[1].querySelector<HTMLButtonElement>(
      ".cm-cell-airflow button.cm-val-btn",
    );
    expect(officeFlowBtn?.hasAttribute("aria-label")).toBe(false);
    expect(officeFlowBtn?.querySelector('.cm-val-main[aria-hidden="true"]')?.textContent).toBe(
      "60↑/40↓",
    );
    expect(officeFlowBtn?.textContent).toContain("Supply 60\u00a0m³/h, extract 40\u00a0m³/h");
    expect(officeFlowBtn?.textContent).toContain("Office: open Airflow details");

    // .cm-cell-lbl never sets aria-hidden="true", so static cells retain metric labels on mobile.
    const cellLabels = Array.from(el.shadowRoot?.querySelectorAll(".cm-cell-lbl") ?? []);
    expect(cellLabels.length).toBeGreaterThan(0);
    for (const lbl of cellLabels) {
      expect(lbl.getAttribute("aria-hidden")).not.toBe("true");
    }
    const bathStaticCells = Array.from(rows[2].querySelectorAll(".cm-val-static"));
    expect(bathStaticCells.some((elCell) => elCell.textContent?.includes("Temperature"))).toBe(
      true,
    );
    expect(bathStaticCells.some((elCell) => elCell.textContent?.includes("Dehumidification"))).toBe(
      true,
    );

    // Fallback room more-info button keeps visible room name + sr-only open-details context.
    const fallbackRoomBtn = rows[0].querySelector<HTMLButtonElement>("button.cm-room-link");
    expect(fallbackRoomBtn?.textContent).toContain("Living room");
    expect(fallbackRoomBtn?.querySelector(".mv-sr-only")?.textContent).toContain("Open details");

    // Single-room matrix renders singular "1 room" / "1 Raum", German DIN 5008 dash, and imperial °F.
    const singlePayload = sampleMatrix({
      language: "de",
      outdoor_air_temperature: 10.0,
      units: [sampleUnit({ extract_air_temperature: 20.0 })],
    });
    const singleEl = mountCard<MeltemClimateMatrixCard>(
      "mv-test-climate-matrix-card",
      { show_header: true },
      makeMockHass({
        language: "de",
        config: { unit_system: { temperature: "°F" } },
        callWS: async () => singlePayload,
      }),
    );
    await vi.waitFor(() => {
      expect(singleEl.shadowRoot?.querySelectorAll(".cm-row").length).toBe(1);
    });
    const headerMeta = singleEl.shadowRoot?.querySelector(".cm-header-meta")?.textContent ?? "";
    expect(headerMeta).toContain("1 Raum");
    expect(headerMeta).not.toContain("1 Räume");
    expect(headerMeta).toContain("50,0\u00a0°F");
    const tempBtnText =
      singleEl.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.cm-val-btn")?.[1]
        ?.textContent ?? "";
    expect(tempBtnText).toContain("68,0\u00a0°F");
    expect(tempBtnText).toContain(" – ");
    singleEl.remove();

    el.remove();
  });

  it("aligns VOC/HRV/airflow entities with displayed values, guards non-finite readings, formats DIN 5008 integers, and derives pills from tones", async () => {
    const payload = sampleMatrix({
      outdoor_air_temperature: Number.NaN,
      outdoor_temperature_entity_id: "sensor.outdoor_temp",
      units: [
        sampleUnit({
          key: "slave_voc_ext",
          name: "Extract VOC Room",
          supply_air_flow: 50,
          extract_air_flow: null,
          extract_air_temperature: 20.0,
          humidity_extract_air: 50,
          co2_extract_air: 1340,
          voc_supply_air: Number.NaN,
          voc_extract_air: 520,
          heat_recovery_efficiency: null,
          heat_recovery_power_w: 1250,
          dehumidification_possible: null,
          entities: {
            supply_air_flow: "sensor.room_sup_flow",
            extract_air_flow: "sensor.room_ext_flow",
            extract_air_temperature: "sensor.room_temp",
            humidity_extract_air: "sensor.room_rh",
            co2_extract_air: "sensor.room_co2",
            voc_supply_air: "sensor.room_voc_sup",
            voc_extract_air: "sensor.room_voc_ext",
            heat_recovery_efficiency: "sensor.room_hrv_eff",
            heat_recovery_power: "sensor.room_hrv_power",
            dehumidification_possible: "binary_sensor.room_dehum",
          },
        }),
        sampleUnit({
          key: "slave_half_ext",
          name: "Half Extract Room",
          supply_air_flow: null,
          extract_air_flow: 30,
          extract_air_temperature: Number.NaN,
          humidity_extract_air: Number.POSITIVE_INFINITY,
          co2_extract_air: Number.POSITIVE_INFINITY,
          voc_supply_air: 1050,
          voc_extract_air: 300,
          heat_recovery_efficiency: 85,
          heat_recovery_power_w: Number.POSITIVE_INFINITY,
          dehumidification_possible: undefined as unknown as null,
          entities: {
            supply_air_flow: "sensor.half_sup_flow",
            extract_air_flow: "sensor.half_ext_flow",
            extract_air_temperature: "sensor.half_temp",
            humidity_extract_air: "sensor.half_rh",
            co2_extract_air: "sensor.half_co2",
            voc_extract_air: "sensor.half_voc_ext",
            heat_recovery_power: "sensor.half_hrv_power",
          },
        }),
        sampleUnit({
          key: "slave_blank",
          name: "   ",
          supply_air_flow: 50.4,
          extract_air_flow: Number.NaN,
          extract_air_temperature: 21.0,
          humidity_extract_air: 25,
          co2_extract_air: 650,
          voc_supply_air: Number.NEGATIVE_INFINITY,
          voc_extract_air: Number.NaN,
          heat_recovery_efficiency: Number.NaN,
          heat_recovery_power_w: null,
          dehumidification_possible: null,
          entities: {
            supply_air_flow: "   ",
            extract_air_temperature: "  ",
            humidity_extract_air: "sensor.blank_rh",
            co2_extract_air: "sensor.blank_co2",
          },
        }),
      ],
    });

    const el = mountCard<MeltemClimateMatrixCard>(
      "mv-test-climate-matrix-card",
      { show_header: true, room_navigation_enabled: false },
      makeMockHass({ callWS: async () => payload }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".cm-row").length).toBe(3);
    });
    await el.updateComplete;

    // Non-finite outdoor temp omits outdoor chip instead of rendering "Outdoor —".
    expect(el.shadowRoot?.querySelector(".cm-header-meta")?.textContent).not.toContain("Outdoor");

    // Abbreviated column headers expose full localized titles.
    const colHeads = Array.from(el.shadowRoot?.querySelectorAll(".cm-col-head") ?? []);
    expect(colHeads.map((c) => c.getAttribute("title"))).toEqual([
      null,
      null,
      "Temperature",
      "Humidity",
      null,
      null,
      "Heat recovery",
      "Dehumidification",
    ]);

    const rows = Array.from(el.shadowRoot?.querySelectorAll(".cm-row") ?? []);
    const moreInfo = captureEvents<{ entityId: string }>(el, "hass-more-info");

    // Row 0: half-known supply airflow announces SR text; CO2 grouped + error pill;
    // extract VOC opens voc_extract_air (not voc_supply_air); HRV power-only opens heat_recovery_power.
    const row0FlowBtn = rows[0].querySelector<HTMLButtonElement>(".cm-cell-airflow .cm-val-btn");
    expect(row0FlowBtn?.querySelector('.cm-val-main[aria-hidden="true"]')?.textContent).toBe(
      "50↑/—↓",
    );
    expect(row0FlowBtn?.textContent).toContain("Supply 50\u00a0m³/h, extract Unknown");
    row0FlowBtn?.click();

    const row0Btns = Array.from(rows[0].querySelectorAll<HTMLButtonElement>("button.cm-val-btn"));
    // Buttons: airflow, temp, rh, co2, voc, hrv(power-only)
    expect(row0Btns).toHaveLength(6);
    expect(row0Btns[3].querySelector(".cm-val-main.is-pill.is-error")?.textContent).toBe(
      "1,340\u00a0ppm",
    );
    expect(row0Btns[4].querySelector(".cm-val-main.is-pill.is-warn")?.textContent).toBe(
      "520\u00a0ppm",
    );
    row0Btns[4].click();
    expect(row0Btns[5].querySelector(".cm-val-main.is-muted")?.textContent).toBe("—");
    expect(row0Btns[5].querySelector(".cm-val-sub")?.textContent).toBe("1,250 W");
    row0Btns[5].click();

    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.room_sup_flow",
      "sensor.room_voc_ext",
      "sensor.room_hrv_power",
    ]);

    // Row 1: half-known extract airflow opens extract_air_flow and exposes SR text;
    // non-finite temp/rh/co2/hrvPower render "—" without pills or "NaN"/"Infinity";
    // supply VOC without supply entity stays static (does not misdirect to extract VOC entity);
    // HRV efficiency falls back to heat_recovery_power entity.
    moreInfo.events.length = 0;
    expect(rows[1].textContent).not.toContain("NaN");
    expect(rows[1].textContent).not.toContain("Infinity");
    const row1FlowBtn = rows[1].querySelector<HTMLButtonElement>(".cm-cell-airflow .cm-val-btn");
    expect(row1FlowBtn?.querySelector('.cm-val-main[aria-hidden="true"]')?.textContent).toBe(
      "—↑/30↓",
    );
    expect(row1FlowBtn?.textContent).toContain("Supply Unknown, extract 30\u00a0m³/h");
    row1FlowBtn?.click();

    const row1Cells = Array.from(rows[1].querySelectorAll(".cm-cell"));
    // Temp (idx 1), RH (idx 2), CO2 (idx 3) are static muted "—" without pills
    for (const idx of [1, 2, 3]) {
      expect(row1Cells[idx].querySelector("button.cm-val-btn")).toBeNull();
      expect(row1Cells[idx].querySelector(".cm-val-main.is-muted")?.textContent).toBe("—");
      expect(row1Cells[idx].querySelector(".is-pill")).toBeNull();
    }
    // VOC (idx 4) shows 1,050 ppm error pill, static because voc_supply_air entity is absent
    expect(row1Cells[4].querySelector("button.cm-val-btn")).toBeNull();
    expect(row1Cells[4].querySelector(".cm-val-main.is-pill.is-error")?.textContent).toBe(
      "1,050\u00a0ppm",
    );
    // HRV (idx 5) shows 85% with no non-finite power hint and opens heat_recovery_power fallback
    expect(row1Cells[5].querySelector(".cm-val-sub")).toBeNull();
    row1Cells[5].querySelector<HTMLButtonElement>("button.cm-val-btn")?.click();
    // Dehum (idx 6) with undefined value renders muted "—" instead of "not possible"
    expect(row1Cells[6].querySelector("mv-tooltip")).toBeNull();
    expect(row1Cells[6].querySelector(".cm-val-main.is-muted")?.textContent).toBe("—");

    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.half_ext_flow",
      "sensor.half_hrv_power",
    ]);

    // Row 2: blank room name falls back to unit.key; whitespace entity IDs stay static;
    // rounded half-known airflow omits NaN; low RH gets warn pill; normal CO2 has no pill.
    expect(rows[2].querySelector(".cm-room-static")?.textContent).toBe("slave_blank");
    expect(rows[2].querySelector(".cm-cell-airflow button.cm-val-btn")).toBeNull();
    expect(rows[2].querySelector(".cm-cell-airflow")?.textContent).toContain(
      "Supply 50\u00a0m³/h, extract Unknown",
    );
    const row2Cells = Array.from(rows[2].querySelectorAll(".cm-cell"));
    expect(row2Cells[1].querySelector("button.cm-val-btn")).toBeNull();
    expect(row2Cells[2].querySelector(".cm-val-main.is-pill.is-warn")?.textContent).toBe("25%");
    expect(row2Cells[3].querySelector(".cm-val-main.is-pill")).toBeNull();
    expect(row2Cells[3].querySelector(".cm-val-main")?.textContent).toBe("650\u00a0ppm");

    moreInfo.stop();
    el.remove();
  });

  it("gates offline rows against stale readings/pills/tooltips, prioritizes connectivity/data_health fallbacks, and enforces safe room navigation", async () => {
    const payload = sampleMatrix({
      units: [
        sampleUnit({
          key: "slave_offline_stale",
          name: "Offline With Stale Readings",
          available: false,
          supply_air_flow: 60,
          extract_air_flow: 40,
          extract_air_temperature: 22.8,
          humidity_extract_air: 68,
          co2_extract_air: 1400,
          voc_supply_air: 1100,
          heat_recovery_efficiency: 88,
          heat_recovery_power_w: 220,
          dehumidification_possible: true,
          navigation_path: "javascript:alert(1)",
          entities: {
            supply_air_flow: "sensor.off_flow",
            extract_air_temperature: "sensor.off_temp",
            humidity_extract_air: "sensor.off_rh",
            co2_extract_air: "sensor.off_co2",
            voc_supply_air: "sensor.off_voc",
            heat_recovery_efficiency: "sensor.off_hrv",
            heat_recovery_power: "sensor.off_hrv_power",
            dehumidification_possible: "binary_sensor.off_dehum",
            connectivity: "binary_sensor.off_conn",
            data_health: "binary_sensor.off_health",
          },
        }),
        sampleUnit({
          key: "slave_offline_health",
          name: "Offline Health Only",
          available: false,
          navigation_path: "//evil.example/room",
          entities: {
            data_health: "binary_sensor.health_only",
            extract_air_temperature: "sensor.health_temp",
          },
        }),
        sampleUnit({
          key: "slave_abs_nav",
          name: "Absolute Path Room",
          available: true,
          navigation_path: "/meltem/room-abs",
          entities: undefined as unknown as Record<string, string>,
        }),
      ],
    });

    const el = mountCard<MeltemClimateMatrixCard>(
      "mv-test-climate-matrix-card",
      { show_header: true, room_navigation_enabled: true },
      makeMockHass({ callWS: async () => payload }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".cm-row").length).toBe(3);
    });
    await el.updateComplete;

    const rows = Array.from(el.shadowRoot?.querySelectorAll(".cm-row") ?? []);
    const moreInfo = captureEvents<{ entityId: string }>(el, "hass-more-info");

    // Offline row 0: zero pills, zero metric buttons, zero tooltips, zero power sub-labels, all cells muted "—".
    expect(rows[0].classList.contains("is-offline")).toBe(true);
    expect(rows[0].querySelector(".cm-mode-chip")?.textContent).toContain("Unavailable");
    expect(rows[0].querySelectorAll(".is-pill")).toHaveLength(0);
    expect(rows[0].querySelectorAll("button.cm-val-btn")).toHaveLength(0);
    expect(rows[0].querySelectorAll("mv-tooltip")).toHaveLength(0);
    expect(rows[0].querySelectorAll(".cm-val-sub")).toHaveLength(0);
    for (const main of Array.from(rows[0].querySelectorAll(".cm-val-main"))) {
      expect(main.textContent).toBe("—");
      expect(main.classList.contains("is-muted")).toBe(true);
    }

    // Unsafe javascript: navigation_path never renders <a href>; falls back to connectivity for offline unit.
    expect(rows[0].querySelector("a.cm-room-link")).toBeNull();
    rows[0].querySelector<HTMLButtonElement>("button.cm-room-link")?.click();

    // Unsafe protocol-relative // path falls back to data_health when connectivity is absent.
    expect(rows[1].querySelector("a.cm-room-link")).toBeNull();
    rows[1].querySelector<HTMLButtonElement>("button.cm-room-link")?.click();

    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "binary_sensor.off_conn",
      "binary_sensor.health_only",
    ]);

    // Safe root-relative /meltem/room-abs works even when room_navigation_enabled is toggled false,
    // and missing unit.entities never throws.
    el.setConfig({ show_header: true, room_navigation_enabled: false });
    await el.updateComplete;
    const absLink = el.shadowRoot?.querySelectorAll(".cm-row")[2]?.querySelector("a.cm-room-link");
    expect(absLink?.getAttribute("href")).toBe("/meltem/room-abs");

    moreInfo.stop();
    el.remove();
  });

  it("avoids redundant WS fetches on display-only setConfig, normalizes malformed config, updates temperature units dynamically on subscribed hass, handles post-load error recovery, and cleans up on disconnect", async () => {
    // Static metadata helpers
    expect(MeltemClimateMatrixCard.getStubConfig()).toMatchObject({
      type: "custom:meltem-climate-matrix-card",
      show_header: true,
    });
    expect(Array.isArray(MeltemClimateMatrixCard.getConfigForm().schema)).toBe(true);

    let wsCalls = 0;
    let failNext = false;
    const callWS = mockCallWS(async (msg) => {
      wsCalls += 1;
      if (failNext) throw new Error("Refresh failed");
      return sampleMatrix({
        language: msg.language === "de" ? "de" : "en",
        outdoor_air_temperature: 10.0,
        units: [sampleUnit({ extract_air_temperature: 20.0, co2_extract_air: 1250 })],
      });
    });

    const el = mountCard<MeltemClimateMatrixCard>(
      "mv-test-climate-matrix-card",
      { show_header: true, room_navigation_enabled: false },
      makeMockHass({
        states: {
          "sensor.living_outdoor_temp": { state: "10.0", last_updated: "t1" },
          "sensor.living_temp": { state: "20.0", last_updated: "t1" },
        },
        callWS,
      }),
    );

    expect(el.getCardSize()).toBe(3);
    expect(el.getGridOptions()).toMatchObject({ columns: "full", rows: "auto" });

    await vi.waitFor(() => {
      expect(wsCalls).toBe(1);
      expect(el.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
    });

    // Display-only setConfig changes do NOT trigger redundant WS fetches.
    el.setConfig({ show_header: false, room_navigation_enabled: true });
    await el.updateComplete;
    expect(wsCalls).toBe(1);
    expect(el.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(el.shadowRoot?.querySelector("a.cm-room-link")).not.toBeNull();

    // Malformed configs (null, undefined, array, invalid types) normalize cleanly without refetching.
    el.setConfig(null);
    el.setConfig(undefined);
    el.setConfig([] as unknown as Record<string, unknown>);
    el.setConfig({
      type: "  ",
      show_header: "false" as unknown as boolean,
      room_navigation_enabled: 1 as unknown as boolean,
      language: "   ",
    });
    await el.updateComplete;
    expect(wsCalls).toBe(1);
    expect(el.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
    expect(el.shadowRoot?.querySelector("a.cm-room-link")).toBeNull();

    // Changing language DOES trigger a WS refresh and updates German formatting (1.250 ppm).
    el.setConfig({ show_header: true, language: "de" });
    await vi.waitFor(() => {
      expect(wsCalls).toBe(2);
    });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-card-title")?.textContent).toContain("Raumklima");
    expect(el.shadowRoot?.textContent).toContain("1.250\u00a0ppm");

    // Post-load refresh failure keeps existing rows mounted and shows inline retry banner.
    failNext = true;
    el.hass = {
      ...el.hass,
      states: {
        ...el.hass.states,
        "sensor.living_temp": { state: "20.5", last_updated: "t2" },
      },
    };
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".cm-post-error .mv-error-box")).not.toBeNull();
    });
    expect(el.shadowRoot?.querySelectorAll(".cm-row").length).toBe(1);

    failNext = false;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".cm-post-error .mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".cm-post-error")).toBeNull();
    });
    el.remove();

    // Subscribed card updates °C -> °F -> K dynamically when hass temperature units change,
    // without re-subscribing, and unsubscribes cleanly on disconnect.
    const sub = makeSubHass(
      sampleMatrix({
        outdoor_air_temperature: 10.0,
        units: [sampleUnit({ extract_air_temperature: 20.0 })],
      }),
      {
        config: { unit_system: { temperature: "°C" } },
        states: {
          "sensor.living_outdoor_temp": {
            state: "10.0",
            attributes: { unit_of_measurement: "°C" },
          },
          "sensor.living_temp": {
            state: "20.0",
            attributes: { unit_of_measurement: "°C" },
          },
        },
      },
    );

    const subEl = mountCard<MeltemClimateMatrixCard>(
      "mv-test-climate-matrix-card",
      { show_header: true },
      sub.hass,
    );
    await vi.waitFor(() => {
      expect(subEl.shadowRoot?.textContent).toContain("20.0\u00a0°C");
    });
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(1);

    // Switch per-entity unit to K and system unit to °F -> immediate local re-render, zero re-sub.
    subEl.hass = {
      ...sub.hass,
      config: { unit_system: { temperature: "°F" } },
      states: {
        "sensor.living_outdoor_temp": { state: "10.0", attributes: {} },
        "sensor.living_temp": {
          state: "20.0",
          attributes: { unit_of_measurement: "K" },
        },
      },
    };
    await subEl.updateComplete;
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(1);
    expect(subEl.shadowRoot?.querySelector(".cm-header-meta")?.textContent).toContain(
      "50.0\u00a0°F",
    );
    expect(subEl.shadowRoot?.textContent).toContain("293.1\u00a0K");

    // Removing element unsubscribes push stream; clearing hass exposes undefined getter.
    subEl.remove();
    expect(sub.unsubscribe).toHaveBeenCalledTimes(1);
    (subEl as MeltemClimateMatrixCard).hass = undefined;
    expect(subEl.hass).toBeUndefined();
  });

  it("renders a minimal 2-column matrix when all units lack optional climate sensors", async () => {
    const plainPayload = sampleMatrix({
      outdoor_air_temperature: null,
      outdoor_temperature_entity_id: null,
      units: [
        sampleUnit({
          key: "slave_plain",
          name: "Hallway",
          supply_air_flow: null,
          extract_air_flow: 30,
          extract_air_temperature: null,
          humidity_extract_air: null,
          absolute_humidity_extract_air: null,
          absolute_humidity_supply_air: null,
          dehumidification_possible: null,
          co2_extract_air: null,
          voc_supply_air: null,
          voc_extract_air: null,
          heat_recovery_efficiency: null,
          heat_recovery_power_w: null,
          entities: {
            supply_air_flow: "sensor.hall_supply_flow",
          },
        }),
      ],
    });

    const el = mountCard<MeltemClimateMatrixCard>(
      "mv-test-climate-matrix-card",
      { show_header: true },
      makeMockHass({ callWS: async () => plainPayload }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".cm-row").length).toBe(1);
    });
    await el.updateComplete;

    const table = el.shadowRoot?.querySelector<HTMLElement>(".cm-table");
    expect(table?.getAttribute("data-cols")).toBe("2");
    expect(
      Array.from(table?.querySelectorAll(".cm-col-head") ?? []).map((h) => h.textContent?.trim()),
    ).toEqual(["Room", "Airflow"]);
    expect(table?.querySelectorAll(".cm-row .cm-cell").length).toBe(1);

    const moreInfo = captureEvents<{ entityId: string }>(el, "hass-more-info");
    table?.querySelector<HTMLButtonElement>(".cm-cell-airflow .cm-val-btn")?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.hall_supply_flow"]);
    moreInfo.stop();
    el.remove();
  });
});
