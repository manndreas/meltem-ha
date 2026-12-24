import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemClimateMatrixCard } from "../src/cards/climate_matrix/climate-matrix-card.ts";
import {
  buildMatrixGridTemplate,
  countMatrixColumns,
  detectMatrixColumns,
  formatMatrixAirflow,
  formatMatrixDehumTooltip,
  matrixCo2Tone,
  matrixHumidityTone,
  matrixModeBadge,
  matrixVocTone,
  summarizeMatrix,
} from "../src/cards/climate_matrix/climate-matrix-logic.ts";
import { CLIMATE_MATRIX_CARD_I18N, COMMON_UI_I18N } from "../src/generated/card_i18n.ts";
import type { ClimateMatrixPayload, ClimateMatrixUnitPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HomeAssistant } from "../src/types.ts";

defineElementOnce("mv-test-climate-matrix-card", MeltemClimateMatrixCard);

function sampleUnit(overrides: Partial<ClimateMatrixUnitPayload> = {}): ClimateMatrixUnitPayload {
  return {
    key: "slave_2",
    name: "Living room",
    profile: "ii_fc",
    profile_label: "M-WRG-II (-FC)",
    available: true,
    operation_mode: "automatic",
    intensive_active: false,
    frost_protection_active: false,
    supply_air_flow: 40,
    extract_air_flow: 40,
    extract_air_temperature: 21.6,
    humidity_extract_air: 54,
    absolute_humidity_extract_air: 10.2,
    absolute_humidity_supply_air: 7.4,
    dehumidification_possible: true,
    co2_extract_air: 840,
    voc_supply_air: null,
    voc_extract_air: null,
    heat_recovery_efficiency: 87.3,
    heat_recovery_power_w: 204,
    navigation_path: "room-slave-2",
    entities: {
      supply_air_flow: "sensor.living_supply_flow",
      extract_air_flow: "sensor.living_extract_flow",
      extract_air_temperature: "sensor.living_temp",
      humidity_extract_air: "sensor.living_rh",
      dehumidification_possible: "binary_sensor.living_dehum",
      co2_extract_air: "sensor.living_co2",
      heat_recovery_efficiency: "sensor.living_hrv",
      heat_recovery_power: "sensor.living_hrv_power",
      connectivity: "binary_sensor.living_conn",
    },
    ...overrides,
  };
}

function sampleMatrix(overrides: Partial<ClimateMatrixPayload> = {}): ClimateMatrixPayload {
  return {
    found: true,
    language: "en",
    server_now_utc: "2026-12-22T20:00:00Z",
    entry_id: "e1",
    outdoor_air_temperature: 4.5,
    outdoor_temperature_entity_id: "sensor.living_outdoor_temp",
    units: [
      sampleUnit(),
      sampleUnit({
        key: "slave_3",
        name: "Office",
        profile: "ii_fc_voc",
        profile_label: "M-WRG-II (O/VOC-AUL)",
        operation_mode: "co2_control",
        intensive_active: true,
        supply_air_flow: 60,
        extract_air_flow: 40,
        extract_air_temperature: 22.8,
        humidity_extract_air: 67,
        absolute_humidity_extract_air: 13.5,
        absolute_humidity_supply_air: 13.9,
        dehumidification_possible: false,
        co2_extract_air: 1340,
        voc_supply_air: 560,
        heat_recovery_efficiency: 86.0,
        heat_recovery_power_w: null,
        navigation_path: "room-slave-3",
        entities: {
          supply_air_flow: "sensor.office_supply_flow",
          extract_air_temperature: "sensor.office_temp",
          humidity_extract_air: "sensor.office_rh",
          co2_extract_air: "sensor.office_co2",
          voc_supply_air: "sensor.office_voc",
          heat_recovery_efficiency: "sensor.office_hrv",
        },
      }),
      sampleUnit({
        key: "slave_4",
        name: "Bath",
        profile: "s_plain",
        profile_label: "M-WRG-S",
        operation_mode: "manual",
        supply_air_flow: 30,
        extract_air_flow: 30,
        extract_air_temperature: null,
        humidity_extract_air: null,
        absolute_humidity_extract_air: null,
        absolute_humidity_supply_air: null,
        dehumidification_possible: null,
        co2_extract_air: null,
        voc_supply_air: null,
        heat_recovery_efficiency: null,
        heat_recovery_power_w: null,
        navigation_path: "room-slave-4",
        entities: {
          supply_air_flow: "sensor.bath_supply_flow",
        },
      }),
    ],
    ...overrides,
  };
}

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

    expect(matrixCo2Tone(null)).toBe("neutral");
    expect(matrixCo2Tone(650)).toBe("ok");
    expect(matrixCo2Tone(950)).toBe("warn");
    expect(matrixCo2Tone(1250)).toBe("error");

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
      "Split",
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
    ).toBe("Split");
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

    expect(formatMatrixDehumTooltip(sampleUnit(), en, "en")).toContain("7.4 g/m³");
    expect(
      formatMatrixDehumTooltip(
        sampleUnit({
          dehumidification_possible: false,
          absolute_humidity_supply_air: null,
          absolute_humidity_extract_air: null,
        }),
        en,
        "en",
      ),
    ).toContain("—");
  });
});

describe("meltem-climate-matrix-card element", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("renders table rows, outdoor chip, opt-in power hint, navigation links, more-info clicks, and offline chrome", async () => {
    const payload = sampleMatrix();
    const callWS = vi.fn(async () => payload);
    const el = document.createElement("mv-test-climate-matrix-card") as MeltemClimateMatrixCard;
    el.setConfig({ show_header: true, room_navigation_enabled: true });
    expect(el.getCardSize()).toBe(3);
    expect(el.getGridOptions()).toEqual({ columns: "full", rows: "auto" });
    expect(MeltemClimateMatrixCard.getStubConfig()).toMatchObject({
      type: "custom:meltem-climate-matrix-card",
      show_header: true,
    });
    expect(MeltemClimateMatrixCard.getConfigForm()).toBeDefined();

    el.hass = {
      language: "en",
      states: {
        "sensor.living_outdoor_temp": { state: "4.5" },
        "sensor.living_co2": { state: "840" },
      },
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".cm-row").length).toBe(3);
    });
    await el.updateComplete;

    // Header shows outdoor temperature button + room count
    expect(el.shadowRoot?.querySelector(".cm-header-meta")?.textContent).toContain("Outdoor 4.5");
    expect(el.shadowRoot?.querySelector(".cm-header-meta")?.textContent).toContain("3 rooms");

    // Clicking outdoor chip fires hass-more-info
    const moreInfos: string[] = [];
    el.addEventListener("hass-more-info", (ev) => {
      moreInfos.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    el.shadowRoot?.querySelector<HTMLButtonElement>(".cm-header-meta button.mv-chip")?.click();
    expect(moreInfos).toContain("sensor.living_outdoor_temp");

    // Clicking room link navigates to subview
    const locSpy = vi.fn();
    window.addEventListener("location-changed", locSpy);
    const firstLink = el.shadowRoot?.querySelector<HTMLAnchorElement>("a.cm-room-link");
    firstLink?.click();
    expect(locSpy).toHaveBeenCalledOnce();
    window.removeEventListener("location-changed", locSpy);

    // Opt-in heat recovery power sub-label rendered under HRV efficiency on living room
    expect(el.shadowRoot?.querySelector(".cm-val-sub")?.textContent).toContain("204 W");

    // Clicking a metric cell opens HA more-info for that entity
    const firstValBtn = el.shadowRoot?.querySelector<HTMLButtonElement>("button.cm-val-btn");
    firstValBtn?.click();
    expect(moreInfos).toContain("sensor.living_supply_flow");

    // Dehumidification tooltips are NEVER nested inside buttons
    const tips = Array.from(el.shadowRoot?.querySelectorAll("mv-tooltip") ?? []);
    expect(tips).toHaveLength(2);
    for (const tip of tips) {
      expect(tip.closest("button")).toBeNull();
    }

    // Without room_navigation_enabled, room name falls back to more-info button; offline badge renders cleanly.
    const offlineEl = document.createElement(
      "mv-test-climate-matrix-card",
    ) as MeltemClimateMatrixCard;
    offlineEl.setConfig({ show_header: true, room_navigation_enabled: false, language: "de" });
    offlineEl.hass = {
      language: "de",
      callWS: vi.fn(async () =>
        sampleMatrix({
          language: "de",
          outdoor_temperature_entity_id: null,
          units: [
            sampleUnit({ available: false }),
            sampleUnit({ key: "slave_9", name: "Static", entities: {} }),
          ],
        }),
      ) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(offlineEl);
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
    const el = document.createElement("mv-test-climate-matrix-card") as MeltemClimateMatrixCard;
    el.setConfig({ show_header: false });
    el.hass = {
      language: "en",
      callWS: vi.fn(async () => {
        if (failFirst) throw new Error("WS unavailable");
        return sampleMatrix({ found: false, units: [] });
      }) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);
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
    const callWS = vi.fn(async () => {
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

    const el = document.createElement("mv-test-climate-matrix-card") as MeltemClimateMatrixCard;
    el.setConfig({ show_header: true, language: "  de  " });
    el.hass = {
      language: "en",
      states: {
        "sensor.living_outdoor_temp": { state: "4.5", last_updated: "t1" },
        "sensor.living_supply_flow": { state: "40", last_updated: "t1" },
        "select.living_operation_mode": { state: "automatic", last_updated: "t1" },
        "switch.living_intensive": { state: "off", last_updated: "t1" },
        "binary_sensor.living_frost": { state: "off", last_updated: "t1" },
      },
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);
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
    el.remove();
  });

  it("C1 & M11: preserves visible readings in button accessible names, emits valid WAI-ARIA table roles, data-cols, mobile labels, and fallback room button context", async () => {
    const el = document.createElement("mv-test-climate-matrix-card") as MeltemClimateMatrixCard;
    el.setConfig({ show_header: true, room_navigation_enabled: false });
    el.hass = {
      language: "en",
      callWS: vi.fn(async () => sampleMatrix()) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".cm-row").length).toBe(3);
    });
    await el.updateComplete;

    // M11: data-cols attribute matches column count (8 for full matrix).
    const table = el.shadowRoot?.querySelector<HTMLElement>('.cm-table[role="table"]');
    expect(table?.getAttribute("data-cols")).toBe("8");

    // C1: Proper rowgroup -> row -> columnheader/rowheader/cell ARIA table hierarchy.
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

    // C1: Metric buttons do NOT override child text with aria-label; visible readings stay in accessible name!
    const livingBtns = Array.from(rows[0].querySelectorAll<HTMLButtonElement>("button.cm-val-btn"));
    expect(livingBtns.length).toBeGreaterThanOrEqual(5);
    for (const btn of livingBtns) {
      expect(btn.hasAttribute("aria-label")).toBe(false);
    }
    expect(livingBtns[0].textContent).toContain("40\u00a0m³/h");
    expect(livingBtns[0].textContent).toContain("Living room: open Airflow details");
    expect(livingBtns[1].textContent).toContain("21.6\u00a0°C");
    expect(livingBtns[1].textContent).toContain("Living room: open Temp details");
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

    // C1: .cm-cell-lbl never sets aria-hidden="true", so static cells retain metric labels on mobile.
    const cellLabels = Array.from(el.shadowRoot?.querySelectorAll(".cm-cell-lbl") ?? []);
    expect(cellLabels.length).toBeGreaterThan(0);
    for (const lbl of cellLabels) {
      expect(lbl.getAttribute("aria-hidden")).not.toBe("true");
    }
    const bathStaticCells = Array.from(rows[2].querySelectorAll(".cm-val-static"));
    expect(bathStaticCells.some((elCell) => elCell.textContent?.includes("Temp"))).toBe(true);
    expect(bathStaticCells.some((elCell) => elCell.textContent?.includes("Dry"))).toBe(true);

    // Nit #4: Fallback room more-info button keeps visible room name + sr-only open-details context.
    const fallbackRoomBtn = rows[0].querySelector<HTMLButtonElement>("button.cm-room-link");
    expect(fallbackRoomBtn?.textContent).toContain("Living room");
    expect(fallbackRoomBtn?.querySelector(".mv-sr-only")?.textContent).toContain("Open details");

    // Nit #1 & #2: Single-room matrix renders singular "1 room" / "1 Raum", German DIN 5008 dash, and imperial °F.
    const singleEl = document.createElement(
      "mv-test-climate-matrix-card",
    ) as MeltemClimateMatrixCard;
    singleEl.setConfig({ show_header: true });
    const singlePayload = sampleMatrix({
      language: "de",
      outdoor_air_temperature: 10.0,
      units: [sampleUnit({ extract_air_temperature: 20.0 })],
    });
    singleEl.hass = {
      language: "de",
      config: { unit_system: { temperature: "°F" } },
      callWS: vi.fn(async () => singlePayload) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(singleEl);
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
});
