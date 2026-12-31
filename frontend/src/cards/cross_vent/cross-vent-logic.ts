/**
 * Pure domain logic & distribution preview for `custom:meltem-cross-ventilation-card`.
 *
 * `distributeAirflow()` is an exact TypeScript port of
 * `custom_components/meltem_ventilation/services.py::_distribute_airflow` so the
 * live preview always matches backend service execution to the single m³/h.
 */

import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { CrossVentCardI18nKey } from "../../generated/i18n/cross_vent.ts";
import type {
  AlertSeverity,
  CrossVentilationPayload,
  CrossVentilationUnitPayload,
} from "../../generated/ws_types.ts";
import { ownGet, ownSet } from "../../shared/format.ts";
import {
  type CardTone,
  type ChipTone,
  computeWriteStatusBadge,
  isTerminalWriteIssue,
} from "../shared.ts";

export type CrossVentRole = "supply" | "neutral" | "extract";

export interface CrossVentPresetConfig {
  readonly name: string;
  readonly supply_units?: readonly string[];
  readonly extract_units?: readonly string[];
  readonly airflow?: number;
  readonly balance_airflow?: boolean;
}

export interface CrossVentCardConfig {
  readonly type?: string;
  readonly show_header?: boolean;
  readonly default_airflow?: number;
  readonly default_balance_airflow?: boolean;
  readonly presets?: readonly CrossVentPresetConfig[];
  readonly language?: string;
}

export interface PlannedUnitFlow {
  readonly unit: CrossVentilationUnitPayload;
  readonly flow: number;
  readonly exceedsMax: boolean;
}

type CrossVentIssueKind = "need_both" | "frost" | "capacity" | "offline" | "device_missing";

export interface CrossVentIssue {
  readonly kind: CrossVentIssueKind;
  readonly blocking: boolean;
  readonly severity: AlertSeverity;
  readonly units: readonly string[];
  readonly suggestedMax?: number;
}

export interface CrossVentPlan {
  readonly supplyAssignments: readonly PlannedUnitFlow[];
  readonly extractAssignments: readonly PlannedUnitFlow[];
  readonly totalSupply: number;
  readonly totalExtract: number;
  readonly balanced: boolean;
  readonly maxFeasibleAirflow: number;
  readonly issues: readonly CrossVentIssue[];
  readonly canStart: boolean;
}

export interface CrossVentActiveDraft {
  readonly roles: Record<string, CrossVentRole>;
  readonly airflow: number;
  readonly balanceAirflow: boolean;
}

export type CrossVentSuggestionKind = "summer_cooling" | "air_quality";

export interface CrossVentSuggestion {
  readonly kind: CrossVentSuggestionKind;
  readonly supplyKeys: readonly string[];
  readonly extractKeys: readonly string[];
  readonly warmestTemp?: number;
  readonly outdoorTemp?: number;
  readonly peakCo2?: number;
  readonly peakHumidity?: number;
}

export interface CrossVentLocalFavorite {
  readonly id: string;
  readonly name: string;
  readonly supply_units: readonly string[];
  readonly extract_units: readonly string[];
  readonly airflow: number;
  readonly balance_airflow: boolean;
}

export interface CrossVentStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type CrossVentWriteBadgeKind = "pending" | "mismatch" | "unconfirmed" | "unverifiable" | "failed";

export interface CrossVentUnitWriteBadge {
  readonly kind: CrossVentWriteBadgeKind;
  readonly label: string;
  readonly tone: ChipTone;
  readonly icon: string;
  readonly detail: string | null;
}

export interface CrossVentWriteSummary {
  readonly hasPending: boolean;
  readonly activePending: boolean;
  readonly failedUnits: readonly CrossVentilationUnitPayload[];
  readonly warningUnits: readonly CrossVentilationUnitPayload[];
  readonly issueUnits: readonly CrossVentilationUnitPayload[];
}

export interface CrossVentStatusPill {
  readonly label: string;
  readonly tone: ChipTone;
  readonly icon: string;
}

export type CrossVentLabels = Readonly<Record<CrossVentCardI18nKey, string>>;
export type CrossVentCommonLabels = Readonly<Record<CommonUiI18nKey, string>>;

export const DEFAULT_CROSS_VENT_AIRFLOW = 30;
export const MAX_LOCAL_FAVORITES = 5;
export const MAX_FAVORITE_NAME_LENGTH = 40;

const _MIN_CROSS_VENT_AIRFLOW = 1;
const _MAX_CONFIG_AIRFLOW = 100;
const _SUMMER_COOLING_MIN_ROOM_TEMP = 22.5;
const _SUMMER_COOLING_MIN_OUTDOOR_TEMP = 8;
const _SUMMER_COOLING_MIN_OUTDOOR_DELTA = 1.5;
const _SUMMER_COOLING_MIN_ROOM_SPREAD = 0.5;
const _TEMP_EPSILON = 1e-9;
const _AIR_QUALITY_CO2_THRESHOLD = 900;
const _AIR_QUALITY_HUMIDITY_THRESHOLD = 65;
const _LOCAL_FAVORITES_STORAGE_PREFIX = "meltem_cross_vent_favorites_v1:";

type OneSidedFlow =
  | { readonly role: "supply"; readonly flow: number }
  | { readonly role: "extract"; readonly flow: number }
  | { readonly role: "neutral"; readonly flow: 0 };

function _isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function _isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function _safeCapacity(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function _clampConfiguredAirflow(value: number): number {
  return Math.min(_MAX_CONFIG_AIRFLOW, Math.max(_MIN_CROSS_VENT_AIRFLOW, Math.round(value)));
}

function _normalizeStringRefList(raw: unknown): string[] | undefined {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed ? [trimmed] : [];
  }
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function _inspectOneSidedFlow(unit: CrossVentilationUnitPayload): OneSidedFlow {
  const s = unit.supply_air_flow;
  const e = unit.extract_air_flow;
  if (!_isFiniteNumber(s) || !_isFiniteNumber(e)) return { role: "neutral", flow: 0 };
  if (s > 0 && e === 0) return { role: "supply", flow: s };
  if (e > 0 && s === 0) return { role: "extract", flow: e };
  return { role: "neutral", flow: 0 };
}

/** Validate and normalize raw YAML/editor card config without throwing on malformed optionals. */
export function normalizeCrossVentConfig(config: unknown): CrossVentCardConfig {
  if (!_isPlainRecord(config)) {
    throw new Error("Invalid configuration");
  }

  let presets: CrossVentPresetConfig[] | undefined;
  if (Array.isArray(config.presets)) {
    presets = [];
    for (const item of config.presets) {
      if (!_isPlainRecord(item)) continue;
      if (typeof item.name !== "string" || !item.name.trim()) continue;
      const supplyUnits = _normalizeStringRefList(item.supply_units);
      const extractUnits = _normalizeStringRefList(item.extract_units);
      presets.push({
        name: item.name.trim(),
        ...(supplyUnits !== undefined ? { supply_units: supplyUnits } : {}),
        ...(extractUnits !== undefined ? { extract_units: extractUnits } : {}),
        ...(_isFiniteNumber(item.airflow)
          ? { airflow: _clampConfiguredAirflow(item.airflow) }
          : {}),
        ...(typeof item.balance_airflow === "boolean"
          ? { balance_airflow: item.balance_airflow }
          : {}),
      });
    }
  }

  return {
    ...(typeof config.type === "string" && config.type.trim() ? { type: config.type.trim() } : {}),
    ...(typeof config.show_header === "boolean" ? { show_header: config.show_header } : {}),
    ...(_isFiniteNumber(config.default_airflow)
      ? { default_airflow: _clampConfiguredAirflow(config.default_airflow) }
      : {}),
    ...(typeof config.default_balance_airflow === "boolean"
      ? { default_balance_airflow: config.default_balance_airflow }
      : {}),
    ...(typeof config.language === "string" && config.language.trim()
      ? { language: config.language.trim() }
      : {}),
    ...(presets !== undefined ? { presets } : {}),
  };
}

/**
 * Split `total` m³/h across units so their integer sum equals `total`.
 *
 * Assigns any remainder m³/h to higher-capacity units first (preserving input
 * order on ties) — exact parity with Python `services._distribute_airflow`.
 */
export function distributeAirflow(total: number, capacities: readonly number[]): number[] {
  const count = capacities.length;
  if (count === 0) return [];
  const safeTotal = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  const base = Math.floor(safeTotal / count);
  const remainder = safeTotal - base * count;
  const flows = Array<number>(count).fill(base);
  if (remainder === 0) return flows;

  const order = capacities
    .map((cap, index) => ({ cap: _safeCapacity(cap), index }))
    .sort((a, b) => (b.cap !== a.cap ? b.cap - a.cap : a.index - b.index));
  for (let i = 0; i < remainder; i += 1) {
    flows[order[i].index] += 1;
  }
  return flows;
}

function _maxBalancedGroupTotal(capacities: readonly number[]): number {
  const count = capacities.length;
  const sortedDesc = [...capacities].sort((a, b) => b - a);
  let maxTotal = Number.POSITIVE_INFINITY;
  // Rank `r` receives floor((T + count - 1 - r) / count), which stays <= sortedDesc[r]
  // iff T <= count * sortedDesc[r] + r.
  for (let rank = 0; rank < count; rank += 1) {
    const limit = count * sortedDesc[rank] + rank;
    if (limit < maxTotal) maxTotal = limit;
  }
  return maxTotal;
}

/**
 * Compute the highest integer per-unit `airflow >= 1` for which every assigned
 * unit stays within `1..unit.max_airflow`.
 */
export function computeMaxFeasibleAirflow(
  supplyCapacities: readonly number[],
  extractCapacities: readonly number[],
  balanceAirflow: boolean,
): number {
  if (supplyCapacities.length === 0 || extractCapacities.length === 0) return 0;
  const safeSupply = supplyCapacities.map(_safeCapacity);
  const safeExtract = extractCapacities.map(_safeCapacity);
  if (!balanceAirflow) {
    return Math.min(...safeSupply, ...safeExtract);
  }
  const groupFactor = Math.max(safeSupply.length, safeExtract.length);
  const maxTotal = Math.min(
    _maxBalancedGroupTotal(safeSupply),
    _maxBalancedGroupTotal(safeExtract),
  );
  return Math.floor(maxTotal / groupFactor);
}

/** Match a preset reference string against a unit's key, display name, or device_id. */
export function matchUnitReference(unit: CrossVentilationUnitPayload, ref: unknown): boolean {
  if (typeof ref !== "string") return false;
  const cleaned = ref.trim();
  if (!cleaned) return false;
  if (unit.device_id && unit.device_id === cleaned) return true;
  const lowered = cleaned.toLowerCase();
  return unit.key.toLowerCase() === lowered || unit.name.toLowerCase() === lowered;
}

/** Derive initial unit roles from live one-sided opposing airflows, if active. */
export function rolesFromActiveCrossVent(
  units: readonly CrossVentilationUnitPayload[],
): Record<string, CrossVentRole> {
  const roles: Record<string, CrossVentRole> = {};
  for (const unit of units) {
    ownSet(roles, unit.key, _inspectOneSidedFlow(unit).role);
  }
  return roles;
}

/**
 * Derive initial roles, per-unit airflow, and auto-balance flag from live active
 * cross-ventilation so the studio mirrors running state instead of dropping back
 * to the default airflow.
 */
export function draftFromActiveCrossVent(
  units: readonly CrossVentilationUnitPayload[],
  activeCv: CrossVentilationPayload["active_cross_ventilation"],
): CrossVentActiveDraft {
  const roles: Record<string, CrossVentRole> = {};
  let supplyCount = 0;
  let extractCount = 0;
  let supplyUnitTotal = 0;
  let extractUnitTotal = 0;

  for (const unit of units) {
    const inspected = _inspectOneSidedFlow(unit);
    ownSet(roles, unit.key, inspected.role);
    if (inspected.role === "supply") {
      supplyCount += 1;
      supplyUnitTotal += inspected.flow;
    } else if (inspected.role === "extract") {
      extractCount += 1;
      extractUnitTotal += inspected.flow;
    }
  }

  const supplyTotal =
    _isFiniteNumber(activeCv.supply_flow) && activeCv.supply_flow > 0
      ? activeCv.supply_flow
      : supplyUnitTotal;
  const extractTotal =
    _isFiniteNumber(activeCv.extract_flow) && activeCv.extract_flow > 0
      ? activeCv.extract_flow
      : extractUnitTotal;

  let balanceAirflow = true;
  let airflow = DEFAULT_CROSS_VENT_AIRFLOW;

  if (supplyCount > 0 && extractCount > 0) {
    balanceAirflow = supplyTotal === extractTotal;
    if (balanceAirflow) {
      const groupFactor = Math.max(supplyCount, extractCount);
      airflow = _clampConfiguredAirflow(Math.max(supplyTotal, extractTotal) / groupFactor);
    } else {
      airflow = _clampConfiguredAirflow(
        (supplyTotal + extractTotal) / (supplyCount + extractCount),
      );
    }
  } else if (supplyCount > 0 && supplyTotal > 0) {
    airflow = _clampConfiguredAirflow(supplyTotal / supplyCount);
  } else if (extractCount > 0 && extractTotal > 0) {
    airflow = _clampConfiguredAirflow(extractTotal / extractCount);
  }

  return { roles, airflow, balanceAirflow };
}

/** Build a role map from a configured scene preset, safely ignoring malformed references. */
export function rolesFromPreset(
  units: readonly CrossVentilationUnitPayload[],
  preset: CrossVentPresetConfig,
): Record<string, CrossVentRole> {
  const roles: Record<string, CrossVentRole> = {};
  const supplyRefs = _normalizeStringRefList(preset.supply_units) ?? [];
  const extractRefs = _normalizeStringRefList(preset.extract_units) ?? [];
  for (const unit of units) {
    if (supplyRefs.some((ref) => matchUnitReference(unit, ref))) {
      ownSet(roles, unit.key, "supply");
    } else if (extractRefs.some((ref) => matchUnitReference(unit, ref))) {
      ownSet(roles, unit.key, "extract");
    } else {
      ownSet(roles, unit.key, "neutral");
    }
  }
  return roles;
}

/** Count distinct preset/favorite unit references that do not match any configured unit. */
export function countMissingUnitRefs(
  units: readonly CrossVentilationUnitPayload[],
  preset: Pick<CrossVentPresetConfig, "supply_units" | "extract_units">,
): number {
  const seen = new Set<string>();
  const refs = [
    ...(_normalizeStringRefList(preset.supply_units) ?? []),
    ...(_normalizeStringRefList(preset.extract_units) ?? []),
  ];
  let missing = 0;
  for (const ref of refs) {
    if (seen.has(ref)) continue;
    seen.add(ref);
    if (!units.some((u) => matchUnitReference(u, ref))) {
      missing += 1;
    }
  }
  return missing;
}

/** Swap every assigned supply unit to extract and vice versa. */
export function swapRoles(
  roles: Readonly<Record<string, CrossVentRole>>,
): Record<string, CrossVentRole> {
  const swapped: Record<string, CrossVentRole> = {};
  for (const [key, role] of Object.entries(roles)) {
    ownSet(swapped, key, role === "supply" ? "extract" : role === "extract" ? "supply" : "neutral");
  }
  return swapped;
}

function _isSuggestionEligible(unit: CrossVentilationUnitPayload): boolean {
  return (
    unit.available &&
    unit.frost_protection_active !== true &&
    Boolean(unit.device_id?.trim()) &&
    _safeCapacity(unit.max_airflow) > 0
  );
}

function _isAirQualityBurdened(unit: CrossVentilationUnitPayload): boolean {
  return (
    (_isFiniteNumber(unit.co2_extract_air) && unit.co2_extract_air >= _AIR_QUALITY_CO2_THRESHOLD) ||
    (_isFiniteNumber(unit.humidity_extract_air) &&
      unit.humidity_extract_air >= _AIR_QUALITY_HUMIDITY_THRESHOLD)
  );
}

function _suggestionSignature(
  supplyKeys: readonly string[],
  extractKeys: readonly string[],
): string {
  return JSON.stringify([[...supplyKeys].sort(), [...extractKeys].sort()]);
}

function _computeSummerCoolingSuggestion(
  eligible: readonly CrossVentilationUnitPayload[],
  outdoor: number | null,
): CrossVentSuggestion | null {
  if (!_isFiniteNumber(outdoor) || outdoor < _SUMMER_COOLING_MIN_OUTDOOR_TEMP) return null;
  // Only consider rooms warmer than outdoor air so one-sided supply never warms a cooler room.
  const tempUnits = eligible.filter(
    (u): u is CrossVentilationUnitPayload & { extract_air_temperature: number } =>
      _isFiniteNumber(u.extract_air_temperature) && u.extract_air_temperature > outdoor,
  );
  if (tempUnits.length < 2) return null;

  const sorted = [...tempUnits].sort(
    (a, b) => a.extract_air_temperature - b.extract_air_temperature,
  );
  const coolest = sorted[0].extract_air_temperature;
  const warmest = sorted[sorted.length - 1].extract_air_temperature;
  if (
    warmest < _SUMMER_COOLING_MIN_ROOM_TEMP ||
    warmest - outdoor < _SUMMER_COOLING_MIN_OUTDOOR_DELTA - _TEMP_EPSILON ||
    warmest - coolest < _SUMMER_COOLING_MIN_ROOM_SPREAD - _TEMP_EPSILON
  ) {
    return null;
  }

  const midpoint = coolest + (warmest - coolest) / 2;
  const supplyKeys: string[] = [];
  const extractKeys: string[] = [];
  for (const unit of sorted) {
    if (unit.extract_air_temperature <= midpoint) {
      supplyKeys.push(unit.key);
    } else {
      extractKeys.push(unit.key);
    }
  }
  return {
    kind: "summer_cooling",
    supplyKeys,
    extractKeys,
    warmestTemp: warmest,
    outdoorTemp: outdoor,
  };
}

function _computeAirQualitySuggestion(
  eligible: readonly CrossVentilationUnitPayload[],
): CrossVentSuggestion | null {
  const burdened: CrossVentilationUnitPayload[] = [];
  const unburdened: CrossVentilationUnitPayload[] = [];
  for (const unit of eligible) {
    if (_isAirQualityBurdened(unit)) {
      burdened.push(unit);
    } else {
      unburdened.push(unit);
    }
  }
  if (burdened.length === 0 || unburdened.length === 0) return null;

  const unburdenedWithSensors = unburdened.filter(
    (u) => _isFiniteNumber(u.co2_extract_air) || _isFiniteNumber(u.humidity_extract_air),
  );
  const supplyUnits = unburdenedWithSensors.length > 0 ? unburdenedWithSensors : unburdened;
  let peakCo2: number | undefined;
  let peakHumidity: number | undefined;
  for (const unit of burdened) {
    if (
      _isFiniteNumber(unit.co2_extract_air) &&
      unit.co2_extract_air >= _AIR_QUALITY_CO2_THRESHOLD &&
      (peakCo2 === undefined || unit.co2_extract_air > peakCo2)
    ) {
      peakCo2 = unit.co2_extract_air;
    }
    if (
      _isFiniteNumber(unit.humidity_extract_air) &&
      unit.humidity_extract_air >= _AIR_QUALITY_HUMIDITY_THRESHOLD &&
      (peakHumidity === undefined || unit.humidity_extract_air > peakHumidity)
    ) {
      peakHumidity = unit.humidity_extract_air;
    }
  }
  return {
    kind: "air_quality",
    supplyKeys: supplyUnits.map((u) => u.key),
    extractKeys: burdened.map((u) => u.key),
    peakCo2,
    peakHumidity,
  };
}

/**
 * Compute up to 2 actionable cross-ventilation draft suggestions from live telemetry.
 *
 * Strictly read-only: populates draft roles only and never triggers service calls.
 * Offline, frost-locked, zero-capacity, or device-missing units are always left neutral.
 */
export function computeSmartCrossVentSuggestions(
  data: CrossVentilationPayload,
): CrossVentSuggestion[] {
  if (data.gateway_connected === false) return [];
  const eligible = data.units.filter(_isSuggestionEligible);
  if (eligible.length < 2) return [];

  const suggestions: CrossVentSuggestion[] = [];
  const cooling = _computeSummerCoolingSuggestion(eligible, data.outdoor_air_temperature);
  if (cooling) {
    suggestions.push(cooling);
  }
  const airQuality = _computeAirQualitySuggestion(eligible);
  if (
    airQuality &&
    (!cooling ||
      _suggestionSignature(airQuality.supplyKeys, airQuality.extractKeys) !==
        _suggestionSignature(cooling.supplyKeys, cooling.extractKeys))
  ) {
    suggestions.push(airQuality);
  }
  return suggestions;
}

/** Build a role map from a smart suggestion, keeping ineligible units strictly neutral. */
export function rolesFromSuggestion(
  units: readonly CrossVentilationUnitPayload[],
  suggestion: CrossVentSuggestion,
): Record<string, CrossVentRole> {
  const supplySet = new Set(suggestion.supplyKeys);
  const extractSet = new Set(suggestion.extractKeys);
  const roles: Record<string, CrossVentRole> = {};
  for (const unit of units) {
    if (!_isSuggestionEligible(unit)) {
      ownSet(roles, unit.key, "neutral");
    } else if (supplySet.has(unit.key)) {
      ownSet(roles, unit.key, "supply");
    } else if (extractSet.has(unit.key)) {
      ownSet(roles, unit.key, "extract");
    } else {
      ownSet(roles, unit.key, "neutral");
    }
  }
  return roles;
}

/** Return true when `roles` exactly matches the role map derived from `suggestion`. */
export function rolesMatchSuggestion(
  units: readonly CrossVentilationUnitPayload[],
  roles: Readonly<Record<string, CrossVentRole>>,
  suggestion: CrossVentSuggestion,
): boolean {
  const expected = rolesFromSuggestion(units, suggestion);
  return units.every((u) => (ownGet(roles, u.key) ?? "neutral") === ownGet(expected, u.key));
}

/** Per-config-entry localStorage key for studio favorites. */
export function localFavoritesStorageKey(entryId: string | null | undefined): string {
  const scope = entryId?.trim() || "default";
  return `${_LOCAL_FAVORITES_STORAGE_PREFIX}${scope}`;
}

function _safeBrowserStorage(): CrossVentStorageLike | null {
  try {
    const storage = globalThis.localStorage;
    if (storage && typeof storage.getItem === "function" && typeof storage.setItem === "function") {
      return storage;
    }
  } catch {
    // Blocked storage in restricted iframes / private browsing.
  }
  return null;
}

/** Validate and normalize parsed local favorite entries without throwing. */
export function sanitizeLocalFavorites(raw: unknown): CrossVentLocalFavorite[] {
  if (!Array.isArray(raw)) return [];
  const out: CrossVentLocalFavorite[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (!_isPlainRecord(item)) continue;
    const id = typeof item.id === "string" ? item.id.trim() : "";
    const name =
      typeof item.name === "string"
        ? item.name.trim().slice(0, MAX_FAVORITE_NAME_LENGTH).trimEnd()
        : "";
    const supplyUnits = _normalizeStringRefList(item.supply_units) ?? [];
    const supplyLower = new Set(supplyUnits.map((ref) => ref.toLowerCase()));
    const extractUnits = (_normalizeStringRefList(item.extract_units) ?? []).filter(
      (ref) => !supplyLower.has(ref.toLowerCase()),
    );
    if (!id || seenIds.has(id) || !name || supplyUnits.length === 0 || extractUnits.length === 0) {
      continue;
    }
    const airflow = _isFiniteNumber(item.airflow)
      ? _clampConfiguredAirflow(item.airflow)
      : DEFAULT_CROSS_VENT_AIRFLOW;
    const balanceAirflow = typeof item.balance_airflow === "boolean" ? item.balance_airflow : true;
    seenIds.add(id);
    out.push({
      id,
      name,
      supply_units: supplyUnits,
      extract_units: extractUnits,
      airflow,
      balance_airflow: balanceAirflow,
    });
    if (out.length >= MAX_LOCAL_FAVORITES) break;
  }
  return out;
}

/** Load saved local favorites for `entryId`, tolerating missing or corrupt storage. */
export function loadLocalFavorites(
  entryId: string | null | undefined,
  storage?: CrossVentStorageLike | null,
): CrossVentLocalFavorite[] {
  const store = storage === undefined ? _safeBrowserStorage() : storage;
  if (!store) return [];
  try {
    const raw = store.getItem(localFavoritesStorageKey(entryId));
    if (!raw) return [];
    return sanitizeLocalFavorites(JSON.parse(raw));
  } catch {
    return [];
  }
}

/** Persist local favorites for `entryId`, returning false if storage rejects the write. */
export function saveLocalFavorites(
  entryId: string | null | undefined,
  favorites: readonly CrossVentLocalFavorite[],
  storage?: CrossVentStorageLike | null,
): boolean {
  const store = storage === undefined ? _safeBrowserStorage() : storage;
  if (!store) return false;
  try {
    store.setItem(
      localFavoritesStorageKey(entryId),
      JSON.stringify(favorites.slice(0, MAX_LOCAL_FAVORITES)),
    );
    return true;
  } catch {
    return false;
  }
}

function _disambiguateFavoriteName(
  baseName: string,
  existing: readonly CrossVentLocalFavorite[],
): string {
  const cleaned = baseName.trim().slice(0, MAX_FAVORITE_NAME_LENGTH).trimEnd();
  if (!cleaned) return "";
  const usedLower = new Set(existing.map((f) => f.name.trim().toLowerCase()));
  if (!usedLower.has(cleaned.toLowerCase())) return cleaned;
  for (let n = 2; ; n += 1) {
    const suffix = ` (${n})`;
    const maxBase = Math.max(1, MAX_FAVORITE_NAME_LENGTH - suffix.length);
    const candidate = `${cleaned.slice(0, maxBase).trimEnd()}${suffix}`;
    if (!usedLower.has(candidate.toLowerCase())) return candidate;
  }
}

/**
 * Create or overwrite a local favorite from the current studio draft.
 *
 * Matching an existing favorite name (case-insensitive) updates that entry
 * in-place while preserving its ID; new names enforce `MAX_LOCAL_FAVORITES`.
 */
export function createLocalFavorite(
  name: string,
  units: readonly CrossVentilationUnitPayload[],
  roles: Readonly<Record<string, CrossVentRole>>,
  airflow: number,
  balanceAirflow: boolean,
  existing: readonly CrossVentLocalFavorite[],
): {
  readonly favorite: CrossVentLocalFavorite;
  readonly next: CrossVentLocalFavorite[];
  readonly overwritten: boolean;
} | null {
  const cleanedName = name.trim().slice(0, MAX_FAVORITE_NAME_LENGTH).trimEnd();
  if (!cleanedName) return null;

  const supplyUnits = units.filter((u) => ownGet(roles, u.key) === "supply").map((u) => u.key);
  const extractUnits = units.filter((u) => ownGet(roles, u.key) === "extract").map((u) => u.key);
  if (supplyUnits.length === 0 || extractUnits.length === 0) return null;

  const safeAirflow = _isFiniteNumber(airflow)
    ? _clampConfiguredAirflow(airflow)
    : DEFAULT_CROSS_VENT_AIRFLOW;

  const existingIdx = existing.findIndex(
    (f) => f.name.trim().toLowerCase() === cleanedName.toLowerCase(),
  );
  if (existingIdx !== -1) {
    const prev = existing[existingIdx];
    const updated: CrossVentLocalFavorite = {
      id: prev.id,
      name: cleanedName,
      supply_units: supplyUnits,
      extract_units: extractUnits,
      airflow: safeAirflow,
      balance_airflow: balanceAirflow,
    };
    return {
      favorite: updated,
      next: existing.map((item, idx) => (idx === existingIdx ? updated : item)),
      overwritten: true,
    };
  }

  if (existing.length >= MAX_LOCAL_FAVORITES) return null;

  const existingIds = new Set(existing.map((f) => f.id));
  const baseId = `fav_${Date.now().toString(36)}`;
  let id = baseId;
  let suffix = 1;
  while (existingIds.has(id)) {
    id = `${baseId}_${suffix}`;
    suffix += 1;
  }

  const favorite: CrossVentLocalFavorite = {
    id,
    name: cleanedName,
    supply_units: supplyUnits,
    extract_units: extractUnits,
    airflow: safeAirflow,
    balance_airflow: balanceAirflow,
  };
  return { favorite, next: [...existing, favorite], overwritten: false };
}

/** Return a copy of `favorites` without the entry matching `id`. */
export function removeLocalFavorite(
  favorites: readonly CrossVentLocalFavorite[],
  id: string,
): CrossVentLocalFavorite[] {
  return favorites.filter((f) => f.id !== id);
}

/** Generate a short human-readable default name for a valid draft (e.g. "Living → Bath"). */
export function buildDefaultFavoriteName(
  units: readonly CrossVentilationUnitPayload[],
  roles: Readonly<Record<string, CrossVentRole>>,
  existing: readonly CrossVentLocalFavorite[] = [],
): string {
  const supplyNames = units.filter((u) => ownGet(roles, u.key) === "supply").map((u) => u.name);
  const extractNames = units.filter((u) => ownGet(roles, u.key) === "extract").map((u) => u.name);
  if (supplyNames.length === 0 || extractNames.length === 0) return "";

  const formatSide = (names: readonly string[]): string =>
    names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}`;
  const full = `${formatSide(supplyNames)} → ${formatSide(extractNames)}`;
  const truncated =
    full.length <= MAX_FAVORITE_NAME_LENGTH
      ? full
      : `${full.slice(0, MAX_FAVORITE_NAME_LENGTH - 1).trimEnd()}…`;
  return _disambiguateFavoriteName(truncated, existing);
}

function _appendAssignedUnitIssues(
  assigned: readonly CrossVentilationUnitPayload[],
  issues: CrossVentIssue[],
): void {
  const frostUnits = assigned.filter((u) => u.frost_protection_active === true).map((u) => u.name);
  if (frostUnits.length > 0) {
    issues.push({
      kind: "frost",
      blocking: true,
      severity: "warning",
      units: frostUnits,
    });
  }

  const missingDevices = assigned.filter((u) => !u.device_id?.trim()).map((u) => u.name);
  if (missingDevices.length > 0) {
    issues.push({
      kind: "device_missing",
      blocking: true,
      severity: "error",
      units: missingDevices,
    });
  }
}

function _appendOfflineIssue(
  assigned: readonly CrossVentilationUnitPayload[],
  issues: CrossVentIssue[],
): void {
  const offlineUnits = assigned.filter((u) => !u.available).map((u) => u.name);
  if (offlineUnits.length > 0) {
    issues.push({
      kind: "offline",
      blocking: true,
      severity: "warning",
      units: offlineUnits,
    });
  }
}

/** Compute the complete live distribution preview and backend-matching validation guards. */
export function computeCrossVentPlan(
  units: readonly CrossVentilationUnitPayload[],
  roles: Readonly<Record<string, CrossVentRole>>,
  airflow: number,
  balanceAirflow: boolean,
  unitLabel = "m³/h",
  gatewayOffline = false,
): CrossVentPlan {
  const supplyUnits = units.filter((u) => ownGet(roles, u.key) === "supply");
  const extractUnits = units.filter((u) => ownGet(roles, u.key) === "extract");
  const assigned = [...supplyUnits, ...extractUnits];
  const safeAirflow = _isFiniteNumber(airflow)
    ? Math.max(_MIN_CROSS_VENT_AIRFLOW, Math.round(airflow))
    : _MIN_CROSS_VENT_AIRFLOW;

  const issues: CrossVentIssue[] = [];
  if (supplyUnits.length === 0 || extractUnits.length === 0) {
    issues.push({
      kind: "need_both",
      blocking: true,
      severity: "info",
      units: [],
    });
    _appendAssignedUnitIssues(assigned, issues);
    if (!gatewayOffline) {
      _appendOfflineIssue(assigned, issues);
    }
    return {
      supplyAssignments: supplyUnits.map((unit) => ({
        unit,
        flow: safeAirflow,
        exceedsMax: safeAirflow > _safeCapacity(unit.max_airflow),
      })),
      extractAssignments: extractUnits.map((unit) => ({
        unit,
        flow: safeAirflow,
        exceedsMax: safeAirflow > _safeCapacity(unit.max_airflow),
      })),
      totalSupply: supplyUnits.length * safeAirflow,
      totalExtract: extractUnits.length * safeAirflow,
      balanced: false,
      maxFeasibleAirflow: 0,
      issues,
      canStart: false,
    };
  }

  const supplyCaps = supplyUnits.map((u) => _safeCapacity(u.max_airflow));
  const extractCaps = extractUnits.map((u) => _safeCapacity(u.max_airflow));

  let supplyFlows: number[];
  let extractFlows: number[];
  if (balanceAirflow) {
    const totalFlow = Math.max(supplyUnits.length, extractUnits.length) * safeAirflow;
    supplyFlows = distributeAirflow(totalFlow, supplyCaps);
    extractFlows = distributeAirflow(totalFlow, extractCaps);
  } else {
    supplyFlows = supplyUnits.map(() => safeAirflow);
    extractFlows = extractUnits.map(() => safeAirflow);
  }

  const supplyAssignments: PlannedUnitFlow[] = supplyUnits.map((unit, idx) => ({
    unit,
    flow: supplyFlows[idx],
    exceedsMax: supplyFlows[idx] > supplyCaps[idx],
  }));
  const extractAssignments: PlannedUnitFlow[] = extractUnits.map((unit, idx) => ({
    unit,
    flow: extractFlows[idx],
    exceedsMax: extractFlows[idx] > extractCaps[idx],
  }));

  _appendAssignedUnitIssues(assigned, issues);

  const maxFeasibleAirflow = computeMaxFeasibleAirflow(supplyCaps, extractCaps, balanceAirflow);
  const overloaded = [...supplyAssignments, ...extractAssignments]
    .filter((entry) => entry.exceedsMax)
    .map(
      (entry) =>
        `${entry.unit.name} (${entry.flow}/${_safeCapacity(entry.unit.max_airflow)}\u00a0${unitLabel})`,
    );
  if (overloaded.length > 0) {
    issues.push({
      kind: "capacity",
      blocking: true,
      severity: "error",
      units: overloaded,
      suggestedMax: maxFeasibleAirflow,
    });
  }

  if (!gatewayOffline) {
    _appendOfflineIssue(assigned, issues);
  }

  const totalSupply = supplyFlows.reduce((sum, v) => sum + v, 0);
  const totalExtract = extractFlows.reduce((sum, v) => sum + v, 0);
  const hasBlocking = issues.some((issue) => issue.blocking);

  return {
    supplyAssignments,
    extractAssignments,
    totalSupply,
    totalExtract,
    balanced: totalSupply === totalExtract,
    maxFeasibleAirflow,
    issues,
    canStart: !hasBlocking && !gatewayOffline,
  };
}

/** Map per-unit `write_status` / `level_source` to an honest user-facing chip. */
export function computeUnitWriteBadge(
  unit: CrossVentilationUnitPayload,
  common: CrossVentCommonLabels,
): CrossVentUnitWriteBadge | null {
  const badge = computeWriteStatusBadge(unit.write_status, unit.write_status_detail, common, {
    levelSource: unit.level_source,
  });
  if (!badge || badge.status === "confirmed") return null;
  return {
    kind: badge.status,
    label: badge.label,
    tone: badge.tone,
    icon: badge.icon,
    detail: badge.detail,
  };
}

/** Summarize unit write-confirmation state across the cross-ventilation studio. */
export function summarizeCrossVentWriteState(
  units: readonly CrossVentilationUnitPayload[],
  activeCv: CrossVentilationPayload["active_cross_ventilation"],
): CrossVentWriteSummary {
  const activeNames = activeCv.active
    ? new Set([...activeCv.supply_units, ...activeCv.extract_units])
    : null;
  let hasPending = false;
  let activePending = false;
  const failedUnits: CrossVentilationUnitPayload[] = [];
  const warningUnits: CrossVentilationUnitPayload[] = [];

  for (const unit of units) {
    const pending = unit.write_status === "pending" || unit.level_source === "pending";
    if (pending) {
      hasPending = true;
      if (
        activeNames &&
        (activeNames.has(unit.name) || _inspectOneSidedFlow(unit).role !== "neutral")
      ) {
        activePending = true;
      }
    }
    if (unit.write_status === "failed") {
      failedUnits.push(unit);
    } else if (unit.write_status === "mismatch" || unit.write_status === "unconfirmed") {
      warningUnits.push(unit);
    }
  }

  return {
    hasPending,
    activePending,
    failedUnits,
    warningUnits,
    issueUnits: [...failedUnits, ...warningUnits],
  };
}

function _isAllUnitsInitializing(data: CrossVentilationPayload): boolean {
  return (
    data.gateway_connected !== false &&
    data.initializing === true &&
    data.units.length > 0 &&
    data.units.every((u) => !u.available && u.initializing === true)
  );
}

/** Semantic status tone for the cross-ventilation studio header icon badge. */
export function computeCrossVentCardTone(
  data: CrossVentilationPayload,
  plan: CrossVentPlan,
): CardTone {
  if (data.gateway_connected === false) return "red";
  if (
    plan.issues.some((i) => i.kind === "device_missing") ||
    data.units.some((u) => u.write_status === "failed")
  ) {
    return "red";
  }
  if (_isAllUnitsInitializing(data)) return "grey";
  if (
    plan.issues.some((i) => i.kind === "capacity" || i.kind === "frost" || i.kind === "offline") ||
    data.units.some((u) => isTerminalWriteIssue(u.write_status) && u.write_status !== "failed")
  ) {
    return "amber";
  }
  if (data.active_cross_ventilation.active) return "blue";
  return "green";
}

/** Header status pill shown only for actionable states (offline, active, initializing, or blocked selection). */
export function computeCrossVentStatusPill(
  data: CrossVentilationPayload,
  plan: CrossVentPlan,
  labels: CrossVentLabels,
  common: CrossVentCommonLabels,
): CrossVentStatusPill | null {
  if (data.gateway_connected === false) {
    return {
      label: common.gateway_offline,
      tone: "error",
      icon: "mdi:lan-disconnect",
    };
  }
  if (data.active_cross_ventilation.active) {
    return {
      label: common.active,
      tone: "info",
      icon: "mdi:swap-horizontal-bold",
    };
  }
  if (_isAllUnitsInitializing(data)) {
    return {
      label: common.initializing,
      tone: "neutral",
      icon: "mdi:progress-clock",
    };
  }
  if (plan.issues.some((i) => i.blocking && i.kind !== "need_both")) {
    return {
      label: labels.status_blocked,
      tone: "warn",
      icon: "mdi:alert-outline",
    };
  }
  return null;
}
