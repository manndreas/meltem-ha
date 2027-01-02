import { describe, expect, it, vi } from "vitest";

import { MeltemUnitSettingsCard } from "../src/cards/unit_settings/unit-settings-card.ts";
import {
  TEMPERATURE_MAX_KEY,
  TEMPERATURE_MIN_KEY,
} from "../src/cards/unit_settings/unit-settings-logic.ts";
import type { UnitSettingsPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  DEVICE_CONFIG_SELECT_UNIT_EVENT,
  type DeviceConfigSelectUnitDetail,
  WS_COMMANDS,
} from "../src/shared/ws_commands.ts";
import {
  makeSettingField,
  makeSwitchSettingField,
  makeUnitTarget,
  makeUnitSettingsPayload as sampleSettings,
  TEST_NOW_MS,
} from "./helpers/fixtures.ts";
import {
  createDeferred,
  makeMockHass,
  makeSubHass,
  mockCallService,
  mockCallWS,
} from "./helpers/hass.ts";
import {
  CARD_TAG,
  commitInput,
  getNumInput,
  getValidationAlert,
  mountSettingsCard,
  requireEl,
} from "./helpers/unit_settings.ts";

defineElementOnce(CARD_TAG, MeltemUnitSettingsCard);

function getSaveBtn(card: MeltemUnitSettingsCard): HTMLButtonElement {
  return requireEl<HTMLButtonElement>(card, ".mv-confirm-bar .mv-btn-primary");
}

function getDiscardBtn(card: MeltemUnitSettingsCard): HTMLButtonElement {
  return requireEl<HTMLButtonElement>(card, ".mv-confirm-actions .mv-btn-secondary");
}

function getSectionBtn(host: HTMLElement, section: string): HTMLButtonElement {
  return requireEl<HTMLButtonElement>(host, `.us-disclosure-btn[data-section="${section}"]`);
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

function makeRichSettings(overrides: Partial<UnitSettingsPayload> = {}): UnitSettingsPayload {
  return sampleSettings({
    profile_label: "M-WRG-II (-FC VOC)",
    copy_targets: [
      makeUnitTarget({ key: "slave_3", name: "Bedroom", available: true }),
      makeUnitTarget({ key: "slave_4", name: "Office", available: true }),
      makeUnitTarget({ key: "slave_5", name: "Bath", available: true }),
    ],
    entities: {
      connectivity: "binary_sensor.living_conn",
      operation_mode: "select.living_operation_mode",
      humidity_extract_air: "sensor.living_humidity",
      co2_extract_air: "sensor.living_co2",
    },
    device_settings: {
      intensive_airflow: makeSettingField({
        key: "intensive_airflow",
        entity_id: "number.living_intensive_airflow",
        value: 80,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      intensive_duration: makeSettingField({
        key: "intensive_duration",
        entity_id: "number.living_intensive_duration",
        value: 15,
        min_value: 0,
        max_value: 240,
        step: 1,
        unit: "min",
      }),
      keypad_low_airflow: makeSettingField({
        key: "keypad_low_airflow",
        entity_id: "number.living_keypad_low_airflow",
        value: 10,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      keypad_medium_airflow: makeSettingField({
        key: "keypad_medium_airflow",
        entity_id: "number.living_keypad_medium_airflow",
        value: 30,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      keypad_high_airflow: makeSettingField({
        key: "keypad_high_airflow",
        entity_id: "number.living_keypad_high_airflow",
        value: 60,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      interval_operating_airflow: makeSettingField({
        key: "interval_operating_airflow",
        entity_id: "number.living_int_op",
        value: 30,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      temperature_program_airflow: makeSettingField({
        key: "temperature_program_airflow",
        entity_id: "number.living_temp_flow",
        value: 30,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      [TEMPERATURE_MIN_KEY]: makeSettingField({
        key: TEMPERATURE_MIN_KEY,
        entity_id: "number.living_temp_min",
        value: 3.0,
        min_value: 0,
        max_value: 50,
        step: 0.5,
        unit: "°C",
      }),
      [TEMPERATURE_MAX_KEY]: makeSettingField({
        key: TEMPERATURE_MAX_KEY,
        entity_id: "number.living_temp_max",
        value: 30.0,
        min_value: 0,
        max_value: 50,
        step: 0.5,
        unit: "°C",
      }),
      standby_pause_time: makeSettingField({
        key: "standby_pause_time",
        entity_id: "number.living_st_pause",
        value: 60,
        min_value: 1,
        max_value: 255,
        step: 1,
        unit: "min",
      }),
      standby_sample_time: makeSettingField({
        key: "standby_sample_time",
        entity_id: "number.living_st_sample",
        value: 2, // legacy value < write_min=5, untouched must not block saves
        min_value: 5,
        max_value: 255,
        step: 1,
        unit: "min",
      }),
      two_sensor_voc_threshold: makeSettingField({
        key: "two_sensor_voc_threshold",
        entity_id: "number.living_voc_thresh",
        value: 1500,
        min_value: 0,
        max_value: 4000,
        step: 10,
        unit: "ppm",
      }),
    },
    device_switches: {
      standby_close_flaps: makeSwitchSettingField({
        key: "standby_close_flaps",
        entity_id: "switch.living_flaps",
        value: true,
      }),
      filter_buzzer_enabled: makeSwitchSettingField({
        key: "filter_buzzer_enabled",
        entity_id: "switch.living_buzzer",
        value: true,
      }),
      two_sensor_voc_enabled: makeSwitchSettingField({
        key: "two_sensor_voc_enabled",
        entity_id: "switch.living_voc_enabled",
        value: false,
      }),
    },
    ...overrides,
  });
}

describe("MeltemUnitSettingsCard editing, WS batch save, refresh, copy & sibling sync", () => {
  it("binds airflow sliders (preview/commit/cancel), quick chips, switches, and submits one canonical WS_SET_UNIT_SETTINGS batch", async () => {
    const wsCalls: Array<Record<string, unknown>> = [];
    let failOnce = true;
    const callWS = mockCallWS(async (msg) => {
      wsCalls.push(msg);
      if (msg.type === WS_COMMANDS.setUnitSettings) {
        if (failOnce) {
          failOnce = false;
          throw new Error("Modbus bus busy");
        }
        return { unit_key: "slave_2", applied: msg.settings };
      }
      return makeRichSettings();
    });

    const { hass } = makeSubHass(makeRichSettings(), { callWS });
    const el = mountSettingsCard({ unit: "slave_2", language: "en" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(4);
    });

    // 1) Expand Keypad & Intensive: drag preview, cancel restores, commit updates draft, quick chip sets 30 min.
    getSectionBtn(el, "keypad").click();
    await el.updateComplete;
    const lowField = requireEl(el, '[data-field-key="keypad_low_airflow"]');
    const lowSlider = lowField.querySelector("mv-airflow-slider")!;
    expect(lowSlider).not.toBeNull();

    lowSlider.dispatchEvent(
      new CustomEvent("airflow-preview", { detail: { value: 25 }, bubbles: true, composed: true }),
    );
    await el.updateComplete;
    expect(lowField.querySelector(".us-value-text")?.textContent?.trim()).toBe("25\u00a0m³/h");
    expect(wsCalls).toHaveLength(0); // Never spams WS on preview!

    // Cancel drag restores pre-drag baseline (10).
    lowSlider.dispatchEvent(new CustomEvent("airflow-cancel", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(lowField.querySelector(".us-value-text")?.textContent?.trim()).toBe("10\u00a0m³/h");
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    // Commit updates draft cleanly.
    lowSlider.dispatchEvent(
      new CustomEvent("airflow-commit", { detail: { value: 20 }, bubbles: true, composed: true }),
    );
    await el.updateComplete;
    expect(lowField.classList.contains("is-dirty")).toBe(true);

    // Quick chip sets intensive_duration to 30 min.
    const durField = requireEl(el, '[data-field-key="intensive_duration"]');
    const chip30 = durField.querySelector<HTMLButtonElement>(
      '.us-quick-chip[data-chip-value="30"]',
    );
    expect(chip30?.textContent?.trim()).toBe("30 min");
    chip30?.click();
    await el.updateComplete;
    expect(durField.querySelector<HTMLInputElement>("input")?.value).toBe("30");

    // 2) Expand Standby & toggle flaps switch -> dirty count = 3.
    getSectionBtn(el, "standby").click();
    await el.updateComplete;
    const flapSwitch = requireEl<HTMLButtonElement>(
      el,
      '[data-field-key="standby_close_flaps"] button[role="switch"]',
    );
    expect(flapSwitch.getAttribute("aria-checked")).toBe("true");
    flapSwitch.click();
    await el.updateComplete;
    expect(flapSwitch.getAttribute("aria-checked")).toBe("false");

    // Save bar shows exact count (3) without any register/tag numbers.
    const saveBtn = getSaveBtn(el);
    expect(saveBtn.textContent?.trim()).toBe("Save changes (3)");

    // First save fails -> action error box appears with Retry; retrying succeeds in ONE WS call!
    saveBtn.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Modbus bus busy",
      );
    });

    requireEl<HTMLButtonElement>(el, ".mv-error-box .mv-retry-btn").click();
    await vi.waitFor(() => {
      const toast = document.getElementById("mv-fallback-toast");
      expect(toast?.classList.contains("is-success")).toBe(true);
      expect(toast?.textContent).toBe("Sent 3 settings to unit");
    });

    const setCalls = wsCalls.filter((c) => c.type === WS_COMMANDS.setUnitSettings);
    expect(setCalls).toHaveLength(2);
    expect(setCalls[1]).toMatchObject({
      type: WS_COMMANDS.setUnitSettings,
      unit: "slave_2",
      entry_id: "e1",
      settings: {
        keypad_low_airflow: 20,
        intensive_duration: 30,
        standby_close_flaps: false,
      },
    });
  });

  it("validates 0.5 °C German decimal temperature inputs, temperature min <= max, and calls Start program service", async () => {
    const callService = mockCallService(async () => undefined);
    const { hass } = makeSubHass(makeRichSettings({ language: "de" }), { callService });
    const el = mountSettingsCard({ unit: "slave_2", language: "de" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(4);
    });

    getSectionBtn(el, "programs").click();
    await el.updateComplete;

    // Start Interval program calls select.select_option.
    requireEl<HTMLButtonElement>(el, '[data-start-program="interval"]').click();
    await vi.waitFor(() => expect(callService).toHaveBeenCalledTimes(1));
    expect(callService.mock.calls[0]).toEqual([
      "select",
      "select_option",
      { entity_id: "select.living_operation_mode", option: "interval" },
    ]);

    // German comma decimal typing ("35,5") on min supply temp (> max 30,0) triggers temperature range validation!
    const minTempField = requireEl(el, `[data-field-key="${TEMPERATURE_MIN_KEY}"]`);
    const minTempInput = minTempField.querySelector<HTMLInputElement>("input.us-num-input")!;
    expect(minTempInput).not.toBeNull();
    expect(minTempInput.value).toBe("3,0");
    expect(minTempInput.getAttribute("inputmode")).toBe("decimal");

    await commitInput(el, minTempInput, "35,5");
    expect(getValidationAlert(el).textContent).toContain("35,5");
    expect(getValidationAlert(el).textContent).toContain("30,0");
    expect(getSaveBtn(el).disabled).toBe(true);

    // Raising max temp to "40,5" resolves validation cleanly.
    const maxTempField = requireEl(el, `[data-field-key="${TEMPERATURE_MAX_KEY}"]`);
    const maxTempInput = maxTempField.querySelector<HTMLInputElement>("input.us-num-input")!;
    expect(maxTempInput).not.toBeNull();
    await commitInput(el, maxTempInput, "40,5");
    expect(getValidationAlert(el).classList.contains("is-empty")).toBe(true);
    expect(getSaveBtn(el).disabled).toBe(false);
  });

  it("refreshes device settings via WS_SYNC_DEVICE_SETTINGS and copies sequentially per-target with Cancel support", async () => {
    const firstCopy = createDeferred<unknown>();
    const copyCalls: Array<Record<string, unknown>> = [];
    const syncCalls: Array<Record<string, unknown>> = [];

    const callWS = mockCallWS(async (msg) => {
      if (msg.type === WS_COMMANDS.syncDeviceSettings) {
        syncCalls.push(msg);
        return { synced_rooms: ["slave_2"], synced_tags: 20, synced_schedules: 0, errors: {} };
      }
      if (msg.type === WS_COMMANDS.copyDeviceSettings) {
        copyCalls.push(msg);
        if (copyCalls.length === 1) {
          return firstCopy.promise;
        }
        return { source_unit: "slave_2", results: [] };
      }
      return makeRichSettings();
    });

    const { hass } = makeSubHass(makeRichSettings(), { callWS });
    const el = mountSettingsCard({ unit: "slave_2", language: "en" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector('[data-action="refresh"]')).not.toBeNull();
    });

    // 1) Admin Refresh calls sync_device_settings and shows toast.
    requireEl<HTMLButtonElement>(el, '[data-action="refresh"]').click();
    await vi.waitFor(() => {
      expect(syncCalls).toHaveLength(1);
      expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
        "Device settings refreshed",
      );
    });
    expect(syncCalls[0]).toMatchObject({
      type: WS_COMMANDS.syncDeviceSettings,
      unit: "slave_2",
      include_schedule: false,
    });

    // 2) Open Copy panel, select all targets, start sequential copy, then Cancel mid-way!
    requireEl<HTMLButtonElement>(el, '[data-action="copy"]').click();
    await el.updateComplete;

    // Select all 3 targets.
    const selectAllBtn = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-copy-panel button") ?? [],
    ).find((b) => b.textContent?.trim() === "Select all");
    selectAllBtn?.click();
    await el.updateComplete;

    // Toggle one group off and back on to verify group filtering.
    const standbyGroupChip = requireEl<HTMLButtonElement>(el, '[data-copy-group="standby"]');
    standbyGroupChip.click();
    await el.updateComplete;
    expect(standbyGroupChip.getAttribute("aria-pressed")).toBe("false");

    const applyBtn = requireEl<HTMLButtonElement>(el, "[data-copy-apply]");
    expect(applyBtn.textContent).toContain("Copy to 3 rooms");
    applyBtn.click();
    await el.updateComplete;

    // Live progress shows 1 of 3 and Cancel button is visible.
    expect(requireEl(el, ".us-copy-progress").textContent).toContain("Copying unit 1 of 3");
    requireEl<HTMLButtonElement>(el, "[data-copy-cancel]").click();
    firstCopy.resolve({ source_unit: "slave_2", results: [] });

    await vi.waitFor(() => {
      const toast = document.getElementById("mv-fallback-toast");
      expect(toast?.classList.contains("is-warning")).toBe(true);
      expect(toast?.textContent).toBe("Copy cancelled after 1 of 3 rooms");
    });

    // Only 1 sequential call was sent; targets 2 and 3 were skipped cleanly!
    expect(copyCalls).toHaveLength(1);
    expect(copyCalls[0]).toMatchObject({
      type: WS_COMMANDS.copyDeviceSettings,
      source_unit: "slave_2",
      target_units: ["slave_3"],
    });
    expect(copyCalls[0].groups).not.toContain("standby");

    // 3) Full 1-target copy completes cleanly and closes panel.
    requireEl<HTMLButtonElement>(el, '[data-copy-target="slave_4"]').click();
    requireEl<HTMLButtonElement>(el, '[data-copy-target="slave_5"]').click();
    await el.updateComplete;
    requireEl<HTMLButtonElement>(el, "[data-copy-apply]").click();
    await vi.waitFor(() => {
      expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
        "Settings copied to 1 room",
      );
    });
    expect(el.shadowRoot?.querySelector(".us-copy-panel")).toBeNull();
  });

  it("listens to DEVICE_CONFIG_SELECT_UNIT_EVENT when sync_selected_unit=true, prevents switch on dirty drafts, honors force: true, and detaches on disconnect", async () => {
    const subscribedUnits: string[] = [];
    const { hass, subscribeMessage, push } = makeSubHass(
      makeRichSettings({ unit_key: "slave_2", name: "Living" }),
      {
        emitInitial: false,
      },
    );
    const origSub = hass.connection!.subscribeMessage!;
    hass.connection!.subscribeMessage = vi.fn(async (cb, msg) => {
      if (typeof msg.unit === "string") subscribedUnits.push(msg.unit);
      return origSub(cb, msg);
    });

    const el = mountSettingsCard(
      { unit: "slave_2", sync_selected_unit: true, language: "en" },
      hass,
    );
    await vi.waitFor(() => expect(subscribedUnits).toEqual(["slave_2"]));
    push(makeRichSettings({ unit_key: "slave_2", name: "Living" }));
    await el.updateComplete;

    // 1) Clean switch (no dirty drafts) updates unit subscription immediately.
    const cleanEv = new CustomEvent<DeviceConfigSelectUnitDetail>(DEVICE_CONFIG_SELECT_UNIT_EVENT, {
      detail: { unitKey: "slave_3", entryId: "e1" },
      cancelable: true,
    });
    window.dispatchEvent(cleanEv);
    expect(cleanEv.defaultPrevented).toBe(false);
    await vi.waitFor(() => expect(subscribedUnits).toEqual(["slave_2", "slave_3"]));
    push(makeRichSettings({ unit_key: "slave_3", name: "Bedroom" }));
    await el.updateComplete;

    // 2) Dirty draft causes ev.preventDefault() when force is not set!
    getSectionBtn(el, "keypad").click();
    await el.updateComplete;
    const lowSlider = requireEl(el, '[data-field-key="keypad_low_airflow"] mv-airflow-slider');
    lowSlider.dispatchEvent(
      new CustomEvent("airflow-commit", { detail: { value: 25 }, bubbles: true, composed: true }),
    );
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    const blockedEv = new CustomEvent<DeviceConfigSelectUnitDetail>(
      DEVICE_CONFIG_SELECT_UNIT_EVENT,
      {
        detail: { unitKey: "slave_4", entryId: "e1" },
        cancelable: true,
      },
    );
    window.dispatchEvent(blockedEv);
    expect(blockedEv.defaultPrevented).toBe(true);
    expect(subscribedUnits).toEqual(["slave_2", "slave_3"]); // Did NOT switch!

    // 3) Re-dispatching with force: true clears drafts and switches unit cleanly.
    const forceEv = new CustomEvent<DeviceConfigSelectUnitDetail>(DEVICE_CONFIG_SELECT_UNIT_EVENT, {
      detail: { unitKey: "slave_4", entryId: "e1", force: true },
      cancelable: true,
    });
    window.dispatchEvent(forceEv);
    expect(forceEv.defaultPrevented).toBe(false);
    await vi.waitFor(() => expect(subscribedUnits).toEqual(["slave_2", "slave_3", "slave_4"]));
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    // 4) Disconnecting detaches window listener cleanly.
    el.remove();
    const afterDetach = new CustomEvent<DeviceConfigSelectUnitDetail>(
      DEVICE_CONFIG_SELECT_UNIT_EVENT,
      {
        detail: { unitKey: "slave_5", entryId: "e1" },
        cancelable: true,
      },
    );
    window.dispatchEvent(afterDetach);
    expect(afterDetach.defaultPrevented).toBe(false);
    expect(subscribedUnits).toEqual(["slave_2", "slave_3", "slave_4"]);
    expect(subscribeMessage).toHaveBeenCalledTimes(3);
  });

  it("handles typing live updates, Enter/Escape, badInput, Discard focus return, readback mismatch toast, and 20s applied expiry", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(TEST_NOW_MS);

    let pushSub!: (p: UnitSettingsPayload) => void;
    let triggerMismatch = false;
    const callWS = mockCallWS(async (msg) => {
      if (msg.type === WS_COMMANDS.setUnitSettings) {
        if (triggerMismatch) {
          const next = sampleSettings();
          next.humidity_settings[0] = {
            ...next.humidity_settings[0],
            value: 62,
            write_status: "mismatch",
            write_status_detail: "Readback differed",
          };
          pushSub(next);
        }
        return { unit_key: "slave_2", applied: msg.settings };
      }
      return sampleSettings();
    });

    const { hass, push } = makeSubHass(sampleSettings(), { callWS });
    pushSub = push;
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;

    const humStart = getNumInput(el, 0);
    const co2Start = getNumInput(el, 1);

    // Live typing updates SVG trigger and confirm bar before blur; Escape restores previous draft.
    await typeInput(el, humStart, "68");
    expect(requireEl(el, "svg.us-curve-svg .us-svg-trigger").textContent?.trim()).toBe("68%");
    humStart.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await el.updateComplete;

    await typeInput(el, humStart, "99");
    expect(getValidationAlert(el).textContent).toContain("between 40 and 80%.");
    const escEv = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    humStart.dispatchEvent(escEv);
    await el.updateComplete;
    expect(escEv.defaultPrevented).toBe(true);
    expect(humStart.value).toBe("68");

    // BadInput triggers invalid raw state and blocks save.
    const badDesc = Object.getOwnPropertyDescriptor(co2Start, "validity");
    Object.defineProperty(co2Start, "validity", { configurable: true, value: { badInput: true } });
    await typeInput(el, co2Start, "");
    expect(getSaveBtn(el).disabled).toBe(true);
    if (badDesc) Object.defineProperty(co2Start, "validity", badDesc);
    else Reflect.deleteProperty(co2Start, "validity");

    // Discard restores focus to expanded disclosure button.
    getDiscardBtn(el).click();
    await el.updateComplete;
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(el.shadowRoot?.activeElement?.classList.contains("us-disclosure-btn")).toBe(true);

    // Optimistic applied expires after 20s if no WS push arrives.
    await commitInput(el, humStart, "72");
    getSaveBtn(el).click();
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;
    expect(humStart.value).toBe("72");

    await vi.advanceTimersByTimeAsync(20_100);
    await el.updateComplete;
    expect(humStart.value).toBe("60");

    // Immediate readback mismatch triggers warning toast.
    triggerMismatch = true;
    await commitInput(el, humStart, "74");
    getSaveBtn(el).click();
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;
    expect(document.getElementById("mv-fallback-toast")?.classList.contains("is-warning")).toBe(
      true,
    );
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain(
      "readback needs attention",
    );
  });

  it("recovers from fallback mode post-save refresh and service/copy errors cleanly", async () => {
    let wsCalls = 0;
    const callWS = mockCallWS(async (msg) => {
      wsCalls += 1;
      if (msg.type === WS_COMMANDS.setUnitSettings) {
        return { unit_key: "slave_2", applied: msg.settings };
      }
      if (msg.type === WS_COMMANDS.syncDeviceSettings) {
        throw new Error("Sync failed");
      }
      if (msg.type === WS_COMMANDS.copyDeviceSettings) {
        throw new Error("Copy failed");
      }
      return makeRichSettings();
    });
    const callService = mockCallService(async () => {
      throw new Error("Program start failed");
    });

    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      makeMockHass({ callWS, callService }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".us-curve-svg")).not.toBeNull();
    });

    // Fallback save refreshes payload after WS_SET_UNIT_SETTINGS.
    await commitInput(el, getNumInput(el, 0), "66");
    getSaveBtn(el).click();
    await vi.waitFor(() => expect(wsCalls).toBe(3));

    // Refresh error displays action error box and can be dismissed.
    requireEl<HTMLButtonElement>(el, '[data-action="refresh"]').click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("Sync failed");
    });
    requireEl<HTMLButtonElement>(el, 'button[aria-label="Close"]').click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-error-box")).toBeNull();

    // Start program error surfaces action error box.
    getSectionBtn(el, "programs").click();
    await el.updateComplete;
    requireEl<HTMLButtonElement>(el, '[data-start-program="interval"]').click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Program start failed",
      );
    });

    // Copy error surfaces action error box and keeps copy panel open.
    requireEl<HTMLButtonElement>(el, '[data-action="copy"]').click();
    await el.updateComplete;
    requireEl<HTMLButtonElement>(el, '[data-copy-target="slave_3"]').click();
    await el.updateComplete;
    requireEl<HTMLButtonElement>(el, "[data-copy-apply]").click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("Copy failed");
    });
    expect(el.shadowRoot?.querySelector(".us-copy-panel")).not.toBeNull();

    // Close button inside Copy panel closes it cleanly.
    const closeCopyBtn = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-copy-head button") ?? [],
    )[0];
    closeCopyBtn?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-copy-panel")).toBeNull();
  });

  it("exercises slider/stepper fine nudges, blur/flush typing, humidity/CO2 min>max alerts, copy target pruning, and fallback refresh/program actions", async () => {
    const callWS = mockCallWS(async (msg) => {
      if (msg.type === WS_COMMANDS.setUnitSettings) {
        return { unit_key: "slave_2", applied: msg.settings };
      }
      if (msg.type === WS_COMMANDS.syncDeviceSettings) {
        return { synced_rooms: ["slave_2"], synced_tags: 10, synced_schedules: 0, errors: {} };
      }
      return makeRichSettings();
    });
    const callService = mockCallService(async () => undefined);

    // 1) Fallback mode refresh & Start program trigger refresh().
    const fbEl = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      makeMockHass({ callWS, callService }),
    );
    await vi.waitFor(() => {
      expect(fbEl.shadowRoot?.querySelector(".us-curve-svg")).not.toBeNull();
    });
    requireEl<HTMLButtonElement>(fbEl, '[data-action="refresh"]').click();
    await vi.waitFor(() => {
      expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
        "Device settings refreshed",
      );
    });
    getSectionBtn(fbEl, "programs").click();
    await fbEl.updateComplete;
    requireEl<HTMLButtonElement>(fbEl, '[data-start-program="interval"]').click();
    await vi.waitFor(() => expect(callService).toHaveBeenCalledTimes(1));
    fbEl.remove();

    // 2) Subscribed mode: slider -/+ nudges, stepper -/+ nudges, blur/flush typing, humidity & CO2 min>max, copy target prune, and select-unit edge cases.
    const { hass, push } = makeSubHass(makeRichSettings(), { callWS });
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true, sync_selected_unit: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".us-curve-svg")).not.toBeNull();
    });

    // Non-CustomEvent, empty unitKey, and same-unit event are clean no-ops.
    window.dispatchEvent(new Event(DEVICE_CONFIG_SELECT_UNIT_EVENT));
    window.dispatchEvent(
      new CustomEvent(DEVICE_CONFIG_SELECT_UNIT_EVENT, { detail: { unitKey: "   " } }),
    );
    window.dispatchEvent(
      new CustomEvent(DEVICE_CONFIG_SELECT_UNIT_EVENT, {
        detail: { unitKey: "slave_2", entryId: "e1" },
      }),
    );

    // Stepper -/+ and slider -/+ nudges, plus slider cancel restoring previous non-undefined draft.
    const humStartField = requireEl(el, '[data-field-key="humidity_starting_point"]');
    const humStepBtns = humStartField.querySelectorAll<HTMLButtonElement>(".us-step-btn");
    humStepBtns[1]?.click(); // 60 -> 61
    await el.updateComplete;
    humStepBtns[0]?.click(); // 61 -> 60 (clears draft cleanly!)
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    const humMinField = requireEl(el, '[data-field-key="humidity_min_level"]');
    const humMinBtns = humMinField.querySelectorAll<HTMLButtonElement>(".us-step-btn");
    humMinBtns[1]?.click(); // 20 -> 30
    await el.updateComplete;
    // Preview then cancel restores 30 (non-undefined pre-drag draft).
    const humMinSlider = humMinField.querySelector("mv-airflow-slider")!;
    humMinSlider.dispatchEvent(
      new CustomEvent("airflow-preview", { detail: { value: 40 }, bubbles: true, composed: true }),
    );
    await el.updateComplete;
    humMinSlider.dispatchEvent(
      new CustomEvent("airflow-cancel", { bubbles: true, composed: true }),
    );
    await el.updateComplete;
    expect(humMinField.querySelector(".us-value-text")?.textContent?.trim()).toBe("30%");
    humMinBtns[0]?.click(); // 30 -> 20
    await el.updateComplete;

    // Humidity min > max and CO2 min > max trigger min_exceeds_max alerts.
    humMinSlider.dispatchEvent(
      new CustomEvent("airflow-commit", { detail: { value: 70 }, bubbles: true, composed: true }),
    );
    const co2MinSlider = requireEl(el, '[data-field-key="co2_min_level"]').querySelector(
      "mv-airflow-slider",
    )!;
    co2MinSlider.dispatchEvent(
      new CustomEvent("airflow-commit", { detail: { value: 90 }, bubbles: true, composed: true }),
    );
    await el.updateComplete;
    const alertText = getValidationAlert(el).textContent ?? "";
    expect(alertText).toContain("Humidity control curve");
    expect(alertText).toContain("CO₂ control curve");
    getDiscardBtn(el).click();
    await el.updateComplete;

    // Typing invalid text ("1e999"), empty text, and valid text with blur & uncommitted save flush.
    const humInput = getNumInput(el, 0);
    await commitInput(el, humInput, "65");
    await typeInput(el, humInput, "1e999");
    expect(getSaveBtn(el).disabled).toBe(true);
    humInput.dispatchEvent(new Event("blur"));
    await el.updateComplete;
    expect(humInput.value).toBe("65");

    await typeInput(el, humInput, "");
    humInput.dispatchEvent(new Event("blur"));
    await el.updateComplete;
    expect(humInput.value).toBe("65");

    // Uncommitted typing flushed automatically when clicking Save.
    await typeInput(el, humInput, "64");
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
        "Sent 1 setting to unit",
      );
    });

    // Copy panel: select all, deselect all, re-toggle group on, and prune offline target on WS push.
    requireEl<HTMLButtonElement>(el, '[data-action="copy"]').click();
    await el.updateComplete;
    const selectAllBtn = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-copy-subhead button") ?? [],
    )[0]!;
    selectAllBtn.click(); // select all
    await el.updateComplete;
    selectAllBtn.click(); // deselect all
    await el.updateComplete;
    requireEl<HTMLButtonElement>(el, '[data-copy-target="slave_3"]').click();
    const grp = requireEl<HTMLButtonElement>(el, '[data-copy-group="keypad"]');
    grp.click(); // off
    grp.click(); // back on
    await el.updateComplete;
    // Push payload where slave_3 goes offline -> pruned from _copyTargets cleanly.
    push(
      makeRichSettings({
        copy_targets: [
          makeUnitTarget({ key: "slave_3", name: "Bedroom", available: false }),
          makeUnitTarget({ key: "slave_4", name: "Office", available: true }),
        ],
      }),
    );
    await el.updateComplete;
    expect(requireEl<HTMLButtonElement>(el, "[data-copy-apply]").disabled).toBe(true);
  });

  it("handles decimal temperature out-of-range alert, multi-room copy completion, and mid-save disconnect recovery", async () => {
    const hanging = createDeferred<unknown>();
    let copyCount = 0;
    const callWS = mockCallWS(async (msg) => {
      if (msg.type === WS_COMMANDS.setUnitSettings) return hanging.promise;
      if (msg.type === WS_COMMANDS.copyDeviceSettings) {
        copyCount += 1;
        return { source_unit: "slave_2", results: [] };
      }
      return makeRichSettings();
    });

    const { hass } = makeSubHass(makeRichSettings(), { callWS });
    const el = mountSettingsCard({ unit: "slave_2", language: "en" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(4);
    });

    // 1) Out-of-range decimal temperature input (55 > 50.0 °C) formats decimal bounds in validation alert.
    getSectionBtn(el, "programs").click();
    await el.updateComplete;
    const maxField = requireEl(el, `[data-field-key="${TEMPERATURE_MAX_KEY}"]`);
    const maxInput = maxField.querySelector<HTMLInputElement>("input.us-num-input")!;
    await commitInput(el, maxInput, "55");
    expect(getValidationAlert(el).textContent).toContain("50.0");

    // Fix to 35.0 and start a hanging save, then disconnect & reconnect -> _saving resets cleanly!
    await commitInput(el, maxInput, "35.0");
    getSaveBtn(el).click();
    await el.updateComplete;
    expect(getSaveBtn(el).getAttribute("aria-busy")).toBe("true");
    el.remove();
    hanging.resolve({ unit_key: "slave_2", applied: {} });
    await Promise.resolve();
    document.body.appendChild(el);
    await el.updateComplete;
    expect(getSaveBtn(el).disabled).toBe(false);
    getDiscardBtn(el).click();
    await el.updateComplete;

    // 2) Multi-target (2 rooms) sequential Copy finishes with plural success toast.
    requireEl<HTMLButtonElement>(el, '[data-action="copy"]').click();
    await el.updateComplete;
    expect(el.getCardSize()).toBeGreaterThanOrEqual(6);
    requireEl<HTMLButtonElement>(el, '[data-copy-target="slave_3"]').click();
    requireEl<HTMLButtonElement>(el, '[data-copy-target="slave_4"]').click();
    await el.updateComplete;
    requireEl<HTMLButtonElement>(el, "[data-copy-apply]").click();
    await vi.waitFor(() => {
      expect(copyCount).toBe(2);
      expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
        "Settings copied to 2 rooms",
      );
    });
  });

  it("handles switch applied-state pruning, plural readback-issue toast, and invalid-raw select-unit block", async () => {
    let pushSub!: (p: UnitSettingsPayload) => void;
    let emitMismatch = false;
    const callWS = mockCallWS(async (msg) => {
      if (msg.type === WS_COMMANDS.setUnitSettings) {
        if (emitMismatch) {
          const next = makeRichSettings();
          next.humidity_settings[0] = {
            ...next.humidity_settings[0],
            value: 60,
            write_status: "mismatch",
            write_status_detail: "Diff",
          };
          pushSub(next);
        }
        return { unit_key: "slave_2", applied: msg.settings };
      }
      return makeRichSettings();
    });

    const { hass, push } = makeSubHass(makeRichSettings(), { callWS });
    pushSub = push;
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true, sync_selected_unit: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".us-curve-svg")).not.toBeNull();
    });

    // Save switch toggle, then push confirmed payload to prune switch entry from _appliedState.
    getSectionBtn(el, "standby").click();
    await el.updateComplete;
    requireEl<HTMLButtonElement>(
      el,
      '[data-field-key="standby_close_flaps"] button[role="switch"]',
    ).click();
    await el.updateComplete;
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
        "Sent 1 setting to unit",
      );
    });
    const confirmedSwitch = makeRichSettings();
    confirmedSwitch.device_switches.standby_close_flaps = makeSwitchSettingField({
      key: "standby_close_flaps",
      entity_id: "switch.living_flaps",
      value: false,
    });
    push(confirmedSwitch);
    await el.updateComplete;

    // Plural readback-issue toast when 2 settings save and one reports mismatch.
    emitMismatch = true;
    const humStartInput = requireEl<HTMLInputElement>(
      el,
      '[data-field-key="humidity_starting_point"] input.us-num-input',
    );
    const co2StartInput = requireEl<HTMLInputElement>(
      el,
      '[data-field-key="co2_starting_point"] input.us-num-input',
    );
    await commitInput(el, humStartInput, "67");
    await commitInput(el, co2StartInput, "850");
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
        "Sent 2 settings, but device readback needs attention",
      );
    });

    // Invalid raw typing blocks sibling select-unit event via ev.preventDefault().
    await typeInput(el, humStartInput, "1e999");
    const blockedEv = new CustomEvent<DeviceConfigSelectUnitDetail>(
      DEVICE_CONFIG_SELECT_UNIT_EVENT,
      {
        detail: { unitKey: "slave_9", entryId: null },
        cancelable: true,
      },
    );
    window.dispatchEvent(blockedEv);
    expect(blockedEv.defaultPrevented).toBe(true);
    expect(blockedEv.detail.blockedByUnitName).toBe("Living room");
  });

  it("clears dirty/invalid child VOC drafts when toggling two_sensor_voc_enabled off and saves only the toggle", async () => {
    const vocPayload = makeRichSettings();
    vocPayload.device_switches.two_sensor_voc_enabled = makeSwitchSettingField({
      key: "two_sensor_voc_enabled",
      entity_id: "switch.living_voc_enabled",
      value: true,
    });
    vocPayload.device_settings.two_sensor_voc_min_supply_airflow = makeSettingField({
      key: "two_sensor_voc_min_supply_airflow",
      entity_id: "number.living_voc_min",
      value: 20,
      min_value: 0,
      max_value: 100,
      step: 1,
      unit: "m³/h",
    });
    vocPayload.device_settings.two_sensor_voc_delay = makeSettingField({
      key: "two_sensor_voc_delay",
      entity_id: "number.living_voc_delay",
      value: 10,
      min_value: 0,
      max_value: 120,
      step: 1,
      unit: "min",
    });

    const savedBatches: Array<Record<string, unknown>> = [];
    const callWS = mockCallWS(async (msg) => {
      if (msg.type === WS_COMMANDS.setUnitSettings) {
        savedBatches.push(msg.settings as Record<string, unknown>);
        return { unit_key: "slave_2", applied: msg.settings };
      }
      return vocPayload;
    });

    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      makeMockHass({ callWS }),
    );
    await vi.waitFor(() => {
      expect(
        el.shadowRoot?.querySelector('[data-field-key="two_sensor_voc_threshold"]'),
      ).not.toBeNull();
    });

    // Enter an out-of-range / invalid raw value on VOC threshold and a dirty value on VOC delay.
    const vocThreshInput = requireEl<HTMLInputElement>(
      el,
      '[data-field-key="two_sensor_voc_threshold"] input.us-num-input',
    );
    const vocDelayInput = requireEl<HTMLInputElement>(
      el,
      '[data-field-key="two_sensor_voc_delay"] input.us-num-input',
    );
    await typeInput(el, vocThreshInput, "99999");
    await commitInput(el, vocDelayInput, "30");
    expect(getSaveBtn(el).disabled).toBe(true);

    // Toggling two_sensor_voc_enabled off clears all child VOC drafts/invalid states and immediately enables Save.
    requireEl<HTMLButtonElement>(
      el,
      '[data-field-key="two_sensor_voc_enabled"] button[role="switch"]',
    ).click();
    await el.updateComplete;
    expect(getSaveBtn(el).disabled).toBe(false);

    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(savedBatches).toHaveLength(1);
    });
    expect(savedBatches[0]).toEqual({ two_sensor_voc_enabled: false });
  });

  it("treats lone '.' or ',' on decimal steppers as incomplete edits without premature error alerts and blocks switching while saving or copying", async () => {
    const saveGate = createDeferred<unknown>();
    const copyGate = createDeferred<unknown>();
    const callWS = mockCallWS(async (msg) => {
      if (msg.type === WS_COMMANDS.setUnitSettings) {
        await saveGate.promise;
        return { unit_key: "slave_2", applied: msg.settings };
      }
      if (msg.type === WS_COMMANDS.copyDeviceSettings) {
        await copyGate.promise;
        return { source_unit: "slave_2", results: [] };
      }
      return makeRichSettings();
    });

    const el = mountSettingsCard(
      { unit: "slave_2", entry_id: "entry_a", language: "en", sync_selected_unit: true },
      makeMockHass({ callWS }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector('[data-section="programs"]')).not.toBeNull();
    });

    // Expand Programs and make one dirty change so the Save bar is visible.
    getSectionBtn(el, "programs").click();
    await el.updateComplete;
    const minTempInput = requireEl<HTMLInputElement>(
      el,
      '[data-field-key="temperature_program_min_supply_temp"] input.us-num-input',
    );
    const maxTempInput = requireEl<HTMLInputElement>(
      el,
      '[data-field-key="temperature_program_max_supply_temp"] input.us-num-input',
    );
    await commitInput(el, maxTempInput, "29.5");
    expect(getSaveBtn(el).disabled).toBe(false);

    // Typing a lone "." or "," keeps Save disabled without setting aria-invalid or flashing validation alert.
    await typeInput(el, minTempInput, ".");
    expect(minTempInput.getAttribute("aria-invalid")).toBeNull();
    expect(getValidationAlert(el).classList.contains("is-empty")).toBe(true);
    expect(getSaveBtn(el).disabled).toBe(true);

    await typeInput(el, minTempInput, ",");
    expect(minTempInput.getAttribute("aria-invalid")).toBeNull();
    expect(getSaveBtn(el).disabled).toBe(true);

    // Completing the decimal re-enables Save.
    await typeInput(el, minTempInput, ",5");
    expect(minTempInput.getAttribute("aria-invalid")).toBeNull();
    expect(getSaveBtn(el).disabled).toBe(false);

    // Non-numeric text immediately flags invalid.
    await typeInput(el, minTempInput, ".x");
    expect(minTempInput.getAttribute("aria-invalid")).toBe("true");
    expect(getSaveBtn(el).disabled).toBe(true);

    // Blur restores formatted value and clears invalid state.
    minTempInput.dispatchEvent(new Event("blur", { bubbles: true }));
    await el.updateComplete;
    expect(minTempInput.getAttribute("aria-invalid")).toBeNull();
    expect(getSaveBtn(el).disabled).toBe(false);

    // Different entry_id events are ignored before setting handled=true or preventing default.
    const otherEntryEv = new CustomEvent<DeviceConfigSelectUnitDetail>(
      DEVICE_CONFIG_SELECT_UNIT_EVENT,
      {
        detail: { unitKey: "slave_3", entryId: "entry_b", handled: false },
        cancelable: true,
      },
    );
    window.dispatchEvent(otherEntryEv);
    expect(otherEntryEv.defaultPrevented).toBe(false);
    expect(otherEntryEv.detail.handled).toBe(false);

    // Active save blocks same-entry sibling switching.
    getSaveBtn(el).click();
    await el.updateComplete;
    const duringSaveEv = new CustomEvent<DeviceConfigSelectUnitDetail>(
      DEVICE_CONFIG_SELECT_UNIT_EVENT,
      {
        detail: { unitKey: "slave_3", entryId: "entry_a", checkOnly: true, handled: false },
        cancelable: true,
      },
    );
    window.dispatchEvent(duringSaveEv);
    expect(duringSaveEv.detail.handled).toBe(true);
    expect(duringSaveEv.defaultPrevented).toBe(true);
    expect(duringSaveEv.detail.blockedByUnitName).toBe("Living room");
    saveGate.resolve({});
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    });

    // Active copy also blocks same-entry sibling switching.
    requireEl<HTMLButtonElement>(el, '[data-action="copy"]').click();
    await el.updateComplete;
    requireEl<HTMLButtonElement>(el, '[data-copy-target="slave_3"]').click();
    await el.updateComplete;
    requireEl<HTMLButtonElement>(el, "[data-copy-apply]").click();
    await el.updateComplete;
    const duringCopyEv = new CustomEvent<DeviceConfigSelectUnitDetail>(
      DEVICE_CONFIG_SELECT_UNIT_EVENT,
      {
        detail: { unitKey: "slave_3", entryId: "entry_a", checkOnly: true, handled: false },
        cancelable: true,
      },
    );
    window.dispatchEvent(duringCopyEv);
    expect(duringCopyEv.defaultPrevented).toBe(true);
    copyGate.resolve({});
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".us-copy-panel")).toBeNull();
    });

    // Changing entry_id via setConfig resets target scope cleanly and re-announces sibling readiness.
    el.setConfig({
      unit: "slave_2",
      entry_id: "entry_b",
      language: "en",
      sync_selected_unit: true,
    });
    await el.updateComplete;
  });

  it("edits, validates (0–180 s), and saves keypad_enabled, mode_led_on_time, and status_led_on_time", async () => {
    const wsCalls: Array<Record<string, unknown>> = [];
    const payload = makeRichSettings({
      language: "de",
      device_settings: {
        ...makeRichSettings().device_settings,
        mode_led_on_time: makeSettingField({
          key: "mode_led_on_time",
          entity_id: "number.living_mode_led_on_time",
          value: 10,
          min_value: 0,
          max_value: 180,
          step: 1,
          unit: "s",
        }),
        status_led_on_time: makeSettingField({
          key: "status_led_on_time",
          entity_id: "number.living_status_led_on_time",
          value: 10,
          min_value: 0,
          max_value: 180,
          step: 1,
          unit: "s",
        }),
      },
      device_switches: {
        ...makeRichSettings().device_switches,
        keypad_enabled: makeSwitchSettingField({
          key: "keypad_enabled",
          entity_id: "switch.living_keypad_enabled",
          value: true,
        }),
      },
    });

    const callWS = mockCallWS(async (msg) => {
      wsCalls.push(msg);
      if (msg.type === WS_COMMANDS.setUnitSettings) {
        return { unit_key: "slave_2", applied: msg.settings };
      }
      return payload;
    });
    const { hass } = makeSubHass(payload, { callWS });
    const el = mountSettingsCard({ unit: "slave_2", language: "de" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(4);
    });

    // Toggle keypad_enabled off.
    getSectionBtn(el, "keypad").click();
    await el.updateComplete;
    requireEl<HTMLButtonElement>(
      el,
      '[data-field-key="keypad_enabled"] button[role="switch"]',
    ).click();
    await el.updateComplete;

    // Expand Standby: test out-of-range German validation for seconds, then pick valid chips.
    getSectionBtn(el, "standby").click();
    await el.updateComplete;
    const modeInput = requireEl<HTMLInputElement>(
      el,
      '[data-field-key="mode_led_on_time"] input.us-num-input',
    );
    await commitInput(el, modeInput, "200");
    expect(getValidationAlert(el).textContent).toContain("180\u00a0s");
    expect(getSaveBtn(el).disabled).toBe(true);

    // Click quick chip 30 s on mode_led_on_time and 180 s on status_led_on_time.
    const modeChip30 = requireEl(
      el,
      '[data-field-key="mode_led_on_time"]',
    ).querySelector<HTMLButtonElement>('.us-quick-chip[data-chip-value="30"]');
    const statusChip180 = requireEl(
      el,
      '[data-field-key="status_led_on_time"]',
    ).querySelector<HTMLButtonElement>('.us-quick-chip[data-chip-value="180"]');
    expect(modeChip30?.textContent?.trim()).toBe("30\u00a0s");
    expect(statusChip180?.textContent?.trim()).toBe("180\u00a0s");
    modeChip30?.click();
    statusChip180?.click();
    await el.updateComplete;

    expect(getSaveBtn(el).disabled).toBe(false);
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(wsCalls.some((c) => c.type === WS_COMMANDS.setUnitSettings)).toBe(true);
    });
    const setCall = wsCalls.find((c) => c.type === WS_COMMANDS.setUnitSettings);
    expect(setCall).toMatchObject({
      type: WS_COMMANDS.setUnitSettings,
      unit: "slave_2",
      settings: {
        mode_led_on_time: 30,
        status_led_on_time: 180,
        keypad_enabled: false,
      },
    });
  });

  it("allows admins to edit, validate raw input, save, and settle optimistic values when entity_id is null, and clears drafts on live admin revocation", async () => {
    const base = makeRichSettings();
    const stripEntities = (src: UnitSettingsPayload): UnitSettingsPayload => ({
      ...src,
      humidity_settings: src.humidity_settings.map((f) => ({
        ...f,
        enabled: true,
        entity_id: null,
      })),
      co2_settings: src.co2_settings.map((f) => ({
        ...f,
        enabled: true,
        entity_id: null,
      })),
      device_settings: Object.fromEntries(
        Object.entries(src.device_settings).map(([k, f]) => [
          k,
          { ...f, enabled: k !== "intensive_airflow", entity_id: null },
        ]),
      ),
      device_switches: Object.fromEntries(
        Object.entries(src.device_switches).map(([k, f]) => [
          k,
          { ...f, enabled: true, entity_id: null },
        ]),
      ),
    });

    const initialPayload = stripEntities(base);
    const savedBatches: Array<Record<string, unknown>> = [];
    const callWS = mockCallWS(async (msg) => {
      if (msg.type === WS_COMMANDS.setUnitSettings) {
        savedBatches.push(msg.settings as Record<string, unknown>);
        return { unit_key: "slave_2", applied: msg.settings };
      }
      return initialPayload;
    });
    const { hass, push } = makeSubHass(initialPayload, { callWS });
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".us-curve-svg")).not.toBeNull();
    });

    // Unsupported device setting (enabled: false) stays disabled; supported settings with entity_id: null stay enabled.
    getSectionBtn(el, "keypad").click();
    getSectionBtn(el, "standby").click();
    await el.updateComplete;

    const unsupportedSlider = requireEl(
      el,
      '[data-field-key="intensive_airflow"] mv-airflow-slider',
    ) as HTMLElement & { disabled: boolean };
    expect(unsupportedSlider.disabled).toBe(true);

    const lowSlider = requireEl(
      el,
      '[data-field-key="keypad_low_airflow"] mv-airflow-slider',
    ) as HTMLElement & { disabled: boolean };
    expect(lowSlider.disabled).toBe(false);
    lowSlider.dispatchEvent(
      new CustomEvent("airflow-commit", { detail: { value: 20 }, bubbles: true, composed: true }),
    );
    await el.updateComplete;

    const flapSwitch = requireEl<HTMLButtonElement>(
      el,
      '[data-field-key="standby_close_flaps"] button[role="switch"]',
    );
    expect(flapSwitch.disabled).toBe(false);
    flapSwitch.click();
    await el.updateComplete;

    // Raw invalid input on humidity_starting_point (entity_id: null) triggers validation and blocks Save.
    const humStartInput = requireEl<HTMLInputElement>(
      el,
      '[data-field-key="humidity_starting_point"] input.us-num-input',
    );
    expect(humStartInput.disabled).toBe(false);
    await typeInput(el, humStartInput, "1e999");
    expect(getValidationAlert(el).classList.contains("is-empty")).toBe(false);
    expect(getSaveBtn(el).disabled).toBe(true);

    // Replacing with valid uncommitted typing flushes cleanly on Save.
    await typeInput(el, humStartInput, "66");
    expect(getSaveBtn(el).disabled).toBe(false);
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(savedBatches).toHaveLength(1);
    });
    expect(savedBatches[0]).toEqual({
      humidity_starting_point: 66,
      keypad_low_airflow: 20,
      standby_close_flaps: false,
    });
    // Optimistic applied value stays displayed until WS push confirms it.
    expect(humStartInput.value).toBe("66");

    const confirmed = stripEntities(makeRichSettings());
    confirmed.humidity_settings[0].value = 66;
    confirmed.device_settings.keypad_low_airflow.value = 20;
    confirmed.device_switches.standby_close_flaps.value = false;
    push(confirmed);
    await el.updateComplete;
    expect(humStartInput.value).toBe("66");
    expect(flapSwitch.getAttribute("aria-checked")).toBe("false");

    // Stage a new draft + open copy panel, then revoke admin via live WS push -> clears drafts & hides save bar!
    lowSlider.dispatchEvent(
      new CustomEvent("airflow-commit", { detail: { value: 25 }, bubbles: true, composed: true }),
    );
    requireEl<HTMLButtonElement>(el, '[data-action="copy"]').click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".us-copy-panel")).not.toBeNull();

    push({ ...confirmed, can_manage: false, device_url: null });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(el.shadowRoot?.querySelector(".us-copy-panel")).toBeNull();
    expect(lowSlider.disabled).toBe(true);
    expect(flapSwitch.disabled).toBe(true);
    expect(humStartInput.disabled).toBe(true);
  });

  it("aborts in-flight sequential copy cleanly on live admin revocation and blocks non-admin refresh/copy calls", async () => {
    const firstCopy = createDeferred<unknown>();
    const wsCalls: Array<Record<string, unknown>> = [];
    const callWS = mockCallWS(async (msg) => {
      wsCalls.push(msg);
      if (msg.type === WS_COMMANDS.syncDeviceSettings) {
        throw new Error("Sync temporarily unavailable");
      }
      if (msg.type === WS_COMMANDS.copyDeviceSettings) {
        return firstCopy.promise;
      }
      return makeRichSettings();
    });

    const { hass, push } = makeSubHass(makeRichSettings(), { callWS });
    const el = mountSettingsCard({ unit: "slave_2", language: "en" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector('[data-action="copy"]')).not.toBeNull();
    });

    // 1) Trigger an admin error banner, then confirm live admin revocation clears it cleanly.
    requireEl<HTMLButtonElement>(el, '[data-action="refresh"]').click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Sync temporarily unavailable",
      );
    });
    push(makeRichSettings({ can_manage: false, device_url: null }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-error-box")).toBeNull();

    // 2) Restore admin, start a 3-target sequential copy, and revoke admin mid-flight.
    push(makeRichSettings({ can_manage: true }));
    await el.updateComplete;
    requireEl<HTMLButtonElement>(el, '[data-action="copy"]').click();
    await el.updateComplete;
    requireEl<HTMLButtonElement>(el, '[data-copy-target="slave_3"]').click();
    requireEl<HTMLButtonElement>(el, '[data-copy-target="slave_4"]').click();
    requireEl<HTMLButtonElement>(el, '[data-copy-target="slave_5"]').click();
    await el.updateComplete;
    requireEl<HTMLButtonElement>(el, "[data-copy-apply]").click();
    await el.updateComplete;

    expect(requireEl(el, ".us-copy-progress").textContent).toContain("Copying unit 1 of 3");
    expect(wsCalls.filter((c) => c.type === WS_COMMANDS.copyDeviceSettings)).toHaveLength(1);

    // Revoke admin permission while target 1 is still in flight.
    push(makeRichSettings({ can_manage: false, device_url: null }));
    await el.updateComplete;

    expect(el.shadowRoot?.querySelector(".us-copy-panel")).toBeNull();
    expect(el.shadowRoot?.querySelector(".mv-error-box")).toBeNull();

    // Even when target 1 rejects with Unauthorized afterwards, no error banner appears
    // and no follow-up copy calls are dispatched for targets 2 or 3.
    firstCopy.reject(new Error("Unauthorized"));
    await Promise.resolve();
    await el.updateComplete;

    expect(wsCalls.filter((c) => c.type === WS_COMMANDS.copyDeviceSettings)).toHaveLength(1);
    expect(el.shadowRoot?.querySelector(".mv-error-box")).toBeNull();

    // 3) Non-admin entry guards prevent direct refresh/copy invocations from dispatching WS calls.
    const internal = el as unknown as {
      _refreshSettings: () => Promise<void>;
      _runSequentialCopy: () => Promise<void>;
    };
    const syncCallsBefore = wsCalls.filter((c) => c.type === WS_COMMANDS.syncDeviceSettings).length;
    await internal._refreshSettings();
    await internal._runSequentialCopy();
    expect(wsCalls.filter((c) => c.type === WS_COMMANDS.syncDeviceSettings)).toHaveLength(
      syncCallsBefore,
    );
    expect(wsCalls.filter((c) => c.type === WS_COMMANDS.copyDeviceSettings)).toHaveLength(1);

    // 4) Copy trigger wires aria-controls, focuses inside the popout on open, and auto-closes when copy_targets becomes empty.
    push(makeRichSettings({ can_manage: true }));
    await el.updateComplete;
    const copyTrigger = requireEl<HTMLButtonElement>(el, '[data-action="copy"]');
    copyTrigger.click();
    await el.updateComplete;
    const copyPanel = requireEl<HTMLElement>(el, ".us-copy-panel");
    expect(copyPanel.id).toMatch(/^us\d+-copy-panel$/);
    expect(copyTrigger.getAttribute("aria-controls")).toBe(copyPanel.id);
    await vi.waitFor(() => {
      expect(copyPanel.contains(el.shadowRoot?.activeElement ?? null)).toBe(true);
    });

    push(makeRichSettings({ can_manage: true, copy_targets: [] }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-copy-panel")).toBeNull();
  });

  it("closes the copy popout on Escape (restoring focus) and on outside pointerdown while ignoring inside pointerdown", async () => {
    const { hass } = makeSubHass(makeRichSettings({ can_manage: true }));
    const el = mountSettingsCard({ unit: "slave_2", language: "en" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector('[data-action="copy"]')).not.toBeNull();
    });

    const copyTrigger = requireEl<HTMLButtonElement>(el, '[data-action="copy"]');
    copyTrigger.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-copy-panel")).not.toBeNull();

    // Escape closes the popout and restores focus to the copy trigger.
    const escEv = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(escEv);
    await el.updateComplete;
    expect(escEv.defaultPrevented).toBe(true);
    expect(el.shadowRoot?.querySelector(".us-copy-panel")).toBeNull();
    expect(el.shadowRoot?.activeElement).toBe(copyTrigger);

    // Re-open: pointerdown inside `.us-copy-anchor` keeps it open; outside closes it.
    copyTrigger.click();
    await el.updateComplete;
    const copyPanel = requireEl<HTMLElement>(el, ".us-copy-panel");
    copyPanel.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-copy-panel")).not.toBeNull();

    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-copy-panel")).toBeNull();
  });

  it("renders inline transient confirmed checks on sliders, steppers, and switches without empty slider footers, auto-clears after 4 s, and re-triggers on new saves", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(TEST_NOW_MS);

    const makeConfirmedPayload = (
      lowVal: number,
      lowStatus: "confirmed" | "pending" | "failed" | null,
      durStatus: "confirmed" | "pending" | null,
      flapStatus: "confirmed" | "mismatch" | null,
    ): UnitSettingsPayload => {
      const p = makeRichSettings();
      p.device_settings.keypad_low_airflow = {
        ...p.device_settings.keypad_low_airflow,
        value: lowVal,
        write_status: lowStatus,
        write_status_detail: lowStatus === "failed" ? "Timeout" : null,
      };
      p.device_settings.intensive_duration = {
        ...p.device_settings.intensive_duration,
        write_status: durStatus,
        write_status_detail: null,
      };
      p.device_switches.standby_close_flaps = {
        ...p.device_switches.standby_close_flaps,
        write_status: flapStatus,
        write_status_detail: flapStatus === "mismatch" ? "Diff" : null,
      };
      return p;
    };

    const callWS = mockCallWS(async (msg) => {
      if (msg.type === WS_COMMANDS.setUnitSettings) {
        return { unit_key: "slave_2", applied: msg.settings };
      }
      return makeConfirmedPayload(10, "confirmed", "confirmed", "confirmed");
    });

    const { hass, push } = makeSubHass(
      makeConfirmedPayload(10, "confirmed", "confirmed", "confirmed"),
      { callWS },
    );
    const el = mountSettingsCard({ unit: "slave_2", language: "en" }, hass);
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;

    getSectionBtn(el, "keypad").click();
    getSectionBtn(el, "standby").click();
    await el.updateComplete;

    // 1) Initial mount silently seeds pre-existing confirmed states without flashing stale green checks.
    const lowField = requireEl(el, '[data-field-key="keypad_low_airflow"]');
    const durField = requireEl(el, '[data-field-key="intensive_duration"]');
    const flapField = requireEl(el, '[data-field-key="standby_close_flaps"]');
    expect(lowField.querySelector(".us-write-tag.is-confirmed")).toBeNull();
    expect(durField.querySelector(".us-write-tag.is-confirmed")).toBeNull();
    expect(flapField.querySelector(".us-write-tag.is-confirmed")).toBeNull();
    expect(lowField.querySelector(".us-field-foot")).toBeNull();

    // 2) New confirmed transitions render inline inside .us-field-label-wrap (zero numeric readout shift!)
    // on sliders and steppers, and inside .us-switch-label-row on switches.
    const nextConfirmed = makeConfirmedPayload(15, "confirmed", "confirmed", "confirmed");
    nextConfirmed.device_settings.intensive_duration = {
      ...nextConfirmed.device_settings.intensive_duration,
      value: 20,
    };
    nextConfirmed.device_switches.standby_close_flaps = {
      ...nextConfirmed.device_switches.standby_close_flaps,
      value: false,
    };
    push(nextConfirmed);
    await el.updateComplete;
    expect(
      lowField.querySelector(".us-field-label-wrap .us-write-tag.is-confirmed"),
    ).not.toBeNull();
    expect(lowField.querySelector(".us-field-foot")).toBeNull();
    expect(
      durField.querySelector(".us-field-label-wrap .us-write-tag.is-confirmed"),
    ).not.toBeNull();
    expect(durField.querySelector(".us-field-foot .us-write-tag")).toBeNull();
    expect(
      flapField.querySelector(".us-switch-label-row .us-write-tag.is-confirmed"),
    ).not.toBeNull();

    // 3) After 4 s, confirmed checks clear automatically; unchanged push does NOT re-show them.
    await vi.advanceTimersByTimeAsync(4_100);
    await el.updateComplete;
    expect(lowField.querySelector(".us-write-tag.is-confirmed")).toBeNull();
    expect(durField.querySelector(".us-write-tag.is-confirmed")).toBeNull();
    expect(flapField.querySelector(".us-write-tag.is-confirmed")).toBeNull();

    push(nextConfirmed);
    await el.updateComplete;
    expect(lowField.querySelector(".us-write-tag.is-confirmed")).toBeNull();

    // 4) Transitioning to non-confirmed statuses renders persistent tags in footer / switch row.
    push(makeConfirmedPayload(15, "failed", "pending", "mismatch"));
    await el.updateComplete;
    expect(lowField.querySelector(".us-field-foot .us-write-tip.is-error")).not.toBeNull();
    expect(durField.querySelector(".us-field-foot .us-write-tag.is-pending")).not.toBeNull();
    expect(flapField.querySelector(".us-switch-label-row .us-write-tip.is-warn")).not.toBeNull();
    await vi.advanceTimersByTimeAsync(5_000);
    await el.updateComplete;
    expect(lowField.querySelector(".us-field-foot .us-write-tip.is-error")).not.toBeNull();
    expect(durField.querySelector(".us-field-foot .us-write-tag.is-pending")).not.toBeNull();

    // 5) Saving keypad_low_airflow again and receiving confirmed re-triggers the transient check,
    // and clearing to null hides it cleanly.
    const lowSlider = lowField.querySelector("mv-airflow-slider")!;
    lowSlider.dispatchEvent(
      new CustomEvent("airflow-commit", { detail: { value: 20 }, bubbles: true, composed: true }),
    );
    await el.updateComplete;
    getSaveBtn(el).click();
    await vi.advanceTimersByTimeAsync(10);
    push(makeConfirmedPayload(20, "confirmed", "confirmed", null));
    await el.updateComplete;
    expect(
      lowField.querySelector(".us-field-label-wrap .us-write-tag.is-confirmed"),
    ).not.toBeNull();

    // Another immediate confirmed update for the same key resets timer; clearing to null hides it.
    push(makeConfirmedPayload(25, "confirmed", null, null));
    await el.updateComplete;
    expect(
      lowField.querySelector(".us-field-label-wrap .us-write-tag.is-confirmed"),
    ).not.toBeNull();
    expect(durField.querySelector(".us-write-tag.is-confirmed")).toBeNull();
    push(makeConfirmedPayload(25, null, null, null));
    await el.updateComplete;
    expect(lowField.querySelector(".us-write-tag.is-confirmed")).toBeNull();
  });

  it("renders unobtrusive secondary °F hint for Imperial users and delays < min range errors while typing", async () => {
    const payload = makeRichSettings();
    const { hass } = makeSubHass(payload, {
      config: { unit_system: { temperature: "°F" } },
    });
    const el = mountSettingsCard({ unit: "slave_2", language: "en" }, hass);
    await vi.waitFor(() => {
      expect(
        el.shadowRoot?.querySelector('.us-disclosure-btn[data-section="programs"]'),
      ).not.toBeNull();
    });

    getSectionBtn(el, "programs").click();
    await el.updateComplete;
    // Secondary °F bracket hint appears next to native °C temperature bounds.
    const imperialHint = el.shadowRoot?.querySelector(".us-imperial-hint");
    expect(imperialHint?.textContent).toContain("°F");

    // Typing a partial prefix below min (e.g. "1" when standby_sample_time min is 5) does not flash an error alert before blur.
    getSectionBtn(el, "standby").click();
    await el.updateComplete;
    const sampleInput = requireEl<HTMLInputElement>(
      el,
      '[data-field-key="standby_sample_time"] input.us-num-input',
    );
    sampleInput.value = "1";
    sampleInput.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    expect(getValidationAlert(el)?.classList.contains("is-empty")).toBe(true);
    expect(getSaveBtn(el).disabled).toBe(true);

    // Blurring surfaces the out-of-range alert cleanly.
    sampleInput.dispatchEvent(new Event("blur", { bubbles: true }));
    await el.updateComplete;
    expect(getValidationAlert(el)?.classList.contains("is-empty")).toBe(false);
    expect(getValidationAlert(el)?.textContent?.trim()).not.toBe("");
  });
});
