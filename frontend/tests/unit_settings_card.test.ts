import { describe, expect, it, vi } from "vitest";

import { MeltemUnitSettingsCard } from "../src/cards/unit_settings/unit-settings-card.ts";
import {
  TEMPERATURE_MAX_KEY,
  TEMPERATURE_MIN_KEY,
  type UnitSettingsCardConfig,
} from "../src/cards/unit_settings/unit-settings-logic.ts";
import type { MeltemTooltip } from "../src/components/tooltip.ts";
import type { UnitSettingsPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import { WS_COMMANDS } from "../src/shared/ws_commands.ts";
import {
  makeSettingField,
  makeSwitchSettingField,
  makeUnitTarget,
  makeUnitSettingsPayload as sampleSettings,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  makeMockHass,
  makeSubHass,
  mockCallWS,
} from "./helpers/hass.ts";
import {
  CARD_TAG,
  getNumInput,
  getNumInputs,
  mountSettingsCard,
  requireEl,
} from "./helpers/unit_settings.ts";

defineElementOnce(CARD_TAG, MeltemUnitSettingsCard);

function getSaveBtn(card: MeltemUnitSettingsCard): HTMLButtonElement {
  return requireEl<HTMLButtonElement>(card, ".mv-confirm-bar .mv-btn-primary");
}

function getSectionBtn(host: HTMLElement, section: string): HTMLButtonElement {
  return requireEl<HTMLButtonElement>(host, `.us-disclosure-btn[data-section="${section}"]`);
}

function makeFullProfilePayload(overrides: Partial<UnitSettingsPayload> = {}): UnitSettingsPayload {
  return sampleSettings({
    profile_label: "M-WRG-II (-FC VOC)",
    device_settings_synced_count: 33,
    device_settings_total_count: 33,
    copy_targets: [
      makeUnitTarget({ key: "slave_3", name: "Bedroom", available: true }),
      makeUnitTarget({ key: "slave_4", name: "Office", available: true }),
      makeUnitTarget({ key: "slave_5", name: "Cellar", available: false }),
    ],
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
      keypad_key4_supply_airflow: makeSettingField({
        key: "keypad_key4_supply_airflow",
        entity_id: "number.living_key4_supply",
        value: 70,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      keypad_key4_extract_airflow: makeSettingField({
        key: "keypad_key4_extract_airflow",
        entity_id: "number.living_key4_extract",
        value: 70,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      interval_operating_airflow: makeSettingField({
        key: "interval_operating_airflow",
        entity_id: "number.living_int_op_flow",
        value: 30,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      interval_pause_airflow: makeSettingField({
        key: "interval_pause_airflow",
        entity_id: "number.living_int_pause_flow",
        value: 0,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      interval_operating_time: makeSettingField({
        key: "interval_operating_time",
        entity_id: "number.living_int_op_time",
        value: 60,
        min_value: 1,
        max_value: 1440,
        step: 1,
        unit: "min",
      }),
      interval_pause_time: makeSettingField({
        key: "interval_pause_time",
        entity_id: "number.living_int_pause_time",
        value: 60,
        min_value: 1,
        max_value: 1440,
        step: 1,
        unit: "min",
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
      night_ventilation_supply_airflow: makeSettingField({
        key: "night_ventilation_supply_airflow",
        entity_id: "number.living_night_sup",
        value: 10,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      night_ventilation_extract_airflow: makeSettingField({
        key: "night_ventilation_extract_airflow",
        entity_id: "number.living_night_ext",
        value: 10,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      night_ventilation_duration: makeSettingField({
        key: "night_ventilation_duration",
        entity_id: "number.living_night_dur",
        value: 360,
        min_value: 0,
        max_value: 1440,
        step: 1,
        unit: "min",
      }),
      cross_air_supply_mode_supply_airflow: makeSettingField({
        key: "cross_air_supply_mode_supply_airflow",
        entity_id: "number.living_ca_ss",
        value: 50,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      cross_air_supply_mode_extract_airflow: makeSettingField({
        key: "cross_air_supply_mode_extract_airflow",
        entity_id: "number.living_ca_se",
        value: 0,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      cross_air_extract_mode_supply_airflow: makeSettingField({
        key: "cross_air_extract_mode_supply_airflow",
        entity_id: "number.living_ca_es",
        value: 0,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      cross_air_extract_mode_extract_airflow: makeSettingField({
        key: "cross_air_extract_mode_extract_airflow",
        entity_id: "number.living_ca_ee",
        value: 50,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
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
        value: 5,
        min_value: 5,
        max_value: 255,
        step: 1,
        unit: "min",
      }),
      standby_sample_airflow: makeSettingField({
        key: "standby_sample_airflow",
        entity_id: "number.living_st_flow",
        value: 20,
        min_value: 10,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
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
      two_sensor_voc_threshold: makeSettingField({
        key: "two_sensor_voc_threshold",
        entity_id: "number.living_voc_thresh",
        value: 1500,
        min_value: 0,
        max_value: 4000,
        step: 10,
        unit: "ppm",
      }),
      two_sensor_voc_min_supply_airflow: makeSettingField({
        key: "two_sensor_voc_min_supply_airflow",
        entity_id: "number.living_voc_min_sup",
        value: 10,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      two_sensor_voc_delay: makeSettingField({
        key: "two_sensor_voc_delay",
        entity_id: "number.living_voc_delay",
        value: 10,
        min_value: 0,
        max_value: 120,
        step: 1,
        unit: "min",
      }),
    },
    device_switches: {
      keypad_enabled: makeSwitchSettingField({
        key: "keypad_enabled",
        entity_id: "switch.living_keypad_enabled",
        value: true,
      }),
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
        value: true,
      }),
    },
    external_input_enabled: true,
    external_input_settings: [
      makeSettingField({
        key: "external_input_level",
        entity_id: "number.living_ext_level",
        enabled: true,
        value: 60,
        min_value: 10,
        max_value: 100,
        step: 10,
        unit: "%",
      }),
      makeSettingField({
        key: "external_input_on_delay",
        entity_id: "number.living_ext_delay",
        enabled: true,
        value: 1,
        min_value: 0,
        max_value: 240,
        step: 1,
        unit: "min",
      }),
      makeSettingField({
        key: "external_input_run_on",
        entity_id: "number.living_ext_run_on",
        enabled: true,
        value: 15,
        min_value: 0,
        max_value: 240,
        step: 1,
        unit: "min",
      }),
    ],
    entities: {
      connectivity: "binary_sensor.living_conn",
      operation_mode: "select.living_operation_mode",
      humidity_extract_air: "sensor.living_humidity",
      co2_extract_air: "sensor.living_co2",
    },
    ...overrides,
  });
}

describe("MeltemUnitSettingsCard rendering & flat hairline layout", () => {
  it("renders all 6 flat hairline sections collapsed by default, unmounts collapsed bodies, and toggles Expand all / Collapse all", async () => {
    const payload = makeFullProfilePayload();
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({ callWS: async () => payload }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(6);
    });

    // Header title is "Device settings" and no raw Modbus register or tag IDs leak into UI copy.
    expect(requireEl(el, "h2.mv-card-title").textContent?.trim()).toBe("Device settings");
    expect(el.shadowRoot?.textContent).not.toMatch(
      /\b(?:409\d\d|411\d\d|420\d\d|490\d\d|Tag\s+\d+)\b/,
    );

    // Collapsed by default: zero bodies, zero sliders, zero SVGs eagerly mounted!
    expect(el.shadowRoot?.querySelectorAll(".us-disclosure-body")).toHaveLength(0);
    expect(el.shadowRoot?.querySelectorAll("mv-airflow-slider")).toHaveLength(0);
    expect(el.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(0);

    // Live summaries appear on collapsed rows.
    expect(getSectionBtn(el, "keypad").querySelector(".us-disclosure-sub")?.textContent).toContain(
      "10 / 30 / 60 m³/h · Intensive 80 m³/h (15 min)",
    );
    expect(
      getSectionBtn(el, "programs").querySelector(".us-disclosure-sub")?.textContent,
    ).toContain("3 programs");
    expect(
      getSectionBtn(el, "cross_air").querySelector(".us-disclosure-sub")?.textContent,
    ).toContain("Supply 50/0 · Extract 0/50 m³/h");
    expect(getSectionBtn(el, "standby").querySelector(".us-disclosure-sub")?.textContent).toContain(
      "Pause 60 min · Sample 5 min",
    );
    expect(getSectionBtn(el, "sensors").querySelector(".us-disclosure-sub")?.textContent).toContain(
      "Humidity 60% · CO₂ 800\u00a0ppm · VOC Active",
    );
    expect(
      getSectionBtn(el, "external_input").querySelector(".us-disclosure-sub")?.textContent,
    ).toContain("60%");

    // Expand all opens all 6 sections and mounts sliders, switches, temp bar, and curves.
    const toggleAllBtn = requireEl<HTMLButtonElement>(el, '[data-action="toggle-all"]');
    expect(toggleAllBtn.getAttribute("aria-expanded")).toBe("false");
    expect(toggleAllBtn.textContent?.trim()).toBe("Expand all");
    toggleAllBtn.click();
    await el.updateComplete;

    expect(toggleAllBtn.getAttribute("aria-expanded")).toBe("true");
    expect(toggleAllBtn.textContent?.trim()).toBe("Collapse all");
    expect(el.shadowRoot?.querySelectorAll(".us-disclosure-body")).toHaveLength(6);
    expect(el.shadowRoot?.querySelectorAll("mv-airflow-slider").length).toBeGreaterThanOrEqual(15);
    expect(el.shadowRoot?.querySelectorAll('button[role="switch"]')).toHaveLength(4);
    expect(el.shadowRoot?.querySelector(".us-temp-window")?.getAttribute("dir")).toBe("ltr");
    expect(el.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(2);
    expect(el.shadowRoot?.textContent).not.toMatch(
      /\b(?:409\d\d|411\d\d|420\d\d|490\d\d|Tag\s+\d+)\b/,
    );

    // Collapse all unmounts all bodies again.
    toggleAllBtn.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll(".us-disclosure-body")).toHaveLength(0);
    expect(el.shadowRoot?.querySelectorAll("mv-airflow-slider")).toHaveLength(0);
  });

  it("renders cleanly on plain profiles (ii_plain / s_plain) without showing an empty state", async () => {
    const plainPayload = sampleSettings({
      profile_label: "M-WRG-II",
      supports_humidity_control: false,
      supports_co2_control: false,
      humidity_settings: [],
      co2_settings: [],
      available_programs: ["interval", "night_ventilation"],
      device_settings_synced_count: 3,
      device_settings_total_count: 5,
    });
    const el = mountSettingsCard(
      { unit: "slave_3", language: "en" },
      makeMockHass({ callWS: async () => plainPayload }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(2);
    });

    expect(el.shadowRoot?.querySelector(".mv-empty-state")).toBeNull();
    const syncChip = el.shadowRoot?.querySelector(".us-sync-status");
    expect(syncChip?.textContent).toContain("Syncing settings (3/5)");
    expect(syncChip?.classList.contains("is-warn")).toBe(true);
    expect(
      el.shadowRoot?.querySelector('.us-disclosure-btn[data-section="keypad"]'),
    ).not.toBeNull();
    expect(
      el.shadowRoot?.querySelector('.us-disclosure-btn[data-section="standby"]'),
    ).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.us-disclosure-btn[data-section="sensors"]')).toBeNull();
  });

  it("renders loading skeleton before initial push, shows unavailable control banner, and prunes applied overrides", async () => {
    const { hass, push, subscribeMessage, unsubscribe, subscriberCount } = makeSubHass(
      sampleSettings(),
      {
        emitInitial: false,
        callWS: async (msg) => {
          if (msg.type === WS_COMMANDS.setUnitSettings) {
            return { unit_key: "slave_2", applied: msg.settings };
          }
          return sampleSettings();
        },
      },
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

    push(sampleSettings());
    await el.updateComplete;
    const humStartField = requireEl(el, '[data-field-key="humidity_starting_point"]');
    const plusBtn = humStartField.querySelectorAll<HTMLButtonElement>(".us-step-btn")[1];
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

    push(sampleSettings());
    await el.updateComplete;
    expect(getNumInput(el, 0).value).toBe("60");

    el.remove();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(subscriberCount()).toBe(0);
  });

  it("renders pre-hass skeleton, initial WS error with retry, and unit-not-found / zero-section empty states", async () => {
    const preHassEl = mountSettingsCard({ unit: "" });
    await preHassEl.updateComplete;
    expect(preHassEl.shadowRoot?.querySelector(".mv-skeleton")).not.toBeNull();
    preHassEl.remove();

    let step = 0;
    const el = mountSettingsCard(
      { unit: "slave_2" },
      makeMockHass({
        callWS: async () => {
          step += 1;
          if (step === 1) throw new Error("WS failed");
          if (step === 2) return sampleSettings({ found: false });
          return sampleSettings({
            supports_humidity_control: false,
            supports_co2_control: false,
            humidity_settings: [],
            co2_settings: [],
            device_settings: {},
            device_switches: {},
            device_settings_total_count: 0,
            copy_targets: [],
          });
        },
      }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    requireEl<HTMLButtonElement>(el, ".mv-retry-btn").click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
  });

  it("handles mode hints, badge tones, 2-sensor VOC disable toggle, external input footnote vs disclosure, and non-admin read-only state", async () => {
    const nav = captureEvents(window, "location-changed");
    const moreInfo = captureEvents<{ entityId?: string }>(window, "hass-more-info");

    // 1) Off-mode badge tone, manual/off hints when sensors expanded, and VOC switch disabling sub-controls.
    const vocOffPayload = makeFullProfilePayload({
      operation_mode: "off",
      external_input_enabled: false,
      external_input_settings: [
        makeSettingField({ key: "external_input_level", enabled: false, value: null }),
      ],
    });
    vocOffPayload.device_switches.two_sensor_voc_enabled = makeSwitchSettingField({
      key: "two_sensor_voc_enabled",
      entity_id: "switch.living_voc_enabled",
      value: false,
    });
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      makeMockHass({ callWS: async () => vocOffPayload }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".us-curve-svg")).not.toBeNull();
    });

    expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    expect(requireEl(el, ".mv-alert-row.sev-info").textContent).toContain("Unit is currently off");

    // VOC sub-fields are disabled while two_sensor_voc_enabled is false.
    const vocThreshField = requireEl(el, '[data-field-key="two_sensor_voc_threshold"]');
    expect(vocThreshField.classList.contains("is-disabled")).toBe(true);
    expect(vocThreshField.querySelector<HTMLInputElement>("input")?.disabled).toBe(true);

    // Clicking the live sensor chip dispatches hass-more-info.
    requireEl<HTMLButtonElement>(el, ".us-live-chip").click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_humidity"]);

    // Disabled 230 V input renders compact admin footnote link when device_url is present.
    const devLink = requireEl<HTMLAnchorElement>(el, ".us-ext-footnote a.us-ext-footnote-link");
    expect(devLink.getAttribute("href")).toBe("/config/devices/device/dev_living");
    devLink.click();
    expect(nav.events).toHaveLength(1);

    el.remove();

    // Expanding App programs when operation_mode is interval shows Active badge for interval and Start buttons for others.
    const intervalEl = mountSettingsCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({
        callWS: async () => makeFullProfilePayload({ operation_mode: "interval" }),
      }),
    );
    await vi.waitFor(() => {
      expect(intervalEl.shadowRoot?.querySelector(".us-flat-list")).not.toBeNull();
    });
    getSectionBtn(intervalEl, "programs").click();
    await intervalEl.updateComplete;
    expect(intervalEl.shadowRoot?.querySelector('[data-start-program="interval"]')).toBeNull();
    expect(
      intervalEl.shadowRoot?.querySelector('[data-start-program="temperature_program"]'),
    ).not.toBeNull();
    expect(
      intervalEl.shadowRoot?.querySelector('[data-start-program="night_ventilation"]'),
    ).not.toBeNull();
    intervalEl.remove();

    // 2) Non-admin read-only payload (with enabled: true and entity_id: null) shows info banner, hides Refresh/Copy/footnote, and disables all controls.
    const nonAdminBase = makeFullProfilePayload({
      can_manage: false,
      device_url: null,
    });
    const nonAdminPayload: UnitSettingsPayload = {
      ...nonAdminBase,
      humidity_settings: nonAdminBase.humidity_settings.map((f) => ({
        ...f,
        enabled: true,
        entity_id: null,
      })),
      co2_settings: nonAdminBase.co2_settings.map((f) => ({
        ...f,
        enabled: true,
        entity_id: null,
      })),
      device_settings: Object.fromEntries(
        Object.entries(nonAdminBase.device_settings).map(([k, f]) => [
          k,
          { ...f, enabled: true, entity_id: null },
        ]),
      ),
      device_switches: Object.fromEntries(
        Object.entries(nonAdminBase.device_switches).map(([k, f]) => [
          k,
          { ...f, enabled: true, entity_id: null },
        ]),
      ),
    };
    const nonAdminEl = mountSettingsCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({ callWS: async () => nonAdminPayload }),
    );
    await vi.waitFor(() => {
      expect(nonAdminEl.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(6);
    });
    expect(nonAdminEl.shadowRoot?.textContent).toContain("Administrator privileges are required");
    expect(nonAdminEl.shadowRoot?.querySelector('[data-action="refresh"]')).toBeNull();
    expect(nonAdminEl.shadowRoot?.querySelector('[data-action="copy"]')).toBeNull();
    expect(nonAdminEl.shadowRoot?.querySelector(".us-ext-footnote")).toBeNull();

    // Expand all and verify all inputs, switches, and sliders are disabled.
    requireEl<HTMLButtonElement>(nonAdminEl, '[data-action="toggle-all"]').click();
    await nonAdminEl.updateComplete;
    for (const input of getNumInputs(nonAdminEl)) {
      expect(input.disabled).toBe(true);
    }
    for (const sw of Array.from(
      nonAdminEl.shadowRoot?.querySelectorAll<HTMLButtonElement>('button[role="switch"]') ?? [],
    )) {
      expect(sw.disabled).toBe(true);
    }
    for (const slider of Array.from(
      nonAdminEl.shadowRoot?.querySelectorAll("mv-airflow-slider") ?? [],
    )) {
      expect((slider as HTMLElement & { disabled: boolean }).disabled).toBe(true);
    }
    expect(nonAdminEl.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
  });

  it("handles German locale, partial external input waiting state, header badge flags, write tooltips, and unique SVG gradient IDs", async () => {
    const dePayload = makeFullProfilePayload({
      language: "de",
      name: "Wohnzimmer",
      operation_mode: "manual",
      external_input_enabled: true,
      external_input_settings: [
        makeSettingField({
          key: "external_input_level",
          entity_id: "number.living_ext_level",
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
      ],
    });
    dePayload.humidity_settings[1] = {
      ...dePayload.humidity_settings[1],
      write_status: "pending",
      write_status_detail: "Queued",
    };
    dePayload.co2_settings[0] = {
      ...dePayload.co2_settings[0],
      value: 1080,
      write_status: "mismatch",
      write_status_detail: "Readback 790",
    };
    dePayload.co2_settings[2] = {
      ...dePayload.co2_settings[2],
      write_status: "superseded",
      write_status_detail: "Ignored",
    };

    const el = mountSettingsCard(
      { unit: "slave_2", language: "de", show_profile_badge: true, default_expand_curves: true },
      makeMockHass({ language: "de", callWS: async () => dePayload }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(2);
    });

    expect(requireEl(el, "h2.mv-card-title").textContent?.trim()).toBe("Geräteeinstellungen");
    expect(requireEl(el, ".us-unit-name").textContent).toBe("Wohnzimmer");
    expect(requireEl(el, ".mv-card-header .mv-chip:not(.us-unit-name)").textContent).toBe(
      "M-WRG-II (-FC VOC)",
    );
    expect(requireEl(el, ".mv-alert-row.sev-info").textContent).toContain("manuell");

    const tips = Array.from(
      el.shadowRoot?.querySelectorAll<MeltemTooltip>("mv-tooltip.us-write-tip") ?? [],
    );
    expect(tips.some((t) => t.text.includes("Readback 790"))).toBe(true);
    expect(el.shadowRoot?.textContent).not.toContain("Ignored");

    // Expand external input: shows waiting empty state + partial hint link.
    getSectionBtn(el, "external_input").click();
    await el.updateComplete;
    expect(el.shadowRoot?.textContent).toContain("Warten auf Rückmeldung");
    expect(el.shadowRoot?.querySelector(".us-optin-box a.mv-btn-secondary")).not.toBeNull();

    // Display-only config changes update header badges cleanly without refetching.
    el.setConfig({
      unit: "slave_2",
      language: "de",
      show_unit_badge: false,
      show_profile_badge: false,
    });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-header-meta")).toBeNull();

    // Metadata & malformed config normalization.
    expect(MeltemUnitSettingsCard.getStubConfig()).toMatchObject({
      type: "custom:meltem-unit-settings-card",
      show_header: true,
    });
    expect(MeltemUnitSettingsCard.getConfigForm()).toHaveProperty("schema");
    expect(el.getGridOptions()).toEqual({ columns: "full", rows: "auto" });
    el.setConfig(null);
    el.setConfig([] as unknown as UnitSettingsCardConfig);
    el.hass = null;
    expect(el.hass).toBeUndefined();
    el.remove();

    // Multiple cards generate distinct SVG linearGradient IDs.
    const cardA = mountSettingsCard(
      { unit: "slave_2", default_expand_curves: true },
      makeMockHass({ callWS: async () => sampleSettings() }),
    );
    const cardB = mountSettingsCard(
      { unit: "slave_3", default_expand_curves: true },
      makeMockHass({ callWS: async () => sampleSettings() }),
    );
    await vi.waitFor(() => {
      expect(cardA.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(2);
      expect(cardB.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(2);
    });
    const gradIds = [
      ...Array.from(cardA.shadowRoot?.querySelectorAll("linearGradient") ?? []),
      ...Array.from(cardB.shadowRoot?.querySelectorAll("linearGradient") ?? []),
    ].map((g) => g.getAttribute("id") ?? "");
    expect(new Set(gradIds).size).toBe(4);
  });

  it("handles config language fallback, display-only setConfig no-refetch, and getCardSize dynamics", async () => {
    const callWS = mockCallWS(async () => makeFullProfilePayload({ language: "de" }));
    const el = mountSettingsCard({ unit: "slave_2" }, makeMockHass({ language: "", callWS }));
    expect(el.getCardSize()).toBe(5);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(6);
    });
    expect(requireEl(el, "h2.mv-card-title").textContent?.trim()).toBe("Geräteeinstellungen");
    expect(callWS).toHaveBeenCalledTimes(1);
    const collapsedSize = el.getCardSize();

    getSectionBtn(el, "keypad").click();
    await el.updateComplete;
    expect(el.getCardSize()).toBeGreaterThan(collapsedSize);

    // Changing language triggers refetch.
    el.setConfig({ unit: "slave_2", language: "de" });
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledTimes(2);
    });

    // Toggling a single section closed collapses it again.
    getSectionBtn(el, "keypad").click();
    await el.updateComplete;
    expect(getSectionBtn(el, "keypad").getAttribute("aria-expanded")).toBe("false");
  });

  it("renders offline/unavailable badge tones, unsynced fields, partial external input link click, and zero-toolbar empty state", async () => {
    const nav = captureEvents(window, "location-changed");
    const { hass, push } = makeSubHass(
      makeFullProfilePayload({
        available: false,
        device_settings: {
          keypad_low_airflow: makeSettingField({
            key: "keypad_low_airflow",
            entity_id: "number.living_low",
            value: null,
            synced: false,
            min_value: 0,
            max_value: 100,
            step: 1,
            unit: "m³/h",
          }),
        },
        device_switches: {},
        external_input_enabled: true,
        external_input_settings: [
          makeSettingField({
            key: "external_input_level",
            entity_id: "number.living_ext_level",
            enabled: true,
            value: 50,
            min_value: 10,
          }),
          makeSettingField({
            key: "external_input_on_delay",
            enabled: false,
            value: null,
            unit: "min",
          }),
        ],
      }),
    );

    const el = mountSettingsCard({ unit: "slave_2", language: "en" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-warn")).not.toBeNull();
    });
    // Single-unit offline shows compact warn header chip and suppresses body alert row when header is visible.
    expect(el.shadowRoot?.querySelector(".us-header-meta .mv-chip.is-warn")?.textContent).toContain(
      "Unavailable",
    );
    expect(el.shadowRoot?.querySelector(".mv-alert-row")).toBeNull();
    expect(
      el.shadowRoot?.querySelector<HTMLButtonElement>('button[data-action="copy"]')?.disabled,
    ).toBe(true);
    expect(
      el.shadowRoot?.querySelector<HTMLButtonElement>('button[data-action="refresh"]')?.disabled,
    ).toBe(true);

    // Gateway offline switches to calm off icon badge + muted Gateway offline header chip.
    push(sampleSettings({ available: false, gateway_connected: false }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    expect(
      el.shadowRoot?.querySelector(".us-header-meta .mv-chip.is-muted")?.textContent,
    ).toContain("Gateway offline");
    expect(el.shadowRoot?.querySelector(".mv-alert-row")).toBeNull();

    // Headerless fallback renders inline alert row for both gateway-offline and single-unit offline.
    el.setConfig({ unit: "slave_2", language: "en", show_header: false });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-alert-row")?.textContent).toContain(
      "Meltem gateway is disconnected",
    );
    push(sampleSettings({ available: false, gateway_connected: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-alert-row")?.textContent).toContain(
      "Unit is currently unreachable",
    );

    // Restore header + original partial external-input payload for link click check.
    el.setConfig({ unit: "slave_2", language: "en", show_header: true });
    push(
      sampleSettings({
        available: false,
        external_input_enabled: true,
        external_input_settings: [
          makeSettingField({
            key: "external_input_level",
            entity_id: "number.living_ext_level",
            enabled: true,
            value: 50,
            min_value: 10,
          }),
          makeSettingField({
            key: "external_input_on_delay",
            enabled: false,
            value: null,
            unit: "min",
          }),
        ],
      }),
    );
    await el.updateComplete;

    // Clicking partial external input device link triggers SPA navigation.
    getSectionBtn(el, "external_input").click();
    await el.updateComplete;
    requireEl<HTMLAnchorElement>(el, ".us-optin-box a.mv-btn-secondary").click();
    expect(nav.events).toHaveLength(1);

    // Online with unavailable control_settings shows warn header badge.
    push(
      sampleSettings({
        available: true,
        control_settings_available: false,
        operation_mode: "manual",
      }),
    );
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-warn")).not.toBeNull();

    // Non-admin with zero sections hides toolbar and renders empty state cleanly.
    push(
      sampleSettings({
        can_manage: false,
        device_url: null,
        supports_humidity_control: false,
        supports_co2_control: false,
        humidity_settings: [],
        co2_settings: [],
        device_settings: {},
        device_switches: {},
        device_settings_total_count: 0,
        copy_targets: [],
      }),
    );
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-toolbar")).toBeNull();
    expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();

    // Unit key change followed by found=false clears tracked state cleanly.
    push(sampleSettings({ unit_key: "slave_9", name: "Attic" }));
    await el.updateComplete;
    push(sampleSettings({ found: false }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
  });

  it("renders single-curve profiles (-F and CO2-only), plain programs without temperature, unsynced steppers, and warn collapsed write indicators", async () => {
    // 1) Humidity-only (-F) with null live reading, warn write status, and no operation_mode entity.
    const humOnly = sampleSettings({
      supports_humidity_control: true,
      supports_co2_control: false,
      humidity_extract_air: null,
      co2_extract_air: null,
      co2_settings: [],
      entities: {},
      available_programs: ["interval"],
      device_settings: {
        interval_operating_airflow: makeSettingField({
          key: "interval_operating_airflow",
          entity_id: "number.f_int_op",
          value: 30,
          unit: "m³/h",
        }),
        standby_pause_time: makeSettingField({
          key: "standby_pause_time",
          entity_id: "number.f_pause",
          value: null,
          synced: false,
          min_value: 1,
          max_value: 255,
          step: 1,
          unit: "min",
        }),
      },
      device_switches: {},
    });
    humOnly.humidity_settings[0] = {
      ...humOnly.humidity_settings[0],
      write_status: "unconfirmed",
      write_status_detail: null,
    };

    const el = mountSettingsCard(
      { unit: "slave_3", language: "en" },
      makeMockHass({ callWS: async () => humOnly }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(3);
    });
    expect(getSectionBtn(el, "sensors").querySelector(".us-row-issue-icon.is-warn")).not.toBeNull();

    // Expand all 3 sections to render single-curve grid, interval-only programs without Start pill, and unsynced stepper.
    requireEl<HTMLButtonElement>(el, '[data-action="toggle-all"]').click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-curves-grid")?.classList.contains("has-two")).toBe(
      false,
    );
    expect(el.shadowRoot?.querySelector(".us-curve-plot-head")).toBeNull();
    expect(el.shadowRoot?.querySelector("[data-start-program]")).toBeNull();
    expect(el.shadowRoot?.querySelector(".us-temp-window")).toBeNull();
    expect(
      requireEl(el, '[data-field-key="standby_pause_time"] .us-field-foot').textContent,
    ).toContain("Not synced");
    el.remove();

    // 2) CO2-only profile with no humidity curves and switches-only standby.
    const co2Only = sampleSettings({
      supports_humidity_control: false,
      supports_co2_control: true,
      humidity_settings: [],
      device_settings: {},
      device_switches: {
        standby_close_flaps: makeSwitchSettingField({
          key: "standby_close_flaps",
          entity_id: "switch.co2_flaps",
          value: true,
        }),
      },
    });
    const el2 = mountSettingsCard(
      { unit: "slave_4", language: "en", default_expand_curves: true },
      makeMockHass({ callWS: async () => co2Only }),
    );
    await vi.waitFor(() => {
      expect(el2.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(1);
    });
    getSectionBtn(el2, "standby").click();
    await el2.updateComplete;
    expect(el2.shadowRoot?.querySelector('button[role="switch"]')).not.toBeNull();
  });

  it("renders M-WRG-II LED steppers, dynamic Standby titles (section & copy panel), M-WRG-S gating, and calm keypad-locked summary", async () => {
    // 1) M-WRG-II (EN): dynamic "Standby, acoustics & LEDs" in section + Copy panel, LED steppers with quick chips & non-breaking "s".
    const iiEn = makeFullProfilePayload({ language: "en" });
    const elIiEn = mountSettingsCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({ callWS: async () => iiEn }),
    );
    await vi.waitFor(() => {
      expect(elIiEn.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(6);
    });

    // Keypad enabled === true keeps collapsed summary calm (no "Keypad locked").
    const keypadSubEn = getSectionBtn(elIiEn, "keypad").querySelector(".us-disclosure-sub")!;
    expect(keypadSubEn.textContent).not.toContain("Keypad locked");

    // Standby section title switches to "Standby, acoustics & LEDs" on M-WRG-II.
    expect(
      getSectionBtn(elIiEn, "standby").querySelector(".us-disclosure-title")?.textContent?.trim(),
    ).toBe("Standby, acoustics & LEDs");

    // Copy panel standby group chip also uses "Standby, acoustics & LEDs".
    requireEl<HTMLButtonElement>(elIiEn, '[data-action="copy"]').click();
    await elIiEn.updateComplete;
    expect(requireEl(elIiEn, '[data-copy-group="standby"]').textContent?.trim()).toBe(
      "Standby, acoustics & LEDs",
    );

    // Expand Standby -> renders timing note + Status LEDs subgroup with typed quick chips and data-chip-value.
    getSectionBtn(elIiEn, "standby").click();
    await elIiEn.updateComplete;
    expect(requireEl(elIiEn, '[data-section-wrap="standby"] .us-note').textContent).toContain(
      "samples room air",
    );
    const modeLedField = requireEl(elIiEn, '[data-field-key="mode_led_on_time"]');
    const statusLedField = requireEl(elIiEn, '[data-field-key="status_led_on_time"]');
    expect(modeLedField.querySelector("input.us-num-input")).not.toBeNull();
    expect(modeLedField.querySelector("mv-airflow-slider")).toBeNull();
    expect(
      Array.from(modeLedField.querySelectorAll(".us-quick-chip")).map((c) => c.textContent?.trim()),
    ).toEqual(["Off", "10 s", "30 s", "180 s"]);
    expect(
      Array.from(modeLedField.querySelectorAll(".us-quick-chip")).map((c) =>
        c.getAttribute("data-chip-value"),
      ),
    ).toEqual(["0", "10", "30", "180"]);
    expect(
      Array.from(statusLedField.querySelectorAll(".us-quick-chip")).map((c) =>
        c.textContent?.trim(),
      ),
    ).toEqual(["Off", "10 s", "30 s", "180 s"]);
    expect(modeLedField.querySelector(".us-field-foot")?.textContent).toContain("0–180\u00a0s");
    expect(statusLedField.querySelector(".us-num-unit")?.textContent?.trim()).toBe("s");

    // Expand Programs -> night_ventilation_duration uses hour quick chips ("3 h", "6 h", "8 h").
    getSectionBtn(elIiEn, "programs").click();
    await elIiEn.updateComplete;
    const nightDurField = requireEl(elIiEn, '[data-field-key="night_ventilation_duration"]');
    expect(
      Array.from(nightDurField.querySelectorAll(".us-quick-chip")).map((c) =>
        c.textContent?.trim(),
      ),
    ).toEqual(["3 h", "6 h", "8 h"]);

    // Expand External 230 V input -> inline approx airflow on level slider + 1-line sequence summary.
    getSectionBtn(elIiEn, "external_input").click();
    await elIiEn.updateComplete;
    const extLevelField = requireEl(elIiEn, '[data-field-key="external_input_level"]');
    expect(extLevelField.classList.contains("has-inline-approx")).toBe(true);
    expect(extLevelField.querySelector(".us-value-text")?.textContent?.trim()).toBe(
      "60% · ≈ 60 m³/h",
    );
    expect(extLevelField.querySelector(".us-m3h-hint")).toBeNull();
    expect(extLevelField.querySelector(".us-field-foot")).toBeNull();
    expect(requireEl(elIiEn, ".us-ext-summary").textContent?.trim()).toBe(
      "Signal on → 1\u00a0min delay → 60% (≈ 60 m³/h) → Signal off → 15\u00a0min run-on",
    );

    // Expand Keypad -> verify M-WRG-II key order (1-3 -> Key 4 -> Intensive Key 5) and keypad lock summary.
    getSectionBtn(elIiEn, "keypad").click();
    await elIiEn.updateComplete;
    const keypadTitlesEn = Array.from(
      requireEl(elIiEn, '[data-section-wrap="keypad"] .us-disclosure-body').querySelectorAll(
        ".us-block-title",
      ),
    ).map((el) => el.textContent?.trim());
    expect(keypadTitlesEn).toEqual([
      "Keypad presets",
      "Key 4 (directional)",
      "Intensive ventilation (Key 5)",
    ]);
    const keypadSwitchEn = requireEl<HTMLButtonElement>(
      elIiEn,
      '[data-field-key="keypad_enabled"] button[role="switch"]',
    );
    expect(keypadSwitchEn.getAttribute("aria-checked")).toBe("true");
    keypadSwitchEn.click();
    await elIiEn.updateComplete;
    expect(keypadSwitchEn.getAttribute("aria-checked")).toBe("false");
    expect(keypadSubEn.textContent).toContain("· Keypad locked");
    elIiEn.remove();

    // 2) M-WRG-II (DE): keeps "Tastenfeld & Intensiv", switches Standby to "Standby, Akustik & LEDs", and appends "· Tasten gesperrt" when locked.
    const iiDe = makeFullProfilePayload({ language: "de" });
    iiDe.device_switches.keypad_enabled = makeSwitchSettingField({
      key: "keypad_enabled",
      entity_id: "switch.living_keypad_enabled",
      value: false,
    });
    const elIiDe = mountSettingsCard(
      { unit: "slave_2", language: "de" },
      makeMockHass({ callWS: async () => iiDe }),
    );
    await vi.waitFor(() => {
      expect(elIiDe.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(6);
    });
    expect(
      getSectionBtn(elIiDe, "keypad").querySelector(".us-disclosure-title")?.textContent?.trim(),
    ).toBe("Tastenfeld & Intensiv");
    expect(
      getSectionBtn(elIiDe, "keypad").querySelector(".us-disclosure-sub")?.textContent,
    ).toContain("· Tasten gesperrt");
    expect(
      getSectionBtn(elIiDe, "standby").querySelector(".us-disclosure-title")?.textContent?.trim(),
    ).toBe("Standby, Akustik & LEDs");
    getSectionBtn(elIiDe, "keypad").click();
    getSectionBtn(elIiDe, "standby").click();
    await elIiDe.updateComplete;
    const keypadTitlesDe = Array.from(
      requireEl(elIiDe, '[data-section-wrap="keypad"] .us-disclosure-body').querySelectorAll(
        ".us-block-title",
      ),
    ).map((el) => el.textContent?.trim());
    expect(keypadTitlesDe).toEqual([
      "Tastenfeld-Stufen",
      "Taste 4 (gerichtet)",
      "Intensivlüftung (Taste 5)",
    ]);
    expect(
      requireEl(elIiDe, '[data-field-key="mode_led_on_time"] .us-field-foot').textContent,
    ).toContain("0–180\u00a0s");
    expect(
      Array.from(
        requireEl(elIiDe, '[data-field-key="mode_led_on_time"]').querySelectorAll(".us-quick-chip"),
      ).map((c) => c.textContent?.trim()),
    ).toEqual(["Aus", "10\u00a0s", "30\u00a0s", "180\u00a0s"]);
    getSectionBtn(elIiDe, "programs").click();
    await elIiDe.updateComplete;
    expect(
      Array.from(
        requireEl(elIiDe, '[data-field-key="night_ventilation_duration"]').querySelectorAll(
          ".us-quick-chip",
        ),
      ).map((c) => c.textContent?.trim()),
    ).toEqual(["3\u00a0Std.", "6\u00a0Std.", "8\u00a0Std."]);
    elIiDe.remove();

    // 3) M-WRG-S: renders keypad_enabled, keeps "Standby & acoustics" in section & Copy panel, and omits LED steppers.
    const sPayload = sampleSettings({
      language: "en",
      profile_label: "M-WRG-S",
      max_airflow: 97,
      supports_humidity_control: false,
      supports_co2_control: false,
      humidity_settings: [],
      co2_settings: [],
      device_settings_synced_count: 21,
      device_settings_total_count: 21,
      device_switches: {
        keypad_enabled: makeSwitchSettingField({
          key: "keypad_enabled",
          entity_id: "switch.bath_keypad_enabled",
          value: true,
        }),
        standby_close_flaps: makeSwitchSettingField({
          key: "standby_close_flaps",
          entity_id: "switch.bath_flaps",
          value: true,
        }),
        filter_buzzer_enabled: makeSwitchSettingField({
          key: "filter_buzzer_enabled",
          entity_id: "switch.bath_buzzer",
          value: true,
        }),
      },
    });
    const elS = mountSettingsCard(
      { unit: "slave_4", language: "en" },
      makeMockHass({ callWS: async () => sPayload }),
    );
    await vi.waitFor(() => {
      expect(elS.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(2);
    });
    expect(
      getSectionBtn(elS, "standby").querySelector(".us-disclosure-title")?.textContent?.trim(),
    ).toBe("Standby & acoustics");
    requireEl<HTMLButtonElement>(elS, '[data-action="copy"]').click();
    await elS.updateComplete;
    expect(requireEl(elS, '[data-copy-group="standby"]').textContent?.trim()).toBe(
      "Standby & acoustics",
    );
    getSectionBtn(elS, "keypad").click();
    getSectionBtn(elS, "standby").click();
    await elS.updateComplete;
    const keypadTitlesS = Array.from(
      requireEl(elS, '[data-section-wrap="keypad"] .us-disclosure-body').querySelectorAll(
        ".us-block-title",
      ),
    ).map((el) => el.textContent?.trim());
    expect(keypadTitlesS).toEqual(["Keypad presets", "Intensive ventilation"]);
    expect(elS.shadowRoot?.querySelector('[data-field-key="keypad_enabled"]')).not.toBeNull();
    expect(elS.shadowRoot?.querySelector('[data-field-key="mode_led_on_time"]')).toBeNull();
    expect(elS.shadowRoot?.querySelector('[data-field-key="status_led_on_time"]')).toBeNull();
  });

  it("treats split-brain gateway_connected=false with available=true as gateway offline and disables writes", async () => {
    const splitPayload = sampleSettings({
      available: true,
      gateway_connected: false,
      can_manage: true,
      language: "en",
    });
    const el = mountSettingsCard(
      { unit: "slave_2", show_header: true, language: "en" },
      makeMockHass({ callWS: async () => splitPayload }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    });
    expect(
      el.shadowRoot?.querySelector(".us-header-meta .mv-chip.is-muted")?.textContent,
    ).toContain("Gateway offline");
    expect(requireEl<HTMLButtonElement>(el, '[data-action="refresh"]').disabled).toBe(true);
    expect(requireEl<HTMLButtonElement>(el, '[data-action="copy"]').disabled).toBe(true);
    expect(el.shadowRoot?.querySelector(".mv-alert-row")).toBeNull();

    // Expanding a section keeps steppers/switches disabled while gateway is disconnected.
    getSectionBtn(el, "sensors").click();
    await el.updateComplete;
    const stepBtns = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-step-btn") ?? [],
    );
    expect(stepBtns.length).toBeGreaterThan(0);
    for (const btn of stepBtns) {
      expect(btn.disabled).toBe(true);
    }

    // Headerless mode surfaces inline gateway-offline alert.
    el.setConfig({ unit: "slave_2", show_header: false, language: "en" });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-alert-row")?.textContent).toContain(
      "Meltem gateway is disconnected",
    );
  });

  it("renders calm Initializing chip and headerless info notice during startup while disabling writes and prioritizing gateway disconnect", async () => {
    const initPayload = sampleSettings({
      available: false,
      initializing: true,
      gateway_connected: true,
      can_manage: true,
      language: "en",
    });
    const el = mountSettingsCard(
      { unit: "slave_2", show_header: true, language: "en" },
      makeMockHass({ callWS: async () => initPayload }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    });
    const chip = el.shadowRoot?.querySelector(".us-header-meta .mv-chip.is-muted");
    expect(chip?.textContent).toContain("Initializing…");
    expect(chip?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");
    expect(requireEl<HTMLButtonElement>(el, '[data-action="refresh"]').disabled).toBe(true);
    expect(requireEl<HTMLButtonElement>(el, '[data-action="copy"]').disabled).toBe(true);
    expect(el.shadowRoot?.querySelector(".mv-alert-row")).toBeNull();

    // Headerless fallback shows calm info alert instead of error.
    el.setConfig({ unit: "slave_2", show_header: false, language: "en" });
    await el.updateComplete;
    const infoAlert = el.shadowRoot?.querySelector(".mv-alert-row.sev-info");
    expect(infoAlert).not.toBeNull();
    expect(infoAlert?.textContent).toContain("Initializing…");
    expect(infoAlert?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");

    // Gateway disconnect takes priority over initializing.
    const gwEl = mountSettingsCard(
      { unit: "slave_2", show_header: true, language: "en" },
      makeMockHass({
        callWS: async () =>
          sampleSettings({
            available: false,
            initializing: true,
            gateway_connected: false,
            can_manage: true,
            language: "en",
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(gwEl.shadowRoot?.querySelector(".us-header-meta .mv-chip.is-muted")).not.toBeNull();
    });
    expect(
      gwEl.shadowRoot?.querySelector(".us-header-meta .mv-chip.is-muted")?.textContent,
    ).toContain("Gateway offline");
  });

  it("keeps header tone calm and suppresses control-settings waiting alert while control_settings warms up on an available unit", async () => {
    const warmingPayload = sampleSettings({
      available: true,
      initializing: true,
      gateway_connected: true,
      control_settings_available: false,
      supports_humidity_control: true,
      can_manage: true,
      language: "en",
    });
    const { hass, push } = makeSubHass(warmingPayload);
    const el = mountSettingsCard({ unit: "slave_2", show_header: true, language: "en" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
    });
    // Calm header badge (not warn), no amber control_unavailable alert, controls stay enabled.
    expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-warn")).toBeNull();
    expect(el.shadowRoot?.querySelector(".mv-alert-row.sev-warning")).toBeNull();
    expect(el.shadowRoot?.querySelector(".us-header-meta .mv-chip.is-muted")).toBeNull();
    expect(requireEl<HTMLButtonElement>(el, '[data-action="refresh"]').disabled).toBe(false);

    // Once startup warming clears and control_settings is still unavailable, warn tone & banner appear.
    push({ ...warmingPayload, initializing: false });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-warn")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".mv-alert-row.sev-warning")).not.toBeNull();
  });

  it("handles partial external-input field combinations and VOC-only sensors without curves or toggle switch", async () => {
    const partialPayload = sampleSettings({
      supports_humidity_control: false,
      supports_co2_control: false,
      humidity_settings: [],
      co2_settings: [],
      device_switches: {},
      device_settings: {
        two_sensor_voc_threshold: makeSettingField({
          key: "two_sensor_voc_threshold",
          entity_id: "number.living_voc_thresh",
          value: 400,
          min_value: 200,
          max_value: 1500,
          step: 50,
          unit: "ppm",
        }),
      },
      external_input_enabled: true,
      external_input_settings: [
        makeSettingField({
          key: "external_input_level",
          entity_id: "number.living_ext_level",
          enabled: false,
          value: null,
        }),
        makeSettingField({
          key: "external_input_on_delay",
          entity_id: "number.living_ext_on_delay",
          enabled: false,
          value: null,
          unit: "min",
        }),
        makeSettingField({
          key: "external_input_run_on",
          entity_id: "number.living_ext_run_on",
          enabled: true,
          value: 15,
          min_value: 0,
          max_value: 60,
          step: 1,
          unit: "min",
        }),
      ],
    });

    const el = mountSettingsCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({ callWS: async () => partialPayload }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(2);
    });

    // Expand Sensors (VOC without curves or VOC toggle switch) and External Input (run-on only).
    getSectionBtn(el, "sensors").click();
    getSectionBtn(el, "external_input").click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-curves-grid")).toBeNull();
    expect(
      el.shadowRoot?.querySelector('[data-field-key="two_sensor_voc_threshold"]'),
    ).not.toBeNull();
    expect(el.shadowRoot?.querySelector('[data-field-key="external_input_level"]')).toBeNull();
    expect(el.shadowRoot?.querySelector('[data-field-key="external_input_on_delay"]')).toBeNull();
    expect(el.shadowRoot?.querySelector('[data-field-key="external_input_run_on"]')).not.toBeNull();
  });

  it("handles profile-only header badge, zero-sync toolbar, null switch/curve summaries, slider/input edge interactions, and mid-flight disconnects", async () => {
    const refreshGate = createDeferred<unknown>();
    const copyGate = createDeferred<unknown>();
    const startService = vi.fn(async () => undefined);
    const wsCalls: Array<Record<string, unknown>> = [];

    const payload = sampleSettings({
      entry_id: null,
      operation_mode: null,
      profile_label: "M-WRG-II-E-T-F",
      device_settings_total_count: 0,
      device_settings_synced_count: 0,
      available_programs: ["night_ventilation"],
      entities: { operation_mode: "select.living_operation_mode" },
      humidity_settings: [
        makeSettingField({
          key: "humidity_starting_point",
          entity_id: "number.living_hum_start",
          value: null,
          min_value: 20,
          max_value: 80,
          step: 1,
          unit: "%",
        }),
        makeSettingField({
          key: "humidity_min_level",
          entity_id: "number.living_hum_min",
          value: 20,
          min_value: 10,
          max_value: 100,
          step: 1,
          unit: "%",
        }),
        makeSettingField({
          key: "humidity_max_level",
          entity_id: "number.living_hum_max",
          value: 80,
          min_value: 10,
          max_value: 100,
          step: 1,
          unit: "%",
        }),
      ],
      co2_settings: [
        makeSettingField({
          key: "co2_starting_point",
          entity_id: "number.living_co2_start",
          value: null,
          min_value: 400,
          max_value: 1500,
          step: 50,
          unit: "ppm",
        }),
        makeSettingField({
          key: "co2_min_level",
          entity_id: "number.living_co2_min",
          value: 20,
          min_value: 10,
          max_value: 100,
          step: 1,
          unit: "%",
        }),
        makeSettingField({
          key: "co2_max_level",
          entity_id: "number.living_co2_max",
          value: 80,
          min_value: 10,
          max_value: 100,
          step: 1,
          unit: "%",
        }),
      ],
      device_settings: {
        night_ventilation_duration: makeSettingField({
          key: "night_ventilation_duration",
          entity_id: "number.living_night_dur",
          value: 360,
          min_value: 60,
          max_value: 600,
          step: 30,
          unit: "min",
        }),
      },
      device_switches: {
        standby_close_flaps: makeSwitchSettingField({
          key: "standby_close_flaps",
          entity_id: "switch.living_flaps",
          value: null,
          synced: true,
        }),
      },
      copy_targets: [makeUnitTarget({ key: "slave_3", name: "Bedroom", available: true })],
    });

    const el = mountSettingsCard(
      {
        unit: "slave_2",
        show_header: true,
        show_unit_badge: false,
        show_profile_badge: true,
        language: "en",
      },
      makeMockHass({
        callService: startService,
        callWS: async (msg) => {
          wsCalls.push(msg);
          if (msg.type === WS_COMMANDS.syncDeviceSettings) {
            await refreshGate.promise;
            return { ok: true };
          }
          if (msg.type === WS_COMMANDS.copyDeviceSettings) {
            await copyGate.promise;
            return { ok: true };
          }
          return payload;
        },
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".us-header-meta")).not.toBeNull();
    });
    const root = el.shadowRoot!;
    expect(root.querySelector(".us-unit-name")).toBeNull();
    expect(root.querySelector(".us-header-meta .mv-chip")?.textContent?.trim()).toBe(
      "M-WRG-II-E-T-F",
    );
    expect(root.querySelector(".us-sync-status")).toBeNull();

    // Expand all sections: toggle null-valued switch, exercise slider preview/cancel & input blur/Escape without editing.
    requireEl<HTMLButtonElement>(el, '[data-action="toggle-all"]').click();
    await el.updateComplete;

    const flapsSwitch = requireEl<HTMLButtonElement>(
      el,
      '[data-field-key="standby_close_flaps"] button[role="switch"]',
    );
    flapsSwitch.click();
    await el.updateComplete;
    expect(flapsSwitch.getAttribute("aria-checked")).toBe("true");

    const humMinSlider = requireEl<HTMLElement>(
      el,
      '[data-field-key="humidity_min_level"] mv-airflow-slider',
    );
    // Cancel without prior preview is a safe no-op; double preview preserves original pre-drag value.
    humMinSlider.dispatchEvent(new CustomEvent("airflow-cancel", { bubbles: true }));
    humMinSlider.dispatchEvent(
      new CustomEvent("airflow-preview", { detail: { value: 30 }, bubbles: true }),
    );
    humMinSlider.dispatchEvent(
      new CustomEvent("airflow-preview", { detail: { value: 40 }, bubbles: true }),
    );
    humMinSlider.dispatchEvent(new CustomEvent("airflow-cancel", { bubbles: true }));
    await el.updateComplete;

    const nightInput = requireEl<HTMLInputElement>(
      el,
      '[data-field-key="night_ventilation_duration"] input.us-num-input',
    );
    // Pressing Escape or blurring when not actively editing leaves value untouched.
    nightInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    nightInput.dispatchEvent(new Event("blur", { bubbles: true }));
    await el.updateComplete;

    // Start night_ventilation program on non-subscribed card triggers fallback refresh.
    requireEl<HTMLButtonElement>(el, '[data-start-program="night_ventilation"]').click();
    await vi.waitFor(() => {
      expect(startService).toHaveBeenCalledWith("select", "select_option", {
        entity_id: "select.living_operation_mode",
        option: "night_ventilation",
      });
    });

    // Entryless copy blocks Apply while unsaved drafts exist, then runs cleanly after discard + disconnects mid-flight.
    requireEl<HTMLButtonElement>(el, '[data-action="copy"]').click();
    await el.updateComplete;
    requireEl<HTMLButtonElement>(el, '[data-copy-target="slave_3"]').click();
    await el.updateComplete;
    expect(requireEl<HTMLButtonElement>(el, "[data-copy-apply]").disabled).toBe(true);

    // Discard unsaved standby switch draft -> copy apply becomes enabled and executes cleanly.
    el.discardUnsavedChanges();
    await el.updateComplete;
    expect(requireEl<HTMLButtonElement>(el, "[data-copy-apply]").disabled).toBe(false);
    requireEl<HTMLButtonElement>(el, "[data-copy-apply]").click();
    await el.updateComplete;
    el.remove();
    copyGate.resolve({});
    await Promise.resolve();
    await Promise.resolve();

    // Entryless refresh disconnected mid-flight exits cleanly.
    const el2 = mountSettingsCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === WS_COMMANDS.syncDeviceSettings) {
            await refreshGate.promise;
            return { ok: true };
          }
          return payload;
        },
      }),
    );
    await vi.waitFor(() => {
      expect(el2.shadowRoot?.querySelector('[data-action="refresh"]')).not.toBeNull();
    });
    requireEl<HTMLButtonElement>(el2, '[data-action="refresh"]').click();
    el2.remove();
    refreshGate.reject(new Error("late refresh error"));
    await Promise.resolve();
    await Promise.resolve();
    expect(
      wsCalls.some((m) => m.type === WS_COMMANDS.copyDeviceSettings && !("entry_id" in m)),
    ).toBe(true);
  });

  it("supports hide_toolbar_actions with external triggerRefresh and inline toggleCopyPanel", async () => {
    const wsCalls: Record<string, unknown>[] = [];
    const payload = sampleSettings({
      device_settings_synced_count: 33,
      device_settings_total_count: 33,
    });
    const el = mountSettingsCard(
      {
        unit: "slave_2",
        language: "en",
        show_header: false,
        active_section: "keypad",
        hide_toolbar_actions: true,
      },
      makeMockHass({
        callWS: async (msg) => {
          wsCalls.push(msg);
          if (msg.type === WS_COMMANDS.syncDeviceSettings) return { ok: true };
          return payload;
        },
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".us-single-section")).not.toBeNull();
    });
    // When synced and hide_toolbar_actions is enabled, toolbar is completely omitted.
    expect(el.shadowRoot?.querySelector(".us-toolbar")).toBeNull();

    // External toggleCopyPanel opens inline copy drawer and close dismisses it.
    el.toggleCopyPanel();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-copy-anchor.is-inline .us-copy-panel")).not.toBeNull();
    requireEl<HTMLButtonElement>(el, ".us-copy-close").click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".us-copy-panel")).toBeNull();

    // External triggerRefresh dispatches sync_device_settings WS command.
    el.triggerRefresh();
    await vi.waitFor(() => {
      expect(wsCalls.some((m) => m.type === WS_COMMANDS.syncDeviceSettings)).toBe(true);
    });

    // Guards no-op cleanly when non-admin / unavailable.
    const readonlyEl = mountSettingsCard(
      { unit: "slave_2", language: "en", hide_toolbar_actions: true },
      makeMockHass({ callWS: async () => sampleSettings({ can_manage: false }) }),
    );
    await vi.waitFor(() => {
      expect(readonlyEl.shadowRoot?.querySelector(".us-flat-list")).not.toBeNull();
    });
    const prevCount = wsCalls.length;
    readonlyEl.triggerRefresh();
    readonlyEl.toggleCopyPanel();
    await readonlyEl.updateComplete;
    expect(wsCalls.length).toBe(prevCount);
    expect(readonlyEl.shadowRoot?.querySelector(".us-copy-panel")).toBeNull();

    // Wide container updates the 1:1 sensor curve viewBox width cleanly.
    const wideEl = document.createElement(CARD_TAG) as MeltemUnitSettingsCard;
    Object.defineProperty(wideEl, "clientWidth", { value: 720, configurable: true });
    wideEl.setConfig({
      unit: "slave_2",
      language: "en",
      active_section: "sensors",
      default_expand_curves: true,
    });
    wideEl.hass = makeMockHass({ callWS: async () => payload });
    document.body.append(wideEl);
    await vi.waitFor(() => {
      expect(wideEl.shadowRoot?.querySelector("svg.us-curve-svg")).not.toBeNull();
    });
    expect(wideEl.shadowRoot?.querySelector("svg.us-curve-svg")?.getAttribute("viewBox")).toBe(
      "0 0 652 156",
    );
  });

  it("renders external 230 V sequence summary for instant start, immediate stop, zero max_airflow, and fallback quick chip units", async () => {
    const extPayload = makeFullProfilePayload({
      language: "en",
      max_airflow: 0,
      external_input_enabled: true,
      external_input_settings: [
        makeSettingField({
          key: "external_input_level",
          entity_id: "number.living_ext_level",
          enabled: true,
          value: 60,
          min_value: 10,
          max_value: 100,
          step: 10,
          unit: "%",
        }),
        makeSettingField({
          key: "external_input_on_delay",
          entity_id: "number.living_ext_delay",
          enabled: true,
          value: 0,
          min_value: 0,
          max_value: 240,
          step: 1,
          unit: "min",
        }),
        makeSettingField({
          key: "external_input_run_on",
          entity_id: "number.living_ext_run_on",
          enabled: true,
          value: 0,
          min_value: 0,
          max_value: 240,
          step: 1,
          unit: "%", // exercises generic integer quick-chip fallback
        }),
      ],
    });
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", active_section: "external_input" },
      makeMockHass({ callWS: async () => extPayload }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".us-ext-summary")).not.toBeNull();
    });
    expect(requireEl(el, ".us-ext-summary").textContent?.trim()).toBe(
      "Signal on → immediately 60% → Signal off → stops immediately",
    );
    expect(
      requireEl(el, '[data-field-key="external_input_level"]').classList.contains(
        "has-inline-approx",
      ),
    ).toBe(false);
    expect(
      Array.from(
        requireEl(el, '[data-field-key="external_input_run_on"]').querySelectorAll(
          ".us-quick-chip",
        ),
      ).map((c) => c.textContent?.trim()),
    ).toEqual(["10", "15", "30"]);
    el.remove();

    // Disabled external_input in single-section mode renders opt-in box with and without device_url.
    const disabledExtEl = mountSettingsCard(
      { unit: "slave_2", language: "en", active_section: "external_input" },
      makeMockHass({
        callWS: async () =>
          makeFullProfilePayload({
            external_input_enabled: false,
            external_input_settings: [],
            device_url: "/config/devices/device/dev_living",
          }),
      }),
    );
    await vi.waitFor(() => {
      expect(disabledExtEl.shadowRoot?.querySelector(".us-optin-box")).not.toBeNull();
    });
    expect(disabledExtEl.shadowRoot?.querySelector(".us-optin-box a")).not.toBeNull();
  });
});
