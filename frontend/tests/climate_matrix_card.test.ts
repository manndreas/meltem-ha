import { describe, expect, it, vi } from "vitest";

import { MeltemClimateMatrixCard } from "../src/cards/climate_matrix/climate-matrix-card.ts";
import {
  buildMatrixGridTemplate,
  type ClimateMatrixCardConfig,
  countMatrixColumns,
  detectMatrixColumns,
  formatMatrixAirflow,
  hasClimateSensors,
  matrixHumidityTone,
  matrixModeBadge,
  matrixVocTone,
  selectMatrixUnits,
  summarizeMatrix,
} from "../src/cards/climate_matrix/climate-matrix-logic.ts";
import { CLIMATE_MATRIX_CARD_STYLES } from "../src/cards/climate_matrix/climate-matrix-styles.ts";
import { co2ChipTone, formatDehumTooltip } from "../src/cards/shared.ts";
import { CLIMATE_MATRIX_CARD_I18N } from "../src/generated/i18n/climate_matrix.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import type { ClimateMatrixPayload, ClimateMatrixUnitPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HomeAssistant } from "../src/types.ts";
import {
  makeClimateMatrixPayload as sampleMatrix,
  makeClimateMatrixUnit as sampleUnit,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  type MountedCardWithHass,
  makeMockHass,
  makeSubHass,
  mockCallWS,
  mountCard,
  settle,
} from "./helpers/hass.ts";

const CARD_TAG = "mv-test-climate-matrix-card";
defineElementOnce(CARD_TAG, MeltemClimateMatrixCard);

function mountMatrixCard(
  config: ClimateMatrixCardConfig | undefined,
  hass: HomeAssistant,
): MountedCardWithHass<MeltemClimateMatrixCard> {
  return mountCard<MeltemClimateMatrixCard>(CARD_TAG, config, hass);
}

function makePlainUnit(
  overrides: Partial<ClimateMatrixUnitPayload> = {},
): ClimateMatrixUnitPayload {
  return sampleUnit({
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
    entities: {},
    ...overrides,
  });
}

function makeMalformedUnit(
  overrides: Partial<Record<keyof ClimateMatrixUnitPayload, unknown>>,
  base: ClimateMatrixUnitPayload = makePlainUnit(),
): ClimateMatrixUnitPayload {
  return {
    ...base,
    ...(overrides as Partial<ClimateMatrixUnitPayload>),
  };
}

describe("climate matrix pure logic", () => {
  it("detects capability columns, grid templates, and entity/value fallbacks", () => {
    const fullCols = detectMatrixColumns(sampleMatrix().units);
    expect(fullCols).toEqual({
      hasTemp: true,
      hasHumidity: true,
      hasCo2: true,
      hasVoc: true,
      hasHrv: true,
      hasDehum: true,
    });
    expect(countMatrixColumns(fullCols)).toBe(8);
    expect(buildMatrixGridTemplate(fullCols)).toBe(
      "minmax(8.25rem, 1.5fr) minmax(5.25rem, 0.9fr) minmax(3.9rem, 0.72fr) minmax(4.75rem, 0.8fr) minmax(5.5rem, 0.9fr) minmax(5.25rem, 0.84fr) minmax(4rem, 0.72fr) minmax(4.25rem, 0.56fr)",
    );

    const plainCols = detectMatrixColumns([sampleMatrix().units[2]]);
    expect(plainCols).toEqual({
      hasTemp: false,
      hasHumidity: false,
      hasCo2: false,
      hasVoc: false,
      hasHrv: false,
      hasDehum: false,
    });
    expect(countMatrixColumns(plainCols)).toBe(2);
    expect(buildMatrixGridTemplate(plainCols)).toBe(
      "minmax(8.25rem, 1.5fr) minmax(5.25rem, 0.9fr)",
    );

    expect(detectMatrixColumns([])).toEqual({
      hasTemp: false,
      hasHumidity: false,
      hasCo2: false,
      hasVoc: false,
      hasHrv: false,
      hasDehum: false,
    });

    // Non-finite numbers, blank/whitespace entity IDs, missing entities, and inherited prototype keys
    // never falsely enable columns.
    const inheritedEntities = Object.create({
      extract_air_temperature: "sensor.proto_temp",
      co2_extract_air: "sensor.proto_co2",
    }) as Record<string, string>;
    expect(
      detectMatrixColumns([
        makeMalformedUnit({
          extract_air_temperature: Number.NaN,
          humidity_extract_air: Number.POSITIVE_INFINITY,
          co2_extract_air: Number.NEGATIVE_INFINITY,
          voc_supply_air: Number.NaN,
          voc_extract_air: Number.POSITIVE_INFINITY,
          heat_recovery_efficiency: Number.NaN,
          heat_recovery_power_w: Number.NEGATIVE_INFINITY,
          dehumidification_possible: undefined,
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
        }),
        makeMalformedUnit({ entities: undefined }),
        makePlainUnit({ entities: inheritedEntities }),
      ]),
    ).toEqual({
      hasTemp: false,
      hasHumidity: false,
      hasCo2: false,
      hasVoc: false,
      hasHrv: false,
      hasDehum: false,
    });

    // Valid falsy values (0 and false) still enable their columns.
    expect(
      detectMatrixColumns([
        makePlainUnit({
          extract_air_temperature: 0,
          humidity_extract_air: 0,
          co2_extract_air: 0,
          voc_supply_air: 0,
          heat_recovery_efficiency: 0,
          dehumidification_possible: false,
        }),
      ]),
    ).toEqual({
      hasTemp: true,
      hasHumidity: true,
      hasCo2: true,
      hasVoc: true,
      hasHrv: true,
      hasDehum: true,
    });

    // Offline unit with null readings keeps columns enabled via entity mappings.
    expect(
      detectMatrixColumns([
        makePlainUnit({
          available: false,
          entities: {
            extract_air_temperature: "sensor.room_temp",
            humidity_extract_air: "sensor.room_rh",
            co2_extract_air: "sensor.room_co2",
            voc_supply_air: "sensor.room_voc_sup",
            heat_recovery_efficiency: "sensor.room_hrv",
            dehumidification_possible: "binary_sensor.room_dehum",
          },
        }),
      ]),
    ).toEqual({
      hasTemp: true,
      hasHumidity: true,
      hasCo2: true,
      hasVoc: true,
      hasHrv: true,
      hasDehum: true,
    });

    // Secondary VOC & opt-in thermal power fallbacks also enable their column.
    expect(detectMatrixColumns([makePlainUnit({ voc_extract_air: 420 })]).hasVoc).toBe(true);
    expect(
      detectMatrixColumns([makePlainUnit({ entities: { voc_extract_air: "sensor.room_voc_ext" } })])
        .hasVoc,
    ).toBe(true);
    expect(detectMatrixColumns([makePlainUnit({ heat_recovery_power_w: 185 })]).hasHrv).toBe(true);
    expect(
      detectMatrixColumns([
        makePlainUnit({ entities: { heat_recovery_power: "sensor.room_hrv_power" } }),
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
      "minmax(8.25rem, 1.5fr) minmax(5.25rem, 0.9fr) minmax(3.9rem, 0.72fr) minmax(5.5rem, 0.9fr) minmax(4rem, 0.72fr)",
    );

    // Mixed installations filter out plain sensorless units; plain-only installations keep all units.
    const mixedUnits = sampleMatrix().units;
    expect(hasClimateSensors(mixedUnits[0])).toBe(true);
    expect(hasClimateSensors(mixedUnits[1])).toBe(true);
    expect(hasClimateSensors(mixedUnits[2])).toBe(false);
    expect(selectMatrixUnits(mixedUnits).map((u) => u.key)).toEqual(["slave_2", "slave_3"]);

    // Offline climate units retain climate sensor entities and stay included alongside online climate units.
    const offlineClimate = makePlainUnit({
      key: "slave_off_climate",
      available: false,
      entities: { extract_air_temperature: "sensor.off_temp" },
    });
    expect(hasClimateSensors(offlineClimate)).toBe(true);
    expect(selectMatrixUnits([offlineClimate, mixedUnits[2]]).map((u) => u.key)).toEqual([
      "slave_off_climate",
    ]);

    // All-plain setups keep every unit so standalone plain usage never renders empty.
    const plainOnly = [
      makePlainUnit({ key: "plain_1", name: "Hallway" }),
      makePlainUnit({ key: "plain_2", name: "Storage" }),
    ];
    expect(selectMatrixUnits(plainOnly).map((u) => u.key)).toEqual(["plain_1", "plain_2"]);
    expect(selectMatrixUnits([])).toEqual([]);
  });

  it("enforces exact tone boundaries, airflow formatting, mode badge precedence, summaries, and tooltips", () => {
    const en = CLIMATE_MATRIX_CARD_I18N.en;
    const commonEn = COMMON_UI_I18N.en;
    const de = CLIMATE_MATRIX_CARD_I18N.de;
    const commonDe = COMMON_UI_I18N.de;

    // CO₂ boundaries
    expect(co2ChipTone(null)).toBe("neutral");
    expect(co2ChipTone(undefined)).toBe("neutral");
    expect(co2ChipTone(Number.NaN)).toBe("neutral");
    expect(co2ChipTone(650)).toBe("ok");
    expect(co2ChipTone(799)).toBe("ok");
    expect(co2ChipTone(800)).toBe("warn");
    expect(co2ChipTone(1200)).toBe("warn");
    expect(co2ChipTone(1201)).toBe("error");

    // VOC boundaries & non-finite / undefined guards
    expect(matrixVocTone(null)).toBe("neutral");
    expect(matrixVocTone(undefined)).toBe("neutral");
    expect(matrixVocTone(Number.NaN)).toBe("neutral");
    expect(matrixVocTone(Number.POSITIVE_INFINITY)).toBe("neutral");
    expect(matrixVocTone(Number.NEGATIVE_INFINITY)).toBe("neutral");
    expect(matrixVocTone(-0)).toBe("ok");
    expect(matrixVocTone(300)).toBe("ok");
    expect(matrixVocTone(499)).toBe("ok");
    expect(matrixVocTone(500)).toBe("warn");
    expect(matrixVocTone(600)).toBe("warn");
    expect(matrixVocTone(999)).toBe("warn");
    expect(matrixVocTone(1000)).toBe("error");
    expect(matrixVocTone(1100)).toBe("error");

    // Humidity boundaries & non-finite / undefined guards
    expect(matrixHumidityTone(null)).toBe("neutral");
    expect(matrixHumidityTone(undefined)).toBe("neutral");
    expect(matrixHumidityTone(Number.NaN)).toBe("neutral");
    expect(matrixHumidityTone(Number.POSITIVE_INFINITY)).toBe("neutral");
    expect(matrixHumidityTone(Number.NEGATIVE_INFINITY)).toBe("neutral");
    expect(matrixHumidityTone(28)).toBe("warn");
    expect(matrixHumidityTone(29)).toBe("warn");
    expect(matrixHumidityTone(30)).toBe("neutral");
    expect(matrixHumidityTone(50)).toBe("neutral");
    expect(matrixHumidityTone(64)).toBe("neutral");
    expect(matrixHumidityTone(65)).toBe("warn");
    expect(matrixHumidityTone(68)).toBe("warn");

    // Airflow formatting: null/undefined/non-finite, -0 normalization, rounding, half-known sides, typographic minus
    expect(formatMatrixAirflow(null, null)).toEqual({ text: "—", split: false, known: false });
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
    expect(formatMatrixAirflow(-0.4, 0)).toEqual({
      text: "0\u00a0m³/h",
      split: false,
      known: true,
    });
    expect(formatMatrixAirflow(-0.4, null)).toEqual({
      text: "0↑/—↓",
      split: true,
      known: true,
    });
    expect(formatMatrixAirflow(40, 40)).toEqual({
      text: "40\u00a0m³/h",
      split: false,
      known: true,
    });
    expect(formatMatrixAirflow(40.4, 40.2)).toEqual({
      text: "40\u00a0m³/h",
      split: false,
      known: true,
    });
    expect(formatMatrixAirflow(50, 0)).toEqual({ text: "50↑/0↓", split: true, known: true });
    expect(formatMatrixAirflow(50, null)).toEqual({ text: "50↑/—↓", split: true, known: true });
    expect(formatMatrixAirflow(null, 30)).toEqual({ text: "—↑/30↓", split: true, known: true });
    expect(formatMatrixAirflow(Number.NaN, 30)).toEqual({
      text: "—↑/30↓",
      split: true,
      known: true,
    });
    expect(formatMatrixAirflow(-5, 10)).toEqual({ text: "−5↑/10↓", split: true, known: true });
    expect(formatMatrixAirflow(-5, -5)).toEqual({
      text: "−5\u00a0m³/h",
      split: false,
      known: true,
    });

    // Mode badges: complete label/tone/icon verification across explicit modes and flow fallbacks
    expect(matrixModeBadge(sampleUnit({ available: false }), en, commonEn)).toEqual({
      label: "Unavailable",
      tone: "error",
      icon: "mdi:lan-disconnect",
    });
    expect(matrixModeBadge(sampleUnit({ frost_protection_active: true }), en, commonEn)).toEqual({
      label: "Frost",
      tone: "info",
      icon: "mdi:snowflake-alert",
    });
    expect(matrixModeBadge(sampleUnit({ intensive_active: true }), en, commonEn)).toEqual({
      label: "Intensive",
      tone: "warn",
      icon: "mdi:fan-plus",
    });
    expect(matrixModeBadge(sampleUnit({ operation_mode: "automatic" }), en, commonEn)).toEqual({
      label: "Auto",
      tone: "info",
      icon: "mdi:fan-auto",
    });
    expect(
      matrixModeBadge(sampleUnit({ operation_mode: "humidity_control" }), en, commonEn),
    ).toEqual({
      label: "Humidity",
      tone: "info",
      icon: "mdi:water-percent",
    });
    expect(matrixModeBadge(sampleUnit({ operation_mode: "co2_control" }), en, commonEn)).toEqual({
      label: "CO₂",
      tone: "info",
      icon: "mdi:molecule-co2",
    });
    expect(matrixModeBadge(sampleUnit({ operation_mode: "unbalanced" }), en, commonEn)).toEqual({
      label: "Unbalanced",
      tone: "info",
      icon: "mdi:swap-horizontal",
    });
    expect(matrixModeBadge(sampleUnit({ operation_mode: "off" }), en, commonEn)).toEqual({
      label: "Off",
      tone: "neutral",
      icon: "mdi:power",
    });
    // Normal balanced manual operation suppresses the noisy Manual pill (returns null).
    expect(matrixModeBadge(sampleUnit({ operation_mode: "manual" }), en, commonEn)).toBeNull();
    expect(
      matrixModeBadge(
        sampleUnit({ operation_mode: null, supply_air_flow: 0, extract_air_flow: 0 }),
        en,
        commonEn,
      ),
    ).toEqual({ label: "Off", tone: "neutral", icon: "mdi:power" });
    expect(
      matrixModeBadge(
        sampleUnit({ operation_mode: "unexpected", supply_air_flow: 50, extract_air_flow: 20 }),
        en,
        commonEn,
      ),
    ).toEqual({ label: "Unbalanced", tone: "info", icon: "mdi:swap-horizontal" });
    expect(
      matrixModeBadge(
        sampleUnit({ operation_mode: null, supply_air_flow: null, extract_air_flow: null }),
        en,
        commonEn,
      ),
    ).toEqual({ label: "Unknown", tone: "neutral", icon: "mdi:help-circle-outline" });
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
        sampleUnit({ operation_mode: null, supply_air_flow: 40.4, extract_air_flow: 40.2 }),
        en,
        commonEn,
      ),
    ).toBeNull();

    // Precedence, whitespace trimming, half-known flow fallback, and DE parity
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
        sampleUnit({ operation_mode: null, supply_air_flow: -0, extract_air_flow: 0 }),
        de,
        commonDe,
      ),
    ).toEqual({ label: "Aus", tone: "neutral", icon: "mdi:power" });
    expect(
      matrixModeBadge(
        sampleUnit({ operation_mode: null, supply_air_flow: 40, extract_air_flow: null }),
        de,
        commonDe,
      ),
    ).toBeNull();

    // Summary aggregation: empty list, exact 1200 boundary, non-finite CO₂, offline vs high CO₂ precedence
    expect(summarizeMatrix([])).toEqual({
      total: 0,
      offline: 0,
      initializing: 0,
      highCo2: 0,
      tone: "green",
    });
    expect(summarizeMatrix([sampleUnit()])).toEqual({
      total: 1,
      offline: 0,
      initializing: 0,
      highCo2: 0,
      tone: "green",
    });
    expect(summarizeMatrix(sampleMatrix().units)).toEqual({
      total: 3,
      offline: 0,
      initializing: 0,
      highCo2: 1,
      tone: "amber",
    });
    expect(summarizeMatrix([sampleUnit({ available: false })])).toEqual({
      total: 1,
      offline: 1,
      initializing: 0,
      highCo2: 0,
      tone: "red",
    });
    expect(summarizeMatrix([sampleUnit({ available: false, initializing: true })])).toEqual({
      total: 1,
      offline: 0,
      initializing: 1,
      highCo2: 0,
      tone: "green",
    });
    expect(
      summarizeMatrix([
        sampleUnit({ co2_extract_air: 1200 }),
        sampleUnit({ key: "slave_3", co2_extract_air: Number.NaN }),
        sampleUnit({ key: "slave_4", co2_extract_air: Number.POSITIVE_INFINITY }),
      ]),
    ).toEqual({ total: 3, offline: 0, initializing: 0, highCo2: 0, tone: "green" });
    expect(
      summarizeMatrix([
        sampleUnit({ available: false, co2_extract_air: 1800 }),
        sampleUnit({ key: "slave_3", available: true, co2_extract_air: 1201 }),
      ]),
    ).toEqual({ total: 2, offline: 1, initializing: 0, highCo2: 1, tone: "red" });

    // Dehumidification tooltip formatting
    const u = sampleUnit();
    const okTip = formatDehumTooltip(
      u.dehumidification_possible,
      u.absolute_humidity_supply_air,
      u.absolute_humidity_extract_air,
      "en",
    );
    expect(okTip).toContain("7.4 g/m³");
    expect(okTip).toContain("10.2 g/m³");
    expect(formatDehumTooltip(false, null, null, "en")).toContain("—");
  });
});

describe("meltem-climate-matrix-card element", () => {
  it("renders table rows, header chips, dehumidification details, room navigation, and more-info interactions", async () => {
    const payload = sampleMatrix();
    const callWS = mockCallWS(async () => payload);
    const el = mountMatrixCard(
      { show_header: true, room_navigation_enabled: true },
      makeMockHass({
        states: {
          "sensor.living_outdoor_temp": { state: "4.5" },
          "sensor.living_co2": { state: "840" },
        },
        callWS,
      }),
    );

    await settle(el);

    expect(callWS).toHaveBeenCalledTimes(1);
    expect(callWS).toHaveBeenCalledWith({
      type: "meltem_ventilation/climate_matrix",
      language: "en",
    });
    // Mixed setup filters out plain sensorless Bath row and conveys elevated CO₂ via tinted header icon badge.
    const renderedRows = Array.from(el.shadowRoot?.querySelectorAll(".cm-row") ?? []);
    expect(renderedRows).toHaveLength(2);
    expect(el.shadowRoot?.querySelector("ha-card")?.className).toBe("");
    expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-warn")).not.toBeNull();
    expect(el.shadowRoot?.querySelector("h2.mv-card-title")?.textContent).toContain(
      "Room climate overview",
    );

    // Non-default modes (Auto, Intensive) render actionable mode chips.
    expect(renderedRows[0].querySelector(".cm-mode-chip")?.textContent).toContain("Auto");
    expect(renderedRows[1].querySelector(".cm-mode-chip")?.textContent).toContain("Intensive");

    // Header shows outdoor temperature button + filtered climate room count.
    const headerMeta = el.shadowRoot?.querySelector(".cm-header-meta");
    expect(headerMeta?.textContent).toContain("Outdoor 4.5");
    expect(headerMeta?.textContent).toContain("2 rooms");

    // Clicking outdoor chip fires hass-more-info
    const moreInfo = captureEvents<{ entityId: string }>(el, "hass-more-info");
    headerMeta?.querySelector<HTMLButtonElement>("button.mv-chip")?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_outdoor_temp"]);

    // Clicking room link navigates to subview and updates pathname
    const nav = captureEvents(window, "location-changed");
    el.shadowRoot?.querySelector<HTMLAnchorElement>("a.cm-room-link")?.click();
    expect(nav.events).toHaveLength(1);
    expect(window.location.pathname).toBe("/room-slave-2");

    // Opt-in heat recovery power sub-label rendered under HRV efficiency on living room
    expect(el.shadowRoot?.querySelector(".cm-val-sub")?.textContent).toContain("204 W");

    // Clicking a metric cell opens HA more-info for that entity
    el.shadowRoot?.querySelector<HTMLButtonElement>("button.cm-val-btn")?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.living_outdoor_temp",
      "sensor.living_supply_flow",
    ]);

    // Dehumidification tooltips render status/icons/labels cleanly and are NEVER nested inside buttons
    const dehumCells = Array.from(el.shadowRoot?.querySelectorAll(".cm-cell-dehum") ?? []);
    expect(dehumCells).toHaveLength(2);

    const livingIcon = dehumCells[0].querySelector(".cm-dehum-icon");
    expect(livingIcon?.getAttribute("icon")).toBe("mdi:water-minus-outline");
    expect(livingIcon?.classList.contains("is-ok")).toBe(true);
    expect(dehumCells[0].querySelector(".mv-sr-only")?.textContent).toBe(
      COMMON_UI_I18N.en.dehumidify_possible,
    );

    const officeIcon = dehumCells[1].querySelector(".cm-dehum-icon");
    expect(officeIcon?.getAttribute("icon")).toBe("mdi:water-off-outline");
    expect(officeIcon?.classList.contains("is-muted")).toBe(true);
    expect(dehumCells[1].querySelector(".mv-sr-only")?.textContent).toBe(
      CLIMATE_MATRIX_CARD_I18N.en.dehum_not_possible,
    );

    const tips = Array.from(el.shadowRoot?.querySelectorAll("mv-tooltip") ?? []);
    expect(tips).toHaveLength(2);
    expect(tips[0].label).toBe("Dehumidification info for Living room");
    expect(tips[0].text).toContain("7.4 g/m³");
    expect(tips[0].text).toContain("10.2 g/m³");
    expect(tips[1].label).toBe("Dehumidification info for Office");
    expect(tips[1].text).toContain("13.9 g/m³");
    expect(tips[1].text).toContain("13.5 g/m³");
    for (const tip of tips) {
      expect(tip.closest("button")).toBeNull();
    }
  });

  it("renders offline chrome, static outdoor chip without entity, and fallback room controls", async () => {
    const el = mountMatrixCard(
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

    await settle(el);

    expect(el.shadowRoot?.querySelector(".cm-row.is-offline")).not.toBeNull();
    expect(el.shadowRoot?.querySelector("ha-card")?.className).toBe("");
    expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-error")).not.toBeNull();

    // Without outdoor_temperature_entity_id, the outdoor chip is a static <span> (zero chip buttons).
    const headerMeta = el.shadowRoot?.querySelector(".cm-header-meta");
    expect(headerMeta?.textContent).toContain("1 offline");
    expect(headerMeta?.querySelectorAll("button.mv-chip")).toHaveLength(0);
    expect(headerMeta?.querySelectorAll("span.mv-chip")).toHaveLength(2);

    // Offline unit falls back to connectivity button; entity-less unit renders static room label.
    const moreInfo = captureEvents<{ entityId: string }>(el, "hass-more-info");
    el.shadowRoot?.querySelector<HTMLButtonElement>("button.cm-room-link")?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["binary_sensor.living_conn"]);
    expect(el.shadowRoot?.querySelector(".cm-room-static")?.textContent).toBe("Static");
  });

  it("renders loading skeleton, WS error + retry, empty states, and show_header=false", async () => {
    const firstLoad = createDeferred<ClimateMatrixPayload>();
    const retryLoad = createDeferred<ClimateMatrixPayload>();
    let attempt = 0;
    const callWS = mockCallWS(() => {
      attempt += 1;
      return attempt === 1 ? firstLoad.promise : retryLoad.promise;
    });

    const el = mountMatrixCard({ show_header: false }, makeMockHass({ callWS }));
    await settle(el);

    // Initial in-flight request shows accessible loading skeleton.
    expect(el.shadowRoot?.querySelector("ha-card.is-chrome-state")).not.toBeNull();
    const skel = el.shadowRoot?.querySelector(".mv-skeleton");
    expect(skel?.getAttribute("role")).toBe("status");
    expect(skel?.getAttribute("aria-busy")).toBe("true");
    expect(skel?.querySelectorAll(".mv-skel-box")).toHaveLength(4);

    // Initial WS failure renders alert error box with message and retry button.
    firstLoad.reject(new Error("WS unavailable"));
    await settle(el);
    const errBox = el.shadowRoot?.querySelector(".mv-error-box");
    expect(errBox?.getAttribute("role")).toBe("alert");
    expect(errBox?.textContent).toContain("WS unavailable");

    // Clicking retry returns to loading skeleton while retry request is in flight.
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
    await settle(el);
    expect(el.shadowRoot?.querySelector(".mv-skeleton")).not.toBeNull();

    // Resolving with found=false renders calm empty state without card header.
    retryLoad.resolve(sampleMatrix({ found: false, units: [] }));
    await settle(el);
    expect(el.shadowRoot?.querySelector('.mv-empty-state[role="status"]')).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".mv-card-header")).toBeNull();

    // Valid payload with zero configured units (found=true, units=[]) also renders empty state.
    const emptyUnitsEl = mountMatrixCard(
      { show_header: true },
      makeMockHass({ callWS: async () => sampleMatrix({ found: true, units: [] }) }),
    );
    await settle(emptyUnitsEl);
    expect(emptyUnitsEl.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    expect(emptyUnitsEl.shadowRoot?.querySelector(".cm-table")).toBeNull();
  });

  it("refreshes on callWS fallback when watched entities or last_updated change and ignores unrelated entities", async () => {
    let callCount = 0;
    const callWS = mockCallWS(async () => {
      callCount += 1;
      return sampleMatrix({
        language: "de",
        outdoor_air_temperature: callCount >= 4 ? 3.0 : 4.5,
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

    const el = mountMatrixCard(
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
    await settle(el);
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(callWS).toHaveBeenCalledWith({
      type: "meltem_ventilation/climate_matrix",
      language: "de",
    });
    expect(el.shadowRoot?.querySelector(".mv-card-title")?.textContent).toContain("Raumklima");

    // Unrelated entity update does not trigger a redundant callWS refresh.
    el.hass = {
      ...el.hass,
      states: {
        ...el.hass.states,
        "sensor.unrelated_kitchen_temp": { state: "23.0", last_updated: "t1b" },
      },
    };
    await settle(el);
    expect(callCount).toBe(1);

    // Mode entity state change triggers callWS refresh.
    el.hass = {
      ...el.hass,
      states: {
        ...el.hass.states,
        "select.living_operation_mode": { state: "manual", last_updated: "t2" },
      },
    };
    await settle(el);
    expect(callCount).toBe(2);

    // Same state value with newer last_updated on frost entity also triggers refresh.
    el.hass = {
      ...el.hass,
      states: {
        ...el.hass.states,
        "binary_sensor.living_frost": { state: "off", last_updated: "t3" },
      },
    };
    await settle(el);
    expect(callCount).toBe(3);
    expect(el.shadowRoot?.querySelector(".cm-row")?.textContent).toContain("Frost");

    // Outdoor temperature entity update also triggers refresh via _watchKey().
    el.hass = {
      ...el.hass,
      states: {
        ...el.hass.states,
        "sensor.living_outdoor_temp": { state: "3.0", last_updated: "t4" },
      },
    };
    await settle(el);
    expect(callCount).toBe(4);
    expect(el.shadowRoot?.querySelector(".cm-header-meta")?.textContent).toContain("3,0\u00a0°C");
  });

  it("emits valid WAI-ARIA table roles, grid style, accessible button names, mobile labels, and online fallback room buttons", async () => {
    const basePayload = sampleMatrix();
    const payload = sampleMatrix({
      units: [
        basePayload.units[0],
        basePayload.units[1],
        // Partial climate unit (CO₂ only, no temp/dehum) exercises static cells + supply_air_flow room fallback.
        makePlainUnit({
          key: "slave_4",
          name: "Study",
          co2_extract_air: 720,
          entities: {
            supply_air_flow: "sensor.study_supply_flow",
            co2_extract_air: "sensor.study_co2",
          },
        }),
      ],
    });
    const el = mountMatrixCard(
      { show_header: true, room_navigation_enabled: false },
      makeMockHass({ callWS: async () => payload }),
    );

    await settle(el);

    // data-cols and --cm-cols custom property stay in lockstep with detected capability columns.
    const table = el.shadowRoot?.querySelector<HTMLElement>('.cm-table[role="table"]');
    expect(table?.getAttribute("data-cols")).toBe("8");
    expect(table?.style.getPropertyValue("--cm-cols")).toBe(
      buildMatrixGridTemplate(detectMatrixColumns(payload.units)),
    );

    // Proper rowgroup -> row -> columnheader/rowheader/cell ARIA table hierarchy.
    const headGroup = table?.querySelector('.cm-head-group[role="rowgroup"]');
    expect(headGroup).not.toBeNull();
    expect(headGroup?.querySelector('.cm-head[role="row"]')).not.toBeNull();
    expect(headGroup?.querySelectorAll('[role="columnheader"]')).toHaveLength(8);

    const rows = Array.from(
      table?.querySelectorAll('.cm-body[role="rowgroup"] .cm-row[role="row"]') ?? [],
    );
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.querySelectorAll('[role="rowheader"]')).toHaveLength(1);
      const cells = Array.from(row.querySelectorAll(".cm-cell"));
      expect(cells).toHaveLength(7);
      for (const cell of cells) {
        expect(cell.getAttribute("role")).toBe("cell");
      }
    }

    // Metric buttons do NOT override child text with aria-label; visible readings stay in accessible name.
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

    // Balanced airflow row shows m³/h inline with no secondary unit line.
    expect(rows[0].querySelector(".cm-cell-airflow .cm-val-sub")).toBeNull();

    // Split airflow button hides symbolic arrows and unit subtext from SR, exposing full supply/extract reading + open details.
    const officeFlowBtn = rows[1].querySelector<HTMLButtonElement>(
      ".cm-cell-airflow button.cm-val-btn",
    );
    expect(officeFlowBtn?.hasAttribute("aria-label")).toBe(false);
    expect(officeFlowBtn?.querySelector('.cm-val-main[aria-hidden="true"]')?.textContent).toBe(
      "60↑/40↓",
    );
    expect(officeFlowBtn?.querySelector('.cm-val-sub[aria-hidden="true"]')?.textContent).toBe(
      "m³/h",
    );
    expect(officeFlowBtn?.textContent).toContain("Supply 60\u00a0m³/h, extract 40\u00a0m³/h");
    expect(officeFlowBtn?.textContent).toContain("Office: open Airflow details");

    // .cm-cell-lbl never sets aria-hidden="true", so static cells retain metric labels on mobile.
    const cellLabels = Array.from(el.shadowRoot?.querySelectorAll(".cm-cell-lbl") ?? []);
    expect(cellLabels.length).toBeGreaterThan(0);
    for (const lbl of cellLabels) {
      expect(lbl.getAttribute("aria-hidden")).not.toBe("true");
    }
    const studyStaticCells = Array.from(rows[2].querySelectorAll(".cm-val-static"));
    expect(studyStaticCells.some((elCell) => elCell.textContent?.includes("Temp"))).toBe(true);
    expect(studyStaticCells.some((elCell) => elCell.textContent?.includes("RH"))).toBe(true);
    expect(
      studyStaticCells.some(
        (elCell) =>
          elCell.textContent?.includes("Drying") &&
          elCell.textContent?.includes("Dehumidification"),
      ),
    ).toBe(true);
    // Visible mobile labels render on Temp, Humidity, and Dehum (never floating unlabeled on narrow screens).
    const livingCells = Array.from(rows[0].querySelectorAll(".cm-cell"));
    expect(livingCells[1].querySelector(".cm-cell-lbl")?.classList.contains("mv-sr-only")).toBe(
      false,
    );
    expect(livingCells[2].querySelector(".cm-cell-lbl")?.classList.contains("mv-sr-only")).toBe(
      false,
    );
    expect(livingCells[6].querySelector(".cm-cell-lbl")?.textContent?.trim()).toBe("Drying");

    // Online fallback room buttons prioritize extract_air_temperature over connectivity, then supply_air_flow.
    const moreInfo = captureEvents<{ entityId: string }>(el, "hass-more-info");
    const livingRoomBtn = rows[0].querySelector<HTMLButtonElement>("button.cm-room-link");
    expect(livingRoomBtn?.textContent).toContain("Living room");
    expect(livingRoomBtn?.querySelector(".mv-sr-only")?.textContent).toContain("Open details");
    livingRoomBtn?.click();

    const studyRoomBtn = rows[2].querySelector<HTMLButtonElement>("button.cm-room-link");
    studyRoomBtn?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.living_temp",
      "sensor.study_supply_flow",
    ]);
  });

  it("formats singular room counts, German DIN 5008 dashes, and imperial °F temperatures", async () => {
    const singlePayload = sampleMatrix({
      language: "de",
      outdoor_air_temperature: 10.0,
      units: [sampleUnit({ extract_air_temperature: 20.0 })],
    });
    const el = mountMatrixCard(
      { show_header: true },
      makeMockHass({
        language: "de",
        config: { unit_system: { temperature: "°F" } },
        callWS: async () => singlePayload,
      }),
    );

    await settle(el);

    expect(el.shadowRoot?.querySelectorAll(".cm-row")).toHaveLength(1);
    const headerMeta = el.shadowRoot?.querySelector(".cm-header-meta")?.textContent ?? "";
    expect(headerMeta).toContain("1 Raum");
    expect(headerMeta).not.toContain("1 Räume");
    expect(headerMeta).toContain("50,0\u00a0°F");
    const tempBtnText =
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.cm-val-btn")?.[1]?.textContent ??
      "";
    expect(tempBtnText).toContain("68,0\u00a0°F");
    expect(tempBtnText).toContain(" – ");
  });

  it("aligns VOC/HRV/airflow entities with displayed values, guards non-finite readings, formats grouped integers, and derives pills from tones", async () => {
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
        makeMalformedUnit(
          {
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
            dehumidification_possible: undefined,
            entities: {
              supply_air_flow: "sensor.half_sup_flow",
              extract_air_flow: "sensor.half_ext_flow",
              extract_air_temperature: "sensor.half_temp",
              humidity_extract_air: "sensor.half_rh",
              co2_extract_air: "sensor.half_co2",
              voc_extract_air: "sensor.half_voc_ext",
              heat_recovery_power: "sensor.half_hrv_power",
            },
          },
          sampleUnit(),
        ),
        sampleUnit({
          key: "slave_blank",
          name: "   ",
          operation_mode: "manual",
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

    const el = mountMatrixCard(
      { show_header: true, room_navigation_enabled: false },
      makeMockHass({ callWS: async () => payload }),
    );
    await settle(el);

    expect(el.shadowRoot?.querySelectorAll(".cm-row")).toHaveLength(3);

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

    // Row 0: half-known supply airflow announces SR text; CO₂ grouped + error pill;
    // extract VOC opens voc_extract_air (not voc_supply_air); HRV power-only opens heat_recovery_power.
    const row0FlowBtn = rows[0].querySelector<HTMLButtonElement>(".cm-cell-airflow .cm-val-btn");
    expect(row0FlowBtn?.querySelector('.cm-val-main[aria-hidden="true"]')?.textContent).toBe(
      "50↑/—↓",
    );
    expect(row0FlowBtn?.querySelector('.cm-val-sub[aria-hidden="true"]')?.textContent).toBe("m³/h");
    expect(row0FlowBtn?.textContent).toContain("Supply 50\u00a0m³/h, extract Unknown");
    row0FlowBtn?.click();

    const row0Btns = Array.from(rows[0].querySelectorAll<HTMLButtonElement>("button.cm-val-btn"));
    // Buttons: airflow, temp, rh, co2, voc, hrv (power-only)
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
    moreInfo.clear();
    expect(moreInfo.rawEvents).toHaveLength(0);
    expect(rows[1].textContent).not.toContain("NaN");
    expect(rows[1].textContent).not.toContain("Infinity");
    const row1FlowBtn = rows[1].querySelector<HTMLButtonElement>(".cm-cell-airflow .cm-val-btn");
    expect(row1FlowBtn?.querySelector('.cm-val-main[aria-hidden="true"]')?.textContent).toBe(
      "—↑/30↓",
    );
    expect(row1FlowBtn?.textContent).toContain("Supply Unknown, extract 30\u00a0m³/h");
    row1FlowBtn?.click();

    const row1Cells = Array.from(rows[1].querySelectorAll(".cm-cell"));
    // Temp (idx 1), RH (idx 2), CO₂ (idx 3) are static muted "—" without pills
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
    // normal balanced manual row suppresses the green Manual mode chip;
    // rounded half-known airflow omits NaN; low RH gets warn pill; normal CO₂ gets ok tone without pill.
    expect(rows[2].querySelector(".cm-room-static")?.textContent).toBe("slave_blank");
    expect(rows[2].querySelector(".cm-mode-chip")).toBeNull();
    expect(rows[2].querySelector(".cm-cell-airflow button.cm-val-btn")).toBeNull();
    expect(rows[2].querySelector(".cm-cell-airflow")?.textContent).toContain(
      "Supply 50\u00a0m³/h, extract Unknown",
    );
    const row2Cells = Array.from(rows[2].querySelectorAll(".cm-cell"));
    expect(row2Cells[1].querySelector("button.cm-val-btn")).toBeNull();
    expect(row2Cells[2].querySelector(".cm-val-main.is-pill.is-warn")?.textContent).toBe("25%");
    expect(row2Cells[3].querySelector(".cm-val-main.is-pill")).toBeNull();
    expect(row2Cells[3].querySelector(".cm-val-main.is-ok")?.textContent).toBe("650\u00a0ppm");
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
        makeMalformedUnit(
          {
            key: "slave_abs_nav",
            name: "Absolute Path Room",
            available: true,
            navigation_path: "/meltem/room-abs",
            entities: undefined,
          },
          sampleUnit(),
        ),
      ],
    });

    const el = mountMatrixCard(
      { show_header: true, room_navigation_enabled: true },
      makeMockHass({ callWS: async () => payload }),
    );
    await settle(el);

    const rows = Array.from(el.shadowRoot?.querySelectorAll(".cm-row") ?? []);
    expect(rows).toHaveLength(3);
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
  });

  it("exposes Lovelace metadata, avoids redundant WS fetches on display-only setConfig, normalizes malformed config, and recovers from post-load errors", async () => {
    expect(MeltemClimateMatrixCard.getStubConfig()).toEqual({
      type: "custom:meltem-climate-matrix-card",
      show_header: true,
    });
    const configForm = MeltemClimateMatrixCard.getConfigForm();
    expect(configForm.schema.map((field) => field.name)).toEqual([
      "show_header",
      "room_navigation_enabled",
    ]);
    document.documentElement.lang = "en";
    expect(configForm.computeLabel?.({ name: "show_header" })).toBe("Show card header");
    expect(configForm.computeHelper?.({ name: "room_navigation_enabled" })).toContain(
      "room subviews",
    );

    let failNext = false;
    const callWS = mockCallWS(async (msg) => {
      if (failNext) throw new Error("Refresh failed");
      return sampleMatrix({
        language: msg.language === "de" ? "de" : "en",
        outdoor_air_temperature: 10.0,
        units: [sampleUnit({ extract_air_temperature: 20.0, co2_extract_air: 1250 })],
      });
    });

    const el = mountMatrixCard(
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
    expect(el.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    await settle(el);
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(el.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();

    // Display-only setConfig changes do NOT trigger redundant WS fetches.
    el.setConfig({ show_header: false, room_navigation_enabled: true });
    await el.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(el.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(el.shadowRoot?.querySelector("a.cm-room-link")).not.toBeNull();

    // Malformed configs (null, undefined, array, invalid types) normalize cleanly without refetching.
    el.setConfig(null);
    el.setConfig(undefined);
    el.setConfig([] as unknown as ClimateMatrixCardConfig);
    el.setConfig({
      type: "  ",
      show_header: "false",
      room_navigation_enabled: 1,
      language: "   ",
    } as unknown as ClimateMatrixCardConfig);
    await el.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(el.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
    expect(el.shadowRoot?.querySelector("a.cm-room-link")).toBeNull();

    // Changing language DOES trigger a WS refresh and updates German formatting (1.250 ppm).
    el.setConfig({ show_header: true, language: "de" });
    await settle(el);
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(callWS).toHaveBeenLastCalledWith({
      type: "meltem_ventilation/climate_matrix",
      language: "de",
    });
    expect(el.shadowRoot?.querySelector(".mv-card-title")?.textContent).toContain("Raumklima");
    expect(el.shadowRoot?.textContent).toContain("1.250\u00a0ppm");

    // Persistent alert live region stays mounted while empty so post-load failures never mount cold.
    const liveRegionBefore = el.shadowRoot?.querySelector(".cm-post-error.mv-live-region");
    expect(liveRegionBefore?.getAttribute("role")).toBe("alert");
    expect(liveRegionBefore?.classList.contains("is-empty")).toBe(true);
    expect(liveRegionBefore?.querySelector(".mv-error-box")).toBeNull();

    // Post-load refresh failure keeps existing rows mounted and populates the persistent alert region.
    failNext = true;
    el.hass = {
      ...el.hass,
      states: {
        ...el.hass.states,
        "sensor.living_temp": { state: "20.5", last_updated: "t2" },
      },
    };
    await settle(el);
    expect(liveRegionBefore?.classList.contains("is-empty")).toBe(false);
    const postErr = el.shadowRoot?.querySelector(".cm-post-error .mv-error-box");
    expect(postErr).not.toBeNull();
    expect(postErr?.textContent).toContain("Refresh failed");
    expect(el.shadowRoot?.querySelectorAll(".cm-row")).toHaveLength(1);

    failNext = false;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".cm-post-error .mv-retry-btn")?.click();
    await settle(el);
    const liveRegionAfter = el.shadowRoot?.querySelector(".cm-post-error.mv-live-region");
    expect(liveRegionAfter?.getAttribute("role")).toBe("alert");
    expect(liveRegionAfter?.classList.contains("is-empty")).toBe(true);
    expect(el.shadowRoot?.querySelector(".cm-post-error .mv-error-box")).toBeNull();
  });

  it("handles push subscriptions, live updates, dynamic temperature unit changes, language re-subscription, and disconnect cleanup", async () => {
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

    const subEl = mountMatrixCard({ show_header: true }, sub.hass);
    await settle(subEl);

    expect(sub.subscribeMessage).toHaveBeenCalledTimes(1);
    expect(sub.subscribeMessage).toHaveBeenCalledWith(expect.any(Function), {
      type: "meltem_ventilation/subscribe_climate_matrix",
      language: "en",
    });
    expect(sub.subscriberCount()).toBe(1);
    expect(subEl.shadowRoot?.querySelector("ha-card")?.className).toBe("");
    expect(subEl.shadowRoot?.querySelector(".mv-icon-badge")).not.toBeNull();
    expect(subEl.shadowRoot?.querySelector(".mv-icon-badge.is-warn")).toBeNull();
    expect(subEl.shadowRoot?.querySelector(".mv-icon-badge.is-error")).toBeNull();
    expect(subEl.shadowRoot?.textContent).toContain("20.0\u00a0°C");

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

    // Live subscription push updates card chrome and rows in place without re-subscribing.
    sub.push(
      sampleMatrix({
        outdoor_air_temperature: 10.0,
        units: [sampleUnit({ available: false })],
      }),
    );
    await subEl.updateComplete;
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(1);
    expect(subEl.shadowRoot?.querySelector(".mv-icon-badge.is-error")).not.toBeNull();
    expect(subEl.shadowRoot?.querySelector(".cm-header-meta")?.textContent).toContain("1 offline");

    // Language config change tears down the previous stream and re-subscribes with the new locale.
    subEl.setConfig({ show_header: true, language: "de" });
    await settle(subEl);
    expect(sub.unsubscribe).toHaveBeenCalledTimes(1);
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(2);
    expect(sub.subscribeMessage).toHaveBeenLastCalledWith(expect.any(Function), {
      type: "meltem_ventilation/subscribe_climate_matrix",
      language: "de",
    });
    expect(sub.subscriberCount()).toBe(1);

    // Removing element unsubscribes push stream; clearing hass exposes undefined getter.
    subEl.remove();
    expect(sub.unsubscribe).toHaveBeenCalledTimes(2);
    expect(sub.subscriberCount()).toBe(0);
    subEl.hass = undefined;
    expect(subEl.hass).toBeUndefined();
  });

  it("renders a minimal 2-column matrix and symmetric airflow entity fallbacks when optional sensors are absent", async () => {
    const plainPayload = sampleMatrix({
      outdoor_air_temperature: null,
      outdoor_temperature_entity_id: null,
      units: [
        makePlainUnit({
          key: "slave_plain_extract",
          name: "Hallway",
          supply_air_flow: null,
          extract_air_flow: 30,
          entities: {
            supply_air_flow: "sensor.hall_supply_flow",
          },
        }),
        makePlainUnit({
          key: "slave_plain_supply",
          name: "Storage",
          supply_air_flow: 40,
          extract_air_flow: 40,
          entities: {
            extract_air_flow: "sensor.storage_extract_flow",
          },
        }),
      ],
    });

    const el = mountMatrixCard(
      { show_header: true },
      makeMockHass({ callWS: async () => plainPayload }),
    );
    await settle(el);

    const table = el.shadowRoot?.querySelector<HTMLElement>(".cm-table");
    expect(table?.getAttribute("data-cols")).toBe("2");
    expect(table?.style.getPropertyValue("--cm-cols")).toBe(
      "minmax(8.25rem, 1.5fr) minmax(5.25rem, 0.9fr)",
    );
    expect(
      Array.from(table?.querySelectorAll(".cm-col-head") ?? []).map((h) => h.textContent?.trim()),
    ).toEqual(["Room", "Airflow"]);

    const rows = Array.from(table?.querySelectorAll(".cm-row") ?? []);
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelectorAll(".cm-cell")).toHaveLength(1);
    expect(rows[1].querySelectorAll(".cm-cell")).toHaveLength(1);

    // Half-known extract falls back to supply_air_flow; balanced flow falls back to extract_air_flow.
    const moreInfo = captureEvents<{ entityId: string }>(el, "hass-more-info");
    rows[0].querySelector<HTMLButtonElement>(".cm-cell-airflow .cm-val-btn")?.click();
    rows[1].querySelector<HTMLButtonElement>(".cm-cell-airflow .cm-val-btn")?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.hall_supply_flow",
      "sensor.storage_extract_flow",
    ]);
  });

  it("enriches humidity cells with dew point tooltips and mold risk tone escalation without adding columns", async () => {
    const sub = makeSubHass(
      sampleMatrix({
        units: [
          sampleUnit({
            key: "slave_low",
            name: "Living room",
            humidity_extract_air: 54,
            dew_point_extract_air: 11.2,
            mold_risk: "low",
            entities: {
              ...sampleUnit().entities,
              dew_point_extract_air: "sensor.living_dew_point",
            },
          }),
          sampleUnit({
            key: "slave_elevated",
            name: "Bedroom",
            humidity_extract_air: 61,
            dew_point_extract_air: 14.3,
            mold_risk: "elevated",
          }),
          sampleUnit({
            key: "slave_high",
            name: "Bathroom",
            humidity_extract_air: 72,
            dew_point_extract_air: 16.5,
            mold_risk: "high",
          }),
          sampleUnit({
            key: "slave_offline",
            name: "Guest",
            available: false,
            humidity_extract_air: 78,
            dew_point_extract_air: 17.0,
            mold_risk: "high",
          }),
        ],
      }),
      { config: { unit_system: { temperature: "°C" } } },
    );

    const el = mountMatrixCard({ show_header: true }, sub.hass);
    await settle(el);

    // Column count stays unchanged (no extra columns added).
    const table = el.shadowRoot?.querySelector<HTMLElement>(".cm-table");
    expect(table?.getAttribute("data-cols")).toBe("7");

    const rows = Array.from(el.shadowRoot?.querySelectorAll(".cm-row") ?? []);
    expect(rows).toHaveLength(4);

    // Row 0 (low mold risk): normal neutral RH, visible compact dew point subtext + dew point tooltip, no risk icon.
    const row0RhCell = rows[0].querySelectorAll(".cm-cell")[2];
    expect(row0RhCell.querySelector(".cm-val-main.is-pill")).toBeNull();
    expect(row0RhCell.querySelector(".cm-risk-icon")).toBeNull();
    expect(row0RhCell.querySelector(".cm-val-sub")?.textContent).toBe("DP 11.2\u00a0°C");
    expect(row0RhCell.querySelector(".cm-val-btn")?.getAttribute("title")).toBe(
      "Dew pt. 11.2\u00a0°C",
    );

    // Row 1 (elevated mold risk with 61% RH): warn pill + alert-outline icon + sr-only status + compact dew point.
    const row1RhCell = rows[1].querySelectorAll(".cm-cell")[2];
    expect(row1RhCell.querySelector(".cm-val-main.is-pill.is-warn")?.textContent).toBe("61%");
    expect(row1RhCell.querySelector(".cm-risk-icon")?.getAttribute("icon")).toBe(
      "mdi:alert-outline",
    );
    expect(row1RhCell.textContent).toContain("(Elevated moisture)");
    expect(row1RhCell.querySelector(".cm-val-sub")?.textContent).toBe("DP 14.3\u00a0°C");
    expect(row1RhCell.querySelector(".cm-val-btn")?.getAttribute("title")).toBe(
      "Dew pt. 14.3\u00a0°C",
    );

    // Row 2 (high mold risk): error pill + alert icon + sr-only status + compact dew point.
    const row2RhCell = rows[2].querySelectorAll(".cm-cell")[2];
    expect(row2RhCell.querySelector(".cm-val-main.is-pill.is-error")?.textContent).toBe("72%");
    expect(row2RhCell.querySelector(".cm-risk-icon")?.getAttribute("icon")).toBe("mdi:alert");
    expect(row2RhCell.textContent).toContain("(Mold risk)");
    expect(row2RhCell.querySelector(".cm-val-sub")?.textContent).toBe("DP 16.5\u00a0°C");
    expect(row2RhCell.querySelector(".cm-val-btn")?.getAttribute("title")).toBe(
      "Dew pt. 16.5\u00a0°C",
    );

    // Row 3 (offline): suppresses stale mold risk pill, risk icon, dew point subtext, and tooltip.
    const row3RhCell = rows[3].querySelectorAll(".cm-cell")[2];
    expect(row3RhCell.querySelector(".is-pill")).toBeNull();
    expect(row3RhCell.querySelector(".cm-risk-icon")).toBeNull();
    expect(row3RhCell.querySelector(".cm-val-sub")).toBeNull();
    expect(row3RhCell.querySelector(".cm-val-static")?.hasAttribute("title")).toBe(false);

    // Live switch to imperial °F updates both dew point subtext and tooltips immediately without re-subscribing.
    el.hass = {
      ...sub.hass,
      config: { unit_system: { temperature: "°F" } },
    };
    await el.updateComplete;
    const row0RhAfter = el.shadowRoot
      ?.querySelectorAll(".cm-row")[0]
      ?.querySelectorAll(".cm-cell")[2];
    expect(row0RhAfter?.querySelector(".cm-val-btn")?.getAttribute("title")).toBe(
      "Dew pt. 52.2\u00a0°F",
    );
    expect(row0RhAfter?.querySelector(".cm-val-sub")?.textContent).toBe("DP 52.2\u00a0°F");

    // German locale renders "TP" subtext, "Taupunkt" tooltip, and localized sr-only mold risk status.
    const deEl = mountMatrixCard(
      { show_header: true, language: "de" },
      makeMockHass({
        language: "de",
        callWS: async () =>
          sampleMatrix({
            language: "de",
            units: [
              sampleUnit({
                humidity_extract_air: 54,
                dew_point_extract_air: 11.2,
                mold_risk: "low",
              }),
              sampleUnit({
                key: "slave_3",
                name: "Bad",
                humidity_extract_air: 74,
                dew_point_extract_air: 16.2,
                mold_risk: "high",
              }),
            ],
          }),
      }),
    );
    await settle(deEl);
    const deRows = Array.from(deEl.shadowRoot?.querySelectorAll(".cm-row") ?? []);
    const deRhBtn = deRows[0]?.querySelectorAll(".cm-cell")[2]?.querySelector(".cm-val-btn");
    expect(deRhBtn?.getAttribute("title")).toBe("Taupunkt 11,2\u00a0°C");
    expect(deRhBtn?.querySelector(".cm-val-sub")?.textContent).toBe("TP 11,2\u00a0°C");
    const deHighRhCell = deRows[1]?.querySelectorAll(".cm-cell")[2];
    expect(deHighRhCell?.querySelector(".cm-risk-icon")?.getAttribute("icon")).toBe("mdi:alert");
    expect(deHighRhCell?.textContent).toContain("(Schimmelrisiko)");
    expect(deHighRhCell?.querySelector(".cm-val-sub")?.textContent).toBe("TP 16,2\u00a0°C");
  });

  it("shows single Gateway offline header chip and suppresses per-row Unavailable chips during gateway outage", async () => {
    const offlineUnit = sampleUnit({ available: false });
    expect(
      matrixModeBadge(offlineUnit, CLIMATE_MATRIX_CARD_I18N.en, COMMON_UI_I18N.en, true),
    ).toBeNull();
    expect(
      matrixModeBadge(offlineUnit, CLIMATE_MATRIX_CARD_I18N.en, COMMON_UI_I18N.en, false),
    ).toEqual({
      label: COMMON_UI_I18N.en.unavailable,
      tone: "error",
      icon: "mdi:lan-disconnect",
    });

    const { hass, push } = makeSubHass(
      sampleMatrix({
        gateway_connected: false,
        units: [
          sampleUnit({ key: "slave_2", name: "Living room", available: false }),
          sampleUnit({ key: "slave_3", name: "Office", available: false }),
        ],
      }),
    );
    const el = mountMatrixCard({ show_header: true, language: "en" }, hass);
    await settle(el);

    const root = el.shadowRoot!;
    expect(root.querySelector(".mv-icon-badge.is-error")).not.toBeNull();
    expect(root.querySelector(".cm-header-meta .mv-chip.is-error")?.textContent).toContain(
      "Gateway offline",
    );
    expect(root.querySelectorAll(".cm-mode-chip")).toHaveLength(0);

    // Connected gateway with 1 offline unit keeps "1 offline" header chip + per-row Unavailable badge.
    push(
      sampleMatrix({
        gateway_connected: true,
        units: [
          sampleUnit({ key: "slave_2", name: "Living room", available: true }),
          sampleUnit({ key: "slave_3", name: "Office", available: false }),
        ],
      }),
    );
    await settle(el);
    expect(root.querySelector(".cm-header-meta .mv-chip.is-error")?.textContent).toContain(
      "1 offline",
    );
    expect(root.querySelectorAll(".cm-mode-chip.is-error")).toHaveLength(1);
    expect(root.querySelector(".cm-mode-chip.is-error")?.textContent).toContain("Unavailable");
    expect(root.querySelector(".cm-offline-alert")?.classList.contains("is-empty")).toBe(true);

    // Headerless mode shows an inline gateway-offline alert inside a persistent status live region.
    el.setConfig({ show_header: false, language: "en" });
    push(
      sampleMatrix({
        gateway_connected: false,
        units: [sampleUnit({ key: "slave_2", name: "Living room", available: false })],
      }),
    );
    await settle(el);
    const offlineAlertRegion = root.querySelector(".cm-offline-alert.mv-alert-stack");
    expect(offlineAlertRegion?.getAttribute("role")).toBe("status");
    expect(offlineAlertRegion?.getAttribute("aria-live")).toBe("polite");
    expect(offlineAlertRegion?.classList.contains("is-empty")).toBe(false);
    expect(offlineAlertRegion?.querySelector(".mv-alert-row.sev-error")?.textContent).toContain(
      "Gateway offline",
    );
  });

  it("renders calm Initializing header chip and neutral rows during startup without red offline tint", async () => {
    const initUnit = sampleUnit({
      key: "slave_2",
      name: "Living room",
      available: false,
      initializing: true,
    });
    expect(
      matrixModeBadge(initUnit, CLIMATE_MATRIX_CARD_I18N.en, COMMON_UI_I18N.en, false),
    ).toEqual({
      label: COMMON_UI_I18N.en.initializing,
      tone: "neutral",
      icon: "mdi:progress-clock",
    });

    const { hass, push } = makeSubHass(
      sampleMatrix({
        gateway_connected: true,
        initializing: true,
        units: [
          initUnit,
          sampleUnit({ key: "slave_3", name: "Office", available: false, initializing: true }),
        ],
      }),
    );
    const el = mountMatrixCard({ show_header: true, language: "en" }, hass);
    await settle(el);

    const root = el.shadowRoot!;
    expect(root.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    expect(root.querySelector(".cm-header-meta .mv-chip.is-error")).toBeNull();
    const headerChip = root.querySelector(".cm-header-meta .mv-chip.is-muted");
    expect(headerChip?.textContent).toContain("Initializing…");
    expect(headerChip?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");

    expect(root.querySelectorAll(".cm-row.is-offline")).toHaveLength(0);
    expect(root.querySelectorAll(".cm-row.is-initializing")).toHaveLength(2);
    const modeChips = Array.from(root.querySelectorAll(".cm-mode-chip"));
    expect(modeChips).toHaveLength(2);
    for (const chip of modeChips) {
      expect(chip.classList.contains("is-error")).toBe(false);
      expect(chip.textContent).toContain("Initializing…");
    }

    // Gateway disconnect still takes priority over initializing.
    push(
      sampleMatrix({
        gateway_connected: false,
        initializing: true,
        units: [initUnit],
      }),
    );
    await settle(el);
    expect(root.querySelector(".cm-header-meta .mv-chip.is-error")?.textContent).toContain(
      "Gateway offline",
    );
    expect(root.querySelectorAll(".cm-mode-chip")).toHaveLength(0);
  });

  it("expands .cm-room-head across compact flex cells and reacts to in-place hass darkMode changes", async () => {
    const css = CLIMATE_MATRIX_CARD_STYLES.cssText;
    expect(css).toMatch(/\.cm-room-head\s*\{[^}]*flex\s*:\s*1\s+1\s+auto/s);
    expect(css).toMatch(/\.cm-room-head\s*\{[^}]*width\s*:\s*100%/s);
    expect(css).toMatch(/\.cm-room-link\s*\{[^}]*max-width\s*:\s*calc\(100%\s*\+\s*4px\)/s);

    const themes: { darkMode?: boolean } = { darkMode: false };
    const sub = makeSubHass(sampleMatrix(), { themes });
    const el = mountMatrixCard({ show_header: true, language: "en" }, sub.hass);
    await settle(el);

    const reqSpy = vi.spyOn(el, "requestUpdate");
    themes.darkMode = true;
    el.hass = sub.hass;
    expect(reqSpy).toHaveBeenCalledTimes(1);
    reqSpy.mockRestore();
  });

  it("collapses 16-room matrices with attention-first priority and expands all rows on demand", async () => {
    const units = Array.from({ length: 16 }, (_, idx) =>
      sampleUnit({
        key: `slave_${idx + 2}`,
        name: `Room ${idx + 1}`,
        co2_extract_air: idx === 11 ? 1520 : 520,
        available: idx !== 14,
      }),
    );
    const sub = makeSubHass(sampleMatrix({ units }));
    const el = mountMatrixCard({ show_header: true, language: "en" }, sub.hass);
    await settle(el);

    const root = el.shadowRoot as ShadowRoot;
    expect(root.querySelector(".cm-table.is-many-rooms")).not.toBeNull();
    const collapsedRows = Array.from(root.querySelectorAll(".cm-row"));
    expect(collapsedRows).toHaveLength(6);
    // Offline (Room 15) and high-CO₂ (Room 12) rooms are surfaced first above healthy rooms.
    expect(collapsedRows[0].textContent).toContain("Room 15");
    expect(collapsedRows[1].textContent).toContain("Room 12");

    const toggleBtn = root.querySelector<HTMLButtonElement>(".cm-overflow-toggle");
    expect(toggleBtn?.textContent).toContain("Show all 16 rooms (+10)");
    toggleBtn?.click();
    await el.updateComplete;
    expect(root.querySelectorAll(".cm-row")).toHaveLength(16);
    expect(toggleBtn?.textContent).toContain("Show fewer rooms");
  });
});
