import { render } from "lit";
import { describe, expect, it, vi } from "vitest";

import { isTerminalWriteIssue } from "../src/cards/shared.ts";
import { MeltemUnitSettingsCard } from "../src/cards/unit_settings/unit-settings-card.ts";
import {
  type ControlCurveSvgOptions,
  renderControlCurveSvg,
} from "../src/cards/unit_settings/unit-settings-curve-svg.ts";
import {
  buildControlCurveGeometry,
  buildOrderedSettingWrites,
  computeDirtyKeys,
  effectiveSettingValue,
  isCurveModeActive,
  isSettingFieldWritable,
  normalizeSettingInput,
  percentToApproxAirflow,
  stepSettingValue,
  type UnitSettingsCardConfig,
  validateSettingDrafts,
} from "../src/cards/unit_settings/unit-settings-logic.ts";
import type { MeltemTooltip } from "../src/components/tooltip.ts";
import type { UnitSettingsPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  makeSettingField,
  makeUnitSettingsPayload as sampleSettings,
  TEST_NOW_MS,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  type MockHomeAssistant,
  type MountedCardWithHass,
  makeMockHass,
  makeSubHass,
  mockCallService,
  mockCallWS,
  mountCard,
} from "./helpers/hass.ts";

const CARD_TAG = "mv-test-unit-settings-card";
defineElementOnce(CARD_TAG, MeltemUnitSettingsCard);

function mountSettingsCard(
  config: UnitSettingsCardConfig | undefined,
  hass: MockHomeAssistant,
): MountedCardWithHass<MeltemUnitSettingsCard>;
function mountSettingsCard(
  config?: UnitSettingsCardConfig,
  hass?: MockHomeAssistant | null,
): MeltemUnitSettingsCard;
function mountSettingsCard(
  config?: UnitSettingsCardConfig,
  hass?: MockHomeAssistant | null,
): MeltemUnitSettingsCard {
  return mountCard<MeltemUnitSettingsCard>(CARD_TAG, config, hass);
}

function requireEl<E extends Element>(host: HTMLElement, selector: string): E {
  const found = host.shadowRoot?.querySelector<E>(selector) ?? null;
  if (!found) {
    throw new Error(`Expected shadow DOM element matching "${selector}"`);
  }
  return found;
}

function getNumInputs(host: HTMLElement): HTMLInputElement[] {
  return Array.from(
    host.shadowRoot?.querySelectorAll<HTMLInputElement>("input.us-num-input") ?? [],
  );
}

function getNumInput(host: HTMLElement, index: number): HTMLInputElement {
  const input = getNumInputs(host)[index];
  if (!input) {
    throw new Error(`Expected number input at index ${index}`);
  }
  return input;
}

function getDisclosureBtn(
  host: HTMLElement,
  attr: "curve" | "section",
  value: string,
): HTMLButtonElement {
  return requireEl<HTMLButtonElement>(host, `.us-disclosure-btn[data-${attr}="${value}"]`);
}

function getSaveBtn(card: MeltemUnitSettingsCard): HTMLButtonElement {
  return requireEl<HTMLButtonElement>(card, ".mv-confirm-bar .mv-btn-tonal");
}

function getDiscardBtn(card: MeltemUnitSettingsCard): HTMLButtonElement {
  return requireEl<HTMLButtonElement>(card, ".mv-confirm-actions .mv-btn-secondary");
}

async function commitInput(
  card: MeltemUnitSettingsCard,
  input: HTMLInputElement,
  value: string,
): Promise<void> {
  input.value = value;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await card.updateComplete;
}

async function typeInput(
  card: MeltemUnitSettingsCard,
  input: HTMLInputElement,
  value: string,
): Promise<void> {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await card.updateComplete;
}

describe("unit settings pure logic", () => {
  it("computes effective values, stepping, normalization, and airflow conversions including -0 and non-finite guards", () => {
    const payload = sampleSettings();
    const startField = payload.humidity_settings[0];
    const minField = payload.humidity_settings[1];
    const maxField = payload.humidity_settings[2];

    expect(effectiveSettingValue(minField, {})).toBe(20);
    expect(effectiveSettingValue(minField, { humidity_min_level: 30 })).toBe(30);
    expect(effectiveSettingValue(minField, {}, { humidity_min_level: 40 })).toBe(40);
    expect(effectiveSettingValue(minField, {}, { humidity_min_level: Number.NaN })).toBe(20);
    expect(effectiveSettingValue(minField, { humidity_min_level: Number.NaN })).toBeNull();
    expect(effectiveSettingValue({ ...maxField, enabled: false }, { humidity_max_level: 80 })).toBe(
      50,
    );
    expect(
      effectiveSettingValue({ ...maxField, entity_id: "   " }, { humidity_max_level: 80 }),
    ).toBe(50);

    // Prototype keys must not collide with Object.prototype methods.
    const protoField = makeSettingField({
      key: "toString",
      entity_id: "number.proto",
      enabled: true,
      value: 15,
    });
    expect(effectiveSettingValue(protoField, {})).toBe(15);

    // Stepping clamps cleanly, aligns off-step values, and guards invalid step metadata.
    expect(stepSettingValue(minField, 20, 1)).toBe(30);
    expect(stepSettingValue(minField, 0, -1)).toBe(0);
    expect(stepSettingValue(minField, null, 1)).toBe(10);
    expect(stepSettingValue(minField, 26, 1)).toBe(30);
    expect(stepSettingValue(minField, 26, -1)).toBe(20);
    expect(stepSettingValue(minField, 24, -1)).toBe(20);
    expect(stepSettingValue(minField, Number.NaN, 1)).toBe(10);
    expect(Object.is(stepSettingValue(minField, -0, -1), 0)).toBe(true);
    expect(stepSettingValue({ ...startField, step: -5 }, 60, 1)).toBe(61);

    // Normalization snaps to step grid, preserves non-finite sentinels, and normalizes -0 to +0.
    expect(normalizeSettingInput(minField, 34)).toBe(30);
    expect(normalizeSettingInput(minField, 24.6)).toBe(20);
    expect(normalizeSettingInput(startField, 55.6)).toBe(56);
    expect(Object.is(normalizeSettingInput(startField, -0), 0)).toBe(true);
    expect(Object.is(normalizeSettingInput(minField, -0.2), 0)).toBe(true);
    expect(normalizeSettingInput(minField, Number.NaN)).toBeNaN();
    expect(normalizeSettingInput(minField, Number.POSITIVE_INFINITY)).toBe(
      Number.POSITIVE_INFINITY,
    );
    expect(normalizeSettingInput({ ...minField, step: 0 }, 24.6)).toBe(25);
    expect(normalizeSettingInput({ ...minField, step: Number.NaN }, 24.6)).toBe(25);

    // Approximate airflow rounds cleanly, clamps >100%, rejects non-finite/non-positive inputs, and normalizes -0.
    expect(percentToApproxAirflow(50, 97)).toBe(49);
    expect(percentToApproxAirflow(150, 97)).toBe(97);
    expect(Object.is(percentToApproxAirflow(-0, 100), 0)).toBe(true);
    expect(percentToApproxAirflow(null, 100)).toBeNull();
    expect(percentToApproxAirflow(Number.NaN, 100)).toBeNull();
    expect(percentToApproxAirflow(50, 0)).toBeNull();
    expect(percentToApproxAirflow(50, Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("detects dirty keys, validates ranges and min <= max, and checks mode/writability/terminal issues", () => {
    const payload = sampleSettings();
    const startField = payload.humidity_settings[0];
    const maxField = payload.humidity_settings[2];

    // Dirty key detection ignores unchanged values and disabled fields.
    expect(
      computeDirtyKeys(payload, {
        humidity_min_level: 20,
        humidity_max_level: 80,
        external_input_level: 40,
      }),
    ).toEqual(["humidity_max_level"]);

    // Validation catches min > max and out-of-range edits.
    const issues = validateSettingDrafts(payload, {
      humidity_min_level: 70, // > live max 50
      humidity_starting_point: 95, // > 80
    });
    expect(issues.some((i) => i.kind === "min_exceeds_max" && i.curve === "humidity")).toBe(true);
    expect(
      issues.some((i) => i.kind === "out_of_range" && i.fieldKey === "humidity_starting_point"),
    ).toBe(true);

    // Disabled/stale partner draft cannot bypass min <= max validation.
    const disabledMaxPayload = sampleSettings();
    disabledMaxPayload.humidity_settings[2] = {
      ...disabledMaxPayload.humidity_settings[2],
      enabled: false,
      entity_id: null,
      value: 50,
    };
    expect(
      validateSettingDrafts(disabledMaxPayload, {
        humidity_min_level: 60,
        humidity_max_level: 80,
      }),
    ).toEqual([{ kind: "min_exceeds_max", curve: "humidity", min: 60, max: 50, unit: "%" }]);

    // Terminal write issue classifier.
    expect(isTerminalWriteIssue("mismatch")).toBe(true);
    expect(isTerminalWriteIssue("unconfirmed")).toBe(true);
    expect(isTerminalWriteIssue("failed")).toBe(true);
    expect(isTerminalWriteIssue("confirmed")).toBe(false);
    expect(isTerminalWriteIssue(null)).toBe(false);

    // Curve mode activity checks (including whitespace trimming).
    expect(isCurveModeActive("humidity", "automatic")).toBe(true);
    expect(isCurveModeActive("humidity", " automatic ")).toBe(true);
    expect(isCurveModeActive("co2", "automatic")).toBe(true);
    expect(isCurveModeActive("humidity", "humidity_control")).toBe(true);
    expect(isCurveModeActive("co2", "humidity_control")).toBe(false);
    expect(isCurveModeActive("co2", "co2_control")).toBe(true);
    expect(isCurveModeActive("humidity", "co2_control")).toBe(false);
    expect(isCurveModeActive("humidity", "manual")).toBe(false);
    expect(isCurveModeActive("co2", null)).toBe(false);

    // Offline, unavailable control group, or unknown/missing min/max partner blocks writes safely.
    const offlinePayload = sampleSettings({ available: false });
    expect(isSettingFieldWritable(offlinePayload, offlinePayload.humidity_settings[0])).toBe(false);

    const staleCtrl = sampleSettings({
      control_settings_available: false,
      external_input_enabled: true,
      external_input_settings: [
        {
          ...payload.external_input_settings[0],
          entity_id: "number.living_ext_level",
          enabled: true,
          value: 50,
        },
        ...payload.external_input_settings.slice(1),
      ],
    });
    expect(isSettingFieldWritable(staleCtrl, staleCtrl.humidity_settings[0])).toBe(false);
    expect(isSettingFieldWritable(staleCtrl, staleCtrl.external_input_settings[0])).toBe(true);

    const nullMaxPartner = sampleSettings();
    nullMaxPartner.humidity_settings[2] = { ...nullMaxPartner.humidity_settings[2], value: null };
    expect(
      isSettingFieldWritable(nullMaxPartner, nullMaxPartner.humidity_settings[1], {
        humidity_min_level: 70,
      }),
    ).toBe(false);

    const nullMinPayload = sampleSettings();
    nullMinPayload.humidity_settings[1] = { ...nullMinPayload.humidity_settings[1], value: null };
    expect(isSettingFieldWritable(nullMinPayload, nullMinPayload.humidity_settings[2])).toBe(false);
    expect(
      isSettingFieldWritable(nullMinPayload, nullMinPayload.humidity_settings[2], {
        humidity_min_level: 20,
      }),
    ).toBe(true);

    const missingPartnerPayload = sampleSettings({
      humidity_settings: [startField, maxField],
    });
    expect(isSettingFieldWritable(missingPartnerPayload, maxField)).toBe(false);
  });

  it("orders sequential min/max writes safely across raise, lower, expand, unknown-partner, and corrupted states", () => {
    const payload = sampleSettings();

    // Raising both min and max above live max (50 -> 60..80) MUST write max BEFORE min.
    const raiseWrites = buildOrderedSettingWrites(payload, {
      humidity_min_level: 60,
      humidity_max_level: 80,
      humidity_starting_point: 55,
    });
    expect(raiseWrites.map((w) => w.key)).toEqual([
      "humidity_max_level",
      "humidity_min_level",
      "humidity_starting_point",
    ]);

    // Lowering both min and max below live min (30..80 -> 10..20) MUST write min BEFORE max.
    const lowerWrites = buildOrderedSettingWrites(payload, {
      co2_min_level: 10,
      co2_max_level: 20,
    });
    expect(lowerWrites.map((w) => w.key)).toEqual(["co2_min_level", "co2_max_level"]);
    expect(buildOrderedSettingWrites(payload, {})).toEqual([]);

    // Offline, null partner, or invalid drafts refuse writes cleanly.
    expect(
      buildOrderedSettingWrites(sampleSettings({ available: false }), {
        humidity_starting_point: 55,
      }),
    ).toEqual([]);
    const nullPartner = sampleSettings();
    nullPartner.humidity_settings[2] = { ...nullPartner.humidity_settings[2], value: null };
    expect(buildOrderedSettingWrites(nullPartner, { humidity_min_level: 70 })).toEqual([]);
    expect(buildOrderedSettingWrites(payload, { humidity_starting_point: 95 })).toEqual([]);
    expect(buildOrderedSettingWrites(payload, { humidity_starting_point: Number.NaN })).toEqual([]);
    expect(buildOrderedSettingWrites(payload, { humidity_min_level: 70 })).toEqual([]);

    // Normalized -0 writes emit +0.
    const zeroWrite = buildOrderedSettingWrites(payload, { humidity_min_level: -0 });
    expect(zeroWrite).toHaveLength(1);
    expect(Object.is(zeroWrite[0]?.value, 0)).toBe(true);

    // Unknown live max with both drafted writes min BEFORE max so liveMin cannot reject max.
    const unknownMax = sampleSettings();
    unknownMax.humidity_settings[1] = { ...unknownMax.humidity_settings[1], value: 50 };
    unknownMax.humidity_settings[2] = { ...unknownMax.humidity_settings[2], value: null };
    expect(
      buildOrderedSettingWrites(unknownMax, {
        humidity_min_level: 20,
        humidity_max_level: 30,
      }).map((w) => w.key),
    ).toEqual(["humidity_min_level", "humidity_max_level"]);

    // Unknown live min with max rising writes max BEFORE min.
    const unknownMin = sampleSettings();
    unknownMin.humidity_settings[1] = { ...unknownMin.humidity_settings[1], value: null };
    unknownMin.humidity_settings[2] = { ...unknownMin.humidity_settings[2], value: 50 };
    expect(
      buildOrderedSettingWrites(unknownMin, {
        humidity_min_level: 40,
        humidity_max_level: 80,
      }).map((w) => w.key),
    ).toEqual(["humidity_max_level", "humidity_min_level"]);

    // Expanding both min and max writes max BEFORE min.
    expect(
      buildOrderedSettingWrites(payload, {
        humidity_min_level: 10,
        humidity_max_level: 80,
      }).map((w) => w.key),
    ).toEqual(["humidity_max_level", "humidity_min_level"]);

    // Recovering from a corrupted device state (liveMin > liveMax) writes min BEFORE max when nextMax < liveMin.
    const corruptedPair = sampleSettings();
    corruptedPair.humidity_settings[1] = { ...corruptedPair.humidity_settings[1], value: 60 };
    corruptedPair.humidity_settings[2] = { ...corruptedPair.humidity_settings[2], value: 40 };
    expect(
      buildOrderedSettingWrites(corruptedPair, {
        humidity_min_level: 30,
        humidity_max_level: 50,
      }).map((w) => w.key),
    ).toEqual(["humidity_min_level", "humidity_max_level"]);
  });

  it("computes SVG curve geometry for humidity and CO2 with live markers and boundary/NaN guards", () => {
    const humActive = buildControlCurveGeometry("humidity", 60, 20, 80, 68);
    expect(humActive.linePath).toContain("M");
    expect(humActive.areaPath).toContain("Z");
    expect(humActive.liveActive).toBe(true);
    expect(humActive.liveX).not.toBeNull();

    const co2Idle = buildControlCurveGeometry("co2", 800, 20, 80, 600);
    expect(co2Idle.liveActive).toBe(false);

    const co2Max = buildControlCurveGeometry("co2", 800, 20, 80, 1400);
    expect(co2Max.liveActive).toBe(true);

    const noLive = buildControlCurveGeometry("humidity", null, null, null, null);
    expect(noLive.liveX).toBeNull();

    // Out-of-range starting point clamps x2 inside plot width and keeps liveActive false below start.
    const clampedGeom = buildControlCurveGeometry("humidity", 100, 20, 80, 95);
    expect(clampedGeom.xRampEnd).toBeLessThanOrEqual(clampedGeom.width - clampedGeom.padRight);
    expect(clampedGeom.rampEndVal).toBeGreaterThanOrEqual(100);
    expect(clampedGeom.liveActive).toBe(false);
    expect(clampedGeom.liveY).toBe(clampedGeom.yMin);

    // Above-domain live value above an above-domain start activates at yMax without inversion.
    const aboveDomainActive = buildControlCurveGeometry("humidity", 100, 20, 80, 105);
    expect(aboveDomainActive.liveActive).toBe(true);
    expect(aboveDomainActive.liveY).toBe(aboveDomainActive.yMax);

    // Minimum visual ramp width keeps live marker geometrically on the drawn ramp segment.
    const narrowRamp = buildControlCurveGeometry("humidity", 90, 20, 80, 92);
    expect(narrowRamp.rampEndVal).toBeGreaterThan(90);
    expect(narrowRamp.liveActive).toBe(true);
    expect(narrowRamp.liveX).not.toBeNull();
    expect(narrowRamp.liveY).not.toBeNull();
    const expectedT =
      ((narrowRamp.liveX ?? 0) - narrowRamp.xStart) / (narrowRamp.xRampEnd - narrowRamp.xStart);
    const expectedY = narrowRamp.yMin + expectedT * (narrowRamp.yMax - narrowRamp.yMin);
    expect(narrowRamp.liveY).toBeCloseTo(expectedY, 6);

    // Below-domain start clamps live marker cleanly to left edge or along the drawn ramp.
    const belowDomainLeft = buildControlCurveGeometry("humidity", 10, 20, 80, 25);
    expect(belowDomainLeft.liveActive).toBe(true);
    expect(belowDomainLeft.liveX).toBe(belowDomainLeft.padLeft);
    expect(belowDomainLeft.liveY).toBe(belowDomainLeft.yMin);

    const belowDomainMid = buildControlCurveGeometry("humidity", 10, 20, 80, 36);
    expect(belowDomainMid.liveActive).toBe(true);
    expect(belowDomainMid.liveY).toBeLessThan(belowDomainMid.yMin);
    expect(belowDomainMid.liveY).toBeGreaterThan(belowDomainMid.yMax);

    // Non-finite inputs and inverted min > max drafts produce valid, NaN-free SVG geometry.
    const nanGeom = buildControlCurveGeometry(
      "co2",
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NaN,
      Number.NaN,
    );
    expect(nanGeom.linePath).not.toContain("NaN");
    expect(nanGeom.areaPath).not.toContain("NaN");
    expect(nanGeom.liveX).toBeNull();
    expect(nanGeom.liveY).toBeNull();

    const invertedLevels = buildControlCurveGeometry("humidity", 60, 70, 50, 68);
    expect(invertedLevels.loPct).toBe(70);
    expect(invertedLevels.hiPct).toBe(70);
    expect(invertedLevels.yMin).toBe(invertedLevels.yMax);
  });
});

describe("MeltemUnitSettingsCard Shadow DOM", () => {
  it("renders curves, validates min <= max, batches sequential writes, and recovers from partial failures", async () => {
    const payload = sampleSettings();
    let failSecond = false;
    let callCount = 0;
    const callService = mockCallService(async () => {
      callCount += 1;
      if (failSecond && callCount === 2) {
        throw new Error("Modbus bus busy");
      }
    });

    const hass = makeMockHass({ callWS: async () => payload, callService });
    const el = mountSettingsCard({ unit: "slave_2", default_expand_curves: true }, hass);
    expect(el.getCardSize()).toBe(6);

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-curve-svg")).toHaveLength(2);
    });

    // Raise humidity_min_level to 60 (exceeds max=50) -> validation error disables Save.
    await commitInput(el, getNumInput(el, 1), "60");
    expect(requireEl(el, '[role="alert"]').textContent).toContain("cannot exceed");
    expect(getSaveBtn(el).disabled).toBe(true);

    // Raise humidity_max_level to 80 -> valid; clicking Save writes max FIRST, then min.
    await commitInput(el, getNumInput(el, 2), "80");
    expect(getSaveBtn(el).disabled).toBe(false);

    failSecond = true;
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Modbus bus busy",
      );
    });
    expect(callService).toHaveBeenCalledTimes(2);
    expect(callService.mock.calls[0]).toEqual([
      "number",
      "set_value",
      { entity_id: "number.living_humidity_max", value: 80 },
    ]);
    expect(callService.mock.calls[1]).toEqual([
      "number",
      "set_value",
      { entity_id: "number.living_humidity_min", value: 60 },
    ]);

    // First write cleared from draft; retry writes only the remaining failed field and shows toast.
    failSecond = false;
    requireEl<HTMLButtonElement>(el, ".mv-retry-btn").click();
    await vi.waitFor(() => {
      expect(document.getElementById("mv-fallback-toast")).not.toBeNull();
    });
    expect(el.shadowRoot?.querySelector(".us-toast")).toBeNull();
    expect(document.getElementById("mv-fallback-toast")?.classList.contains("is-success")).toBe(
      true,
    );
    expect(callService).toHaveBeenCalledTimes(3);
    expect(callService.mock.calls[2]).toEqual([
      "number",
      "set_value",
      { entity_id: "number.living_humidity_min", value: 60 },
    ]);

    // Stepper (+ and -) toggles dirty bar and clears automatically when returning to baseline.
    const stepBtns = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-step-btn") ?? [],
    );
    stepBtns[1].click(); // +1 on humidity_starting_point (60 -> 61)
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    stepBtns[0].click(); // -1 returns to 60 -> dirty state cleared automatically
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    // Out-of-range edit + CO2 min > max alert + Discard button.
    await commitInput(el, getNumInput(el, 0), "95"); // humidity_starting_point out of 40..80
    await commitInput(el, getNumInput(el, 4), "90"); // co2_min_level > co2_max_level (80)
    const alertText = requireEl(el, '[role="alert"]').textContent ?? "";
    expect(alertText).toContain("between 40 and 80%.");
    expect(alertText).toContain("Humidity control curve: Starting point");
    expect(alertText).toContain("CO₂");
    getDiscardBtn(el).click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
  });

  it("shows plural success and readback-warning toasts for multi-setting batches", async () => {
    let pushSub!: (next: UnitSettingsPayload) => void;
    let emitReadbackIssue = false;
    const callService = mockCallService(async (_domain, _service, data) => {
      if (emitReadbackIssue && data?.entity_id === "number.living_co2_start") {
        const next = sampleSettings();
        next.co2_settings[0] = {
          ...next.co2_settings[0],
          value: 810,
          write_status: "mismatch",
          write_status_detail: "Expected 900, read 810",
        };
        pushSub(next);
      }
    });

    const { hass, push } = makeSubHass(sampleSettings(), { callService });
    pushSub = push;
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(el)).toHaveLength(6);
    });

    // Batch of 2 clean writes emits plural success toast.
    await commitInput(el, getNumInput(el, 0), "65");
    await commitInput(el, getNumInput(el, 3), "850");
    expect(requireEl(el, ".mv-confirm-bar").textContent).toContain("2 unsaved changes");
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      const toast = document.getElementById("mv-fallback-toast");
      expect(toast?.classList.contains("is-success")).toBe(true);
      expect(toast?.textContent).toBe("Sent 2 settings to unit");
    });

    // Batch of 2 writes where one gets an immediate readback mismatch emits plural warning toast.
    emitReadbackIssue = true;
    await commitInput(el, getNumInput(el, 0), "66");
    await commitInput(el, getNumInput(el, 3), "900");
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      const toast = document.getElementById("mv-fallback-toast");
      expect(toast?.classList.contains("is-warning")).toBe(true);
      expect(toast?.textContent).toBe("Sent 2 settings, but device readback needs attention");
    });
  });

  it("renders loading skeleton before initial push, shows unavailable control banner, and prunes applied overrides", async () => {
    const { hass, push, subscribeMessage, unsubscribe, subscriberCount } = makeSubHass(
      sampleSettings(),
      { emitInitial: false },
    );
    const el = mountSettingsCard(
      {
        entity: "number.living_humidity_start",
        show_header: false,
        default_expand_curves: true,
      },
      hass,
    );
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-skeleton")).not.toBeNull();

    await vi.waitFor(() => {
      expect(subscriberCount()).toBe(1);
    });
    expect(subscribeMessage).toHaveBeenCalledTimes(1);
    expect(subscribeMessage.mock.calls[0]?.[1]).toMatchObject({
      type: "meltem_ventilation/subscribe_unit_settings",
      entity_id: "number.living_humidity_start",
    });

    push(sampleSettings({ control_settings_available: false }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(el.shadowRoot?.textContent).toContain("waiting for a fresh readback");

    // Push available payload, save one setting (+1 -> 61), then push confirmed value 61 to prune _applied.
    push(sampleSettings());
    await el.updateComplete;
    const plusBtn = el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-step-btn")[1];
    expect(plusBtn).toBeDefined();
    plusBtn?.click();
    await el.updateComplete;
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(document.getElementById("mv-fallback-toast")).not.toBeNull();
    });
    expect(getNumInput(el, 0).value).toBe("61");

    const confirmed = sampleSettings();
    confirmed.humidity_settings[0].value = 61;
    push(confirmed);
    await el.updateComplete;
    expect(getNumInput(el, 0).value).toBe("61");

    // Subsequent push reverting to preValue (60) displays 60 immediately, proving _applied was pruned.
    push(sampleSettings());
    await el.updateComplete;
    expect(getNumInput(el, 0).value).toBe("60");

    el.remove();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(subscriberCount()).toBe(0);
  });

  it("renders pre-hass skeleton, initial WS error with retry, and unit-not-found empty state", async () => {
    const preHassEl = mountSettingsCard({ unit: "" });
    await preHassEl.updateComplete;
    expect(preHassEl.shadowRoot?.querySelector(".mv-skeleton")).not.toBeNull();
    expect(preHassEl.shadowRoot?.textContent).not.toContain("not found");
    preHassEl.remove();

    let fail = true;
    const el = mountSettingsCard(
      { unit: "slave_2" },
      makeMockHass({
        callWS: async () => {
          if (fail) throw new Error("WS failed");
          return sampleSettings({ found: false });
        },
      }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    fail = false;
    requireEl<HTMLButtonElement>(el, ".mv-retry-btn").click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
  });

  it("starts curves collapsed with calm mode chip, summaries, active/issue indicators, and expands on demand", async () => {
    const manualPayload = sampleSettings({
      operation_mode: "manual",
      humidity_extract_air: 48, // below 60% starting point -> idle (outdoor color)
      co2_extract_air: 950, // above 800 ppm starting point -> active (warning color)
    });
    const el = mountSettingsCard(
      { unit: "slave_2", show_profile_badge: false, language: "en" },
      makeMockHass({ callWS: async () => manualPayload }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(3);
    });

    // Collapsed by default: calm header mode chip shown, bulky info banner suppressed, no SVGs mounted.
    expect(el.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(0);
    expect(el.shadowRoot?.querySelector(".mv-alert-row.sev-info")).toBeNull();
    expect(requireEl(el, ".us-mode-chip").textContent?.trim()).toBe("Inactive · Manual");
    expect(
      el.shadowRoot?.querySelector(
        ".mv-card-header .mv-chip:not(.us-unit-name):not(.us-mode-chip)",
      ),
    ).toBeNull();

    // Collapsed curve rows expose parameter summaries, live readings, and collapsed write-issue indicator.
    const humBtn = getDisclosureBtn(el, "curve", "humidity");
    const co2Btn = getDisclosureBtn(el, "curve", "co2");
    expect(humBtn.getAttribute("aria-expanded")).toBe("false");
    expect(humBtn.getAttribute("aria-controls")).toBeNull();
    const humChevron = humBtn.querySelector(".us-chevron");
    expect(humChevron?.getAttribute("icon")).toBe("mdi:chevron-down");
    expect(humChevron?.classList.contains("is-open")).toBe(false);
    expect(humBtn.querySelector(".us-disclosure-sub")?.textContent).toContain("From 60% · 20–50%");
    expect(humBtn.textContent).toContain("48%");
    expect(co2Btn.querySelector(".us-disclosure-sub")?.textContent).toContain(
      "From 800\u00a0ppm · 30–80%",
    );
    expect(co2Btn.textContent).toContain("950\u00a0ppm");
    expect(co2Btn.querySelector(".us-row-issue-icon.is-error")).not.toBeNull();

    // Expanding humidity curve mounts SVG + steppers, rotates chevron via .is-open, shows manual-mode hint, and sets aria-controls.
    humBtn.click();
    await el.updateComplete;
    expect(humBtn.getAttribute("aria-expanded")).toBe("true");
    expect(humChevron?.getAttribute("icon")).toBe("mdi:chevron-down");
    expect(humChevron?.classList.contains("is-open")).toBe(true);
    const humBodyId = humBtn.getAttribute("aria-controls") ?? "";
    expect(humBodyId).toBeTruthy();
    expect(el.shadowRoot?.getElementById(humBodyId)).not.toBeNull();
    expect(requireEl(el, ".mv-alert-row.sev-info").textContent).toContain("manual mode");

    // Edit humidity starting point then collapse: dirty dot + summary update + confirm bar stay visible.
    await commitInput(el, getNumInput(el, 0), "65");
    humBtn.click();
    await el.updateComplete;
    expect(humBtn.classList.contains("is-dirty")).toBe(true);
    expect(humBtn.querySelector(".us-dirty-dot")).not.toBeNull();
    expect(humBtn.querySelector(".us-disclosure-sub")?.textContent).toContain("From 65% · 20–50%");
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    // Display-only config change (show_header) preserves user's manual toggle state & draft.
    el.setConfig({
      unit: "slave_2",
      show_profile_badge: false,
      show_header: false,
      language: "en",
    });
    await el.updateComplete;
    expect(humBtn.getAttribute("aria-expanded")).toBe("false");
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    // Changing default_expand_curves to true expands both curves and colors live markers honestly.
    el.setConfig({
      unit: "slave_2",
      show_profile_badge: false,
      default_expand_curves: true,
      language: "en",
    });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(2);
    expect(el.shadowRoot?.querySelectorAll(".us-num-unit").length).toBeGreaterThanOrEqual(6);
    const circles = Array.from(el.shadowRoot?.querySelectorAll("svg.us-curve-svg circle") ?? []);
    expect(circles[0]?.getAttribute("fill")).toContain("--mv-outdoor-color");
    expect(circles[1]?.getAttribute("fill")).toContain("--warning-color");
    expect(el.shadowRoot?.querySelectorAll("svg.us-curve-svg .us-svg-level")).toHaveLength(4);

    // Validation error persists visually on the collapsed curve button too.
    await commitInput(el, getNumInput(el, 1), "90");
    humBtn.click();
    await el.updateComplete;
    expect(humBtn.classList.contains("is-invalid")).toBe(true);
    expect(humBtn.querySelector(".us-row-issue-icon.is-error")).not.toBeNull();
  });

  it("renders off-mode chip and expanded hint, partial curve summaries, automatic badges, and single-curve profiles", async () => {
    // 1) Off mode: calm header chip, partial/null summary formatting, warn-only write issue, and expanded off-mode hint.
    const offPayload = sampleSettings({
      operation_mode: "off",
      humidity_extract_air: null,
      co2_extract_air: null,
    });
    offPayload.humidity_settings[1] = { ...offPayload.humidity_settings[1], value: null };
    offPayload.co2_settings[0] = { ...offPayload.co2_settings[0], value: null };
    offPayload.co2_settings[1] = {
      ...offPayload.co2_settings[1],
      write_status: "unconfirmed",
      write_status_detail: "Pending check",
    };
    const offEl = mountSettingsCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({ callWS: async () => offPayload }),
    );
    await vi.waitFor(() => {
      expect(offEl.shadowRoot?.querySelector(".us-mode-chip")).not.toBeNull();
    });
    expect(requireEl(offEl, ".us-mode-chip").textContent?.trim()).toBe("Inactive · Off");
    expect(
      getDisclosureBtn(offEl, "curve", "humidity").querySelector(".us-disclosure-sub")?.textContent,
    ).toBe("From 60%");
    expect(
      getDisclosureBtn(offEl, "curve", "co2").querySelector(".us-disclosure-sub")?.textContent,
    ).toBe("30–80%");
    expect(
      getDisclosureBtn(offEl, "curve", "co2").querySelector(".us-row-issue-icon.is-warn"),
    ).not.toBeNull();

    // Expanding a curve while off displays the explicit off-mode info hint.
    getDisclosureBtn(offEl, "curve", "humidity").click();
    await offEl.updateComplete;
    expect(requireEl(offEl, ".mv-alert-row.sev-info").textContent).toContain(
      "Unit is currently off",
    );
    offEl.remove();

    // 2) Automatic mode shows Active chips on both curves and no inactive mode chip in the header.
    const autoEl = mountSettingsCard(
      { unit: "slave_2", language: "de" },
      makeMockHass({
        language: "de",
        callWS: async () => sampleSettings({ operation_mode: "automatic" }),
      }),
    );
    await vi.waitFor(() => {
      expect(autoEl.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(3);
    });
    expect(autoEl.shadowRoot?.querySelector(".us-mode-chip")).toBeNull();
    expect(
      autoEl.shadowRoot?.querySelectorAll(".us-disclosure-title-row .mv-chip.is-ok"),
    ).toHaveLength(2);
    autoEl.remove();

    // 3) Humidity-only (-F) profile renders a single-column curve grid without CO2 section.
    const humOnlyEl = mountSettingsCard(
      { unit: "slave_3", language: "en" },
      makeMockHass({
        callWS: async () =>
          sampleSettings({
            unit_key: "slave_3",
            profile_label: "M-WRG-II (-F)",
            operation_mode: "humidity_control",
            supports_humidity_control: true,
            supports_co2_control: false,
            co2_settings: [],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(humOnlyEl.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(2);
    });
    expect(requireEl(humOnlyEl, ".us-curves-grid").classList.contains("has-two")).toBe(false);
    expect(humOnlyEl.shadowRoot?.querySelector('.us-disclosure-btn[data-curve="co2"]')).toBeNull();
    expect(
      getDisclosureBtn(humOnlyEl, "curve", "humidity").querySelector(".mv-chip.is-ok"),
    ).not.toBeNull();
    expect(humOnlyEl.getCardSize()).toBe(3);
    getDisclosureBtn(humOnlyEl, "curve", "humidity").click();
    await humOnlyEl.updateComplete;
    expect(humOnlyEl.getCardSize()).toBe(4);
    humOnlyEl.remove();

    // 4) CO2-only profile renders only the CO2 curve section with Active badge in co2_control mode.
    const co2OnlyEl = mountSettingsCard(
      { unit: "slave_4", language: "en" },
      makeMockHass({
        callWS: async () =>
          sampleSettings({
            unit_key: "slave_4",
            operation_mode: "co2_control",
            supports_humidity_control: false,
            supports_co2_control: true,
            humidity_settings: [],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(co2OnlyEl.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(2);
    });
    expect(
      co2OnlyEl.shadowRoot?.querySelector('.us-disclosure-btn[data-curve="humidity"]'),
    ).toBeNull();
    expect(
      getDisclosureBtn(co2OnlyEl, "curve", "co2").querySelector(".mv-chip.is-ok"),
    ).not.toBeNull();
  });

  it("keeps 230V external input opt-in when disabled, auto-expands plain units, and saves localized external settings", async () => {
    const nav = captureEvents(window, "location-changed");

    // 1) Disabled external input -> collapsed by default, expanding shows hint + device link.
    const el = mountSettingsCard(
      { unit: "slave_2", language: "de" },
      makeMockHass({ language: "de", callWS: async () => sampleSettings() }),
    );
    await vi.waitFor(() => {
      expect(
        el.shadowRoot?.querySelector('.us-disclosure-btn[data-section="external_input"]'),
      ).not.toBeNull();
    });
    expect(el.shadowRoot?.querySelector(".us-disclosure-body")).toBeNull();

    getDisclosureBtn(el, "section", "external_input").click();
    await el.updateComplete;
    expect(requireEl(el, ".us-optin-box").textContent).toContain("deaktiviert");
    const devLink = requireEl<HTMLAnchorElement>(el, ".us-optin-box a.mv-btn-secondary");
    expect(devLink.getAttribute("href")).toBe("/config/devices/device/dev_living");
    devLink.click();
    expect(nav.events).toHaveLength(1);
    nav.clear();
    el.remove();

    // 2) Plain unit with 1 enabled external-input entity auto-expands external input & shows partial hint.
    const plainWithExt = sampleSettings({
      profile_label: "M-WRG-S",
      supports_humidity_control: false,
      supports_co2_control: false,
      humidity_settings: [],
      co2_settings: [],
      external_input_enabled: true,
      external_input_settings: [
        makeSettingField({
          key: "external_input_level",
          entity_id: "number.bath_ext_level",
          enabled: true,
          value: null,
          min_value: 10,
        }),
        makeSettingField({
          key: "external_input_on_delay",
          enabled: false,
          value: null,
          max_value: 240,
          step: 1,
          unit: "min",
        }),
        makeSettingField({
          key: "external_input_run_on",
          enabled: false,
          value: null,
          max_value: 240,
          step: 1,
          unit: "min",
        }),
      ],
    });
    const plainEl = mountSettingsCard(
      { unit: "slave_3", language: "en" },
      makeMockHass({ callWS: async () => plainWithExt }),
    );
    await vi.waitFor(() => {
      expect(plainEl.shadowRoot?.querySelector(".us-disclosure-body")).not.toBeNull();
    });
    expect(plainEl.shadowRoot?.textContent).toContain("Waiting for readback from the unit");
    expect(plainEl.shadowRoot?.textContent).toContain("Some external input entities are disabled");
    const partialDevLink = requireEl<HTMLAnchorElement>(
      plainEl,
      ".us-optin-box a.mv-btn-secondary",
    );
    expect(partialDevLink.getAttribute("href")).toBe("/config/devices/device/dev_living");
    partialDevLink.click();
    expect(nav.events).toHaveLength(1);
    // External input controls stay disabled while field.value is null (waiting for readback).
    expect(
      requireEl<HTMLInputElement>(plainEl, ".us-disclosure-body input.us-num-input").disabled,
    ).toBe(true);
    plainEl.remove();

    // 3) German external input fields localize "min" as "Min.", validate bounds, and save over callService.
    const { hass, callService } = makeSubHass(
      sampleSettings({
        language: "de",
        external_input_enabled: true,
        external_input_settings: [
          makeSettingField({
            key: "external_input_on_delay",
            entity_id: "number.living_ext_delay",
            enabled: true,
            value: 5,
            min_value: 0,
            max_value: 30,
            step: 1,
            unit: "min",
          }),
        ],
      }),
    );
    const deExtEl = mountSettingsCard({ unit: "slave_2", language: "de" }, hass);
    await vi.waitFor(() => {
      expect(
        deExtEl.shadowRoot?.querySelector('.us-disclosure-btn[data-section="external_input"]'),
      ).not.toBeNull();
    });
    getDisclosureBtn(deExtEl, "section", "external_input").click();
    await deExtEl.updateComplete;
    expect(requireEl(deExtEl, ".us-num-unit").textContent).toBe("Min.");
    expect(requireEl(deExtEl, ".us-field-foot").textContent).toContain("0–30\u00a0Min.");

    // Out-of-range edit surfaces localized "Min." validation alert and scoped external-input label.
    const delayInput = getNumInput(deExtEl, 0);
    await commitInput(deExtEl, delayInput, "45");
    const extAlert = requireEl(deExtEl, '[role="alert"]').textContent ?? "";
    expect(extAlert).toContain("Externer 230-V-Steuereingang");
    expect(extAlert).toContain("30\u00a0Min.");
    expect(getSaveBtn(deExtEl).disabled).toBe(true);

    // Valid edit saves cleanly via number.set_value.
    await commitInput(deExtEl, delayInput, "12");
    expect(
      getDisclosureBtn(deExtEl, "section", "external_input").classList.contains("is-dirty"),
    ).toBe(true);
    getSaveBtn(deExtEl).click();
    await vi.waitFor(() => expect(callService).toHaveBeenCalledTimes(1));
    expect(callService.mock.calls[0]).toEqual([
      "number",
      "set_value",
      { entity_id: "number.living_ext_delay", value: 12 },
    ]);
  });

  it("resyncs empty/snapped number inputs, allows reverting applied values, and clears applied on failed WS push", async () => {
    const { hass, push, callService } = makeSubHass(sampleSettings());
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(el)).toHaveLength(6);
    });

    const humMin = getNumInput(el, 1); // step=10, value=20
    await commitInput(el, humMin, "");
    expect(humMin.value).toBe("20");
    await commitInput(el, humMin, "24");
    expect(humMin.value).toBe("20");

    await commitInput(el, humMin, "40");
    getSaveBtn(el).click();
    await vi.waitFor(() => expect(callService).toHaveBeenCalledTimes(1));
    await el.updateComplete;
    expect(humMin.value).toBe("40");

    // Reverting back to pre-applied 20 before WS confirms marks .us-field.is-dirty consistently with computeDirtyKeys.
    await commitInput(el, humMin, "20");
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    const humMinField = el.shadowRoot?.querySelectorAll(".us-field")[1];
    expect(humMinField?.classList.contains("is-dirty")).toBe(true);
    expect(humMinField?.querySelector(".us-dirty-dot")).not.toBeNull();

    // Terminal error status from WS clears optimistic _applied so draft 20 matches live 20 and confirm bar closes.
    const failedSettings = sampleSettings();
    failedSettings.humidity_settings[1] = {
      ...failedSettings.humidity_settings[1],
      write_status: "failed",
      write_status_detail: "timeout",
    };
    push(failedSettings);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(humMin.value).toBe("20");
    expect(humMinField?.classList.contains("is-dirty")).toBe(false);
    expect(humMinField?.querySelector("mv-tooltip.us-write-tip.is-error")).not.toBeNull();
  });

  it("recovers from disconnect mid-save, clears drafts on target switch, blocks offline writes, and aborts mid-batch offline", async () => {
    let pushSub!: (p: UnitSettingsPayload) => void;
    const hangingWrite = createDeferred<void>();
    let callCount = 0;
    const callService = mockCallService(() => {
      callCount += 1;
      if (callCount === 1) {
        return hangingWrite.promise;
      }
      // Second scenario: unit goes offline mid-batch after first write.
      if (callCount === 2) {
        pushSub(sampleSettings({ available: false }));
      }
      return undefined;
    });

    const { hass, push } = makeSubHass(sampleSettings(), { callService });
    pushSub = push;
    const el = mountSettingsCard(
      { unit: 2 as unknown as string, language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(el)).toHaveLength(6);
    });

    // Normalizing numeric 2 -> "2" and "" vs undefined does not clear unsaved draft.
    await commitInput(el, getNumInput(el, 0), "70");
    el.setConfig({ unit: "2", entity: "", language: "en", default_expand_curves: true });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    // Start hanging save, then disconnect and reconnect -> must NOT deadlock _saving.
    getSaveBtn(el).click();
    await el.updateComplete;
    expect(getSaveBtn(el).disabled).toBe(true);
    el.remove();
    hangingWrite.resolve();
    await Promise.resolve();
    document.body.appendChild(el);
    await vi.waitFor(() => {
      expect(getSaveBtn(el).disabled).toBe(false);
    });

    // Switching target clears drafts cleanly; going offline disables Save & shows explicit offline alert.
    el.setConfig({ unit: "slave_3", language: "en", default_expand_curves: true });
    await el.updateComplete;
    push(sampleSettings());
    await el.updateComplete;
    await commitInput(el, getNumInput(el, 0), "72");
    await commitInput(el, getNumInput(el, 1), "30");

    // Persistent status live region is mounted with .is-empty while online and populated when offline.
    const statusLive = requireEl(el, '.mv-alert-stack[role="status"]');
    expect(statusLive.getAttribute("aria-live")).toBe("polite");
    expect(statusLive.classList.contains("is-empty")).toBe(true);

    // Push offline -> Save disabled, explicit offline banner visible, draft preserved.
    push(sampleSettings({ available: false }));
    await el.updateComplete;
    expect(statusLive.classList.contains("is-empty")).toBe(false);
    expect(requireEl(el, ".mv-alert-row.sev-error").textContent).toContain("unreachable");
    expect(getSaveBtn(el).disabled).toBe(true);

    // Back online -> start 2-write batch where unit drops offline during write #1 -> aborts before write #2.
    push(sampleSettings({ available: true }));
    await el.updateComplete;
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("went offline");
    });
    expect(callService).toHaveBeenCalledTimes(2);
    // Error box can be dismissed via its close button.
    requireEl<HTMLButtonElement>(el, 'button[aria-label="Close"]').click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-error-box")).toBeNull();

    // Plain unit offline also renders explicit offline alert.
    push(
      sampleSettings({
        available: false,
        supports_humidity_control: false,
        supports_co2_control: false,
        humidity_settings: [],
        co2_settings: [],
      }),
    );
    await el.updateComplete;
    expect(requireEl(el, ".mv-alert-row.sev-error").textContent).toContain("unreachable");
  });

  it("handles mid-save disconnect during fallback refresh and post-disconnect service rejections cleanly", async () => {
    // 1) Fallback (non-subscribed) mode: disconnect while post-save refresh() is pending suppresses toast.
    const refreshDeferred = createDeferred<UnitSettingsPayload>();
    let wsCalls = 0;
    const fbEl = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      makeMockHass({
        callWS: () => {
          wsCalls += 1;
          return wsCalls === 1 ? sampleSettings() : refreshDeferred.promise;
        },
        callService: async () => undefined,
      }),
    );
    await vi.waitFor(() => {
      expect(getNumInputs(fbEl)).toHaveLength(6);
    });
    await commitInput(fbEl, getNumInput(fbEl, 0), "64");
    getSaveBtn(fbEl).click();
    await vi.waitFor(() => {
      expect(wsCalls).toBe(2);
    });
    fbEl.remove();
    refreshDeferred.resolve(sampleSettings());
    await Promise.resolve();
    await Promise.resolve();
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // 2) Subscribed mode: service rejection arriving after disconnect does not leave a stale action error.
    const rejectedWrite = createDeferred<void>();
    const { hass } = makeSubHass(sampleSettings(), {
      callService: () => rejectedWrite.promise,
    });
    const subEl = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(subEl)).toHaveLength(6);
    });
    await commitInput(subEl, getNumInput(subEl, 0), "67");
    getSaveBtn(subEl).click();
    await subEl.updateComplete;
    subEl.remove();
    rejectedWrite.reject(new Error("Late disconnect failure"));
    await Promise.resolve();
    await Promise.resolve();
    document.body.appendChild(subEl);
    await subEl.updateComplete;
    expect(subEl.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
  });

  it("preserves typing across WS pushes, handles immediate readback races honestly, and surfaces post-load fallback WS errors", async () => {
    let pushSub!: (p: UnitSettingsPayload) => void;
    let mode: "mismatch" | "confirmed" = "mismatch";
    const callService = mockCallService(async () => {
      if (mode === "mismatch") {
        // Immediate WS readback push BEFORE callService resolves.
        const mismatchPayload = sampleSettings();
        mismatchPayload.humidity_settings[0] = {
          ...mismatchPayload.humidity_settings[0],
          value: 70,
          write_status: "mismatch",
          write_status_detail: "Expected 75, device reported 70",
        };
        pushSub(mismatchPayload);
      } else {
        const confirmedPayload = sampleSettings();
        confirmedPayload.humidity_settings[0] = {
          ...confirmedPayload.humidity_settings[0],
          value: 68,
          write_status: "confirmed",
        };
        pushSub(confirmedPayload);
      }
    });

    const { hass, push } = makeSubHass(sampleSettings(), {
      callWS: async () => {
        throw new Error("Refresh timeout");
      },
      callService,
    });
    pushSub = push;
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(el)).toHaveLength(6);
    });

    // 1) Typing mid-keystroke is NOT clobbered by incoming WS sensor ticks; blur commits value.
    const co2Start = getNumInput(el, 3);
    await typeInput(el, co2Start, "9");
    push(sampleSettings({ humidity_extract_air: 73 }));
    await el.updateComplete;
    expect(co2Start.value).toBe("9");
    await typeInput(el, co2Start, "950");
    co2Start.dispatchEvent(new Event("blur"));
    await el.updateComplete;
    expect(co2Start.value).toBe("950");
    getDiscardBtn(el).click();
    await el.updateComplete;

    // 2) Immediate mismatch readback BEFORE callService resolves is NOT overridden by
    // optimistic _applied and shows global warning toast instead of green "Sent".
    const humStart = getNumInput(el, 0);
    await commitInput(el, humStart, "75");
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(document.getElementById("mv-fallback-toast")?.classList.contains("is-warning")).toBe(
        true,
      );
    });
    expect(humStart.value).toBe("70");
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain(
      "readback needs attention",
    );

    // 3) Confirmed immediate readback shows clean honest "Sent" success toast.
    mode = "confirmed";
    await commitInput(el, humStart, "68");
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      const toast = document.getElementById("mv-fallback-toast");
      expect(toast).not.toBeNull();
      expect(toast?.classList.contains("is-success")).toBe(true);
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
      "Sent 1 setting to unit",
    );
    expect(humStart.value).toBe("68");
    el.remove();

    // 4) Fallback mode watches data.entities and surfaces post-load WS refresh errors while keeping curves visible.
    let failFallback = false;
    const fbEl = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      makeMockHass({
        states: {
          "binary_sensor.living_connectivity": { state: "on" },
          "sensor.living_mode": { state: "automatic" },
        },
        callWS: async () => {
          if (failFallback) throw new Error("Fallback poll failed");
          return sampleSettings({
            entities: {
              connectivity: "binary_sensor.living_connectivity",
              operation_mode: "sensor.living_mode",
            },
          });
        },
      }),
    );
    await vi.waitFor(() => {
      expect(fbEl.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(2);
    });
    failFallback = true;
    fbEl.hass = {
      ...fbEl.hass,
      states: {
        "binary_sensor.living_connectivity": { state: "off" },
        "sensor.living_mode": { state: "automatic" },
      },
    };
    await vi.waitFor(() => {
      expect(fbEl.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Fallback poll failed",
      );
    });
    expect(fbEl.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(2);
  });

  it("expires optimistic applied values after 20s and re-arms expiry across disconnect/reconnect", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(TEST_NOW_MS);

    const { hass } = makeSubHass(sampleSettings());
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;

    const humStart = getNumInput(el, 0);
    expect(humStart.value).toBe("60");
    await commitInput(el, humStart, "72");
    getSaveBtn(el).click();
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;
    expect(humStart.value).toBe("72");

    // After 20s with no WS confirmation, optimistic override expires back to live 60.
    await vi.advanceTimersByTimeAsync(20_100);
    await el.updateComplete;
    expect(humStart.value).toBe("60");

    // Detach before expiry, advance 10s, reconnect -> still 72, then expires after remaining 10s.
    await commitInput(el, humStart, "72");
    getSaveBtn(el).click();
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;
    expect(humStart.value).toBe("72");

    el.remove();
    await vi.advanceTimersByTimeAsync(10_000);
    document.body.appendChild(el);
    await el.updateComplete;
    expect(humStart.value).toBe("72");
    await vi.advanceTimersByTimeAsync(10_100);
    await el.updateComplete;
    expect(humStart.value).toBe("60");

    // Detach and advance >= 20s -> reconnect immediately prunes expired optimistic value.
    await commitInput(el, humStart, "76");
    getSaveBtn(el).click();
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;
    expect(humStart.value).toBe("76");
    el.remove();
    await vi.advanceTimersByTimeAsync(25_000);
    document.body.appendChild(el);
    await el.updateComplete;
    expect(humStart.value).toBe("60");
  });

  it("avoids false warning toasts from pre-existing write failures and resets transient state on unit_key change, offline, or not-found", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(TEST_NOW_MS);

    const { hass, push } = makeSubHass(sampleSettings());
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;

    // co2_min_level starts with pre-existing write_status="failed". Saving it before a new push
    // arrives must NOT misreport the stale pre-save failure as a readback warning.
    const co2Min = getNumInput(el, 4);
    await commitInput(el, co2Min, "40");
    getSaveBtn(el).click();
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;

    const toast = document.getElementById("mv-fallback-toast");
    expect(toast?.classList.contains("is-success")).toBe(true);
    expect(toast?.textContent).toBe("Sent 1 setting to unit");
    expect(co2Min.value).toBe("40");

    // Backend switching unit_key clears stale drafts & applied overrides cleanly.
    await commitInput(el, co2Min, "60");
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    push(sampleSettings({ unit_key: "slave_3", name: "Bedroom" }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(requireEl(el, ".us-unit-name").textContent).toBe("Bedroom");

    // Offline push clears optimistic applied values so unavailable state is never masked.
    const humStart = getNumInput(el, 0);
    await commitInput(el, humStart, "74");
    getSaveBtn(el).click();
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;
    expect(humStart.value).toBe("74");

    const offlinePayload = sampleSettings({ unit_key: "slave_3", available: false });
    offlinePayload.humidity_settings[0] = { ...offlinePayload.humidity_settings[0], value: null };
    push(offlinePayload);
    await el.updateComplete;
    expect(humStart.value).toBe("");

    // Pushing found: false resets tracked unit cleanly.
    push(sampleSettings({ found: false }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
  });

  it("supports Enter/Escape keyboard editing, flushes pending raw edits on save, exposes aria-busy, and restores focus", async () => {
    let pendingSave = createDeferred<void>();
    let failWrite = false;
    const callService = mockCallService(() => {
      if (failWrite) {
        return Promise.reject(new Error("Gateway timeout"));
      }
      return pendingSave.promise;
    });

    const { hass, push } = makeSubHass(sampleSettings(), { callService });
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(el)).toHaveLength(6);
    });

    const humStart = getNumInput(el, 0);
    const co2Start = getNumInput(el, 3);

    // Idle blur without prior typing is a clean no-op.
    humStart.dispatchEvent(new Event("blur"));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    // Pressing Enter commits raw typing immediately without requiring blur.
    await typeInput(el, humStart, "68");
    humStart.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await el.updateComplete;
    expect(requireEl(el, ".mv-confirm-bar").textContent).toContain("1 unsaved change");

    // Pressing Escape while actively typing cancels only the raw keystroke and restores the draft (68).
    await typeInput(el, humStart, "99");
    const cancelEv = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    humStart.dispatchEvent(cancelEv);
    await el.updateComplete;
    expect(cancelEv.defaultPrevented).toBe(true);
    expect(humStart.value).toBe("68");

    // Pressing Escape with modifiers or when not actively typing leaves event unhandled.
    humStart.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }),
    );
    const passthroughEv = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    humStart.dispatchEvent(passthroughEv);
    expect(passthroughEv.defaultPrevented).toBe(false);

    // Uncommitted raw text reverting back to live baseline clears dirtyKeys cleanly with zero writes.
    await typeInput(el, humStart, "60");
    getSaveBtn(el).click();
    await el.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    // Uncommitted out-of-range raw text blocks Save instead of being silently ignored.
    await commitInput(el, humStart, "68");
    await typeInput(el, co2Start, "2500");
    getSaveBtn(el).click();
    await el.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(requireEl(el, '[role="alert"]').textContent).toContain("between 500 and 1,200\u00a0ppm");

    // Discard clears drafts and restores focus to an expanded disclosure button.
    const discardBtn = getDiscardBtn(el);
    discardBtn.focus();
    discardBtn.click();
    await el.updateComplete;
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(el.shadowRoot?.activeElement?.classList.contains("us-disclosure-btn")).toBe(true);

    // In-flight save sets aria-busy, exposes polite live summary, disables controls, and ignores late input/change events.
    await commitInput(el, humStart, "66");
    // Uncommitted empty raw text on another input is ignored during flush without blocking the valid save.
    await typeInput(el, co2Start, "   ");
    const saveBtn = getSaveBtn(el);
    saveBtn.click();
    await el.updateComplete;
    expect(saveBtn.getAttribute("aria-busy")).toBe("true");
    expect(getDiscardBtn(el).disabled).toBe(true);
    expect(el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-step-btn")[1]?.disabled).toBe(
      true,
    );
    const summaryEl = requireEl(el, ".us-save-summary");
    expect(summaryEl.getAttribute("role")).toBe("status");
    expect(summaryEl.getAttribute("aria-live")).toBe("polite");
    expect(summaryEl.textContent).toContain("Saving 0/1");

    // Late input / change events dispatched while saving are ignored.
    humStart.value = "70";
    humStart.dispatchEvent(new Event("input", { bubbles: true }));
    humStart.dispatchEvent(new Event("change", { bubbles: true }));
    pendingSave.resolve();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    });

    // Dismissing action error restores focus cleanly to the Save button.
    failWrite = true;
    pendingSave = createDeferred<void>();
    await commitInput(el, humStart, "71");
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    const closeErrBtn = requireEl<HTMLButtonElement>(el, 'button[aria-label="Close"]');
    closeErrBtn.focus();
    closeErrBtn.click();
    await el.updateComplete;
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
    expect(el.shadowRoot?.activeElement?.classList.contains("mv-btn-tonal")).toBe(true);

    // If a WS push matches the failed draft while the error box is open, Retry hides and Close focuses a disclosure button.
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box .mv-retry-btn")).not.toBeNull();
    });
    const synced = sampleSettings();
    synced.humidity_settings[0] = { ...synced.humidity_settings[0], value: 71 };
    push(synced);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(el.shadowRoot?.querySelectorAll(".mv-error-box .mv-retry-btn")).toHaveLength(1);
    requireEl<HTMLButtonElement>(el, 'button[aria-label="Close"]').click();
    await el.updateComplete;
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
    expect(el.shadowRoot?.activeElement?.classList.contains("us-disclosure-btn")).toBe(true);

    // Pressing Escape while typing into a field with null live value resets the input back to "".
    const nullCo2Start = sampleSettings();
    nullCo2Start.co2_settings[0] = { ...nullCo2Start.co2_settings[0], value: null };
    push(nullCo2Start);
    await el.updateComplete;
    await typeInput(el, co2Start, "950");
    co2Start.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await el.updateComplete;
    expect(co2Start.value).toBe("");
  });

  it("provides accessible tooltips, scoped German form ARIA, locale SVG labels, entity drill-downs, and dynamic card size", async () => {
    const moreInfo = captureEvents<{ entityId?: string }>(window, "hass-more-info");
    const payload = sampleSettings({
      language: "de",
      name: "Wohnzimmer",
      operation_mode: "manual",
      entities: {
        humidity_extract_air: "sensor.living_humidity",
        co2_extract_air: "sensor.living_co2",
      },
    });
    payload.humidity_settings[1] = {
      ...payload.humidity_settings[1],
      write_status: "pending",
      write_status_detail: "Queued",
    };
    payload.co2_settings[2] = {
      ...payload.co2_settings[2],
      write_status: "confirmed",
      write_status_detail: "Verified",
    };

    const el = mountSettingsCard();
    expect(el.getCardSize()).toBe(3);
    el.setConfig({ unit: "slave_2", language: "de" });
    el.hass = makeMockHass({ language: "de", callWS: async () => payload });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(3);
    });
    expect(el.getCardSize()).toBe(3);

    // Expand both curves via their disclosure buttons.
    getDisclosureBtn(el, "curve", "humidity").click();
    await el.updateComplete;
    expect(el.getCardSize()).toBe(5);
    getDisclosureBtn(el, "curve", "co2").click();
    await el.updateComplete;
    expect(el.getCardSize()).toBe(6);

    // Header displays unit room name alongside profile badge, and manual hint avoids spatial "oben".
    expect(requireEl(el, ".us-unit-name").textContent).toBe("Wohnzimmer");
    expect(
      requireEl(el, ".mv-card-header .mv-chip:not(.us-unit-name):not(.us-mode-chip)").textContent,
    ).toBe("M-WRG-II (-FC)");
    const hintText = requireEl(el, ".mv-alert-row.sev-info").textContent ?? "";
    expect(hintText.toLowerCase()).not.toContain("oben");

    // SVG uses --mv-co2-color, no inline fill on .us-svg-level, German % spacing,
    // and no fabricated heuristic ramp-end axis ticks ("78 %" / "1100").
    const svgs = Array.from(el.shadowRoot?.querySelectorAll("svg.us-curve-svg") ?? []);
    const humSvgText = svgs[0]?.textContent ?? "";
    const co2SvgText = svgs[1]?.textContent ?? "";
    expect(humSvgText).toContain("60\u00a0%");
    expect(humSvgText).toContain("100\u00a0%");
    expect(humSvgText).not.toContain("78\u00a0%");
    expect(co2SvgText).not.toContain("1100");
    for (const levelText of Array.from(el.shadowRoot?.querySelectorAll(".us-svg-level") ?? [])) {
      expect(levelText.getAttribute("fill")).toBeNull();
    }
    const co2Section = el.shadowRoot?.querySelectorAll<HTMLElement>(".us-section")[1];
    expect(co2Section?.getAttribute("style")).toContain("--mv-co2-color");

    // Actionable/detailed write tags use <mv-tooltip>; detail-free confirmed/pending use role="img".
    const tips = Array.from(
      el.shadowRoot?.querySelectorAll<MeltemTooltip>("mv-tooltip.us-write-tip") ?? [],
    );
    expect(tips.length).toBeGreaterThanOrEqual(4);
    const mismatchTip = tips.find((t) => t.text.includes("Readback 790"));
    expect(mismatchTip).toBeDefined();
    const confirmedImg = requireEl(el, '.us-write-tag.is-confirmed[role="img"]');
    expect(confirmedImg.getAttribute("aria-label")).toContain("Feuchte-Regelkurve: Startpunkt");

    // All 6 inputs have distinct scoped aria-labels, groups have role="group",
    // invalid inputs wire aria-invalid + aria-describedby to foot hint and alert id.
    const inputs = getNumInputs(el);
    const labels = inputs.map((i) => i.getAttribute("aria-label"));
    expect(new Set(labels).size).toBe(6);
    expect(labels[0]).toBe("Feuchte-Regelkurve: Startpunkt");
    expect(labels[3]).toBe("CO₂-Regelkurve: Startpunkt");
    expect(el.shadowRoot?.querySelectorAll('.us-field[role="group"]')).toHaveLength(6);

    await commitInput(el, inputs[0], "95");
    expect(inputs[0].getAttribute("aria-invalid")).toBe("true");
    const describedIds = (inputs[0].getAttribute("aria-describedby") ?? "").split(/\s+/);
    expect(describedIds).toHaveLength(2);
    for (const id of describedIds) {
      expect(el.shadowRoot?.getElementById(id)).not.toBeNull();
    }
    expect(requireEl(el, '[role="alert"]').textContent).toContain(
      "zwischen 40 und 80\u00a0% liegen.",
    );

    // External input disclosure links aria-controls only while expanded.
    const discBtn = getDisclosureBtn(el, "section", "external_input");
    expect(discBtn.getAttribute("aria-controls")).toBeNull();
    discBtn.click();
    await el.updateComplete;
    const controlsId = discBtn.getAttribute("aria-controls") ?? "";
    expect(controlsId).toBeTruthy();
    expect(el.shadowRoot?.getElementById(controlsId)).not.toBeNull();

    // Dynamic getCardSize reacts to curves and disclosure expansion.
    expect(el.getCardSize()).toBe(7); // 2 expanded curves + expanded external input
    discBtn.click();
    await el.updateComplete;
    expect(el.getCardSize()).toBe(6); // 2 expanded curves + collapsed external input

    // Clicking field label button and live sensor chip dispatches hass-more-info.
    requireEl<HTMLButtonElement>(el, ".us-field-label-btn").click();
    requireEl<HTMLButtonElement>(el, ".us-live-chip").click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "number.living_humidity_start",
      "sensor.living_humidity",
    ]);
  });

  it("respects header badge flags, resets drafts on device_id target switches, and assigns unique gradient IDs across cards", async () => {
    // 1) Plain unit (0 curves) reports compact card size 3 and toggles unit/profile badge flags.
    const plainEl = mountSettingsCard(
      { unit: "slave_3", show_profile_badge: false, language: "en" },
      makeMockHass({
        callWS: async () =>
          sampleSettings({
            name: "Hallway",
            supports_humidity_control: false,
            supports_co2_control: false,
            humidity_settings: [],
            co2_settings: [],
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(plainEl.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
    expect(plainEl.getCardSize()).toBe(3);
    expect(requireEl(plainEl, ".us-unit-name").textContent).toBe("Hallway");
    expect(
      plainEl.shadowRoot?.querySelector(".mv-card-header .mv-chip:not(.us-unit-name)"),
    ).toBeNull();

    plainEl.setConfig({
      unit: "slave_3",
      show_unit_badge: false,
      show_profile_badge: false,
      language: "en",
    });
    await plainEl.updateComplete;
    expect(plainEl.shadowRoot?.querySelector(".us-unit-name")).toBeNull();
    expect(plainEl.shadowRoot?.querySelector(".us-header-meta")).toBeNull();

    plainEl.setConfig({
      unit: "slave_3",
      show_unit_badge: false,
      show_profile_badge: true,
      language: "en",
    });
    await plainEl.updateComplete;
    expect(plainEl.shadowRoot?.querySelector(".us-unit-name")).toBeNull();
    expect(requireEl(plainEl, ".us-header-meta").textContent).toContain("M-WRG-II (-FC)");
    plainEl.remove();

    // 2) Switching unit via device_id resets dirty draft cleanly and uses singular unsaved-change text.
    const switchEl = mountSettingsCard(
      { unit: "dev_living", default_expand_curves: true, language: "en" },
      makeMockHass({
        callWS: async (msg) =>
          msg.unit === "dev_bedroom"
            ? sampleSettings({ unit_key: "slave_3", name: "Bedroom" })
            : sampleSettings({ unit_key: "slave_2", name: "Living" }),
      }),
    );
    await vi.waitFor(() => {
      expect(getNumInputs(switchEl).length).toBeGreaterThan(0);
    });
    await commitInput(switchEl, getNumInput(switchEl, 0), "68");
    const confirmText = requireEl(switchEl, ".mv-confirm-bar").textContent ?? "";
    expect(confirmText).toContain("1 unsaved change");
    expect(confirmText).not.toContain("change(s)");
    switchEl.setConfig({ unit: "dev_bedroom", default_expand_curves: true, language: "en" });
    await vi.waitFor(() => {
      expect(switchEl.shadowRoot?.querySelector(".us-unit-name")?.textContent).toBe("Bedroom");
    });
    expect(switchEl.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    switchEl.remove();

    // 3) Multiple cards on the same dashboard receive distinct SVG linearGradient IDs.
    const payload = sampleSettings();
    const cardA = mountSettingsCard(
      { unit: "slave_2", default_expand_curves: true },
      makeMockHass({ callWS: async () => payload }),
    );
    const cardB = mountSettingsCard(
      { unit: "slave_3", default_expand_curves: true },
      makeMockHass({ callWS: async () => payload }),
    );
    await vi.waitFor(() => {
      expect(cardA.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(2);
      expect(cardB.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(2);
    });

    const svgs = [
      ...Array.from(cardA.shadowRoot?.querySelectorAll("svg.us-curve-svg") ?? []),
      ...Array.from(cardB.shadowRoot?.querySelectorAll("svg.us-curve-svg") ?? []),
    ];
    const gradIds = svgs.map((svgEl) => {
      const grad = svgEl.querySelector("linearGradient");
      const id = grad?.getAttribute("id") ?? "";
      const areaPath = svgEl.querySelector('path[fill^="url(#"]');
      expect(id).toBeTruthy();
      expect(areaPath?.getAttribute("fill")).toBe(`url(#${id})`);
      return id;
    });
    expect(new Set(gradIds).size).toBe(4);
  });

  it("guards display-only setConfig updates, normalizes malformed config, exposes metadata, and falls back to data.language", async () => {
    expect(MeltemUnitSettingsCard.getStubConfig()).toMatchObject({
      type: "custom:meltem-unit-settings-card",
      show_header: true,
    });
    expect(MeltemUnitSettingsCard.getConfigForm()).toHaveProperty("schema");

    const callWS = mockCallWS(async () => sampleSettings({ language: "de" }));
    const hass = makeMockHass({ language: "", callWS });
    const el = mountSettingsCard(
      { type: "custom:meltem-unit-settings-card", unit: "slave_2" },
      hass,
    );
    expect(el.hass).toBe(hass);
    expect(el.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector("h2.mv-card-title")).not.toBeNull();
    });
    // Falls back to payload data.language ("de") when config.language and hass.language are empty.
    expect(requireEl(el, "h2.mv-card-title").textContent).toContain(
      "Sensorregelung & Steuereingang",
    );
    expect(callWS).toHaveBeenCalledTimes(1);

    // Display-only config updates re-render without spamming WebSocket refetches.
    el.setConfig({ unit: "slave_2", show_header: false, show_unit_badge: false });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(callWS).toHaveBeenCalledTimes(1);

    el.setConfig({ unit: "slave_2", show_header: true, default_expand_curves: true });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll(".us-curve-svg")).toHaveLength(2);
    expect(callWS).toHaveBeenCalledTimes(1);

    // Changing language triggers a fresh WS fetch with the updated language parameter.
    el.setConfig({ unit: "slave_2", language: "de", default_expand_curves: true });
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledTimes(2);
    });
    expect(callWS.mock.calls[1]?.[0]).toMatchObject({ language: "de", unit: "slave_2" });

    // Malformed configs (null, array, wrong field types) normalize cleanly to safe defaults.
    el.setConfig(null);
    el.setConfig([] as unknown as UnitSettingsCardConfig);
    el.setConfig({
      show_header: "false" as unknown as boolean,
      show_unit_badge: 1 as unknown as boolean,
      show_profile_badge: "no" as unknown as boolean,
      default_expand_curves: "yes" as unknown as boolean,
      language: "   ",
    });
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledTimes(3);
      expect(el.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
      expect(el.shadowRoot?.querySelectorAll(".us-curve-svg")).toHaveLength(0);
    });
    expect(el.shadowRoot?.querySelector(".us-unit-name")).not.toBeNull();
    expect(
      el.shadowRoot?.querySelector(
        ".mv-card-header .mv-chip:not(.us-unit-name):not(.us-mode-chip)",
      ),
    ).not.toBeNull();

    // Detaching hass resets the getter to undefined cleanly.
    el.hass = null;
    expect(el.hass).toBeUndefined();
  });

  it("enforces writability parity, safe device URLs, non-finite live guards, DIN 5008 CO2 grouping, and write tag variants", async () => {
    const payload = sampleSettings({
      language: "de",
      device_url: "javascript:alert(1)",
      humidity_extract_air: Number.NaN,
      co2_extract_air: Number.POSITIVE_INFINITY,
      external_input_enabled: true,
      external_input_settings: [
        makeSettingField({
          key: "external_input_level",
          entity_id: "   ",
          enabled: true,
          value: 40,
          min_value: 10,
        }),
        makeSettingField({
          key: "custom_extra_setting",
          entity_id: "number.living_custom_extra",
          enabled: true,
          value: 12,
          min_value: 0,
          max_value: 100,
          step: 1,
        }),
      ],
    });
    // Null max partner disables min field so user cannot enter an unsaveable dead-end.
    payload.humidity_settings[2] = { ...payload.humidity_settings[2], value: null };
    payload.co2_settings[0] = {
      ...payload.co2_settings[0],
      value: 1080,
      write_status: "unverifiable",
      write_status_detail: "   ",
    };
    payload.co2_settings[2] = {
      ...payload.co2_settings[2],
      write_status: "superseded",
      write_status_detail: "Replaced",
    };

    const { hass, push } = makeSubHass(payload);
    const el = mountSettingsCard(
      { unit: "slave_2", language: "de", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(el).length).toBeGreaterThanOrEqual(6);
    });

    // Non-finite live readings never render "NaN ppm" or "Now: —" badges.
    expect(el.shadowRoot?.querySelector(".us-curve-plot-head")).toBeNull();
    expect(el.shadowRoot?.textContent).not.toContain("NaN");

    // German CO2 summary & range footer use DIN 5008 thousand grouping (1.080 ppm, 500–1.200 ppm).
    expect(
      getDisclosureBtn(el, "curve", "co2").querySelector(".us-disclosure-sub")?.textContent,
    ).toContain("1.080\u00a0ppm");
    expect(el.shadowRoot?.textContent).toContain("500–1.200\u00a0ppm");

    // Humidity min is disabled while its max partner is null; max itself remains enabled.
    expect(getNumInput(el, 1).disabled).toBe(true);
    expect(getNumInput(el, 2).disabled).toBe(false);

    // Unverifiable renders info tooltip; superseded renders no write tag.
    expect(el.shadowRoot?.querySelector("mv-tooltip.us-write-tip.is-pending")).not.toBeNull();
    expect(el.shadowRoot?.textContent).not.toContain("Replaced");

    // Expand external input: blank entity_id renders static <span> label & disabled input; unsafe device_url renders no link.
    getDisclosureBtn(el, "section", "external_input").click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-field-label")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".us-optin-box a")).toBeNull();

    // Offline unit with enabled external input suppresses misleading "Waiting for readback" empty state.
    push(
      sampleSettings({
        language: "en",
        available: false,
        device_url: null,
        external_input_enabled: true,
        external_input_settings: [
          makeSettingField({
            key: "external_input_level",
            entity_id: "number.living_ext_level",
            enabled: true,
            value: null,
            min_value: 10,
          }),
        ],
      }),
    );
    await el.updateComplete;
    expect(el.shadowRoot?.textContent).not.toContain("Waiting for readback");
    expect(el.shadowRoot?.querySelector(".us-optin-box a")).toBeNull();

    // Inconsistent external_input_enabled=true with zero enabled fields falls back to opt-in hint cleanly.
    push(
      sampleSettings({
        language: "en",
        device_url: "https://evil.example/config",
        external_input_enabled: true,
        external_input_settings: [
          makeSettingField({ key: "external_input_level", enabled: false, value: null }),
        ],
      }),
    );
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-optin-box")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".us-optin-box a")).toBeNull();
  });
});

describe("renderControlCurveSvg", () => {
  function renderSvg(opts: ControlCurveSvgOptions): SVGSVGElement {
    const host = document.createElement("div");
    render(renderControlCurveSvg(opts), host);
    const svgEl = host.querySelector("svg");
    if (!svgEl) throw new Error("Expected SVG element to render");
    return svgEl;
  }

  it("formats DIN 5008 percentages and locale-grouped ppm labels, preserves direction LTR, and guards accessibility", () => {
    const humSvg = renderSvg({
      kind: "humidity",
      geom: buildControlCurveGeometry("humidity", 60, 20, 80, 68),
      startVal: 60,
      accent: "var(--mv-supply-color, #0288d1)",
      gradId: "us10-humidity-grad",
      liveStroke: "var(--warning-color, #f59e0b)",
      ariaLabel: "Humidity control curve",
      lang: "de",
    });
    expect(humSvg.getAttribute("direction")).toBe("ltr");
    expect(humSvg.getAttribute("role")).toBe("img");
    expect(humSvg.getAttribute("aria-label")).toBe("Humidity control curve");
    expect(humSvg.getAttribute("aria-hidden")).toBeNull();
    expect(humSvg.querySelector("g")?.getAttribute("aria-hidden")).toBe("true");
    expect(humSvg.querySelector(".us-svg-trigger")?.textContent?.trim()).toBe("60\u00a0%");
    const humLabels = Array.from(humSvg.querySelectorAll(".us-svg-label")).map((el) =>
      el.textContent?.trim(),
    );
    expect(humLabels).toEqual(["0\u00a0%", "50\u00a0%", "100\u00a0%", "35\u00a0%", "95\u00a0%"]);
    const humLevels = Array.from(humSvg.querySelectorAll(".us-svg-level")).map((el) =>
      el.textContent?.trim(),
    );
    expect(humLevels).toEqual(["80\u00a0%", "20\u00a0%"]);
    const curvePath = humSvg.querySelector('path[fill="none"]');
    expect(curvePath?.getAttribute("stroke")).toContain("color-mix");
    expect(humSvg.querySelector("circle")?.getAttribute("stroke")).toContain("--mv-surface-card");
    expect(humSvg.querySelector("polygon")?.getAttribute("stroke")).toContain("--mv-surface-card");

    const co2En = renderSvg({
      kind: "co2",
      geom: buildControlCurveGeometry("co2", 1000, 20, 80, 750),
      startVal: 1000,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "us10-co2-grad",
      liveStroke: "var(--mv-outdoor-color, #26a69a)",
      ariaLabel: "CO2 curve",
      lang: "en",
    });
    expect(co2En.querySelector(".us-svg-trigger")?.textContent?.trim()).toBe("1,000\u00a0ppm");
    const co2EnLabels = Array.from(co2En.querySelectorAll(".us-svg-label")).map((el) =>
      el.textContent?.trim(),
    );
    expect(co2EnLabels).toEqual(["0%", "50%", "100%", "400", "1,600\u00a0ppm"]);

    const co2De = renderSvg({
      kind: "co2",
      geom: buildControlCurveGeometry("co2", 800, 30, 80, null),
      startVal: 800,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "us10-co2-de",
      liveStroke: "var(--mv-outdoor-color, #26a69a)",
      ariaLabel: "   ",
      lang: "de",
    });
    expect(co2De.getAttribute("role")).toBeNull();
    expect(co2De.getAttribute("aria-label")).toBeNull();
    expect(co2De.getAttribute("aria-hidden")).toBe("true");
    const co2DeLabels = Array.from(co2De.querySelectorAll(".us-svg-label")).map((el) =>
      el.textContent?.trim(),
    );
    expect(co2DeLabels).toEqual(["0\u00a0%", "50\u00a0%", "100\u00a0%", "400", "1.600\u00a0ppm"]);
    expect(co2De.querySelector("circle")).toBeNull();
  });

  it("clamps axis labels at boundaries, avoids overlap at start === rampEnd and loPct === hiPct, and sanitizes IDs", () => {
    // Left boundary (400 ppm): trigger anchors "start" at padLeft, min axis label hidden, max stays visible.
    const co2Left = renderSvg({
      kind: "co2",
      geom: buildControlCurveGeometry("co2", 400, 50, 50, 350),
      startVal: 400,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "123 invalid#id)",
      liveStroke: "var(--mv-outdoor-color, #26a69a)",
      ariaLabel: "CO2 at min boundary",
      lang: "en",
    });
    const leftGradId = co2Left.querySelector("linearGradient")?.getAttribute("id") ?? "";
    expect(leftGradId).toBe("us-123-invalid-id");
    expect(co2Left.querySelector('path[fill^="url(#"]')?.getAttribute("fill")).toBe(
      `url(#${leftGradId})`,
    );
    const leftTrigger = co2Left.querySelector(".us-svg-trigger");
    expect(leftTrigger?.getAttribute("x")).toBe("44.0");
    expect(leftTrigger?.getAttribute("text-anchor")).toBe("start");
    const leftAxisTexts = Array.from(co2Left.querySelectorAll(".us-svg-label")).map((el) =>
      el.textContent?.trim(),
    );
    expect(leftAxisTexts).not.toContain("400");
    expect(leftAxisTexts).toContain("1,600\u00a0ppm");
    // loPct === hiPct collapses to a single right-side level label.
    expect(co2Left.querySelectorAll(".us-svg-level")).toHaveLength(1);
    expect(co2Left.querySelector(".us-svg-level")?.textContent?.trim()).toBe("50%");

    // Right boundary (start === rampEnd at 1600 ppm): trigger anchors "end" at plotRight, max axis hidden.
    const co2Right = renderSvg({
      kind: "co2",
      geom: buildControlCurveGeometry("co2", 1600, 20, 80, 1700),
      startVal: 1600,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "   ",
      liveStroke: "var(--warning-color, #f59e0b)",
      ariaLabel: "CO2 at max boundary",
      lang: "en",
    });
    const rightGradId = co2Right.querySelector("linearGradient")?.getAttribute("id") ?? "";
    expect(rightGradId).toMatch(/^us-curve-co2-\d+$/);
    const rightTrigger = co2Right.querySelector(".us-svg-trigger");
    expect(rightTrigger?.getAttribute("x")).toBe("254.0");
    expect(rightTrigger?.getAttribute("text-anchor")).toBe("end");
    const rightAxisTexts = Array.from(co2Right.querySelectorAll(".us-svg-label")).map((el) =>
      el.textContent?.trim(),
    );
    expect(rightAxisTexts).toContain("400");
    expect(rightAxisTexts).not.toContain("1,600\u00a0ppm");

    // Near-right CO2 1,080 ppm hides 1,600 ppm so wide trigger & max labels never collide.
    const co2NearRight = renderSvg({
      kind: "co2",
      geom: buildControlCurveGeometry("co2", 1080, 20, 80, 1080),
      startVal: 1080,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "###",
      liveStroke: "var(--warning-color, #f59e0b)",
      ariaLabel: "CO2 near max",
      lang: "en",
    });
    const nearRightGradId = co2NearRight.querySelector("linearGradient")?.getAttribute("id") ?? "";
    expect(nearRightGradId).not.toBe(rightGradId);
    expect(
      Array.from(co2NearRight.querySelectorAll(".us-svg-label")).map((el) =>
        el.textContent?.trim(),
      ),
    ).not.toContain("1,600\u00a0ppm");

    // Extremely wide invalid draft label centers in plot and hides both min and max axis ticks.
    const oversized = renderSvg({
      kind: "co2",
      geom: buildControlCurveGeometry("co2", 1e21, 20, 80, null),
      startVal: 1e21,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "us-oversized",
      liveStroke: "var(--warning-color, #f59e0b)",
      ariaLabel: "Oversized draft",
      lang: "fr",
    });
    expect(oversized.querySelector(".us-svg-trigger")?.getAttribute("x")).toBe("149.0");
    expect(oversized.querySelector(".us-svg-trigger")?.getAttribute("text-anchor")).toBe("middle");
    expect(oversized.querySelectorAll(".us-svg-label")).toHaveLength(3);
  });

  it("guards null, non-finite, and out-of-bounds live readings and start values cleanly", () => {
    const baseGeom = buildControlCurveGeometry("co2", null, 20, 80, null);
    const nanLiveSvg = renderSvg({
      kind: "co2",
      geom: { ...baseGeom, liveX: Number.NaN, liveY: 50 },
      startVal: Number.NaN,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "us-nan-live",
      liveStroke: "var(--warning-color, #f59e0b)",
      ariaLabel: "Non-finite live",
      lang: "en",
    });
    expect(nanLiveSvg.querySelector(".us-svg-trigger")?.textContent?.trim()).toBe("—");
    expect(nanLiveSvg.querySelector("circle")).toBeNull();
    expect(nanLiveSvg.innerHTML).not.toContain("NaN");

    const infLiveYSvg = renderSvg({
      kind: "humidity",
      geom: { ...baseGeom, liveX: 120, liveY: Number.POSITIVE_INFINITY },
      startVal: null,
      accent: "var(--mv-supply-color, #0288d1)",
      gradId: "us-inf-live-y",
      liveStroke: "var(--warning-color, #f59e0b)",
      ariaLabel: "Non-finite live Y",
      lang: "en",
    });
    expect(infLiveYSvg.querySelector(".us-svg-trigger")?.textContent?.trim()).toBe("—");
    expect(infLiveYSvg.querySelector("circle")).toBeNull();

    // Synthetic out-of-bounds live coordinates clamp cleanly inside the plot rectangle.
    const clampedLiveSvg = renderSvg({
      kind: "humidity",
      geom: { ...baseGeom, liveX: -20, liveY: 500 },
      startVal: 60,
      accent: "var(--mv-supply-color, #0288d1)",
      gradId: "us-clamped-live",
      liveStroke: "var(--mv-outdoor-color, #26a69a)",
      ariaLabel: "Clamped live",
      lang: "en",
    });
    const dot = clampedLiveSvg.querySelector("circle");
    expect(dot?.getAttribute("cx")).toBe("44.0");
    expect(dot?.getAttribute("cy")).toBe("104.0");
  });
});
