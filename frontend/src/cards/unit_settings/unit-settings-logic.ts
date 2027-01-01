/**
 * Pure validation, safe Modbus write-ordering, section visibility, and SVG
 * control-curve geometry helpers for `custom:meltem-unit-settings-card`.
 */

import type {
  SettingFieldPayload,
  SettingUnitKind,
  SwitchSettingFieldPayload,
  UnitSettingsPayload,
} from "../../generated/ws_types.ts";
import { finiteNumber, ownGet, ownSet } from "../../shared/format.ts";

export type CurveKind = "humidity" | "co2";

export type RangePairKind = "humidity" | "co2" | "temperature";

export type SettingDraftValue = number | boolean;

export type UnitSettingsSectionId =
  "keypad" | "programs" | "cross_air" | "standby" | "sensors" | "external_input";

export const UNIT_SETTINGS_SECTION_IDS: readonly UnitSettingsSectionId[] = [
  "keypad",
  "programs",
  "cross_air",
  "standby",
  "sensors",
  "external_input",
];

export function parseUnitSettingsSection(raw: unknown): UnitSettingsSectionId | undefined {
  if (typeof raw !== "string") return undefined;
  return UNIT_SETTINGS_SECTION_IDS.find((id) => id === raw);
}

export type DeviceSettingGroupName =
  | "intensive"
  | "keypad"
  | "cross_air"
  | "standby"
  | "interval"
  | "temperature"
  | "night"
  | "two_sensor";

export interface UnitSettingsCardConfig {
  readonly type?: string;
  readonly unit?: string;
  readonly entity?: string;
  readonly entry_id?: string;
  readonly show_header?: boolean;
  readonly show_unit_badge?: boolean;
  readonly show_profile_badge?: boolean;
  readonly default_expand_curves?: boolean;
  readonly sync_selected_unit?: boolean;
  readonly hide_toolbar_actions?: boolean;
  readonly active_section?: UnitSettingsSectionId;
  readonly language?: string;
}

export type SettingValidationIssue =
  | {
      readonly kind: "min_exceeds_max";
      readonly curve: RangePairKind;
      readonly min: number;
      readonly max: number;
      readonly unit: "%" | "°C";
    }
  | {
      readonly kind: "out_of_range";
      readonly fieldKey: string;
      readonly min: number;
      readonly max: number;
      readonly unit: SettingUnitKind;
    };

export interface OrderedSettingWrite {
  readonly key: string;
  readonly entity_id: string | null;
  readonly value: SettingDraftValue;
}

export interface CopyGroupOption {
  readonly id: string;
  readonly backendGroups: readonly DeviceSettingGroupName[];
}

export interface CurveSvgGeometry {
  readonly width: number;
  readonly height: number;
  readonly padLeft: number;
  readonly padRight: number;
  readonly padTop: number;
  readonly padBottom: number;
  readonly xDomainMin: number;
  readonly xDomainMax: number;
  readonly rampEndVal: number;
  readonly loPct: number;
  readonly hiPct: number;
  readonly xStart: number;
  readonly xRampEnd: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly linePath: string;
  readonly areaPath: string;
  readonly liveX: number | null;
  readonly liveY: number | null;
  readonly liveActive: boolean;
}

interface CurveDomainSpec {
  readonly xDomainMin: number;
  readonly xDomainMax: number;
  readonly defaultStart: number;
  readonly rampWidth: number;
  readonly rampMargin: number;
}

interface RangePairSpec {
  readonly curve: RangePairKind;
  readonly minKey: string;
  readonly maxKey: string;
  readonly unit: "%" | "°C";
}

const _CURVE_W = 300;
const _CURVE_MIN_W = 240;
const _CURVE_H = 132;
const _CURVE_PAD_X = 52;
const _CURVE_PAD_TOP = 16;
const _CURVE_PAD_BOTTOM = 28;
const _MIN_RAMP_PX = 10;

const _VOC_ENABLED_KEY = "two_sensor_voc_enabled";
const _VOC_PREFIX = "two_sensor_voc_";

export const TEMPERATURE_MIN_KEY = "temperature_program_min_supply_temp";
export const TEMPERATURE_MAX_KEY = "temperature_program_max_supply_temp";

export const KEYPAD_PRESET_KEYS: readonly string[] = [
  "keypad_low_airflow",
  "keypad_medium_airflow",
  "keypad_high_airflow",
];

export const KEYPAD_SWITCH_KEYS: readonly string[] = ["keypad_enabled"];

export const INTENSIVE_KEYS: readonly string[] = ["intensive_airflow", "intensive_duration"];

export const KEYPAD_KEY4_KEYS: readonly string[] = [
  "keypad_key4_supply_airflow",
  "keypad_key4_extract_airflow",
];

export const INTERVAL_KEYS: readonly string[] = [
  "interval_operating_airflow",
  "interval_pause_airflow",
  "interval_operating_time",
  "interval_pause_time",
];

export const TEMPERATURE_PROGRAM_KEYS: readonly string[] = [
  "temperature_program_airflow",
  TEMPERATURE_MIN_KEY,
  TEMPERATURE_MAX_KEY,
];

export const NIGHT_PROGRAM_KEYS: readonly string[] = [
  "night_ventilation_supply_airflow",
  "night_ventilation_extract_airflow",
  "night_ventilation_duration",
];

export const CROSS_AIR_SUPPLY_KEYS: readonly string[] = [
  "cross_air_supply_mode_supply_airflow",
  "cross_air_supply_mode_extract_airflow",
];

export const CROSS_AIR_EXTRACT_KEYS: readonly string[] = [
  "cross_air_extract_mode_supply_airflow",
  "cross_air_extract_mode_extract_airflow",
];

export const STANDBY_NUMBER_KEYS: readonly string[] = [
  "standby_pause_time",
  "standby_sample_time",
  "standby_sample_airflow",
];

export const STANDBY_SWITCH_KEYS: readonly string[] = [
  "standby_close_flaps",
  "filter_buzzer_enabled",
];

export const STANDBY_LED_KEYS: readonly string[] = ["mode_led_on_time", "status_led_on_time"];

export const VOC_NUMBER_KEYS: readonly string[] = [
  "two_sensor_voc_threshold",
  "two_sensor_voc_min_supply_airflow",
  "two_sensor_voc_delay",
];

const _CURVE_SPECS: Readonly<Record<CurveKind, CurveDomainSpec>> = {
  humidity: {
    xDomainMin: 35,
    xDomainMax: 95,
    defaultStart: 60,
    rampWidth: 18,
    rampMargin: 3,
  },
  co2: {
    xDomainMin: 400,
    xDomainMax: 1600,
    defaultStart: 800,
    rampWidth: 300,
    rampMargin: 60,
  },
};

const _LEVEL_PAIRS: readonly RangePairSpec[] = [
  { curve: "humidity", minKey: "humidity_min_level", maxKey: "humidity_max_level", unit: "%" },
  { curve: "co2", minKey: "co2_min_level", maxKey: "co2_max_level", unit: "%" },
  {
    curve: "temperature",
    minKey: TEMPERATURE_MIN_KEY,
    maxKey: TEMPERATURE_MAX_KEY,
    unit: "°C",
  },
];

function _normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function _finiteOrNull(value: unknown): number | null {
  const num = finiteNumber(value);
  return num === null ? null : _normalizeZero(num);
}

function _boolOrNull(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function _clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function _effectiveStep(step: number): number {
  return Number.isFinite(step) && step > 0 ? step : 1;
}

function _roundToStepPrecision(value: number, step: number): number {
  if (Number.isInteger(step)) return _normalizeZero(Math.round(value));
  const frac = String(step).split(".")[1] ?? "";
  const factor = 10 ** Math.max(1, frac.length);
  return _normalizeZero(Math.round(value * factor) / factor);
}

function _isEditableField(field: Readonly<SettingFieldPayload>): boolean {
  return field.enabled;
}

function _isEditableSwitch(field: Readonly<SwitchSettingFieldPayload>): boolean {
  return field.enabled;
}

function _baselineSettingValue(
  field: Readonly<SettingFieldPayload>,
  applied: Readonly<Record<string, SettingDraftValue>>,
): number | null {
  const appliedVal = _finiteOrNull(ownGet(applied, field.key));
  if (appliedVal !== null) return appliedVal;
  return _finiteOrNull(field.value);
}

function _baselineSwitchValue(
  field: Readonly<SwitchSettingFieldPayload>,
  applied: Readonly<Record<string, SettingDraftValue>>,
): boolean | null {
  const appliedVal = _boolOrNull(ownGet(applied, field.key));
  if (appliedVal !== null) return appliedVal;
  return _boolOrNull(field.value);
}

/** Return true when a numeric setting has a fractional step (e.g. `0.5 °C`). */
export function isDecimalSettingField(field: Readonly<SettingFieldPayload>): boolean {
  const step = _effectiveStep(field.step);
  return !Number.isInteger(step);
}

/** Parse a user-entered numeric string accepting both `.` and `,` decimal separators. */
export function parseLocalizedNumber(raw: string): number | null {
  const trimmed = raw.trim().replace(/\u00a0/g, "");
  if (!trimmed) return null;
  const normalized = trimmed.replace(",", ".");
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? _normalizeZero(parsed) : null;
}

export function allDeviceNumericFields(
  payload: Readonly<UnitSettingsPayload>,
): readonly SettingFieldPayload[] {
  return payload.device_settings ? Object.values(payload.device_settings) : [];
}

export function allSwitchFields(
  payload: Readonly<UnitSettingsPayload>,
): readonly SwitchSettingFieldPayload[] {
  return payload.device_switches ? Object.values(payload.device_switches) : [];
}

export function allSettingFields(
  payload: Readonly<UnitSettingsPayload>,
): readonly SettingFieldPayload[] {
  return [
    ...payload.humidity_settings,
    ...payload.co2_settings,
    ...payload.external_input_settings,
    ...allDeviceNumericFields(payload),
  ];
}

export function findField(
  payload: Readonly<UnitSettingsPayload>,
  key: string,
): SettingFieldPayload | undefined {
  return (
    ownGet(payload.device_settings, key) ??
    payload.humidity_settings.find((f) => f.key === key) ??
    payload.co2_settings.find((f) => f.key === key) ??
    payload.external_input_settings.find((f) => f.key === key)
  );
}

export function findSwitchField(
  payload: Readonly<UnitSettingsPayload>,
  key: string,
): SwitchSettingFieldPayload | undefined {
  return ownGet(payload.device_switches, key);
}

/** Return true if any key in `keys` is present in `payload.device_settings` or `payload.device_switches`. */
export function hasAnyDeviceKey(
  payload: Readonly<UnitSettingsPayload>,
  keys: readonly string[],
): boolean {
  return keys.some(
    (k) =>
      ownGet(payload.device_settings, k) !== undefined ||
      ownGet(payload.device_switches, k) !== undefined,
  );
}

/** Return true when the unit payload includes M-WRG-II LED duration settings. */
export function hasLedSettings(payload: Readonly<UnitSettingsPayload>): boolean {
  return hasAnyDeviceKey(payload, STANDBY_LED_KEYS);
}

/** Return true when the unit payload includes any 2-Sensor VOC fields. */
export function hasVocSettings(payload: Readonly<UnitSettingsPayload>): boolean {
  return (
    ownGet(payload.device_switches, _VOC_ENABLED_KEY) !== undefined ||
    hasAnyDeviceKey(payload, VOC_NUMBER_KEYS)
  );
}

/** Return the ordered list of visible flat disclosure sections for this unit's profile. */
export function visibleSectionIds(
  payload: Readonly<UnitSettingsPayload>,
): readonly UnitSettingsSectionId[] {
  const out: UnitSettingsSectionId[] = [];
  if (
    hasAnyDeviceKey(payload, [
      ...KEYPAD_PRESET_KEYS,
      ...INTENSIVE_KEYS,
      ...KEYPAD_KEY4_KEYS,
      ...KEYPAD_SWITCH_KEYS,
    ])
  ) {
    out.push("keypad");
  }
  if (
    hasAnyDeviceKey(payload, [...INTERVAL_KEYS, ...TEMPERATURE_PROGRAM_KEYS, ...NIGHT_PROGRAM_KEYS])
  ) {
    out.push("programs");
  }
  if (hasAnyDeviceKey(payload, [...CROSS_AIR_SUPPLY_KEYS, ...CROSS_AIR_EXTRACT_KEYS])) {
    out.push("cross_air");
  }
  if (
    hasAnyDeviceKey(payload, [...STANDBY_NUMBER_KEYS, ...STANDBY_SWITCH_KEYS, ...STANDBY_LED_KEYS])
  ) {
    out.push("standby");
  }
  if (
    payload.supports_humidity_control ||
    payload.supports_co2_control ||
    hasVocSettings(payload)
  ) {
    out.push("sensors");
  }
  if (payload.external_input_enabled && payload.external_input_settings.some((f) => f.enabled)) {
    out.push("external_input");
  }
  return out;
}

/** Return all setting keys (numeric + switch) belonging to `sectionId` that exist on `payload`. */
export function sectionSettingKeys(
  payload: Readonly<UnitSettingsPayload>,
  sectionId: UnitSettingsSectionId,
): readonly string[] {
  const filterExisting = (keys: readonly string[]): string[] =>
    keys.filter(
      (k) => findField(payload, k) !== undefined || findSwitchField(payload, k) !== undefined,
    );

  switch (sectionId) {
    case "keypad":
      return filterExisting([
        ...KEYPAD_PRESET_KEYS,
        ...INTENSIVE_KEYS,
        ...KEYPAD_KEY4_KEYS,
        ...KEYPAD_SWITCH_KEYS,
      ]);
    case "programs":
      return filterExisting([...INTERVAL_KEYS, ...TEMPERATURE_PROGRAM_KEYS, ...NIGHT_PROGRAM_KEYS]);
    case "cross_air":
      return filterExisting([...CROSS_AIR_SUPPLY_KEYS, ...CROSS_AIR_EXTRACT_KEYS]);
    case "standby":
      return filterExisting([...STANDBY_NUMBER_KEYS, ...STANDBY_SWITCH_KEYS, ...STANDBY_LED_KEYS]);
    case "sensors": {
      const keys: string[] = [];
      for (const f of payload.humidity_settings) keys.push(f.key);
      for (const f of payload.co2_settings) keys.push(f.key);
      if (ownGet(payload.device_switches, _VOC_ENABLED_KEY)) keys.push(_VOC_ENABLED_KEY);
      for (const k of VOC_NUMBER_KEYS) {
        if (ownGet(payload.device_settings, k)) keys.push(k);
      }
      return keys;
    }
    case "external_input":
      return payload.external_input_settings.filter((f) => f.enabled).map((f) => f.key);
  }
}

/** Return selectable copy-group options matching the device settings supported by `payload`. */
export function availableCopyGroupOptions(
  payload: Readonly<UnitSettingsPayload>,
): readonly CopyGroupOption[] {
  const options: CopyGroupOption[] = [];
  const keypadGroups: DeviceSettingGroupName[] = [];
  if (
    hasAnyDeviceKey(payload, [...KEYPAD_PRESET_KEYS, ...KEYPAD_KEY4_KEYS, ...KEYPAD_SWITCH_KEYS])
  ) {
    keypadGroups.push("keypad");
  }
  if (hasAnyDeviceKey(payload, INTENSIVE_KEYS)) {
    keypadGroups.push("intensive");
  }
  if (keypadGroups.length > 0) {
    options.push({ id: "keypad", backendGroups: keypadGroups });
  }

  const progGroups: DeviceSettingGroupName[] = [];
  if (hasAnyDeviceKey(payload, INTERVAL_KEYS)) progGroups.push("interval");
  if (hasAnyDeviceKey(payload, TEMPERATURE_PROGRAM_KEYS)) progGroups.push("temperature");
  if (hasAnyDeviceKey(payload, NIGHT_PROGRAM_KEYS)) progGroups.push("night");
  if (progGroups.length > 0) {
    options.push({ id: "programs", backendGroups: progGroups });
  }

  if (hasAnyDeviceKey(payload, [...CROSS_AIR_SUPPLY_KEYS, ...CROSS_AIR_EXTRACT_KEYS])) {
    options.push({ id: "cross_air", backendGroups: ["cross_air"] });
  }
  if (
    hasAnyDeviceKey(payload, [...STANDBY_NUMBER_KEYS, ...STANDBY_SWITCH_KEYS, ...STANDBY_LED_KEYS])
  ) {
    options.push({ id: "standby", backendGroups: ["standby"] });
  }
  if (hasVocSettings(payload)) {
    options.push({ id: "two_sensor", backendGroups: ["two_sensor"] });
  }
  return options;
}

/** Return true when the unit's live operating mode actively evaluates the given curve. */
export function isCurveModeActive(
  kind: CurveKind,
  operationMode: string | null | undefined,
): boolean {
  const mode = operationMode?.trim();
  if (mode === "automatic") return true;
  return kind === "humidity" ? mode === "humidity_control" : mode === "co2_control";
}

/**
 * Return true when `field` can currently be written safely over Modbus.
 *
 * Blocks writes when the unit is unreachable, non-admin, when the owning read
 * group or device tag is unsynced/unavailable, or when a min/max partner's
 * effective value is unknown (`null`) so `min <= max` invariants cannot be bypassed.
 */
export function isSettingFieldWritable(
  payload: Readonly<UnitSettingsPayload>,
  field: Readonly<SettingFieldPayload>,
  drafts: Readonly<Record<string, SettingDraftValue>> = {},
  applied: Readonly<Record<string, SettingDraftValue>> = {},
): boolean {
  if (
    !payload.found ||
    !payload.available ||
    payload.gateway_connected === false ||
    !payload.can_manage ||
    !_isEditableField(field)
  ) {
    return false;
  }
  if (payload.external_input_settings.some((f) => f.key === field.key)) {
    return payload.external_input_enabled && _baselineSettingValue(field, applied) !== null;
  }
  const isDeviceSetting = ownGet(payload.device_settings, field.key) !== undefined;
  if (isDeviceSetting) {
    if (!field.synced && _baselineSettingValue(field, applied) === null) {
      return false;
    }
  } else if (!payload.control_settings_available) {
    return false;
  }
  for (const pair of _LEVEL_PAIRS) {
    if (field.key === pair.minKey || field.key === pair.maxKey) {
      const partnerKey = field.key === pair.minKey ? pair.maxKey : pair.minKey;
      const partner = findField(payload, partnerKey);
      return partner !== undefined && effectiveSettingValue(partner, drafts, applied) !== null;
    }
  }
  return true;
}

/** Return true when a boolean switch setting can be toggled safely over Modbus. */
export function isSwitchFieldWritable(
  payload: Readonly<UnitSettingsPayload>,
  field: Readonly<SwitchSettingFieldPayload>,
  applied: Readonly<Record<string, SettingDraftValue>> = {},
): boolean {
  if (
    !payload.found ||
    !payload.available ||
    payload.gateway_connected === false ||
    !payload.can_manage ||
    !_isEditableSwitch(field)
  ) {
    return false;
  }
  return field.synced || _baselineSwitchValue(field, applied) !== null;
}

/** Return the effective displayed numeric value for `field`, preferring local unsaved drafts then session applied values. */
export function effectiveSettingValue(
  field: Readonly<SettingFieldPayload>,
  drafts: Readonly<Record<string, SettingDraftValue>>,
  applied: Readonly<Record<string, SettingDraftValue>> = {},
): number | null {
  if (_isEditableField(field) && Object.hasOwn(drafts, field.key)) {
    return _finiteOrNull(ownGet(drafts, field.key));
  }
  return _baselineSettingValue(field, applied);
}

/** Return the effective displayed boolean value for a switch setting. */
export function effectiveSwitchValue(
  field: Readonly<SwitchSettingFieldPayload>,
  drafts: Readonly<Record<string, SettingDraftValue>>,
  applied: Readonly<Record<string, SettingDraftValue>> = {},
): boolean | null {
  if (_isEditableSwitch(field) && Object.hasOwn(drafts, field.key)) {
    return _boolOrNull(ownGet(drafts, field.key));
  }
  return _baselineSwitchValue(field, applied);
}

/** Compute next stepped value clamped within `[field.min_value, field.max_value]`. */
export function stepSettingValue(
  field: Readonly<SettingFieldPayload>,
  current: number | null,
  direction: -1 | 1,
): number {
  const step = _effectiveStep(field.step);
  const lo = field.min_value;
  const hi = Math.max(lo, field.max_value);
  const base = _finiteOrNull(current) ?? lo;
  const offset = (base - lo) / step;
  // Tiny epsilon guards exact multiples from IEEE-754 floor/ceil drift on fractional steps.
  const eps = 1e-9;
  const nextIndex = direction > 0 ? Math.floor(offset + eps) + 1 : Math.ceil(offset - eps) - 1;
  return _roundToStepPrecision(_clamp(lo + nextIndex * step, lo, hi), step);
}

/** Snap an arbitrary finite value to the field's step grid relative to `field.min_value`. */
export function normalizeSettingInput(
  field: Readonly<SettingFieldPayload>,
  rawValue: number,
): number {
  if (!Number.isFinite(rawValue)) return rawValue;
  const step = _effectiveStep(field.step);
  const snapped = Math.round((rawValue - field.min_value) / step) * step + field.min_value;
  return _roundToStepPrecision(snapped, step);
}

function _collectDirtyNumericFields(
  payload: Readonly<UnitSettingsPayload>,
  drafts: Readonly<Record<string, SettingDraftValue>>,
  applied: Readonly<Record<string, SettingDraftValue>>,
): Map<string, { readonly field: Readonly<SettingFieldPayload>; readonly value: number }> {
  const dirty = new Map<
    string,
    { readonly field: Readonly<SettingFieldPayload>; readonly value: number }
  >();
  if (!payload.can_manage) return dirty;
  for (const field of allSettingFields(payload)) {
    if (!_isEditableField(field) || !Object.hasOwn(drafts, field.key)) continue;
    const draftVal = ownGet(drafts, field.key);
    if (typeof draftVal === "number" && draftVal !== _baselineSettingValue(field, applied)) {
      dirty.set(field.key, { field, value: draftVal });
    }
  }
  return dirty;
}

function _collectDirtySwitchFields(
  payload: Readonly<UnitSettingsPayload>,
  drafts: Readonly<Record<string, SettingDraftValue>>,
  applied: Readonly<Record<string, SettingDraftValue>>,
): Map<string, { readonly field: Readonly<SwitchSettingFieldPayload>; readonly value: boolean }> {
  const dirty = new Map<
    string,
    { readonly field: Readonly<SwitchSettingFieldPayload>; readonly value: boolean }
  >();
  if (!payload.can_manage) return dirty;
  for (const field of allSwitchFields(payload)) {
    if (!_isEditableSwitch(field) || !Object.hasOwn(drafts, field.key)) continue;
    const draftVal = ownGet(drafts, field.key);
    if (typeof draftVal === "boolean" && draftVal !== _baselineSwitchValue(field, applied)) {
      dirty.set(field.key, { field, value: draftVal });
    }
  }
  return dirty;
}

/** Return keys (numeric + switch) that have an unsaved draft differing from the effective baseline value. */
export function computeDirtyKeys(
  payload: Readonly<UnitSettingsPayload>,
  drafts: Readonly<Record<string, SettingDraftValue>>,
  applied: Readonly<Record<string, SettingDraftValue>> = {},
): readonly string[] {
  const numDirty = _collectDirtyNumericFields(payload, drafts, applied);
  const swDirty = _collectDirtySwitchFields(payload, drafts, applied);
  return [...numDirty.keys(), ...swDirty.keys()];
}

/**
 * Validate ONLY dirty fields: range bounds and `min <= max` invariants across
 * humidity, CO₂, and temperature-program pairs. Untouched device values (e.g. a
 * legacy standby sample time below interactive write_min) never block unrelated saves.
 */
export function validateSettingDrafts(
  payload: Readonly<UnitSettingsPayload>,
  drafts: Readonly<Record<string, SettingDraftValue>>,
  applied: Readonly<Record<string, SettingDraftValue>> = {},
): readonly SettingValidationIssue[] {
  const issues: SettingValidationIssue[] = [];
  const dirtyNumeric = _collectDirtyNumericFields(payload, drafts, applied);

  for (const { field, value: val } of dirtyNumeric.values()) {
    if (!Number.isFinite(val) || val < field.min_value || val > field.max_value) {
      issues.push({
        kind: "out_of_range",
        fieldKey: field.key,
        min: field.min_value,
        max: field.max_value,
        unit: field.unit,
      });
    }
  }

  for (const pair of _LEVEL_PAIRS) {
    if (!dirtyNumeric.has(pair.minKey) && !dirtyNumeric.has(pair.maxKey)) continue;
    const minField = findField(payload, pair.minKey);
    const maxField = findField(payload, pair.maxKey);
    if (!minField || !maxField) continue;
    const minVal = effectiveSettingValue(minField, drafts, applied);
    const maxVal = effectiveSettingValue(maxField, drafts, applied);
    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      issues.push({
        kind: "min_exceeds_max",
        curve: pair.curve,
        min: minVal,
        max: maxVal,
        unit: pair.unit,
      });
    }
  }

  return issues;
}

/**
 * Build a sequentially safe write order for a canonical `set_unit_settings` WS batch:
 * - Writes `two_sensor_voc_enabled = true` before any `two_sensor_voc_*` numeric fields,
 * - Writes `max` before `min` when raising a pair (humidity, CO₂, temperature),
 *   and `min` before `max` when lowering a pair,
 * - Returns an empty list if offline, non-admin, or any dirty draft fails validation.
 */
export function buildOrderedSettingWrites(
  payload: Readonly<UnitSettingsPayload>,
  drafts: Readonly<Record<string, SettingDraftValue>>,
  applied: Readonly<Record<string, SettingDraftValue>> = {},
): readonly OrderedSettingWrite[] {
  if (
    !payload.found ||
    !payload.available ||
    payload.gateway_connected === false ||
    !payload.can_manage
  ) {
    return [];
  }
  const dirtyNumeric = _collectDirtyNumericFields(payload, drafts, applied);
  const dirtySwitches = _collectDirtySwitchFields(payload, drafts, applied);
  if (dirtyNumeric.size === 0 && dirtySwitches.size === 0) return [];
  if (validateSettingDrafts(payload, drafts, applied).length > 0) return [];

  const writes: OrderedSettingWrite[] = [];
  const emitted = new Set<string>();

  const pushNumeric = (key: string): void => {
    const entry = dirtyNumeric.get(key);
    if (!entry || emitted.has(key)) return;
    if (!isSettingFieldWritable(payload, entry.field, drafts, applied)) return;
    writes.push({
      key,
      entity_id: entry.field.entity_id,
      value: _normalizeZero(entry.value),
    });
    emitted.add(key);
  };

  const pushSwitch = (key: string): void => {
    const entry = dirtySwitches.get(key);
    if (!entry || emitted.has(key)) return;
    if (!isSwitchFieldWritable(payload, entry.field, applied)) return;
    writes.push({
      key,
      entity_id: entry.field.entity_id,
      value: entry.value,
    });
    emitted.add(key);
  };

  // Enabling 2-sensor VOC must precede any VOC sub-parameter writes.
  if (dirtySwitches.get(_VOC_ENABLED_KEY)?.value === true) {
    pushSwitch(_VOC_ENABLED_KEY);
  }

  for (const pair of _LEVEL_PAIRS) {
    const minEntry = dirtyNumeric.get(pair.minKey);
    const maxEntry = dirtyNumeric.get(pair.maxKey);
    if (minEntry && maxEntry) {
      const liveMin = _baselineSettingValue(minEntry.field, applied);
      const liveMax = _baselineSettingValue(maxEntry.field, applied);
      const writeMaxFirst =
        liveMax !== null &&
        (minEntry.value > liveMax ||
          (maxEntry.value > liveMax && (liveMin === null || maxEntry.value >= liveMin)));
      if (writeMaxFirst) {
        pushNumeric(pair.maxKey);
        pushNumeric(pair.minKey);
      } else {
        pushNumeric(pair.minKey);
        pushNumeric(pair.maxKey);
      }
    } else {
      pushNumeric(pair.minKey);
      pushNumeric(pair.maxKey);
    }
  }

  for (const key of dirtyNumeric.keys()) {
    if (key.startsWith(_VOC_PREFIX)) pushNumeric(key);
  }
  for (const key of dirtyNumeric.keys()) {
    pushNumeric(key);
  }
  for (const key of dirtySwitches.keys()) {
    pushSwitch(key);
  }

  return writes;
}

/** Build a prototype-safe ordered dictionary ready for `meltem_ventilation/set_unit_settings`. */
export function buildSettingsBatchPayload(
  writes: readonly OrderedSettingWrite[],
): Record<string, SettingDraftValue> {
  const settings: Record<string, SettingDraftValue> = {};
  for (const write of writes) {
    ownSet(settings, write.key, write.value);
  }
  return settings;
}

/** Convert a 0–100 % level step into approximate airflow in m³/h for a unit's max airflow. */
export function percentToApproxAirflow(pct: number | null, maxAirflow: number): number | null {
  const finitePct = _finiteOrNull(pct);
  if (finitePct === null || !Number.isFinite(maxAirflow) || maxAirflow <= 0) {
    return null;
  }
  return _normalizeZero(Math.round((_clamp(finitePct, 0, 100) / 100) * maxAirflow));
}

/** Build SVG coordinates for the piecewise humidity or CO₂ sensor control ramp. */
export function buildControlCurveGeometry(
  kind: CurveKind,
  startPoint: number | null,
  minPct: number | null,
  maxPct: number | null,
  liveValue: number | null,
  viewWidth = _CURVE_W,
  viewHeight = _CURVE_H,
): CurveSvgGeometry {
  const spec = ownGet(_CURVE_SPECS, kind) ?? _CURVE_SPECS.humidity;
  const width = Math.max(
    _CURVE_MIN_W,
    Math.round(Number.isFinite(viewWidth) ? viewWidth : _CURVE_W),
  );
  const height = Math.max(
    _CURVE_H,
    Math.round(Number.isFinite(viewHeight) ? viewHeight : _CURVE_H),
  );
  const padX = width < 300 ? 44 : _CURVE_PAD_X;
  const plotW = width - padX - padX;
  const plotH = height - _CURVE_PAD_TOP - _CURVE_PAD_BOTTOM;
  const domainSpan = spec.xDomainMax - spec.xDomainMin;

  const start = _finiteOrNull(startPoint) ?? spec.defaultStart;
  const lo = _clamp(_finiteOrNull(minPct) ?? 20, 0, 100);
  const hi = _clamp(_finiteOrNull(maxPct) ?? 80, lo, 100);

  const xOf = (v: number): number =>
    padX + ((_clamp(v, spec.xDomainMin, spec.xDomainMax) - spec.xDomainMin) / domainSpan) * plotW;
  const yOf = (pct: number): number => _CURVE_PAD_TOP + (1 - _clamp(pct, 0, 100) / 100) * plotH;

  const clampedRampEndVal = Math.max(
    start,
    Math.min(spec.xDomainMax - spec.rampMargin, start + spec.rampWidth),
  );
  const x0 = padX;
  const x1 = xOf(start);
  const x3 = width - padX;
  const xRampIdeal = xOf(clampedRampEndVal);
  const x2 = Math.min(x3, Math.max(x1 + _MIN_RAMP_PX, xRampIdeal));
  const rampEndVal =
    x2 === xRampIdeal
      ? clampedRampEndVal
      : Math.max(start, spec.xDomainMin + ((x2 - padX) / plotW) * domainSpan);

  const yMin = yOf(lo);
  const yMax = yOf(hi);
  const yBase = _CURVE_PAD_TOP + plotH;

  const linePath = `M${x0.toFixed(1)},${yMin.toFixed(1)} L${x1.toFixed(1)},${yMin.toFixed(1)} L${x2.toFixed(1)},${yMax.toFixed(1)} L${x3.toFixed(1)},${yMax.toFixed(1)}`;
  const areaPath = `${linePath} L${x3.toFixed(1)},${yBase.toFixed(1)} L${x0.toFixed(1)},${yBase.toFixed(1)} Z`;

  let liveX: number | null = null;
  let liveY: number | null = null;
  let liveActive = false;
  const finiteLive = _finiteOrNull(liveValue);
  if (finiteLive !== null) {
    liveX = xOf(finiteLive);
    let livePct = lo;
    if (finiteLive > start) {
      liveActive = true;
      if (liveX >= x2) {
        livePct = hi;
      } else if (liveX > x1) {
        const t = (liveX - x1) / (x2 - x1);
        livePct = lo + t * (hi - lo);
      }
    }
    liveY = yOf(livePct);
  }

  return {
    width,
    height,
    padLeft: padX,
    padRight: padX,
    padTop: _CURVE_PAD_TOP,
    padBottom: _CURVE_PAD_BOTTOM,
    xDomainMin: spec.xDomainMin,
    xDomainMax: spec.xDomainMax,
    rampEndVal,
    loPct: lo,
    hiPct: hi,
    xStart: x1,
    xRampEnd: x2,
    yMin,
    yMax,
    linePath,
    areaPath,
    liveX,
    liveY,
    liveActive,
  };
}
