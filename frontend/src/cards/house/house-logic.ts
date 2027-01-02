/**
 * Pure domain/presentation helpers for `custom:meltem-house-control-card`.
 */

import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { HouseCardI18nKey } from "../../generated/i18n/house.ts";
import type {
  AlertItemPayload,
  HouseOverviewPayload,
  HouseUnitSummaryPayload,
  VentilationConceptPayload,
  VentilationLevelReached,
} from "../../generated/ws_types.ts";
import {
  formatDecimal,
  formatInteger,
  formatPercent,
  isFiniteNumber,
  isGermanLang,
  ownGet,
  resolveIntlLocale,
} from "../../shared/format.ts";
import type { ChipToneOption, IconBadgeTone } from "../chrome.ts";
import {
  type CrossVentFavoriteRecord,
  convertBackendCrossVentFavorites,
  crossVentFavoritesStorageKey,
  type FavoritesStorageReadLike,
  loadLocalCrossVentFavorites,
} from "../cross_vent/cross-vent-favorites-codec.ts";
import {
  type CardTone,
  type ChipTone,
  DEFAULT_BALANCED_RETURN_AIRFLOW,
  interpolateTemplate,
  isAutomatedOperationMode,
  isSensorCapableUnit,
  isSensorControlledOperationMode,
  isTerminalWriteIssue,
  planSensorReturn,
  type SensorModeTarget,
} from "../shared.ts";

export interface HouseCardConfig {
  readonly type?: string;
  readonly show_header?: boolean;
  readonly cross_ventilation_path?: string;
  readonly room_navigation_enabled?: boolean;
  readonly compact_alerts?: boolean;
  readonly language?: string;
}

export type HouseQuickPresetId = "low" | "medium" | "high";
export type HousePresetId = HouseQuickPresetId | "off";
export type HouseProgramModeId = "interval" | "temperature_program" | "night_ventilation";
export type HouseToggleState = "all" | "partial" | "none";

export interface HouseQuickPresetSpec {
  readonly id: HouseQuickPresetId;
  readonly option: HouseQuickPresetId;
  readonly icon: string;
}

export interface HouseProgramModeSpec {
  readonly id: HouseProgramModeId;
  readonly icon: string;
}

export interface HouseEntityTarget {
  readonly entityId: string;
  readonly unitName: string;
}

export interface HouseAirflowTarget {
  readonly target: { readonly device_id: string | readonly string[] };
  readonly targetCount: number;
}

export interface HouseIntensiveState {
  readonly state: HouseToggleState;
  readonly activeCount: number;
  readonly onlineCapableCount: number;
  readonly configuredCapableCount: number;
  readonly allOnlineActive: boolean;
}

export interface HouseSensorState {
  readonly state: HouseToggleState;
  readonly activeCount: number;
  readonly onlineCapableCount: number;
  readonly configuredCapableCount: number;
  readonly allOnlineActive: boolean;
  readonly allUnitsCapable: boolean;
}

export interface HouseStatusPill {
  readonly label: string;
  readonly tone: ChipToneOption;
  readonly icon: string;
}

export interface HouseWriteStatusInfo {
  readonly kind: "pending" | "issue";
  readonly tone: ChipTone;
  readonly icon: string;
  readonly label: string;
  readonly tooltip: string;
}

export interface EffectiveHouseTotals {
  readonly complete: boolean;
  readonly partial: boolean;
  readonly supply: number | null;
  readonly extract: number | null;
  readonly balance: number | null;
  readonly reportingCount: number;
  readonly totalCount: number;
}

export type HouseCrossVentFavorite = CrossVentFavoriteRecord;

export type HouseCrossVentFavoriteBlockReason =
  "gateway_offline" | "missing_unit" | "offline" | "frost" | "capacity";

export interface HouseCrossVentFavoriteResolution {
  readonly canInvoke: boolean;
  readonly supplyDevices: readonly string[];
  readonly extractDevices: readonly string[];
  readonly participantCount: number;
  readonly blockReason?: HouseCrossVentFavoriteBlockReason | null;
}

export interface HouseCrossVentFavoritesSource {
  readonly favorites: readonly HouseCrossVentFavorite[];
  readonly fromBackend: boolean;
}

export type HouseStorageReadLike = FavoritesStorageReadLike;

export const HOUSE_QUICK_PRESETS: readonly [
  HouseQuickPresetSpec,
  HouseQuickPresetSpec,
  HouseQuickPresetSpec,
] = [
  { id: "low", option: "low", icon: "mdi:fan-speed-1" },
  { id: "medium", option: "medium", icon: "mdi:fan-speed-2" },
  { id: "high", option: "high", icon: "mdi:fan-speed-3" },
] as const;

export const HOUSE_PROGRAM_MODES: readonly [
  HouseProgramModeSpec,
  HouseProgramModeSpec,
  HouseProgramModeSpec,
] = [
  { id: "interval", icon: "mdi:timer-sync-outline" },
  { id: "temperature_program", icon: "mdi:thermometer-auto" },
  { id: "night_ventilation", icon: "mdi:weather-night" },
] as const;

export interface BalanceGaugeGeometry {
  readonly known: boolean;
  readonly direction: "negative" | "balanced" | "positive";
  readonly fillStartPct: number;
  readonly fillWidthPct: number;
  readonly deltaValue: string;
  readonly directionLabel: string;
}

export interface HouseAirflowCapacity {
  readonly maxTotalAirflow: number;
  readonly supplyPct: number | null;
  readonly extractPct: number | null;
  readonly supplyFillPct: number;
  readonly extractFillPct: number;
}

export interface HouseFilterSoonInfo {
  readonly count: number;
  readonly minDays: number;
  readonly label: string;
  readonly tooltip: string;
  readonly navigationPath: string;
}

export type DinStageKey = "fl" | "rl" | "nl" | "il";
export type DinConfirmAction = `din_${DinStageKey}`;
export type HouseConfirmAction = "all_off" | "intensive_partial" | DinConfirmAction;
export type RoomAirChangeBand = "off" | "low" | "reduced" | "nominal" | "high";

export const DIN_STAGE_HEADROOM_FACTOR = 1.05;

export interface DinCoverageSummary {
  readonly basis: "nominal" | "fl" | null;
  readonly rawPct: number | null;
  readonly label: string | null;
  readonly progressValue: number | null;
  readonly progressMax: number;
}

export interface DinTargetStage {
  readonly key: DinStageKey;
  readonly code: "FL" | "RL" | "NL" | "IL";
  readonly level: Exclude<VentilationLevelReached, "below_moisture_protection">;
  readonly label: string;
  readonly description: string;
  readonly airflowM3h: number;
  readonly formattedAirflow: string;
  readonly isCurrent: boolean;
  readonly isReached: boolean;
}

export interface DinStageApplyPlan {
  readonly perUnitM3h: number;
  readonly totalM3h: number;
  readonly targetCount: number;
  readonly configuredCount: number;
  readonly partial: boolean;
  readonly reachesTarget: boolean;
  readonly capped: boolean;
}

export interface DinRoomAirChangeItem {
  readonly key: string;
  readonly name: string;
  readonly rate: number;
  readonly band: RoomAirChangeBand;
  readonly formattedRate: string;
  readonly label: string;
  readonly navigationPath: string;
  readonly entityId: string | null;
}

export interface DinHouseAirChangeSummary {
  readonly label: string;
  readonly tooltip: string | null;
}

export interface DinLevelDisplay {
  readonly tone: ChipTone;
  readonly label: string;
  readonly icon: string;
  readonly muted: boolean;
}

const _DEFAULT_HOUSE_AIRFLOW_CAP = 100;
const _DIN_MIN_OPERATING_AIRFLOW = 10;
const _DIN_MIN_OPERATING_AIRFLOW_S = 15;
const _M_WRG_S_MAX_AIRFLOW = 97;
const _HOUSE_FILTER_SOON_DAYS = 30;
const _MAINTENANCE_VIEW_PATH = "maintenance";
const _MIN_BALANCE_GAUGE_SCALE = 40;
const _MIN_BALANCE_FILL_PCT = 6;
const _MAX_BALANCE_FILL_PCT = 50;
const _MIN_CAPACITY_FILL_PCT = 3;

const _ALERT_SEVERITY_RANK: Readonly<Record<AlertItemPayload["severity"], number>> = {
  error: 0,
  warning: 1,
  info: 2,
};

export type HouseLabels = Readonly<Record<HouseCardI18nKey, string>>;
export type CommonLabels = Readonly<Record<CommonUiI18nKey, string>>;

function _cleanId(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function _sanitizeCount(value: number): number {
  return isFiniteNumber(value) ? Math.max(0, Math.round(value)) : 0;
}

function _positiveRoundedInt(value: number): number | null {
  if (!isFiniteNumber(value)) return null;
  const rounded = Math.round(value);
  return rounded > 0 ? rounded : null;
}

function _isIntensiveCapableUnit(
  unit: Pick<HouseUnitSummaryPayload, "intensive_entity_id">,
): boolean {
  return _cleanId(unit.intensive_entity_id) !== null;
}

function _isUnitCapableOfProgramMode(
  unit: Readonly<HouseUnitSummaryPayload>,
  mode: HouseProgramModeId,
): boolean {
  return (
    _cleanId(unit.operation_mode_entity_id) !== null &&
    Array.isArray(unit.operation_mode_options) &&
    unit.operation_mode_options.includes(mode)
  );
}

function _isHouseQuickPresetId(value: string | null | undefined): value is HouseQuickPresetId {
  return value === "low" || value === "medium" || value === "high";
}

function _isUnitZeroOrOff(unit: Readonly<HouseUnitSummaryPayload>): boolean {
  return (
    unit.operation_mode === "off" || (unit.supply_air_flow === 0 && unit.extract_air_flow === 0)
  );
}

function _isUnitOneSided(unit: Readonly<HouseUnitSummaryPayload>): boolean {
  return (
    (isFiniteNumber(unit.supply_air_flow) &&
      unit.supply_air_flow > 0 &&
      unit.extract_air_flow === 0) ||
    (isFiniteNumber(unit.extract_air_flow) &&
      unit.extract_air_flow > 0 &&
      unit.supply_air_flow === 0)
  );
}

function _isUnitRunningQuickPreset(
  unit: Readonly<HouseUnitSummaryPayload>,
  preset: HouseQuickPresetId,
): boolean {
  return (
    unit.preset_mode === preset &&
    unit.intensive_active !== true &&
    unit.operation_mode !== "unbalanced" &&
    !isAutomatedOperationMode(unit.operation_mode) &&
    !_isUnitZeroOrOff(unit) &&
    !_isUnitOneSided(unit)
  );
}

function _hasCompleteFlowTotals(
  data: Readonly<HouseOverviewPayload>,
): data is Readonly<HouseOverviewPayload> & {
  readonly total_supply_air_flow: number;
  readonly total_extract_air_flow: number;
} {
  return (
    data.totals_complete &&
    isFiniteNumber(data.total_supply_air_flow) &&
    isFiniteNumber(data.total_extract_air_flow)
  );
}

/** Return the sanitized whole-house maximum airflow cap (`>= 1`, fallback `100`). */
export function resolveHouseAirflowCap(data: Readonly<HouseOverviewPayload>): number {
  return _positiveRoundedInt(data.max_common_airflow) ?? _DEFAULT_HOUSE_AIRFLOW_CAP;
}

/** Return the localized preset button title for a whole-house preset or All Off. */
export function housePresetLabel(
  id: HousePresetId,
  labels: HouseLabels,
  common: CommonLabels,
): string {
  switch (id) {
    case "off":
      return labels.preset_all_off;
    case "low":
      return common.preset_low;
    case "medium":
      return common.preset_medium;
    case "high":
      return common.preset_high;
  }
}

/** Return the localized label for a whole-house local program mode. */
export function houseProgramModeLabel(id: HouseProgramModeId, common: CommonLabels): string {
  switch (id) {
    case "interval":
      return common.mode_interval;
    case "temperature_program":
      return common.mode_temperature_program;
    case "night_ventilation":
      return common.mode_night_ventilation;
  }
}

/** Return true when at least one configured unit exposes an `intensive` switch entity. */
export function hasIntensiveCapableUnits(data: Readonly<HouseOverviewPayload>): boolean {
  return data.units.some(_isIntensiveCapableUnit);
}

/** Return true when at least one configured unit supports automatic sensor control. */
export function hasSensorCapableUnits(data: Readonly<HouseOverviewPayload>): boolean {
  return data.units.some((u) => isSensorCapableUnit(u));
}

/** Return true when at least one configured unit supports the given local program mode. */
export function hasProgramModeCapableUnits(
  data: Readonly<HouseOverviewPayload>,
  mode: HouseProgramModeId,
): boolean {
  return data.units.some((u) => _isUnitCapableOfProgramMode(u, mode));
}

interface CapabilityToggleSummary {
  readonly state: HouseToggleState;
  readonly activeCount: number;
  readonly onlineCapableCount: number;
  readonly configuredCapableCount: number;
  readonly allOnlineActive: boolean;
}

function _computeCapabilityToggleState<T extends { readonly available: boolean }>(
  units: readonly T[],
  isCapable: (unit: T) => boolean,
  isActive: (unit: T) => boolean,
): CapabilityToggleSummary {
  let configuredCapableCount = 0;
  let onlineCapableCount = 0;
  let activeCount = 0;
  for (const unit of units) {
    if (!isCapable(unit)) continue;
    configuredCapableCount += 1;
    if (!unit.available) continue;
    onlineCapableCount += 1;
    if (isActive(unit)) {
      activeCount += 1;
    }
  }
  const allOnlineActive = onlineCapableCount > 0 && activeCount === onlineCapableCount;
  const allConfiguredOnline = onlineCapableCount === configuredCapableCount;
  const state: HouseToggleState =
    activeCount === 0 ? "none" : allOnlineActive && allConfiguredOnline ? "all" : "partial";
  return {
    state,
    activeCount,
    onlineCapableCount,
    configuredCapableCount,
    allOnlineActive,
  };
}

/**
 * Collect online sensor-capable unit `operation_mode` targets, skipping units
 * that are already running any active sensor-driven control mode
 * (`humidity_control`, `co2_control`, `automatic`).
 */
export function collectSensorModeTargets(data: Readonly<HouseOverviewPayload>): SensorModeTarget[] {
  if (data.gateway_connected === false) {
    return [];
  }
  return planSensorReturn(data.units, DEFAULT_BALANCED_RETURN_AIRFLOW).sensorTargets;
}

/** Compute whole-house sensor control state (`all`, `partial`, `none`) across sensor-capable units. */
export function computeHouseSensorState(data: Readonly<HouseOverviewPayload>): HouseSensorState {
  const summary = _computeCapabilityToggleState(
    data.units,
    (u) => isSensorCapableUnit(u),
    (u) => isSensorControlledOperationMode(u.operation_mode),
  );
  const configuredCount = _sanitizeCount(data.configured_unit_count);
  return {
    ...summary,
    allUnitsCapable: configuredCount > 0 && summary.configuredCapableCount === configuredCount,
  };
}

/** Compute whole-house state (`all`, `partial`, `none`) for one local program mode across capable units. */
export function computeHouseProgramModeState(
  data: Readonly<HouseOverviewPayload>,
  mode: HouseProgramModeId,
): HouseSensorState {
  const summary = _computeCapabilityToggleState(
    data.units,
    (u) => _isUnitCapableOfProgramMode(u, mode),
    (u) => u.operation_mode === mode,
  );
  const configuredCount = _sanitizeCount(data.configured_unit_count);
  return {
    ...summary,
    allUnitsCapable: configuredCount > 0 && summary.configuredCapableCount === configuredCount,
  };
}

/**
 * Collect online capable unit `operation_mode` targets for a local program mode,
 * skipping units already running that mode to protect the 868.3 MHz RF / Modbus bus.
 */
export function collectProgramModeTargets(
  data: Readonly<HouseOverviewPayload>,
  mode: HouseProgramModeId,
): HouseEntityTarget[] {
  if (data.gateway_connected === false) {
    return [];
  }
  const targets: HouseEntityTarget[] = [];
  for (const unit of data.units) {
    if (!unit.available || !_isUnitCapableOfProgramMode(unit, mode)) continue;
    if (unit.operation_mode === mode) continue;
    const entityId = _cleanId(unit.operation_mode_entity_id);
    if (!entityId) continue;
    targets.push({ entityId, unitName: unit.name });
  }
  return targets;
}

/**
 * Collect available unit `preset_mode` targets (skipping offline units and
 * disconnected gateways). When `targetPreset` is provided, skips units already
 * actively running that quick preset to protect the 868.3 MHz RF / Modbus bus.
 */
export function collectPresetModeTargets(
  data: Readonly<HouseOverviewPayload>,
  targetPreset?: HouseQuickPresetId,
): HouseEntityTarget[] {
  if (data.gateway_connected === false) {
    return [];
  }
  const targets: HouseEntityTarget[] = [];
  for (const unit of data.units) {
    if (!unit.available) continue;
    const entityId = _cleanId(unit.preset_mode_entity_id);
    if (!entityId) continue;
    if (targetPreset !== undefined && _isUnitRunningQuickPreset(unit, targetPreset)) {
      continue;
    }
    targets.push({ entityId, unitName: unit.name });
  }
  return targets;
}

/**
 * Collect available unit `intensive` switch targets.
 * Skips units whose known `intensive_active` state already matches `activate`
 * so bulk toggles do not issue redundant Modbus writes (unknown `null` states
 * remain targeted).
 */
export function collectIntensiveTargets(
  data: Readonly<HouseOverviewPayload>,
  activate: boolean,
): HouseEntityTarget[] {
  if (data.gateway_connected === false) {
    return [];
  }
  const targets: HouseEntityTarget[] = [];
  for (const unit of data.units) {
    if (!unit.available) continue;
    const entityId = _cleanId(unit.intensive_entity_id);
    if (!entityId) continue;
    if (unit.intensive_active === activate) continue;
    targets.push({ entityId, unitName: unit.name });
  }
  return targets;
}

/**
 * Resolve the safest service target for `meltem_ventilation.set_airflow`.
 *
 * - Returns `null` when the gateway is offline or zero units are available.
 * - During a partial outage, targets only the online unit `device_id`s (never
 *   falling back to `gateway_device_id`) so offline units do not abort
 *   sequential writes mid-batch.
 * - When all configured units are online, targets `gateway_device_id` (falling
 *   back to online unit `device_id`s if `gateway_device_id` is absent).
 */
export function resolveHouseAirflowTarget(
  data: Readonly<HouseOverviewPayload>,
): HouseAirflowTarget | null {
  const configuredCount = _sanitizeCount(data.configured_unit_count);
  const availableCount = Math.min(configuredCount, _sanitizeCount(data.available_unit_count));
  if (data.gateway_connected === false || availableCount <= 0) {
    return null;
  }

  const onlineDeviceIds: string[] = [];
  let hasOfflineUnit = false;
  for (const unit of data.units) {
    if (!unit.available) {
      hasOfflineUnit = true;
      continue;
    }
    const deviceId = _cleanId(unit.device_id);
    if (deviceId) {
      onlineDeviceIds.push(deviceId);
    }
  }

  if (hasOfflineUnit || availableCount < configuredCount) {
    if (onlineDeviceIds.length === 0) {
      return null;
    }
    return {
      target: { device_id: onlineDeviceIds },
      targetCount: onlineDeviceIds.length,
    };
  }

  const gatewayDeviceId = _cleanId(data.gateway_device_id);
  if (gatewayDeviceId) {
    return {
      target: { device_id: gatewayDeviceId },
      targetCount: availableCount,
    };
  }
  if (onlineDeviceIds.length > 0) {
    return {
      target: { device_id: onlineDeviceIds },
      targetCount: onlineDeviceIds.length,
    };
  }
  return null;
}

/** Return true when at least one available unit currently has intensive active. */
export function hasAnyHouseIntensive(data: Readonly<HouseOverviewPayload>): boolean {
  return data.units.some((u) => u.available && u.intensive_active === true);
}

/** Compute whole-house intensive state (`all`, `partial`, `none`) and online/configured counts. */
export function computeHouseIntensiveState(
  data: Readonly<HouseOverviewPayload>,
): HouseIntensiveState {
  const { state, activeCount, onlineCapableCount, configuredCapableCount, allOnlineActive } =
    _computeCapabilityToggleState(
      data.units,
      _isIntensiveCapableUnit,
      (u) => u.intensive_active === true,
    );
  return { state, activeCount, onlineCapableCount, configuredCapableCount, allOnlineActive };
}

/**
 * Determine if all configured units are online and share a single Meltem quick
 * preset (`low` / `medium` / `high`) or are all turned off (`off`).
 */
export function computeActiveHousePreset(
  data: Readonly<HouseOverviewPayload>,
): HousePresetId | null {
  const configuredCount = _sanitizeCount(data.configured_unit_count);
  if (data.gateway_connected === false || configuredCount <= 0) {
    return null;
  }
  if (data.units.length === 0) {
    if (
      !data.active_cross_ventilation.active &&
      _hasCompleteFlowTotals(data) &&
      _sanitizeCount(data.available_unit_count) === configuredCount &&
      data.total_supply_air_flow === 0 &&
      data.total_extract_air_flow === 0
    ) {
      return "off";
    }
    return null;
  }

  // Require all configured units to be online before declaring a unanimous house preset.
  const availableUnits = data.units.filter((u) => u.available);
  if (availableUnits.length < configuredCount || availableUnits.length < data.units.length) {
    return null;
  }

  const allOff = availableUnits.every(
    (u) =>
      u.intensive_active !== true &&
      !isAutomatedOperationMode(u.operation_mode) &&
      _isUnitZeroOrOff(u),
  );
  if (allOff) {
    return "off";
  }

  const firstPreset = availableUnits[0].preset_mode;
  if (
    _isHouseQuickPresetId(firstPreset) &&
    availableUnits.every((u) => _isUnitRunningQuickPreset(u, firstPreset))
  ) {
    return firstPreset;
  }
  return null;
}

/** Return true when at least one configured unit is genuinely offline (unavailable and not initializing). */
export function hasGenuinelyOfflineHouseUnit(data: Readonly<HouseOverviewPayload>): boolean {
  return data.units.some((u) => !u.available && !u.initializing);
}

/**
 * Return true when the house is in calm startup warmup: gateway is not
 * disconnected, `data.initializing` is true, and zero units are genuinely offline.
 */
export function isHouseInitializingCalmly(data: Readonly<HouseOverviewPayload>): boolean {
  return (
    data.gateway_connected !== false &&
    data.initializing === true &&
    !hasGenuinelyOfflineHouseUnit(data)
  );
}

/**
 * Return true when incomplete airflow totals are solely caused by units still
 * initializing (never masking a gateway disconnect or a non-initializing unit
 * missing airflow readings).
 */
export function areMissingTotalsInitializingOnly(data: Readonly<HouseOverviewPayload>): boolean {
  if (!isHouseInitializingCalmly(data)) return false;
  const initializingUnits = data.units.filter((u) => u.initializing);
  if (initializingUnits.length === 0) return false;
  for (const unit of data.units) {
    const missingFlow =
      !unit.available ||
      !isFiniteNumber(unit.supply_air_flow) ||
      !isFiniteNumber(unit.extract_air_flow);
    if (missingFlow && !unit.initializing) {
      return false;
    }
  }
  if (data.unknown_units.length > 0) {
    const initIds = new Set<string>();
    for (const unit of initializingUnits) {
      initIds.add(unit.name);
      initIds.add(unit.key);
    }
    if (!data.unknown_units.every((name) => initIds.has(name))) {
      return false;
    }
  }
  return true;
}

/** Compute the semantic card state tone for `<ha-card>`. */
export function computeHouseCardTone(data: Readonly<HouseOverviewPayload>): CardTone {
  const configuredCount = _sanitizeCount(data.configured_unit_count);
  const availableCount = Math.min(configuredCount, _sanitizeCount(data.available_unit_count));
  const calmInit = isHouseInitializingCalmly(data);
  if (
    data.gateway_connected === false ||
    (!calmInit && configuredCount > 0 && availableCount === 0) ||
    data.alerts.some((a) => a.severity === "error")
  ) {
    return "red";
  }
  const incompleteNeedsWarn =
    !_hasCompleteFlowTotals(data) && !areMissingTotalsInitializingOnly(data);
  if (
    data.alerts.some((a) => a.severity === "warning") ||
    (!calmInit && availableCount < configuredCount) ||
    _sanitizeCount(data.write_issue_unit_count) > 0 ||
    incompleteNeedsWarn ||
    hasAnyHouseIntensive(data)
  ) {
    return "amber";
  }
  if (data.active_cross_ventilation.active) {
    return "blue";
  }
  if (
    (calmInit && (availableCount < configuredCount || !_hasCompleteFlowTotals(data))) ||
    (data.total_supply_air_flow === 0 &&
      data.total_extract_air_flow === 0 &&
      !data.units.some((u) => u.available && isAutomatedOperationMode(u.operation_mode)))
  ) {
    return "grey";
  }
  return "green";
}

/** Compute the circular Material 3 header icon-badge tone from live house status. */
export function computeHouseIconBadgeTone(data: Readonly<HouseOverviewPayload>): IconBadgeTone {
  const configuredCount = _sanitizeCount(data.configured_unit_count);
  const availableCount = Math.min(configuredCount, _sanitizeCount(data.available_unit_count));
  const calmInit = isHouseInitializingCalmly(data);
  if (
    data.gateway_connected === false ||
    (!calmInit && configuredCount > 0 && availableCount === 0) ||
    data.alerts.some((a) => a.severity === "error")
  ) {
    return "error";
  }
  const incompleteNeedsWarn =
    !_hasCompleteFlowTotals(data) && !areMissingTotalsInitializingOnly(data);
  if (
    data.alerts.some((a) => a.severity === "warning") ||
    (!calmInit && availableCount < configuredCount) ||
    _sanitizeCount(data.write_issue_unit_count) > 0 ||
    incompleteNeedsWarn
  ) {
    return "warn";
  }
  if (hasAnyHouseIntensive(data)) {
    return "intensive";
  }
  if (data.active_cross_ventilation.active) {
    return "info";
  }
  if (
    (calmInit && (availableCount < configuredCount || !_hasCompleteFlowTotals(data))) ||
    (data.total_supply_air_flow === 0 &&
      data.total_extract_air_flow === 0 &&
      !data.units.some((u) => u.available && isAutomatedOperationMode(u.operation_mode)))
  ) {
    return "off";
  }
  return "primary";
}

/** Compute the gateway/unit availability badge in the header (softened when healthy). */
export function computeHouseStatusPill(
  data: Readonly<HouseOverviewPayload>,
  labels: HouseLabels,
  common: CommonLabels,
): HouseStatusPill {
  if (data.gateway_connected === false) {
    return { label: common.gateway_offline, tone: "error", icon: "mdi:lan-disconnect" };
  }
  const total = _sanitizeCount(data.configured_unit_count);
  const available = Math.min(total, _sanitizeCount(data.available_unit_count));
  if (isHouseInitializingCalmly(data) && available < total) {
    const readyLabel = interpolateTemplate(labels.units_ready, { available, total });
    return { label: readyLabel, tone: "muted", icon: "mdi:progress-clock" };
  }
  const label = interpolateTemplate(labels.units_online, { available, total });
  if (total > 0 && available === 0) {
    return { label, tone: "error", icon: "mdi:alert-circle-outline" };
  }
  if (available < total) {
    return { label, tone: "warn", icon: "mdi:alert-outline" };
  }
  return { label, tone: "subtle", icon: "mdi:check-circle-outline" };
}

/** Compute aggregate write-confirmation badge from backend pending/issue counts. */
export function computeHouseWriteStatus(
  data: Readonly<HouseOverviewPayload>,
  labels: HouseLabels,
): HouseWriteStatusInfo | null {
  const issueCount = _sanitizeCount(data.write_issue_unit_count);
  if (issueCount > 0) {
    let hasFailed = false;
    const issueDetails: string[] = [];
    for (const unit of data.units) {
      if (!isTerminalWriteIssue(unit.write_status)) continue;
      if (unit.write_status === "failed") {
        hasFailed = true;
      }
      const detail = _cleanId(unit.write_status_detail);
      issueDetails.push(detail ? `${unit.name}: ${detail}` : unit.name);
    }
    return {
      kind: "issue",
      tone: hasFailed ? "error" : "warn",
      icon: hasFailed ? "mdi:alert-circle-outline" : "mdi:alert-outline",
      label: (issueCount === 1
        ? labels.write_issue_units_one
        : labels.write_issue_units
      ).replaceAll("{count}", String(issueCount)),
      tooltip: issueDetails.length > 0 ? issueDetails.join(" · ") : labels.write_issue_tooltip,
    };
  }
  const pendingCount = _sanitizeCount(data.pending_unit_count);
  if (pendingCount > 0) {
    return {
      kind: "pending",
      tone: "info",
      icon: "mdi:progress-clock",
      label: (pendingCount === 1
        ? labels.write_pending_units_one
        : labels.write_pending_units
      ).replaceAll("{count}", String(pendingCount)),
      tooltip: labels.write_pending_tooltip,
    };
  }
  return null;
}

/** Sort alerts by severity (errors first, then warnings, then info) without mutating input. */
export function sortHouseAlerts(alerts: readonly AlertItemPayload[]): AlertItemPayload[] {
  return [...alerts].sort(
    (a, b) =>
      (ownGet(_ALERT_SEVERITY_RANK, a.severity) ?? 3) -
      (ownGet(_ALERT_SEVERITY_RANK, b.severity) ?? 3),
  );
}

/**
 * Deduplicate repeated `unit_frost` alerts across multiple rooms into a single
 * consolidated frost-protection warning banner while keeping single-room frost
 * alerts untouched.
 */
export function deduplicateHouseFrostAlerts(
  alerts: readonly AlertItemPayload[],
  units: readonly HouseUnitSummaryPayload[],
  lang: string,
): AlertItemPayload[] {
  const frostAlerts = alerts.filter((alert) => alert.code === "unit_frost");
  if (frostAlerts.length <= 1) {
    return [...alerts];
  }
  const unitNameByKey = new Map<string, string>();
  for (const unit of units) {
    unitNameByKey.set(unit.key, unit.name);
  }
  const roomNames: string[] = [];
  const seenRooms = new Set<string>();
  let firstDetail = "";
  let firstEntityId: string | null = null;
  for (const alert of frostAlerts) {
    if (!firstDetail && alert.detail.trim()) {
      firstDetail = alert.detail.trim();
    }
    if (!firstEntityId && alert.entity_id) {
      firstEntityId = alert.entity_id;
    }
    const resolvedName =
      (alert.unit_key ? unitNameByKey.get(alert.unit_key) : undefined) ??
      (alert.title.includes(":") ? alert.title.split(":")[0]?.trim() : "");
    if (resolvedName && !seenRooms.has(resolvedName)) {
      seenRooms.add(resolvedName);
      roomNames.push(resolvedName);
    }
  }
  if (roomNames.length <= 1) {
    let keptFrost = false;
    return alerts.filter((alert) => {
      if (alert.code !== "unit_frost") return true;
      if (keptFrost) return false;
      keptFrost = true;
      return true;
    });
  }
  const de = isGermanLang(lang);
  const groupedTitle = de
    ? `Frostschutz aktiv (${roomNames.length} Räume)`
    : `Frost protection active (${roomNames.length} rooms)`;
  const roomsList = roomNames.join(", ");
  const groupedDetail = firstDetail ? `${roomsList} — ${firstDetail}` : roomsList;
  const groupedAlert: AlertItemPayload = {
    code: "unit_frost",
    severity: frostAlerts.some((a) => a.severity === "error") ? "error" : "warning",
    unit_key: null,
    title: groupedTitle,
    detail: groupedDetail,
    entity_id: firstEntityId,
    navigation_path: null,
  };
  let inserted = false;
  const out: AlertItemPayload[] = [];
  for (const alert of alerts) {
    if (alert.code === "unit_frost") {
      if (!inserted) {
        out.push(groupedAlert);
        inserted = true;
      }
      continue;
    }
    out.push(alert);
  }
  return out;
}

/**
 * Compute effective whole-house flow totals, falling back to summing reporting
 * online units during partial outages/startup instead of blanking everything to `—`.
 */
export function computeEffectiveHouseTotals(
  data: Readonly<HouseOverviewPayload>,
): EffectiveHouseTotals {
  const configuredCount = _sanitizeCount(data.configured_unit_count);
  const totalCount = Math.max(configuredCount, data.units.length);
  if (data.totals_complete) {
    const supply = isFiniteNumber(data.total_supply_air_flow) ? data.total_supply_air_flow : null;
    const extract = isFiniteNumber(data.total_extract_air_flow)
      ? data.total_extract_air_flow
      : null;
    const balance = isFiniteNumber(data.total_airflow_balance) ? data.total_airflow_balance : null;
    const complete = supply !== null && extract !== null && balance !== null;
    return {
      complete,
      partial: false,
      supply,
      extract,
      balance,
      reportingCount: complete ? totalCount : 0,
      totalCount,
    };
  }

  let supplySum = 0;
  let extractSum = 0;
  let supplyCount = 0;
  let extractCount = 0;
  for (const unit of data.units) {
    if (!unit.available) continue;
    if (isFiniteNumber(unit.supply_air_flow)) {
      supplySum += Math.max(0, unit.supply_air_flow);
      supplyCount += 1;
    }
    if (isFiniteNumber(unit.extract_air_flow)) {
      extractSum += Math.max(0, unit.extract_air_flow);
      extractCount += 1;
    }
  }
  const reportingCount = Math.max(supplyCount, extractCount);
  if (reportingCount > 0 && totalCount > 0) {
    const supply = supplyCount > 0 ? supplySum : null;
    const extract = extractCount > 0 ? extractSum : null;
    const balance = supply !== null && extract !== null ? supply - extract : null;
    return {
      complete: false,
      partial: true,
      supply,
      extract,
      balance,
      reportingCount,
      totalCount,
    };
  }

  return {
    complete: false,
    partial: false,
    supply: null,
    extract: null,
    balance: null,
    reportingCount: 0,
    totalCount,
  };
}

/** Compute total house airflow capacity and supply/extract utilization percentages from configured units. */
export function computeHouseAirflowCapacity(
  data: Readonly<HouseOverviewPayload>,
): HouseAirflowCapacity {
  let maxTotalAirflow = 0;
  for (const unit of data.units) {
    const cap = _positiveRoundedInt(unit.max_airflow);
    if (cap !== null) {
      maxTotalAirflow += cap;
    }
  }
  if (!data.totals_complete || maxTotalAirflow <= 0) {
    return {
      maxTotalAirflow,
      supplyPct: null,
      extractPct: null,
      supplyFillPct: 0,
      extractFillPct: 0,
    };
  }
  const calc = (flow: number | null): { readonly pct: number | null; readonly fillPct: number } => {
    if (!isFiniteNumber(flow)) {
      return { pct: null, fillPct: 0 };
    }
    const clampedFlow = Math.max(0, flow);
    const pct = Math.min(100, Math.round((clampedFlow / maxTotalAirflow) * 100));
    const fillPct = clampedFlow <= 0 ? 0 : Math.min(100, Math.max(_MIN_CAPACITY_FILL_PCT, pct));
    return { pct, fillPct };
  };
  const supply = calc(data.total_supply_air_flow);
  const extract = calc(data.total_extract_air_flow);
  return {
    maxTotalAirflow,
    supplyPct: supply.pct,
    extractPct: extract.pct,
    supplyFillPct: supply.fillPct,
    extractFillPct: extract.fillPct,
  };
}

/**
 * Summarize units whose filter change is due soon (`<= 30 d`) without yet being
 * overdue (`filter_change_due === true`, which already produces a full alert row).
 * Always targets the Maintenance view when dashboard navigation is enabled.
 */
export function computeHouseFilterSoon(
  data: Readonly<HouseOverviewPayload>,
  labels: HouseLabels,
  common: CommonLabels,
  lang: string,
): HouseFilterSoonInfo | null {
  const soonUnits = data.units.filter(
    (u): u is HouseUnitSummaryPayload & { readonly days_until_filter_change: number } =>
      u.filter_change_due !== true &&
      isFiniteNumber(u.days_until_filter_change) &&
      u.days_until_filter_change <= _HOUSE_FILTER_SOON_DAYS,
  );
  if (soonUnits.length === 0) {
    return null;
  }
  const locale = resolveIntlLocale(lang);
  soonUnits.sort(
    (a, b) =>
      a.days_until_filter_change - b.days_until_filter_change ||
      a.name.localeCompare(b.name, locale),
  );
  const minDays = Math.max(0, Math.round(soonUnits[0].days_until_filter_change));
  const label =
    soonUnits.length === 1
      ? common.filter_days.replaceAll("{days}", String(minDays))
      : labels.filter_soon_multi.replaceAll("{count}", String(soonUnits.length));
  const de = isGermanLang(lang);
  const details = soonUnits
    .map((u) => {
      const days = Math.max(0, Math.round(u.days_until_filter_change));
      return de ? `${u.name} (${days}\u00a0T.)` : `${u.name} (${days}\u00a0d)`;
    })
    .join(", ");
  const tooltip = labels.filter_soon_tooltip.replaceAll("{details}", details);
  return {
    count: soonUnits.length,
    minDays,
    label,
    tooltip,
    navigationPath: _MAINTENANCE_VIEW_PATH,
  };
}

/** Compute centered bidirectional gauge geometry for house airflow balance (supports partial totals). */
export function computeBalanceGauge(
  data: Readonly<HouseOverviewPayload>,
  labels: HouseLabels,
  common: CommonLabels,
): BalanceGaugeGeometry {
  const totals = computeEffectiveHouseTotals(data);
  if (totals.balance === null) {
    const unknownLabel = areMissingTotalsInitializingOnly(data)
      ? labels.totals_initializing
      : labels.totals_incomplete;
    return {
      known: false,
      direction: "balanced",
      fillStartPct: 50,
      fillWidthPct: 0,
      deltaValue: unknownLabel,
      directionLabel: unknownLabel,
    };
  }
  const delta = Math.round(totals.balance);
  if (delta === 0) {
    return {
      known: true,
      direction: "balanced",
      fillStartPct: 50,
      fillWidthPct: 0,
      deltaValue: "0",
      directionLabel: common.balanced,
    };
  }
  const safeSupply = totals.supply !== null ? Math.max(0, totals.supply) : 0;
  const safeExtract = totals.extract !== null ? Math.max(0, totals.extract) : 0;
  const scale = Math.max(
    _MIN_BALANCE_GAUGE_SCALE,
    Math.abs(delta),
    Math.round((safeSupply + safeExtract) / 2),
  );
  const ratio = Math.min(1, Math.abs(delta) / scale);
  const widthPct = Math.min(
    _MAX_BALANCE_FILL_PCT,
    Math.max(_MIN_BALANCE_FILL_PCT, Math.round(ratio * _MAX_BALANCE_FILL_PCT)),
  );

  if (delta > 0) {
    return {
      known: true,
      direction: "positive",
      fillStartPct: 50 - widthPct,
      fillWidthPct: widthPct,
      deltaValue: `+${delta}`,
      directionLabel: labels.balance_positive,
    };
  }
  return {
    known: true,
    direction: "negative",
    fillStartPct: 50,
    fillWidthPct: widthPct,
    deltaValue: `−${Math.abs(delta)}`,
    directionLabel: labels.balance_negative,
  };
}

/** Estimate an initial non-zero value (`1..cap`) for the expandable whole-house custom airflow sliders. */
export function defaultHouseCustomAirflow(data: Readonly<HouseOverviewPayload>): number {
  const cap = resolveHouseAirflowCap(data);
  const totals = computeEffectiveHouseTotals(data);
  const divisor = totals.complete
    ? _sanitizeCount(data.configured_unit_count)
    : totals.reportingCount;
  if (totals.supply !== null && totals.extract !== null && divisor > 0) {
    const supply = Math.max(0, totals.supply);
    const extract = Math.max(0, totals.extract);
    const avg = Math.round((supply + extract) / (2 * divisor));
    if (avg > 0) {
      return Math.min(cap, avg);
    }
  }
  return Math.min(cap, Math.max(1, DEFAULT_BALANCED_RETURN_AIRFLOW));
}

/** Return the per-entry `localStorage` key shared with Cross-Ventilation Studio favorites. */
export function houseCrossVentFavoritesStorageKey(entryId: string | null | undefined): string {
  return crossVentFavoritesStorageKey(entryId);
}

/**
 * Read and sanitize browser-local fallback cross-ventilation favorites from
 * `localStorage` when backend `saved_favorites` are absent.
 */
export function loadHouseCrossVentFavorites(
  entryId: string | null | undefined,
  storage?: HouseStorageReadLike | null,
): HouseCrossVentFavorite[] {
  return loadLocalCrossVentFavorites(entryId, storage);
}

/**
 * Resolve saved cross-ventilation favorites for House Card, preferring Home
 * Assistant backend `payload.saved_favorites` and falling back to browser
 * `localStorage` only when `saved_favorites` is undefined.
 */
export function resolveHouseCrossVentFavorites(
  data: Readonly<HouseOverviewPayload>,
  storage?: HouseStorageReadLike | null,
): HouseCrossVentFavoritesSource {
  if (Array.isArray(data.saved_favorites)) {
    return {
      favorites: convertBackendCrossVentFavorites(data.saved_favorites),
      fromBackend: true,
    };
  }
  return {
    favorites: loadLocalCrossVentFavorites(data.entry_id, storage),
    fromBackend: false,
  };
}

function _matchHouseUnitRef(unit: Readonly<HouseUnitSummaryPayload>, ref: string): boolean {
  const cleaned = ref.trim();
  if (!cleaned) return false;
  if (unit.device_id && unit.device_id === cleaned) return true;
  const lowered = cleaned.toLowerCase();
  return unit.key.toLowerCase() === lowered || unit.name.toLowerCase() === lowered;
}

function _groupFitsBalancedTotal(capacities: readonly number[], total: number): boolean {
  const count = capacities.length;
  if (count === 0) return false;
  const sortedDesc = [...capacities].sort((a, b) => b - a);
  for (let rank = 0; rank < count; rank += 1) {
    if (total > count * sortedDesc[rank] + rank) {
      return false;
    }
  }
  return true;
}

function _collectFrostedUnitKeys(data: Readonly<HouseOverviewPayload>): Set<string> {
  const frostedKeys = new Set<string>();
  for (const alert of data.alerts) {
    if (alert.code === "unit_frost" && alert.unit_key) {
      frostedKeys.add(alert.unit_key);
    }
  }
  return frostedKeys;
}

function _isHouseUnitFrosted(
  unit: Readonly<HouseUnitSummaryPayload>,
  frostedKeys: ReadonlySet<string>,
): boolean {
  const explicitFrost = (unit as { readonly frost_protection_active?: boolean | null })
    .frost_protection_active;
  return explicitFrost === true || frostedKeys.has(unit.key);
}

/**
 * Return true when at least one online house unit currently has active frost
 * protection (via `unit_frost` alert or explicit unit flag), matching single-room
 * split airflow guard behavior.
 */
export function hasHouseFrostProtectionActive(data: Readonly<HouseOverviewPayload>): boolean {
  if (data.gateway_connected === false) return false;
  const frostedKeys = _collectFrostedUnitKeys(data);
  if (data.alerts.some((alert) => alert.code === "unit_frost" && !alert.unit_key)) {
    return data.available_unit_count > 0 || data.units.some((unit) => unit.available);
  }
  return data.units.some((unit) => unit.available && _isHouseUnitFrosted(unit, frostedKeys));
}

/**
 * Return true when a whole-house split airflow write (`supply !== extract`)
 * must be blocked because active frost protection applies to an online unit.
 */
export function isHouseFrostSplitBlocked(
  data: Readonly<HouseOverviewPayload>,
  supplyAirflow: number,
  extractAirflow: number,
): boolean {
  return supplyAirflow !== extractAirflow && hasHouseFrostProtectionActive(data);
}

/**
 * Resolve a saved browser-local favorite against live house units and verify
 * whether 1-tap `meltem_ventilation.set_cross_ventilation` is safe (all
 * participating units present, online, non-frosted, non-overlapping, and within
 * per-unit airflow capacity).
 */
export function resolveHouseCrossVentFavorite(
  favorite: Readonly<HouseCrossVentFavorite>,
  data: Readonly<HouseOverviewPayload>,
): HouseCrossVentFavoriteResolution {
  const blocked = (
    blockReason: HouseCrossVentFavoriteBlockReason,
    participantCount = 0,
  ): HouseCrossVentFavoriteResolution => ({
    canInvoke: false,
    supplyDevices: [],
    extractDevices: [],
    participantCount,
    blockReason,
  });
  if (data.gateway_connected === false) return blocked("gateway_offline");

  const frostedKeys = _collectFrostedUnitKeys(data);

  const resolveSide = (
    refs: readonly string[],
  ): { readonly units: HouseUnitSummaryPayload[]; readonly complete: boolean } => {
    const units: HouseUnitSummaryPayload[] = [];
    const seenKeys = new Set<string>();
    for (const ref of refs) {
      const match = data.units.find((u) => _matchHouseUnitRef(u, ref));
      if (!match) return { units: [], complete: false };
      if (!seenKeys.has(match.key)) {
        seenKeys.add(match.key);
        units.push(match);
      }
    }
    return { units, complete: units.length > 0 };
  };

  const supply = resolveSide(favorite.supply_units);
  const extract = resolveSide(favorite.extract_units);
  if (!supply.complete || !extract.complete) return blocked("missing_unit");

  const supplyKeySet = new Set(supply.units.map((u) => u.key));
  if (extract.units.some((u) => supplyKeySet.has(u.key))) {
    return blocked("missing_unit");
  }

  const allParticipants = [...supply.units, ...extract.units];
  const supplyDevices: string[] = [];
  const extractDevices: string[] = [];
  let hasFrost = false;
  for (const unit of allParticipants) {
    const deviceId = _cleanId(unit.device_id);
    if (!unit.available || !deviceId) {
      return blocked("offline", allParticipants.length);
    }
    if (_isHouseUnitFrosted(unit, frostedKeys)) {
      hasFrost = true;
    }
    if (supplyKeySet.has(unit.key)) {
      supplyDevices.push(deviceId);
    } else {
      extractDevices.push(deviceId);
    }
  }
  if (hasFrost) {
    return blocked("frost", allParticipants.length);
  }

  const airflow = Math.max(1, Math.round(favorite.airflow));
  const supplyCaps = supply.units.map((u) =>
    isFiniteNumber(u.max_airflow) ? Math.floor(u.max_airflow) : 0,
  );
  const extractCaps = extract.units.map((u) =>
    isFiniteNumber(u.max_airflow) ? Math.floor(u.max_airflow) : 0,
  );

  let fitsCapacity: boolean;
  if (favorite.balance_airflow) {
    const groupTotal = Math.max(supplyCaps.length, extractCaps.length) * airflow;
    fitsCapacity =
      _groupFitsBalancedTotal(supplyCaps, groupTotal) &&
      _groupFitsBalancedTotal(extractCaps, groupTotal);
  } else {
    fitsCapacity =
      supplyCaps.every((cap) => airflow <= cap) && extractCaps.every((cap) => airflow <= cap);
  }

  if (!fitsCapacity) {
    return blocked("capacity", allParticipants.length);
  }
  return {
    canInvoke: true,
    supplyDevices,
    extractDevices,
    participantCount: allParticipants.length,
  };
}

function _formatCompactDinNumber(value: number, lang: string): string {
  const decimals = Math.abs(value - Math.round(value)) < 0.05 ? 0 : 1;
  return formatDecimal(value, decimals, lang);
}

function _formatWholeDinAirflow(value: number, lang: string): string {
  return formatInteger(Math.round(value), lang);
}

/**
 * Return true when all configured units are intentionally turned off without a
 * sustained under-ventilation warning so the DIN status badge stays calm and
 * neutral ("Ventilation off") instead of showing an immediate amber alert.
 */
export function isDinIntentionalVentilationOff(data: Readonly<HouseOverviewPayload>): boolean {
  const concept = data.ventilation_concept;
  return (
    concept !== null &&
    concept.level_reached === "below_moisture_protection" &&
    !concept.under_ventilation_hint &&
    computeActiveHousePreset(data) === "off"
  );
}

/**
 * Resolve the DIN 1946-6 status presentation (tone, label, icon, muted flag)
 * for both the compact trigger badge and the modal dialog status chip.
 */
export function resolveDinLevelDisplay(
  data: Readonly<HouseOverviewPayload>,
  labels: HouseLabels,
  common: CommonLabels,
): DinLevelDisplay | null {
  const concept = data.ventilation_concept;
  if (!concept) return null;
  if (isDinIntentionalVentilationOff(data)) {
    return {
      tone: "neutral",
      label: labels.din_level_ventilation_off,
      icon: "mdi:fan-off",
      muted: true,
    };
  }
  const level = concept.level_reached;
  return {
    tone: dinLevelTone(level),
    label: dinLevelLabel(level, labels, common),
    icon: dinLevelIcon(level),
    muted: level === null,
  };
}

/** Map a DIN 1946-6 ventilation level to its semantic M3 chip/progress tone. */
export function dinLevelTone(level: VentilationLevelReached | null): ChipTone {
  switch (level) {
    case "below_moisture_protection":
      return "warn";
    case "moisture_protection":
      return "neutral";
    case "reduced":
      return "info";
    case "nominal":
    case "intensive":
      return "ok";
    case null:
      return "neutral";
  }
}

/**
 * Compute per-stage 0..100 fill percentages across `[FL, RL, NL, IL]` so a
 * 4-segment progress bar aligns 1:1 with the 4 DIN 1946-6 stage cards.
 * Handles null/missing intermediate thresholds gracefully (e.g. planner subsets)
 * and returns `[0, 0, 0, 0]` when current airflow is unavailable or non-positive.
 */
export function dinStageSegmentFills(
  concept: Readonly<VentilationConceptPayload>,
): readonly [number, number, number, number] {
  if (!isFiniteNumber(concept.current_airflow_m3h) || concept.current_airflow_m3h <= 0) {
    return [0, 0, 0, 0];
  }
  const current = concept.current_airflow_m3h;
  const thresholds: readonly [number | null, number | null, number | null, number | null] = [
    concept.moisture_protection_m3h,
    concept.reduced_m3h,
    concept.nominal_m3h,
    concept.intensive_m3h,
  ];
  const fills: [number, number, number, number] = [0, 0, 0, 0];
  let prev = 0;
  for (let i = 0; i < 4; i += 1) {
    const hi = thresholds[i];
    if (!isFiniteNumber(hi) || hi < 0) {
      fills[i] = 0;
      continue;
    }
    if (hi <= prev) {
      fills[i] = current >= hi ? 100 : 0;
      continue;
    }
    if (current <= prev) {
      fills[i] = 0;
    } else if (current >= hi) {
      fills[i] = 100;
    } else {
      fills[i] = Math.min(100, Math.max(0, Math.round(((current - prev) / (hi - prev)) * 100)));
    }
    prev = hi;
  }
  return fills;
}

/**
 * Format the expanded DIN body header flow ratio (`{current} / nominal target {target}`
 * when nominal target is known, else just `{current}`), or `null` when flow is unknown.
 */
export function formatDinTargetRatio(
  concept: Readonly<VentilationConceptPayload>,
  labels: HouseLabels,
  common: CommonLabels,
  lang: string,
): string | null {
  if (!isFiniteNumber(concept.current_airflow_m3h)) {
    return null;
  }
  const current = `${_formatWholeDinAirflow(concept.current_airflow_m3h, lang)}\u00a0${common.m3h_unit}`;
  if (isFiniteNumber(concept.nominal_m3h) && concept.nominal_m3h >= 0) {
    const target = `${_formatWholeDinAirflow(concept.nominal_m3h, lang)}\u00a0${common.m3h_unit}`;
    return interpolateTemplate(labels.din_target_ratio, { current, target });
  }
  return current;
}

/**
 * Format the whole-house air change rate summary (`Total: 0.48 h⁻¹ (280 m³)`)
 * and optional flow/volume tooltip when both house ACH and total volume are finite.
 */
export function formatDinHouseAirChange(
  concept: Readonly<VentilationConceptPayload>,
  labels: HouseLabels,
  lang: string,
): DinHouseAirChangeSummary | null {
  if (
    !isFiniteNumber(concept.house_air_change_rate) ||
    concept.house_air_change_rate < 0 ||
    !isFiniteNumber(concept.total_room_volume_m3) ||
    concept.total_room_volume_m3 <= 0
  ) {
    return null;
  }
  const rate = formatDecimal(concept.house_air_change_rate, 2, lang);
  const volume = _formatCompactDinNumber(concept.total_room_volume_m3, lang);
  const label = interpolateTemplate(labels.din_house_ach_summary, { rate, volume });
  const tooltip = isFiniteNumber(concept.current_airflow_m3h)
    ? interpolateTemplate(labels.din_house_ach_tooltip, {
        flow: Math.round(concept.current_airflow_m3h),
        volume,
      })
    : null;
  return { label, tooltip };
}

/** Return the localized status label for a DIN 1946-6 ventilation level (or waiting when null). */
export function dinLevelLabel(
  level: VentilationLevelReached | null,
  labels: HouseLabels,
  common: CommonLabels,
): string {
  switch (level) {
    case "below_moisture_protection":
      return labels.din_level_below_moisture_protection;
    case "moisture_protection":
      return labels.din_level_moisture_protection;
    case "reduced":
      return labels.din_level_reduced;
    case "nominal":
      return labels.din_level_nominal;
    case "intensive":
      return labels.din_level_intensive;
    case null:
      return common.waiting;
  }
}

/** Return the Material Design Icon representing a DIN 1946-6 ventilation level. */
export function dinLevelIcon(level: VentilationLevelReached | null): string {
  switch (level) {
    case "below_moisture_protection":
      return "mdi:water-alert-outline";
    case "moisture_protection":
      return "mdi:water-check-outline";
    case "reduced":
      return "mdi:fan-chevron-down";
    case "nominal":
      return "mdi:fan";
    case "intensive":
      return "mdi:fan-chevron-up";
    case null:
      return "mdi:clock-outline";
  }
}

function _cappedCoveragePct(
  rawPct: number,
  currentFlow: number | null,
  targetFlow: number | null,
): number {
  const rounded = Math.round(rawPct);
  if (
    rounded === 100 &&
    isFiniteNumber(currentFlow) &&
    isFiniteNumber(targetFlow) &&
    currentFlow < targetFlow
  ) {
    return 99;
  }
  return rounded;
}

/**
 * Compute the primary DIN 1946-6 coverage readout and clamped 0..100 progress
 * bar value, preferring nominal coverage and falling back to moisture-protection
 * coverage when nominal is absent.
 */
export function computeDinCoverage(
  concept: Readonly<VentilationConceptPayload>,
  labels: HouseLabels,
  lang: string,
): DinCoverageSummary {
  if (isFiniteNumber(concept.nominal_coverage_pct)) {
    const rawPct = Math.max(0, concept.nominal_coverage_pct);
    const rounded = _cappedCoveragePct(rawPct, concept.current_airflow_m3h, concept.nominal_m3h);
    const pct = formatPercent(rounded, 0, lang);
    return {
      basis: "nominal",
      rawPct,
      label: labels.din_coverage_nominal.replaceAll("{pct}", pct),
      progressValue: Math.min(100, rounded),
      progressMax: 100,
    };
  }
  if (isFiniteNumber(concept.moisture_protection_coverage_pct)) {
    const rawPct = Math.max(0, concept.moisture_protection_coverage_pct);
    const rounded = _cappedCoveragePct(
      rawPct,
      concept.current_airflow_m3h,
      concept.moisture_protection_m3h,
    );
    const pct = formatPercent(rounded, 0, lang);
    return {
      basis: "fl",
      rawPct,
      label: labels.din_coverage_fl.replaceAll("{pct}", pct),
      progressValue: Math.min(100, rounded),
      progressMax: 100,
    };
  }
  return {
    basis: null,
    rawPct: null,
    label: null,
    progressValue: null,
    progressMax: 100,
  };
}

/** Return the confirm action identifier for a DIN 1946-6 target stage. */
export function dinStageConfirmAction(key: DinStageKey): DinConfirmAction {
  return `din_${key}`;
}

/** Extract the DIN stage key from a confirmation action, or `null` for non-DIN actions. */
export function dinStageKeyFromConfirmAction(
  action: HouseConfirmAction | null,
): DinStageKey | null {
  switch (action) {
    case "din_fl":
      return "fl";
    case "din_rl":
      return "rl";
    case "din_nl":
      return "nl";
    case "din_il":
      return "il";
    default:
      return null;
  }
}

/**
 * Plan a balanced per-unit airflow setpoint (`m³/h`) that satisfies a DIN 1946-6
 * stage target with ~5% headroom, rounded up to whole `m³/h`, floored at the
 * participating series operating minimum (`15 m³/h` when any M-WRG-S unit
 * participates, else `10 m³/h`), and capped at the house airflow cap.
 */
export function planDinStageAirflow(
  data: Readonly<HouseOverviewPayload>,
  stageAirflowM3h: number,
): DinStageApplyPlan | null {
  const resolved = resolveHouseAirflowTarget(data);
  if (
    !resolved ||
    resolved.targetCount <= 0 ||
    !isFiniteNumber(stageAirflowM3h) ||
    stageAirflowM3h <= 0
  ) {
    return null;
  }
  const cap = resolveHouseAirflowCap(data);
  const hasMWrgS =
    cap <= _M_WRG_S_MAX_AIRFLOW ||
    data.units.some(
      (unit) =>
        unit.available &&
        isFiniteNumber(unit.max_airflow) &&
        Math.round(unit.max_airflow) <= _M_WRG_S_MAX_AIRFLOW,
    );
  const minFlow = Math.min(
    cap,
    hasMWrgS ? _DIN_MIN_OPERATING_AIRFLOW_S : _DIN_MIN_OPERATING_AIRFLOW,
  );
  const targetCount = resolved.targetCount;
  const configuredCount = Math.max(targetCount, _sanitizeCount(data.configured_unit_count));
  const rawWithHeadroom = Math.ceil((stageAirflowM3h * DIN_STAGE_HEADROOM_FACTOR) / targetCount);
  const perUnitM3h = Math.min(cap, Math.max(minFlow, rawWithHeadroom));
  const totalM3h = perUnitM3h * targetCount;
  return {
    perUnitM3h,
    totalM3h,
    targetCount,
    configuredCount,
    partial: targetCount < configuredCount,
    reachesTarget: totalM3h >= stageAirflowM3h,
    capped: rawWithHeadroom > cap,
  };
}

/** Classify a room air change rate (`h⁻¹`) into a gentle living-room orientation band. */
export function classifyRoomAirChangeRate(rate: number): RoomAirChangeBand {
  if (rate <= 0) return "off";
  if (rate < 0.25) return "low";
  if (rate < 0.4) return "reduced";
  if (rate <= 0.8) return "nominal";
  return "high";
}

/** Return a non-color-only Material Design Icon for a room air change rate band. */
export function roomAirChangeBandIcon(band: RoomAirChangeBand): string {
  switch (band) {
    case "off":
      return "mdi:minus-circle-outline";
    case "low":
      return "mdi:arrow-down-circle-outline";
    case "reduced":
      return "mdi:chevron-down-circle-outline";
    case "nominal":
      return "mdi:check-circle-outline";
    case "high":
      return "mdi:arrow-up-circle-outline";
  }
}

/** Return the localized orientation label for a room air change rate band. */
export function roomAirChangeBandLabel(band: RoomAirChangeBand, labels: HouseLabels): string {
  switch (band) {
    case "off":
      return labels.din_ach_band_off;
    case "low":
      return labels.din_ach_band_low;
    case "reduced":
      return labels.din_ach_band_reduced;
    case "nominal":
      return labels.din_ach_band_nominal;
    case "high":
      return labels.din_ach_band_high;
  }
}

/**
 * Build the ordered list of configured (non-null) DIN 1946-6 target airflow stages
 * (`FL` / `RL` / `NL` / `IL`), marking both cumulatively reached stages and the
 * highest currently reached stage.
 */
export function buildDinTargetStages(
  concept: Readonly<VentilationConceptPayload>,
  labels: HouseLabels,
  common: CommonLabels,
  lang: string,
): DinTargetStage[] {
  const specs: ReadonlyArray<{
    readonly key: DinStageKey;
    readonly code: "FL" | "RL" | "NL" | "IL";
    readonly level: Exclude<VentilationLevelReached, "below_moisture_protection">;
    readonly label: string;
    readonly description: string;
    readonly value: number | null;
  }> = [
    {
      key: "fl",
      code: "FL",
      level: "moisture_protection",
      label: labels.din_target_fl,
      description: labels.din_target_fl_desc,
      value: concept.moisture_protection_m3h,
    },
    {
      key: "rl",
      code: "RL",
      level: "reduced",
      label: labels.din_target_rl,
      description: labels.din_target_rl_desc,
      value: concept.reduced_m3h,
    },
    {
      key: "nl",
      code: "NL",
      level: "nominal",
      label: labels.din_target_nl,
      description: labels.din_target_nl_desc,
      value: concept.nominal_m3h,
    },
    {
      key: "il",
      code: "IL",
      level: "intensive",
      label: labels.din_target_il,
      description: labels.din_target_il_desc,
      value: concept.intensive_m3h,
    },
  ];
  const currentFlow = isFiniteNumber(concept.current_airflow_m3h)
    ? concept.current_airflow_m3h
    : null;
  const stages: DinTargetStage[] = [];
  for (const spec of specs) {
    if (!isFiniteNumber(spec.value) || spec.value < 0) continue;
    const isCurrent = concept.level_reached === spec.level;
    const isReached = isCurrent || (currentFlow !== null && currentFlow >= spec.value);
    stages.push({
      key: spec.key,
      code: spec.code,
      level: spec.level,
      label: spec.label,
      description: spec.description,
      airflowM3h: spec.value,
      formattedAirflow: `${_formatWholeDinAirflow(spec.value, lang)}\u00a0${common.m3h_unit}`,
      isCurrent,
      isReached,
    });
  }
  return stages;
}

/** Format the DIN 1946-6 target source metadata label (`din_formula`, `planner`, or `mixed`). */
export function formatDinSourceLabel(
  concept: Readonly<VentilationConceptPayload>,
  labels: HouseLabels,
  lang: string,
): string {
  if (concept.source === "planner") {
    return labels.din_source_planner;
  }
  const area =
    isFiniteNumber(concept.living_area_m2) && concept.living_area_m2 > 0
      ? _formatCompactDinNumber(concept.living_area_m2, lang)
      : "—";
  const template = concept.source === "mixed" ? labels.din_source_mixed : labels.din_source_formula;
  return template.replaceAll("{area}", area);
}

/** Format the sustained under-ventilation callout message when active, or `null` otherwise. */
export function formatDinUnderVentBanner(
  concept: Readonly<VentilationConceptPayload>,
  labels: HouseLabels,
  lang: string,
): string | null {
  if (
    !concept.under_ventilation_hint ||
    !isFiniteNumber(concept.below_moisture_protection_hours) ||
    concept.below_moisture_protection_hours < 0
  ) {
    return null;
  }
  const hours = _formatCompactDinNumber(concept.below_moisture_protection_hours, lang);
  return labels.din_under_vent_banner.replaceAll("{hours}", hours);
}

/** Collect formatted room air-change-rate entries (`h⁻¹`) for units reporting a finite non-negative rate. */
export function collectRoomAirChangeRates(
  units: readonly HouseUnitSummaryPayload[],
  lang: string,
): DinRoomAirChangeItem[] {
  const items: DinRoomAirChangeItem[] = [];
  for (const unit of units) {
    if (!isFiniteNumber(unit.air_change_rate) || unit.air_change_rate < 0) continue;
    const formattedRate = `${formatDecimal(unit.air_change_rate, 2, lang)}\u00a0h⁻¹`;
    items.push({
      key: unit.key,
      name: unit.name,
      rate: unit.air_change_rate,
      band: classifyRoomAirChangeRate(unit.air_change_rate),
      formattedRate,
      label: `${unit.name}: ${formattedRate}`,
      navigationPath: unit.navigation_path,
      entityId: _cleanId(unit.air_change_rate_entity_id),
    });
  }
  return items;
}

/** Return the trimmed DIN concept entity ID when present, or `null`. */
export function resolveDinEntityId(concept: Readonly<VentilationConceptPayload>): string | null {
  return _cleanId(concept.entity_id);
}
