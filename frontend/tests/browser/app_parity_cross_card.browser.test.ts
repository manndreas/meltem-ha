/**
 * Cross-card browser integration tests for the device-config subview sibling
 * coordination, all-profile room detail composition, responsive/theme/RTL
 * matrix, keyboard accessibility, Forced Colors, and reduced motion in real
 * Chromium.
 */

import { describe, expect, it, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";

import type { MeltemDeviceConfigHubCard } from "../../src/cards/device_config_hub/device-config-hub-card.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { MeltemScheduleCard } from "../../src/cards/schedule/schedule-card.ts";
import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import type {
  RoomOverviewPayload,
  ScheduleModeKind,
  SettingFieldPayload,
  SwitchSettingFieldPayload,
  UnitSchedulePayload,
  UnitSettingsPayload,
} from "../../src/generated/ws_types.ts";
import { WS_COMMANDS } from "../../src/shared/ws_commands.ts";
import type { HomeAssistant } from "../../src/types.ts";
import {
  makeDeviceConfigHubUnit,
  makeRoomPayload,
  makeScheduleSwitchPoint,
  makeSettingField,
  makeSwitchSettingField,
  makeUnitSchedulePayload,
  makeUnitSettingsPayload,
} from "../helpers/fixtures.ts";
import {
  applyHaTheme,
  assertNoOverflow,
  makeBrowserDeviceConfigHubPayload,
  makeBrowserHass,
  mountCard,
  setupBrowserSuite,
} from "./browser_helpers.ts";

setupBrowserSuite();

type MeltemProfile = "ii_plain" | "s_plain" | "ii_f" | "ii_fc" | "ii_fc_voc";

const ALL_PROFILES: readonly MeltemProfile[] = [
  "ii_plain",
  "s_plain",
  "ii_f",
  "ii_fc",
  "ii_fc_voc",
];

const HUMIDITY_PROFILES = new Set<MeltemProfile>(["ii_f", "ii_fc", "ii_fc_voc"]);
const CO2_PROFILES = new Set<MeltemProfile>(["ii_fc", "ii_fc_voc"]);
const VOC_PROFILES = new Set<MeltemProfile>(["ii_fc_voc"]);
const II_PROFILES = new Set<MeltemProfile>(["ii_plain", "ii_f", "ii_fc", "ii_fc_voc"]);

const PROFILE_LABELS: Readonly<Record<MeltemProfile, string>> = {
  ii_plain: "M-WRG-II",
  s_plain: "M-WRG-S",
  ii_f: "M-WRG-II (-F)",
  ii_fc: "M-WRG-II (-FC)",
  ii_fc_voc: "M-WRG-II (-FC-VOC)",
};

function makeProfileSettingsPayload(
  profile: MeltemProfile,
  overrides: Partial<UnitSettingsPayload> = {},
): UnitSettingsPayload {
  const isII = II_PROFILES.has(profile);
  const hasHumidity = HUMIDITY_PROFILES.has(profile);
  const hasCo2 = CO2_PROFILES.has(profile);
  const hasVoc = VOC_PROFILES.has(profile);
  const step = isII ? 1 : 10;

  const deviceSettings: Record<string, SettingFieldPayload> = {
    intensive_airflow: makeSettingField({
      key: "intensive_airflow",
      entity_id: "number.unit_intensive_airflow",
      value: 80,
      min_value: 0,
      max_value: 100,
      step,
      unit: "m³/h",
    }),
    intensive_duration: makeSettingField({
      key: "intensive_duration",
      entity_id: "number.unit_intensive_duration",
      value: 15,
      min_value: 0,
      max_value: 240,
      step: 1,
      unit: "min",
    }),
    keypad_low_airflow: makeSettingField({
      key: "keypad_low_airflow",
      entity_id: "number.unit_keypad_low_airflow",
      value: 10,
      min_value: 0,
      max_value: 100,
      step,
      unit: "m³/h",
    }),
    keypad_medium_airflow: makeSettingField({
      key: "keypad_medium_airflow",
      entity_id: "number.unit_keypad_medium_airflow",
      value: 30,
      min_value: 0,
      max_value: 100,
      step,
      unit: "m³/h",
    }),
    keypad_high_airflow: makeSettingField({
      key: "keypad_high_airflow",
      entity_id: "number.unit_keypad_high_airflow",
      value: 60,
      min_value: 0,
      max_value: 100,
      step,
      unit: "m³/h",
    }),
    interval_operating_airflow: makeSettingField({
      key: "interval_operating_airflow",
      entity_id: "number.unit_interval_operating_airflow",
      value: 30,
      min_value: 0,
      max_value: 100,
      step,
      unit: "m³/h",
    }),
    interval_pause_airflow: makeSettingField({
      key: "interval_pause_airflow",
      entity_id: "number.unit_interval_pause_airflow",
      value: 0,
      min_value: 0,
      max_value: 100,
      step,
      unit: "m³/h",
    }),
    interval_operating_time: makeSettingField({
      key: "interval_operating_time",
      entity_id: "number.unit_interval_operating_time",
      value: 60,
      min_value: 1,
      max_value: 1440,
      step: 1,
      unit: "min",
    }),
    interval_pause_time: makeSettingField({
      key: "interval_pause_time",
      entity_id: "number.unit_interval_pause_time",
      value: 60,
      min_value: 1,
      max_value: 1440,
      step: 1,
      unit: "min",
    }),
    night_ventilation_supply_airflow: makeSettingField({
      key: "night_ventilation_supply_airflow",
      entity_id: "number.unit_night_supply",
      value: 20,
      min_value: 0,
      max_value: 100,
      step,
      unit: "m³/h",
    }),
    night_ventilation_extract_airflow: makeSettingField({
      key: "night_ventilation_extract_airflow",
      entity_id: "number.unit_night_extract",
      value: 20,
      min_value: 0,
      max_value: 100,
      step,
      unit: "m³/h",
    }),
    cross_air_supply_mode_supply_airflow: makeSettingField({
      key: "cross_air_supply_mode_supply_airflow",
      entity_id: "number.unit_cross_sup_sup",
      value: 50,
      min_value: 0,
      max_value: 100,
      step,
      unit: "m³/h",
    }),
    cross_air_supply_mode_extract_airflow: makeSettingField({
      key: "cross_air_supply_mode_extract_airflow",
      entity_id: "number.unit_cross_sup_ext",
      value: 0,
      min_value: 0,
      max_value: 100,
      step,
      unit: "m³/h",
    }),
    cross_air_extract_mode_supply_airflow: makeSettingField({
      key: "cross_air_extract_mode_supply_airflow",
      entity_id: "number.unit_cross_ext_sup",
      value: 0,
      min_value: 0,
      max_value: 100,
      step,
      unit: "m³/h",
    }),
    cross_air_extract_mode_extract_airflow: makeSettingField({
      key: "cross_air_extract_mode_extract_airflow",
      entity_id: "number.unit_cross_ext_ext",
      value: 50,
      min_value: 0,
      max_value: 100,
      step,
      unit: "m³/h",
    }),
    standby_pause_time: makeSettingField({
      key: "standby_pause_time",
      entity_id: "number.unit_standby_pause",
      value: 60,
      min_value: 1,
      max_value: 255,
      step: 1,
      unit: "min",
    }),
    standby_sample_time: makeSettingField({
      key: "standby_sample_time",
      entity_id: "number.unit_standby_sample",
      value: 5,
      min_value: 5,
      max_value: 255,
      step: 1,
      unit: "min",
    }),
    standby_sample_airflow: makeSettingField({
      key: "standby_sample_airflow",
      entity_id: "number.unit_standby_airflow",
      value: 20,
      min_value: 10,
      max_value: 100,
      step,
      unit: "m³/h",
    }),
  };

  if (isII) {
    deviceSettings.keypad_key4_supply_airflow = makeSettingField({
      key: "keypad_key4_supply_airflow",
      entity_id: "number.unit_key4_sup",
      value: 70,
      min_value: 0,
      max_value: 100,
      step: 1,
      unit: "m³/h",
    });
    deviceSettings.keypad_key4_extract_airflow = makeSettingField({
      key: "keypad_key4_extract_airflow",
      entity_id: "number.unit_key4_ext",
      value: 70,
      min_value: 0,
      max_value: 100,
      step: 1,
      unit: "m³/h",
    });
    deviceSettings.night_ventilation_duration = makeSettingField({
      key: "night_ventilation_duration",
      entity_id: "number.unit_night_duration",
      value: 360,
      min_value: 0,
      max_value: 1440,
      step: 1,
      unit: "min",
    });
    deviceSettings.mode_led_on_time = makeSettingField({
      key: "mode_led_on_time",
      entity_id: "number.unit_mode_led_on_time",
      value: 10,
      min_value: 0,
      max_value: 180,
      step: 1,
      unit: "s",
    });
    deviceSettings.status_led_on_time = makeSettingField({
      key: "status_led_on_time",
      entity_id: "number.unit_status_led_on_time",
      value: 10,
      min_value: 0,
      max_value: 180,
      step: 1,
      unit: "s",
    });
  }

  if (hasHumidity) {
    deviceSettings.temperature_program_airflow = makeSettingField({
      key: "temperature_program_airflow",
      entity_id: "number.unit_temp_flow",
      value: 30,
      min_value: 0,
      max_value: 100,
      step,
      unit: "m³/h",
    });
    deviceSettings.temperature_program_min_supply_temp = makeSettingField({
      key: "temperature_program_min_supply_temp",
      entity_id: "number.unit_temp_min",
      value: 14.5,
      min_value: 0,
      max_value: 50,
      step: 0.5,
      unit: "°C",
    });
    deviceSettings.temperature_program_max_supply_temp = makeSettingField({
      key: "temperature_program_max_supply_temp",
      entity_id: "number.unit_temp_max",
      value: 26.0,
      min_value: 0,
      max_value: 50,
      step: 0.5,
      unit: "°C",
    });
  }

  const deviceSwitches: Record<string, SwitchSettingFieldPayload> = {
    keypad_enabled: makeSwitchSettingField({
      key: "keypad_enabled",
      entity_id: "switch.unit_keypad_enabled",
      value: true,
    }),
    standby_close_flaps: makeSwitchSettingField({
      key: "standby_close_flaps",
      entity_id: "switch.unit_standby_flaps",
      value: true,
    }),
    filter_buzzer_enabled: makeSwitchSettingField({
      key: "filter_buzzer_enabled",
      entity_id: "switch.unit_filter_buzzer",
      value: true,
    }),
  };

  if (hasVoc) {
    deviceSwitches.two_sensor_voc_enabled = makeSwitchSettingField({
      key: "two_sensor_voc_enabled",
      entity_id: "switch.unit_voc_enabled",
      value: true,
    });
    deviceSettings.two_sensor_voc_threshold = makeSettingField({
      key: "two_sensor_voc_threshold",
      entity_id: "number.unit_voc_threshold",
      value: 1000,
      min_value: 0,
      max_value: 4000,
      step: 10,
      unit: "ppm",
    });
    deviceSettings.two_sensor_voc_min_supply_airflow = makeSettingField({
      key: "two_sensor_voc_min_supply_airflow",
      entity_id: "number.unit_voc_min_supply",
      value: 20,
      min_value: 0,
      max_value: 100,
      step: 1,
      unit: "m³/h",
    });
    deviceSettings.two_sensor_voc_delay = makeSettingField({
      key: "two_sensor_voc_delay",
      entity_id: "number.unit_voc_delay",
      value: 10,
      min_value: 0,
      max_value: 120,
      step: 1,
      unit: "min",
    });
  }

  const totalTags = Object.keys(deviceSettings).length + Object.keys(deviceSwitches).length;

  return makeUnitSettingsPayload({
    language: "en",
    profile,
    profile_label: PROFILE_LABELS[profile],
    max_airflow: isII ? 100 : 97,
    available_programs: hasHumidity
      ? ["interval", "temperature_program", "night_ventilation"]
      : ["interval", "night_ventilation"],
    control_settings_available: hasHumidity,
    supports_humidity_control: hasHumidity,
    supports_co2_control: hasCo2,
    humidity_extract_air: hasHumidity ? 54 : null,
    co2_extract_air: hasCo2 ? 840 : null,
    humidity_settings: hasHumidity
      ? [
          makeSettingField({
            key: "humidity_starting_point",
            entity_id: "number.unit_h_start",
            value: 60,
            min_value: 40,
            max_value: 80,
            step: 1,
          }),
          makeSettingField({
            key: "humidity_min_level",
            entity_id: "number.unit_h_min",
            value: 20,
          }),
          makeSettingField({
            key: "humidity_max_level",
            entity_id: "number.unit_h_max",
            value: 70,
            min_value: 10,
          }),
        ]
      : [],
    co2_settings: hasCo2
      ? [
          makeSettingField({
            key: "co2_starting_point",
            entity_id: "number.unit_c_start",
            value: 800,
            min_value: 500,
            max_value: 1200,
            step: 1,
            unit: "ppm",
          }),
          makeSettingField({
            key: "co2_min_level",
            entity_id: "number.unit_c_min",
            value: 20,
          }),
          makeSettingField({
            key: "co2_max_level",
            entity_id: "number.unit_c_max",
            value: 80,
            min_value: 10,
          }),
        ]
      : [],
    device_settings: deviceSettings,
    device_switches: deviceSwitches,
    device_settings_synced_count: totalTags,
    device_settings_total_count: totalTags,
    ...overrides,
  });
}

function makeProfileRoomPayload(
  profile: MeltemProfile,
  overrides: Partial<RoomOverviewPayload> = {},
): RoomOverviewPayload {
  const isII = II_PROFILES.has(profile);
  const hasHumidity = HUMIDITY_PROFILES.has(profile);
  const hasCo2 = CO2_PROFILES.has(profile);
  const hasVoc = VOC_PROFILES.has(profile);

  const operationModeOptions = hasCo2
    ? [
        "inactive",
        "humidity_control",
        "co2_control",
        "automatic",
        "interval",
        "temperature_program",
        "night_ventilation",
      ]
    : hasHumidity
      ? ["inactive", "humidity_control", "interval", "temperature_program", "night_ventilation"]
      : ["inactive", "interval", "night_ventilation"];

  const sensorControlOptions = hasCo2
    ? ["inactive", "humidity_control", "co2_control", "automatic"]
    : hasHumidity
      ? ["inactive", "humidity_control"]
      : [];

  return makeRoomPayload({
    language: "en",
    name: `Room ${profile}`,
    profile_label: PROFILE_LABELS[profile],
    max_airflow: isII ? 100 : 97,
    operation_mode: "manual",
    operation_mode_options: operationModeOptions,
    sensor_control_options: sensorControlOptions,
    extract_air_temperature: hasHumidity ? 21.5 : null,
    supply_air_temperature: hasHumidity ? 19.2 : null,
    outdoor_air_temperature: hasHumidity ? 6.4 : null,
    exhaust_temperature: 9.8,
    humidity_extract_air: hasHumidity ? 52 : null,
    humidity_supply_air: hasHumidity ? 42 : null,
    absolute_humidity_extract_air: hasHumidity ? 9.8 : null,
    absolute_humidity_supply_air: hasHumidity ? 6.9 : null,
    co2_extract_air: hasCo2 ? 780 : null,
    voc_supply_air: hasVoc ? 310 : null,
    heat_recovery_efficiency: hasHumidity ? 85.4 : null,
    time_program_active: true,
    preset_low_airflow: 10,
    preset_medium_airflow: 30,
    preset_high_airflow: 60,
    preset_intensive_airflow: 80,
    preset_intensive_duration: 15,
    entities: {
      supply_level: "fan.unit_supply",
      extract_level: "fan.unit_extract",
      link_airflow: "switch.unit_link",
      intensive: "switch.unit_intensive",
      time_program: "switch.unit_time_program",
      preset_mode: "select.unit_preset",
      operation_mode: "select.unit_mode",
      days_until_filter_change: "sensor.unit_filter",
    },
    ...overrides,
  });
}

function makeProfileSchedulePayload(
  profile: MeltemProfile,
  overrides: Partial<UnitSchedulePayload> = {},
): UnitSchedulePayload {
  const hasHumidity = HUMIDITY_PROFILES.has(profile);
  const hasCo2 = CO2_PROFILES.has(profile);
  const allowedModes: ScheduleModeKind[] = [
    "off",
    "low",
    "medium",
    "high",
    "manual",
    "unbalanced",
    ...(hasHumidity ? (["humidity_control"] as const) : []),
    ...(hasCo2 ? (["co2_control", "automatic"] as const) : []),
  ];

  return makeUnitSchedulePayload({
    language: "en",
    name: `Room ${profile}`,
    profile,
    profile_label: PROFILE_LABELS[profile],
    today_day_of_week: 2,
    allowed_modes: allowedModes,
    points: [
      makeScheduleSwitchPoint({ slot: 0, day_of_week: 0, hour: 7, minute: 0, mode: "medium" }),
      makeScheduleSwitchPoint({ slot: 1, day_of_week: 0, hour: 22, minute: 0, mode: "low" }),
      makeScheduleSwitchPoint({ slot: 2, day_of_week: 2, hour: 8, minute: 0, mode: "high" }),
      makeScheduleSwitchPoint({ slot: 3, day_of_week: 6, hour: 23, minute: 0, mode: "low" }),
    ],
    ...overrides,
  });
}

interface MountedDeviceConfigSubview {
  readonly hub: MeltemDeviceConfigHubCard;
  readonly settings: MeltemUnitSettingsCard;
  readonly schedule: MeltemScheduleCard;
  readonly wrap: HTMLDivElement;
  readonly cleanup: () => void;
}

async function mountDeviceConfigSubview(opts: {
  width: number;
  dark?: boolean;
  rtl?: boolean;
  language?: string;
}): Promise<MountedDeviceConfigSubview> {
  const lang = opts.language ?? "en";
  const hubPayload = makeBrowserDeviceConfigHubPayload({
    language: lang,
    units: [
      makeDeviceConfigHubUnit({
        key: "slave_2",
        name: "Living Room",
        profile: "ii_fc",
        profile_label: "M-WRG-II (-FC)",
        low_airflow: 10,
        medium_airflow: 30,
        high_airflow: 60,
        intensive_airflow: 80,
        intensive_duration: 15,
        schedule_count: 4,
      }),
      makeDeviceConfigHubUnit({
        key: "slave_3",
        name: "Bedroom",
        profile: "ii_f",
        profile_label: "M-WRG-II (-F)",
        low_airflow: 10,
        medium_airflow: 20,
        high_airflow: 50,
        intensive_airflow: 70,
        intensive_duration: 20,
        schedule_count: 2,
        differs_from_majority: true,
        differing_columns: ["presets", "intensive", "schedule"],
      }),
    ],
  });

  const settingsByUnit: Readonly<Record<string, UnitSettingsPayload>> = {
    slave_2: makeProfileSettingsPayload("ii_fc", {
      language: lang,
      unit_key: "slave_2",
      name: "Living Room",
    }),
    slave_3: makeProfileSettingsPayload("ii_f", {
      language: lang,
      unit_key: "slave_3",
      name: "Bedroom",
      device_settings: {
        ...makeProfileSettingsPayload("ii_f").device_settings,
        intensive_duration: makeSettingField({
          key: "intensive_duration",
          entity_id: "number.bed_intensive_duration",
          value: 20,
          min_value: 0,
          max_value: 240,
          step: 1,
          unit: "min",
        }),
      },
    }),
  };

  const scheduleByUnit: Readonly<Record<string, UnitSchedulePayload>> = {
    slave_2: makeProfileSchedulePayload("ii_fc", {
      language: lang,
      unit_key: "slave_2",
      unit: "slave_2",
      name: "Living Room",
      today_day_of_week: 2,
      points: [
        makeScheduleSwitchPoint({ slot: 0, day_of_week: 0, hour: 7, minute: 0, mode: "medium" }),
        makeScheduleSwitchPoint({ slot: 1, day_of_week: 0, hour: 22, minute: 0, mode: "low" }),
        makeScheduleSwitchPoint({
          slot: 2,
          day_of_week: 2,
          hour: 8,
          minute: 30,
          mode: "automatic",
        }),
        makeScheduleSwitchPoint({ slot: 3, day_of_week: 6, hour: 23, minute: 0, mode: "low" }),
      ],
    }),
    slave_3: makeProfileSchedulePayload("ii_f", {
      language: lang,
      unit_key: "slave_3",
      unit: "slave_3",
      name: "Bedroom",
      today_day_of_week: 2,
      points: [
        makeScheduleSwitchPoint({ slot: 0, day_of_week: 1, hour: 6, minute: 30, mode: "low" }),
        makeScheduleSwitchPoint({
          slot: 1,
          day_of_week: 2,
          hour: 21,
          minute: 30,
          mode: "humidity_control",
        }),
      ],
    }),
  };

  const hass: HomeAssistant = makeBrowserHass(async (msg) => {
    if (msg.type === WS_COMMANDS.deviceConfigHub) return hubPayload;
    if (msg.type === "meltem_ventilation/unit_settings") {
      return msg.unit === "slave_3" ? settingsByUnit.slave_3 : settingsByUnit.slave_2;
    }
    if (msg.type === WS_COMMANDS.unitSchedule) {
      return msg.unit === "slave_3" ? scheduleByUnit.slave_3 : scheduleByUnit.slave_2;
    }
    return {};
  }, lang);

  const mountedHub = await mountCard<MeltemDeviceConfigHubCard>({
    tag: "mv-browser-device-config-hub-card",
    config: { show_header: true, room_navigation_enabled: true, language: lang },
    hass,
    width: opts.width,
    height: 1600,
    dark: opts.dark ?? false,
    rtl: opts.rtl ?? false,
    waitForSelector: "button.dc-row-btn",
  });

  const settings = document.createElement(
    "mv-browser-unit-settings-card",
  ) as MeltemUnitSettingsCard;
  settings.setConfig({
    unit: "slave_2",
    show_header: true,
    sync_selected_unit: true,
    language: lang,
  });
  settings.hass = hass;
  mountedHub.wrap.appendChild(settings);

  const schedule = document.createElement("mv-browser-schedule-card") as MeltemScheduleCard;
  schedule.setConfig({
    unit: "slave_2",
    show_header: true,
    sync_selected_unit: true,
    language: lang,
  });
  schedule.hass = hass;
  mountedHub.wrap.appendChild(schedule);

  await vi.waitFor(() => {
    expect(settings.shadowRoot?.querySelector('[data-section="keypad"]')).not.toBeNull();
    expect(schedule.shadowRoot?.querySelector('[role="tablist"]')).not.toBeNull();
  });
  await Promise.all([
    mountedHub.card.updateComplete,
    settings.updateComplete,
    schedule.updateComplete,
  ]);

  return {
    hub: mountedHub.card,
    settings,
    schedule,
    wrap: mountedHub.wrap,
    cleanup: mountedHub.cleanup,
  };
}

// ---------------------------------------------------------------------------
// 1. Device-Config Subview Sibling Coordination
// ---------------------------------------------------------------------------

describe("Device-config subview sibling coordination (Hub + Unit Settings + Schedule)", () => {
  it("switches both Unit Settings and Schedule in lockstep on clean room row selection", async () => {
    const view = await mountDeviceConfigSubview({ width: 1280 });
    try {
      const hubRoot = view.hub.shadowRoot!;
      const settingsRoot = view.settings.shadowRoot!;
      const scheduleRoot = view.schedule.shadowRoot!;

      expect(settingsRoot.querySelector(".us-unit-name")?.textContent).toContain("Living Room");
      expect(scheduleRoot.querySelector(".mv-card-header")?.textContent).toContain("Living Room");
      expect(scheduleRoot.textContent).toContain("08:30");

      const rowBtns = hubRoot.querySelectorAll<HTMLButtonElement>("button.dc-row-btn");
      expect(rowBtns).toHaveLength(2);
      rowBtns[1].click();

      await vi.waitFor(() => {
        expect(settingsRoot.querySelector(".us-unit-name")?.textContent).toContain("Bedroom");
        expect(scheduleRoot.querySelector(".mv-card-header")?.textContent).toContain("Bedroom");
        expect(scheduleRoot.textContent).toContain("21:30");
      });

      // Expand Keypad & Intensive on Bedroom to confirm settings values also switched.
      settingsRoot.querySelector<HTMLButtonElement>('[data-section="keypad"]')!.click();
      await view.settings.updateComplete;
      expect(settingsRoot.querySelector<HTMLInputElement>("input.us-num-input")?.value).toBe("20");
    } finally {
      view.cleanup();
    }
  });

  it("blocks premature sibling switches when Unit Settings is dirty, supports Stay, and switches both siblings atomically on Discard & switch", async () => {
    const view = await mountDeviceConfigSubview({ width: 1280 });
    try {
      const hubRoot = view.hub.shadowRoot!;
      const settingsRoot = view.settings.shadowRoot!;
      const scheduleRoot = view.schedule.shadowRoot!;

      // Expand Keypad & Intensive on Living Room and edit intensive_duration to make Unit Settings dirty.
      settingsRoot.querySelector<HTMLButtonElement>('[data-section="keypad"]')!.click();
      await view.settings.updateComplete;
      const durationInput = settingsRoot.querySelector<HTMLInputElement>("input.us-num-input")!;
      expect(durationInput.value).toBe("15");
      durationInput.value = "45";
      durationInput.dispatchEvent(new Event("change", { bubbles: true }));
      await view.settings.updateComplete;
      expect(settingsRoot.querySelector(".mv-confirm-bar")).not.toBeNull();

      // Click Bedroom row in Hub -> Phase 1 checkOnly is prevented; NEITHER sibling switches!
      const rowBtns = hubRoot.querySelectorAll<HTMLButtonElement>("button.dc-row-btn");
      rowBtns[1].click();
      await Promise.all([
        view.hub.updateComplete,
        view.settings.updateComplete,
        view.schedule.updateComplete,
      ]);

      const discardBar = hubRoot.querySelector(".dc-discard-bar");
      expect(discardBar).not.toBeNull();
      expect(discardBar?.textContent).toContain("Living Room");
      expect(discardBar?.textContent).toContain("Bedroom");
      expect(settingsRoot.querySelector(".us-unit-name")?.textContent).toContain("Living Room");
      expect(scheduleRoot.querySelector(".mv-card-header")?.textContent).toContain("Living Room");

      // Clicking Stay preserves the dirty draft and keeps both siblings on Living Room.
      hubRoot.querySelector<HTMLButtonElement>(".dc-discard-cancel")!.click();
      await view.hub.updateComplete;
      expect(hubRoot.querySelector(".dc-discard-bar")).toBeNull();
      expect(settingsRoot.querySelector<HTMLInputElement>("input.us-num-input")?.value).toBe("45");
      expect(settingsRoot.querySelector(".mv-confirm-bar")).not.toBeNull();
      expect(scheduleRoot.querySelector(".mv-card-header")?.textContent).toContain("Living Room");

      // Click Bedroom again -> click Discard & switch -> clears draft and switches BOTH siblings!
      rowBtns[1].click();
      await view.hub.updateComplete;
      expect(hubRoot.querySelector(".dc-discard-bar")).not.toBeNull();
      hubRoot.querySelector<HTMLButtonElement>(".dc-discard-confirm")!.click();

      await vi.waitFor(() => {
        expect(hubRoot.querySelector(".dc-discard-bar")).toBeNull();
        expect(settingsRoot.querySelector(".us-unit-name")?.textContent).toContain("Bedroom");
        expect(scheduleRoot.querySelector(".mv-card-header")?.textContent).toContain("Bedroom");
        expect(settingsRoot.querySelector(".mv-confirm-bar")).toBeNull();
      });
    } finally {
      view.cleanup();
    }
  });

  it("blocks premature sibling switches when Schedule draft form is open, supports Stay, and switches both siblings atomically on Discard & switch", async () => {
    const view = await mountDeviceConfigSubview({ width: 1280 });
    try {
      const hubRoot = view.hub.shadowRoot!;
      const settingsRoot = view.settings.shadowRoot!;
      const scheduleRoot = view.schedule.shadowRoot!;

      // Open Add switchpoint form in Schedule.
      scheduleRoot.querySelector<HTMLButtonElement>(".sc-add-btn")!.click();
      await view.schedule.updateComplete;
      expect(scheduleRoot.querySelector("form.sc-form-panel")).not.toBeNull();

      // Click Bedroom row -> NEITHER Unit Settings NOR Schedule switches prematurely.
      const rowBtns = hubRoot.querySelectorAll<HTMLButtonElement>("button.dc-row-btn");
      rowBtns[1].click();
      await Promise.all([
        view.hub.updateComplete,
        view.settings.updateComplete,
        view.schedule.updateComplete,
      ]);

      expect(hubRoot.querySelector(".dc-discard-bar")).not.toBeNull();
      expect(settingsRoot.querySelector(".us-unit-name")?.textContent).toContain("Living Room");
      expect(scheduleRoot.querySelector(".mv-card-header")?.textContent).toContain("Living Room");

      // Stay preserves open form and room selection.
      hubRoot.querySelector<HTMLButtonElement>(".dc-discard-cancel")!.click();
      await view.hub.updateComplete;
      expect(hubRoot.querySelector(".dc-discard-bar")).toBeNull();
      expect(scheduleRoot.querySelector("form.sc-form-panel")).not.toBeNull();
      expect(settingsRoot.querySelector(".us-unit-name")?.textContent).toContain("Living Room");

      // Discard & switch closes draft form and switches BOTH siblings cleanly to Bedroom.
      rowBtns[1].click();
      await view.hub.updateComplete;
      hubRoot.querySelector<HTMLButtonElement>(".dc-discard-confirm")!.click();

      await vi.waitFor(() => {
        expect(hubRoot.querySelector(".dc-discard-bar")).toBeNull();
        expect(scheduleRoot.querySelector("form.sc-form-panel")).toBeNull();
        expect(settingsRoot.querySelector(".us-unit-name")?.textContent).toContain("Bedroom");
        expect(scheduleRoot.querySelector(".mv-card-header")?.textContent).toContain("Bedroom");
      });
    } finally {
      view.cleanup();
    }
  });

  it("scopes sibling handshakes by entry_id so Entry B Hub clicks are not blocked or hijacked by Entry A dirty cards", async () => {
    const viewA = await mountDeviceConfigSubview({ width: 1280 });
    // Re-scope Entry A cards to entry_a.
    viewA.hub.setConfig({
      show_header: true,
      entry_id: "entry_a",
      room_navigation_enabled: true,
      language: "en",
    });
    viewA.settings.setConfig({
      unit: "slave_2",
      entry_id: "entry_a",
      show_header: true,
      sync_selected_unit: true,
      language: "en",
    });
    viewA.schedule.setConfig({
      unit: "slave_2",
      entry_id: "entry_a",
      show_header: true,
      sync_selected_unit: true,
      language: "en",
    });

    const hubPayloadB = makeBrowserDeviceConfigHubPayload({
      entry_id: "entry_b",
      language: "en",
      units: [
        makeDeviceConfigHubUnit({ key: "slave_2", name: "Guest Room" }),
        makeDeviceConfigHubUnit({ key: "slave_3", name: "Study" }),
      ],
    });
    const hassB = makeBrowserHass(async (msg) => {
      if (msg.type === WS_COMMANDS.deviceConfigHub) return hubPayloadB;
      if (msg.type === "meltem_ventilation/unit_settings") {
        const isStudy = msg.unit === "slave_3";
        return makeProfileSettingsPayload("ii_fc", {
          entry_id: "entry_b",
          unit_key: isStudy ? "slave_3" : "slave_2",
          name: isStudy ? "Study" : "Guest Room",
        });
      }
      if (msg.type === WS_COMMANDS.unitSchedule) {
        const isStudy = msg.unit === "slave_3";
        return makeProfileSchedulePayload("ii_fc", {
          entry_id: "entry_b",
          unit_key: isStudy ? "slave_3" : "slave_2",
          unit: isStudy ? "slave_3" : "slave_2",
          name: isStudy ? "Study" : "Guest Room",
        });
      }
      return {};
    }, "en");

    const hubB = document.createElement(
      "mv-browser-device-config-hub-card",
    ) as MeltemDeviceConfigHubCard;
    hubB.setConfig({ show_header: true, entry_id: "entry_b", language: "en" });
    hubB.hass = hassB;
    viewA.wrap.appendChild(hubB);

    const settingsB = document.createElement(
      "mv-browser-unit-settings-card",
    ) as MeltemUnitSettingsCard;
    settingsB.setConfig({
      unit: "slave_2",
      entry_id: "entry_b",
      show_header: true,
      sync_selected_unit: true,
      language: "en",
    });
    settingsB.hass = hassB;
    viewA.wrap.appendChild(settingsB);

    const scheduleB = document.createElement("mv-browser-schedule-card") as MeltemScheduleCard;
    scheduleB.setConfig({
      unit: "slave_2",
      entry_id: "entry_b",
      show_header: true,
      sync_selected_unit: true,
      language: "en",
    });
    scheduleB.hass = hassB;
    viewA.wrap.appendChild(scheduleB);

    try {
      await vi.waitFor(() => {
        expect(viewA.schedule.shadowRoot?.querySelector(".sc-add-btn")).not.toBeNull();
        expect(hubB.shadowRoot?.querySelectorAll("button.dc-row-btn")).toHaveLength(2);
        expect(settingsB.shadowRoot?.querySelector(".us-unit-name")?.textContent).toContain(
          "Guest Room",
        );
        expect(scheduleB.shadowRoot?.querySelector(".mv-card-header")?.textContent).toContain(
          "Guest Room",
        );
      });

      // Dirty Entry A's Schedule card.
      viewA.schedule.shadowRoot!.querySelector<HTMLButtonElement>(".sc-add-btn")!.click();
      await viewA.schedule.updateComplete;
      expect(viewA.schedule.shadowRoot?.querySelector("form.sc-form-panel")).not.toBeNull();

      // Click Study row on Entry B Hub -> Entry B siblings switch cleanly; Entry A stays untouched and does not block Entry B!
      hubB.shadowRoot!.querySelectorAll<HTMLButtonElement>("button.dc-row-btn")[1].click();
      await vi.waitFor(() => {
        expect(settingsB.shadowRoot?.querySelector(".us-unit-name")?.textContent).toContain(
          "Study",
        );
        expect(scheduleB.shadowRoot?.querySelector(".mv-card-header")?.textContent).toContain(
          "Study",
        );
      });
      expect(hubB.shadowRoot?.querySelector(".dc-discard-bar")).toBeNull();
      expect(viewA.settings.shadowRoot?.querySelector(".us-unit-name")?.textContent).toContain(
        "Living Room",
      );
      expect(viewA.schedule.shadowRoot?.querySelector("form.sc-form-panel")).not.toBeNull();
    } finally {
      viewA.cleanup();
    }
  });
});

// ---------------------------------------------------------------------------
// 2. All-Profile Room Detail Composition
// ---------------------------------------------------------------------------

describe("All-profile Room Detail composition (Room + Unit Settings + Schedule)", () => {
  for (const profile of ALL_PROFILES) {
    it(`mounts Room, Unit Settings, and Schedule with zero empty-state errors and profile-accurate controls for ${profile}`, async () => {
      const roomPayload = makeProfileRoomPayload(profile);
      const settingsPayload = makeProfileSettingsPayload(profile);
      const schedulePayload = makeProfileSchedulePayload(profile);

      const hass = makeBrowserHass(async (msg) => {
        if (msg.type === "meltem_ventilation/room_overview") return roomPayload;
        if (msg.type === "meltem_ventilation/unit_settings") return settingsPayload;
        if (msg.type === WS_COMMANDS.unitSchedule) return schedulePayload;
        return {};
      }, "en");

      const mountedRoom = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        config: { unit: "slave_2", layout: "full", show_header: true, language: "en" },
        hass,
        width: 960,
        height: 1600,
        waitForSelector: ".mv-room-name",
      });

      const settings = document.createElement(
        "mv-browser-unit-settings-card",
      ) as MeltemUnitSettingsCard;
      settings.setConfig({ unit: "slave_2", show_header: true, language: "en" });
      settings.hass = hass;
      mountedRoom.wrap.appendChild(settings);

      const schedule = document.createElement("mv-browser-schedule-card") as MeltemScheduleCard;
      schedule.setConfig({ unit: "slave_2", show_header: true, language: "en" });
      schedule.hass = hass;
      mountedRoom.wrap.appendChild(schedule);

      try {
        await vi.waitFor(() => {
          expect(settings.shadowRoot?.querySelector('[data-section="keypad"]')).not.toBeNull();
          expect(schedule.shadowRoot?.querySelector('[role="tablist"]')).not.toBeNull();
        });
        await Promise.all([
          mountedRoom.card.updateComplete,
          settings.updateComplete,
          schedule.updateComplete,
        ]);

        const roomRoot = mountedRoom.card.shadowRoot!;
        const settingsRoot = settings.shadowRoot!;
        const scheduleRoot = schedule.shadowRoot!;

        // Zero empty-state failures across all 3 cards (especially ii_plain & s_plain).
        expect(roomRoot.querySelector(".mv-empty-state")).toBeNull();
        expect(settingsRoot.querySelector(".mv-empty-state")).toBeNull();
        expect(scheduleRoot.querySelector(".mv-empty-state")).toBeNull();

        // Mode menu is interactive on ALL profiles (including plain units for Interval & Night).
        const modeTrigger = roomRoot.querySelector<HTMLButtonElement>(
          '.mv-mode-trigger[aria-haspopup="menu"]',
        );
        expect(modeTrigger).not.toBeNull();
        expect(modeTrigger?.disabled).toBe(false);
        modeTrigger!.click();
        await mountedRoom.card.updateComplete;
        const menuItems = Array.from(
          roomRoot.querySelectorAll<HTMLElement>('.mv-mode-menu [role="menuitemradio"]'),
        );
        expect(menuItems.length).toBe(roomPayload.operation_mode_options.length);

        // Sensor curves section only appears on climate/sensor profiles.
        const sensorsBtn = settingsRoot.querySelector<HTMLButtonElement>(
          '[data-section="sensors"]',
        );
        if (HUMIDITY_PROFILES.has(profile)) {
          expect(sensorsBtn).not.toBeNull();
          sensorsBtn!.click();
          await settings.updateComplete;
          const curves = settingsRoot.querySelectorAll(".us-curve-svg");
          expect(curves.length).toBe(CO2_PROFILES.has(profile) ? 2 : 1);
          const vocSwitch = settingsRoot.querySelector('button.us-switch-btn[role="switch"]');
          if (VOC_PROFILES.has(profile)) {
            expect(vocSwitch).not.toBeNull();
          } else {
            expect(vocSwitch).toBeNull();
          }
        } else {
          expect(sensorsBtn).toBeNull();
        }

        // Standby section title and LED steppers adapt to M-WRG-II vs M-WRG-S capability.
        const standbyBtn = settingsRoot.querySelector<HTMLButtonElement>(
          '[data-section="standby"]',
        )!;
        const standbyTitle = standbyBtn.querySelector(".us-disclosure-title")?.textContent?.trim();
        expect(standbyTitle).toBe(
          II_PROFILES.has(profile) ? "Standby, acoustics & LEDs" : "Standby & acoustics",
        );
        standbyBtn.click();
        await settings.updateComplete;
        if (II_PROFILES.has(profile)) {
          expect(settingsRoot.querySelector('[data-field-key="mode_led_on_time"]')).not.toBeNull();
          expect(
            settingsRoot.querySelector('[data-field-key="status_led_on_time"]'),
          ).not.toBeNull();
        } else {
          expect(settingsRoot.querySelector('[data-field-key="mode_led_on_time"]')).toBeNull();
          expect(settingsRoot.querySelector('[data-field-key="status_led_on_time"]')).toBeNull();
        }
        standbyBtn.click();
        await settings.updateComplete;

        // Keypad lock switch renders on all profiles.
        const keypadBtn = settingsRoot.querySelector<HTMLButtonElement>('[data-section="keypad"]')!;
        keypadBtn.click();
        await settings.updateComplete;
        expect(settingsRoot.querySelector('[data-field-key="keypad_enabled"]')).not.toBeNull();
        keypadBtn.click();
        await settings.updateComplete;

        // Temperature program window bar only appears on HUMIDITY_PROFILES.
        const programsBtn = settingsRoot.querySelector<HTMLButtonElement>(
          '[data-section="programs"]',
        )!;
        programsBtn.click();
        await settings.updateComplete;
        const tempWindow = settingsRoot.querySelector(".us-temp-window");
        if (HUMIDITY_PROFILES.has(profile)) {
          expect(tempWindow).not.toBeNull();
        } else {
          expect(tempWindow).toBeNull();
        }

        // Schedule card renders 7 weekday tabs and profile-valid mode options in Add form.
        expect(scheduleRoot.querySelectorAll('[role="tab"]')).toHaveLength(7);
        scheduleRoot.querySelector<HTMLButtonElement>(".sc-add-btn")!.click();
        await schedule.updateComplete;
        const modeSelect = scheduleRoot.querySelector<HTMLSelectElement>(".sc-mode-select")!;
        const renderedModes = Array.from(modeSelect.options).map((opt) => opt.value);
        expect(renderedModes).toEqual(schedulePayload.allowed_modes);
      } finally {
        mountedRoom.cleanup();
      }
    });
  }
});

// ---------------------------------------------------------------------------
// 3. Responsive, Theme, Keyboard, Forced Colors & RTL Matrix
// ---------------------------------------------------------------------------

describe("Responsive, Theme, Keyboard, Forced Colors & RTL Matrix", () => {
  for (const width of [320, 360, 1280] as const) {
    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";

      it(`renders stacked device-config subview with zero horizontal overflow at ${width}px (${mode})`, async () => {
        const view = await mountDeviceConfigSubview({ width, dark });
        try {
          // Expand a disclosure in Unit Settings so sliders/steppers are also checked for overflow.
          view.settings.shadowRoot
            ?.querySelector<HTMLButtonElement>('[data-section="programs"]')
            ?.click();
          await view.settings.updateComplete;

          const hubCard = view.hub.shadowRoot!.querySelector<HTMLElement>("ha-card")!;
          const settingsCard = view.settings.shadowRoot!.querySelector<HTMLElement>("ha-card")!;
          const scheduleCard = view.schedule.shadowRoot!.querySelector<HTMLElement>("ha-card")!;

          assertNoOverflow(hubCard, `hub@${width}px-${mode}`);
          assertNoOverflow(settingsCard, `unit-settings@${width}px-${mode}`);
          assertNoOverflow(scheduleCard, `schedule@${width}px-${mode}`);
          assertNoOverflow(view.wrap, `device-config-wrap@${width}px-${mode}`);
        } finally {
          view.cleanup();
        }
      });
    }
  }

  it("renders Room Detail composition with zero horizontal overflow at 320px and 360px", async () => {
    for (const width of [320, 360] as const) {
      const roomPayload = makeProfileRoomPayload("ii_fc");
      const settingsPayload = makeProfileSettingsPayload("ii_fc");
      const schedulePayload = makeProfileSchedulePayload("ii_fc");
      const hass = makeBrowserHass(async (msg) => {
        if (msg.type === "meltem_ventilation/room_overview") return roomPayload;
        if (msg.type === "meltem_ventilation/unit_settings") return settingsPayload;
        if (msg.type === WS_COMMANDS.unitSchedule) return schedulePayload;
        return {};
      }, "en");

      const mounted = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        config: { unit: "slave_2", layout: "full", show_header: true, language: "en" },
        hass,
        width,
        height: 1600,
        waitForSelector: ".mv-room-name",
      });
      const settings = document.createElement(
        "mv-browser-unit-settings-card",
      ) as MeltemUnitSettingsCard;
      settings.setConfig({ unit: "slave_2", show_header: true, language: "en" });
      settings.hass = hass;
      mounted.wrap.appendChild(settings);

      const schedule = document.createElement("mv-browser-schedule-card") as MeltemScheduleCard;
      schedule.setConfig({ unit: "slave_2", show_header: true, language: "en" });
      schedule.hass = hass;
      mounted.wrap.appendChild(schedule);

      try {
        await vi.waitFor(() => {
          expect(settings.shadowRoot?.querySelector('[data-section="keypad"]')).not.toBeNull();
          expect(schedule.shadowRoot?.querySelector('[role="tablist"]')).not.toBeNull();
        });
        assertNoOverflow(mounted.haCard, `room@${width}px`);
        assertNoOverflow(
          settings.shadowRoot!.querySelector<HTMLElement>("ha-card")!,
          `room-detail-settings@${width}px`,
        );
        assertNoOverflow(
          schedule.shadowRoot!.querySelector<HTMLElement>("ha-card")!,
          `room-detail-schedule@${width}px`,
        );
      } finally {
        mounted.cleanup();
      }
    }
  });

  it("supports keyboard navigation across Schedule roving tabs, Unit Settings disclosures, and Hub row selection + Escape discard cancel", async () => {
    const view = await mountDeviceConfigSubview({ width: 960 });
    try {
      const hubRoot = view.hub.shadowRoot!;
      const settingsRoot = view.settings.shadowRoot!;
      const scheduleRoot = view.schedule.shadowRoot!;

      // 1. Schedule 7-day roving tabindex with ArrowDown / End / Home / ArrowUp.
      const tabs = Array.from(scheduleRoot.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
      expect(tabs).toHaveLength(7);
      expect(tabs[2].getAttribute("aria-selected")).toBe("true");
      tabs[2].focus();

      await userEvent.keyboard("{ArrowDown}");
      await view.schedule.updateComplete;
      expect(tabs[3].getAttribute("aria-selected")).toBe("true");
      expect(scheduleRoot.activeElement).toBe(tabs[3]);

      await userEvent.keyboard("{End}");
      await view.schedule.updateComplete;
      expect(tabs[6].getAttribute("aria-selected")).toBe("true");
      expect(scheduleRoot.activeElement).toBe(tabs[6]);

      await userEvent.keyboard("{Home}");
      await view.schedule.updateComplete;
      expect(tabs[0].getAttribute("aria-selected")).toBe("true");
      expect(scheduleRoot.activeElement).toBe(tabs[0]);

      // 2. Unit Settings disclosure toggle via keyboard Enter and Space.
      const keypadBtn = settingsRoot.querySelector<HTMLButtonElement>('[data-section="keypad"]')!;
      expect(keypadBtn.getAttribute("aria-expanded")).toBe("false");
      keypadBtn.focus();
      await userEvent.keyboard("{Enter}");
      await view.settings.updateComplete;
      expect(keypadBtn.getAttribute("aria-expanded")).toBe("true");

      await userEvent.keyboard(" ");
      await view.settings.updateComplete;
      expect(keypadBtn.getAttribute("aria-expanded")).toBe("false");

      // 3. Hub keyboard row selection + Escape cancel of discard confirmation bar.
      scheduleRoot.querySelector<HTMLButtonElement>(".sc-add-btn")!.click();
      await view.schedule.updateComplete;

      const rowBtns = hubRoot.querySelectorAll<HTMLButtonElement>("button.dc-row-btn");
      rowBtns[1].focus();
      await userEvent.keyboard("{Enter}");
      await view.hub.updateComplete;
      expect(hubRoot.querySelector(".dc-discard-bar")).not.toBeNull();

      await userEvent.keyboard("{Escape}");
      await view.hub.updateComplete;
      expect(hubRoot.querySelector(".dc-discard-bar")).toBeNull();
      // Siblings stayed on Living Room with Schedule draft intact.
      expect(scheduleRoot.querySelector("form.sc-form-panel")).not.toBeNull();
      expect(settingsRoot.querySelector(".us-unit-name")?.textContent).toContain("Living Room");
    } finally {
      view.cleanup();
    }
  });

  it("emulates Forced Colors and prefers-reduced-motion: reduce across all 3 device-config cards", async () => {
    await commands.setForcedColors("active");
    await commands.setReducedMotion("reduce");
    try {
      expect(window.matchMedia("(forced-colors: active)").matches).toBe(true);
      expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(true);

      const view = await mountDeviceConfigSubview({ width: 960 });
      try {
        const hubRoot = view.hub.shadowRoot!;
        const settingsRoot = view.settings.shadowRoot!;
        const scheduleRoot = view.schedule.shadowRoot!;

        // Open Standby section to inspect native switch in Forced Colors.
        settingsRoot.querySelector<HTMLButtonElement>('[data-section="standby"]')!.click();
        await view.settings.updateComplete;

        // Forced Colors: selected Hub row cell, active Schedule day row, and Unit Settings switch keep visible borders.
        const selectedHubRow = hubRoot.querySelector<HTMLElement>("tr.dc-row.is-selected")!;
        const selectedHubCell = selectedHubRow.querySelector<HTMLElement>("th.dc-room-cell")!;
        expect(getComputedStyle(selectedHubCell).borderInlineStartStyle).toBe("solid");
        expect(
          Number.parseFloat(getComputedStyle(selectedHubCell).borderInlineStartWidth),
        ).toBeGreaterThanOrEqual(3);

        const activeDayRow = scheduleRoot.querySelector<HTMLElement>(
          '.sc-day-row[aria-selected="true"]',
        )!;
        expect(getComputedStyle(activeDayRow).borderTopStyle).toBe("solid");
        expect(Number.parseFloat(getComputedStyle(activeDayRow).borderTopWidth)).toBeGreaterThan(0);

        const carrySeg = scheduleRoot.querySelector<HTMLElement>(".sc-seg.is-carryover")!;
        expect(getComputedStyle(carrySeg).borderTopStyle).toBe("dashed");

        const switchBtn = settingsRoot.querySelector<HTMLElement>('[role="switch"]')!;
        expect(getComputedStyle(switchBtn).borderTopStyle).toBe("solid");

        // Reduced Motion: CSS transitions and animations are suppressed.
        expect(getComputedStyle(selectedHubRow).transitionDuration).toBe("0s");
        expect(getComputedStyle(activeDayRow).transitionDuration).toBe("0s");
        const disclosureBody = settingsRoot.querySelector<HTMLElement>(".us-disclosure-body")!;
        expect(getComputedStyle(disclosureBody).animationName).toBe("none");
      } finally {
        view.cleanup();
      }
    } finally {
      await commands.setForcedColors("none");
      await commands.setReducedMotion("no-preference");
    }
  });

  it("maintains zero overflow under dir='rtl' and pins dir='ltr' on 24 h schedule tracks and temperature-window bars", async () => {
    document.documentElement.dir = "rtl";
    await page.viewport(360, 1600);
    applyHaTheme(false);

    const view = await mountDeviceConfigSubview({ width: 360, rtl: true });
    try {
      const hubCard = view.hub.shadowRoot!.querySelector<HTMLElement>("ha-card")!;
      const settingsRoot = view.settings.shadowRoot!;
      const settingsCard = settingsRoot.querySelector<HTMLElement>("ha-card")!;
      const scheduleRoot = view.schedule.shadowRoot!;
      const scheduleCard = scheduleRoot.querySelector<HTMLElement>("ha-card")!;

      // Expand App Programs so the temperature-window bar mounts.
      settingsRoot.querySelector<HTMLButtonElement>('[data-section="programs"]')!.click();
      await view.settings.updateComplete;

      expect(getComputedStyle(hubCard).direction).toBe("rtl");
      expect(getComputedStyle(settingsCard).direction).toBe("rtl");
      expect(getComputedStyle(scheduleCard).direction).toBe("rtl");

      assertNoOverflow(hubCard, "hub@360px-rtl");
      assertNoOverflow(settingsCard, "unit-settings@360px-rtl");
      assertNoOverflow(scheduleCard, "schedule@360px-rtl");

      // All 7 24 h schedule tracks + axis ticks remain pinned to dir="ltr".
      const axisTicks = scheduleRoot.querySelector<HTMLElement>(".sc-axis-ticks")!;
      expect(axisTicks.getAttribute("dir")).toBe("ltr");
      expect(getComputedStyle(axisTicks).direction).toBe("ltr");

      const tracks = Array.from(scheduleRoot.querySelectorAll<HTMLElement>(".sc-track"));
      expect(tracks).toHaveLength(7);
      for (const track of tracks) {
        expect(track.getAttribute("dir")).toBe("ltr");
        expect(getComputedStyle(track).direction).toBe("ltr");
      }

      // Temperature-window bar remains pinned to dir="ltr" inside RTL Unit Settings card.
      const tempWindow = settingsRoot.querySelector<HTMLElement>(".us-temp-window")!;
      expect(tempWindow.getAttribute("dir")).toBe("ltr");
      expect(getComputedStyle(tempWindow).direction).toBe("ltr");
      const tempBar = tempWindow.querySelector<HTMLElement>(".us-temp-bar")!;
      expect(getComputedStyle(tempBar).direction).toBe("ltr");
    } finally {
      view.cleanup();
      document.documentElement.removeAttribute("dir");
    }
  });
});
