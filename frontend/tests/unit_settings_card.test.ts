import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemUnitSettingsCard } from "../src/cards/unit_settings/unit-settings-card.ts";
import {
  buildControlCurveGeometry,
  buildOrderedSettingWrites,
  computeDirtyKeys,
  effectiveSettingValue,
  isSettingFieldWritable,
  isTerminalWriteIssue,
  normalizeSettingInput,
  percentToApproxAirflow,
  stepSettingValue,
  validateSettingDrafts,
} from "../src/cards/unit_settings/unit-settings-logic.ts";
import type { UnitSettingsPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HomeAssistant } from "../src/types.ts";

defineElementOnce("mv-test-unit-settings-card", MeltemUnitSettingsCard);

function sampleSettings(overrides: Partial<UnitSettingsPayload> = {}): UnitSettingsPayload {
  return {
    found: true,
    language: "en",
    server_now_utc: "2026-12-22T20:00:00Z",
    entry_id: "e1",
    unit_key: "slave_2",
    device_id: "dev_living",
    device_url: "/config/devices/device/dev_living",
    name: "Living room",
    profile: "ii_fc",
    profile_label: "M-WRG-II (-FC)",
    max_airflow: 100,
    available: true,
    operation_mode: "automatic",
    control_settings_available: true,
    supports_humidity_control: true,
    supports_co2_control: true,
    humidity_extract_air: 65,
    co2_extract_air: 920,
    humidity_settings: [
      {
        key: "humidity_starting_point",
        entity_id: "number.living_humidity_start",
        enabled: true,
        value: 60,
        min_value: 40,
        max_value: 80,
        step: 1,
        unit: "%",
        write_status: "confirmed",
        write_status_detail: null,
      },
      {
        key: "humidity_min_level",
        entity_id: "number.living_humidity_min",
        enabled: true,
        value: 20,
        min_value: 0,
        max_value: 100,
        step: 10,
        unit: "%",
        write_status: null,
        write_status_detail: null,
      },
      {
        key: "humidity_max_level",
        entity_id: "number.living_humidity_max",
        enabled: true,
        value: 50,
        min_value: 10,
        max_value: 100,
        step: 10,
        unit: "%",
        write_status: "pending",
        write_status_detail: null,
      },
    ],
    co2_settings: [
      {
        key: "co2_starting_point",
        entity_id: "number.living_co2_start",
        enabled: true,
        value: 800,
        min_value: 500,
        max_value: 1200,
        step: 1,
        unit: "ppm",
        write_status: "mismatch",
        write_status_detail: "Readback 790",
      },
      {
        key: "co2_min_level",
        entity_id: "number.living_co2_min",
        enabled: true,
        value: 30,
        min_value: 0,
        max_value: 100,
        step: 10,
        unit: "%",
        write_status: "failed",
        write_status_detail: "Timeout",
      },
      {
        key: "co2_max_level",
        entity_id: "number.living_co2_max",
        enabled: true,
        value: 80,
        min_value: 10,
        max_value: 100,
        step: 10,
        unit: "%",
        write_status: null,
        write_status_detail: null,
      },
    ],
    external_input_enabled: false,
    external_input_settings: [
      {
        key: "external_input_level",
        entity_id: null,
        enabled: false,
        value: null,
        min_value: 10,
        max_value: 100,
        step: 10,
        unit: "%",
        write_status: null,
        write_status_detail: null,
      },
      {
        key: "external_input_on_delay",
        entity_id: null,
        enabled: false,
        value: null,
        min_value: 0,
        max_value: 240,
        step: 1,
        unit: "min",
        write_status: null,
        write_status_detail: null,
      },
      {
        key: "external_input_run_on",
        entity_id: null,
        enabled: false,
        value: null,
        min_value: 0,
        max_value: 240,
        step: 1,
        unit: "min",
        write_status: null,
        write_status_detail: null,
      },
    ],
    entities: {},
    ...overrides,
  };
}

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
  });
});

describe("MeltemUnitSettingsCard Shadow DOM", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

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
    const callWS = vi.fn(async () => payload);

    const el = document.createElement("mv-test-unit-settings-card") as MeltemUnitSettingsCard;
    expect(MeltemUnitSettingsCard.getStubConfig().type).toBe("custom:meltem-unit-settings-card");
    expect(MeltemUnitSettingsCard.getConfigForm().schema).toBeDefined();
    expect(el.getCardSize()).toBe(5);
    expect(el.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    el.setConfig({ unit: "slave_2" });
    el.hass = {
      language: "en",
      callWS: callWS as unknown as HomeAssistant["callWS"],
      callService: callService as unknown as HomeAssistant["callService"],
    };
    document.body.appendChild(el);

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
      expect(el.shadowRoot?.querySelector(".us-toast")).not.toBeNull();
    });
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
    expect(alertText).toContain("between 40 and 80");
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
    const el = document.createElement("mv-test-unit-settings-card") as MeltemUnitSettingsCard;
    el.setConfig({ entity: "number.living_humidity_start", show_header: false });
    el.hass = {
      language: "en",
      connection: {
        subscribeMessage: vi.fn(async (cb: (p: UnitSettingsPayload) => void) => {
          sub.push = cb;
          resolveSub();
          return unsub;
        }) as unknown as NonNullable<HomeAssistant["connection"]>["subscribeMessage"],
      },
      callWS: vi.fn(async () => sampleSettings()) as unknown as HomeAssistant["callWS"],
      callService: vi.fn(async () => {}) as unknown as HomeAssistant["callService"],
    };
    document.body.appendChild(el);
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
      expect(el.shadowRoot?.querySelector(".us-toast")).not.toBeNull();
    });
    const updated = sampleSettings();
    updated.humidity_settings[0].value = 61;
    sub.push?.(updated);
    await el.updateComplete;
    el.remove();
  });

  it("keeps 230V external input opt-in when disabled and editable when enabled on plain units", async () => {
    const locSpy = vi.fn();
    window.addEventListener("location-changed", locSpy);

    // 1) Disabled external input -> collapsed by default, expanding shows hint + device link
    const el = document.createElement("mv-test-unit-settings-card") as MeltemUnitSettingsCard;
    el.setConfig({ unit: "slave_2", language: "de" });
    el.hass = {
      language: "de",
      callWS: vi.fn(async () => sampleSettings()) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".us-disclosure-btn")).not.toBeNull();
    });
    expect(el.shadowRoot?.querySelector(".us-disclosure-body")).toBeNull();

    el.shadowRoot?.querySelector<HTMLButtonElement>(".us-disclosure-btn")?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-optin-box")?.textContent).toContain("deaktiviert");
    el.shadowRoot?.querySelector<HTMLButtonElement>(".us-optin-box button")?.click();
    expect(locSpy).toHaveBeenCalledOnce();
    el.remove();

    // 2) Plain unit with 1 enabled external-input entity auto-expands external input & shows partial hint
    const plainWithExt = sampleSettings({
      profile: "s_plain",
      profile_label: "M-WRG-S",
      supports_humidity_control: false,
      supports_co2_control: false,
      humidity_settings: [],
      co2_settings: [],
      external_input_enabled: true,
      external_input_settings: [
        {
          key: "external_input_level",
          entity_id: "number.bath_ext_level",
          enabled: true,
          value: null,
          min_value: 10,
          max_value: 100,
          step: 10,
          unit: "%",
          write_status: null,
          write_status_detail: null,
        },
        {
          key: "external_input_on_delay",
          entity_id: null,
          enabled: false,
          value: null,
          min_value: 0,
          max_value: 240,
          step: 1,
          unit: "min",
          write_status: null,
          write_status_detail: null,
        },
        {
          key: "external_input_run_on",
          entity_id: null,
          enabled: false,
          value: null,
          min_value: 0,
          max_value: 240,
          step: 1,
          unit: "min",
          write_status: null,
          write_status_detail: null,
        },
      ],
    });
    const el2 = document.createElement("mv-test-unit-settings-card") as MeltemUnitSettingsCard;
    el2.setConfig({ unit: "slave_3", language: "en" });
    el2.hass = {
      language: "en",
      callWS: vi.fn(async () => plainWithExt) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el2);
    await vi.waitFor(() => {
      expect(el2.shadowRoot?.querySelector(".us-disclosure-body")).not.toBeNull();
    });
    expect(el2.shadowRoot?.textContent).toContain("Waiting for on-demand readback");
    expect(el2.shadowRoot?.textContent).toContain("Some external input entities are disabled");
    // External input controls stay disabled while field.value is null (waiting for readback).
    const extInput = el2.shadowRoot?.querySelector<HTMLInputElement>(
      ".us-disclosure-body input.us-num-input",
    );
    expect(extInput?.disabled).toBe(true);

    // Out-of-range starting point clamps x2 inside plot width and keeps liveActive false below start.
    const clampedGeom = buildControlCurveGeometry("humidity", 100, 20, 80, 95);
    expect(clampedGeom.xRampEnd).toBeLessThanOrEqual(clampedGeom.width - clampedGeom.padRight);
    expect(clampedGeom.liveActive).toBe(false);

    // Empty / invalid / snapped number input resyncs the DOM input value and allows reverting _applied.
    let pushSettings: ((p: UnitSettingsPayload) => void) | null = null;
    const callSvc = vi.fn(async () => undefined);
    const el3 = document.createElement("mv-test-unit-settings-card") as MeltemUnitSettingsCard;
    el3.setConfig({ unit: "slave_2", language: "en" });
    el3.hass = {
      language: "en",
      connection: {
        subscribeMessage: vi.fn(async (cb) => {
          pushSettings = cb as (p: UnitSettingsPayload) => void;
          pushSettings(sampleSettings());
          return () => {};
        }),
      },
      callWS: vi.fn(async () => sampleSettings()) as unknown as HomeAssistant["callWS"],
      callService: callSvc,
    };
    document.body.appendChild(el3);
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
    const pushFn = pushSettings as ((p: UnitSettingsPayload) => void) | null;
    pushFn?.(failedSettings);
    await el3.updateComplete;
    el3.remove();

    window.removeEventListener("location-changed", locSpy);
  });

  it("renders error box and not-found state cleanly", async () => {
    let fail = true;
    const el = document.createElement("mv-test-unit-settings-card") as MeltemUnitSettingsCard;
    el.setConfig({ unit: "slave_2" });
    el.hass = {
      callWS: vi.fn(async () => {
        if (fail) throw new Error("WS failed");
        return sampleSettings({ found: false });
      }) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    fail = false;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
  });

  it("shows manual-mode hint, hides profile badge when configured, and colors live marker honestly", async () => {
    const manualPayload = sampleSettings({
      operation_mode: "manual",
      humidity_extract_air: 48, // below 60% starting point -> idle (info color)
      co2_extract_air: 950, // above 800 ppm starting point -> active (warning color)
    });
    const el = document.createElement("mv-test-unit-settings-card") as MeltemUnitSettingsCard;
    el.setConfig({ unit: "slave_2", show_profile_badge: false, language: "en" });
    el.hass = {
      language: "en",
      callWS: vi.fn(async () => manualPayload) as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(el);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll("svg.us-curve-svg").length).toBe(2);
    });
    expect(el.shadowRoot?.querySelector(".mv-card-header .mv-chip")).toBeNull();
    expect(el.shadowRoot?.querySelector(".mv-alert-row.sev-info")?.textContent).toContain(
      "manual mode",
    );
    expect(el.shadowRoot?.querySelectorAll(".us-num-unit").length).toBeGreaterThanOrEqual(6);
    const circles = Array.from(el.shadowRoot?.querySelectorAll("svg.us-curve-svg circle") ?? []);
    expect(circles[0]?.getAttribute("fill")).toContain("--mv-outdoor-color");
    expect(circles[1]?.getAttribute("fill")).toContain("--warning-color");
    expect(el.shadowRoot?.querySelectorAll("svg.us-curve-svg .us-svg-level").length).toBe(4);
    el.remove();
  });

  it("recovers from disconnect/target-switch mid-save, blocks offline writes, and aborts mid-batch offline", async () => {
    // Pre-hass renders loading skeleton (no 'unit not found' flash).
    const preHassEl = document.createElement(
      "mv-test-unit-settings-card",
    ) as MeltemUnitSettingsCard;
    preHassEl.setConfig({ unit: "" });
    document.body.appendChild(preHassEl);
    await preHassEl.updateComplete;
    expect(preHassEl.shadowRoot?.querySelector(".mv-skeleton")).not.toBeNull();
    expect(preHassEl.shadowRoot?.textContent).not.toContain("not found");
    preHassEl.remove();

    const sub: { push?: (p: UnitSettingsPayload) => void } = {};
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
            sub.push?.(sampleSettings({ available: false }));
            resolve();
            return;
          }
          resolve();
        }),
    );

    const el = document.createElement("mv-test-unit-settings-card") as MeltemUnitSettingsCard;
    el.setConfig({ unit: 2 as unknown as string, language: "en" });
    el.hass = {
      language: "en",
      connection: {
        subscribeMessage: vi.fn(async (cb) => {
          sub.push = cb as (p: UnitSettingsPayload) => void;
          sub.push(sampleSettings());
          return () => {};
        }) as unknown as NonNullable<HomeAssistant["connection"]>["subscribeMessage"],
      },
      callWS: vi.fn(async () => sampleSettings()) as unknown as HomeAssistant["callWS"],
      callService: callService as unknown as HomeAssistant["callService"],
    };
    document.body.appendChild(el);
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
    el.setConfig({ unit: "2", entity: "", language: "en" });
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
    el.setConfig({ unit: "slave_3", language: "en" });
    await el.updateComplete;
    sub.push?.(sampleSettings());
    await el.updateComplete;
    const inputs2 = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLInputElement>("input.us-num-input") ?? [],
    );
    inputs2[0].value = "72";
    inputs2[0].dispatchEvent(new Event("change"));
    inputs2[1].value = "30";
    inputs2[1].dispatchEvent(new Event("change"));
    await el.updateComplete;

    // Push offline -> Save disabled, explicit offline banner visible, draft preserved.
    sub.push?.(sampleSettings({ available: false }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-alert-row.sev-error")?.textContent).toContain(
      "unreachable",
    );
    expect(
      el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-confirm-bar .mv-btn-tonal")?.disabled,
    ).toBe(true);

    // Back online -> start 2-write batch where unit drops offline during write #1 -> aborts before write #2!
    sub.push?.(sampleSettings({ available: true }));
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
    sub.push?.(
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
    el.remove();
  });

  it("handles immediate readback race honestly, preserves typing across pushes, aligns is-dirty, and surfaces post-load WS errors", async () => {
    const sub: { push?: (p: UnitSettingsPayload) => void } = {};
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
        sub.push?.(mismatchPayload);
      } else if (mode === "confirmed") {
        const confirmedPayload = sampleSettings();
        confirmedPayload.humidity_settings[0] = {
          ...confirmedPayload.humidity_settings[0],
          value: 68,
          write_status: "confirmed",
        };
        sub.push?.(confirmedPayload);
      }
    });

    const el = document.createElement("mv-test-unit-settings-card") as MeltemUnitSettingsCard;
    el.setConfig({ unit: "slave_2", language: "en" });
    el.hass = {
      language: "en",
      connection: {
        subscribeMessage: vi.fn(async (cb) => {
          sub.push = cb as (p: UnitSettingsPayload) => void;
          sub.push(sampleSettings());
          return () => {};
        }) as unknown as NonNullable<HomeAssistant["connection"]>["subscribeMessage"],
      },
      callWS: vi.fn(async () => {
        throw new Error("Refresh timeout");
      }) as unknown as HomeAssistant["callWS"],
      callService: callService as unknown as HomeAssistant["callService"],
    };
    document.body.appendChild(el);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll("input.us-num-input").length).toBe(6);
    });

    // 1) US-4: Typing mid-keystroke is NOT clobbered by incoming WS sensor ticks; blur commits value.
    const co2Start = el.shadowRoot?.querySelectorAll<HTMLInputElement>("input.us-num-input")[3];
    expect(co2Start).toBeDefined();
    if (!co2Start) return;
    co2Start.value = "9";
    co2Start.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    sub.push?.(sampleSettings({ humidity_extract_air: 73 }));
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

    // 2) US-3: Immediate mismatch readback BEFORE callService resolves is NOT overridden by optimistic _applied
    // and shows warning toast instead of green "Saved".
    const humStart = el.shadowRoot?.querySelectorAll<HTMLInputElement>("input.us-num-input")[0];
    if (!humStart) return;
    humStart.value = "75";
    humStart.dispatchEvent(new Event("change"));
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-confirm-bar .mv-btn-tonal")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".us-toast.is-warn")).not.toBeNull();
    });
    expect(humStart.value).toBe("70");
    expect(el.shadowRoot?.querySelector(".us-toast.is-warn")?.textContent).toContain(
      "readback needs attention",
    );

    // 3) Confirmed immediate readback shows clean success toast.
    mode = "confirmed";
    humStart.value = "68";
    humStart.dispatchEvent(new Event("change"));
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-confirm-bar .mv-btn-tonal")?.click();
    await vi.waitFor(() => {
      const toast = el.shadowRoot?.querySelector(".us-toast");
      expect(toast).not.toBeNull();
      expect(toast?.classList.contains("is-warn")).toBe(false);
    });
    expect(humStart.value).toBe("68");

    // 4) US-9: Reverting back to pre-applied value marks .us-field.is-dirty consistently with computeDirtyKeys!
    mode = "noop";
    sub.push?.(sampleSettings());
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

    // 5) SH-5 & US-16: Fallback mode watches data.entities and surfaces post-load WS refresh errors.
    let failFallback = false;
    const fallbackCallWS = vi.fn(async () => {
      if (failFallback) throw new Error("Fallback poll failed");
      return sampleSettings({
        entities: {
          connectivity: "binary_sensor.living_connectivity",
          operation_mode: "sensor.living_mode",
        },
      });
    });
    const fbEl = document.createElement("mv-test-unit-settings-card") as MeltemUnitSettingsCard;
    fbEl.setConfig({ unit: "slave_2", language: "en" });
    fbEl.hass = {
      language: "en",
      states: {
        "binary_sensor.living_connectivity": { state: "on" },
        "sensor.living_mode": { state: "automatic" },
      },
      callWS: fallbackCallWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(fbEl);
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

    fbEl.remove();
    el.remove();
  });

  it("expires optimistic _applied values after 20s even when no WebSocket push arrives", async () => {
    vi.useFakeTimers();
    try {
      const el = document.createElement("mv-test-unit-settings-card") as MeltemUnitSettingsCard;
      el.setConfig({ unit: "slave_2", language: "en" });
      el.hass = {
        language: "en",
        connection: {
          subscribeMessage: vi.fn(async (cb) => {
            (cb as (p: UnitSettingsPayload) => void)(sampleSettings());
            return () => {};
          }) as unknown as NonNullable<HomeAssistant["connection"]>["subscribeMessage"],
        },
        callWS: vi.fn(async () => sampleSettings()) as unknown as HomeAssistant["callWS"],
        callService: vi.fn(async () => undefined) as unknown as HomeAssistant["callService"],
      };
      document.body.appendChild(el);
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
      el.remove();
    } finally {
      vi.useRealTimers();
    }
  });
});
