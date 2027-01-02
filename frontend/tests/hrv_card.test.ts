import { beforeEach, describe, expect, it, vi } from "vitest";

import { MeltemHeatRecoveryCard } from "../src/cards/hrv/hrv-card.ts";
import { syncHrvFlowAnimations } from "../src/cards/hrv/hrv-flow-svg.ts";
import {
  buildSchematicAriaLabel,
  computeDehumidifyDelta,
  computeHrvBadgeTone,
  computeHrvCardTone,
  computeHrvCorePillTone,
  computeHrvFlowMode,
  computeSupplyRoomDelta,
  computeTempGain,
  flowPlaybackRate,
  formatDehumidifyDeltaLabel,
  formatSignedTemp,
  HRV_FLOW_DASH_PERIOD,
  type HrvCardConfig,
  hrvCoreSubLabel,
  hrvExplanationText,
  hrvFlowModeBadge,
  isHrvFlowInitializing,
  schematicAirflows,
} from "../src/cards/hrv/hrv-logic.ts";
import { HRV_CARD_STYLES } from "../src/cards/hrv/hrv-styles.ts";
import { CLIMATE_CHART_SELECT_UNIT_EVENT } from "../src/cards/shared.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import { HRV_CARD_I18N } from "../src/generated/i18n/hrv.ts";
import type { RoomOverviewPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import { makeHrvRoomPayload } from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  makeMockHass,
  makeSubHass,
  mockCallWS,
  mountCard,
} from "./helpers/hass.ts";

defineElementOnce("mv-test-hrv-card", MeltemHeatRecoveryCard);

function stubIntersectionObserver() {
  const callbacks: IntersectionObserverCallback[] = [];
  const observed: Element[] = [];
  const disconnect = vi.fn();
  class FakeIntersectionObserver {
    constructor(cb: IntersectionObserverCallback) {
      callbacks.push(cb);
    }
    observe(target: Element): void {
      observed.push(target);
    }
    unobserve(): void {}
    disconnect = disconnect;
  }
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
  return {
    callbacks,
    observed,
    disconnect,
    notify(entries: ReadonlyArray<{ isIntersecting: boolean }>, index = 0): void {
      const cb = callbacks[index];
      expect(cb).toBeTypeOf("function");
      cb(
        entries.map((entry) => entry as IntersectionObserverEntry),
        {} as IntersectionObserver,
      );
    },
  };
}

describe("hrv-logic pure helpers", () => {
  it("classifies flow modes, target-pending fallback, quantized animation durations, and style-guide card tones", () => {
    const en = HRV_CARD_I18N.en;
    const common = COMMON_UI_I18N.en;

    expect(computeHrvFlowMode(makeHrvRoomPayload())).toBe("balanced");
    expect(
      computeHrvFlowMode(makeHrvRoomPayload({ supply_measured: 50, extract_measured: 30 })),
    ).toBe("unbalanced");
    expect(
      computeHrvFlowMode(makeHrvRoomPayload({ supply_measured: 40, extract_measured: 0 })),
    ).toBe("supply_only");
    expect(
      computeHrvFlowMode(makeHrvRoomPayload({ supply_measured: 0, extract_measured: 40 })),
    ).toBe("extract_only");
    expect(
      computeHrvFlowMode(makeHrvRoomPayload({ supply_measured: 0, extract_measured: 0 })),
    ).toBe("stopped");
    expect(computeHrvFlowMode(makeHrvRoomPayload({ available: false }))).toBe("unavailable");

    // Stale/missing measured flow must NOT fabricate airflow from targets unless level_source === "pending".
    expect(
      schematicAirflows(
        makeHrvRoomPayload({
          supply_measured: null,
          extract_measured: null,
          supply_level: 50,
          extract_level: 50,
          level_source: "target",
        }),
      ),
    ).toEqual({ supply: null, extract: null });
    expect(
      computeHrvFlowMode(
        makeHrvRoomPayload({
          supply_measured: null,
          extract_measured: null,
          supply_level: 50,
          extract_level: 50,
          level_source: "target",
        }),
      ),
    ).toBe("unavailable");

    // Pending writes DO show target levels honestly while awaiting readback.
    expect(
      schematicAirflows(
        makeHrvRoomPayload({
          supply_measured: null,
          extract_measured: null,
          supply_level: 60,
          extract_level: 60,
          level_source: "pending",
        }),
      ),
    ).toEqual({ supply: 60, extract: 60 });
    expect(
      schematicAirflows(
        makeHrvRoomPayload({
          supply_measured: 40,
          extract_measured: 40,
          supply_level: 0,
          extract_level: 0,
          level_source: "pending",
        }),
      ),
    ).toEqual({ supply: 0, extract: 0 });
    expect(
      schematicAirflows(
        makeHrvRoomPayload({
          supply_measured: 35,
          extract_measured: 35,
          supply_level: null,
          extract_level: null,
          level_source: "pending",
        }),
      ),
    ).toEqual({ supply: 35, extract: 35 });
    // Non-finite / negative pending targets fall back cleanly to finite measured flows; -0 canonicalizes to +0.
    expect(
      schematicAirflows(
        makeHrvRoomPayload({
          supply_measured: 35,
          extract_measured: -0,
          supply_level: Number.NaN,
          extract_level: -5,
          level_source: "pending",
        }),
      ),
    ).toEqual({ supply: 35, extract: 0 });
    expect(
      Object.is(
        schematicAirflows(makeHrvRoomPayload({ supply_measured: -0, extract_measured: 0 })).supply,
        0,
      ),
    ).toBe(true);
    expect(
      schematicAirflows(
        makeHrvRoomPayload({ supply_measured: -10, extract_measured: Number.POSITIVE_INFINITY }),
      ),
    ).toEqual({ supply: null, extract: null });

    // Partial-null or invalid single-channel readings must NOT fabricate 0 m³/h for the missing side.
    expect(
      computeHrvFlowMode(makeHrvRoomPayload({ supply_measured: 40, extract_measured: null })),
    ).toBe("unavailable");
    expect(
      computeHrvFlowMode(makeHrvRoomPayload({ supply_measured: null, extract_measured: 40 })),
    ).toBe("unavailable");
    expect(
      computeHrvFlowMode(makeHrvRoomPayload({ supply_measured: 0, extract_measured: null })),
    ).toBe("unavailable");
    expect(
      computeHrvFlowMode(makeHrvRoomPayload({ supply_measured: Number.NaN, extract_measured: 40 })),
    ).toBe("unavailable");

    expect(HRV_FLOW_DASH_PERIOD).toBe(68);
    expect(computeHrvCorePillTone(85)).toBe("good");
    expect(computeHrvCorePillTone(59.6)).toBe("good");
    expect(computeHrvCorePillTone(59.4)).toBe("low");
    expect(computeHrvCorePillTone(null)).toBe("idle");
    expect(computeHrvCorePillTone(Number.NaN)).toBe("idle");

    expect(hrvFlowModeBadge("balanced", en, common)).toEqual({
      label: common.balanced,
      tooltip: common.balanced,
      tone: "ok",
      icon: "mdi:scale-balance",
    });
    expect(hrvFlowModeBadge("unbalanced", en, common)).toEqual({
      label: common.mode_unbalanced,
      tooltip: common.mode_unbalanced,
      tone: "warn",
      icon: "mdi:scale-unbalanced",
    });
    expect(hrvFlowModeBadge("unbalanced", en, common, 30.4, "m³/h", false, false, 35.2)).toEqual({
      label: "30↑/35↓\u00a0m³/h",
      tooltip: "Unbalanced · 30↑/35↓\u00a0m³/h",
      tone: "warn",
      icon: "mdi:scale-unbalanced",
    });
    expect(hrvFlowModeBadge("supply_only", en, common)).toEqual({
      label: en.state_supply_only,
      tooltip: en.state_supply_only,
      tone: "info",
      icon: "mdi:home-import-outline",
    });
    expect(hrvFlowModeBadge("supply_only", en, common, 40, "m³/h")).toEqual({
      label: "40↑\u00a0m³/h",
      tooltip: "Supply only · 40\u00a0m³/h",
      tone: "info",
      icon: "mdi:home-import-outline",
    });
    expect(hrvFlowModeBadge("extract_only", en, common)).toEqual({
      label: en.state_extract_only,
      tooltip: en.state_extract_only,
      tone: "warn",
      icon: "mdi:home-export-outline",
    });
    expect(hrvFlowModeBadge("extract_only", en, common, 0, "m³/h", false, false, 45)).toEqual({
      label: "45↓\u00a0m³/h",
      tooltip: "Extract only · 45\u00a0m³/h",
      tone: "warn",
      icon: "mdi:home-export-outline",
    });
    expect(hrvFlowModeBadge("stopped", en, common)).toEqual({
      label: common.mode_off,
      tooltip: en.state_stopped,
      tone: "neutral",
      icon: "mdi:fan-off",
    });
    expect(hrvFlowModeBadge("unavailable", en, common)).toEqual({
      label: common.unavailable,
      tone: "error",
      icon: "mdi:lan-disconnect",
    });
    expect(hrvFlowModeBadge("balanced", en, common, 40.4, "m³/h")).toEqual({
      label: "40\u00a0m³/h",
      tooltip: "Balanced · 40\u00a0m³/h",
      tone: "ok",
      icon: "mdi:scale-balance",
    });
    expect(hrvFlowModeBadge("balanced", HRV_CARD_I18N.de, COMMON_UI_I18N.de, 40, "m³/h")).toEqual({
      label: "40\u00a0m³/h",
      tooltip: "Ausgeglichen · 40\u00a0m³/h",
      tone: "ok",
      icon: "mdi:scale-balance",
    });
    expect(hrvFlowModeBadge("balanced", en, common, 0.4, "m³/h").label).toBe("Balanced");
    expect(hrvFlowModeBadge("balanced", en, common, -10, "m³/h").label).toBe("Balanced");
    expect(hrvFlowModeBadge("balanced", en, common, Number.NaN, "m³/h").label).toBe("Balanced");
    expect(hrvFlowModeBadge("balanced", en, common, 40, "   ").label).toBe("Balanced");

    expect(schematicAirflows(makeHrvRoomPayload({ available: false }))).toEqual({
      supply: null,
      extract: null,
    });

    // Continuous WAAPI playback rates scale proportionally to airflow and return 0 when stopped/invalid.
    expect(flowPlaybackRate(0, 100)).toBe(0);
    expect(flowPlaybackRate(-5, 100)).toBe(0);
    expect(flowPlaybackRate(null, 100)).toBe(0);
    expect(flowPlaybackRate(undefined, 100)).toBe(0);
    expect(flowPlaybackRate(Number.NaN, 100)).toBe(0);
    expect(flowPlaybackRate(Number.POSITIVE_INFINITY, 100)).toBe(0);
    expect(flowPlaybackRate(50, 100)).toBeCloseTo(1.425, 3);
    expect(flowPlaybackRate(100, 100)).toBeCloseTo(2.5, 3);
    expect(flowPlaybackRate(150, 97)).toBeCloseTo(2.5, 3);
    expect(flowPlaybackRate(50, 0)).toBeCloseTo(1.425, 3);
    expect(flowPlaybackRate(50, Number.NaN)).toBeCloseTo(1.425, 3);
    expect(flowPlaybackRate(50, -50)).toBeCloseTo(1.425, 3);

    // Card tone & Material 3 header icon-badge tone follow the shared severity hierarchy.
    expect(computeHrvCardTone(makeHrvRoomPayload())).toBe("green");
    expect(computeHrvBadgeTone(makeHrvRoomPayload())).toBe("ok");
    expect(computeHrvCardTone(makeHrvRoomPayload({ heat_recovery_efficiency: 60 }))).toBe("green");
    expect(computeHrvCardTone(makeHrvRoomPayload({ heat_recovery_efficiency: null }))).toBe(
      "green",
    );
    expect(
      computeHrvCardTone(makeHrvRoomPayload({ supply_measured: 50, extract_measured: 30 })),
    ).toBe("green");
    expect(
      computeHrvCardTone(makeHrvRoomPayload({ supply_measured: 50, extract_measured: 0 })),
    ).toBe("blue");
    expect(
      computeHrvBadgeTone(makeHrvRoomPayload({ supply_measured: 50, extract_measured: 0 })),
    ).toBe("info");
    expect(
      computeHrvCardTone(makeHrvRoomPayload({ supply_measured: 0, extract_measured: 50 })),
    ).toBe("blue");
    expect(computeHrvCardTone(makeHrvRoomPayload({ frost_protection_active: true }))).toBe("blue");
    expect(computeHrvBadgeTone(makeHrvRoomPayload({ frost_protection_active: true }))).toBe("info");
    expect(
      computeHrvCardTone(
        makeHrvRoomPayload({
          frost_protection_active: true,
          supply_measured: 0,
          extract_measured: 0,
        }),
      ),
    ).toBe("blue");
    expect(
      computeHrvCardTone(makeHrvRoomPayload({ supply_measured: 0, extract_measured: 0 })),
    ).toBe("grey");
    expect(
      computeHrvBadgeTone(makeHrvRoomPayload({ supply_measured: 0, extract_measured: 0 })),
    ).toBe("off");
    expect(
      computeHrvCardTone(makeHrvRoomPayload({ supply_measured: 40, extract_measured: null })),
    ).toBe("grey");
    expect(
      computeHrvCardTone(
        makeHrvRoomPayload({
          supply_measured: null,
          extract_measured: null,
          level_source: "target",
        }),
      ),
    ).toBe("grey");
    expect(
      computeHrvCardTone(makeHrvRoomPayload({ available: false, frost_protection_active: true })),
    ).toBe("red");
    expect(
      computeHrvBadgeTone(makeHrvRoomPayload({ available: false, frost_protection_active: true })),
    ).toBe("error");
  });

  it("computes ΔT gain/cooling, dehumidification margin, status tooltips, finite formatting, and aria labels", () => {
    const en = HRV_CARD_I18N.en;
    expect(computeTempGain(makeHrvRoomPayload())).toBe(15.1);
    expect(
      computeTempGain(
        makeHrvRoomPayload({ outdoor_air_temperature: 32.0, supply_air_temperature: 24.5 }),
      ),
    ).toBe(-7.5);
    // Tiny negative differences canonicalize to +0 (never -0); overflow returns null.
    const zeroGain = computeTempGain(
      makeHrvRoomPayload({ outdoor_air_temperature: 19.64, supply_air_temperature: 19.6 }),
    );
    expect(Object.is(zeroGain, 0)).toBe(true);
    expect(
      computeTempGain(
        makeHrvRoomPayload({ outdoor_air_temperature: -1e308, supply_air_temperature: 1e308 }),
      ),
    ).toBeNull();
    expect(
      computeTempGain(
        makeHrvRoomPayload({
          supply_measured: 0,
          supply_level: 50,
          level_source: "pending",
        }),
      ),
    ).toBe(15.1);
    expect(computeTempGain(makeHrvRoomPayload({ supply_measured: 0 }))).toBeNull();
    expect(computeTempGain(makeHrvRoomPayload({ supply_measured: null }))).toBeNull();
    expect(computeTempGain(makeHrvRoomPayload({ available: false }))).toBeNull();
    expect(computeTempGain(makeHrvRoomPayload({ outdoor_air_temperature: null }))).toBeNull();
    expect(computeTempGain(makeHrvRoomPayload({ supply_air_temperature: Number.NaN }))).toBeNull();

    expect(computeDehumidifyDelta(makeHrvRoomPayload())).toBe(-3.5);
    const zeroDehum = computeDehumidifyDelta(
      makeHrvRoomPayload({
        absolute_humidity_supply_air: 10.0,
        absolute_humidity_extract_air: 10.04,
      }),
    );
    expect(Object.is(zeroDehum, 0)).toBe(true);
    expect(
      computeDehumidifyDelta(
        makeHrvRoomPayload({
          absolute_humidity_supply_air: -0.1,
          absolute_humidity_extract_air: 10.0,
        }),
      ),
    ).toBeNull();
    expect(
      computeDehumidifyDelta(
        makeHrvRoomPayload({
          absolute_humidity_supply_air: 10.0,
          absolute_humidity_extract_air: -0.1,
        }),
      ),
    ).toBeNull();
    expect(computeDehumidifyDelta(makeHrvRoomPayload({ available: false }))).toBeNull();
    expect(
      computeDehumidifyDelta(makeHrvRoomPayload({ absolute_humidity_supply_air: Number.NaN })),
    ).toBeNull();
    expect(
      computeDehumidifyDelta(makeHrvRoomPayload({ absolute_humidity_extract_air: null })),
    ).toBeNull();

    // Finite guards & no "−0.0 °C" formatting, plus °F (×9/5 without +32) and K (1:1) scaling.
    expect(formatSignedTemp(15.1, "de")).toBe("+15,1\u00a0°C");
    expect(formatSignedTemp(-2.4, "en")).toBe("−2.4\u00a0°C");
    expect(formatSignedTemp(-0.04, "en")).toBe("0.0\u00a0°C");
    expect(formatSignedTemp(-0, "en")).toBe("0.0\u00a0°C");
    expect(formatSignedTemp(0, "en")).toBe("0.0\u00a0°C");
    expect(formatSignedTemp(10, "en", "°F")).toBe("+18.0\u00a0°F");
    expect(formatSignedTemp(-7.5, "de", "°F")).toBe("−13,5\u00a0°F");
    expect(formatSignedTemp(10, "en", "K")).toBe("+10.0\u00a0K");
    expect(formatSignedTemp(Number.NaN, "en")).toBe("—");
    expect(formatSignedTemp(null, "en")).toBe("—");
    expect(formatSignedTemp(undefined, "en")).toBe("—");

    // Offline explanation text + core sub-labels + comfort delta + dehumidify copy.
    const commonEn = COMMON_UI_I18N.en;
    expect(hrvExplanationText("ok", en, commonEn)).toBe(en.status_ok);
    expect(hrvExplanationText("fans_stopped", en, commonEn)).toBe(en.status_fans_stopped);
    expect(hrvExplanationText("temperature_spread_too_small", en, commonEn)).toBe(
      commonEn.hrv_spread_small,
    );
    expect(hrvExplanationText("missing_readings", en, commonEn)).toBe(en.status_missing);
    expect(hrvExplanationText(null, en, commonEn)).toBe(en.status_missing);
    expect(hrvExplanationText(undefined, en, commonEn)).toBe(en.status_missing);
    expect(hrvExplanationText(null, en, commonEn, false)).toBe(en.status_unavailable);
    expect(hrvCoreSubLabel("temperature_spread_too_small", en)).toBe("ΔT < 2 °C");
    expect(hrvCoreSubLabel("temperature_spread_too_small", HRV_CARD_I18N.de)).toBe(
      "ΔT < 2\u00a0°C",
    );
    expect(hrvCoreSubLabel("fans_stopped", en)).toBe("");
    expect(hrvCoreSubLabel("fans_stopped", HRV_CARD_I18N.de)).toBe("");
    expect(hrvCoreSubLabel("ok", en)).toBe("");
    expect(hrvCoreSubLabel("missing_readings", en)).toBe("");
    expect(hrvCoreSubLabel(null, en)).toBe("");
    expect(hrvCoreSubLabel("fans_stopped", en, false)).toBe("");
    expect(computeSupplyRoomDelta(makeHrvRoomPayload())).toBe(-2.2);
    expect(computeSupplyRoomDelta(makeHrvRoomPayload({ supply_measured: 0 }))).toBeNull();
    expect(
      computeSupplyRoomDelta(makeHrvRoomPayload({ extract_air_temperature: null })),
    ).toBeNull();
    expect(formatDehumidifyDeltaLabel(-2.1, en, "en")).toBe("2.1 g/m³ drier");
    expect(formatDehumidifyDeltaLabel(-0.05, en, "en")).toBe("0.1 g/m³ drier");
    expect(formatDehumidifyDeltaLabel(0.8, HRV_CARD_I18N.de, "de")).toBe("0,8\u00a0g/m³ feuchter");
    expect(formatDehumidifyDeltaLabel(0.05, en, "en")).toBe("0.1 g/m³ moister");
    expect(formatDehumidifyDeltaLabel(0, en, "en")).toBe("Same moisture");
    expect(formatDehumidifyDeltaLabel(-0.04, en, "en")).toBe("Same moisture");
    expect(formatDehumidifyDeltaLabel(0.04, en, "en")).toBe("Same moisture");
    expect(formatDehumidifyDeltaLabel(Number.NaN, en, "en")).toBe("");
    expect(formatDehumidifyDeltaLabel(Number.POSITIVE_INFINITY, en, "en")).toBe("");
    expect(formatDehumidifyDeltaLabel(null, en, "en")).toBe("");
    expect(formatDehumidifyDeltaLabel(undefined, en, "en")).toBe("");

    // buildSchematicAriaLabel interpolates all four streams + formatPercent ("87%" EN, "87 %" DE) across °C / °F / K.
    const ariaEn = buildSchematicAriaLabel(makeHrvRoomPayload(), en, "en");
    expect(ariaEn).toBe(
      "Heat exchanger schematic: outdoor 4.5\u00a0°C to supply 19.6\u00a0°C, extract 21.8\u00a0°C to exhaust 6.8\u00a0°C, heat recovery 87%.",
    );
    const ariaDe = buildSchematicAriaLabel(makeHrvRoomPayload(), HRV_CARD_I18N.de, "de");
    expect(ariaDe).toContain("4,5\u00a0°C");
    expect(ariaDe).toContain("87\u00a0%");
    const ariaFahrenheit = buildSchematicAriaLabel(makeHrvRoomPayload(), en, "en", "°F");
    expect(ariaFahrenheit).toContain("40.1\u00a0°F");
    const ariaKelvin = buildSchematicAriaLabel(
      makeHrvRoomPayload({ outdoor_air_temperature: 26.85 }),
      en,
      "en",
      "K",
    );
    expect(ariaKelvin).toContain("300.0\u00a0K");
    const ariaMissing = buildSchematicAriaLabel(
      makeHrvRoomPayload({
        outdoor_air_temperature: null,
        heat_recovery_efficiency: Number.NaN,
      }),
      en,
      "en",
    );
    expect(ariaMissing).toContain("outdoor —");
    expect(ariaMissing).toContain("heat recovery —");
  });
});

describe("MeltemHeatRecoveryCard DOM rendering & interactions", () => {
  beforeEach(() => {
    // Attach a rejection handler on happy-dom's eager `Animation.finished` promise
    // so `FlowAnimationController` cancel calls during teardown never trigger unhandled rejections.
    const origAnimate = Element.prototype.animate;
    vi.spyOn(Element.prototype, "animate").mockImplementation(function (
      this: Element,
      keyframes,
      options,
    ) {
      const anim = origAnimate.call(this, keyframes, options);
      anim.finished?.catch(() => {});
      return anim;
    });
  });

  it("handles loading skeleton, error/retry, unit not found, plain-profile unsupported, and setConfig normalization", async () => {
    const card = document.createElement("mv-test-hrv-card") as MeltemHeatRecoveryCard;
    expect(card.hass).toBeUndefined();

    // Guard nullish config, whitespace type/language, and normalize numeric unit refs to strings.
    card.setConfig(undefined);
    card.setConfig({
      type: "   ",
      unit: 2 as unknown as string,
      language: "  ",
      show_header: "yes" as unknown as boolean,
    });
    document.body.appendChild(card);

    const firstFetch = createDeferred<RoomOverviewPayload>();
    let step = 0;
    const callWS = mockCallWS(async () => {
      step += 1;
      if (step === 1) return firstFetch.promise;
      if (step === 2) return makeHrvRoomPayload({ found: false });
      return makeHrvRoomPayload({ supports_hrv: false });
    });
    card.hass = makeMockHass({ callWS });

    // Loading skeleton renders while the initial WS request is in flight.
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".mv-skeleton .mv-skel-box")).toHaveLength(3);
    });
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(callWS.mock.calls[0][0]).toEqual({
      type: "meltem_ventilation/room_overview",
      language: "en",
      unit: "2",
    });

    firstFetch.reject(new Error("timeout"));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("timeout");
    });

    const retryBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn");
    expect(retryBtn).not.toBeNull();
    retryBtn!.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")?.textContent).toContain("not found");
    });
    expect(card.shadowRoot?.querySelector(".mv-empty-state ha-icon")?.getAttribute("icon")).toBe(
      "mdi:swap-horizontal-circle-outline",
    );

    card.setConfig({ entity: "sensor.plain_exhaust" });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")?.textContent).toContain("-F, -FC");
    });
    expect(card.shadowRoot?.querySelector(".mv-empty-state ha-icon")?.getAttribute("icon")).toBe(
      "mdi:information-outline",
    );
    expect(callWS).toHaveBeenCalledTimes(3);
    expect(callWS.mock.calls[2][0]).toEqual({
      type: "meltem_ventilation/room_overview",
      language: "en",
      entity_id: "sensor.plain_exhaust",
    });
  });

  it("renders 4-airstream SVG schematic, full-tile dehumidification button, summer cooling, thermal drill-downs, and rounded .is-good", async () => {
    const { hass, push } = makeSubHass(
      makeHrvRoomPayload({
        // 69.6 rounds to 70% and must earn .is-good consistently.
        heat_recovery_efficiency: 69.6,
      }),
    );
    const card = mountCard<MeltemHeatRecoveryCard>(
      "mv-test-hrv-card",
      { unit: "slave_2", show_header: true },
      hass,
    );
    expect(card.hass).toBe(hass);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-hrv-schematic")).not.toBeNull();
    });
    await card.updateComplete;

    expect(card.shadowRoot?.querySelector(".mv-hrv-schematic")?.getAttribute("role")).toBe("group");
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg")?.getAttribute("role")).toBe("img");
    const supplyFlowPath = card.shadowRoot?.querySelector(".mv-hrv-stream-flow.is-supply");
    const extractFlowPath = card.shadowRoot?.querySelector(".mv-hrv-stream-flow.is-extract");
    expect(supplyFlowPath).not.toBeNull();
    expect(extractFlowPath).not.toBeNull();
    // WAAPI FlowAnimationController drives dash flow via playback rate (no CSS --mv-flow-dur).
    expect(supplyFlowPath?.getAttribute("style")).toBeNull();
    expect(Number(supplyFlowPath?.getAttribute("data-mv-rate"))).toBeGreaterThan(0);
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("70%");
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-badge.is-good")).not.toBeNull();
    // Circular Material 3 header icon badge conveys status tone; outer <ha-card> carries no tone-* stripe.
    expect(card.shadowRoot?.querySelector("ha-card")?.className).toBe("");
    expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-ok")).not.toBeNull();
    // When show_unit_badge is true (default), room name is promoted to primary <h2> title without redundant pill.
    expect(card.shadowRoot?.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Living Room",
    );
    expect(card.shadowRoot?.querySelector(".mv-hrv-nav-btn")).toBeNull();
    // Central core tooltip is hidden when efficiency is healthy (status === "ok").
    expect(card.shadowRoot?.querySelector(".mv-card-header mv-tooltip")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-zone-status mv-tooltip")).toBeNull();
    // All 4 stream nodes and KPI tiles omit redundant ">" drill chevrons.
    expect(card.shadowRoot?.querySelectorAll(".mv-drill-icon")).toHaveLength(0);
    // Balanced flow rate moves into the header badge instead of repeating 4x inside every node.
    expect(card.shadowRoot?.querySelector(".mv-card-header")?.textContent).toContain(
      "40\u00a0m³/h",
    );
    expect(card.shadowRoot?.querySelector(".mv-hrv-node-outdoor")?.textContent).not.toContain(
      "m³/h",
    );
    // Exhaust icon uses Meltem home-export glyph instead of generic arrows.
    expect(
      card.shadowRoot?.querySelector(
        ".mv-hrv-node-exhaust ha-icon[icon='mdi:home-export-outline']",
      ),
    ).not.toBeNull();
    // Comfort delta & human-readable dehumidification copy.
    expect(card.shadowRoot?.querySelector(".mv-hrv-kpis")?.textContent).toContain(
      "vs. room −2.2\u00a0°C",
    );
    expect(card.shadowRoot?.querySelector(".mv-hrv-kpis")?.textContent).toContain("3.5 g/m³ drier");
    // Temp-gain button preserves visible text in accessible name (no overriding aria-label) + appends sr-only context.
    const tempGainBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(
      ".mv-hrv-kpis > button.mv-kpi-tile",
    );
    expect(tempGainBtn?.getAttribute("aria-label")).toBeNull();
    expect(tempGainBtn?.querySelector(".mv-sr-only")?.textContent).toContain(
      "Open details: Supply",
    );
    // No duplicate native title attribute on core badge.
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-badge")?.hasAttribute("title")).toBe(false);
    // Persistent alert live region exists even when healthy (collapsed with is-empty).
    const alertStack = card.shadowRoot?.querySelector(".mv-alert-stack");
    expect(alertStack?.getAttribute("role")).toBe("status");
    expect(alertStack?.classList.contains("is-empty")).toBe(true);

    // Only 2 default KPI tiles when opt-in thermal sensors are null.
    expect(card.shadowRoot?.querySelectorAll(".mv-hrv-kpis .mv-kpi-tile").length).toBe(2);

    // Dehumidification tile is a full-tile <button> with non-overlapping flex sibling <mv-tooltip>.
    const dehumWrap = card.shadowRoot?.querySelector(".mv-hrv-kpi-tile-wrap.is-dehum-yes");
    expect(dehumWrap).not.toBeNull();
    // Calm tonal surface avoids full green tile fill while keeping the subtle recovery accent on the icon.
    expect(HRV_CARD_STYLES.cssText).not.toContain("--mv-tint-ok");
    expect(HRV_CARD_STYLES.cssText).toMatch(
      /\.mv-hrv-kpi-tile-wrap\.is-dehum-yes\s*\{[^}]*background:\s*var\(--mv-surface-tonal\)/,
    );
    expect(HRV_CARD_STYLES.cssText).toMatch(
      /\.mv-hrv-kpi-tile-wrap\.is-dehum-yes\s+\.mv-hrv-kpi-head-main\s+ha-icon\s*\{[^}]*color:\s*var\(--mv-recovery-accent\)/,
    );
    const dehumBtn = dehumWrap?.querySelector<HTMLButtonElement>(":scope > button.mv-kpi-tile");
    expect(dehumBtn).not.toBeNull();
    expect(dehumBtn?.textContent).toContain("Dehumidification");
    expect(dehumBtn?.textContent).toContain("Possible");
    expect(dehumWrap?.querySelector(":scope > mv-tooltip.mv-hrv-kpi-tip")).not.toBeNull();

    // Click all 4 stream nodes, Core HRV badge, ΔT tile, and full Dehumidification tile -> hass-more-info
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    for (const selector of [
      ".mv-hrv-node-outdoor",
      ".mv-hrv-node-extract",
      ".mv-hrv-node-exhaust",
      ".mv-hrv-node-supply",
      ".mv-hrv-core-btn",
      ".mv-hrv-kpis > button.mv-kpi-tile",
    ]) {
      const btn = card.shadowRoot?.querySelector<HTMLButtonElement>(selector);
      expect(btn, `expected clickable ${selector}`).not.toBeNull();
      btn!.click();
    }
    dehumBtn!.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.living_outdoor",
      "sensor.living_extract_temp",
      "sensor.living_exhaust_temp",
      "sensor.living_supply_temp",
      "sensor.living_hrv",
      "sensor.living_supply_temp",
      "binary_sensor.living_dehum",
    ]);

    // 59.4 rounds to 59% and switches core badge to .is-low (below 60% threshold).
    push(makeHrvRoomPayload({ heat_recovery_efficiency: 59.4 }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("59%");
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-badge.is-good")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-badge.is-low")).not.toBeNull();

    // Summer cooling (negative ΔT), supply_only, frost protection, and thermal drill-down matching displayed value.
    // Payload stays language="en" so setting hass.language="de" genuinely proves live hass.language overrides payload.language.
    push(
      makeHrvRoomPayload({
        language: "en",
        outdoor_air_temperature: 32.0,
        supply_air_temperature: 24.5,
        supply_measured: 50,
        extract_measured: 0,
        frost_protection_active: true,
        heat_recovery_efficiency: null,
        heat_recovery_status: "fans_stopped",
        dehumidification_possible: false,
        heat_recovery_power_w: 215.4,
        heat_recovery_energy_kwh: 14.2,
        heat_loss_power_w: null,
        heat_loss_energy_kwh: 2.8,
        entities: {
          heat_recovery_power: "sensor.living_hrv_w",
          heat_recovery_energy: "sensor.living_hrv_kwh",
          // Both power & energy exist, but power is null -> clicking must open energy!
          heat_loss_power: "sensor.living_loss_w",
          heat_loss_energy: "sensor.living_loss_kwh",
        },
      }),
    );
    card.hass = { ...hass, language: "de" };
    await card.updateComplete;
    // With show_unit_badge=true, header title shows unit name and icon badge reflects frost protection ("info").
    expect(card.shadowRoot?.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Living Room",
    );
    expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-info")).not.toBeNull();
    // Status explanation tooltip sits cleanly in the zone row when efficiency is null (no redundant Inactive pill).
    expect(card.shadowRoot?.querySelector(".mv-hrv-zone-status mv-tooltip")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-sub")).toBeNull();

    expect(card.shadowRoot?.querySelector(".mv-hrv-stream-flow.is-supply")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-stream-flow.is-extract")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-node-outdoor.is-idle")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-node-supply.is-idle")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-node-extract.is-idle")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-node-exhaust.is-idle")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-card-header")?.textContent).toContain(
      "50↑\u00a0m³/h",
    );
    expect(card.shadowRoot?.querySelector(".mv-alert-stack")?.classList.contains("is-empty")).toBe(
      false,
    );
    expect(card.shadowRoot?.querySelector(".mv-alert-row.sev-warning")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("—");
    // Summer cooling label & thermometer-minus icon
    expect(card.shadowRoot?.textContent).toContain("Kühlung (ΔT)");
    expect(card.shadowRoot?.textContent).toContain("−7,5\u00a0°C");
    expect(
      card.shadowRoot?.querySelector(".mv-hrv-kpis ha-icon[icon='mdi:thermometer-minus']"),
    ).not.toBeNull();

    // Opt-in thermal tiles rendered (power+energy for recovery, energy-only for loss)
    expect(card.shadowRoot?.querySelectorAll(".mv-hrv-kpis .mv-kpi-tile").length).toBe(4);
    expect(card.shadowRoot?.textContent).toContain("215\u00a0W");
    expect(card.shadowRoot?.textContent).toContain("14,2\u00a0kWh");
    expect(card.shadowRoot?.textContent).toContain("2,8\u00a0kWh");
    expect(card.shadowRoot?.textContent).toContain("Nicht möglich");

    // Clicking loss KPI opens sensor.living_loss_kwh (NOT unknown sensor.living_loss_w).
    moreInfo.clear();
    const kpiButtons = Array.from(
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-hrv-kpis button.mv-kpi-tile") ?? [],
    );
    for (const btn of kpiButtons) {
      btn.click();
    }
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.living_hrv_w",
      "sensor.living_loss_kwh",
    ]);

    // Power-only recovery + power+energy loss + unknown dehumidification + unbalanced mode
    push(
      makeHrvRoomPayload({
        supply_measured: 60,
        extract_measured: 30,
        dehumidification_possible: null,
        heat_recovery_efficiency: null,
        heat_recovery_status: "temperature_spread_too_small",
        heat_recovery_power_w: 120,
        heat_recovery_energy_kwh: null,
        heat_loss_power_w: 45,
        heat_loss_energy_kwh: 1.5,
        entities: {
          heat_recovery_power: "sensor.living_hrv_w",
          heat_loss_power: "sensor.living_loss_w",
          heat_loss_energy: "sensor.living_loss_kwh",
        },
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.textContent).toContain("120\u00a0W");
    expect(card.shadowRoot?.textContent).toContain("45\u00a0W");
    expect(card.shadowRoot?.textContent).toContain("1,5\u00a0kWh");
    // Unbacked Dehumidification tile degrades cleanly to non-interactive <div>
    expect(
      card.shadowRoot?.querySelector(".mv-hrv-kpi-tile-wrap > div.mv-kpi-tile"),
    ).not.toBeNull();

    // show_unit_badge=false switches title to localized "Heat recovery" ("Wärmerückgewinnung") for room subviews.
    card.setConfig({ unit: "slave_2", show_header: true, show_unit_badge: false });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
    expect(card.shadowRoot?.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Wärmerückgewinnung",
    );

    // Offline with header shows error badge tone; show_header=false + offline renders explicit Tier-1 error alert + core tooltip.
    push(makeHrvRoomPayload({ available: false }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-error")).not.toBeNull();

    card.setConfig({ unit: "slave_2", show_header: false });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-alert-row.sev-error")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-zone-status mv-tooltip")).not.toBeNull();

    // Explicit config.language overrides hass.language.
    card.setConfig({ unit: "slave_2", show_header: false, language: "en" });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-alert-row-title")?.textContent).toContain(
      "Unavailable",
    );
  });

  it("refreshes in callWS fallback via _watchKey() and shows post-load refresh error banner", async () => {
    let callCount = 0;
    const callWS = mockCallWS(async () => {
      callCount += 1;
      if (callCount === 1) return makeHrvRoomPayload({ heat_recovery_efficiency: 82 });
      if (callCount === 2) throw new Error("temporary ws failure");
      return makeHrvRoomPayload({ heat_recovery_efficiency: 91 });
    });

    const card = mountCard<MeltemHeatRecoveryCard>(
      "mv-test-hrv-card",
      { unit: "slave_2", show_header: true },
      makeMockHass({
        states: {
          "sensor.living_hrv": { state: "82", last_updated: "2026-12-22T20:00:00Z" },
        },
        callWS,
      }),
    );

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("82%");
    });

    // Trigger _watchKey change -> fallback refresh fails -> inline post-load error banner appears while keeping telemetry.
    card.hass = makeMockHass({
      states: {
        "sensor.living_hrv": { state: "88", last_updated: "2026-12-22T20:01:00Z" },
      },
      callWS,
    });

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "temporary ws failure",
      );
    });
    expect(card.shadowRoot?.querySelector(".mv-hrv-schematic")).not.toBeNull();

    // Clicking Retry recovers and updates value.
    const retryBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn");
    expect(retryBtn).not.toBeNull();
    retryBtn!.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
      expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("91%");
    });
    expect(callWS).toHaveBeenCalledTimes(3);
  });

  it("pauses animations off-screen via IntersectionObserver and syncs staggered laminar strands cleanly", async () => {
    const io = stubIntersectionObserver();
    const { hass, push } = makeSubHass(makeHrvRoomPayload());
    const card = mountCard<MeltemHeatRecoveryCard>("mv-test-hrv-card", { unit: "slave_2" }, hass);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-hrv-svg")).not.toBeNull();
    });
    expect(io.observed).toEqual([card]);
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg")?.getAttribute("viewBox")).toBe(
      "0 0 260 156",
    );
    // 4 exterior bundles x 3 strands = 12 animated WAAPI paths.
    expect(card.shadowRoot?.querySelectorAll(".mv-hrv-stream-flow").length).toBe(12);

    // IntersectionObserver pauses WAAPI flow animations when scrolled off-screen and resumes when visible.
    const flowPath = card.shadowRoot?.querySelector<SVGPathElement>(
      ".mv-hrv-stream-flow.is-supply",
    );
    expect(flowPath?.getAnimations()[0]?.playState).toBe("running");
    io.notify([{ isIntersecting: false }]);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-paused")).not.toBeNull();
    expect(flowPath?.getAnimations()[0]?.playState).toBe("paused");
    io.notify([{ isIntersecting: true }]);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-paused")).toBeNull();
    expect(flowPath?.getAnimations()[0]?.playState).toBe("running");

    // Stopped state renders zero animated stream paths.
    push(makeHrvRoomPayload({ supply_measured: 0, extract_measured: 0 }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-hrv-stream-flow").length).toBe(0);

    // syncHrvFlowAnimations tolerates unknown stream, missing/out-of-range strand, and null roots.
    const sync = vi.fn();
    const prune = vi.fn();
    const fakeSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const badLine = document.createElementNS("http://www.w3.org/2000/svg", "path");
    badLine.setAttribute("class", "mv-hrv-stream-flow");
    badLine.setAttribute("data-mv-flow-stream", "unknown");
    fakeSvg.appendChild(badLine);
    const badStrandLine = document.createElementNS("http://www.w3.org/2000/svg", "path");
    badStrandLine.setAttribute("class", "mv-hrv-stream-flow");
    badStrandLine.setAttribute("data-mv-flow-stream", "supply");
    badStrandLine.setAttribute("data-mv-flow-strand", "99");
    Object.defineProperty(badStrandLine, "getAnimations", { value: undefined });
    fakeSvg.appendChild(badStrandLine);
    syncHrvFlowAnimations(fakeSvg, { sync, prune }, { supplyRate: 1.2, extractRate: 1.4 });
    expect(sync).toHaveBeenCalledTimes(2);
    expect(sync.mock.calls[0]?.[1]).toBe(0);
    expect(sync.mock.calls[1]?.[1]).toBe(1.2);
    sync.mockClear();
    prune.mockClear();
    syncHrvFlowAnimations(null, { sync, prune }, { supplyRate: 1, extractRate: 1 });
    expect(sync).not.toHaveBeenCalled();
    expect(prune).toHaveBeenCalledWith(new Set());

    // Dark HA theme propagates .is-dark onto <ha-card> and the HRV exchanger SVG.
    card.hass = { ...hass, themes: { darkMode: true } };
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("ha-card.is-dark")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-dark")).not.toBeNull();

    card.remove();
    expect(io.disconnect).toHaveBeenCalledOnce();
  });

  it("supports opt-in room navigation pill, chart-sync event dispatch, and inline ΔT<2°C sub-label", async () => {
    const { hass, push } = makeSubHass(
      makeHrvRoomPayload({
        supply_measured: 50,
        extract_measured: 30,
        heat_recovery_efficiency: null,
        heat_recovery_status: "temperature_spread_too_small",
      }),
    );
    const card = mountCard<MeltemHeatRecoveryCard>(
      "mv-test-hrv-card",
      {
        unit: "slave_2",
        show_header: true,
        show_unit_badge: true,
        room_navigation_enabled: true,
        chart_sync_enabled: true,
      },
      hass,
    );

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-hrv-core-sub")).not.toBeNull();
    });
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-sub")?.textContent).toBe("ΔT < 2 °C");
    // Unbalanced mode surfaces split flows cleanly in the header status pill while keeping stage labels compact.
    expect(card.shadowRoot?.querySelector(".mv-card-header")?.textContent).toContain(
      "50↑/30↓\u00a0m³/h",
    );
    expect(card.shadowRoot?.querySelector(".mv-hrv-node-outdoor")?.textContent).not.toContain(
      "m³/h",
    );

    // Room nav icon button next to promoted room title navigates via location-changed when room_navigation_enabled=true.
    expect(card.shadowRoot?.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Living Room",
    );
    expect(card.shadowRoot?.querySelector(".mv-hrv-zone-status mv-tooltip")).not.toBeNull();
    const nav = captureEvents(window, "location-changed");
    const navBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-hrv-nav-btn");
    expect(navBtn).not.toBeNull();
    expect(navBtn?.getAttribute("aria-label")).toBe("Open room view: Living Room");
    navBtn!.click();
    expect(nav.events).toHaveLength(1);
    expect(window.location.pathname).toBe("/room-slave-2");

    // Chart-sync icon button dispatches CLIMATE_CHART_SELECT_UNIT_EVENT with unitKey.
    const chartSync = captureEvents<{ unitKey: string; scroll: boolean }>(
      window,
      CLIMATE_CHART_SELECT_UNIT_EVENT,
    );
    const chartBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-hrv-chart-btn");
    expect(chartBtn).not.toBeNull();
    chartBtn!.click();
    expect(chartSync.events).toEqual([{ unitKey: "slave_2", scroll: true }]);

    // Missing/null unit_key hides the chart-sync button even when chart_sync_enabled=true.
    push(makeHrvRoomPayload({ unit_key: null }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-hrv-chart-btn")).toBeNull();
  });

  it("exposes card metadata, unique per-instance SVG gradient IDs, and LTR SVG coordinate directionality", async () => {
    const stub = MeltemHeatRecoveryCard.getStubConfig();
    expect(stub).toMatchObject({
      type: "custom:meltem-heat-recovery-card",
      show_header: true,
      show_unit_badge: true,
    });
    const form = MeltemHeatRecoveryCard.getConfigForm() as { schema?: Array<{ name: string }> };
    expect(form.schema?.map((f) => f.name)).toEqual([
      "unit",
      "entity",
      "show_header",
      "show_unit_badge",
      "room_navigation_enabled",
      "chart_sync_enabled",
    ]);

    const cardA = mountCard<MeltemHeatRecoveryCard>(
      "mv-test-hrv-card",
      { unit: "slave_2", type: "  custom:meltem-heat-recovery-card  " },
      makeSubHass(makeHrvRoomPayload()).hass,
    );
    const cardB = mountCard<MeltemHeatRecoveryCard>(
      "mv-test-hrv-card",
      { unit: "slave_3" },
      makeSubHass(makeHrvRoomPayload({ unit_key: "slave_3", name: "Bedroom" })).hass,
    );

    expect(cardA.getCardSize()).toBe(4);
    expect(cardA.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    await vi.waitFor(() => {
      expect(cardA.shadowRoot?.querySelector(".mv-hrv-svg")).not.toBeNull();
      expect(cardB.shadowRoot?.querySelector(".mv-hrv-svg")).not.toBeNull();
    });

    const svgA = cardA.shadowRoot!.querySelector<SVGElement>(".mv-hrv-svg")!;
    const svgB = cardB.shadowRoot!.querySelector<SVGElement>(".mv-hrv-svg")!;
    expect(svgA.getAttribute("direction")).toBe("ltr");
    expect(svgA.querySelector("g[aria-hidden='true']")).not.toBeNull();

    const idsA = Array.from(svgA.querySelectorAll("linearGradient")).map((el) => el.id);
    const idsB = Array.from(svgB.querySelectorAll("linearGradient")).map((el) => el.id);
    expect(idsA).toHaveLength(5);
    expect(idsB).toHaveLength(5);
    expect(idsA[0]).toMatch(/^mv-hrv-fill-\d+$/);
    expect(idsA[4]).toMatch(/^mv-hrv-fade-g-\d+$/);
    expect(idsA[0]).not.toBe(idsB[0]);
    expect(idsA[4]).not.toBe(idsB[4]);
    expect(svgA.querySelectorAll(".mv-hrv-track")).toHaveLength(12);
  });

  it("converts temperatures using entity unit_of_measurement fallback across all airstreams and hass unit_system", async () => {
    const { hass } = makeSubHass(makeHrvRoomPayload(), {
      states: {
        // extract_air_temperature absent from states -> must still detect °F on supply_air_temperature
        "sensor.living_supply_temp": {
          state: "67.3",
          attributes: { unit_of_measurement: "°F" },
        },
      },
    });
    const card = mountCard<MeltemHeatRecoveryCard>("mv-test-hrv-card", { unit: "slave_2" }, hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-hrv-node-outdoor")).not.toBeNull();
    });
    expect(card.shadowRoot?.querySelector(".mv-hrv-node-outdoor")?.textContent).toContain(
      "40.1\u00a0°F",
    );
    expect(card.shadowRoot?.querySelector(".mv-hrv-kpis")?.textContent).toContain("+27.2\u00a0°F");
    expect(card.shadowRoot?.querySelector(".mv-hrv-kpis")?.textContent).toContain("−4.0\u00a0°F");
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg")?.getAttribute("aria-label")).toContain(
      "40.1\u00a0°F",
    );

    // Falls back to hass.config.unit_system.temperature (Kelvin) when no entity specifies a unit.
    const { hass: kelvinHass } = makeSubHass(
      makeHrvRoomPayload({
        entities: { exhaust_temperature: "sensor.living_exhaust_temp" },
      }),
      { config: { unit_system: { temperature: "K" } } },
    );
    const kelvinCard = mountCard<MeltemHeatRecoveryCard>(
      "mv-test-hrv-card",
      { unit: "slave_2" },
      kelvinHass,
    );
    await vi.waitFor(() => {
      expect(kelvinCard.shadowRoot?.querySelector(".mv-hrv-node-outdoor")).not.toBeNull();
    });
    expect(kelvinCard.shadowRoot?.querySelector(".mv-hrv-node-outdoor")?.textContent).toContain(
      "277.6\u00a0K",
    );
    expect(kelvinCard.shadowRoot?.querySelector(".mv-hrv-kpis")?.textContent).toContain(
      "+15.1\u00a0K",
    );
  });

  it("avoids redundant WS refetches on display-only setConfig edits and watches data_health in fallback mode", async () => {
    const efficiencies = [80, 84, 89];
    let callCount = 0;
    const callWS = mockCallWS(async () => {
      const efficiency = efficiencies[callCount] ?? 89;
      callCount += 1;
      return makeHrvRoomPayload({
        heat_recovery_efficiency: efficiency,
        entities: {
          ...makeHrvRoomPayload().entities,
          data_health: "sensor.living_data_health",
        },
      });
    });

    const card = mountCard<MeltemHeatRecoveryCard>(
      "mv-test-hrv-card",
      { unit: "slave_2", show_header: true, show_unit_badge: true },
      makeMockHass({
        states: {
          "sensor.living_data_health": { state: "ok", last_updated: "2026-12-22T20:00:00Z" },
        },
        callWS,
      }),
    );

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("80%");
    });
    expect(callWS).toHaveBeenCalledTimes(1);

    // Display-only edits re-render without spamming fallback callWS.
    card.setConfig({ unit: "slave_2", show_header: true, show_unit_badge: false });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Heat recovery",
    );
    expect(callWS).toHaveBeenCalledTimes(1);

    // Array config is normalized safely as empty config (target changes from slave_2 to default).
    card.setConfig([] as unknown as HrvCardConfig);
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledTimes(2);
      expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("84%");
    });
    expect(callWS.mock.calls[1][0]).toEqual({
      type: "meltem_ventilation/room_overview",
      language: "en",
    });

    // data_health update refreshes fallback data via _watchKey().
    card.hass = makeMockHass({
      states: {
        "sensor.living_data_health": { state: "stale", last_updated: "2026-12-22T20:01:00Z" },
      },
      callWS,
    });
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledTimes(3);
      expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("89%");
    });
  });

  it("renders polymorphic unbacked elements, guards offline/non-finite/unsafe values, and rounds fractional node flows", async () => {
    const { hass, push } = makeSubHass(
      makeHrvRoomPayload({
        name: "   ",
        navigation_path: "javascript:alert(1)",
        supply_measured: 40.4,
        extract_measured: 30.6,
        humidity_extract_air: Number.NaN,
        absolute_humidity_supply_air: null,
        absolute_humidity_extract_air: null,
        heat_recovery_power_w: 150,
        heat_recovery_energy_kwh: null,
        heat_loss_power_w: Number.NaN,
        heat_loss_energy_kwh: 3.4,
        entities: {
          outdoor_air_temperature: "sensor.living_outdoor",
          supply_air_temperature: "   ",
          extract_air_temperature: "",
          exhaust_temperature: "",
          heat_recovery_efficiency: "   ",
          dehumidification_possible: "binary_sensor.living_dehum",
          heat_recovery_energy: "sensor.living_hrv_kwh",
          heat_loss_power: "sensor.living_loss_w",
        },
      }),
    );

    const card = mountCard<MeltemHeatRecoveryCard>(
      "mv-test-hrv-card",
      {
        unit: "slave_2",
        show_header: true,
        show_unit_badge: true,
        room_navigation_enabled: true,
        chart_sync_enabled: true,
      },
      hass,
    );

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-hrv-core-btn")).not.toBeNull();
    });

    // Blank unit name falls back to "Heat recovery" title without nav button, and chart-sync falls back to unit_key.
    expect(card.shadowRoot?.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Heat recovery",
    );
    expect(card.shadowRoot?.querySelector(".mv-hrv-nav-btn")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-chart-btn")?.getAttribute("aria-label")).toBe(
      "Show slave_2 in climate history",
    );

    // Unbacked core HRV badge renders as <div> (never <button disabled>).
    expect(card.shadowRoot?.querySelector("div.mv-hrv-core-btn")).not.toBeNull();
    expect(card.shadowRoot?.querySelector("button.mv-hrv-core-btn")).toBeNull();

    // Unbacked/whitespace stream nodes degrade to <div>; fractional unbalanced flows round cleanly in header pill.
    expect(card.shadowRoot?.querySelector("div.mv-hrv-node-supply")).not.toBeNull();
    expect(card.shadowRoot?.querySelectorAll(".mv-drill-icon")).toHaveLength(0);
    expect(card.shadowRoot?.querySelector(".mv-card-header")?.textContent).toContain(
      "40↑/31↓\u00a0m³/h",
    );
    expect(card.shadowRoot?.querySelector(".mv-hrv-node-extract")?.textContent).not.toContain("%");

    // ΔT falls back to outdoor_air_temperature when supply_air_temperature is blank and keeps visible text in name;
    // thermal tiles fall back to secondary entity.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const tempTile = card.shadowRoot?.querySelector<HTMLButtonElement>(
      ".mv-hrv-kpis > button.mv-kpi-tile",
    );
    expect(tempTile?.getAttribute("aria-label")).toBeNull();
    expect(tempTile?.querySelector(".mv-sr-only")?.textContent).toContain("Outdoor");
    tempTile?.click();

    const dehumTile = card.shadowRoot?.querySelector<HTMLButtonElement>(
      ".mv-hrv-kpi-tile-wrap > button.mv-kpi-tile",
    );
    expect(dehumTile?.querySelector(".mv-drill-icon")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-kpi-tip")).toBeNull();
    dehumTile?.click();

    const allKpiBtns = Array.from(
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-hrv-kpis > button.mv-kpi-tile") ??
        [],
    );
    expect(allKpiBtns).toHaveLength(3);
    allKpiBtns[1].click();
    allKpiBtns[2].click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.living_outdoor",
      "binary_sensor.living_dehum",
      "sensor.living_hrv_kwh",
      "sensor.living_loss_w",
    ]);

    // Unsafe navigation_path with non-empty name promotes title cleanly without a clickable room nav button.
    push(
      makeHrvRoomPayload({
        name: "Living Room",
        navigation_path: "javascript:alert(1)",
        heat_recovery_power_w: 180,
        heat_recovery_energy_kwh: null,
        heat_loss_power_w: Number.POSITIVE_INFINITY,
        heat_loss_energy_kwh: Number.NaN,
        entities: {},
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("h2.mv-card-title")?.textContent?.trim()).toBe(
      "Living Room",
    );
    expect(card.shadowRoot?.querySelector(".mv-hrv-nav-btn")).toBeNull();
    // Thermal tile with no entity degrades to <div>; non-finite loss tile is omitted.
    expect(card.shadowRoot?.querySelectorAll(".mv-hrv-kpis .mv-kpi-tile").length).toBe(3);
    expect(card.shadowRoot?.querySelectorAll(".mv-hrv-kpis button.mv-kpi-tile").length).toBe(0);

    // Offline unit with header suppresses stale .is-good, .is-dehum-yes, frost alert, dehum tooltip,
    // duplicate offline alert row (header badge already indicates Unavailable), and flow animations.
    push(
      makeHrvRoomPayload({
        available: false,
        heat_recovery_efficiency: 91,
        dehumidification_possible: true,
        frost_protection_active: true,
        absolute_humidity_supply_air: 5.5,
        absolute_humidity_extract_air: 10.2,
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("—");
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-badge.is-good")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-kpi-tile.is-dehum-yes")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-kpi-tip")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-alert-row.sev-warning")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-alert-row.sev-error")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-card-header")?.textContent).toContain("Unavailable");
    expect(card.shadowRoot?.querySelectorAll(".mv-hrv-stream-flow")).toHaveLength(0);
    expect(card.shadowRoot?.querySelectorAll(".mv-hrv-node.is-idle")).toHaveLength(4);

    // Root-relative navigation_path works even when room_navigation_enabled is false.
    card.setConfig({ unit: "slave_2", show_header: true, room_navigation_enabled: false });
    push(makeHrvRoomPayload({ navigation_path: "/meltem-ventilation/room-slave-2" }));
    await card.updateComplete;
    const nav = captureEvents(window, "location-changed");
    const rootNavBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-hrv-nav-btn");
    expect(rootNavBtn).not.toBeNull();
    rootNavBtn!.click();
    expect(nav.events).toHaveLength(1);
    expect(window.location.pathname).toBe("/meltem-ventilation/room-slave-2");
  });

  it("ignores stale IntersectionObserver callbacks after disconnect, resets paused state, and handles batched/empty entries", async () => {
    const io = stubIntersectionObserver();

    const card = mountCard<MeltemHeatRecoveryCard>(
      "mv-test-hrv-card",
      { unit: "slave_2" },
      makeSubHass(makeHrvRoomPayload()).hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-hrv-svg")).not.toBeNull();
    });

    // Empty entries array does not throw or flip paused state.
    io.notify([]);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-paused")).toBeNull();

    // Multi-entry batches follow the latest entry; disconnect resets off-screen state.
    io.notify([{ isIntersecting: true }, { isIntersecting: false }]);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-paused")).not.toBeNull();

    // Disconnect and reconnect resets paused state and creates a fresh observer; stale callback is ignored.
    card.remove();
    document.body.appendChild(card);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-paused")).toBeNull();
    expect(io.callbacks).toHaveLength(2);

    io.notify([{ isIntersecting: false }], 0);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-paused")).toBeNull();

    // New observer actively pauses and resumes animations.
    io.notify([{ isIntersecting: false }], 1);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-paused")).not.toBeNull();
    io.notify([{ isIntersecting: false }, { isIntersecting: true }], 1);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-paused")).toBeNull();

    // Hidden document tab pauses HRV animations and resumes cleanly when visible again.
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-paused")).not.toBeNull();

    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-paused")).toBeNull();
    card.remove();

    // prefers-reduced-motion: reduce cancels WAAPI flow dash animations and reports data-mv-rate="0".
    let reducedMatches = true;
    const listeners = new Set<(ev: MediaQueryListEvent) => void>();
    vi.stubGlobal("matchMedia", (query: string) => ({
      media: query,
      get matches() {
        return query.includes("prefers-reduced-motion") ? reducedMatches : false;
      },
      addEventListener: (_type: string, cb: (ev: MediaQueryListEvent) => void) => listeners.add(cb),
      removeEventListener: (_type: string, cb: (ev: MediaQueryListEvent) => void) =>
        listeners.delete(cb),
    }));
    const reducedCard = mountCard<MeltemHeatRecoveryCard>(
      "mv-test-hrv-card",
      { unit: "slave_2" },
      makeSubHass(makeHrvRoomPayload()).hass,
    );
    await vi.waitFor(() => {
      expect(reducedCard.shadowRoot?.querySelector(".mv-hrv-stream-flow.is-supply")).not.toBeNull();
    });
    const reducedPath = reducedCard.shadowRoot?.querySelector<SVGPathElement>(
      ".mv-hrv-stream-flow.is-supply",
    );
    expect(reducedPath?.getAttribute("data-mv-rate")).toBe("0");
    expect(reducedPath?.getAnimations()).toHaveLength(0);
    // Turning off reduced motion starts the WAAPI dash flow animation live.
    reducedMatches = false;
    for (const cb of listeners) {
      cb({ matches: false } as MediaQueryListEvent);
    }
    expect(Number(reducedPath?.getAttribute("data-mv-rate"))).toBeGreaterThan(0);
    expect(reducedPath?.getAnimations()[0]?.playState).toBe("running");
  });

  it("differentiates gateway-disconnected vs single-unit offline in header chip, badge tone, tooltip, and headerless fallback", async () => {
    const gwOfflineData = makeHrvRoomPayload({
      available: false,
      gateway_connected: false,
      heat_recovery_efficiency: null,
      heat_recovery_status: null,
      supply_measured: null,
      extract_measured: null,
    });
    expect(computeHrvCardTone(gwOfflineData)).toBe("grey");
    expect(computeHrvBadgeTone(gwOfflineData)).toBe("off");
    expect(
      hrvFlowModeBadge("unavailable", HRV_CARD_I18N.en, COMMON_UI_I18N.en, null, "m³/h", true),
    ).toEqual({
      label: COMMON_UI_I18N.en.gateway_offline,
      tone: "neutral",
      icon: "mdi:lan-disconnect",
    });
    expect(hrvExplanationText(null, HRV_CARD_I18N.en, COMMON_UI_I18N.en, false, true)).toBe(
      HRV_CARD_I18N.en.status_gateway_offline,
    );

    const { hass, push } = makeSubHass(gwOfflineData);
    const card = mountCard<MeltemHeatRecoveryCard>(
      "mv-test-hrv-card",
      { unit: "slave_2", show_header: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    });
    const gwHeaderChip = card.shadowRoot?.querySelector(".mv-hrv-header-actions .mv-chip");
    expect(gwHeaderChip?.textContent?.trim()).toBe("Gateway offline");
    expect(gwHeaderChip?.classList.contains("is-error")).toBe(false);
    expect(card.shadowRoot?.querySelector(".mv-alert-row")).toBeNull();

    // Headerless fallback shows gateway-offline alert.
    card.setConfig({ unit: "slave_2", show_header: false });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-alert-row")?.textContent).toContain(
      "Gateway offline",
    );
    expect(card.shadowRoot?.querySelector(".mv-alert-row")?.textContent).toContain(
      "Meltem gateway is currently disconnected",
    );

    // Single-unit offline with connected gateway keeps error badge and Unavailable copy.
    card.setConfig({ unit: "slave_2", show_header: true });
    push(
      makeHrvRoomPayload({
        available: false,
        gateway_connected: true,
        heat_recovery_efficiency: null,
        heat_recovery_status: null,
        supply_measured: null,
        extract_measured: null,
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-error")).not.toBeNull();
    expect(
      card.shadowRoot?.querySelector(".mv-hrv-header-actions .mv-chip.is-error")?.textContent,
    ).toContain("Unavailable");
    card.setConfig({ unit: "slave_2", show_header: false });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-alert-row")?.textContent).toContain("Unavailable");

    // Split-brain payload (gateway_connected=false while room still reports available=true) treats unit as gateway-offline.
    card.setConfig({ unit: "slave_2", show_header: true });
    push(
      makeHrvRoomPayload({
        available: true,
        gateway_connected: false,
        heat_recovery_efficiency: 88,
        supply_measured: 45,
        extract_measured: 45,
        frost_protection_active: true,
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    expect(
      card.shadowRoot?.querySelector(".mv-hrv-header-actions .mv-chip")?.textContent?.trim(),
    ).toBe("Gateway offline");
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("—");
    expect(card.shadowRoot?.querySelectorAll(".mv-hrv-stream-flow")).toHaveLength(0);
    card.setConfig({ unit: "slave_2", show_header: false });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-alert-row")?.textContent).toContain(
      "Gateway offline",
    );
  });

  it("renders calm neutral Initializing state during startup warmup while prioritizing gateway disconnect", async () => {
    const initData = makeHrvRoomPayload({
      available: false,
      initializing: true,
      gateway_connected: true,
      heat_recovery_efficiency: null,
      heat_recovery_status: null,
      supply_measured: null,
      extract_measured: null,
    });
    expect(computeHrvCardTone(initData)).toBe("grey");
    expect(computeHrvBadgeTone(initData)).toBe("off");
    expect(
      hrvFlowModeBadge(
        "unavailable",
        HRV_CARD_I18N.en,
        COMMON_UI_I18N.en,
        null,
        "m³/h",
        false,
        true,
      ),
    ).toEqual({
      label: COMMON_UI_I18N.en.initializing,
      tone: "neutral",
      icon: "mdi:progress-clock",
    });
    expect(hrvExplanationText(null, HRV_CARD_I18N.en, COMMON_UI_I18N.en, false, false, true)).toBe(
      COMMON_UI_I18N.en.initializing_detail,
    );

    const { hass, push } = makeSubHass(initData);
    const card = mountCard<MeltemHeatRecoveryCard>(
      "mv-test-hrv-card",
      { unit: "slave_2", show_header: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    });
    const chip = card.shadowRoot?.querySelector(".mv-hrv-header-actions .mv-chip");
    expect(chip?.textContent?.trim()).toBe("Initializing…");
    expect(chip?.classList.contains("is-error")).toBe(false);
    expect(chip?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");
    const tip = card.shadowRoot?.querySelector("mv-tooltip") as { text?: string } | null;
    expect(tip?.text).toBe(COMMON_UI_I18N.en.initializing_detail);

    // Headerless fallback shows calm info alert instead of red error.
    card.setConfig({ unit: "slave_2", show_header: false });
    await card.updateComplete;
    const infoAlert = card.shadowRoot?.querySelector(".mv-alert-row.sev-info");
    expect(infoAlert).not.toBeNull();
    expect(infoAlert?.textContent).toContain("Initializing…");
    expect(infoAlert?.textContent).toContain(COMMON_UI_I18N.en.initializing_detail);
    expect(infoAlert?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");

    // Real gateway disconnect takes full priority over initializing.
    card.setConfig({ unit: "slave_2", show_header: true });
    push(
      makeHrvRoomPayload({
        available: false,
        initializing: true,
        gateway_connected: false,
        heat_recovery_efficiency: null,
        heat_recovery_status: null,
        supply_measured: null,
        extract_measured: null,
      }),
    );
    await card.updateComplete;
    expect(
      card.shadowRoot?.querySelector(".mv-hrv-header-actions .mv-chip")?.textContent?.trim(),
    ).toBe("Gateway offline");

    // Available unit whose flow group is still warming renders calm neutral Initializing… chip (not red Unavailable).
    const warmingFlowData = makeHrvRoomPayload({
      available: true,
      initializing: true,
      gateway_connected: true,
      heat_recovery_efficiency: null,
      heat_recovery_status: "missing_readings",
      supply_measured: null,
      extract_measured: null,
    });
    expect(isHrvFlowInitializing(warmingFlowData)).toBe(true);
    expect(isHrvFlowInitializing({ ...warmingFlowData, gateway_connected: false })).toBe(false);
    expect(
      isHrvFlowInitializing({ ...warmingFlowData, supply_measured: 40, extract_measured: 40 }),
    ).toBe(false);
    expect(computeHrvCardTone(warmingFlowData)).toBe("grey");
    expect(computeHrvBadgeTone(warmingFlowData)).toBe("off");

    push(warmingFlowData);
    await card.updateComplete;
    const warmingChip = card.shadowRoot?.querySelector(".mv-hrv-header-actions .mv-chip");
    expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    expect(warmingChip?.textContent?.trim()).toBe("Initializing…");
    expect(warmingChip?.classList.contains("is-error")).toBe(false);
    expect(warmingChip?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");

    // Contextual HRV tooltip appears even when eff !== null during summer cooling or unbalanced flow.
    push(
      makeHrvRoomPayload({
        outdoor_air_temperature: 31.0,
        supply_air_temperature: 24.0,
        extract_air_temperature: 23.0,
        exhaust_temperature: 29.0,
        supply_measured: 50,
        extract_measured: 30,
        heat_recovery_efficiency: 82,
        heat_recovery_status: "ok",
      }),
    );
    await card.updateComplete;
    const contextTip = card.shadowRoot?.querySelector(".mv-hrv-zone-status mv-tooltip") as {
      text?: string;
    } | null;
    expect(contextTip).not.toBeNull();
    expect(contextTip?.text).toContain("Summer cold recovery");
    expect(contextTip?.text).toContain("Unbalanced airflow");
  });
});
