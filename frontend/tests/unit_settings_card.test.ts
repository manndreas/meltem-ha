import { describe, expect, it, vi } from "vitest";

import { isTerminalWriteIssue } from "../src/cards/shared.ts";
import { MeltemUnitSettingsCard } from "../src/cards/unit_settings/unit-settings-card.ts";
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
  validateSettingDrafts,
} from "../src/cards/unit_settings/unit-settings-logic.ts";
import type { UnitSettingsPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import { makeSettingField, makeUnitSettingsPayload as sampleSettings } from "./helpers/fixtures.ts";
import { captureEvents, makeMockHass, makeSubHass, mountCard } from "./helpers/hass.ts";

defineElementOnce("mv-test-unit-settings-card", MeltemUnitSettingsCard);

describe("unit settings pure logic", () => {
  it("steps, normalizes, validates min <= max and ranges, and orders sequential writes safely", () => {
    const payload = sampleSettings();
    const minField = payload.humidity_settings[1];
    expect(effectiveSettingValue(minField, {})).toBe(20);
    expect(effectiveSettingValue(minField, { humidity_min_level: 30 })).toBe(30);
    expect(stepSettingValue(minField, 20, 1)).toBe(30);
    expect(stepSettingValue(minField, 0, -1)).toBe(0);
    expect(stepSettingValue(minField, null, 1)).toBe(10);
    expect(normalizeSettingInput(minField, 34)).toBe(30);
    expect(normalizeSettingInput(payload.humidity_settings[0], 55.6)).toBe(56);

    expect(percentToApproxAirflow(50, 97)).toBe(49);
    expect(percentToApproxAirflow(null, 100)).toBeNull();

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

    // Raising both min and max above live max (50 -> 60..80) MUST write max BEFORE min!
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

    // Lowering both min and max below live min (30..80 -> 10..20) MUST write min BEFORE max!
    const lowerWrites = buildOrderedSettingWrites(payload, {
      co2_min_level: 10,
      co2_max_level: 20,
    });
    expect(lowerWrites.map((w) => w.key)).toEqual(["co2_min_level", "co2_max_level"]);
    expect(buildOrderedSettingWrites(payload, {})).toEqual([]);

    // Offline, unavailable control group, or unknown min/max partner blocks writes safely.
    expect(isTerminalWriteIssue("mismatch")).toBe(true);
    expect(isTerminalWriteIssue("unconfirmed")).toBe(true);
    expect(isTerminalWriteIssue("failed")).toBe(true);
    expect(isTerminalWriteIssue("confirmed")).toBe(false);
    expect(isTerminalWriteIssue(null)).toBe(false);

    expect(isCurveModeActive("humidity", "automatic")).toBe(true);
    expect(isCurveModeActive("co2", "automatic")).toBe(true);
    expect(isCurveModeActive("humidity", "humidity_control")).toBe(true);
    expect(isCurveModeActive("co2", "humidity_control")).toBe(false);
    expect(isCurveModeActive("co2", "co2_control")).toBe(true);
    expect(isCurveModeActive("humidity", "co2_control")).toBe(false);
    expect(isCurveModeActive("humidity", "manual")).toBe(false);
    expect(isCurveModeActive("co2", null)).toBe(false);

    const offlinePayload = sampleSettings({ available: false });
    expect(isSettingFieldWritable(offlinePayload, offlinePayload.humidity_settings[0])).toBe(false);
    expect(buildOrderedSettingWrites(offlinePayload, { humidity_starting_point: 55 })).toEqual([]);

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

    const nullPartner = sampleSettings();
    nullPartner.humidity_settings[2] = { ...nullPartner.humidity_settings[2], value: null };
    expect(
      isSettingFieldWritable(nullPartner, nullPartner.humidity_settings[1], {
        humidity_min_level: 70,
      }),
    ).toBe(false);
    expect(buildOrderedSettingWrites(nullPartner, { humidity_min_level: 70 })).toEqual([]);
  });

  it("computes SVG curve geometry for humidity and CO2 with live markers", () => {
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
    expect(clampedGeom.liveActive).toBe(false);
  });
});

describe("MeltemUnitSettingsCard Shadow DOM", () => {
  it("renders curves, validates min <= max, batches sequential writes, and handles partial failures", async () => {
    const payload = sampleSettings();
    let failSecond = false;
    let callCount = 0;
    const callService = vi.fn(async () => {
      callCount += 1;
      if (failSecond && callCount === 2) {
        throw new Error("Modbus bus busy");
      }
    });

    const el = mountCard<MeltemUnitSettingsCard>(
      "mv-test-unit-settings-card",
      { unit: "slave_2", default_expand_curves: true },
      makeMockHass({ callWS: async () => payload, callService }),
    );
    expect(el.getCardSize()).toBe(6);

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-curve-svg")).toHaveLength(2);
    });

    // Raise humidity_min_level to 60 (exceeds max=50) -> validation error disables Save!
    const inputs = Array.from(
      el.shadowRoot?.querySelectorAll(".us-num-input") ?? [],
    ) as HTMLInputElement[];
    inputs[1].value = "60";
    inputs[1].dispatchEvent(new Event("change", { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('[role="alert"]')?.textContent).toContain("cannot exceed");
    const saveBtn = el.shadowRoot?.querySelector(".mv-btn-tonal") as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);

    // Raise humidity_max_level to 80 -> valid! Clicking Save writes max FIRST, then min!
    inputs[2].value = "80";
    inputs[2].dispatchEvent(new Event("change", { bubbles: true }));
    await el.updateComplete;
    expect(saveBtn.disabled).toBe(false);

    failSecond = true;
    saveBtn.click();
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

    // First write cleared from draft; retry writes only the remaining failed field and shows toast!
    failSecond = false;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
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

    // Stepper (+ and -) + Discard clears dirty state cleanly.
    const stepBtns = Array.from(
      el.shadowRoot?.querySelectorAll(".us-step-btn") ?? [],
    ) as HTMLButtonElement[];
    stepBtns[1].click(); // +1 on humidity_starting_point (60 -> 61)
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    stepBtns[0].click(); // -1 returns to 60 -> dirty state cleared automatically
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    // Out-of-range edit + CO2 min > max alert + Discard button.
    const co2Inputs = Array.from(
      el.shadowRoot?.querySelectorAll(".us-num-input") ?? [],
    ) as HTMLInputElement[];
    co2Inputs[0].value = "95"; // humidity_starting_point out of 40..80
    co2Inputs[0].dispatchEvent(new Event("change", { bubbles: true }));
    co2Inputs[4].value = "90"; // co2_min_level > co2_max_level (80)
    co2Inputs[4].dispatchEvent(new Event("change", { bubbles: true }));
    await el.updateComplete;
    const alertText = el.shadowRoot?.querySelector('[role="alert"]')?.textContent ?? "";
    expect(alertText).toContain("between 40 and 80%.");
    expect(alertText).toContain("Humidity control curve: Starting point");
    expect(alertText).toContain("CO₂");
    el.shadowRoot
      ?.querySelector<HTMLButtonElement>(".mv-confirm-actions .mv-btn-secondary")
      ?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(el.hass).not.toBeNull();
  });

  it("renders loading skeleton, unavailable control banner, and prunes applied overrides on push", async () => {
    const sub: { push?: (payload: UnitSettingsPayload) => void } = {};
    const unsub = vi.fn();
    let resolveSub!: () => void;
    const subDone = new Promise<void>((r) => {
      resolveSub = r;
    });
    const el = mountCard<MeltemUnitSettingsCard>(
      "mv-test-unit-settings-card",
      {
        entity: "number.living_humidity_start",
        show_header: false,
        default_expand_curves: true,
      },
      makeMockHass({
        connection: {
          subscribeMessage: vi.fn(async (cb) => {
            sub.push = cb as (p: UnitSettingsPayload) => void;
            resolveSub();
            return unsub;
          }),
        },
        callWS: async () => sampleSettings(),
        callService: async () => {},
      }),
    );
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-skeleton")).not.toBeNull();

    await subDone;
    sub.push?.(sampleSettings({ control_settings_available: false }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(el.shadowRoot?.textContent).toContain("waiting for a fresh readback");

    // Push available payload, save one setting, then push confirmed value to prune _applied.
    sub.push?.(sampleSettings());
    await el.updateComplete;
    const plusBtn = el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-step-btn")[1];
    plusBtn?.click();
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-btn-tonal")?.click();
    await vi.waitFor(() => {
      expect(document.getElementById("mv-fallback-toast")).not.toBeNull();
    });
    const updated = sampleSettings();
    updated.humidity_settings[0].value = 61;
    sub.push?.(updated);
    await el.updateComplete;
    el.remove();
  });

  it("keeps 230V external input opt-in when disabled and editable when enabled on plain units", async () => {
    const nav = captureEvents(window, "location-changed");

    // 1) Disabled external input -> collapsed by default, expanding shows hint + device link
    const el = mountCard<MeltemUnitSettingsCard>(
      "mv-test-unit-settings-card",
      { unit: "slave_2", language: "de" },
      makeMockHass({ language: "de", callWS: async () => sampleSettings() }),
    );
    await vi.waitFor(() => {
      expect(
        el.shadowRoot?.querySelector('.us-disclosure-btn[data-section="external_input"]'),
      ).not.toBeNull();
    });
    expect(el.shadowRoot?.querySelector(".us-disclosure-body")).toBeNull();

    el.shadowRoot
      ?.querySelector<HTMLButtonElement>('.us-disclosure-btn[data-section="external_input"]')
      ?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-optin-box")?.textContent).toContain("deaktiviert");
    el.shadowRoot?.querySelector<HTMLButtonElement>(".us-optin-box button")?.click();
    expect(nav.events).toHaveLength(1);
    el.remove();

    // 2) Plain unit with 1 enabled external-input entity auto-expands external input & shows partial hint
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
    const el2 = mountCard<MeltemUnitSettingsCard>(
      "mv-test-unit-settings-card",
      { unit: "slave_3", language: "en" },
      makeMockHass({ callWS: async () => plainWithExt }),
    );
    await vi.waitFor(() => {
      expect(el2.shadowRoot?.querySelector(".us-disclosure-body")).not.toBeNull();
    });
    expect(el2.shadowRoot?.textContent).toContain("Waiting for readback from the unit");
    expect(el2.shadowRoot?.textContent).toContain("Some external input entities are disabled");
    // External input controls stay disabled while field.value is null (waiting for readback).
    const extInput = el2.shadowRoot?.querySelector<HTMLInputElement>(
      ".us-disclosure-body input.us-num-input",
    );
    expect(extInput?.disabled).toBe(true);

    // Empty / invalid / snapped number input resyncs the DOM input value and allows reverting _applied.
    const callSvc = vi.fn(async () => undefined);
    const { hass: hass3, push: pushSettings } = makeSubHass(sampleSettings(), {
      callService: callSvc,
    });
    const el3 = mountCard<MeltemUnitSettingsCard>(
      "mv-test-unit-settings-card",
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass3,
    );
    await vi.waitFor(() => {
      expect(el3.shadowRoot?.querySelector("input.us-num-input")).not.toBeNull();
    });
    const numInputs = Array.from(
      el3.shadowRoot?.querySelectorAll<HTMLInputElement>("input.us-num-input") ?? [],
    );
    const humMin = numInputs[1]; // step=10, value=20
    humMin.value = "";
    humMin.dispatchEvent(new Event("change"));
    expect(humMin.value).toBe("20");
    humMin.value = "24";
    humMin.dispatchEvent(new Event("change"));
    expect(humMin.value).toBe("20");
    humMin.value = "40";
    humMin.dispatchEvent(new Event("change"));
    await el3.updateComplete;
    el3.shadowRoot?.querySelector<HTMLButtonElement>(".mv-confirm-bar .mv-btn-tonal")?.click();
    await vi.waitFor(() => expect(callSvc).toHaveBeenCalledTimes(1));
    await el3.updateComplete;
    // Can revert back to original 20 even before WS confirms 40.
    humMin.value = "20";
    humMin.dispatchEvent(new Event("change"));
    await el3.updateComplete;
    expect(el3.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    // Terminal error status from WS clears optimistic _applied.
    const failedSettings = sampleSettings();
    failedSettings.humidity_settings[1] = {
      ...failedSettings.humidity_settings[1],
      write_status: "failed",
      write_status_detail: "timeout",
    };
    pushSettings(failedSettings);
    await el3.updateComplete;
    nav.stop();
  });

  it("renders error box and not-found state cleanly", async () => {
    let fail = true;
    const el = mountCard<MeltemUnitSettingsCard>(
      "mv-test-unit-settings-card",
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
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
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
    const el = mountCard<MeltemUnitSettingsCard>(
      "mv-test-unit-settings-card",
      { unit: "slave_2", show_profile_badge: false, language: "en" },
      makeMockHass({ callWS: async () => manualPayload }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(3);
    });

    // Collapsed by default: calm header mode chip shown, bulky info banner suppressed, no SVGs mounted.
    expect(el.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(0);
    expect(el.shadowRoot?.querySelector(".mv-alert-row.sev-info")).toBeNull();
    expect(el.shadowRoot?.querySelector(".us-mode-chip")?.textContent?.trim()).toBe(
      "Inactive · Manual",
    );
    expect(
      el.shadowRoot?.querySelector(
        ".mv-card-header .mv-chip:not(.us-unit-name):not(.us-mode-chip)",
      ),
    ).toBeNull();

    // Collapsed curve rows expose parameter summaries, live readings, and collapsed write-issue indicator.
    const humBtn = el.shadowRoot?.querySelector<HTMLButtonElement>(
      '.us-disclosure-btn[data-curve="humidity"]',
    );
    const co2Btn = el.shadowRoot?.querySelector<HTMLButtonElement>(
      '.us-disclosure-btn[data-curve="co2"]',
    );
    expect(humBtn?.getAttribute("aria-expanded")).toBe("false");
    expect(humBtn?.getAttribute("aria-controls")).toBeNull();
    expect(humBtn?.querySelector(".us-disclosure-sub")?.textContent).toContain("From 60% · 20–50%");
    expect(humBtn?.textContent).toContain("48%");
    expect(co2Btn?.querySelector(".us-disclosure-sub")?.textContent).toContain(
      "From 800\u00a0ppm · 30–80%",
    );
    expect(co2Btn?.textContent).toContain("950\u00a0ppm");
    expect(co2Btn?.querySelector(".us-row-issue-icon.is-error")).not.toBeNull();

    // Expanding humidity curve mounts SVG + steppers, shows manual-mode hint, and sets aria-controls.
    humBtn?.click();
    await el.updateComplete;
    expect(humBtn?.getAttribute("aria-expanded")).toBe("true");
    const humBodyId = humBtn?.getAttribute("aria-controls") ?? "";
    expect(humBodyId).toBeTruthy();
    expect(el.shadowRoot?.getElementById(humBodyId)).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".mv-alert-row.sev-info")?.textContent).toContain(
      "manual mode",
    );

    // Edit humidity starting point then collapse: dirty dot + summary update + confirm bar stay visible.
    const humStartInput = el.shadowRoot?.querySelector<HTMLInputElement>("input.us-num-input");
    if (humStartInput) {
      humStartInput.value = "65";
      humStartInput.dispatchEvent(new Event("change"));
      await el.updateComplete;
    }
    humBtn?.click();
    await el.updateComplete;
    expect(humBtn?.classList.contains("is-dirty")).toBe(true);
    expect(humBtn?.querySelector(".us-dirty-dot")).not.toBeNull();
    expect(humBtn?.querySelector(".us-disclosure-sub")?.textContent).toContain("From 65% · 20–50%");
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    // Display-only config change (show_header) preserves user's manual toggle state & draft.
    el.setConfig({
      unit: "slave_2",
      show_profile_badge: false,
      show_header: false,
      language: "en",
    });
    await el.updateComplete;
    expect(humBtn?.getAttribute("aria-expanded")).toBe("false");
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
    expect(el.shadowRoot?.querySelectorAll("svg.us-curve-svg .us-svg-level").length).toBe(4);

    // Validation error persists visually on the collapsed curve button too.
    const humMinInput = el.shadowRoot?.querySelectorAll<HTMLInputElement>("input.us-num-input")[1];
    if (humMinInput) {
      humMinInput.value = "90";
      humMinInput.dispatchEvent(new Event("change"));
      await el.updateComplete;
    }
    humBtn?.click();
    await el.updateComplete;
    expect(humBtn?.classList.contains("is-invalid")).toBe(true);
    expect(humBtn?.querySelector(".us-row-issue-icon.is-error")).not.toBeNull();
    el.remove();

    // Off mode renders calm Inactive · Off header chip; partial/null summary values & warn-only write issue handled cleanly.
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
    const offEl = mountCard<MeltemUnitSettingsCard>(
      "mv-test-unit-settings-card",
      { unit: "slave_2", language: "en" },
      makeMockHass({ callWS: async () => offPayload }),
    );
    await vi.waitFor(() => {
      expect(offEl.shadowRoot?.querySelector(".us-mode-chip")).not.toBeNull();
    });
    expect(offEl.shadowRoot?.querySelector(".us-mode-chip")?.textContent?.trim()).toBe(
      "Inactive · Off",
    );
    expect(
      offEl.shadowRoot?.querySelector(
        '.us-disclosure-btn[data-curve="humidity"] .us-disclosure-sub',
      )?.textContent,
    ).toBe("From 60%");
    expect(
      offEl.shadowRoot?.querySelector('.us-disclosure-btn[data-curve="co2"] .us-disclosure-sub')
        ?.textContent,
    ).toBe("30–80%");
    expect(
      offEl.shadowRoot?.querySelector(
        '.us-disclosure-btn[data-curve="co2"] .us-row-issue-icon.is-warn',
      ),
    ).not.toBeNull();
    offEl.remove();

    // Automatic mode shows Active chips on both curves and no inactive mode chip in the header.
    const autoEl = mountCard<MeltemUnitSettingsCard>(
      "mv-test-unit-settings-card",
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
  });

  it("recovers from disconnect/target-switch mid-save, blocks offline writes, and aborts mid-batch offline", async () => {
    // Pre-hass renders loading skeleton (no 'unit not found' flash).
    const preHassEl = mountCard<MeltemUnitSettingsCard>("mv-test-unit-settings-card", {
      unit: "",
    });
    await preHassEl.updateComplete;
    expect(preHassEl.shadowRoot?.querySelector(".mv-skeleton")).not.toBeNull();
    expect(preHassEl.shadowRoot?.textContent).not.toContain("not found");
    preHassEl.remove();

    let pushSub!: (p: UnitSettingsPayload) => void;
    let resolveHanging!: () => void;
    let callCount = 0;
    const callService = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          callCount += 1;
          if (callCount === 1) {
            resolveHanging = resolve;
            return;
          }
          // Second scenario: unit goes offline mid-batch after first write!
          if (callCount === 2) {
            pushSub(sampleSettings({ available: false }));
            resolve();
            return;
          }
          resolve();
        }),
    );

    const { hass, push } = makeSubHass(sampleSettings(), { callService });
    pushSub = push;
    const el = mountCard<MeltemUnitSettingsCard>(
      "mv-test-unit-settings-card",
      { unit: 2 as unknown as string, language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll("input.us-num-input").length).toBe(6);
    });

    // Normalizing "" vs undefined does not clear unsaved draft.
    const inputs = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLInputElement>("input.us-num-input") ?? [],
    );
    inputs[0].value = "70";
    inputs[0].dispatchEvent(new Event("change"));
    await el.updateComplete;
    el.setConfig({ unit: "2", entity: "", language: "en", default_expand_curves: true });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    // Start hanging save, then disconnect and reconnect -> must NOT deadlock _saving!
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-confirm-bar .mv-btn-tonal")?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-btn-tonal")?.disabled).toBe(true);
    el.remove();
    resolveHanging();
    await Promise.resolve();
    document.body.appendChild(el);
    await vi.waitFor(() => {
      const saveBtn = el.shadowRoot?.querySelector<HTMLButtonElement>(
        ".mv-confirm-bar .mv-btn-tonal",
      );
      expect(saveBtn?.disabled).toBe(false);
    });

    // Switching target clears drafts cleanly; going offline disables Save & shows explicit offline alert.
    el.setConfig({ unit: "slave_3", language: "en", default_expand_curves: true });
    await el.updateComplete;
    push(sampleSettings());
    await el.updateComplete;
    const inputs2 = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLInputElement>("input.us-num-input") ?? [],
    );
    inputs2[0].value = "72";
    inputs2[0].dispatchEvent(new Event("change"));
    inputs2[1].value = "30";
    inputs2[1].dispatchEvent(new Event("change"));
    await el.updateComplete;

    // Persistent status live region is mounted with .is-empty while online and populated when offline.
    const statusLive = el.shadowRoot?.querySelector('.mv-alert-stack[role="status"]');
    expect(statusLive?.getAttribute("aria-live")).toBe("polite");
    expect(statusLive?.classList.contains("is-empty")).toBe(true);

    // Push offline -> Save disabled, explicit offline banner visible, draft preserved.
    push(sampleSettings({ available: false }));
    await el.updateComplete;
    expect(statusLive?.classList.contains("is-empty")).toBe(false);
    expect(el.shadowRoot?.querySelector(".mv-alert-row.sev-error")?.textContent).toContain(
      "unreachable",
    );
    expect(
      el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-confirm-bar .mv-btn-tonal")?.disabled,
    ).toBe(true);

    // Back online -> start 2-write batch where unit drops offline during write #1 -> aborts before write #2!
    push(sampleSettings({ available: true }));
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-confirm-bar .mv-btn-tonal")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("went offline");
    });
    expect(callService).toHaveBeenCalledTimes(2);
    // Error box can be dismissed via its close button.
    el.shadowRoot?.querySelector<HTMLButtonElement>('button[aria-label="Close"]')?.click();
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
    expect(el.shadowRoot?.querySelector(".mv-alert-row.sev-error")?.textContent).toContain(
      "unreachable",
    );
  });

  it("handles immediate readback race honestly, preserves typing across pushes, aligns is-dirty, and surfaces post-load WS errors", async () => {
    let pushSub!: (p: UnitSettingsPayload) => void;
    let mode: "mismatch" | "confirmed" | "noop" = "mismatch";
    const callService = vi.fn(async () => {
      if (mode === "mismatch") {
        // Immediate WS readback push BEFORE callService resolves!
        const mismatchPayload = sampleSettings();
        mismatchPayload.humidity_settings[0] = {
          ...mismatchPayload.humidity_settings[0],
          value: 70,
          write_status: "mismatch",
          write_status_detail: "Expected 75, device reported 70",
        };
        pushSub(mismatchPayload);
      } else if (mode === "confirmed") {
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
    const el = mountCard<MeltemUnitSettingsCard>(
      "mv-test-unit-settings-card",
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll("input.us-num-input").length).toBe(6);
    });

    // 1) Typing mid-keystroke is NOT clobbered by incoming WS sensor ticks; blur commits value.
    const co2Start = el.shadowRoot?.querySelectorAll<HTMLInputElement>("input.us-num-input")[3];
    expect(co2Start).toBeDefined();
    if (!co2Start) return;
    co2Start.value = "9";
    co2Start.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    push(sampleSettings({ humidity_extract_air: 73 }));
    await el.updateComplete;
    expect(co2Start.value).toBe("9");
    co2Start.value = "950";
    co2Start.dispatchEvent(new Event("input", { bubbles: true }));
    co2Start.dispatchEvent(new Event("blur"));
    await el.updateComplete;
    expect(co2Start.value).toBe("950");
    // Discard clears draft cleanly.
    el.shadowRoot
      ?.querySelector<HTMLButtonElement>(".mv-confirm-actions .mv-btn-secondary")
      ?.click();
    await el.updateComplete;

    // 2) Immediate mismatch readback BEFORE callService resolves is NOT overridden by
    // optimistic _applied and shows global warning toast instead of green "Sent".
    const humStart = el.shadowRoot?.querySelectorAll<HTMLInputElement>("input.us-num-input")[0];
    if (!humStart) return;
    humStart.value = "75";
    humStart.dispatchEvent(new Event("change"));
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-confirm-bar .mv-btn-tonal")?.click();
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
    humStart.value = "68";
    humStart.dispatchEvent(new Event("change"));
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-confirm-bar .mv-btn-tonal")?.click();
    await vi.waitFor(() => {
      const toast = document.getElementById("mv-fallback-toast");
      expect(toast).not.toBeNull();
      expect(toast?.classList.contains("is-success")).toBe(true);
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
      "Sent 1 setting to unit",
    );
    expect(humStart.value).toBe("68");

    // 4) Reverting back to pre-applied value marks .us-field.is-dirty consistently with computeDirtyKeys!
    mode = "noop";
    push(sampleSettings());
    await el.updateComplete;
    const humMin = el.shadowRoot?.querySelectorAll<HTMLInputElement>("input.us-num-input")[1];
    if (!humMin) return;
    humMin.value = "40";
    humMin.dispatchEvent(new Event("change"));
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-confirm-bar .mv-btn-tonal")?.click();
    await vi.waitFor(() => expect(callService).toHaveBeenCalledTimes(3));
    await el.updateComplete;
    humMin.value = "20";
    humMin.dispatchEvent(new Event("change"));
    await el.updateComplete;
    const humMinField = el.shadowRoot?.querySelectorAll(".us-field")[1];
    expect(humMinField?.classList.contains("is-dirty")).toBe(true);
    expect(humMinField?.querySelector(".us-dirty-dot")).not.toBeNull();

    // Fallback mode watches data.entities and surfaces post-load WS refresh errors.
    let failFallback = false;
    const fbEl = mountCard<MeltemUnitSettingsCard>(
      "mv-test-unit-settings-card",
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
      expect(fbEl.shadowRoot?.querySelectorAll("svg.us-curve-svg").length).toBe(2);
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
    // Loaded curves remain visible underneath the post-load error banner.
    expect(fbEl.shadowRoot?.querySelectorAll("svg.us-curve-svg").length).toBe(2);
  });

  it("expires optimistic _applied values after 20s even when no WebSocket push arrives", async () => {
    vi.useFakeTimers();
    try {
      const el = mountCard<MeltemUnitSettingsCard>(
        "mv-test-unit-settings-card",
        { unit: "slave_2", language: "en", default_expand_curves: true },
        makeSubHass(sampleSettings()).hass,
      );
      await vi.advanceTimersByTimeAsync(10);
      await el.updateComplete;

      const humStart = el.shadowRoot?.querySelectorAll<HTMLInputElement>("input.us-num-input")[0];
      expect(humStart?.value).toBe("60");
      if (!humStart) return;
      humStart.value = "72";
      humStart.dispatchEvent(new Event("change"));
      await el.updateComplete;
      el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-confirm-bar .mv-btn-tonal")?.click();
      await vi.advanceTimersByTimeAsync(10);
      await el.updateComplete;
      expect(humStart.value).toBe("72");

      // After 20s with no WS confirmation, optimistic override expires back to live 60.
      await vi.advanceTimersByTimeAsync(20_100);
      await el.updateComplete;
      expect(humStart.value).toBe("60");
    } finally {
      vi.useRealTimers();
    }
  });

  it("provides accessible tooltips, scoped form ARIA, entity drill-downs, locale SVG labels, standalone header name, and dynamic card size", async () => {
    const moreInfo = captureEvents<{ entityId?: string }>(window, "hass-more-info");
    try {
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

      const el = document.createElement("mv-test-unit-settings-card") as MeltemUnitSettingsCard;
      expect(el.getCardSize()).toBe(3);
      el.setConfig({ unit: "slave_2", language: "de" });
      el.hass = makeMockHass({ language: "de", callWS: async () => payload });
      document.body.appendChild(el);
      await vi.waitFor(() => {
        expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(3);
      });
      expect(el.getCardSize()).toBe(3);

      // Expand both curves via their disclosure buttons.
      el.shadowRoot
        ?.querySelector<HTMLButtonElement>('.us-disclosure-btn[data-curve="humidity"]')
        ?.click();
      await el.updateComplete;
      expect(el.getCardSize()).toBe(5);
      el.shadowRoot
        ?.querySelector<HTMLButtonElement>('.us-disclosure-btn[data-curve="co2"]')
        ?.click();
      await el.updateComplete;
      expect(el.getCardSize()).toBe(6);

      // Header displays unit room name alongside profile badge, and manual hint avoids spatial "oben".
      expect(el.shadowRoot?.querySelector(".us-unit-name")?.textContent).toBe("Wohnzimmer");
      expect(
        el.shadowRoot?.querySelector(
          ".mv-card-header .mv-chip:not(.us-unit-name):not(.us-mode-chip)",
        )?.textContent,
      ).toBe("M-WRG-II (-FC)");
      const hintText = el.shadowRoot?.querySelector(".mv-alert-row.sev-info")?.textContent ?? "";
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
      const co2Section = el.shadowRoot?.querySelectorAll(".us-section")[1] as HTMLElement;
      expect(co2Section.getAttribute("style")).toContain("--mv-co2-color");

      // Actionable/detailed write tags use <mv-tooltip>; detail-free confirmed/pending use role="img".
      const tips = Array.from(el.shadowRoot?.querySelectorAll("mv-tooltip.us-write-tip") ?? []);
      expect(tips.length).toBeGreaterThanOrEqual(4);
      const mismatchTip = tips.find((t) => (t as { text?: string }).text?.includes("Readback 790"));
      expect(mismatchTip).toBeDefined();
      const confirmedImg = el.shadowRoot?.querySelector('.us-write-tag.is-confirmed[role="img"]');
      expect(confirmedImg?.getAttribute("aria-label")).toContain("Feuchte-Regelkurve: Startpunkt");

      // All 6 inputs have distinct scoped aria-labels, groups have role="group",
      // invalid inputs wire aria-invalid + aria-describedby to foot hint and alert id.
      const inputs = Array.from(
        el.shadowRoot?.querySelectorAll<HTMLInputElement>("input.us-num-input") ?? [],
      );
      const labels = inputs.map((i) => i.getAttribute("aria-label"));
      expect(new Set(labels).size).toBe(6);
      expect(labels[0]).toBe("Feuchte-Regelkurve: Startpunkt");
      expect(labels[3]).toBe("CO₂-Regelkurve: Startpunkt");
      expect(el.shadowRoot?.querySelectorAll('.us-field[role="group"]').length).toBe(6);

      inputs[0].value = "95";
      inputs[0].dispatchEvent(new Event("change"));
      await el.updateComplete;
      expect(inputs[0].getAttribute("aria-invalid")).toBe("true");
      const describedIds = (inputs[0].getAttribute("aria-describedby") ?? "").split(/\s+/);
      expect(describedIds.length).toBe(2);
      for (const id of describedIds) {
        expect(el.shadowRoot?.getElementById(id)).not.toBeNull();
      }
      expect(el.shadowRoot?.querySelector('[role="alert"]')?.textContent).toContain(
        "zwischen 40 und 80\u00a0% liegen.",
      );

      // External input disclosure links aria-controls only while expanded.
      const discBtn = el.shadowRoot?.querySelector<HTMLButtonElement>(
        '.us-disclosure-btn[data-section="external_input"]',
      );
      expect(discBtn?.getAttribute("aria-controls")).toBeNull();
      discBtn?.click();
      await el.updateComplete;
      const controlsId = discBtn?.getAttribute("aria-controls") ?? "";
      expect(controlsId).toBeTruthy();
      expect(el.shadowRoot?.getElementById(controlsId)).not.toBeNull();

      // Dynamic getCardSize reacts to curves and disclosure expansion.
      expect(el.getCardSize()).toBe(7); // 2 expanded curves + expanded external input
      discBtn?.click();
      await el.updateComplete;
      expect(el.getCardSize()).toBe(6); // 2 expanded curves + collapsed external input

      // Clicking field label button and live sensor chip dispatches hass-more-info.
      el.shadowRoot?.querySelector<HTMLButtonElement>(".us-field-label-btn")?.click();
      el.shadowRoot?.querySelector<HTMLButtonElement>(".us-live-chip")?.click();
      expect(moreInfo.events.map((e) => e.entityId)).toEqual([
        "number.living_humidity_start",
        "sensor.living_humidity",
      ]);
      el.remove();

      // Plain unit (0 curves) reports compact card size 3.
      const plainEl = mountCard<MeltemUnitSettingsCard>(
        "mv-test-unit-settings-card",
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
      expect(plainEl.shadowRoot?.querySelector(".us-unit-name")?.textContent).toBe("Hallway");
      expect(
        plainEl.shadowRoot?.querySelector(".mv-card-header .mv-chip:not(.us-unit-name)"),
      ).toBeNull();
      // show_unit_badge=false suppresses redundant unit name chip in room subviews.
      plainEl.setConfig({
        unit: "slave_3",
        show_unit_badge: false,
        show_profile_badge: false,
        language: "en",
      });
      await plainEl.updateComplete;
      expect(plainEl.shadowRoot?.querySelector(".us-unit-name")).toBeNull();
      expect(plainEl.shadowRoot?.querySelector(".us-header-meta")).toBeNull();

      // show_unit_badge=false with show_profile_badge=true keeps profile badge and mode chip visible.
      plainEl.setConfig({
        unit: "slave_3",
        show_unit_badge: false,
        show_profile_badge: true,
        language: "en",
      });
      await plainEl.updateComplete;
      expect(plainEl.shadowRoot?.querySelector(".us-unit-name")).toBeNull();
      expect(plainEl.shadowRoot?.querySelector(".us-header-meta")).not.toBeNull();
      expect(plainEl.shadowRoot?.querySelector(".us-header-meta")?.textContent).toContain(
        "M-WRG-II (-FC)",
      );
      plainEl.remove();

      // Switching unit via device_id resets dirty draft cleanly.
      const switchEl = mountCard<MeltemUnitSettingsCard>(
        "mv-test-unit-settings-card",
        { unit: "dev_living", default_expand_curves: true, language: "en" },
        makeMockHass({
          callWS: async (msg) =>
            msg.unit === "dev_bedroom"
              ? sampleSettings({ unit_key: "slave_3", name: "Bedroom" })
              : sampleSettings({ unit_key: "slave_2", name: "Living" }),
        }),
      );
      await vi.waitFor(() => {
        expect(switchEl.shadowRoot?.querySelector("input.us-num-input")).not.toBeNull();
      });
      const firstInput = switchEl.shadowRoot?.querySelector<HTMLInputElement>("input.us-num-input");
      if (firstInput) {
        firstInput.value = "68";
        firstInput.dispatchEvent(new Event("change"));
        await switchEl.updateComplete;
      }
      expect(switchEl.shadowRoot?.querySelector(".mv-confirm-bar")?.textContent).toContain(
        "1 unsaved change",
      );
      expect(switchEl.shadowRoot?.querySelector(".mv-confirm-bar")?.textContent).not.toContain(
        "change(s)",
      );
      switchEl.setConfig({ unit: "dev_bedroom", default_expand_curves: true, language: "en" });
      await vi.waitFor(() => {
        expect(switchEl.shadowRoot?.querySelector(".us-unit-name")?.textContent).toBe("Bedroom");
      });
      expect(switchEl.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

      // German external input fields localize "min" as "Min." with DIN 5008 non-breaking spaces.
      const deExtEl = mountCard<MeltemUnitSettingsCard>(
        "mv-test-unit-settings-card",
        { unit: "slave_2", language: "de" },
        makeMockHass({
          callWS: async () =>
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
        }),
      );
      await vi.waitFor(() => {
        expect(deExtEl.shadowRoot?.querySelector('[data-section="external_input"]')).not.toBeNull();
      });
      deExtEl.shadowRoot
        ?.querySelector<HTMLButtonElement>('[data-section="external_input"]')
        ?.click();
      await deExtEl.updateComplete;
      expect(deExtEl.shadowRoot?.querySelector(".us-num-unit")?.textContent).toBe("Min.");
      expect(deExtEl.shadowRoot?.querySelector(".us-field-foot")?.textContent).toContain(
        "0–30\u00a0Min.",
      );
      deExtEl.remove();
    } finally {
      moreInfo.stop();
    }
  });
});
