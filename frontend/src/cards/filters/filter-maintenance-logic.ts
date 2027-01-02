/**
 * Pure urgency-classification, URL validation, and formatting helpers for
 * `custom:meltem-filter-maintenance-card`.
 */

import type {
  FilterMaintenanceItemPayload,
  FilterReferenceGuidePayload,
  UnitSeriesKind,
} from "../../generated/ws_types.ts";
import { formatDateTime, formatDecimal } from "../../shared/format.ts";
import type { IconBadgeTone } from "../chrome.ts";

// Meltem `41027` (`days_until_filter_change`) counts down from a one-year runtime cycle.
const _FILTER_SCALE_DAYS = 365;
const _FILTER_WARN_DAYS = 30;
const _MS_PER_DAY = 86_400_000;
const _CONTROL_CHAR_RE = /\p{Cc}/u;
const _TRAILING_PAREN_RE = /\s*\([^)]*\)\s*$/;
const _MELTEM_SHOP_HOST = "shop.meltem.com";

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

export type FilterUrgencyKind = "due" | "soon" | "ok" | "initializing" | "unavailable" | "unknown";

export interface FilterSummaryCounts {
  readonly due: number;
  readonly soon: number;
  readonly check: number;
  readonly ok: number;
  readonly initializing: number;
  readonly unavailable: number;
  readonly unknown: number;
  readonly total: number;
}

function _finiteDays(days: number | null | undefined): number | null {
  if (typeof days !== "number" || !Number.isFinite(days)) return null;
  return Math.round(days) || 0;
}

/** Classify one unit's filter urgency (`due` / `soon` / `ok` / `initializing` / `unavailable` / `unknown`). */
export function filterUrgency(
  item: Readonly<FilterMaintenanceItemPayload>,
  gatewayOffline = false,
): FilterUrgencyKind {
  if (item.filter_change_due === true) return "due";
  const days = _finiteDays(item.days_until_filter_change);
  if (days !== null) {
    if (days <= 0) return "due";
    if (days <= _FILTER_WARN_DAYS) return "soon";
    return "ok";
  }
  if (!gatewayOffline && item.initializing === true) return "initializing";
  if (item.available) return "unknown";
  return "unavailable";
}

/**
 * Filter bar remaining-life percentage: starts at `100` (fresh at >= 365 d)
 * and drains smoothly toward `1` as filter life is consumed, reaching `0`
 * when `due` (`filter_change_due === true` or `days <= 0`), or `null` when
 * unknown / unavailable.
 */
export function filterBarPercent(item: Readonly<FilterMaintenanceItemPayload>): number | null {
  if (item.filter_change_due === true) return 0;
  const days = _finiteDays(item.days_until_filter_change);
  if (days === null) return null;
  if (days <= 0) return 0;
  const clampedDays = Math.min(_FILTER_SCALE_DAYS, days);
  return Math.min(100, Math.max(1, Math.round((clampedDays / _FILTER_SCALE_DAYS) * 100)));
}

/**
 * Count units in each filter urgency bucket (plus half-year check reminders)
 * across the list, excluding units optimistically acknowledged by the user.
 */
export function summarizeFilters(
  filters: readonly Readonly<FilterMaintenanceItemPayload>[],
  optimisticAckUnits?: ReadonlySet<string>,
  gatewayOffline = false,
): FilterSummaryCounts {
  let due = 0;
  let soon = 0;
  let check = 0;
  let ok = 0;
  let initializing = 0;
  let unavailable = 0;
  let unknown = 0;
  for (const item of filters) {
    const urgency = filterUrgency(item, gatewayOffline);
    const acknowledgedOptimistically = Boolean(optimisticAckUnits?.has(item.unit_key));
    if (item.check_recommended === true && !acknowledgedOptimistically && urgency !== "due") {
      check += 1;
    }
    switch (urgency) {
      case "due":
        due += 1;
        break;
      case "soon":
        soon += 1;
        break;
      case "ok":
        ok += 1;
        break;
      case "initializing":
        initializing += 1;
        break;
      case "unavailable":
        unavailable += 1;
        break;
      case "unknown":
        unknown += 1;
        break;
    }
  }
  return { due, soon, check, ok, initializing, unavailable, unknown, total: filters.length };
}

/**
 * Return units that currently have an actionable, unacknowledged half-year
 * filter check recommendation (excluding units already due for replacement).
 */
export function listAcknowledgeableCheckUnits(
  filters: readonly Readonly<FilterMaintenanceItemPayload>[],
  optimisticAckUnits?: ReadonlySet<string>,
  gatewayOffline = false,
): FilterMaintenanceItemPayload[] {
  const targets: FilterMaintenanceItemPayload[] = [];
  for (const item of filters) {
    const urgency = filterUrgency(item, gatewayOffline);
    if (
      item.check_recommended === true &&
      !optimisticAckUnits?.has(item.unit_key) &&
      urgency !== "due"
    ) {
      targets.push(item);
    }
  }
  return targets;
}

/**
 * Normalize a series guide's standard kit article string so M-WRG-S accurately
 * indicates the required pair (`2× 200095`) even when a payload supplies the
 * bare single-cartridge article number.
 */
export function formatReferenceKitArticles(guide: Readonly<FilterReferenceGuidePayload>): string {
  const trimmed = guide.recommended_kit_articles.trim();
  if (!trimmed) return "";
  if (guide.series === "m_wrg_s" && trimmed === "200095") {
    return "2× 200095";
  }
  return trimmed;
}

/** Map aggregate filter urgency counts to the circular header icon badge tone. */
export function filterBadgeTone(
  summary: FilterSummaryCounts,
  gatewayOffline = false,
): IconBadgeTone {
  if (summary.due > 0) return "error";
  if (summary.soon > 0) return "warn";
  if (summary.check > 0) return "info";
  if (gatewayOffline && summary.total > 0) return "off";
  if (summary.total > 0 && summary.unavailable + summary.initializing === summary.total) {
    return "off";
  }
  if (summary.unavailable > 0 || summary.unknown > 0 || summary.initializing > 0) return "info";
  if (summary.ok > 0) return "primary";
  return "off";
}

/**
 * Derive a compact series label (e.g. `M-WRG-II` or `M-WRG-S`) from a unit's
 * `profile_label`, returning `""` when blank.
 */
export function shortSeriesLabel(item: Readonly<FilterMaintenanceItemPayload>): string {
  const trimmed = item.profile_label.trim();
  if (!trimmed) return "";
  return trimmed.replace(_TRAILING_PAREN_RE, "").trim() || trimmed;
}

/**
 * Return true when units span at least two distinct non-empty filter series
 * (mixed filter kits). Uniform single-series installations omit repeated tags.
 */
export function hasMixedFilterProfiles(
  filters: readonly Readonly<FilterMaintenanceItemPayload>[],
): boolean {
  let firstSeries: string | null = null;
  for (const item of filters) {
    const label = shortSeriesLabel(item);
    if (!label) continue;
    if (firstSeries === null) {
      firstSeries = label;
    } else if (label !== firstSeries) {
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

/** Format a recorded filter-change ISO timestamp into a concise locale date, or `null` when invalid. */
export function formatFilterChangeDate(
  iso: string | null | undefined,
  lang: string | null | undefined,
): string | null {
  if (typeof iso !== "string") return null;
  const trimmed = iso.trim();
  if (!trimmed) return null;
  const parsedMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedMs)) return null;
  return formatDateTime(parsedMs, _CROSS_YEAR_DATE_OPTS, lang);
}

/** Find the matching Meltem reference guide entry for a unit series, or `null` if absent. */
export function findSeriesGuide(
  guides: readonly Readonly<FilterReferenceGuidePayload>[] | null | undefined,
  series: UnitSeriesKind | string | null | undefined,
): FilterReferenceGuidePayload | null {
  if (!guides || guides.length === 0 || typeof series !== "string") return null;
  const target = series.trim();
  if (!target) return null;
  for (const guide of guides) {
    if (guide.series === target) {
      return guide;
    }
  }
  return null;
}

/**
 * Strictly validate an external Meltem shop URL: requires `https://`, exact
 * hostname `shop.meltem.com`, no credentials, no explicit port, and no control
 * characters or backslashes.
 */
export function isSafeMeltemShopUrl(url: string | null | undefined): boolean {
  if (typeof url !== "string" || _CONTROL_CHAR_RE.test(url)) return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.includes("\\")) return false;
  if (!trimmed.toLowerCase().startsWith("https://")) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  return (
    parsed.protocol === "https:" &&
    parsed.hostname === _MELTEM_SHOP_HOST &&
    parsed.username === "" &&
    parsed.password === "" &&
    parsed.port === ""
  );
}
