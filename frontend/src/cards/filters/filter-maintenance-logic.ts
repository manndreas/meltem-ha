/**
 * Pure urgency-classification and formatting helpers for `meltem-filter-maintenance-card`.
 */

import type { FilterMaintenanceItemPayload } from "../../generated/ws_types.ts";
import { formatDateTime, formatDecimal } from "../../shared/format.ts";
import type { CardTone } from "../shared.ts";

// Meltem `41027` (`days_until_filter_change`) counts down from a one-year runtime cycle.
const FILTER_SCALE_DAYS = 365;
const FILTER_WARN_DAYS = 30;
export const HOURS_PER_YEAR = 8_760;

export type FilterUrgencyKind = "due" | "soon" | "ok" | "unavailable" | "unknown";

export interface FilterSummaryCounts {
  due: number;
  soon: number;
  ok: number;
  unavailable: number;
  unknown: number;
  total: number;
}

export function filterUrgency(item: FilterMaintenanceItemPayload): FilterUrgencyKind {
  if (item.filter_change_due === true) return "due";
  if (item.days_until_filter_change !== null) {
    if (item.days_until_filter_change <= 0) return "due";
    if (item.days_until_filter_change <= FILTER_WARN_DAYS) return "soon";
    return "ok";
  }
  if (!item.available) return "unavailable";
  return "unknown";
}

/** Monotonic filter usage percentage (`0` new -> `100` due), or `null` when unknown/unavailable. */
export function filterBarPercent(item: FilterMaintenanceItemPayload): number | null {
  const urgency = filterUrgency(item);
  if (urgency === "due") return 100;
  if (
    urgency === "unknown" ||
    urgency === "unavailable" ||
    item.days_until_filter_change === null
  ) {
    return null;
  }
  const usedRatio = Math.max(0, Math.min(1, 1 - item.days_until_filter_change / FILTER_SCALE_DAYS));
  return Math.round(usedRatio * 100);
}

export function summarizeFilters(
  filters: readonly FilterMaintenanceItemPayload[],
): FilterSummaryCounts {
  let due = 0;
  let soon = 0;
  let ok = 0;
  let unavailable = 0;
  let unknown = 0;
  for (const item of filters) {
    switch (filterUrgency(item)) {
      case "due":
        due += 1;
        break;
      case "soon":
        soon += 1;
        break;
      case "ok":
        ok += 1;
        break;
      case "unavailable":
        unavailable += 1;
        break;
      case "unknown":
        unknown += 1;
        break;
    }
  }
  return { due, soon, ok, unavailable, unknown, total: filters.length };
}

export function filterCardTone(summary: FilterSummaryCounts): CardTone {
  if (summary.due > 0) return "red";
  if (summary.soon > 0) return "amber";
  if (summary.total > 0 && summary.unavailable === summary.total) return "grey";
  if (summary.unavailable > 0 || summary.unknown > 0) return "blue";
  if (summary.ok > 0) return "green";
  return "grey";
}

export function formatOperatingHoursYears(hours: number, lang: string): string | null {
  if (!Number.isFinite(hours) || hours < HOURS_PER_YEAR) return null;
  return formatDecimal(hours / HOURS_PER_YEAR, 1, lang);
}

export function formatEstimatedDueDate(
  daysLeft: number | null,
  nowMs: number,
  lang: string,
): string | null {
  if (daysLeft === null || !Number.isFinite(daysLeft) || daysLeft <= 0) return null;
  if (!Number.isFinite(nowMs)) return null;
  const nowDate = new Date(nowMs);
  const targetDate = new Date(nowMs + daysLeft * 86_400_000);
  const crossesYear = targetDate.getFullYear() !== nowDate.getFullYear();
  const options: Intl.DateTimeFormatOptions = crossesYear
    ? { month: "short", day: "numeric", year: "numeric" }
    : { month: "short", day: "numeric" };
  return formatDateTime(targetDate, options, lang);
}
