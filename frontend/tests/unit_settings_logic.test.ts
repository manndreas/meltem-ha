import { describe, expect, it } from "vitest";

import { isTerminalWriteIssue } from "../src/cards/shared.ts";
import {
  allDeviceNumericFields,
  allSwitchFields,
  availableCopyGroupOptions,
  buildControlCurveGeometry,
  buildOrderedSettingWrites,
  buildSettingsBatchPayload,
  computeDirtyKeys,
  effectiveSettingValue,
  effectiveSwitchValue,
  findField,
  findSwitchField,
  hasLedSettings,
  hasVocSettings,
  isCurveModeActive,
  isDecimalSettingField,
  isSettingFieldWritable,
  isSwitchFieldWritable,
  KEYPAD_SWITCH_KEYS,
  normalizeSettingInput,
  parseLocalizedNumber,
  percentToApproxAirflow,
  STANDBY_LED_KEYS,
  sectionSettingKeys,
  stepSettingValue,
  TEMPERATURE_MAX_KEY,
  TEMPERATURE_MIN_KEY,
  validateSettingDrafts,
  visibleSectionIds,
} from "../src/cards/unit_settings/unit-settings-logic.ts";
import {
  makeSettingField,
  makeSwitchSettingField,
  makeUnitSettingsPayload as sampleSettings,
} from "./helpers/fixtures.ts";

function makeFullVocPayload() {
  return sampleSettings({
    profile: "ii_fc_voc",
    profile_label: "M-WRG-II (-FC VOC)",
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
        entity_id: "number.living_interval_op_airflow",
        value: 30,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      temperature_program_airflow: makeSettingField({
        key: "temperature_program_airflow",
        entity_id: "number.living_temp_airflow",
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
        min_value: 0.0,
        max_value: 50.0,
        step: 0.5,
        unit: "°C",
      }),
      [TEMPERATURE_MAX_KEY]: makeSettingField({
        key: TEMPERATURE_MAX_KEY,
        entity_id: "number.living_temp_max",
        value: 30.0,
        min_value: 0.0,
        max_value: 50.0,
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
      cross_air_supply_mode_supply_airflow: makeSettingField({
        key: "cross_air_supply_mode_supply_airflow",
        entity_id: "number.living_ca_sup_sup",
        value: 50,
        min_value: 0,
        max_value: 100,
        step: 1,
        unit: "m³/h",
      }),
      standby_pause_time: makeSettingField({
        key: "standby_pause_time",
        entity_id: "number.living_standby_pause",
        value: 60,
        min_value: 1,
        max_value: 255,
        step: 1,
        unit: "min",
      }),
      standby_sample_time: makeSettingField({
        key: "standby_sample_time",
        entity_id: "number.living_standby_sample",
        value: 2, // legacy value below interactive write_min=5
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
      standby_close_flaps: makeSwitchSettingField({
        key: "standby_close_flaps",
        entity_id: "switch.living_standby_close_flaps",
        value: true,
      }),
      filter_buzzer_enabled: makeSwitchSettingField({
        key: "filter_buzzer_enabled",
        entity_id: "switch.living_filter_buzzer_enabled",
        value: true,
      }),
      two_sensor_voc_enabled: makeSwitchSettingField({
        key: "two_sensor_voc_enabled",
        entity_id: "switch.living_two_sensor_voc_enabled",
        value: false,
      }),
    },
  });
}

describe("unit settings pure logic", () => {
  it("computes effective values, fractional/integer stepping, localized decimal parsing, normalization, and airflow conversions", () => {
    const payload = makeFullVocPayload();
    const startField = payload.humidity_settings[0];
    const minField = payload.humidity_settings[1];
    const maxField = payload.humidity_settings[2];
    const tempMin = findField(payload, TEMPERATURE_MIN_KEY)!;

    expect(effectiveSettingValue(minField, {})).toBe(20);
    expect(effectiveSettingValue(minField, { humidity_min_level: 30 })).toBe(30);
    expect(effectiveSettingValue(minField, {}, { humidity_min_level: 40 })).toBe(40);
    expect(effectiveSettingValue(minField, {}, { humidity_min_level: Number.NaN })).toBe(20);
    expect(effectiveSettingValue(minField, { humidity_min_level: Number.NaN })).toBeNull();
    expect(effectiveSettingValue({ ...maxField, enabled: false }, { humidity_max_level: 80 })).toBe(
      50,
    );
    expect(
      effectiveSettingValue({ ...maxField, entity_id: null }, { humidity_max_level: 80 }),
    ).toBe(80);
    expect(
      effectiveSettingValue({ ...maxField, entity_id: "   " }, { humidity_max_level: 80 }),
    ).toBe(80);

    // Boolean switch effective values & writability.
    const flapSwitch = findSwitchField(payload, "standby_close_flaps")!;
    expect(effectiveSwitchValue(flapSwitch, {})).toBe(true);
    expect(effectiveSwitchValue(flapSwitch, { standby_close_flaps: false })).toBe(false);
    expect(effectiveSwitchValue(flapSwitch, {}, { standby_close_flaps: false })).toBe(false);
    expect(
      effectiveSwitchValue({ ...flapSwitch, enabled: false }, { standby_close_flaps: false }),
    ).toBe(true);
    expect(isSwitchFieldWritable(payload, flapSwitch)).toBe(true);
    expect(isSwitchFieldWritable(sampleSettings({ can_manage: false }), flapSwitch)).toBe(false);
    expect(isSwitchFieldWritable(payload, { ...flapSwitch, synced: false, value: null })).toBe(
      false,
    );
    expect(
      isSwitchFieldWritable(
        payload,
        { ...flapSwitch, synced: false, value: null },
        { standby_close_flaps: true },
      ),
    ).toBe(true);

    // Fractional 0.5 °C stepping, normalization, and localized decimal parsing.
    expect(isDecimalSettingField(tempMin)).toBe(true);
    expect(isDecimalSettingField(minField)).toBe(false);
    expect(stepSettingValue(tempMin, 3.0, 1)).toBe(3.5);
    expect(stepSettingValue(tempMin, 3.0, -1)).toBe(2.5);
    expect(stepSettingValue(tempMin, 0.0, -1)).toBe(0);
    expect(stepSettingValue(tempMin, 50.0, 1)).toBe(50);
    expect(stepSettingValue(tempMin, 3.2, 1)).toBe(3.5);
    expect(stepSettingValue(tempMin, 3.2, -1)).toBe(3.0);
    expect(normalizeSettingInput(tempMin, 3.3)).toBe(3.5);
    expect(normalizeSettingInput(tempMin, 3.2)).toBe(3.0);
    expect(Object.is(normalizeSettingInput(tempMin, -0.1), 0)).toBe(true);

    expect(parseLocalizedNumber("3.5")).toBe(3.5);
    expect(parseLocalizedNumber("3,5")).toBe(3.5);
    expect(parseLocalizedNumber(" 40 ")).toBe(40);
    expect(Object.is(parseLocalizedNumber("-0"), 0)).toBe(true);
    expect(parseLocalizedNumber("")).toBeNull();
    expect(parseLocalizedNumber("abc")).toBeNull();
    expect(parseLocalizedNumber("3.5.1")).toBeNull();
    expect(parseLocalizedNumber("1e999")).toBeNull();

    // Prototype keys must not collide with Object.prototype methods.
    const protoField = makeSettingField({
      key: "toString",
      entity_id: "number.proto",
      enabled: true,
      value: 15,
    });
    expect(effectiveSettingValue(protoField, {})).toBe(15);

    // Integer stepping clamps cleanly, aligns off-step values, and guards invalid step metadata.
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

  it("computes profile-aware visible sections, section keys, and copy-group options", () => {
    const vocPayload = makeFullVocPayload();
    expect(hasVocSettings(vocPayload)).toBe(true);
    expect(allDeviceNumericFields(vocPayload).length).toBeGreaterThan(10);
    expect(allSwitchFields(vocPayload)).toHaveLength(3);
    expect(visibleSectionIds(vocPayload)).toEqual([
      "keypad",
      "programs",
      "cross_air",
      "standby",
      "sensors",
    ]);
    expect(sectionSettingKeys(vocPayload, "keypad")).toContain("keypad_low_airflow");
    expect(sectionSettingKeys(vocPayload, "programs")).toContain(TEMPERATURE_MIN_KEY);
    expect(sectionSettingKeys(vocPayload, "cross_air")).toContain(
      "cross_air_supply_mode_supply_airflow",
    );
    expect(sectionSettingKeys(vocPayload, "standby")).toEqual(
      expect.arrayContaining([
        "standby_pause_time",
        "standby_close_flaps",
        "filter_buzzer_enabled",
      ]),
    );
    expect(sectionSettingKeys(vocPayload, "sensors")).toEqual(
      expect.arrayContaining([
        "humidity_starting_point",
        "co2_starting_point",
        "two_sensor_voc_enabled",
        "two_sensor_voc_threshold",
      ]),
    );
    expect(sectionSettingKeys(vocPayload, "external_input")).toEqual([]);
    expect(availableCopyGroupOptions(vocPayload).map((o) => o.id)).toEqual([
      "keypad",
      "programs",
      "cross_air",
      "standby",
      "two_sensor",
    ]);

    // Plain unit (no curves, no VOC) still exposes device settings sections and never returns empty.
    const plainPayload = sampleSettings({
      profile: "ii_plain",
      supports_humidity_control: false,
      supports_co2_control: false,
      humidity_settings: [],
      co2_settings: [],
      external_input_enabled: true,
      external_input_settings: [
        makeSettingField({
          key: "external_input_level",
          entity_id: "number.plain_ext_level",
          enabled: true,
          value: 60,
          min_value: 10,
        }),
      ],
    });
    expect(hasVocSettings(plainPayload)).toBe(false);
    expect(visibleSectionIds(plainPayload)).toEqual(["keypad", "standby", "external_input"]);
    expect(sectionSettingKeys(plainPayload, "external_input")).toEqual(["external_input_level"]);

    // Minimal empty payload exercises false branches of visibleSectionIds & availableCopyGroupOptions.
    const emptyPayload = sampleSettings({
      supports_humidity_control: false,
      supports_co2_control: false,
      humidity_settings: [],
      co2_settings: [],
      device_settings: {},
      device_switches: {},
    });
    expect(visibleSectionIds(emptyPayload)).toEqual([]);
    expect(availableCopyGroupOptions(emptyPayload)).toEqual([]);

    // Unsynced switch in buildOrderedSettingWrites & missing partner in validateSettingDrafts.
    const unsyncedSwitchPayload = makeFullVocPayload();
    unsyncedSwitchPayload.device_switches.standby_close_flaps = makeSwitchSettingField({
      key: "standby_close_flaps",
      entity_id: "switch.living_flaps",
      synced: false,
      value: null,
    });
    expect(
      buildOrderedSettingWrites(unsyncedSwitchPayload, { standby_close_flaps: false }),
    ).toEqual([]);
    const missingPartner = sampleSettings({
      humidity_settings: [sampleSettings().humidity_settings[1]],
    });
    expect(validateSettingDrafts(missingPartner, { humidity_min_level: 30 })).toEqual([]);
  });

  it("validates ONLY dirty fields, enforces min <= max on humidity/CO2/temperature, and guards writability", () => {
    const payload = makeFullVocPayload();
    const startField = payload.humidity_settings[0];
    const maxField = payload.humidity_settings[2];

    // Untouched legacy standby_sample_time=2 (< write_min 5) must NOT block editing keypad_low_airflow.
    expect(validateSettingDrafts(payload, { keypad_low_airflow: 15 })).toEqual([]);

    // Editing standby_sample_time to 2 (out of range) DOES trigger validation once dirty.
    expect(validateSettingDrafts(payload, { standby_sample_time: 3 })).toEqual([
      { kind: "out_of_range", fieldKey: "standby_sample_time", min: 5, max: 255, unit: "min" },
    ]);

    // Temperature min > max triggers { curve: "temperature", unit: "°C" }.
    expect(validateSettingDrafts(payload, { [TEMPERATURE_MIN_KEY]: 35.0 })).toEqual([
      { kind: "min_exceeds_max", curve: "temperature", min: 35.0, max: 30.0, unit: "°C" },
    ]);

    // Dirty key detection includes both numeric fields and boolean switches, ignoring unchanged/disabled fields.
    expect(
      computeDirtyKeys(payload, {
        humidity_min_level: 20,
        humidity_max_level: 80,
        standby_close_flaps: false,
        filter_buzzer_enabled: true,
        external_input_level: 40,
      }),
    ).toEqual(["humidity_max_level", "standby_close_flaps"]);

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

    // Unsynced device setting with null value is not writable until synced.
    const unsyncedPayload = sampleSettings();
    unsyncedPayload.device_settings.keypad_low_airflow = {
      ...unsyncedPayload.device_settings.keypad_low_airflow,
      synced: false,
      value: null,
    };
    expect(
      isSettingFieldWritable(unsyncedPayload, unsyncedPayload.device_settings.keypad_low_airflow),
    ).toBe(false);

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
    expect(isSettingFieldWritable(staleCtrl, staleCtrl.device_settings.keypad_low_airflow)).toBe(
      true,
    );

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

    // Non-admin redacted payload stays read-only and non-writable even when fields are enabled.
    const nonAdminBase = sampleSettings({
      can_manage: false,
      device_url: null,
      external_input_enabled: true,
    });
    const nonAdminPayload = {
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
      external_input_settings: [
        makeSettingField({
          key: "external_input_level",
          entity_id: null,
          enabled: true,
          value: 40,
          min_value: 10,
        }),
      ],
    };
    const nonAdminDrafts = {
      humidity_starting_point: 65,
      co2_min_level: 40,
      external_input_level: 50,
      keypad_low_airflow: 15,
      standby_close_flaps: false,
    };
    for (const field of [
      ...nonAdminPayload.humidity_settings,
      ...nonAdminPayload.co2_settings,
      ...nonAdminPayload.external_input_settings,
      ...Object.values(nonAdminPayload.device_settings),
    ]) {
      expect(isSettingFieldWritable(nonAdminPayload, field, nonAdminDrafts)).toBe(false);
    }
    for (const sw of Object.values(nonAdminPayload.device_switches)) {
      expect(isSwitchFieldWritable(nonAdminPayload, sw)).toBe(false);
    }
    expect(computeDirtyKeys(nonAdminPayload, nonAdminDrafts)).toEqual([]);
    expect(validateSettingDrafts(nonAdminPayload, nonAdminDrafts)).toEqual([]);
    expect(buildOrderedSettingWrites(nonAdminPayload, nonAdminDrafts)).toEqual([]);

    // Admin with disabled HA entities (entity_id: null, enabled: true) remains fully editable & savable.
    const adminNoEntityBase = makeFullVocPayload();
    const adminNoEntityPayload = {
      ...adminNoEntityBase,
      humidity_settings: adminNoEntityBase.humidity_settings.map((f) => ({
        ...f,
        enabled: true,
        entity_id: null,
      })),
      co2_settings: adminNoEntityBase.co2_settings.map((f) => ({
        ...f,
        enabled: true,
        entity_id: null,
      })),
      device_settings: Object.fromEntries(
        Object.entries(adminNoEntityBase.device_settings).map(([k, f]) => [
          k,
          { ...f, enabled: k !== "intensive_airflow", entity_id: null },
        ]),
      ),
      device_switches: Object.fromEntries(
        Object.entries(adminNoEntityBase.device_switches).map(([k, f]) => [
          k,
          { ...f, enabled: true, entity_id: null },
        ]),
      ),
    };
    expect(
      isSettingFieldWritable(adminNoEntityPayload, adminNoEntityPayload.humidity_settings[0]),
    ).toBe(true);
    expect(
      isSettingFieldWritable(
        adminNoEntityPayload,
        adminNoEntityPayload.device_settings.keypad_low_airflow,
      ),
    ).toBe(true);
    expect(
      isSettingFieldWritable(
        adminNoEntityPayload,
        adminNoEntityPayload.device_settings.intensive_airflow,
      ),
    ).toBe(false);
    expect(
      isSwitchFieldWritable(
        adminNoEntityPayload,
        adminNoEntityPayload.device_switches.standby_close_flaps,
      ),
    ).toBe(true);
    const adminNoEntityDrafts = {
      humidity_starting_point: 66,
      keypad_low_airflow: 15,
      intensive_airflow: 90,
      standby_close_flaps: false,
    };
    expect(computeDirtyKeys(adminNoEntityPayload, adminNoEntityDrafts)).toEqual([
      "humidity_starting_point",
      "keypad_low_airflow",
      "standby_close_flaps",
    ]);
    const adminNoEntityWrites = buildOrderedSettingWrites(
      adminNoEntityPayload,
      adminNoEntityDrafts,
    );
    expect(adminNoEntityWrites).toEqual([
      { key: "humidity_starting_point", entity_id: null, value: 66 },
      { key: "keypad_low_airflow", entity_id: null, value: 15 },
      { key: "standby_close_flaps", entity_id: null, value: false },
    ]);
    expect(buildSettingsBatchPayload(adminNoEntityWrites)).toEqual({
      humidity_starting_point: 66,
      keypad_low_airflow: 15,
      standby_close_flaps: false,
    });
  });

  it("orders VOC enable, temperature/humidity/CO2 pairs, and remaining writes safely into a WS batch payload", () => {
    const payload = makeFullVocPayload();

    // Enabling 2-sensor VOC writes two_sensor_voc_enabled = true BEFORE VOC sub-parameters.
    // Raising both humidity min/max and temperature min/max writes max BEFORE min.
    const vocAndPairs = buildOrderedSettingWrites(payload, {
      two_sensor_voc_threshold: 1200,
      two_sensor_voc_min_supply_airflow: 15,
      two_sensor_voc_enabled: true,
      humidity_min_level: 60,
      humidity_max_level: 80,
      [TEMPERATURE_MIN_KEY]: 32.0,
      [TEMPERATURE_MAX_KEY]: 40.0,
      standby_close_flaps: false,
      keypad_low_airflow: 15,
    });
    const keys = vocAndPairs.map((w) => w.key);
    expect(keys.indexOf("two_sensor_voc_enabled")).toBeLessThan(
      keys.indexOf("two_sensor_voc_threshold"),
    );
    expect(keys.indexOf("two_sensor_voc_enabled")).toBeLessThan(
      keys.indexOf("two_sensor_voc_min_supply_airflow"),
    );
    expect(keys.indexOf("humidity_max_level")).toBeLessThan(keys.indexOf("humidity_min_level"));
    expect(keys.indexOf(TEMPERATURE_MAX_KEY)).toBeLessThan(keys.indexOf(TEMPERATURE_MIN_KEY));
    expect(keys).toContain("standby_close_flaps");
    expect(keys).toContain("keypad_low_airflow");

    const batch = buildSettingsBatchPayload(vocAndPairs);
    expect(Object.keys(batch)).toEqual(keys);
    expect(batch.two_sensor_voc_enabled).toBe(true);
    expect(batch[TEMPERATURE_MIN_KEY]).toBe(32);
    expect(batch.standby_close_flaps).toBe(false);

    // Lowering both CO2 min/max writes min BEFORE max.
    const lowerWrites = buildOrderedSettingWrites(payload, {
      co2_min_level: 10,
      co2_max_level: 20,
    });
    expect(lowerWrites.map((w) => w.key)).toEqual(["co2_min_level", "co2_max_level"]);
    expect(buildOrderedSettingWrites(payload, {})).toEqual([]);

    // Offline, non-admin, null partner, or invalid drafts refuse writes cleanly.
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

    // Unknown live max with both drafted writes min BEFORE max; unknown live min writes max BEFORE min.
    const unknownMax = sampleSettings();
    unknownMax.humidity_settings[1] = { ...unknownMax.humidity_settings[1], value: 50 };
    unknownMax.humidity_settings[2] = { ...unknownMax.humidity_settings[2], value: null };
    expect(
      buildOrderedSettingWrites(unknownMax, {
        humidity_min_level: 20,
        humidity_max_level: 30,
      }).map((w) => w.key),
    ).toEqual(["humidity_min_level", "humidity_max_level"]);

    const unknownMin = sampleSettings();
    unknownMin.humidity_settings[1] = { ...unknownMin.humidity_settings[1], value: null };
    unknownMin.humidity_settings[2] = { ...unknownMin.humidity_settings[2], value: 50 };
    expect(
      buildOrderedSettingWrites(unknownMin, {
        humidity_min_level: 40,
        humidity_max_level: 80,
      }).map((w) => w.key),
    ).toEqual(["humidity_max_level", "humidity_min_level"]);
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

    const clampedGeom = buildControlCurveGeometry("humidity", 100, 20, 80, 95);
    expect(clampedGeom.xRampEnd).toBeLessThanOrEqual(clampedGeom.width - clampedGeom.padRight);
    expect(clampedGeom.rampEndVal).toBeGreaterThanOrEqual(100);
    expect(clampedGeom.liveActive).toBe(false);
    expect(clampedGeom.liveY).toBe(clampedGeom.yMin);

    const aboveDomainActive = buildControlCurveGeometry("humidity", 100, 20, 80, 105);
    expect(aboveDomainActive.liveActive).toBe(true);
    expect(aboveDomainActive.liveY).toBe(aboveDomainActive.yMax);

    const narrowRamp = buildControlCurveGeometry("humidity", 90, 20, 80, 92);
    expect(narrowRamp.rampEndVal).toBeGreaterThan(90);
    expect(narrowRamp.liveActive).toBe(true);
    const expectedT =
      ((narrowRamp.liveX ?? 0) - narrowRamp.xStart) / (narrowRamp.xRampEnd - narrowRamp.xStart);
    const expectedY = narrowRamp.yMin + expectedT * (narrowRamp.yMax - narrowRamp.yMin);
    expect(narrowRamp.liveY).toBeCloseTo(expectedY, 6);

    const belowDomainLeft = buildControlCurveGeometry("humidity", 10, 20, 80, 25);
    expect(belowDomainLeft.liveActive).toBe(true);
    expect(belowDomainLeft.liveX).toBe(belowDomainLeft.padLeft);
    expect(belowDomainLeft.liveY).toBe(belowDomainLeft.yMin);

    const belowDomainMid = buildControlCurveGeometry("humidity", 10, 20, 80, 36);
    expect(belowDomainMid.liveActive).toBe(true);
    expect(belowDomainMid.liveY).toBeLessThan(belowDomainMid.yMin);
    expect(belowDomainMid.liveY).toBeGreaterThan(belowDomainMid.yMax);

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

  it("wires keypad lock and M-WRG-II LED on-time tags into visibility, section keys, copy groups, validation, and writes", () => {
    expect(KEYPAD_SWITCH_KEYS).toEqual(["keypad_enabled"]);
    expect(STANDBY_LED_KEYS).toEqual(["mode_led_on_time", "status_led_on_time"]);

    const iiPayload = sampleSettings({
      profile: "ii_plain",
      supports_humidity_control: false,
      supports_co2_control: false,
      humidity_settings: [],
      co2_settings: [],
      device_settings: {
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
        keypad_enabled: makeSwitchSettingField({
          key: "keypad_enabled",
          entity_id: "switch.living_keypad_enabled",
          value: true,
        }),
      },
    });

    expect(hasLedSettings(iiPayload)).toBe(true);
    expect(visibleSectionIds(iiPayload)).toEqual(["keypad", "standby"]);
    expect(sectionSettingKeys(iiPayload, "keypad")).toEqual(["keypad_enabled"]);
    expect(sectionSettingKeys(iiPayload, "standby")).toEqual([
      "mode_led_on_time",
      "status_led_on_time",
    ]);
    expect(availableCopyGroupOptions(iiPayload)).toEqual([
      { id: "keypad", backendGroups: ["keypad"] },
      { id: "standby", backendGroups: ["standby"] },
    ]);

    // Validation enforces 0..180 s bounds on dirty LED fields.
    expect(validateSettingDrafts(iiPayload, { mode_led_on_time: 181 })).toEqual([
      { kind: "out_of_range", fieldKey: "mode_led_on_time", min: 0, max: 180, unit: "s" },
    ]);
    expect(
      validateSettingDrafts(iiPayload, {
        keypad_enabled: false,
        mode_led_on_time: 30,
        status_led_on_time: 0,
      }),
    ).toEqual([]);

    const writes = buildOrderedSettingWrites(iiPayload, {
      keypad_enabled: false,
      mode_led_on_time: 30,
      status_led_on_time: 180,
    });
    expect(buildSettingsBatchPayload(writes)).toEqual({
      mode_led_on_time: 30,
      status_led_on_time: 180,
      keypad_enabled: false,
    });

    // M-WRG-S payload omits LED keys (hasLedSettings === false) while keeping keypad_enabled.
    const sPayload = sampleSettings({
      profile: "s_plain",
      supports_humidity_control: false,
      supports_co2_control: false,
      humidity_settings: [],
      co2_settings: [],
      device_settings: {},
      device_switches: {
        keypad_enabled: makeSwitchSettingField({
          key: "keypad_enabled",
          entity_id: "switch.bath_keypad_enabled",
          value: true,
        }),
      },
    });
    expect(hasLedSettings(sPayload)).toBe(false);
    expect(visibleSectionIds(sPayload)).toEqual(["keypad"]);
    expect(sectionSettingKeys(sPayload, "standby")).toEqual([]);
  });
});
