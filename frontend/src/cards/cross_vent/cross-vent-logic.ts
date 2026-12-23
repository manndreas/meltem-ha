/**
 * Pure domain logic & distribution preview for `custom:meltem-cross-ventilation-card`.
 *
 * `distributeAirflow()` is an exact TypeScript port of
 * `custom_components/meltem_ventilation/services.py::_distribute_airflow` so the
 * live preview always matches backend service execution to the single m³/h.
 */

import type { CrossVentCardI18nKey } from "../../generated/card_i18n.ts";
import type {
  CrossVentilationPayload,
  CrossVentilationUnitPayload,
} from "../../generated/ws_types.ts";
import { type CardTone, type ChipTone, DEFAULT_BALANCED_RETURN_AIRFLOW } from "../shared.ts";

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

export type CrossVentLabels = Readonly<Record<CrossVentCardI18nKey, string>>;

export const DEFAULT_CROSS_VENT_AIRFLOW = 30;
export const DEFAULT_RESUME_BALANCED_AIRFLOW = DEFAULT_BALANCED_RETURN_AIRFLOW;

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
export function matchUnitReference(unit: CrossVentilationUnitPayload, ref: string): boolean {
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

/** Build a role map from a configured scene preset. */
export function rolesFromPreset(
  units: readonly CrossVentilationUnitPayload[],
  preset: CrossVentPresetConfig,
): Record<string, CrossVentRole> {
  const roles: Record<string, CrossVentRole> = {};
  const supplyRefs = preset.supply_units ?? [];
  const extractRefs = preset.extract_units ?? [];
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

/** Compute the complete live distribution preview and backend-matching validation guards. */
export function computeCrossVentPlan(
  units: readonly CrossVentilationUnitPayload[],
  roles: Readonly<Record<string, CrossVentRole>>,
  airflow: number,
  balanceAirflow: boolean,
): CrossVentPlan {
  const supplyUnits = units.filter((u) => roles[u.key] === "supply");
  const extractUnits = units.filter((u) => roles[u.key] === "extract");
  const safeAirflow = Number.isFinite(airflow) ? Math.max(1, Math.round(airflow)) : 1;

  const issues: CrossVentIssue[] = [];
  if (supplyUnits.length === 0 || extractUnits.length === 0) {
    issues.push({
      kind: "need_both",
      blocking: true,
      severity: "info",
      units: [],
    });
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

  const assigned = [...supplyUnits, ...extractUnits];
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

  const maxFeasibleAirflow = computeMaxFeasibleAirflow(supplyCaps, extractCaps, balanceAirflow);
  const overloaded = [...supplyAssignments, ...extractAssignments]
    .filter((entry) => entry.exceedsMax)
    .map((entry) => `${entry.unit.name} (${entry.flow}/${entry.unit.max_airflow} m³/h)`);
  if (overloaded.length > 0) {
    issues.push({
      kind: "capacity",
      blocking: true,
      severity: "error",
      units: overloaded,
      suggestedMax: maxFeasibleAirflow,
    });
  }

  const offlineUnits = assigned.filter((u) => !u.available).map((u) => u.name);
  if (offlineUnits.length > 0) {
    issues.push({
      kind: "offline",
      blocking: false,
      severity: "warning",
      units: offlineUnits,
    });
  }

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

/** Outer card status stripe tone for the cross-ventilation studio. */
export function computeCrossVentCardTone(
  data: CrossVentilationPayload,
  plan: CrossVentPlan,
): CardTone {
  if (data.gateway_connected === false) return "red";
  if (plan.issues.some((i) => i.kind === "capacity" || i.kind === "frost")) return "amber";
  if (data.active_cross_ventilation.active) return "blue";
  if (plan.canStart) return "green";
  return "grey";
}

/** Header status pill reflecting live cross-ventilation or draft readiness. */
export function computeCrossVentStatusPill(
  data: CrossVentilationPayload,
  plan: CrossVentPlan,
  labels: CrossVentLabels,
): { label: string; tone: ChipTone; icon: string } {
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
  return {
    label: labels.status_ready,
    tone: plan.canStart ? "ok" : "neutral",
    icon: plan.canStart ? "mdi:check-circle-outline" : "mdi:tune-variant",
  };
}
