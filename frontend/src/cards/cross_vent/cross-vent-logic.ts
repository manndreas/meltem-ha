/**
 * Pure domain logic & distribution preview for `custom:meltem-cross-ventilation-card`.
 *
 * `distributeAirflow()` is an exact TypeScript port of
 * `custom_components/meltem_ventilation/services.py::_distribute_airflow` so the
 * live preview always matches backend service execution to the single m³/h.
 */

import type { CommonUiI18nKey, CrossVentCardI18nKey } from "../../generated/card_i18n.ts";
import type {
  CrossVentilationPayload,
  CrossVentilationUnitPayload,
} from "../../generated/ws_types.ts";
import {
  type CardTone,
  type ChipTone,
  DEFAULT_BALANCED_RETURN_AIRFLOW,
  isSensorCapableUnit,
  planSensorReturn,
  type SensorReturnPlan,
} from "../shared.ts";

export type CrossVentRole = "supply" | "neutral" | "extract";

export interface CrossVentPresetConfig {
  name: string;
  supply_units?: string[];
  extract_units?: string[];
  airflow?: number;
  balance_airflow?: boolean;
}

export interface CrossVentCardConfig {
  type?: string;
  show_header?: boolean;
  default_airflow?: number;
  default_balance_airflow?: boolean;
  presets?: CrossVentPresetConfig[];
  language?: string;
}

export interface PlannedUnitFlow {
  unit: CrossVentilationUnitPayload;
  flow: number;
  exceedsMax: boolean;
}

export type CrossVentIssueKind = "need_both" | "frost" | "capacity" | "offline" | "device_missing";

export interface CrossVentIssue {
  kind: CrossVentIssueKind;
  blocking: boolean;
  severity: "error" | "warning" | "info";
  units: string[];
  suggestedMax?: number;
}

export interface CrossVentPlan {
  supplyAssignments: PlannedUnitFlow[];
  extractAssignments: PlannedUnitFlow[];
  totalSupply: number;
  totalExtract: number;
  balanced: boolean;
  maxFeasibleAirflow: number;
  issues: CrossVentIssue[];
  canStart: boolean;
}

export interface CrossVentActiveDraft {
  roles: Record<string, CrossVentRole>;
  airflow: number;
  balanceAirflow: boolean;
}

export type CrossVentWriteBadgeKind =
  "pending" | "mismatch" | "unconfirmed" | "unverifiable" | "failed";

export interface CrossVentUnitWriteBadge {
  kind: CrossVentWriteBadgeKind;
  label: string;
  tone: ChipTone;
  icon: string;
  detail: string | null;
}

export interface CrossVentWriteSummary {
  hasPending: boolean;
  activePending: boolean;
  failedUnits: CrossVentilationUnitPayload[];
  warningUnits: CrossVentilationUnitPayload[];
  issueUnits: CrossVentilationUnitPayload[];
}

export type CrossVentLabels = Readonly<Record<CrossVentCardI18nKey, string>>;
export type CrossVentCommonLabels = Readonly<Record<CommonUiI18nKey, string>>;

export const DEFAULT_CROSS_VENT_AIRFLOW = 30;
export const DEFAULT_RESUME_BALANCED_AIRFLOW = DEFAULT_BALANCED_RETURN_AIRFLOW;

export { planSensorReturn, type SensorReturnPlan };

/** Return true when at least one configured unit supports automatic sensor control. */
export function hasCrossVentSensorUnits(data: CrossVentilationPayload): boolean {
  return data.units.some((u) => isSensorCapableUnit(u));
}

/** Return true when every configured unit supports automatic sensor control. */
export function allCrossVentUnitsSensorCapable(data: CrossVentilationPayload): boolean {
  return data.units.length > 0 && data.units.every((u) => isSensorCapableUnit(u));
}

/** Return true when at least one online unit supports automatic sensor control. */
export function hasOnlineCrossVentSensorUnits(data: CrossVentilationPayload): boolean {
  return data.units.some((u) => u.available && isSensorCapableUnit(u));
}

function _normalizeStringRefList(raw: unknown): string[] | undefined {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed ? [trimmed] : [];
  }
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/** Validate and normalize raw YAML/editor card config without throwing on malformed optionals. */
export function normalizeCrossVentConfig(config: unknown): CrossVentCardConfig {
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new Error("Invalid configuration");
  }
  const raw = config as Record<string, unknown>;
  const normalized: CrossVentCardConfig = {};

  if (typeof raw.type === "string" && raw.type.trim()) {
    normalized.type = raw.type.trim();
  }
  if (typeof raw.show_header === "boolean") {
    normalized.show_header = raw.show_header;
  }
  if (typeof raw.default_airflow === "number" && Number.isFinite(raw.default_airflow)) {
    normalized.default_airflow = Math.min(100, Math.max(1, Math.round(raw.default_airflow)));
  }
  if (typeof raw.default_balance_airflow === "boolean") {
    normalized.default_balance_airflow = raw.default_balance_airflow;
  }
  if (typeof raw.language === "string" && raw.language.trim()) {
    normalized.language = raw.language.trim();
  }
  if (Array.isArray(raw.presets)) {
    const presets: CrossVentPresetConfig[] = [];
    for (const item of raw.presets) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.name !== "string" || !rec.name.trim()) continue;
      const preset: CrossVentPresetConfig = { name: rec.name.trim() };
      const supplyUnits = _normalizeStringRefList(rec.supply_units);
      if (supplyUnits !== undefined) preset.supply_units = supplyUnits;
      const extractUnits = _normalizeStringRefList(rec.extract_units);
      if (extractUnits !== undefined) preset.extract_units = extractUnits;
      if (typeof rec.airflow === "number" && Number.isFinite(rec.airflow)) {
        preset.airflow = Math.min(100, Math.max(1, Math.round(rec.airflow)));
      }
      if (typeof rec.balance_airflow === "boolean") {
        preset.balance_airflow = rec.balance_airflow;
      }
      presets.push(preset);
    }
    normalized.presets = presets;
  }

  return normalized;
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
  const safeTotal = Math.max(0, Math.floor(total));
  const base = Math.floor(safeTotal / count);
  const remainder = safeTotal - base * count;
  const flows = Array<number>(count).fill(base);
  const order = capacities
    .map((cap, index) => ({ cap, index }))
    .sort((a, b) => (b.cap !== a.cap ? b.cap - a.cap : a.index - b.index));
  for (let i = 0; i < remainder; i += 1) {
    flows[order[i].index] += 1;
  }
  return flows;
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
  if (!balanceAirflow) {
    return Math.max(0, Math.min(...supplyCapacities, ...extractCapacities));
  }
  const groupFactor = Math.max(supplyCapacities.length, extractCapacities.length);
  const fits = (candidate: number): boolean => {
    if (candidate < 1) return false;
    const total = groupFactor * candidate;
    const sFlows = distributeAirflow(total, supplyCapacities);
    const eFlows = distributeAirflow(total, extractCapacities);
    return (
      sFlows.every((f, idx) => f >= 1 && f <= supplyCapacities[idx]) &&
      eFlows.every((f, idx) => f >= 1 && f <= extractCapacities[idx])
    );
  };

  let lo = 0;
  let hi = Math.max(...supplyCapacities, ...extractCapacities);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(mid)) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo;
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
    const s = unit.supply_air_flow;
    const e = unit.extract_air_flow;
    if (s !== null && e !== null && s > 0 && e === 0) {
      roles[unit.key] = "supply";
    } else if (s !== null && e !== null && e > 0 && s === 0) {
      roles[unit.key] = "extract";
    } else {
      roles[unit.key] = "neutral";
    }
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
  const roles = rolesFromActiveCrossVent(units);
  const supplyUnits = units.filter((u) => roles[u.key] === "supply");
  const extractUnits = units.filter((u) => roles[u.key] === "extract");
  const supplyCount = supplyUnits.length;
  const extractCount = extractUnits.length;

  const supplyTotal =
    activeCv.supply_flow > 0
      ? activeCv.supply_flow
      : supplyUnits.reduce((sum, u) => sum + (u.supply_air_flow ?? 0), 0);
  const extractTotal =
    activeCv.extract_flow > 0
      ? activeCv.extract_flow
      : extractUnits.reduce((sum, u) => sum + (u.extract_air_flow ?? 0), 0);

  let balanceAirflow = true;
  let airflow = DEFAULT_CROSS_VENT_AIRFLOW;

  if (supplyCount > 0 && extractCount > 0) {
    balanceAirflow = supplyTotal === extractTotal;
    if (balanceAirflow) {
      const groupFactor = Math.max(supplyCount, extractCount);
      airflow = Math.round(Math.max(supplyTotal, extractTotal) / groupFactor);
    } else {
      airflow = Math.round((supplyTotal + extractTotal) / (supplyCount + extractCount));
    }
    airflow = Math.min(100, Math.max(1, airflow));
  } else if (supplyTotal > 0 || extractTotal > 0) {
    const count = Math.max(1, supplyCount + extractCount);
    airflow = Math.min(100, Math.max(1, Math.round((supplyTotal + extractTotal) / count)));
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
      roles[unit.key] = "supply";
    } else if (extractRefs.some((ref) => matchUnitReference(unit, ref))) {
      roles[unit.key] = "extract";
    } else {
      roles[unit.key] = "neutral";
    }
  }
  return roles;
}

/** Swap every assigned supply unit to extract and vice versa. */
export function swapRoles(
  roles: Readonly<Record<string, CrossVentRole>>,
): Record<string, CrossVentRole> {
  const swapped: Record<string, CrossVentRole> = {};
  for (const [key, role] of Object.entries(roles)) {
    swapped[key] = role === "supply" ? "extract" : role === "extract" ? "supply" : "neutral";
  }
  return swapped;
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

  const missingDevices = assigned.filter((u) => !u.device_id).map((u) => u.name);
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
      blocking: false,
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
): CrossVentPlan {
  const supplyUnits = units.filter((u) => roles[u.key] === "supply");
  const extractUnits = units.filter((u) => roles[u.key] === "extract");
  const assigned = [...supplyUnits, ...extractUnits];
  const safeAirflow = Number.isFinite(airflow) ? Math.max(1, Math.round(airflow)) : 1;

  const issues: CrossVentIssue[] = [];
  if (supplyUnits.length === 0 || extractUnits.length === 0) {
    issues.push({
      kind: "need_both",
      blocking: true,
      severity: "info",
      units: [],
    });
    _appendAssignedUnitIssues(assigned, issues);
    _appendOfflineIssue(assigned, issues);
    return {
      supplyAssignments: supplyUnits.map((unit) => ({
        unit,
        flow: safeAirflow,
        exceedsMax: safeAirflow > unit.max_airflow,
      })),
      extractAssignments: extractUnits.map((unit) => ({
        unit,
        flow: safeAirflow,
        exceedsMax: safeAirflow > unit.max_airflow,
      })),
      totalSupply: supplyUnits.length * safeAirflow,
      totalExtract: extractUnits.length * safeAirflow,
      balanced: false,
      maxFeasibleAirflow: 0,
      issues,
      canStart: false,
    };
  }

  const supplyCaps = supplyUnits.map((u) => u.max_airflow);
  const extractCaps = extractUnits.map((u) => u.max_airflow);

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
    exceedsMax: supplyFlows[idx] > unit.max_airflow,
  }));
  const extractAssignments: PlannedUnitFlow[] = extractUnits.map((unit, idx) => ({
    unit,
    flow: extractFlows[idx],
    exceedsMax: extractFlows[idx] > unit.max_airflow,
  }));

  _appendAssignedUnitIssues(assigned, issues);

  const maxFeasibleAirflow = computeMaxFeasibleAirflow(supplyCaps, extractCaps, balanceAirflow);
  const overloaded = [...supplyAssignments, ...extractAssignments]
    .filter((entry) => entry.exceedsMax)
    .map((entry) => `${entry.unit.name} (${entry.flow}/${entry.unit.max_airflow} ${unitLabel})`);
  if (overloaded.length > 0) {
    issues.push({
      kind: "capacity",
      blocking: true,
      severity: "error",
      units: overloaded,
      suggestedMax: maxFeasibleAirflow,
    });
  }

  _appendOfflineIssue(assigned, issues);

  const totalSupply = supplyFlows.reduce((sum, v) => sum + v, 0);
  const totalExtract = extractFlows.reduce((sum, v) => sum + v, 0);
  const hasBlocking = issues.some((issue) => issue.blocking);

  return {
    supplyAssignments,
    extractAssignments,
    totalSupply,
    totalExtract,
    balanced: totalSupply === totalExtract && totalSupply > 0,
    maxFeasibleAirflow,
    issues,
    canStart: !hasBlocking,
  };
}

/** Map per-unit `write_status` / `level_source` to an honest user-facing chip. */
export function computeUnitWriteBadge(
  unit: CrossVentilationUnitPayload,
  common: CrossVentCommonLabels,
): CrossVentUnitWriteBadge | null {
  switch (unit.write_status) {
    case "failed":
      return {
        kind: "failed",
        label: common.failed,
        tone: "error",
        icon: "mdi:alert-circle-outline",
        detail: unit.write_status_detail,
      };
    case "mismatch":
      return {
        kind: "mismatch",
        label: common.mismatch,
        tone: "warn",
        icon: "mdi:alert-outline",
        detail: unit.write_status_detail,
      };
    case "unconfirmed":
      return {
        kind: "unconfirmed",
        label: common.unconfirmed,
        tone: "warn",
        icon: "mdi:clock-alert-outline",
        detail: unit.write_status_detail,
      };
    case "unverifiable":
      return {
        kind: "unverifiable",
        label: common.unverifiable,
        tone: "info",
        icon: "mdi:information-outline",
        detail: unit.write_status_detail,
      };
    case "pending":
      return {
        kind: "pending",
        label: common.pending,
        tone: "info",
        icon: "mdi:progress-clock",
        detail: null,
      };
    default:
      if (unit.level_source === "pending") {
        return {
          kind: "pending",
          label: common.pending,
          tone: "info",
          icon: "mdi:progress-clock",
          detail: null,
        };
      }
      return null;
  }
}

/** Summarize unit write-confirmation state across the cross-ventilation studio. */
export function summarizeCrossVentWriteState(
  units: readonly CrossVentilationUnitPayload[],
  activeCv: CrossVentilationPayload["active_cross_ventilation"],
): CrossVentWriteSummary {
  const isPending = (u: CrossVentilationUnitPayload): boolean =>
    u.write_status === "pending" || u.level_source === "pending";

  const hasPending = units.some(isPending);
  const activeNames = new Set([...activeCv.supply_units, ...activeCv.extract_units]);
  const activeUnits = activeCv.active
    ? units.filter(
        (u) =>
          activeNames.has(u.name) ||
          (u.supply_air_flow !== null &&
            u.extract_air_flow !== null &&
            ((u.supply_air_flow > 0 && u.extract_air_flow === 0) ||
              (u.extract_air_flow > 0 && u.supply_air_flow === 0))),
      )
    : [];
  const activePending = activeUnits.some(isPending);
  const failedUnits = units.filter((u) => u.write_status === "failed");
  const warningUnits = units.filter(
    (u) => u.write_status === "mismatch" || u.write_status === "unconfirmed",
  );

  return {
    hasPending,
    activePending,
    failedUnits,
    warningUnits,
    issueUnits: [...failedUnits, ...warningUnits],
  };
}

/** Outer card status stripe tone for the cross-ventilation studio (UI Style Guide §3). */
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
  if (
    plan.issues.some((i) => i.kind === "capacity" || i.kind === "frost" || i.kind === "offline") ||
    data.units.some((u) => u.write_status === "mismatch" || u.write_status === "unconfirmed")
  ) {
    return "amber";
  }
  if (data.active_cross_ventilation.active) return "blue";
  return "green";
}

/** Header status pill reflecting gateway health, active state, or draft readiness. */
export function computeCrossVentStatusPill(
  data: CrossVentilationPayload,
  plan: CrossVentPlan,
  labels: CrossVentLabels,
): { label: string; tone: ChipTone; icon: string } {
  if (data.gateway_connected === false) {
    return {
      label: labels.gateway_offline,
      tone: "error",
      icon: "mdi:lan-disconnect",
    };
  }
  if (data.active_cross_ventilation.active) {
    return {
      label: labels.status_active,
      tone: "info",
      icon: "mdi:swap-horizontal-bold",
    };
  }
  if (plan.issues.some((i) => i.blocking && i.kind !== "need_both")) {
    return {
      label: labels.status_blocked,
      tone: "warn",
      icon: "mdi:alert-outline",
    };
  }
  if (plan.canStart) {
    return {
      label: labels.status_ready,
      tone: "ok",
      icon: "mdi:check-circle-outline",
    };
  }
  return {
    label: labels.status_idle,
    tone: "neutral",
    icon: "mdi:tune-variant",
  };
}
