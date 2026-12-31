/**
 * Typed WebSocket payload fixture builders shared across unit and browser tests.
 *
 * Every builder produces a fresh, schema-valid object matching
 * `frontend/src/generated/ws_types.ts` so WS schema drift is caught at
 * `tsc --noEmit` time rather than silently masked by untyped literals.
 */

import type {
  ActiveCrossVentilationPayload,
  AlertItemPayload,
  ClimateCompareUnitPayload,
  ClimateHistoryMetaPayload,
  ClimateMatrixPayload,
  ClimateMatrixUnitPayload,
  CrossVentilationPayload,
  CrossVentilationUnitPayload,
  DeviceConfigHubPayload,
  DeviceConfigHubUnitPayload,
  FilterHistoryEntryPayload,
  FilterMaintenanceItemPayload,
  FilterMaintenancePayload,
  FilterReferenceGuidePayload,
  FilterReferenceItemPayload,
  GatewayPairingPayload,
  HouseOverviewPayload,
  HouseUnitSummaryPayload,
  RoomOverviewPayload,
  ScheduleCopyTargetPayload,
  ScheduleSwitchPointPayload,
  SettingFieldPayload,
  SwitchSettingFieldPayload,
  SystemHealthCumulativeCountersPayload,
  SystemHealthGatewayPayload,
  SystemHealthPayload,
  SystemHealthReadGroupPayload,
  SystemHealthSelfTestPayload,
  SystemHealthSelfTestStepPayload,
  SystemHealthSelfTestUnitPayload,
  SystemHealthUnitPayload,
  SystemHealthWriteItemPayload,
  UnitSchedulePayload,
  UnitSettingsPayload,
  UnitTargetPayload,
  VentilationConceptPayload,
} from "../../src/generated/ws_types.ts";

export const TEST_NOW_ISO = "2026-12-22T20:00:00Z";
export const TEST_NOW_MS = Date.parse(TEST_NOW_ISO);

/** Ten seconds before `TEST_NOW_ISO`, used for fresh read/update timestamps. */
const TEST_RECENT_ISO = "2026-12-22T19:59:50Z";

/** Supported Meltem unit profile keys matching `const.PROFILE_METADATA`. */
export type UnitProfileKind =
  "s_plain" | "s_f" | "s_fc" | "ii_plain" | "ii_f" | "ii_fc" | "ii_fc_voc";

function roomNavPath(unitKey: string): string {
  return `room-${unitKey.replaceAll("_", "-")}`;
}

function parseSlaveFromKey(unitKey: string): number | null {
  const match = /^slave_(\d+)$/.exec(unitKey);
  return match ? Number.parseInt(match[1], 10) : null;
}

// ---------------------------------------------------------------------------
// Shared nested sub-payloads
// ---------------------------------------------------------------------------

/** Build a schema-valid alert item for room and house overview payloads. */
export function makeAlertItem(overrides: Partial<AlertItemPayload> = {}): AlertItemPayload {
  return {
    code: "unit_warning",
    severity: "warning",
    title: "Alert",
    detail: "",
    unit_key: null,
    entity_id: null,
    navigation_path: null,
    ...overrides,
  };
}

/** Build a fresh cross-ventilation status block (inactive by default). */
export function makeActiveCrossVentilation(
  overrides: Partial<ActiveCrossVentilationPayload> = {},
): ActiveCrossVentilationPayload {
  return {
    active: false,
    supply_units: [],
    extract_units: [],
    supply_flow: 0,
    extract_flow: 0,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Room & heat recovery overview
// ---------------------------------------------------------------------------

export function makeRoomPayload(overrides: Partial<RoomOverviewPayload> = {}): RoomOverviewPayload {
  const navKey = overrides.unit_key === undefined ? "slave_2" : overrides.unit_key;
  return {
    found: true,
    language: "en",
    server_now_utc: TEST_NOW_ISO,
    entry_id: "entry_1",
    unit_key: "slave_2",
    device_id: "dev_living",
    name: "Living Room",
    profile_label: "M-WRG-II (-FC)",
    max_airflow: 100,
    navigation_path: navKey ? roomNavPath(navKey) : "",
    available: true,
    initializing: false,
    gateway_connected: true,
    supply_level: 40,
    extract_level: 40,
    supply_measured: 40,
    extract_measured: 40,
    level_source: "target",
    airflow_linked: true,
    operation_mode: "manual",
    preset_mode: "medium",
    intensive_active: false,
    external_override_active: false,
    time_program_active: false,
    time_program_entity_id: "switch.living_time_program",
    time_program_write_status: null,
    frost_protection_active: false,
    write_status: null,
    write_status_detail: null,
    write_status_at: null,
    operation_mode_options: [
      "inactive",
      "humidity_control",
      "co2_control",
      "automatic",
      "interval",
      "temperature_program",
      "night_ventilation",
    ],
    sensor_control_options: ["humidity_control", "co2_control", "automatic"],
    preset_options: ["low", "medium", "high"],
    preset_low_airflow: 10,
    preset_medium_airflow: 30,
    preset_high_airflow: 60,
    preset_intensive_airflow: 100,
    preset_intensive_duration: 15,
    supports_intensive: true,
    supports_humidity: true,
    supports_co2: true,
    supports_voc: false,
    supports_hrv: true,
    extract_air_temperature: 21.5,
    supply_air_temperature: 19.8,
    outdoor_air_temperature: 6.2,
    exhaust_temperature: 8.4,
    humidity_extract_air: 52,
    humidity_supply_air: 38,
    absolute_humidity_extract_air: 9.8,
    absolute_humidity_supply_air: 6.4,
    dehumidification_possible: true,
    dew_point_extract_air: null,
    mold_risk: null,
    mold_risk_basis: null,
    mold_risk_surface_rh: null,
    mold_risk_dew_point_margin_k: null,
    mold_risk_extract_air_moving: null,
    room_volume_m3: null,
    air_change_rate: null,
    co2_extract_air: 720,
    voc_supply_air: null,
    voc_extract_air: null,
    heat_recovery_efficiency: 86.2,
    heat_recovery_status: "ok",
    heat_recovery_power_w: null,
    heat_recovery_energy_kwh: null,
    heat_loss_power_w: null,
    heat_loss_energy_kwh: null,
    days_until_filter_change: 95,
    filter_change_due: false,
    entities: {
      supply_level: "fan.living_supply",
      extract_level: "fan.living_extract",
      link_airflow: "switch.living_link",
      intensive: "switch.living_intensive",
      preset_mode: "select.living_preset",
      operation_mode: "select.living_mode",
      extract_air_temperature: "sensor.living_room_temp",
      supply_air_temperature: "sensor.living_supply_temp",
      outdoor_air_temperature: "sensor.living_outdoor_temp",
      humidity_extract_air: "sensor.living_rh",
      dehumidification_possible: "binary_sensor.living_dehum",
      co2_extract_air: "sensor.living_co2",
      heat_recovery_efficiency: "sensor.living_hrv",
      days_until_filter_change: "sensor.living_filter_days",
    },
    alerts: [],
    ...overrides,
  };
}

export function makeHrvRoomPayload(
  overrides: Partial<RoomOverviewPayload> = {},
): RoomOverviewPayload {
  return makeRoomPayload({
    extract_air_temperature: 21.8,
    supply_air_temperature: 19.6,
    outdoor_air_temperature: 4.5,
    exhaust_temperature: 6.8,
    humidity_extract_air: 54,
    humidity_supply_air: 39,
    absolute_humidity_extract_air: 10.3,
    absolute_humidity_supply_air: 6.8,
    co2_extract_air: 810,
    heat_recovery_efficiency: 87.3,
    days_until_filter_change: 90,
    entities: {
      connectivity: "binary_sensor.living_conn",
      outdoor_air_temperature: "sensor.living_outdoor",
      supply_air_temperature: "sensor.living_supply_temp",
      extract_air_temperature: "sensor.living_extract_temp",
      exhaust_temperature: "sensor.living_exhaust_temp",
      supply_air_flow: "sensor.living_supply_flow",
      extract_air_flow: "sensor.living_extract_flow",
      supply_level: "fan.living_supply",
      extract_level: "fan.living_extract",
      heat_recovery_efficiency: "sensor.living_hrv",
      dehumidification_possible: "binary_sensor.living_dehum",
    },
    ...overrides,
  });
}

// ---------------------------------------------------------------------------
// Whole-house overview & cross-ventilation
// ---------------------------------------------------------------------------

export function makeHouseUnit(
  overrides: Partial<HouseUnitSummaryPayload> & { key: string; name: string },
): HouseUnitSummaryPayload {
  return {
    device_id: `dev_${overrides.key}`,
    max_airflow: 100,
    available: true,
    initializing: false,
    supply_air_flow: 35,
    extract_air_flow: 35,
    operation_mode: "manual",
    operation_mode_entity_id: `select.${overrides.key}_operation_mode`,
    default_sensor_mode: "automatic",
    preset_mode: "medium",
    preset_mode_entity_id: `select.${overrides.key}_preset_mode`,
    intensive_active: false,
    external_override_active: false,
    intensive_entity_id: `switch.${overrides.key}_intensive`,
    filter_change_due: false,
    days_until_filter_change: 90,
    write_status: null,
    write_status_detail: null,
    air_change_rate: null,
    air_change_rate_entity_id: null,
    navigation_path: `room-${overrides.key}`,
    ...overrides,
  };
}

/** Build a schema-valid DIN 1946-6 ventilation concept evaluation payload. */
export function makeVentilationConcept(
  overrides: Partial<VentilationConceptPayload> = {},
): VentilationConceptPayload {
  return {
    source: "din_formula",
    living_area_m2: 120.0,
    area_outside_standard_range: false,
    moisture_protection_m3h: 36.1,
    reduced_m3h: 84.1,
    nominal_m3h: 120.2,
    intensive_m3h: 156.3,
    current_airflow_m3h: 105,
    moisture_protection_coverage_pct: 290.9,
    nominal_coverage_pct: 87.4,
    level_reached: "reduced",
    covers_moisture_protection: true,
    covers_nominal: false,
    below_moisture_protection_hours: null,
    under_ventilation_hint: false,
    total_room_volume_m3: null,
    house_air_change_rate: null,
    entity_id: "sensor.meltem_gateway_din_ventilation_coverage",
    ...overrides,
  };
}

export function makeHousePayload(
  overrides: Partial<HouseOverviewPayload> = {},
): HouseOverviewPayload {
  return {
    found: true,
    language: "en",
    server_now_utc: TEST_NOW_ISO,
    entry_id: "entry_1",
    gateway_device_id: "dev_gateway",
    gateway_connected: true,
    initializing: false,
    configured_unit_count: 3,
    available_unit_count: 3,
    pending_unit_count: 0,
    write_issue_unit_count: 0,
    max_common_airflow: 97,
    total_supply_air_flow: 105,
    total_extract_air_flow: 105,
    total_airflow_balance: 0,
    totals_complete: true,
    unknown_units: [],
    outdoor_air_temperature: 7.4,
    outdoor_temperature_entity_id: "sensor.living_outdoor_temp",
    heat_recovery_power_w: null,
    heat_recovery_energy_kwh: null,
    heat_loss_power_w: null,
    heat_loss_energy_kwh: null,
    ventilation_concept: null,
    active_cross_ventilation: makeActiveCrossVentilation(),
    gateway_entities: {
      gateway_connectivity: "binary_sensor.meltem_gw_conn",
      gateway_supply_air_flow: "sensor.meltem_total_supply",
      gateway_extract_air_flow: "sensor.meltem_total_extract",
      gateway_airflow_delta: "sensor.meltem_total_delta",
      gateway_heat_recovery_power: "sensor.meltem_hrv_w",
      gateway_heat_recovery_energy: "sensor.meltem_hrv_kwh",
      gateway_heat_loss_power: "sensor.meltem_loss_w",
      gateway_heat_loss_energy: "sensor.meltem_loss_kwh",
    },
    alerts: [],
    units: [
      makeHouseUnit({ key: "slave_2", name: "Living" }),
      makeHouseUnit({ key: "slave_3", name: "Bedroom" }),
      makeHouseUnit({ key: "slave_4", name: "Bath" }),
    ],
    ...overrides,
  };
}

/**
 * Build a cross-ventilation unit with hardware-accurate profile defaults
 * (`max_airflow`, sensor availability, and `default_sensor_mode`).
 */
export function makeCrossVentUnit(
  overrides: Partial<CrossVentilationUnitPayload> & {
    key: string;
    name: string;
    profile?: UnitProfileKind;
  },
): CrossVentilationUnitPayload {
  const { profile = "ii_fc", ...unitOverrides } = overrides;
  const isSeriesS = profile.startsWith("s_");
  const isPlain = profile.endsWith("_plain");
  const isCo2 = profile.includes("_fc");
  return {
    device_id: `dev_${unitOverrides.key}`,
    max_airflow: isSeriesS ? 97 : 100,
    available: true,
    initializing: false,
    frost_protection_active: false,
    supply_air_flow: 35,
    extract_air_flow: 35,
    level_source: "measured",
    operation_mode: "manual",
    operation_mode_entity_id: isPlain ? null : `select.${unitOverrides.key}_operation_mode`,
    default_sensor_mode: isPlain ? null : isCo2 ? "automatic" : "humidity_control",
    write_status: null,
    write_status_detail: null,
    extract_air_temperature: isPlain ? null : 21.6,
    humidity_extract_air: isPlain ? null : 52,
    co2_extract_air: isCo2 ? 780 : null,
    entities: {
      supply_level: `fan.${unitOverrides.key}_supply`,
      extract_level: `fan.${unitOverrides.key}_extract`,
      frost_protection_active: `binary_sensor.${unitOverrides.key}_frost`,
      connectivity: `binary_sensor.${unitOverrides.key}_conn`,
    },
    ...unitOverrides,
  };
}

export function makeCrossVentPayload(
  overrides: Partial<CrossVentilationPayload> = {},
): CrossVentilationPayload {
  return {
    found: true,
    language: "en",
    server_now_utc: TEST_NOW_ISO,
    entry_id: "entry_1",
    gateway_device_id: "dev_gateway",
    gateway_connected: true,
    initializing: false,
    max_common_airflow: 97,
    outdoor_air_temperature: 6.2,
    active_cross_ventilation: makeActiveCrossVentilation(),
    gateway_entities: {
      gateway_connectivity: "binary_sensor.meltem_gateway_conn",
    },
    units: [
      makeCrossVentUnit({ key: "slave_2", name: "Living Room", profile: "ii_fc" }),
      makeCrossVentUnit({ key: "slave_3", name: "Bedroom", profile: "s_f" }),
      makeCrossVentUnit({ key: "slave_4", name: "Bath", profile: "s_plain" }),
    ],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Climate history chart & climate matrix
// ---------------------------------------------------------------------------

/** Build one multi-room comparison entry for house-scope climate chart payloads. */
export function makeClimateCompareUnit(
  overrides: Partial<ClimateCompareUnitPayload> = {},
): ClimateCompareUnitPayload {
  return {
    key: "slave_2",
    name: "Living room",
    available: true,
    entities: {},
    live: {},
    ...overrides,
  };
}

export function makeClimateHistoryMeta(
  overrides: Partial<ClimateHistoryMetaPayload> = {},
): ClimateHistoryMetaPayload {
  return {
    found: true,
    language: "en",
    server_now_utc: TEST_NOW_ISO,
    entry_id: "e1",
    scope: "room",
    unit_key: "slave_2",
    name: "Living room",
    profile_label: "M-WRG-II (-FC)",
    available: true,
    initializing: false,
    gateway_connected: true,
    operation_mode: "automatic",
    humidity_starting_point: 60,
    co2_starting_point: 800,
    entities: {
      supply_air_flow: "sensor.living_supply_flow",
      extract_air_flow: "sensor.living_extract_flow",
      airflow_balance: "sensor.living_balance",
      extract_air_temperature: "sensor.living_extract_temp",
      supply_air_temperature: "sensor.living_supply_temp",
      outdoor_air_temperature: "sensor.living_outdoor_temp",
      exhaust_temperature: "sensor.living_exhaust_temp",
      co2_extract_air: "sensor.living_co2",
      humidity_extract_air: "sensor.living_rh_extract",
      humidity_supply_air: "sensor.living_rh_supply",
      heat_recovery_efficiency: "sensor.living_hrv",
    },
    live: {
      supply_air_flow: 40,
      extract_air_flow: 35,
      airflow_balance: 5,
      extract_air_temperature: 21.6,
      supply_air_temperature: 19.4,
      outdoor_air_temperature: 4.2,
      exhaust_temperature: 6.5,
      co2_extract_air: 840,
      humidity_extract_air: 55,
      humidity_supply_air: 40,
      heat_recovery_efficiency: 87.3,
    },
    available_units: [
      { key: "slave_2", name: "Living room", available: true },
      { key: "slave_3", name: "Bath", available: true },
    ],
    compare_units: [],
    ...overrides,
  };
}

/** Build a whole-house climate history meta payload with multi-room comparison units. */
export function makeHouseClimateHistoryMeta(
  overrides: Partial<ClimateHistoryMetaPayload> = {},
): ClimateHistoryMetaPayload {
  return makeClimateHistoryMeta({
    scope: "house",
    unit_key: null,
    name: "Whole-house ventilation",
    profile_label: "",
    operation_mode: null,
    humidity_starting_point: null,
    co2_starting_point: null,
    entities: {
      supply_air_flow: "sensor.gw_supply",
      extract_air_flow: "sensor.gw_extract",
      airflow_balance: "sensor.gw_delta",
    },
    live: {
      supply_air_flow: 110,
      extract_air_flow: 110,
      airflow_balance: 0,
    },
    compare_units: [
      makeClimateCompareUnit({
        key: "slave_2",
        name: "Living room",
        entities: {
          extract_air_temperature: "sensor.living_temp",
          humidity_extract_air: "sensor.living_rh",
          absolute_humidity_extract_air: "sensor.living_abs_hum",
          co2_extract_air: "sensor.living_co2",
          heat_recovery_efficiency: "sensor.living_hrv",
        },
        live: {
          extract_air_temperature: 21.6,
          humidity_extract_air: 55,
          absolute_humidity_extract_air: 10.4,
          co2_extract_air: 840,
          heat_recovery_efficiency: 87.3,
        },
      }),
      makeClimateCompareUnit({
        key: "slave_3",
        name: "Bath",
        entities: {
          extract_air_temperature: "sensor.bath_temp",
          humidity_extract_air: "sensor.bath_rh",
          absolute_humidity_extract_air: "sensor.bath_abs_hum",
          heat_recovery_efficiency: "sensor.bath_hrv",
        },
        live: {
          extract_air_temperature: 20.4,
          humidity_extract_air: 62,
          absolute_humidity_extract_air: 10.9,
          heat_recovery_efficiency: 85.0,
        },
      }),
    ],
    ...overrides,
  });
}

export function makeClimateMatrixUnit(
  overrides: Partial<ClimateMatrixUnitPayload> = {},
): ClimateMatrixUnitPayload {
  const key = overrides.key ?? "slave_2";
  return {
    key,
    name: "Living room",
    available: true,
    initializing: false,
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
    dew_point_extract_air: null,
    mold_risk: null,
    co2_extract_air: 840,
    voc_supply_air: null,
    voc_extract_air: null,
    heat_recovery_efficiency: 87.3,
    heat_recovery_power_w: 204,
    navigation_path: roomNavPath(key),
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

export function makeClimateMatrixPayload(
  overrides: Partial<ClimateMatrixPayload> = {},
): ClimateMatrixPayload {
  return {
    found: true,
    language: "en",
    server_now_utc: TEST_NOW_ISO,
    entry_id: "e1",
    gateway_connected: true,
    initializing: false,
    outdoor_air_temperature: 4.5,
    outdoor_temperature_entity_id: "sensor.living_outdoor_temp",
    units: [
      makeClimateMatrixUnit(),
      makeClimateMatrixUnit({
        key: "slave_3",
        name: "Office",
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
        entities: {
          supply_air_flow: "sensor.office_supply_flow",
          extract_air_temperature: "sensor.office_temp",
          humidity_extract_air: "sensor.office_rh",
          co2_extract_air: "sensor.office_co2",
          voc_supply_air: "sensor.office_voc",
          heat_recovery_efficiency: "sensor.office_hrv",
        },
      }),
      makeClimateMatrixUnit({
        key: "slave_4",
        name: "Bath",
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
        entities: {
          supply_air_flow: "sensor.bath_supply_flow",
        },
      }),
    ],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Unit settings & filter maintenance
// ---------------------------------------------------------------------------

export function makeSettingField(
  overrides: Partial<SettingFieldPayload> & { key: string },
): SettingFieldPayload {
  const value = overrides.value === undefined ? 50 : overrides.value;
  return {
    entity_id: null,
    enabled: true,
    value,
    min_value: 0,
    max_value: 100,
    step: 10,
    unit: "%",
    synced: overrides.synced ?? value !== null,
    write_status: null,
    write_status_detail: null,
    ...overrides,
  };
}

export function makeSwitchSettingField(
  overrides: Partial<SwitchSettingFieldPayload> & { key: string },
): SwitchSettingFieldPayload {
  const value = overrides.value === undefined ? true : overrides.value;
  return {
    entity_id: null,
    enabled: true,
    value,
    synced: overrides.synced ?? value !== null,
    write_status: null,
    write_status_detail: null,
    ...overrides,
  };
}

export function makeUnitTarget(
  overrides: Partial<UnitTargetPayload> & { key: string; name: string },
): UnitTargetPayload {
  return {
    profile: "ii_fc",
    profile_label: "M-WRG-II (-FC)",
    available: true,
    ...overrides,
  };
}

export function makeUnitSettingsPayload(
  overrides: Partial<UnitSettingsPayload> = {},
): UnitSettingsPayload {
  const operationMode =
    overrides.operation_mode === undefined ? "automatic" : overrides.operation_mode;
  return {
    found: true,
    language: "en",
    server_now_utc: TEST_NOW_ISO,
    entry_id: "e1",
    unit_key: "slave_2",
    device_url: "/config/devices/device/dev_living",
    name: "Living room",
    profile: "ii_fc",
    profile_label: "M-WRG-II (-FC)",
    max_airflow: 100,
    available: true,
    initializing: false,
    gateway_connected: true,
    can_manage: true,
    operation_mode: operationMode,
    active_operation_mode: operationMode,
    available_programs: ["interval", "temperature_program", "night_ventilation"],
    control_settings_available: true,
    supports_humidity_control: true,
    supports_co2_control: true,
    humidity_extract_air: 65,
    co2_extract_air: 920,
    humidity_settings: [
      makeSettingField({
        key: "humidity_starting_point",
        entity_id: "number.living_humidity_start",
        value: 60,
        min_value: 40,
        max_value: 80,
        step: 1,
        write_status: "confirmed",
      }),
      makeSettingField({
        key: "humidity_min_level",
        entity_id: "number.living_humidity_min",
        value: 20,
        min_value: 0,
        max_value: 100,
        step: 10,
      }),
      makeSettingField({
        key: "humidity_max_level",
        entity_id: "number.living_humidity_max",
        value: 50,
        min_value: 10,
        max_value: 100,
        step: 10,
        write_status: "pending",
      }),
    ],
    co2_settings: [
      makeSettingField({
        key: "co2_starting_point",
        entity_id: "number.living_co2_start",
        value: 800,
        min_value: 500,
        max_value: 1200,
        step: 1,
        unit: "ppm",
        write_status: "mismatch",
        write_status_detail: "Readback 790",
      }),
      makeSettingField({
        key: "co2_min_level",
        entity_id: "number.living_co2_min",
        value: 30,
        min_value: 0,
        max_value: 100,
        step: 10,
        write_status: "failed",
        write_status_detail: "Timeout",
      }),
      makeSettingField({
        key: "co2_max_level",
        entity_id: "number.living_co2_max",
        value: 80,
        min_value: 10,
        max_value: 100,
        step: 10,
      }),
    ],
    external_input_enabled: false,
    external_input_settings: [
      makeSettingField({
        key: "external_input_level",
        enabled: false,
        value: null,
        min_value: 10,
        max_value: 100,
        step: 10,
      }),
      makeSettingField({
        key: "external_input_on_delay",
        enabled: false,
        value: null,
        min_value: 0,
        max_value: 240,
        step: 1,
        unit: "min",
      }),
      makeSettingField({
        key: "external_input_run_on",
        enabled: false,
        value: null,
        min_value: 0,
        max_value: 240,
        step: 1,
        unit: "min",
      }),
    ],
    device_settings: {
      intensive_airflow: makeSettingField({
        key: "intensive_airflow",
        entity_id: "number.living_intensive_airflow",
        value: 100,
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
    },
    device_settings_synced_at: TEST_RECENT_ISO,
    device_settings_synced_count: 7,
    device_settings_total_count: 29,
    copy_targets: [
      makeUnitTarget({
        key: "slave_3",
        name: "Bedroom",
        profile: "ii_f",
        profile_label: "M-WRG-II (-F)",
      }),
    ],
    entities: {},
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Weekly schedule & device config hub
// ---------------------------------------------------------------------------

export function makeScheduleSwitchPoint(
  overrides: Partial<ScheduleSwitchPointPayload> = {},
): ScheduleSwitchPointPayload {
  return {
    slot: 0,
    day_of_week: 0,
    hour: 7,
    minute: 0,
    mode: "medium",
    supply_airflow: null,
    extract_airflow: null,
    ...overrides,
  };
}

export function makeScheduleCopyTarget(
  overrides: Partial<ScheduleCopyTargetPayload> & { key: string; name: string },
): ScheduleCopyTargetPayload {
  return {
    profile: "ii_f",
    profile_label: "M-WRG-II (-F)",
    available: true,
    incompatible_modes: [],
    ...overrides,
  };
}

export function makeUnitSchedulePayload(
  overrides: Partial<UnitSchedulePayload> = {},
): UnitSchedulePayload {
  const unitKey = overrides.unit_key === undefined ? "slave_2" : overrides.unit_key;
  return {
    found: true,
    language: "en",
    server_now_utc: TEST_NOW_ISO,
    entry_id: "e1",
    unit_key: unitKey,
    unit: overrides.unit === undefined ? unitKey : overrides.unit,
    name: "Living room",
    profile: "ii_fc",
    profile_label: "M-WRG-II (-FC)",
    available: true,
    initializing: false,
    gateway_connected: true,
    can_manage: true,
    today_day_of_week: 1,
    time_program_active: true,
    time_program_entity_id: "switch.living_time_program",
    time_program_write_status: null,
    allowed_modes: [
      "off",
      "low",
      "medium",
      "high",
      "manual",
      "unbalanced",
      "humidity_control",
      "co2_control",
      "automatic",
    ],
    points: [
      makeScheduleSwitchPoint({ slot: 0, day_of_week: 0, hour: 7, minute: 0, mode: "medium" }),
      makeScheduleSwitchPoint({ slot: 1, day_of_week: 0, hour: 22, minute: 0, mode: "low" }),
      makeScheduleSwitchPoint({
        slot: 2,
        day_of_week: 1,
        hour: 8,
        minute: 30,
        mode: "automatic",
      }),
    ],
    synced_at: TEST_RECENT_ISO,
    max_slots: 42,
    max_per_day: 6,
    preset_airflows: { low: 10, medium: 30, high: 60 },
    copy_targets: [
      makeScheduleCopyTarget({
        key: "slave_3",
        name: "Bedroom",
        profile: "ii_f",
        profile_label: "M-WRG-II (-F)",
        incompatible_modes: ["automatic"],
      }),
    ],
    ...overrides,
  };
}

export function makeDeviceConfigHubUnit(
  overrides: Partial<DeviceConfigHubUnitPayload> & { key: string; name: string },
): DeviceConfigHubUnitPayload {
  return {
    profile: "ii_fc",
    profile_label: "M-WRG-II (-FC)",
    available: true,
    initializing: false,
    room_path: roomNavPath(overrides.key),
    entity_id: `fan.${overrides.key}_supply_air`,
    low_airflow: 10,
    medium_airflow: 30,
    high_airflow: 60,
    intensive_airflow: 100,
    intensive_duration: 15,
    time_program_active: true,
    schedule_count: 3,
    schedule_synced: true,
    standby_pause_time: 60,
    standby_close_flaps: true,
    filter_buzzer_enabled: true,
    synced_tag_count: 29,
    total_tag_count: 29,
    tags_synced_at: TEST_RECENT_ISO,
    differs_from_majority: false,
    differing_columns: [],
    ...overrides,
  };
}

export function makeDeviceConfigHubPayload(
  overrides: Partial<DeviceConfigHubPayload> = {},
): DeviceConfigHubPayload {
  return {
    found: true,
    language: "en",
    server_now_utc: TEST_NOW_ISO,
    entry_id: "e1",
    gateway_connected: true,
    initializing: false,
    can_manage: true,
    units: [
      makeDeviceConfigHubUnit({ key: "slave_2", name: "Living room" }),
      makeDeviceConfigHubUnit({
        key: "slave_3",
        name: "Bedroom",
        profile: "ii_f",
        profile_label: "M-WRG-II (-F)",
        medium_airflow: 20,
        differs_from_majority: true,
        differing_columns: ["presets"],
      }),
    ],
    ...overrides,
  };
}

export function makeFilterHistoryEntry(
  overrides: Partial<FilterHistoryEntryPayload> = {},
): FilterHistoryEntryPayload {
  return {
    changed_at: "2026-06-15T10:00:00+00:00",
    previous_remaining_days: 12,
    new_remaining_days: 365,
    ...overrides,
  };
}

export function makeFilterReferenceItem(
  overrides: Partial<FilterReferenceItemPayload> = {},
): FilterReferenceItemPayload {
  const article = overrides.article_number ?? "200335";
  return {
    article_number: article,
    filter_type: "M-WRG-II FA",
    position: "outdoor",
    filter_class: "ISO ePM1 60% (F7)",
    standard: true,
    end_disc_color: "turquoise",
    note_key: "outdoor_standard",
    shop_url: `https://shop.meltem.com/search?q=${article}`,
    ...overrides,
  };
}

export function makeFilterReferenceGuide(
  overrides: Partial<FilterReferenceGuidePayload> = {},
): FilterReferenceGuidePayload {
  const series = overrides.series ?? "m_wrg_ii";
  return {
    series,
    series_label: "M-WRG-II",
    recommended_kit_articles: "200335 + 200267",
    shop_url:
      series === "m_wrg_s"
        ? "https://shop.meltem.com/m-wrg-ersatzfilter"
        : "https://shop.meltem.com/m-wrg-ii-ersatzfilter",
    heat_exchanger_vacuum_allowed: true,
    flaps_block_when_powered: false,
    legacy_soiling_monitor_possible: false,
    filters: [
      makeFilterReferenceItem(),
      makeFilterReferenceItem({
        article_number: "200191",
        filter_type: "M-WRG-II FK",
        position: "outdoor",
        filter_class: "ISO ePM2.5 55% (F7)",
        standard: false,
        end_disc_color: "turquoise",
        note_key: "outdoor_carbon",
      }),
      makeFilterReferenceItem({
        article_number: "200267",
        filter_type: "M-WRG-II FS",
        position: "extract",
        filter_class: "ISO Coarse 60% (G4)",
        standard: true,
        end_disc_color: "yellow",
        note_key: "extract_standard",
      }),
    ],
    ...overrides,
  };
}

export function makeFilterMaintenanceItem(
  overrides: Partial<FilterMaintenanceItemPayload> = {},
): FilterMaintenanceItemPayload {
  return {
    unit_key: "slave_2",
    name: "Living Room",
    profile_label: "M-WRG-II (-FC)",
    series: "m_wrg_ii",
    available: true,
    initializing: false,
    filter_change_due: false,
    days_until_filter_change: 142,
    check_recommended: false,
    check_acknowledged: false,
    heating_season_hint: false,
    last_changed_at: null,
    history: [],
    operating_hours: null,
    fan_motor_hours: null,
    filter_entity_id: "binary_sensor.living_filter_due",
    days_entity_id: "sensor.living_filter_days",
    check_entity_id: null,
    last_change_entity_id: null,
    operating_hours_entity_id: null,
    fan_motor_hours_entity_id: null,
    navigation_path: "room-slave-2",
    ...overrides,
  };
}

export function makeFilterMaintenancePayload(
  overrides: Partial<FilterMaintenancePayload> = {},
): FilterMaintenancePayload {
  return {
    found: true,
    language: "en",
    server_now_utc: TEST_NOW_ISO,
    entry_id: "e1",
    gateway_connected: true,
    initializing: false,
    can_manage: false,
    check_threshold_days: 182,
    reference_guides: [makeFilterReferenceGuide()],
    filters: [
      makeFilterMaintenanceItem({
        unit_key: "slave_3",
        name: "Bathroom",
        filter_change_due: true,
        days_until_filter_change: 0,
        operating_hours: 1240,
        fan_motor_hours: 1180,
        operating_hours_entity_id: "sensor.bath_op",
        fan_motor_hours_entity_id: "sensor.bath_fan",
        navigation_path: "room-slave-3",
      }),
      makeFilterMaintenanceItem({
        unit_key: "slave_2",
        name: "Living Room",
        filter_change_due: false,
        days_until_filter_change: 142,
      }),
    ],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// System health diagnostics
// ---------------------------------------------------------------------------

/** Build one per-group read health entry (fresh `"flow"` group by default). */
export function makeSystemHealthReadGroup(
  overrides: Partial<SystemHealthReadGroupPayload> = {},
): SystemHealthReadGroupPayload {
  return {
    group: "flow",
    stale: false,
    consecutive_failures: 0,
    last_successful_read: TEST_RECENT_ISO,
    last_attempt: TEST_RECENT_ISO,
    last_error: null,
    ...overrides,
  };
}

/** Build one recent write outcome entry (`"airflow_levels"` confirmed by default). */
export function makeSystemHealthWriteItem(
  overrides: Partial<SystemHealthWriteItemPayload> = {},
): SystemHealthWriteItemPayload {
  return {
    write_key: "airflow_levels",
    status: "confirmed",
    last_error: null,
    ...overrides,
  };
}

export function makeSystemHealthUnit(
  overrides: Partial<SystemHealthUnitPayload> = {},
): SystemHealthUnitPayload {
  const key = overrides.key ?? "slave_2";
  const slave = overrides.slave ?? parseSlaveFromKey(key) ?? 2;
  const deviceSuffix = Number.isFinite(slave) ? String(slave) : "2";
  return {
    key,
    name: "Living Room",
    profile_label: "M-WRG-II (-FC)",
    slave,
    device_url: `/config/devices/device/dev_${deviceSuffix}`,
    navigation_path: roomNavPath(key),
    available: true,
    initializing: false,
    connectivity: true,
    data_health_stale: false,
    last_successful_update: TEST_RECENT_ISO,
    last_room_error: null,
    last_room_error_kind: null,
    rf_signal_strength: null,
    rf_last_seen_age_seconds: null,
    rf_comm_status: null,
    error_status: false,
    device_fault: null,
    value_error_status: null,
    read_groups: [makeSystemHealthReadGroup()],
    recent_writes: [],
    entities: {
      connectivity: "binary_sensor.living_conn",
      data_health: "binary_sensor.living_health",
    },
    ...overrides,
  };
}

export function makeSystemHealthGateway(
  overrides: Partial<SystemHealthGatewayPayload> = {},
): SystemHealthGatewayPayload {
  return {
    connected: true,
    initializing: false,
    connection_type: "serial",
    configured_unit_count: 2,
    available_unit_count: 2,
    reported_device_count: 2,
    mean_response_time_ms: 42.3,
    request_success_rate: 99.4,
    last_answer_iso: "2026-12-22T19:59:48Z",
    consecutive_timeouts: 0,
    backoff_seconds: null,
    last_job_error: null,
    last_job_error_kind: null,
    uptime_days: null,
    rf_load_current_hour: null,
    rf_messages_current_hour: null,
    model_id: null,
    sw_version: null,
    sw_build_date: null,
    clock_status: "unknown",
    dst_type: null,
    tz_offset_minutes: null,
    dst_rule_supported: null,
    clock_drift_seconds: null,
    free_slot_count: 13,
    free_slaves: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
    max_units: 15,
    device_url: "/config/devices/device/dev_gw",
    entities: {
      gateway_connectivity: "binary_sensor.gw_conn",
      gateway_connected_devices: "sensor.gw_devices",
      gateway_response_time: "sensor.gw_resp",
      gateway_success_rate: "sensor.gw_rate",
      gateway_last_answer: "sensor.gw_last",
    },
    ...overrides,
  };
}

export function makeSystemHealthCumulative(
  overrides: Partial<SystemHealthCumulativeCountersPayload> = {},
): SystemHealthCumulativeCountersPayload {
  return {
    any_enabled: false,
    period_started_at: null,
    modbus_attempts_total: null,
    modbus_failures_total: null,
    link_recycles_total: null,
    failed_read_groups_total: null,
    write_issues_total: null,
    reset_button_entity_id: null,
    entities: {},
    ...overrides,
  };
}

export function makeSystemHealthSelfTestStep(
  overrides: Partial<SystemHealthSelfTestStepPayload> = {},
): SystemHealthSelfTestStepPayload {
  const step = overrides.step ?? "low";
  const target = overrides.target_airflow ?? (step === "low" ? 20 : step === "medium" ? 50 : 80);
  const supplyMeasured =
    overrides.supply_measured === undefined ? target : overrides.supply_measured;
  const extractMeasured =
    overrides.extract_measured === undefined ? target : overrides.extract_measured;
  return {
    step,
    target_airflow: target,
    supply_measured: supplyMeasured,
    extract_measured: extractMeasured,
    supply_deviation:
      overrides.supply_deviation !== undefined
        ? overrides.supply_deviation
        : supplyMeasured !== null
          ? supplyMeasured - target
          : null,
    extract_deviation:
      overrides.extract_deviation !== undefined
        ? overrides.extract_deviation
        : extractMeasured !== null
          ? extractMeasured - target
          : null,
    settle_seconds: 5.0,
    verdict: "pass",
    detail: null,
    ...overrides,
  };
}

export function makeSystemHealthSelfTestUnit(
  overrides: Partial<SystemHealthSelfTestUnitPayload> = {},
): SystemHealthSelfTestUnitPayload {
  const roomKey = overrides.room_key ?? "slave_2";
  const slave = overrides.slave ?? parseSlaveFromKey(roomKey) ?? 2;
  return {
    room_key: roomKey,
    name: "Living Room",
    slave,
    verdict: "pass",
    restored: true,
    restore_error: null,
    skip_reason: null,
    abort_reason: null,
    steps: [
      makeSystemHealthSelfTestStep({ step: "low", target_airflow: 20 }),
      makeSystemHealthSelfTestStep({ step: "medium", target_airflow: 50 }),
      makeSystemHealthSelfTestStep({ step: "high", target_airflow: 80 }),
    ],
    ...overrides,
  };
}

export function makeSystemHealthSelfTest(
  overrides: Partial<SystemHealthSelfTestPayload> = {},
): SystemHealthSelfTestPayload {
  return {
    status: "idle",
    can_run: true,
    started_at: null,
    finished_at: null,
    current_room_key: null,
    current_step: null,
    completed_units: 0,
    total_units: 0,
    units: [],
    ...overrides,
  };
}

export function makeGatewayPairingPayload(
  overrides: Partial<GatewayPairingPayload> = {},
): GatewayPairingPayload {
  return {
    status: "idle",
    mode: null,
    series_choice: null,
    current_pass: 0,
    total_passes: 0,
    slave: null,
    detected_series: null,
    product_id: null,
    sw_version: null,
    sw_build_date: null,
    error_code: null,
    started_at: null,
    finished_at: null,
    expires_at_utc: null,
    ...overrides,
  };
}

export function makeSystemHealthPayload(
  overrides: Partial<SystemHealthPayload> = {},
): SystemHealthPayload {
  return {
    found: true,
    language: "en",
    server_now_utc: TEST_NOW_ISO,
    entry_id: "e1",
    gateway: makeSystemHealthGateway(),
    units: [
      makeSystemHealthUnit(),
      makeSystemHealthUnit({
        key: "slave_3",
        name: "Bathroom",
        profile_label: "M-WRG-S (-F)",
        slave: 3,
        data_health_stale: true,
        last_room_error: "Read timeout on flow",
        rf_signal_strength: -54,
        rf_last_seen_age_seconds: 125,
        device_fault: true,
        read_groups: [
          makeSystemHealthReadGroup({
            group: "flow",
            stale: true,
            consecutive_failures: 3,
            last_successful_read: "2026-12-22T19:55:00Z",
            last_attempt: "2026-12-22T19:59:55Z",
            last_error: "Modbus timeout",
          }),
          makeSystemHealthReadGroup({
            group: "hours",
            stale: null,
            last_successful_read: null,
            last_attempt: null,
          }),
        ],
        recent_writes: [
          makeSystemHealthWriteItem(),
          makeSystemHealthWriteItem({
            write_key: "control_setting:humidity_starting_point",
            status: "failed",
            last_error: "Write refused",
          }),
        ],
      }),
    ],
    cumulative: makeSystemHealthCumulative(),
    integration_url: "/config/integrations/integration/meltem_ventilation",
    repairs_url: "/config/repairs",
    issue_report_url:
      "https://github.com/manndreas/meltem-ha/issues/new?template=bug_report.yml&environment=test&unit=test&diagnostics=test",
    can_manage_gateway: true,
    self_test: makeSystemHealthSelfTest(),
    pairing: makeGatewayPairingPayload(),
    ...overrides,
  };
}
