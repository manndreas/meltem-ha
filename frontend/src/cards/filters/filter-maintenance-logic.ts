/**
 * Pure urgency-classification and formatting helpers for `custom:meltem-filter-maintenance-card`.
 */

import type { FilterMaintenanceItemPayload } from "../../generated/ws_types.ts";
import { formatDateTime, formatDecimal } from "../../shared/format.ts";
import type { IconBadgeTone } from "../chrome.ts";

// Meltem `41027` (`days_until_filter_change`) counts down from a one-year runtime cycle.
const _FILTER_SCALE_DAYS = 365;
const _FILTER_WARN_DAYS = 30;
const _MS_PER_DAY = 86_400_000;
const _SAME_YEAR_DATE_OPTS: Readonly<Intl.DateTimeFormatOptions> = {
  month: "short",
  day: "numeric",
};
const _CROSS_YEAR_DATE_OPTS: Readonly<Intl.DateTimeFormatOptions> = {
  month: "short",
  day: "numeric",
  year: "numeric",
};

export const HOURS_PER_YEAR = 8_760;

export type FilterUrgencyKind = "due" | "soon" | "ok" | "unavailable" | "unknown";

export interface FilterSummaryCounts {
  readonly due: number;
  readonly soon: number;
  readonly ok: number;
  readonly unavailable: number;
  readonly unknown: number;
  readonly total: number;
}

function _finiteDays(days: number | null | undefined): number | null {
  if (typeof days !== "number" || !Number.isFinite(days)) return null;
  return Math.round(days) || 0;
}

/** Classify one unit's filter urgency (`due` / `soon` / `ok` / `unavailable` / `unknown`). */
export function filterUrgency(item: Readonly<FilterMaintenanceItemPayload>): FilterUrgencyKind {
  if (item.filter_change_due === true) return "due";
  const days = _finiteDays(item.days_until_filter_change);
  if (days !== null) {
    if (days <= 0) return "due";
    if (days <= _FILTER_WARN_DAYS) return "soon";
    return "ok";
  }
  return item.available ? "unknown" : "unavailable";
}

/**
 * Filter bar fill percentage: remaining filter life (`100` fresh at 365 d ->
 * shrinks toward `0` as replacement approaches) for `ok` / `soon`, full-width
 * `100` alert bar when `due`, or `null` when unknown / unavailable.
 */
export function filterBarPercent(item: Readonly<FilterMaintenanceItemPayload>): number | null {
  if (item.filter_change_due === true) return 100;
  const days = _finiteDays(item.days_until_filter_change);
  if (days === null) return null;
  if (days <= 0) return 100;
  const remainingRatio = Math.min(1, Math.max(0, days / _FILTER_SCALE_DAYS));
  return Math.round(remainingRatio * 100);
}

/** Count units in each filter urgency bucket across the maintenance list. */
export function summarizeFilters(
  filters: readonly Readonly<FilterMaintenanceItemPayload>[],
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

/** Map aggregate filter urgency counts to the circular header icon badge tone. */
export function filterBadgeTone(summary: FilterSummaryCounts): IconBadgeTone {
  if (summary.due > 0) return "error";
  if (summary.soon > 0) return "warn";
  if (summary.total > 0 && summary.unavailable === summary.total) return "off";
  if (summary.unavailable > 0 || summary.unknown > 0) return "info";
  if (summary.ok > 0) return "primary";
  return "off";
}

/**
 * Return true when units span at least two distinct non-empty profiles (mixed
 * filter kits). Uniform single-profile installations omit repeated row tags.
 */
export function hasMixedFilterProfiles(
  filters: readonly Readonly<FilterMaintenanceItemPayload>[],
): boolean {
  let firstProfile: string | null = null;
  for (const item of filters) {
    const label = item.profile_label.trim();
    if (!label) continue;
    if (firstProfile === null) {
      firstProfile = label;
    } else if (label !== firstProfile) {
      return true;
    }
  }
  return false;
}

/** Format operating hours as decimal years once `>= 1` year (`8,760 h`), else `null`. */
export function formatOperatingHoursYears(
  hours: number | null | undefined,
  lang: string | null | undefined,
): string | null {
  if (typeof hours !== "number" || !Number.isFinite(hours) || hours < HOURS_PER_YEAR) {
    return null;
  }
  return formatDecimal(hours / HOURS_PER_YEAR, 1, lang);
}

/** Format an approximate target replacement date, omitting the year when within the same year. */
export function formatEstimatedDueDate(
  daysLeft: number | null | undefined,
  nowMs: number | null | undefined,
  lang: string | null | undefined,
): string | null {
  const days = _finiteDays(daysLeft);
  if (days === null || days <= 0 || typeof nowMs !== "number") return null;
  const nowDate = new Date(nowMs);
  const targetDate = new Date(nowMs + days * _MS_PER_DAY);
  if (!Number.isFinite(nowDate.getTime()) || !Number.isFinite(targetDate.getTime())) {
    return null;
  }
  const crossesYear = targetDate.getFullYear() !== nowDate.getFullYear();
  return formatDateTime(
    targetDate,
    crossesYear ? _CROSS_YEAR_DATE_OPTS : _SAME_YEAR_DATE_OPTS,
    lang,
  );
}
